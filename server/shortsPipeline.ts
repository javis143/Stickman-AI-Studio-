import { ThinkingLevel, Type } from "@google/genai";
import fs from "fs";
import path from "path";
import {
  extractApiError,
  runImageAgent,
  runResearchAgent,
  runVoiceAgent,
  runWithAiPool,
} from "./agents.ts";
import { buildMixedShortsWav, sliceFullNarrationWavToScenes } from "./shortsAudio.ts";
import {
  getDoualaClockInfo,
  getShortMp4DiskPath,
  loadShortsState,
  saveShortsState,
  type ShortsScheduleConfig,
  type ShortsScenePlan,
  type ShortsStoreState,
  type ShortsVideoJob,
} from "./shortsData.ts";
import {
  renderShortServerMp4,
  runShortsQualityChecks,
} from "./shortsRenderer.ts";
import { getRenderJobDir } from "./storage.ts";

let activeJobNumber: number | null = null;
let schedulerTimer: NodeJS.Timeout | null = null;

export function getActiveShortsJobNumber(): number | null {
  return activeJobNumber;
}

export function getShortsDashboardState(): {
  schedule: ShortsScheduleConfig;
  jobs: ShortsVideoJob[];
  activeJobNumber: number | null;
  doualaClock: ReturnType<typeof getDoualaClockInfo>;
} {
  const state = loadShortsState();
  return {
    schedule: state.schedule,
    jobs: state.jobs,
    activeJobNumber,
    doualaClock: getDoualaClockInfo(state.schedule.timezone),
  };
}

function updateSingleJob(
  videoNumber: number,
  updater: (job: ShortsVideoJob) => ShortsVideoJob
): ShortsStoreState {
  const state = loadShortsState();
  state.jobs = state.jobs.map((j) =>
    j.videoNumber === videoNumber
      ? updater({ ...j, updatedAt: new Date().toISOString() })
      : j
  );
  saveShortsState(state);
  return state;
}

function parseHhMmMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 600;
  return Math.max(0, Math.min(23, h)) * 60 + Math.max(0, Math.min(59, m));
}

export async function runShortProductionJob(
  videoNumber: number,
  options?: { force?: boolean; restoreMp4Only?: boolean }
): Promise<ShortsVideoJob> {
  if (activeJobNumber !== null) {
    throw new Error(
      `Video #${String(activeJobNumber).padStart(
        2,
        "0"
      )} is currently producing. Please wait for it to finish before starting another.`
    );
  }

  const initialState = loadShortsState();
  const target = initialState.jobs.find((j) => j.videoNumber === videoNumber);
  if (!target) {
    throw new Error(`Video #${videoNumber} does not exist in the 60-video queue.`);
  }

  const wasAlreadyApproved = target.status === "approved";
  const alreadyGenerated =
    target.status === "ready_to_download" || wasAlreadyApproved;
  if (alreadyGenerated && !options?.force && !options?.restoreMp4Only) {
    throw new Error(
      `Video #${String(videoNumber).padStart(
        2,
        "0"
      )} is already generated and saved. Regenerate explicitly if you want to overwrite it.`
    );
  }

  activeJobNumber = videoNumber;

  try {
    // Prepare clean scratch directory without duplicating final MP4 output
    const scratchDir = getRenderJobDir(`short_${videoNumber}`);

    updateSingleJob(videoNumber, (job) => ({
      ...job,
      status: "queued",
      attempts: options?.restoreMp4Only ? job.attempts : job.attempts + 1,
      lastError: null,
      qaPassed: false,
      qaChecks: [],
    }));

    let researchSummary = target.researchSummary || "";
    let scenes: ShortsScenePlan[] = Array.isArray(target.scenes)
      ? target.scenes.map((s) => ({ ...s }))
      : [];

    const savedWordCount = scenes.reduce(
      (sum, s) => sum + (s.narration ? s.narration.trim().split(/\s+/).filter(Boolean).length : 0),
      0
    );
    const failedDueToDuration = String(target.lastError || "")
      .toLowerCase()
      .includes("duration");

    const hasSavedScript =
      (Boolean(options?.restoreMp4Only) && scenes.length >= 3) ||
      (!failedDueToDuration &&
        Boolean(researchSummary) &&
        scenes.length >= 3 &&
        savedWordCount >= 76 &&
        savedWordCount <= 96 &&
        (target.status === "script_generated" ||
          target.status === "scenes_generated" ||
          target.status === "failed"));

    if (!hasSavedScript) {
      // Step 1 & 2 & 3: Research Agent + Technical Accuracy Check
      const resData = await runResearchAgent({
        topic: target.topic,
        sourceText: target.description,
        audience:
          "Beginners and curious viewers on YouTube Shorts (30 seconds, clear international English)",
      });
      researchSummary = resData.researchSummary;

      // Step 4 & 5: Storyboard & Scene Direction (~30 seconds, 5 concise scenes)
      const isLedTopic = videoNumber === 1;
      const storyboardPrompt = `Create a tight, engaging 30-second vertical YouTube Short storyboard for JAVI Explains.

Topic #${videoNumber}: ${target.topic}
Brief: ${target.description}
Technical Research Notes:
${researchSummary || target.description}

STRICT REQUIREMENTS:
- Total spoken narration across ALL 5 scenes combined MUST be 82 to 90 words TOTAL (about 16 to 18 words per scene, 2 crisp sentences per scene). This timing lands right at 28-32 seconds when spoken naturally.
- Every sentence must be beginner-friendly, technically accurate, punchy, and natural international English.
- Focus on ONE core concept per video.
- Build 5 scenes (~5.5 to 6.5 seconds each): Hook -> Problem/Misconception -> Core Mechanism -> Visual Analogy -> Clear Takeaway.
- Visual types available:
  ${
    isLedTopic
      ? `- Use "circuit_direct_led" for the burnout hook, "comparison_split" for 20mA vs 200+mA, "circuit_series_resistor" for the 220Ω series resistor, "water_pipe_analogy" for flow restriction, and "cta_card" for closing takeaway.`
      : `- Prefer "custom_illustration" for visual hook, mechanism, analogy, and takeaway scenes (at least 3-4 scenes), and "comparison_split" or "diagram_flow" where comparing two states. EVERY scene will render a visual image or shaded diagram.`
  }
- componentPhotoQuery: provide 2-3 real tangible hardware/physics noun words for Wikipedia photo search (e.g. "electrolytic capacitor", "silicon diode", "digital multimeter", "copper coil", "solar cell"). NEVER include words like "illustration", "diagram", "infographic", "cartoon", or "showing".
- characterAction: "shocked" | "explaining" | "pointing" | "holding_tool" | "writing_board" | "waving" | "thinking" | "celebrating"
- characterEmotion: "surprised" | "focused" | "happy" | "excited" | "confused" | "neutral"
- cameraMotion: "static" | "slow_push" | "pan_left" | "pan_right" | "shake"
- transition: "cut" | "fade" | "slide"
- sfx: "spark" | "warning" | "click" | "whoosh" | "pop" | "ding" | "none"`;

    const storyboardSchema = {
      type: Type.OBJECT,
      properties: {
        scriptTitle: { type: Type.STRING },
        hookSummary: { type: Type.STRING },
        scenes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              narration: { type: Type.STRING },
              durationSec: { type: Type.NUMBER },
              visualType: { type: Type.STRING },
              characterAction: { type: Type.STRING },
              characterEmotion: { type: Type.STRING },
              cameraMotion: { type: Type.STRING },
              transition: { type: Type.STRING },
              sfx: { type: Type.STRING },
              headline: { type: Type.STRING },
              diagramLabels: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              visualMetaphor: { type: Type.STRING },
              visualInstructions: { type: Type.STRING },
              componentPhotoQuery: { type: Type.STRING },
            },
            required: [
              "title",
              "narration",
              "durationSec",
              "visualType",
              "characterAction",
              "characterEmotion",
              "cameraMotion",
              "transition",
              "sfx",
              "headline",
              "diagramLabels",
              "visualMetaphor",
              "visualInstructions",
              "componentPhotoQuery",
            ],
          },
        },
      },
      required: ["scriptTitle", "hookSummary", "scenes"],
    };

    const callStoryboard = (model: string, maxAttempts = 2, timeoutMs = 26000) =>
      runWithAiPool(
        (ai) =>
          ai.models.generateContent({
            model,
            contents: storyboardPrompt,
            config: {
              systemInstruction:
                "You are JAVI Explains' lead educational animation director. Write crisp 30-second scripts verified for beginner clarity and technical accuracy. Return valid JSON.",
              responseMimeType: "application/json",
              responseSchema: storyboardSchema,
              ...(model === "gemini-4-hydrogen"
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
            },
          }),
        {
          agentRole: "storyboarder",
          taskLabel: `Short #${String(videoNumber).padStart(2, "0")}: ${target.topic}`,
          modelName: model,
          maxAttempts,
          timeoutMs,
        }
      );

    let planRes;
    try {
      planRes = await callStoryboard("gemini-4-hydrogen", 2, 24000);
    } catch {
      await new Promise((r) => setTimeout(r, 1200));
      try {
        planRes = await callStoryboard("gemini-3.1-flash-lite", 3, 30000);
      } catch (liteErr) {
        const info = extractApiError(liteErr);
        if (info.status !== 503 && info.status !== 429) {
          throw liteErr;
        }
        // Brief demand-spike cooldown before final recovery attempt
        await new Promise((r) => setTimeout(r, 4000));
        try {
          planRes = await callStoryboard("gemini-4-hydrogen", 2, 26000);
        } catch {
          planRes = await callStoryboard("gemini-3.1-flash-lite", 2, 30000);
        }
      }
    }

    const parsedPlan = JSON.parse((planRes.text || "{}").trim()) as {
      scriptTitle?: string;
      hookSummary?: string;
      scenes?: Array<Partial<ShortsScenePlan>>;
    };

    const rawScenes = Array.isArray(parsedPlan.scenes) ? parsedPlan.scenes.slice(0, 6) : [];
    if (rawScenes.length < 3) {
      throw new Error("Storyboard agent returned fewer than 3 usable scenes.");
    }

      let cursor = 0;
      scenes = rawScenes.map((s, idx) => {
        const dur = Math.max(3.5, Math.min(8.5, Number(s.durationSec) || 5.8));
        const item: ShortsScenePlan = {
          id: `short_${videoNumber}_s${idx + 1}`,
          order: idx + 1,
          title: (s.title || `Scene ${idx + 1}`).trim(),
          narration: (s.narration || "").trim(),
          durationSec: dur,
          startSec: Number(cursor.toFixed(2)),
          endSec: Number((cursor + dur).toFixed(2)),
          visualType: (s.visualType || "diagram_flow").trim(),
          characterAction: (s.characterAction || "explaining").trim(),
          characterEmotion: (s.characterEmotion || "happy").trim(),
          cameraMotion: (s.cameraMotion || "slow_push").trim(),
          transition: (s.transition || "fade").trim(),
          sfx: (s.sfx || "pop").trim(),
          headline: (s.headline || s.title || target.topic).trim(),
          diagramLabels:
            Array.isArray(s.diagramLabels) && s.diagramLabels.length > 0
              ? s.diagramLabels.map((l) => String(l).trim()).filter(Boolean)
              : [target.topic.slice(0, 28)],
          visualMetaphor: (s.visualMetaphor || "").trim(),
          visualInstructions: (s.visualInstructions || s.visualMetaphor || "").trim(),
          componentPhotoQuery: (s.componentPhotoQuery || "").trim() || undefined,
        };
        cursor += dur;
        return item;
      });

      const totalWords = scenes.reduce(
        (sum, s) => sum + (s.narration ? s.narration.trim().split(/\s+/).filter(Boolean).length : 0),
        0
      );

      if (totalWords < 72 || totalWords > 88) {
        try {
          const trimRes = await runWithAiPool(
            (ai) =>
              ai.models.generateContent({
                model: "gemini-3.1-flash-lite",
                contents: `Rewrite these ${scenes.length} YouTube Short narration lines so the TOTAL word count across all lines combined is strictly 78 to 85 words (target ~30 seconds spoken at a natural pace). Keep technical accuracy and punchy beginner clarity. Return JSON { "narrations": string[] } with exact length ${scenes.length}.\n\nLines:\n${JSON.stringify(
                  scenes.map((s) => s.narration)
                )}`,
                config: {
                  responseMimeType: "application/json",
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      narrations: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: ["narrations"],
                  },
                },
              }),
            {
              agentRole: "storyboarder",
              taskLabel: `Short #${String(videoNumber).padStart(2, "0")}: Duration balance`,
              modelName: "gemini-3.1-flash-lite",
              maxAttempts: 1,
            }
          );
          const trimmed = JSON.parse((trimRes.text || "{}").trim()) as {
            narrations?: string[];
          };
          if (Array.isArray(trimmed.narrations) && trimmed.narrations.length === scenes.length) {
            scenes = scenes.map((s, idx) => ({
              ...s,
              narration: String(trimmed.narrations![idx] || s.narration).trim(),
            }));
          }
        } catch {
          // Keep existing narration if balancing fails
        }
      }

      updateSingleJob(videoNumber, (job) => ({
        ...job,
        status: "script_generated",
        scriptTitle: (parsedPlan.scriptTitle || target.topic).trim(),
        hookSummary: (parsedPlan.hookSummary || target.description).trim(),
        researchSummary: researchSummary || target.description,
        scenes,
      }));
    }

    // Step 6 & 7: Single-call Full-Video English Narration + Scene Visuals (resumable)
    const allScenesHaveAudio = scenes.every(
      (s) =>
        !s.narration.trim() ||
        (Boolean(s.audioUrl) && Number(s.audioDurationSec || 0) > 0.5)
    );

    if (!allScenesHaveAudio) {
      const voiceDirection =
        "A friendly, confident, engaging male electronics educator speaking in clear, natural international English at a steady conversational pace with natural emphasis.";
      const combinedNarration = scenes
        .map((s) => s.narration.trim())
        .filter(Boolean)
        .join(" ");

      // Gentle breather so rapid storyboard-to-voice transition stays well within API rate limits
      await new Promise((r) => setTimeout(r, 1200));

      const fullVoiceRes = await runVoiceAgent({
        projectId: `short_${videoNumber}`,
        sceneId: "full_narration",
        model: "gemini-3.8-flash-tts",
        text: combinedNarration,
        voiceDirection,
        voiceName: "Puck",
      });

      scenes = sliceFullNarrationWavToScenes({
        fullAudioUrl: fullVoiceRes.audioUrl,
        videoNumber,
        scenes,
      });
    }

    // Generate rich photos & shaded diagrams for ALL scenes in Videos #2-#60 (and any custom_illustration in #1)
    for (let i = 0; i < scenes.length; i++) {
      const sc = scenes[i];
      const needsVisual =
        videoNumber >= 2 || sc.visualType === "custom_illustration";
      if (!needsVisual) continue;

      let hasValidAsset = false;
      if (sc.imageUrl && sc.imageUrl.startsWith("/storage/")) {
        const rel = sc.imageUrl.replace(/^\/storage\//, "");
        const diskPath = path.resolve(
          path.dirname(getShortMp4DiskPath(target.outputFilename)),
          "..",
          rel
        );
        if (fs.existsSync(diskPath) && fs.statSync(diskPath).size > 500) {
          hasValidAsset = true;
          // Repair legacy xmlns="" SVGs in place if present
          if (diskPath.endsWith(".svg")) {
            const rawSvg = fs.readFileSync(diskPath, "utf8");
            if (rawSvg.includes('xmlns=""')) {
              fs.writeFileSync(
                diskPath,
                rawSvg.replace('xmlns=""', 'xmlns="http://www.w3.org/2000/svg"'),
                "utf8"
              );
            }
          }
        }
      }

      if (!hasValidAsset) {
        try {
          const preferPhoto = i === 0 || i === scenes.length - 1;
          const imgRes = await runImageAgent({
            projectId: `short_${videoNumber}`,
            sceneId: sc.id,
            topic: target.topic,
            researchSummary,
            sceneTitle: sc.title,
            narration: sc.narration,
            imagePrompt: sc.visualInstructions || sc.visualMetaphor || sc.headline,
            componentPhotoQuery: sc.componentPhotoQuery,
            diagramLabels: sc.diagramLabels,
            visualStyle: "minimal_line",
            imageMode: preferPhoto ? "auto" : "diagram",
          });
          scenes[i] = { ...sc, imageUrl: imgRes.imageUrl };
        } catch {
          // Renderer handles graceful vector fallback if needed
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    const totalDurationSec = Number(
      (scenes[scenes.length - 1]?.endSec ||
        scenes.reduce((sum, s) => sum + s.durationSec, 0)).toFixed(2)
    );

    const jobAfterScenesState = updateSingleJob(videoNumber, (job) => ({
      ...job,
      status: "scenes_generated",
      scenes,
      durationSec: totalDurationSec,
    }));

    // Step 8 & 9: Mix Narration + Procedural SFX + Ducked Ambient Underscore
    const mixedWavPath = path.join(scratchDir, `short_${videoNumber}_mix.wav`);
    buildMixedShortsWav({
      scenes,
      totalDurationSec,
      outputWavPath: mixedWavPath,
    });

    // Step 10: Render 1080x1920 H.264/AAC MP4 on Server
    updateSingleJob(videoNumber, (job) => ({
      ...job,
      status: "rendering",
    }));

    const currentJobObj = jobAfterScenesState.jobs.find(
      (j) => j.videoNumber === videoNumber
    )!;
    const renderResult = await renderShortServerMp4({
      job: currentJobObj,
      mixedWavPath,
      width: initialState.schedule.targetWidth || 1080,
      height: initialState.schedule.targetHeight || 1920,
      fps: 24,
    });

    // Step 11: Run Automated Quality Checks
    const qaJobState = updateSingleJob(videoNumber, (job) => ({
      ...job,
      status: "quality_check",
      mp4Url: renderResult.mp4Url,
      thumbnailUrl: renderResult.thumbnailUrl,
      durationSec: renderResult.probe.durationSec,
      width: renderResult.probe.width,
      height: renderResult.probe.height,
      fps: renderResult.probe.fps,
      videoCodec: renderResult.probe.videoCodec,
      audioCodec: renderResult.probe.audioCodec,
      fileSizeBytes: renderResult.probe.fileSizeBytes,
    }));

    const qaJobObj = qaJobState.jobs.find((j) => j.videoNumber === videoNumber)!;
    const mp4DiskPath = getShortMp4DiskPath(qaJobObj.outputFilename);
    const qaResult = await runShortsQualityChecks({
      job: qaJobObj,
      probe: renderResult.probe,
      mp4DiskPath,
    });

    const failedCheckNames = qaResult.checks
      .filter((c) => !c.passed)
      .map((c) => `${c.label} (${c.detail})`);

    const finalState = updateSingleJob(videoNumber, (job) => ({
      ...job,
      status: qaResult.passed
        ? wasAlreadyApproved && options?.restoreMp4Only
          ? "approved"
          : "ready_to_download"
        : "failed",
      qaPassed: qaResult.passed,
      qaChecks: qaResult.checks,
      lastError: qaResult.passed
        ? null
        : `Quality check review needed: ${failedCheckNames.join("; ")}`,
      completedAt: qaResult.passed
        ? job.completedAt || new Date().toISOString()
        : job.completedAt,
      approvedAt:
        qaResult.passed && wasAlreadyApproved && options?.restoreMp4Only
          ? job.approvedAt || new Date().toISOString()
          : job.approvedAt,
    }));

    // Update Douala slot key if this ran while scheduled
    return finalState.jobs.find((j) => j.videoNumber === videoNumber)!;
  } catch (err) {
    const info = extractApiError(err);
    const friendlyError =
      info.message ||
      (err instanceof Error ? err.message : "Short generation failed unexpectedly.");
    updateSingleJob(videoNumber, (job) => ({
      ...job,
      status: "failed",
      qaPassed: false,
      lastError: friendlyError,
    }));
    throw new Error(friendlyError);
  } finally {
    activeJobNumber = null;
  }
}

export async function runScheduledDoualaTick(): Promise<{
  triggeredVideoNumber: number | null;
  reason: string;
}> {
  const state = loadShortsState();
  const clock = getDoualaClockInfo(state.schedule.timezone);

  state.schedule.lastTickAt = new Date().toISOString();
  saveShortsState(state);

  if (!state.schedule.enabled || state.schedule.paused) {
    return { triggeredVideoNumber: null, reason: "Schedule is paused or disabled." };
  }
  if (!state.schedule.prototypeApproved) {
    return {
      triggeredVideoNumber: null,
      reason: "Waiting for Video #01 prototype approval before running scheduled slots.",
    };
  }
  if (activeJobNumber !== null) {
    return {
      triggeredVideoNumber: null,
      reason: `Video #${activeJobNumber} already running.`,
    };
  }

  const slot1Min = parseHhMmMinutes(state.schedule.slot1Time || "10:00");
  const slot2Min = parseHhMmMinutes(state.schedule.slot2Time || "18:00");
  const slot1Key = `${clock.dateStr}_slot1`;
  const slot2Key = `${clock.dateStr}_slot2`;

  let activeSlotKeyToRun: string | null = null;
  if (
    clock.minutesOfDay >= slot1Min &&
    state.schedule.lastRunSlotKey !== slot1Key &&
    state.schedule.lastRunSlotKey !== slot2Key
  ) {
    activeSlotKeyToRun = slot1Key;
  } else if (
    clock.minutesOfDay >= slot2Min &&
    state.schedule.lastRunSlotKey !== slot2Key
  ) {
    activeSlotKeyToRun = slot2Key;
  }

  if (!activeSlotKeyToRun) {
    return {
      triggeredVideoNumber: null,
      reason: `No due slot right now (${clock.timeStr} ${clock.timezone}).`,
    };
  }

  // Strictly pick lowest-numbered incomplete video in 1..60 order (no skipping)
  const nextJob = state.jobs.find(
    (j) => j.status !== "ready_to_download" && j.status !== "approved"
  );
  if (!nextJob) {
    return {
      triggeredVideoNumber: null,
      reason: "All 60 videos have already been produced.",
    };
  }

  const freshState = loadShortsState();
  freshState.schedule.lastRunSlotKey = activeSlotKeyToRun;
  saveShortsState(freshState);

  // Trigger in background cleanly (failure state is persisted to job.lastError for UI)
  runShortProductionJob(nextJob.videoNumber).catch((err) => {
    console.log(
      `[JAVI Scheduler] Video #${nextJob.videoNumber} halted:`,
      err instanceof Error ? err.message : err
    );
  });

  return {
    triggeredVideoNumber: nextJob.videoNumber,
    reason: `Triggered Video #${String(nextJob.videoNumber).padStart(
      2,
      "0"
    )} for ${activeSlotKeyToRun}.`,
  };
}

export function startShortsDailyScheduler(): void {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    runScheduledDoualaTick().catch(() => {});
  }, 30000);
}
