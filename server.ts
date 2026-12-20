import { ThinkingLevel, Type } from "@google/genai";
import { ZipArchive, type ArchiverError } from "archiver";
import cookieParser from "cookie-parser";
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
  extendStoryboardScenes,
  extractApiError,
  fetchVidIqTrendingSeo,
  generateStoryboardPlan,
  getAgentMonitorSnapshot,
  refreshAgentPoolKeys,
  resetAgentPoolCooldowns,
  rotateAgentPoolSlot,
  runGeneralManagerVerifyAndRepair,
  runImageAgent,
  runVoiceAgent,
  runWithAiPool,
  sanitizeSvgMarkup,
  updateAgentSlotBudget,
  type VidIqTrendingSeoResult,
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
  getAdaptiveTargetDurationSec,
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
import { registerSocialOAuthRoutes } from "./server/socialOAuthRoutes.ts";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function createApp() {
  ensureStorageDirs();

  const app = express();
  // Trust Nginx reverse proxy so Secure; SameSite=None cookies are emitted over HTTPS
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "35mb" }));
  app.use(cookieParser());

  // Multi-user TikTok & Facebook OAuth 2.0 and publishing proxy routes
  registerSocialOAuthRoutes(app);

  // TikTok Developers URL prefix verification signatures
  app.get(
    [
      "/tiktokLH3uNkY4WaBJX3EZ8iux4mktSU6zSokY.txt",
      "/terms/tiktokLH3uNkY4WaBJX3EZ8iux4mktSU6zSokY.txt",
      "/privacy/tiktokLH3uNkY4WaBJX3EZ8iux4mktSU6zSokY.txt",
    ],
    (_req, res) => {
      res
        .status(200)
        .type("text/plain; charset=utf-8")
        .send("tiktok-developers-site-verification=LH3uNkY4WaBJX3EZ8iux4mktSU6zSokY");
    }
  );

  app.get(
    [
      "/tiktokngzCBJENJbtf08sjC5Oe1VE8zNXclD2G.txt",
      "/terms/tiktokngzCBJENJbtf08sjC5Oe1VE8zNXclD2G.txt",
      "/privacy/tiktokngzCBJENJbtf08sjC5Oe1VE8zNXclD2G.txt",
      "/terms-and-conditions/tiktokngzCBJENJbtf08sjC5Oe1VE8zNXclD2G.txt",
      "/terms-of-service/tiktokngzCBJENJbtf08sjC5Oe1VE8zNXclD2G.txt",
      "/privacy-policy/tiktokngzCBJENJbtf08sjC5Oe1VE8zNXclD2G.txt",
    ],
    (_req, res) => {
      res
        .status(200)
        .type("text/plain; charset=utf-8")
        .send("tiktok-developers-site-verification=ngzCBJENJbtf08sjC5Oe1VE8zNXclD2G");
    }
  );

  // Public legal pages required for TikTok & Meta OAuth developer registration
  app.get(["/privacy", "/privacy/"], (_req, res) => {
    res
      .type("html")
      .send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Privacy Policy — 2BigExplainer (Signal Studio)</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.65; color: #121316; background: #fafaf8; margin: 0; padding: 32px 20px; }
      main { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #e3e4df; border-radius: 12px; padding: 32px; }
      h1 { font-size: 24px; margin: 0 0 8px; }
      h2 { font-size: 16px; margin: 24px 0 8px; }
      p, li { font-size: 14px; color: #33363d; }
      .meta { font-size: 12px; color: #6e737d; margin-bottom: 24px; }
      a { color: #15803d; }
    </style>
  </head>
  <body>
    <main>
      <h1>Privacy Policy</h1>
      <p class="meta">2BigExplainer (Signal Studio) · Last updated: December 20, 2026</p>
      <p>2BigExplainer helps creators produce educational videos and optionally publish them to their own TikTok drafts or Facebook Pages.</p>
      <h2>Information We Access</h2>
      <ul>
        <li><strong>TikTok:</strong> Basic profile information (display name, username, avatar) and permission to upload videos you explicitly choose as drafts to your own TikTok account.</li>
        <li><strong>Facebook Pages:</strong> Basic profile information, the list of Facebook Pages you manage, and permission to publish videos you explicitly choose to your selected Page.</li>
      </ul>
      <h2>How Data Is Stored &amp; Protected</h2>
      <ul>
        <li>OAuth access tokens are stored strictly on the server inside an isolated, private session linked only to your browser cookie.</li>
        <li>Tokens are never exposed to other users, never sold, and never shared with third parties.</li>
        <li>You may disconnect TikTok or Facebook at any time from the <strong>Accounts</strong> panel inside the app, which immediately deletes your stored tokens for that session.</li>
      </ul>
      <h2>Data Deletion Requests</h2>
      <p>To request removal of any session or account data, contact <a href="mailto:chimangwejavis1@gmail.com">chimangwejavis1@gmail.com</a>.</p>
      <p><a href="/">Back to 2BigExplainer</a> · <a href="/terms">Terms of Service</a></p>
    </main>
  </body>
</html>`);
  });

  app.get(
    ["/terms", "/terms/", "/terms-and-conditions", "/terms-and-conditions/", "/terms-of-service", "/terms-of-service/"],
    (_req, res) => {
      res
        .type("html")
        .send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Terms and Conditions of Service — 2BigExplainer (Signal Studio)</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; line-height: 1.65; color: #121316; background: #fafaf8; margin: 0; padding: 32px 16px 56px; }
      main { max-width: 780px; margin: 0 auto; background: #fff; border: 1px solid #e3e4df; border-radius: 14px; padding: 36px 32px; }
      .eyebrow { font-size: 12px; font-weight: 600; color: #15803d; letter-spacing: 0.04em; text-transform: uppercase; margin: 0 0 8px; }
      h1 { font-size: 28px; line-height: 1.25; margin: 0 0 8px; color: #121316; }
      h2 { font-size: 17px; margin: 28px 0 10px; color: #121316; padding-top: 16px; border-top: 1px solid #f1f2ef; }
      h2.first { border-top: none; padding-top: 0; }
      p, li { font-size: 14px; color: #33363d; margin: 0 0 10px; }
      ul { padding-left: 20px; margin: 0 0 12px; }
      .meta { font-size: 13px; color: #6e737d; margin-bottom: 24px; }
      .notice { background: #f4fbf6; border: 1px solid #bbf7d0; border-radius: 10px; padding: 14px 16px; font-size: 13px; color: #166534; margin-bottom: 20px; }
      .footer { margin-top: 32px; padding-top: 18px; border-top: 1px solid #e3e4df; display: flex; flex-wrap: wrap; gap: 16px; font-size: 13px; }
      a { color: #15803d; text-decoration: none; font-weight: 500; }
      a:hover { text-decoration: underline; }
      @media (max-width: 600px) { main { padding: 24px 20px; } h1 { font-size: 23px; } }
    </style>
  </head>
  <body>
    <main>
      <p class="eyebrow">Legal Agreement</p>
      <h1>Terms and Conditions of Service</h1>
      <p class="meta"><strong>2BigExplainer (Signal Studio)</strong> · Effective Date: December 20, 2026</p>

      <div class="notice">
        Please read these Terms and Conditions of Service carefully before using 2BigExplainer or connecting your TikTok or Facebook accounts. By accessing or using the service, you agree to be bound by these terms.
      </div>

      <h2 class="first">1. Acceptance of Terms</h2>
      <p>These Terms and Conditions of Service (&ldquo;Terms&rdquo;) govern your access to and use of 2BigExplainer (Signal Studio), a web-based studio for creating, managing, downloading, and optionally publishing educational video content to third-party platforms such as TikTok and Facebook Pages.</p>

      <h2>2. Eligibility</h2>
      <p>You must be at least 13 years old (or the minimum age required in your country to hold a TikTok, Facebook, or Google account) to use this service. If you use the service on behalf of a team, brand, or organization, you confirm that you have authority to bind that entity to these Terms.</p>

      <h2>3. Accounts &amp; Connected Social Platforms</h2>
      <ul>
        <li>You may optionally connect your own <strong>TikTok</strong> account and/or <strong>Facebook Pages</strong> through official OAuth sign-in flows.</li>
        <li>You may only connect accounts and Pages that you own or have explicit permission to manage.</li>
        <li>Each user&rsquo;s social account credentials and access tokens are kept strictly inside their own private, isolated server-side session and are never shared with other users.</li>
        <li>You are responsible for keeping your device and browser session secure and may disconnect your TikTok or Facebook account at any time inside the <strong>Accounts</strong> panel.</li>
      </ul>

      <h2>4. Third-Party Platform Terms</h2>
      <p>When you choose to upload or publish a video using our integrations, your content and activity are also governed by the applicable third-party platform rules:</p>
      <ul>
        <li><strong>TikTok:</strong> You agree to comply with TikTok&rsquo;s Terms of Service, Community Guidelines, and Content Posting rules. Videos sent to TikTok are uploaded as drafts to your own TikTok inbox for your review before posting.</li>
        <li><strong>Facebook / Meta:</strong> You agree to comply with Meta&rsquo;s Terms of Service, Community Standards, and Page Policies when publishing videos to a selected Facebook Page.</li>
      </ul>

      <h2>5. User Content &amp; Ownership</h2>
      <ul>
        <li>You retain full ownership of any original scripts, media, audio, captions, and videos you create, upload, or export using 2BigExplainer.</li>
        <li>You grant us only the limited technical permission needed to process, render, store temporarily, and transmit your video to TikTok or Facebook when you explicitly click a publish or upload button.</li>
        <li>You are solely responsible for ensuring you have the rights and licenses to all images, voiceovers, music, trademarks, and text included in your videos.</li>
      </ul>

      <h2>6. Acceptable Use</h2>
      <p>You agree not to use 2BigExplainer to:</p>
      <ul>
        <li>Upload, generate, or publish unlawful, fraudulent, defamatory, hateful, sexually explicit, or harmful content.</li>
        <li>Infringe any copyright, trademark, privacy right, or other intellectual property right.</li>
        <li>Attempt to bypass security controls, access another user&rsquo;s session or tokens, probe the server, or abuse third-party APIs (including spam posting).</li>
        <li>Impersonate another person, creator, or organization.</li>
      </ul>

      <h2>7. Privacy</h2>
      <p>Your use of 2BigExplainer is also governed by our <a href="/privacy">Privacy Policy</a>, which explains how OAuth tokens and session information are handled, stored, and deleted when you disconnect an account.</p>

      <h2>8. Service Availability &amp; Changes</h2>
      <p>We may update, suspend, or discontinue features of 2BigExplainer (including third-party integrations affected by API changes at TikTok or Meta) at any time without prior notice. We do not guarantee uninterrupted, error-free availability or specific reach, views, or monetization results on any social platform.</p>

      <h2>9. Disclaimers &amp; Limitation of Liability</h2>
      <p>2BigExplainer is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without warranties of any kind, express or implied. To the fullest extent permitted by law, 2BigExplainer and its operator shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or for any loss of data, account restrictions, or platform penalties resulting from your use of the service or content you choose to publish.</p>

      <h2>10. Termination &amp; Disconnection</h2>
      <p>You may stop using 2BigExplainer and disconnect all linked social accounts at any time through the <strong>Accounts</strong> dialog. We reserve the right to suspend or restrict access if these Terms or applicable platform policies are violated.</p>

      <h2>11. Updates to These Terms</h2>
      <p>We may revise these Terms from time to time by updating this page and the effective date above. Continued use of the service after an update means you accept the revised Terms.</p>

      <h2>12. Contact Information</h2>
      <p>If you have questions about these Terms and Conditions of Service or want to request deletion of your session data, please contact us at <a href="mailto:chimangwejavis1@gmail.com">chimangwejavis1@gmail.com</a>.</p>

      <div class="footer">
        <a href="/">← Back to 2BigExplainer</a>
        <a href="/privacy">Privacy Policy</a>
      </div>
    </main>
  </body>
</html>`);
    }
  );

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
        targetDurationSec?: unknown;
        applyDurationToQueued?: unknown;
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

      if (
        body.targetDurationSec === "auto" ||
        body.targetDurationSec === 0
      ) {
        state.schedule.targetDurationSec = 45;
        if (body.applyDurationToQueued === true) {
          for (const job of state.jobs) {
            if (job.status !== "approved") {
              job.targetDurationSec = getAdaptiveTargetDurationSec(
                job.videoNumber,
                job.topic,
                job.description
              );
              if (
                job.status === "script_generated" ||
                job.status === "scenes_generated" ||
                job.status === "failed"
              ) {
                job.scenes = [];
                job.status = "queued";
                job.lastError = null;
              }
              job.updatedAt = new Date().toISOString();
            }
          }
        }
      } else if (
        typeof body.targetDurationSec === "number" &&
        Number.isFinite(body.targetDurationSec)
      ) {
        const clampedTarget = Math.max(
          30,
          Math.min(600, Math.round(body.targetDurationSec))
        );
        state.schedule.targetDurationSec = clampedTarget;
        if (body.applyDurationToQueued === true) {
          for (const job of state.jobs) {
            if (job.status !== "approved") {
              job.targetDurationSec = clampedTarget;
              if (
                job.status === "script_generated" ||
                job.status === "scenes_generated" ||
                job.status === "failed"
              ) {
                job.scenes = [];
                job.status = "queued";
                job.lastError = null;
              }
              job.updatedAt = new Date().toISOString();
            }
          }
        }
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

  app.post("/api/shorts/target-duration/:videoNumber", (req, res) => {
    const videoNumber = Number(req.params.videoNumber);
    if (!Number.isInteger(videoNumber) || videoNumber < 1 || videoNumber > 60) {
      res.status(400).json({ error: "Video number must be between 1 and 60." });
      return;
    }

    const body = (req.body || {}) as { targetDurationSec?: unknown };
    const isAuto = body.targetDurationSec === "auto" || body.targetDurationSec === 0;
    const nextSec = Number(body.targetDurationSec);
    if (!isAuto && (!Number.isFinite(nextSec) || nextSec < 30 || nextSec > 600)) {
      res.status(400).json({
        error: "Target duration for queue videos must be between 30 and 600 seconds (10 minutes).",
      });
      return;
    }

    const state = loadShortsState();
    const job = state.jobs.find((j) => j.videoNumber === videoNumber);
    if (!job) {
      res.status(404).json({ error: "Video not found." });
      return;
    }
    if (job.status === "approved") {
      res.status(400).json({
        error: "Approved videos are locked; select an unapproved video to adjust duration.",
      });
      return;
    }

    job.targetDurationSec = isAuto
      ? getAdaptiveTargetDurationSec(job.videoNumber, job.topic, job.description)
      : Math.round(nextSec);
    // Clear stale script so regenerating writes a fresh script matching the new length
    if (
      job.status === "script_generated" ||
      job.status === "scenes_generated" ||
      job.status === "failed"
    ) {
      job.scenes = [];
      job.status = "queued";
      job.lastError = null;
    }
    job.updatedAt = new Date().toISOString();

    saveShortsState(state);
    res.json(getShortsDashboardState());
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
          if (
            typeof raw.targetDurationSec === "number" &&
            Number.isFinite(raw.targetDurationSec) &&
            raw.targetDurationSec >= 30 &&
            raw.targetDurationSec <= 600
          ) {
            job.targetDurationSec = Math.round(raw.targetDurationSec);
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

  const inFlightVidIqSeo = new Map<number, Promise<VidIqTrendingSeoResult>>();

  app.post("/api/shorts/vidiq-seo", async (req, res) => {
    const body = (req.body || {}) as {
      videoNumber?: unknown;
      topic?: unknown;
      description?: unknown;
      hookSummary?: unknown;
      forceRefresh?: unknown;
    };

    const videoNumber = Number(body.videoNumber);
    if (!Number.isInteger(videoNumber) || videoNumber < 1 || videoNumber > 60) {
      res.status(400).json({ error: "Video number must be between 1 and 60." });
      return;
    }

    const forceRefresh = body.forceRefresh === true;
    const state = loadShortsState();
    const job = state.jobs.find((j) => j.videoNumber === videoNumber);
    const topic =
      job?.topic ||
      (typeof body.topic === "string" ? body.topic.trim() : "");
    const description =
      job?.description ||
      (typeof body.description === "string" ? body.description.trim() : "");
    const hookSummary =
      job?.hookSummary ??
      (typeof body.hookSummary === "string" ? body.hookSummary.trim() : null);

    if (!topic) {
      res.status(404).json({ error: `Video #${videoNumber} not found.` });
      return;
    }

    try {
      let pending = !forceRefresh ? inFlightVidIqSeo.get(videoNumber) : undefined;
      if (!pending) {
        pending = fetchVidIqTrendingSeo({
          videoNumber,
          topic,
          description,
          hookSummary,
          forceRefresh,
        }).finally(() => {
          inFlightVidIqSeo.delete(videoNumber);
        });
        inFlightVidIqSeo.set(videoNumber, pending);
      }

      const seo = await pending;
      res.json(seo);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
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

  // AI Research Agent + Chaptered Storyboard Agent (supports 30s Shorts to 15-min Long-Form)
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
        Math.min(1800, Number(body.targetDurationSec) || 45)
      );

      const result = await generateStoryboardPlan({
        topic,
        sourceText,
        audience: body.audience,
        targetDurationSec,
        orientation: body.orientation,
        visualStyle: body.visualStyle,
        narrationStyle: body.narrationStyle,
        characterName: body.characterName,
        companionName: body.companionName,
        companionRole: body.companionRole,
      });

      res.json(result);
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Extend an existing video project with additional AI-written continuation scenes
  app.post("/api/studio/extend-scenes", async (req, res) => {
    try {
      const body = (req.body || {}) as {
        topic?: string;
        audience?: string;
        visualStyle?: string;
        characterName?: string;
        companionName?: string;
        researchSummary?: string;
        existingSceneTitles?: string[];
        lastNarration?: string;
        addDurationSec?: number;
      };

      const topic = (body.topic || "").trim();
      if (!topic) {
        res.status(400).json({ error: "Project topic is required to extend scenes." });
        return;
      }

      const result = await extendStoryboardScenes({
        topic,
        audience: body.audience,
        visualStyle: body.visualStyle,
        characterName: body.characterName,
        companionName: body.companionName,
        researchSummary: body.researchSummary,
        existingSceneTitles: Array.isArray(body.existingSceneTitles)
          ? body.existingSceneTitles
          : [],
        lastNarration: body.lastNarration,
        addDurationSec: body.addDurationSec,
      });

      res.json(result);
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
    limit: "64mb",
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
      const append = req.query.append === "1";
      if (!Buffer.isBuffer(buf) || buf.length === 0 || (!append && buf.length < 44)) {
        res.status(400).json({ error: "Invalid binary WAV audio payload." });
        return;
      }
      const wavPath = path.join(jobDir, "mixed_audio.wav");
      if (append) {
        fs.appendFileSync(wavPath, buf);
      } else {
        fs.writeFileSync(wavPath, buf);
      }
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

  const portArgIdx = process.argv.indexOf("--port");
  const cliPort =
    portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
  const port =
    Number.isFinite(cliPort) && cliPort > 0
      ? cliPort
      : isProd
      ? Number(process.env.PORT) || 3000
      : 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Stickman AI Studio listening on http://0.0.0.0:${port}`);
    startShortsDailyScheduler();
  });
}

createApp();
