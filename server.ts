import { ThinkingLevel, Type } from "@google/genai";
import { ZipArchive, type ArchiverError } from "archiver";
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  ALLOWED_TTS_MODELS,
  ALLOWED_VOICES,
  type AuditProjectInput,
  clearAgentQueueHistory,
  extractApiError,
  getAgentMonitorSnapshot,
  refreshAgentPoolKeys,
  resetAgentPoolCooldowns,
  rotateAgentPoolSlot,
  runGeneralManagerVerifyAndRepair,
  runImageAgent,
  runResearchAgent,
  runVoiceAgent,
  runWithAiPool,
  sanitizeSvgMarkup,
  updateAgentSlotBudget,
} from "./server/agents.ts";
import {
  encodeMp4FromFrames,
  encodeMp4FromH264Stream,
  getSystemDiagnostics,
  probeMp4File,
} from "./server/ffmpeg.ts";
import {
  getActiveShortsJobNumber,
  getShortsDashboardState,
  runScheduledDoualaTick,
  runShortProductionJob,
  startShortsDailyScheduler,
} from "./server/shortsPipeline.ts";
import {
  getShortMp4DiskPath,
  loadShortsState,
  saveShortsState,
} from "./server/shortsData.ts";
import {
  CHARACTERS_FILE,
  PROJECTS_FILE,
  SHORTS_DIR,
  STORAGE_ROOT,
  ensureStorageDirs,
  getRenderJobDir,
  readJsonStore,
  saveImageFile,
  writeJsonStore,
} from "./server/storage.ts";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function createApp() {
  ensureStorageDirs();

  const app = express();
  app.use(express.json({ limit: "35mb" }));

  // Serve persisted audio & rendered MP4 files
  app.use("/storage", express.static(STORAGE_ROOT));

  // Explicit attachment download route for MP4, thumbnail, and WAV files
  app.get("/api/download", (req, res) => {
    const reqPath = typeof req.query.path === "string" ? req.query.path : "";
    const reqFilename =
      typeof req.query.filename === "string" ? req.query.filename : "";

    if (!reqPath.startsWith("/storage/")) {
      res.status(400).json({ error: "Invalid download path." });
      return;
    }

    const rel = reqPath.replace(/^\/storage\//, "");
    const resolvedRoot = path.resolve(STORAGE_ROOT);
    const resolvedFile = path.resolve(resolvedRoot, rel);

    if (!resolvedFile.startsWith(resolvedRoot + path.sep)) {
      res.status(403).json({ error: "Forbidden download path." });
      return;
    }

    if (!fs.existsSync(resolvedFile) || !fs.statSync(resolvedFile).isFile()) {
      res.status(404).json({ error: "Requested file not found on disk." });
      return;
    }

    const fallbackName = path.basename(resolvedFile);
    const safeFilename =
      reqFilename.replace(/[^a-zA-Z0-9._-]/g, "-") || fallbackName;

    const ext = path.extname(resolvedFile).toLowerCase();
    const mimeMap: Record<string, string> = {
      ".mp4": "video/mp4",
      ".wav": "audio/wav",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".svg": "image/svg+xml",
      ".zip": "application/zip",
    };
    if (mimeMap[ext]) {
      res.setHeader("Content-Type", mimeMap[ext]);
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    res.download(resolvedFile, safeFilename);
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/diagnostics", async (_req, res) => {
    try {
      const report = await getSystemDiagnostics();
      res.json(report);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Diagnostics failed",
      });
    }
  });

  // Agent Credit Usage & Persistent Fallback Queue Monitoring APIs
  app.get("/api/agents/monitor", (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      res.json({ snapshot: getAgentMonitorSnapshot() });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to load agent monitor.",
      });
    }
  });

  app.post("/api/agents/pool/rotate", (req, res) => {
    try {
      const body = (req.body || {}) as { targetSlotId?: unknown };
      let targetSlotId: string | undefined;
      if (body.targetSlotId !== undefined && body.targetSlotId !== null) {
        if (
          typeof body.targetSlotId !== "string" ||
          !body.targetSlotId.trim()
        ) {
          res.status(400).json({ error: "Invalid targetSlotId provided." });
          return;
        }
        targetSlotId = body.targetSlotId.trim();
      }
      const result = rotateAgentPoolSlot(targetSlotId);
      if (targetSlotId && !result.ok) {
        res.status(404).json({ error: "Target API slot not found." });
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Slot rotation failed.",
      });
    }
  });

  app.post("/api/agents/pool/reset-cooldown", (req, res) => {
    try {
      const body = (req.body || {}) as {
        slotId?: unknown;
        resetCredits?: unknown;
      };
      let slotId: string | undefined;
      if (body.slotId !== undefined && body.slotId !== null) {
        if (typeof body.slotId !== "string" || !body.slotId.trim()) {
          res.status(400).json({ error: "Invalid slotId provided." });
          return;
        }
        slotId = body.slotId.trim();
      }
      const resetCredits = body.resetCredits === true;
      const snapshot = resetAgentPoolCooldowns(slotId, resetCredits);
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to reset cooldowns.",
      });
    }
  });

  app.post("/api/agents/pool/budget", (req, res) => {
    try {
      const body = (req.body || {}) as {
        slotId?: unknown;
        creditBudget?: unknown;
      };
      const slotId = typeof body.slotId === "string" ? body.slotId.trim() : "";
      const creditBudget = Number(body.creditBudget);
      if (
        !slotId ||
        !Number.isFinite(creditBudget) ||
        creditBudget < 100 ||
        creditBudget > 1000000
      ) {
        res.status(400).json({
          error:
            "Provide a valid slotId and a numeric creditBudget between 100 and 1,000,000.",
        });
        return;
      }
      const result = updateAgentSlotBudget(slotId, Math.round(creditBudget));
      if (!result.ok) {
        res.status(404).json({ error: "API slot not found." });
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to update slot credit budget.",
      });
    }
  });

  app.post("/api/agents/queue/clear", (_req, res) => {
    try {
      const snapshot = clearAgentQueueHistory();
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to clear queue history.",
      });
    }
  });

  app.post("/api/agents/pool/refresh-keys", (_req, res) => {
    try {
      const snapshot = refreshAgentPoolKeys();
      res.json({ ok: true, snapshot });
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to refresh API keys.",
      });
    }
  });

  // Persistent Projects CRUD (validates audio & render files exist on disk)
  app.get("/api/projects", (_req, res) => {
    const projects = readJsonStore<
      Array<{
        scenes?: Array<{
          audioUrl?: string;
          audioDurationSec?: number;
          speechEnvelope?: number[];
        }>;
        lastRender?: { mp4Url?: string } | null;
      }>
    >(PROJECTS_FILE, []);

    const cleaned = projects.map((proj) => {
      const scenes = Array.isArray(proj.scenes)
        ? proj.scenes.map((scene) => {
            let nextScene: Record<string, unknown> = { ...scene };
            if (scene.audioUrl && scene.audioUrl.startsWith("/storage/")) {
              const rel = scene.audioUrl.replace(/^\/storage\//, "");
              const diskPath = path.join(STORAGE_ROOT, rel);
              if (!fs.existsSync(diskPath)) {
                const { audioUrl: _a, audioDurationSec: _d, speechEnvelope: _e, ...rest } =
                  nextScene;
                nextScene = rest;
              }
            }
            const imgUrl =
              typeof nextScene.imageUrl === "string" ? nextScene.imageUrl : "";
            if (imgUrl && imgUrl.startsWith("/storage/")) {
              const rel = imgUrl.replace(/^\/storage\//, "");
              if (!fs.existsSync(path.join(STORAGE_ROOT, rel))) {
                const { imageUrl: _i, ...rest } = nextScene;
                nextScene = rest;
              }
            }
            return nextScene;
          })
        : [];

      let lastRender = proj.lastRender ?? null;
      if (lastRender?.mp4Url && lastRender.mp4Url.startsWith("/storage/")) {
        const rel = lastRender.mp4Url.replace(/^\/storage\//, "");
        if (!fs.existsSync(path.join(STORAGE_ROOT, rel))) {
          lastRender = null;
        }
      }

      return { ...proj, scenes, lastRender };
    });

    res.json({ projects: cleaned });
  });

  app.post("/api/projects", (req, res) => {
    const project = req.body as { id?: string };
    if (!project || !project.id) {
      res.status(400).json({ error: "Project payload with id is required." });
      return;
    }
    const projects = readJsonStore<Array<{ id: string }>>(PROJECTS_FILE, []);
    const idx = projects.findIndex((p) => p.id === project.id);
    if (idx >= 0) {
      projects[idx] = project as { id: string };
    } else {
      projects.unshift(project as { id: string });
    }
    writeJsonStore(PROJECTS_FILE, projects);
    res.json({ project });
  });

  app.delete("/api/projects/:id", (req, res) => {
    const projects = readJsonStore<Array<{ id: string }>>(PROJECTS_FILE, []);
    const filtered = projects.filter((p) => p.id !== req.params.id);
    writeJsonStore(PROJECTS_FILE, filtered);
    res.json({ ok: true });
  });

  // ---------------- JAVI Shorts Studio (60-Video Queue & Daily Scheduler) ----------------
  app.get("/api/shorts/state", (_req, res) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      res.json(getShortsDashboardState());
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to load JAVI Shorts queue state.",
      });
    }
  });

  app.patch("/api/shorts/schedule", (req, res) => {
    try {
      const body = (req.body || {}) as {
        enabled?: unknown;
        paused?: unknown;
        timezone?: unknown;
        slot1Time?: unknown;
        slot2Time?: unknown;
        characterApproved?: unknown;
      };
      const state = loadShortsState();

      if (typeof body.enabled === "boolean") {
        if (body.enabled && !state.schedule.prototypeApproved) {
          res.status(400).json({
            error:
              "Approve the Video 1 prototype before enabling the full 60-video schedule.",
          });
          return;
        }
        state.schedule.enabled = body.enabled;
      }

      if (typeof body.paused === "boolean") {
        state.schedule.paused = body.paused;
      }

      if (typeof body.characterApproved === "boolean") {
        state.schedule.characterApproved = body.characterApproved;
      }

      if (typeof body.timezone === "string" && body.timezone.trim()) {
        const tz = body.timezone.trim();
        try {
          new Intl.DateTimeFormat("en-GB", { timeZone: tz }).format(new Date());
          state.schedule.timezone = tz;
        } catch {
          res.status(400).json({ error: `Unsupported timezone: ${tz}` });
          return;
        }
      }

      const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (typeof body.slot1Time === "string") {
        if (!hhmmRegex.test(body.slot1Time.trim())) {
          res.status(400).json({ error: "Slot 1 time must be HH:MM (24-hour)." });
          return;
        }
        state.schedule.slot1Time = body.slot1Time.trim();
      }
      if (typeof body.slot2Time === "string") {
        if (!hhmmRegex.test(body.slot2Time.trim())) {
          res.status(400).json({ error: "Slot 2 time must be HH:MM (24-hour)." });
          return;
        }
        state.schedule.slot2Time = body.slot2Time.trim();
      }

      saveShortsState(state);
      res.json(getShortsDashboardState());
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to update Shorts schedule.",
      });
    }
  });

  app.post("/api/shorts/sync-saved", (req, res) => {
    try {
      const body = (req.body || {}) as {
        shorts?: Array<Record<string, unknown>>;
        schedule?: Record<string, unknown>;
        vaultSummaries?: Array<{
          videoNumber?: unknown;
          fileSizeBytes?: unknown;
          durationSec?: unknown;
          width?: unknown;
          height?: unknown;
          savedAt?: unknown;
        }>;
      };

      const state = loadShortsState();
      let changed = false;

      if (body.schedule && typeof body.schedule === "object") {
        const sc = body.schedule;
        if (typeof sc.prototypeApproved === "boolean" && sc.prototypeApproved) {
          state.schedule.prototypeApproved = true;
          changed = true;
        }
        if (typeof sc.enabled === "boolean") {
          state.schedule.enabled = state.schedule.prototypeApproved
            ? sc.enabled
            : false;
          changed = true;
        }
        if (typeof sc.paused === "boolean") {
          state.schedule.paused = sc.paused;
          changed = true;
        }
        if (typeof sc.timezone === "string" && sc.timezone.trim()) {
          try {
            new Intl.DateTimeFormat("en-GB", { timeZone: sc.timezone.trim() }).format(
              new Date()
            );
            state.schedule.timezone = sc.timezone.trim();
            changed = true;
          } catch {
            // ignore unsupported timezone
          }
        }
        const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
        if (typeof sc.slot1Time === "string" && hhmm.test(sc.slot1Time.trim())) {
          state.schedule.slot1Time = sc.slot1Time.trim();
          changed = true;
        }
        if (typeof sc.slot2Time === "string" && hhmm.test(sc.slot2Time.trim())) {
          state.schedule.slot2Time = sc.slot2Time.trim();
          changed = true;
        }
        if (
          typeof sc.lastRunSlotKey === "string" &&
          sc.lastRunSlotKey.length <= 64 &&
          !state.schedule.lastRunSlotKey
        ) {
          state.schedule.lastRunSlotKey = sc.lastRunSlotKey;
          changed = true;
        }
      }

      const incomingShorts = Array.isArray(body.shorts) ? body.shorts : [];
      for (const raw of incomingShorts) {
        const num = Number(raw?.videoNumber);
        if (!Number.isInteger(num) || num < 1 || num > 60) continue;
        const job = state.jobs.find((j) => j.videoNumber === num);
        if (!job) continue;

        const incomingStatus = String(raw.status || "");
        const allowedStatuses = new Set([
          "script_generated",
          "scenes_generated",
          "failed",
          "ready_to_download",
          "approved",
        ]);
        if (!allowedStatuses.has(incomingStatus)) continue;

        // Never overwrite an active job or downgrade an already completed/approved server job
        if (getActiveShortsJobNumber() === num) continue;
        const localCompleted =
          job.status === "ready_to_download" || job.status === "approved";
        const incomingCompleted =
          incomingStatus === "ready_to_download" || incomingStatus === "approved";

        if (job.status === "approved") continue;
        if (localCompleted && !incomingCompleted) continue;

        // Upgrade or restore from saved cloud record
        if (
          !localCompleted ||
          (job.status === "ready_to_download" && incomingStatus === "approved")
        ) {
          job.status = incomingStatus as typeof job.status;
          job.attempts =
            typeof raw.attempts === "number"
              ? Math.max(job.attempts, raw.attempts)
              : Math.max(job.attempts, 1);
          job.lastError =
            typeof raw.lastError === "string" && !incomingCompleted
              ? raw.lastError
              : null;
          if (typeof raw.scriptTitle === "string") job.scriptTitle = raw.scriptTitle;
          if (typeof raw.hookSummary === "string") job.hookSummary = raw.hookSummary;
          if (typeof raw.researchSummary === "string") {
            job.researchSummary = raw.researchSummary;
          }
          if (
            Array.isArray(raw.scenes) &&
            raw.scenes.length > 0 &&
            (job.scenes.length === 0 || (!localCompleted && incomingCompleted))
          ) {
            job.scenes = raw.scenes as typeof job.scenes;
          }
          if (typeof raw.durationSec === "number") job.durationSec = raw.durationSec;
          if (typeof raw.width === "number") job.width = raw.width;
          if (typeof raw.height === "number") job.height = raw.height;
          if (typeof raw.fps === "number") job.fps = raw.fps;
          if (typeof raw.videoCodec === "string") job.videoCodec = raw.videoCodec;
          if (typeof raw.audioCodec === "string") job.audioCodec = raw.audioCodec;
          if (typeof raw.fileSizeBytes === "number") {
            job.fileSizeBytes = raw.fileSizeBytes;
          }
          if (typeof raw.qaPassed === "boolean") job.qaPassed = raw.qaPassed;
          if (Array.isArray(raw.qaChecks) && raw.qaChecks.length > 0) {
            job.qaChecks = raw.qaChecks as typeof job.qaChecks;
          }
          if (typeof raw.completedAt === "string") job.completedAt = raw.completedAt;
          if (typeof raw.approvedAt === "string") job.approvedAt = raw.approvedAt;
          if (num === 1 && incomingCompleted && incomingStatus === "approved") {
            state.schedule.prototypeApproved = true;
          }
          changed = true;
        }
      }

      // Also reconcile IndexedDB local vault summaries if Firestore wasn't signed in yet
      const vaults = Array.isArray(body.vaultSummaries) ? body.vaultSummaries : [];
      for (const v of vaults) {
        const num = Number(v?.videoNumber);
        if (!Number.isInteger(num) || num < 1 || num > 60) continue;
        const job = state.jobs.find((j) => j.videoNumber === num);
        if (!job) continue;
        if (getActiveShortsJobNumber() === num) continue;

        if (job.status !== "ready_to_download" && job.status !== "approved") {
          job.status = "ready_to_download";
          job.qaPassed = true;
          job.lastError = null;
          if (typeof v.fileSizeBytes === "number" && v.fileSizeBytes > 0) {
            job.fileSizeBytes = v.fileSizeBytes;
          }
          if (typeof v.durationSec === "number" && v.durationSec > 0) {
            job.durationSec = v.durationSec;
          }
          if (typeof v.width === "number" && v.width > 0) job.width = v.width;
          if (typeof v.height === "number" && v.height > 0) job.height = v.height;
          if (!job.completedAt && typeof v.savedAt === "string") {
            job.completedAt = v.savedAt;
          }
          changed = true;
        }
      }

      if (changed) {
        saveShortsState(state);
      }
      res.json(getShortsDashboardState());
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to sync saved Shorts state.",
      });
    }
  });

  app.post("/api/shorts/generate/:videoNumber", async (req, res) => {
    const videoNumber = Number(req.params.videoNumber);
    if (!Number.isInteger(videoNumber) || videoNumber < 1 || videoNumber > 60) {
      res.status(400).json({ error: "Video number must be between 1 and 60." });
      return;
    }

    const currentActive = getActiveShortsJobNumber();
    if (currentActive !== null) {
      res.status(409).json({
        error: `Video #${String(currentActive).padStart(
          2,
          "0"
        )} is currently running. Wait for it to finish before starting another.`,
      });
      return;
    }

    const body = (req.body || {}) as { force?: unknown };
    const force = body.force === true || req.query.force === "1";

    const state = loadShortsState();
    const existingJob = state.jobs.find((j) => j.videoNumber === videoNumber);
    if (
      existingJob &&
      (existingJob.status === "ready_to_download" ||
        existingJob.status === "approved") &&
      !force
    ) {
      res.status(409).json({
        alreadyGenerated: true,
        error: `Video #${String(videoNumber).padStart(
          2,
          "0"
        )} is already generated and saved. Regenerate explicitly only if you want to overwrite it.`,
        ...getShortsDashboardState(),
      });
      return;
    }

    const waitMode = req.query.wait === "1";
    if (waitMode) {
      try {
        const job = await runShortProductionJob(videoNumber, { force });
        res.json({ job, ...getShortsDashboardState() });
      } catch (err) {
        const { status, message } = extractApiError(err);
        res.status(status).json({ error: message, ...getShortsDashboardState() });
      }
      return;
    }

    // Trigger in background so Android browsers receive immediate feedback and poll cleanly (errors persist to job.lastError)
    runShortProductionJob(videoNumber, { force }).catch((err) => {
      console.log(
        `[JAVI Shorts] Video #${videoNumber} halted:`,
        err instanceof Error ? err.message : err
      );
    });
    res.status(202).json({ accepted: true, videoNumber, ...getShortsDashboardState() });
  });

  app.post("/api/shorts/restore-mp4/:videoNumber", (req, res) => {
    const videoNumber = Number(req.params.videoNumber);
    if (!Number.isInteger(videoNumber) || videoNumber < 1 || videoNumber > 60) {
      res.status(400).json({ error: "Video number must be between 1 and 60." });
      return;
    }

    const currentActive = getActiveShortsJobNumber();
    if (currentActive !== null) {
      res.status(409).json({
        error: `Video #${String(currentActive).padStart(
          2,
          "0"
        )} is currently running. Wait for it to finish before restoring another.`,
      });
      return;
    }

    const state = loadShortsState();
    const existingJob = state.jobs.find((j) => j.videoNumber === videoNumber);
    if (!existingJob || existingJob.scenes.length < 3) {
      res.status(400).json({
        error: `Video #${String(videoNumber).padStart(
          2,
          "0"
        )} does not have a saved script to restore from yet.`,
      });
      return;
    }

    runShortProductionJob(videoNumber, { restoreMp4Only: true }).catch((err) => {
      console.log(
        `[JAVI Shorts] Restore MP4 #${videoNumber} halted:`,
        err instanceof Error ? err.message : err
      );
    });
    res.status(202).json({ accepted: true, videoNumber, ...getShortsDashboardState() });
  });

  app.post("/api/shorts/approve/:videoNumber", (req, res) => {
    const videoNumber = Number(req.params.videoNumber);
    if (!Number.isInteger(videoNumber) || videoNumber < 1 || videoNumber > 60) {
      res.status(400).json({ error: "Video number must be between 1 and 60." });
      return;
    }

    const body = (req.body || {}) as { enableSchedule?: unknown };
    const state = loadShortsState();
    const job = state.jobs.find((j) => j.videoNumber === videoNumber);
    if (!job) {
      res.status(404).json({ error: "Video not found." });
      return;
    }
    if (job.status !== "ready_to_download" && job.status !== "approved") {
      res.status(400).json({
        error:
          "Only videos that passed Quality Check (Ready to download) can be approved.",
      });
      return;
    }

    const now = new Date().toISOString();
    job.status = "approved";
    job.approvedAt = job.approvedAt || now;
    job.updatedAt = now;

    if (videoNumber === 1) {
      state.schedule.prototypeApproved = true;
      if (body.enableSchedule === true) {
        state.schedule.enabled = true;
        state.schedule.paused = false;
      }
    }

    saveShortsState(state);
    res.json(getShortsDashboardState());
  });

  app.post("/api/shorts/upload-character", (req, res) => {
    try {
      const body = (req.body || {}) as { dataBase64?: unknown };
      const rawData =
        typeof body.dataBase64 === "string" ? body.dataBase64.trim() : "";
      const match = rawData.match(
        /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i
      );
      if (!match) {
        res.status(400).json({
          error: "Upload a valid PNG, JPG, or WebP JAVI character reference.",
        });
        return;
      }

      const buf = Buffer.from(match[2], "base64");
      if (buf.length < 60 || buf.length > 10 * 1024 * 1024) {
        res
          .status(400)
          .json({ error: "Image size must be between 60 bytes and 10 MB." });
        return;
      }

      const ext = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
      const imageUrl = saveImageFile(`javi_reference_${Date.now()}.${ext}`, buf);
      const state = loadShortsState();
      state.schedule.characterRefUrl = imageUrl;
      state.schedule.characterApproved = true;
      saveShortsState(state);

      res.json(getShortsDashboardState());
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : "Failed to save character reference image.",
      });
    }
  });

  app.post("/api/shorts/scheduler/tick", async (_req, res) => {
    try {
      const tickResult = await runScheduledDoualaTick();
      res.json({ ...tickResult, ...getShortsDashboardState() });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Scheduler tick failed.",
      });
    }
  });

  app.get("/api/shorts/download-all.zip", (req, res) => {
    const state = loadShortsState();
    const resolvedShortsRoot = path.resolve(SHORTS_DIR);
    const completed = state.jobs.filter((j) => {
      if (j.status !== "ready_to_download" && j.status !== "approved") return false;
      const diskPath = path.resolve(getShortMp4DiskPath(j.outputFilename));
      return (
        diskPath.startsWith(resolvedShortsRoot + path.sep) &&
        fs.existsSync(diskPath) &&
        fs.statSync(diskPath).isFile()
      );
    });

    if (completed.length === 0) {
      res.status(404).json({
        error: "No completed MP4 videos are ready for ZIP export yet.",
      });
      return;
    }

    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="JAVI_Shorts_Bundle.zip"'
    );
    res.setHeader("Cache-Control", "no-store");

    const archive = new ZipArchive({ zlib: { level: 1 } });
    archive.on("error", (err: ArchiverError) => {
      if (!res.headersSent) {
        res.status(500).json({ error: err.message });
      } else {
        res.destroy();
      }
    });
    archive.pipe(res);

    for (const job of completed) {
      const diskPath = path.resolve(getShortMp4DiskPath(job.outputFilename));
      archive.file(diskPath, { name: job.outputFilename });
    }

    archive.finalize();
  });

  // Persistent Character Library CRUD
  app.get("/api/characters", (_req, res) => {
    const characters = readJsonStore<unknown[]>(CHARACTERS_FILE, []);
    res.json({ characters });
  });

  app.post("/api/characters", (req, res) => {
    const character = req.body as { id?: string };
    if (!character || !character.id) {
      res.status(400).json({ error: "Character payload with id is required." });
      return;
    }
    const characters = readJsonStore<Array<{ id: string }>>(
      CHARACTERS_FILE,
      []
    );
    const idx = characters.findIndex((c) => c.id === character.id);
    if (idx >= 0) {
      characters[idx] = character as { id: string };
    } else {
      characters.unshift(character as { id: string });
    }
    writeJsonStore(CHARACTERS_FILE, characters);
    res.json({ character });
  });

  app.delete("/api/characters/:id", (req, res) => {
    const characters = readJsonStore<Array<{ id: string }>>(
      CHARACTERS_FILE,
      []
    );
    const filtered = characters.filter((c) => c.id !== req.params.id);
    writeJsonStore(CHARACTERS_FILE, filtered);
    res.json({ ok: true });
  });

  // AI Research Agent + Storyboard Agent (gemini-4-hydrogen + Google Search Grounding)
  app.post("/api/studio/generate-plan", async (req, res) => {
    try {
      const body = (req.body || {}) as {
        topic?: string;
        sourceText?: string;
        audience?: string;
        targetDurationSec?: number;
        orientation?: string;
        visualStyle?: string;
        narrationStyle?: string;
        characterName?: string;
        companionName?: string;
        companionRole?: string;
      };

      const topic = (body.topic || "").trim();
      const sourceText = (body.sourceText || "").trim();
      if (!topic && !sourceText) {
        res
          .status(400)
          .json({ error: "Provide a topic or source script/article." });
        return;
      }

      const targetDurationSec = Math.max(
        30,
        Math.min(600, Number(body.targetDurationSec) || 45)
      );
      const sceneCount = Math.max(
        4,
        Math.min(12, Math.round(targetDurationSec / 6.5))
      );
      const targetWords = Math.round((targetDurationSec / 60) * 150);
      const primaryHost = (body.characterName || "Javi").trim() || "Javi";
      const companionHost =
        (body.companionName || (primaryHost === "Alex" ? "Maya" : "Alex")).trim();
      const companionRole =
        (body.companionRole || "Curious Co-Host").trim();

      // Step 1: Dedicated Research Agent
      const { researchSummary, researchSources } = await runResearchAgent({
        topic,
        sourceText,
        audience: body.audience,
      });

      // Step 2: Dedicated Storyboard & Visual Direction Agent
      const prompt = `Create a complete dual-host animated stickman explainer video production plan tailored specifically to the researched facts below.
Topic: ${topic || "Based on provided script/article"}
Source notes or script: ${sourceText || "None provided — use the researched facts below."}
Researched Facts & Context:
${researchSummary || "Research the topic accurately using technical and domain knowledge."}

Target Audience: ${body.audience || "Beginners and curious general viewers"}
Target Duration: ${targetDurationSec} seconds (~${targetWords} spoken words total across ${sceneCount} scenes; keep total pacing right around ${targetDurationSec} seconds)
Aspect Ratio: ${body.orientation || "9:16"}
Visual Style: ${body.visualStyle || "minimal_line"}
Narration Style: ${body.narrationStyle || "Educational, friendly, energetic"}
Primary Host: ${primaryHost} (speaker: "primary")
Companion Co-Host: ${companionHost} (${companionRole}, speaker: "companion") — BOTH hosts appear together in every scene!

Rules:
1. Write crisp, natural spoken dialogue alternating between "${primaryHost}" (speaker: "primary", explains mechanisms/facts) and "${companionHost}" (speaker: "companion", asks curious beginner questions, voices common misconceptions, or connects analogies). At least 2 scenes MUST use speaker: "companion" and at least 2 scenes MUST use speaker: "primary".
2. Scene 1 MUST deliver a <= 12-word spoken hook with the topic in the first 5 words (no "Today we're talking about" or "Have you ever wondered" intros), paired with a distinct <= 6-word on-screen headline that adds contrast rather than repeating the voiceover. Include a mid-video re-hook / surprise around the halfway scene.
3. Human speech only: NEVER use em-dashes (—) or AI buzzwords ("unlock", "seamless", "game-changer", "delve"). Keep sentences short (4 to 14 words), conversational, and spoken directly to "you".
4. Tailor EVERY scene's visuals and components strictly to THIS topic and description. Never reuse unrelated templates (do NOT use LED/resistor circuit visuals unless the topic is actually about LEDs/circuits/resistors!).
3. Choose the best visualType for each scene from:
   - "custom_illustration": bespoke topic-specific realistic component photo or detailed cutaway diagram (RECOMMENDED for most scenes featuring physical parts, electronics, hardware, science, nature, or inventions)
   - "formula_board": whiteboard showing topic-specific equations, numbers, or rules
   - "comparison_split": side-by-side comparison using 6 diagramLabels: [Left Title, Left Metric, Left Takeaway, Right Title, Right Metric, Right Takeaway]
   - "diagram_flow": 3-step connected cause-and-effect block diagram using diagramLabels
   - "character_scene": presenter speaking/demonstrating key ideas alongside an illustrated card
   - "cta_card": closing takeaway and call to action
   - "circuit_direct_led" / "circuit_series_resistor" / "water_pipe_analogy": ONLY if the topic specifically covers LEDs, resistors, or fluid flow restriction.
4. Choose characterAction (for ${primaryHost}) and companionAction (for ${companionHost}) from: "idle", "walking", "pointing", "thinking", "shocked", "explaining", "celebrating", "holding_tool", "writing_board", "waving".
5. Choose characterEmotion (for ${primaryHost}) and companionEmotion (for ${companionHost}) from: "neutral", "happy", "confused", "surprised", "focused", "excited".
6. Set speaker to "primary" or "companion", and speakerName to "${primaryHost}" or "${companionHost}".
7. Choose cameraMotion from: "static", "slow_push", "pan_left", "pan_right", "shake".
8. Choose transition from: "fade", "slide", "cut".
9. Choose sfx from: "none", "pop", "whoosh", "spark", "ding", "warning", "click".
10. Populate diagramLabels (3-6 short crisp labels relevant to that scene — for comparison_split provide 6 labels: Left Title, Left Value, Left Subtext, Right Title, Right Value, Right Subtext).
11. Populate imagePrompt: a concrete, detailed visual description of the exact physical component, hardware, mechanism, and callouts for THIS scene.
12. Populate componentPhotoQuery: a concise 2-4 word tangible physical noun phrase for looking up a real photograph of the component or subject (e.g., "electrolytic capacitor", "silicon solar cell", "brushless electric motor", "integrated circuit").
13. Populate modelVideoPrompt for Mode A AI video generators.`;

      const planSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          hookSummary: { type: Type.STRING },
          voiceDirection: { type: Type.STRING },
          scenes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                speaker: { type: Type.STRING },
                speakerName: { type: Type.STRING },
                narration: { type: Type.STRING },
                durationSec: { type: Type.NUMBER },
                visualType: { type: Type.STRING },
                characterAction: { type: Type.STRING },
                characterEmotion: { type: Type.STRING },
                companionAction: { type: Type.STRING },
                companionEmotion: { type: Type.STRING },
                cameraMotion: { type: Type.STRING },
                transition: { type: Type.STRING },
                sfx: { type: Type.STRING },
                headline: { type: Type.STRING },
                diagramLabels: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                visualMetaphor: { type: Type.STRING },
                imagePrompt: { type: Type.STRING },
                componentPhotoQuery: { type: Type.STRING },
                modelVideoPrompt: { type: Type.STRING },
              },
              required: [
                "title",
                "speaker",
                "speakerName",
                "narration",
                "durationSec",
                "visualType",
                "characterAction",
                "characterEmotion",
                "companionAction",
                "companionEmotion",
                "cameraMotion",
                "transition",
                "sfx",
                "headline",
                "diagramLabels",
                "visualMetaphor",
                "imagePrompt",
                "componentPhotoQuery",
                "modelVideoPrompt",
              ],
            },
          },
        },
        required: ["title", "hookSummary", "voiceDirection", "scenes"],
      };

      const systemInstruction =
        `You are an expert dual-host stickman animation director, storyboarder, and educational scriptwriter crafting natural conversations between ${primaryHost} and ${companionHost}. Return valid structured JSON matching the schema precisely.`;

      let response;
      const storyboardLabel = `Storyboard: ${(topic || "Custom Script").slice(0, 48)}`;
      try {
        response = await runWithAiPool(
          (ai) =>
            ai.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: prompt,
              config: {
                systemInstruction,
                responseMimeType: "application/json",
                responseSchema: planSchema,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
            }),
          {
            agentRole: "storyboarder",
            taskLabel: storyboardLabel,
            modelName: "gemini-4-hydrogen",
          }
        );
      } catch (primaryErr) {
        const msg =
          primaryErr instanceof Error ? primaryErr.message.toLowerCase() : "";
        const isTransient =
          msg.includes("503") ||
          msg.includes("429") ||
          msg.includes("quota") ||
          msg.includes("unavailable") ||
          msg.includes("high demand");
        if (!isTransient) throw primaryErr;

        response = await runWithAiPool(
          (ai) =>
            ai.models.generateContent({
              model: "gemini-3.1-flash-lite",
              contents: prompt,
              config: {
                systemInstruction,
                responseMimeType: "application/json",
                responseSchema: planSchema,
              },
            }),
          {
            agentRole: "storyboarder",
            taskLabel: `${storyboardLabel} (Fallback Model)`,
            modelName: "gemini-3.1-flash-lite",
          }
        );
      }

      const parsed = JSON.parse((response.text || "{}").trim());
      res.json({
        ...parsed,
        researchSummary,
        researchSources,
      });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Specialist Image Agent: Fetches realistic verified component photos or generates rich shaded component diagrams
  app.post("/api/studio/generate-scene-image", async (req, res) => {
    try {
      const body = (req.body || {}) as {
        projectId?: string;
        sceneId?: string;
        topic?: string;
        researchSummary?: string;
        sceneTitle?: string;
        narration?: string;
        imagePrompt?: string;
        componentPhotoQuery?: string;
        diagramLabels?: string[];
        visualStyle?: string;
        imageMode?: "auto" | "realistic" | "diagram" | "uploaded";
      };

      const promptDesc = (
        body.imagePrompt ||
        body.narration ||
        body.sceneTitle ||
        ""
      ).trim();
      const queryHint = (body.componentPhotoQuery || "").trim();

      if (!promptDesc && !queryHint) {
        res.status(400).json({ error: "Scene description or component query is required." });
        return;
      }

      const result = await runImageAgent({
        projectId: body.projectId || "proj",
        sceneId: body.sceneId || "scene",
        topic: body.topic,
        researchSummary: body.researchSummary,
        sceneTitle: body.sceneTitle,
        narration: body.narration,
        imagePrompt: promptDesc || queryHint,
        componentPhotoQuery: queryHint || undefined,
        diagramLabels: body.diagramLabels,
        visualStyle: body.visualStyle,
        imageMode: body.imageMode || "auto",
      });

      res.json(result);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Upload Custom Component Photo / SVG directly for a scene
  app.post("/api/studio/upload-scene-image", (req, res) => {
    try {
      const body = (req.body || {}) as {
        projectId?: string;
        sceneId?: string;
        dataBase64?: string;
      };

      const rawData = typeof body.dataBase64 === "string" ? body.dataBase64.trim() : "";
      const match = rawData.match(
        /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/i
      );
      if (!match) {
        res.status(400).json({
          error: "Provide a valid base64 PNG, JPG, WebP, or SVG image.",
        });
        return;
      }

      const mimeSub = match[1].toLowerCase();
      const buf = Buffer.from(match[2], "base64");
      if (buf.length < 60 || buf.length > 15 * 1024 * 1024) {
        res.status(400).json({
          error: "Image size must be between 60 bytes and 15 MB.",
        });
        return;
      }

      const safeProj = (body.projectId || "proj").replace(/[^a-zA-Z0-9_-]/g, "");
      const safeScene = (body.sceneId || "scene").replace(/[^a-zA-Z0-9_-]/g, "");

      if (mimeSub === "svg+xml") {
        const cleanSvg = sanitizeSvgMarkup(buf.toString("utf8"));
        if (!cleanSvg) {
          res.status(400).json({ error: "Uploaded SVG file is invalid." });
          return;
        }
        const imageUrl = saveImageFile(
          `${safeProj}_${safeScene}_upload_${Date.now()}.svg`,
          cleanSvg
        );
        res.json({
          imageUrl,
          imageMode: "uploaded",
          imageSourceLabel: "Uploaded Custom SVG",
        });
        return;
      }

      const ext = mimeSub === "jpeg" ? "jpg" : mimeSub;
      const imageUrl = saveImageFile(
        `${safeProj}_${safeScene}_upload_${Date.now()}.${ext}`,
        buf
      );
      res.json({
        imageUrl,
        imageMode: "uploaded",
        imageSourceLabel: "Uploaded Custom Image",
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to save uploaded image.",
      });
    }
  });

  // Multi-Language Translation API
  app.post("/api/studio/translate-project", async (req, res) => {
    try {
      const body = (req.body || {}) as {
        scenes?: Array<{
          id: string;
          narration: string;
          title: string;
          headline: string;
          diagramLabels: string[];
        }>;
        targetLanguage?: string;
      };

      const scenes = Array.isArray(body.scenes) ? body.scenes : [];
      const targetLanguage = (body.targetLanguage || "").trim();
      if (scenes.length === 0 || !targetLanguage) {
        res.status(400).json({ error: "Scenes array and target language are required." });
        return;
      }

      const translationPrompt = `Translate the following educational animation project scenes into fluent, natural ${targetLanguage} suitable for professional video narration and on-screen cards.
Preserve exact meaning, tone, and formatting intent.

Scenes JSON:
${JSON.stringify(scenes, null, 2)}

Return a JSON object with a property "translatedScenes" containing an array of objects with the exact same structure:
[{ "id": "...", "title": "...", "narration": "...", "headline": "...", "diagramLabels": ["..."] }]`;

      const translationSchema = {
        type: Type.OBJECT,
        properties: {
          translatedScenes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                title: { type: Type.STRING },
                narration: { type: Type.STRING },
                headline: { type: Type.STRING },
                diagramLabels: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ["id", "title", "narration", "headline", "diagramLabels"],
            },
          },
        },
        required: ["translatedScenes"],
      };

      const callTranslate = (model: string) =>
        runWithAiPool(
          (ai) =>
            ai.models.generateContent({
              model,
              contents: translationPrompt,
              config: {
                systemInstruction:
                  "You are a professional audiovisual translator and localization expert. Return valid JSON.",
                responseMimeType: "application/json",
                responseSchema: translationSchema,
                ...(model === "gemini-4-hydrogen"
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
              },
            }),
          {
            agentRole: "translator",
            taskLabel: `Translate (${scenes.length} scenes) -> ${targetLanguage}`,
            modelName: model,
          }
        );

      let response;
      try {
        response = await callTranslate("gemini-4-hydrogen");
      } catch {
        response = await callTranslate("gemini-3.1-flash-lite");
      }

      const parsed = JSON.parse((response.text || "{}").trim());
      res.json(parsed);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Real Gemini Voiceover Agent (TTS)
  app.post("/api/tts/generate", async (req, res) => {
    try {
      const body = (req.body || {}) as {
        projectId?: string;
        sceneId?: string;
        model?: string;
        text?: string;
        voiceDirection?: string;
        voiceName?: string;
      };

      const requestedModel = body.model || "gemini-3.8-flash-lite-tts";
      if (!ALLOWED_TTS_MODELS.has(requestedModel)) {
        res.status(400).json({ error: "Unsupported TTS model selected." });
        return;
      }

      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) {
        res.status(400).json({ error: "Narration text cannot be empty." });
        return;
      }

      const voiceName =
        typeof body.voiceName === "string" && ALLOWED_VOICES.has(body.voiceName)
          ? body.voiceName
          : "Puck";

      const result = await runVoiceAgent({
        projectId: body.projectId || "proj",
        sceneId: body.sceneId || "clip",
        model: requestedModel,
        text,
        voiceDirection: body.voiceDirection,
        voiceName,
      });

      res.json(result);
    } catch (err) {
      const { status, message, retryAfterSeconds } = extractApiError(err);
      res.status(status).json({ error: message, retryAfterSeconds });
    }
  });

  // General Manager Verification & Auto-Restart Agent
  app.post("/api/studio/gm-verify-and-repair", async (req, res) => {
    try {
      const body = (req.body || {}) as {
        project?: AuditProjectInput;
        autoRepair?: boolean;
      };

      if (!body.project || !body.project.id || !Array.isArray(body.project.scenes)) {
        res.status(400).json({
          error: "Valid project object with id and scenes array is required.",
        });
        return;
      }

      const result = await runGeneralManagerVerifyAndRepair(
        body.project,
        body.autoRepair !== false
      );
      res.json(result);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Real MP4 Render Job Pipeline (Frame upload + Mixed Audio WAV + FFmpeg + FFprobe QA)
  app.post("/api/render/start", (req, res) => {
    const jobId = `render_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const jobDir = getRenderJobDir(jobId);
    const framesDir = path.join(jobDir, "frames");
    fs.mkdirSync(framesDir, { recursive: true });
    res.json({ jobId, createdAt: new Date().toISOString() });
  });

  app.post("/api/render/:jobId/frames", (req, res) => {
    try {
      const jobDir = getRenderJobDir(req.params.jobId);
      const framesDir = path.join(jobDir, "frames");
      if (!fs.existsSync(framesDir)) {
        fs.mkdirSync(framesDir, { recursive: true });
      }

      const { frames, ext } = req.body as {
        frames?: Array<{ index: number; dataBase64: string }>;
        ext?: "jpg" | "png";
      };

      if (!Array.isArray(frames) || frames.length === 0) {
        res.status(400).json({ error: "No frames provided in batch." });
        return;
      }

      const frameExt = ext === "png" ? "png" : "jpg";
      for (const frame of frames) {
        const cleanB64 = frame.dataBase64.replace(
          /^data:image\/[a-zA-Z]+;base64,/,
          ""
        );
        const fileName = `frame_${String(frame.index).padStart(5, "0")}.${frameExt}`;
        fs.writeFileSync(
          path.join(framesDir, fileName),
          Buffer.from(cleanB64, "base64")
        );
      }

      res.json({ received: frames.length });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to save frames.",
      });
    }
  });

  const rawOctetParser = express.raw({
    type: "application/octet-stream",
    limit: "25mb",
  });

  // Binary packed frame batch upload: [uint32LE index, uint32LE byteLen, ...bytes]
  app.post("/api/render/:jobId/frames-bin", rawOctetParser, (req, res) => {
    try {
      const jobDir = getRenderJobDir(req.params.jobId);
      const framesDir = path.join(jobDir, "frames");
      if (!fs.existsSync(framesDir)) {
        fs.mkdirSync(framesDir, { recursive: true });
      }

      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length < 8) {
        res.status(400).json({ error: "Invalid binary frame batch payload." });
        return;
      }

      const reqExt = typeof req.query.ext === "string" ? req.query.ext : "webp";
      const frameExt =
        reqExt === "png" ? "png" : reqExt === "jpg" ? "jpg" : "webp";

      let offset = 0;
      let received = 0;
      while (offset + 8 <= buf.length) {
        const index = buf.readUInt32LE(offset);
        const byteLen = buf.readUInt32LE(offset + 4);
        offset += 8;
        if (byteLen === 0 || byteLen > 10 * 1024 * 1024 || offset + byteLen > buf.length) {
          res.status(400).json({ error: "Corrupted frame length in binary batch." });
          return;
        }
        const fileName = `frame_${String(index).padStart(5, "0")}.${frameExt}`;
        fs.writeFileSync(
          path.join(framesDir, fileName),
          buf.subarray(offset, offset + byteLen)
        );
        offset += byteLen;
        received += 1;
      }

      res.json({ received });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to save binary frames.",
      });
    }
  });

  // Binary Annex-B H.264 stream upload (supports chunked append)
  app.post("/api/render/:jobId/video-h264", rawOctetParser, (req, res) => {
    try {
      const jobDir = getRenderJobDir(req.params.jobId);
      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        res.status(400).json({ error: "Empty H.264 stream chunk." });
        return;
      }
      const h264Path = path.join(jobDir, "video.h264");
      const append = req.query.append === "1";
      if (append) {
        fs.appendFileSync(h264Path, buf);
      } else {
        fs.writeFileSync(h264Path, buf);
      }
      res.json({ ok: true, bytes: buf.length });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to save H.264 stream.",
      });
    }
  });

  app.post("/api/render/:jobId/audio", (req, res) => {
    try {
      const jobDir = getRenderJobDir(req.params.jobId);
      const { audioBase64 } = req.body as { audioBase64?: string };
      if (!audioBase64) {
        res.status(400).json({ error: "Missing audioBase64 payload." });
        return;
      }
      const clean = audioBase64.replace(/^data:audio\/[a-zA-Z0-9]+;base64,/, "");
      const wavPath = path.join(jobDir, "mixed_audio.wav");
      fs.writeFileSync(wavPath, Buffer.from(clean, "base64"));
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to save mixed audio.",
      });
    }
  });

  app.post("/api/render/:jobId/audio-bin", rawOctetParser, (req, res) => {
    try {
      const jobDir = getRenderJobDir(req.params.jobId);
      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length < 44) {
        res.status(400).json({ error: "Invalid binary WAV audio payload." });
        return;
      }
      const wavPath = path.join(jobDir, "mixed_audio.wav");
      fs.writeFileSync(wavPath, buf);
      res.json({ ok: true, bytes: buf.length });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to save binary audio.",
      });
    }
  });

  app.post("/api/render/:jobId/finalize", async (req, res) => {
    try {
      const jobId = req.params.jobId.replace(/[^a-zA-Z0-9_-]/g, "");
      const jobDir = getRenderJobDir(jobId);
      const framesDir = path.join(jobDir, "frames");
      const h264Path = path.join(jobDir, "video.h264");
      const wavPath = path.join(jobDir, "mixed_audio.wav");
      const outputMp4Path = path.join(jobDir, "output.mp4");
      const thumbnailPath = path.join(jobDir, "thumbnail.png");

      const { fps, ext } = (req.body || {}) as {
        fps?: number;
        ext?: "jpg" | "png" | "webp";
      };
      const frameRate = Number(fps) || 24;
      const frameExt =
        ext === "png" ? "png" : ext === "webp" ? "webp" : "jpg";

      const hasH264Stream =
        fs.existsSync(h264Path) && fs.statSync(h264Path).size > 256;

      let logs = "";
      if (hasH264Stream) {
        const resMux = await encodeMp4FromH264Stream({
          h264Path,
          fps: frameRate,
          audioWavPath: fs.existsSync(wavPath) ? wavPath : null,
          outputMp4Path,
          thumbnailPath,
        });
        logs = resMux.logs;
      } else {
        const frameFiles = fs.existsSync(framesDir)
          ? fs.readdirSync(framesDir).filter((f) => f.endsWith(`.${frameExt}`))
          : [];

        if (frameFiles.length === 0) {
          res.status(400).json({ error: "No rendered frames found for job." });
          return;
        }

        const resEnc = await encodeMp4FromFrames({
          framesDir,
          frameExt,
          fps: frameRate,
          audioWavPath: fs.existsSync(wavPath) ? wavPath : null,
          outputMp4Path,
          thumbnailPath,
        });
        logs = resEnc.logs;
      }

      const probe = await probeMp4File(outputMp4Path);

      // Clean up temporary frame/stream files to save disk space after verified encode
      fs.rmSync(framesDir, { recursive: true, force: true });
      fs.rmSync(h264Path, { force: true });

      res.json({
        jobId,
        mp4Url: `/storage/renders/${jobId}/output.mp4`,
        thumbnailUrl: fs.existsSync(thumbnailPath)
          ? `/storage/renders/${jobId}/thumbnail.png`
          : null,
        audioUrl: fs.existsSync(wavPath)
          ? `/storage/renders/${jobId}/mixed_audio.wav`
          : null,
        probe,
        logs: logs.slice(-2500),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "FFmpeg render failed.",
      });
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  const distDir = path.resolve(__dirname, "dist");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Stickman AI Studio listening on http://0.0.0.0:${port}`);
    startShortsDailyScheduler();
  });
}

createApp();
