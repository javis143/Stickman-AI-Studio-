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
import { buildMixedShortsWav, tightenWavTurnInPlace } from "./shortsAudio.ts";
import {
  JAVI_HOST_VOICE_DIRECTION,
  getAdaptiveTargetDurationSec,
  getCompanionForTopic,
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
import { STORAGE_ROOT, getRenderJobDir } from "./storage.ts";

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

function isShortAudioValid(audioUrl?: string): boolean {
  if (!audioUrl || !audioUrl.startsWith("/storage/")) return false;
  const rel = audioUrl.replace(/^\/storage\//, "");
  const resolvedRoot = path.resolve(STORAGE_ROOT);
  const fullPath = path.resolve(resolvedRoot, rel);
  if (!fullPath.startsWith(resolvedRoot + path.sep)) return false;
  return fs.existsSync(fullPath) && fs.statSync(fullPath).size > 1000;
}

function getSeriesTeaserLine(videoNumber: number): string {
  const teasers: Record<number, string> = {
    1: "Next up, see the diode that forces electricity to flow one way only.",
    2: "Next up, crack open your phone charger brick to see four diodes working together.",
    3: "Next up, see why thick copper wires carry heavy current without melting.",
    4: "Next up, see what happens inside a wire during an instant short circuit.",
    5: "Next up, see how one tiny calibrated fuse melts on purpose to stop electrical fires.",
    6: "Next up, meet the transistor—a solid-state switch with zero moving parts.",
    7: "Next up, see how an electromagnet relay uses a tiny signal to flip high voltage.",
    8: "Next up, see why wall outlets use AC while phone batteries rely on DC.",
    11: "Part 2 is next: wire those same batteries in parallel to double runtime instead.",
    12: "Next in Part 3: see what happens when one weak battery dies inside the pack.",
    13: "Next up, see how wire resistance turns racing electrons straight into heat.",
    14: "Next up, see what's actually inside your phone charger brick and why it warms up.",
    17: "Next up, see how wireless chargers beam battery power—not just data—through thin air.",
    24: "Next up, crack open a wired phone charger brick to see how it steps 230V down to 5V.",
    49: "Next up, see what's actually inside your wired phone charger brick.",
    50: "Next up, see how wireless charger pads send power across air with zero cables.",
    51: "Next up, see how your phone's charging chip protects lithium cells from failing early.",
  };
  return (
    teasers[videoNumber] ||
    "Follow JAVIExplains for the next everyday electronics component breakdown."
  );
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

  const companion = getCompanionForTopic(videoNumber, target.companionId);
  const targetDurSec = Math.max(
    30,
    Math.min(
      600,
      Number(target.targetDurationSec) ||
        getAdaptiveTargetDurationSec(videoNumber, target.topic, target.description)
    )
  );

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
      companionId: companion.id,
      companionName: companion.name,
      targetDurationSec: targetDurSec,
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
    const hasDualHostDialogue =
      scenes.some((s) => s.speaker === "companion") &&
      scenes.some((s) => (s.speaker || "javi") === "javi");
    const minSavedWords = Math.round(targetDurSec * 1.95);
    const maxSavedWords = Math.round(targetDurSec * 3.05);

    const hasSavedScript =
      (Boolean(options?.restoreMp4Only) && scenes.length >= 3 && hasDualHostDialogue) ||
      (!failedDueToDuration &&
        Boolean(researchSummary) &&
        scenes.length >= 4 &&
        hasDualHostDialogue &&
        savedWordCount >= minSavedWords &&
        savedWordCount <= maxSavedWords &&
        (target.status === "script_generated" ||
          target.status === "scenes_generated" ||
          target.status === "failed"));

    if (!hasSavedScript) {
      // Step 1 & 2 & 3: Research Agent + Technical Accuracy Check
      const resData = await runResearchAgent({
        topic: target.topic,
        sourceText: target.description,
        audience: `Beginners and curious viewers on YouTube Shorts (${targetDurSec} seconds conversational dual-host explainer, clear international English)`,
      });
      researchSummary = resData.researchSummary;

      // Step 4 & 5: Dual-Host Storyboard & Scene Direction (30s to 600s)
      const isLedTopic = videoNumber === 1;
      const targetSceneCount =
        targetDurSec >= 480
          ? 22
          : targetDurSec >= 360
          ? 18
          : targetDurSec >= 240
          ? 14
          : targetDurSec >= 150
          ? 10
          : targetDurSec >= 90
          ? 8
          : targetDurSec >= 48
          ? 7
          : targetDurSec >= 40
          ? 6
          : 5;
      const targetWords = Math.round(targetDurSec * 2.45);
      const minTargetWords = Math.max(78, Math.round(targetWords * 0.85));
      const maxTargetWords = Math.min(1750, Math.round(targetWords * 1.15));

      const seriesTeaser = getSeriesTeaserLine(videoNumber);
      const storyboardPrompt = `Create a tight, high-retention ${targetDurSec}-second vertical ${targetDurSec > 60 ? "YouTube Short / TikTok / Reels explainer" : "YouTube Short"} dual-host dialogue storyboard for JAVI Explains.

Topic #${videoNumber}: ${target.topic}
Brief: ${target.description}
Technical Research Notes:
${researchSummary || target.description}
Series Continuity Teaser for Closing Beat: "${seriesTeaser}"

CHARACTERS ON SCREEN TOGETHER IN EVERY SCENE:
1. "javi" (Javi — lead educator, confident, enthusiastic, explains core science & mechanics)
2. "companion" (${companion.name} — ${companion.role}, curious learner who asks sharp beginner questions, voices common misconceptions, and reacts as ideas click)

CHANNEL DATA-PROVEN RETENTION, MOBILE & GLOBAL CLARITY RULES (APPLY STRICTLY):
- GLOBAL INTERNATIONAL ENGLISH: Write in crisp, jargon-free plain English that viewers in the Philippines, India, Italy, South Africa, Poland, UK, Canada, Indonesia, Australia, and US follow instantly. Avoid US-only slang, sports idioms, or unexplained abbreviations. Define any technical unit in plain everyday terms so young learners (13–17, who average 0:23 / 65% retention) and 18–34 core viewers stay locked in.
- MOBILE-FIRST READABILITY (81.7% WATCH ON PHONES): Keep every scene "headline" <= 5 short words and every item in "diagramLabels" <= 3 words so on-screen text renders huge, high-contrast, and clear on mobile screens.
- Total spoken narration across ALL ${targetSceneCount} scenes combined MUST be ${minTargetWords} to ${maxTargetWords} words TOTAL (~${targetDurSec} seconds at ~155–165 words/minute). Keep EACH individual scene's spoken narration under 900 characters.
- ONE idea per sentence (4 to 13 words per sentence). Vary short 4-word punchy reactions with clear 9–12-word explanations. Address the viewer as "you" (not "people" or "everyone").
- HUMAN VOICE ONLY: NEVER use em-dashes (—), NEVER start with "Today we're talking about", "Let's dive in", or "Have you ever wondered". NEVER use AI filler words ("unlock", "seamless", "game-changer", "delve", "let's explore", "thanks for watching"). Speak like two smart friends at a workbench.
- Build ${targetSceneCount} crisp conversational beats (~${Math.max(5, Math.round(targetDurSec / targetSceneCount))} seconds each) alternating between Javi and ${companion.name}:
  * Scene 1 ("javi" — STRICT 1–2 SECOND HOOK): Spoken line MUST be <= 9 words with the core topic/object in the FIRST 4 words (immediate visual demo, consequence, or mystery—zero slow intro). Set headline to a DISTINCT complementary 3–5 word on-screen hook (adds contrast; NEVER repeats the spoken sentence word-for-word).
  * Scene 2 ("companion"): ${companion.name} immediately voices the exact misconception or blunt question the viewer is thinking ("Wait, why can't we just...?").
  * Scene 3..${targetSceneCount - 2}: Javi answers ${companion.name} directly with the core physical mechanism + everyday visual analogy. Around the 45–60% mark (middle scene), include a sharp MID-VIDEO RE-HOOK ("Here's the twist most people miss...", a surprising number, or a companion interruption) paired with a fresh visualType & sfx beat so viewers stay locked in past 0:21.
  * Final scene ("javi"): Crisp 1-sentence practical takeaway PLUS a natural component/mini-series teaser inspired by "${seriesTeaser}" to turn new viewers into returning subscribers. NEVER use generic "thanks for watching" or "like and subscribe".
- AT LEAST 2 scenes MUST have speaker: "companion" (${companion.name}), and AT LEAST 3 scenes MUST have speaker: "javi" (Javi). NEVER monologue the entire video with only Javi.
- Keep visual changes crisp every scene (different visualType, cameraMotion, or diagramLabels focus). Every scene headline MUST be <= 5 words and punchy.
- Visual types available:
  ${
    isLedTopic
      ? `- Use "circuit_direct_led" for the burnout hook, "comparison_split" for 20mA vs 200+mA, "circuit_series_resistor" for the 220Ω series resistor, "water_pipe_analogy" for flow restriction, and "cta_card" for closing takeaway.`
      : `- Prefer "custom_illustration" for visual hook, mechanism, analogy, and takeaway scenes (at least 3-4 scenes), and "comparison_split" or "diagram_flow" where comparing two states. EVERY scene will render a visual image or shaded diagram.`
  }
- componentPhotoQuery: provide 2-3 real tangible hardware/physics noun words for Wikipedia photo search (e.g. "electrolytic capacitor", "silicon diode", "digital multimeter", "copper coil", "solar cell"). NEVER include words like "illustration", "diagram", "infographic", "cartoon", or "showing".
- speaker: strictly "javi" or "companion"
- speakerName: strictly "Javi" or "${companion.name}"
- characterAction (for Javi): "shocked" | "explaining" | "pointing" | "holding_tool" | "writing_board" | "waving" | "thinking" | "celebrating"
- characterEmotion (for Javi): "surprised" | "focused" | "happy" | "excited" | "confused" | "neutral"
- companionAction (for ${companion.name}): "thinking" | "pointing" | "shocked" | "explaining" | "celebrating" | "waving" | "idle" | "holding_tool"
- companionEmotion (for ${companion.name}): "confused" | "surprised" | "focused" | "excited" | "happy" | "neutral"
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
              visualInstructions: { type: Type.STRING },
              componentPhotoQuery: { type: Type.STRING },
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
              "visualInstructions",
              "componentPhotoQuery",
            ],
          },
        },
      },
      required: ["scriptTitle", "hookSummary", "scenes"],
    };

    const callStoryboard = (model: string, maxAttempts = 2, timeoutMs = 28000) =>
      runWithAiPool(
        (ai) =>
          ai.models.generateContent({
            model,
            contents: storyboardPrompt,
            config: {
              systemInstruction:
                `You are JAVI Explains' lead short-form scriptwriter and animation director. Write tight ${targetDurSec}-second dual-host dialogue between Javi and ${companion.name} in clear, jargon-free international English with a <=9-word 1–2 second spoken hook, mobile-first <=5-word on-screen headlines, a mid-video re-hook, a natural next-component teaser ending, zero em-dashes or AI filler, and verified technical accuracy. Return valid JSON.`,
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

    const storyboardTimeout = targetDurSec > 180 ? 55000 : 28000;
    let planRes;
    try {
      planRes = await callStoryboard("gemini-4-hydrogen", 2, storyboardTimeout);
    } catch {
      await new Promise((r) => setTimeout(r, 1200));
      try {
        planRes = await callStoryboard("gemini-3.1-flash-lite", 3, storyboardTimeout + 5000);
      } catch (liteErr) {
        const info = extractApiError(liteErr);
        if (info.status !== 503 && info.status !== 429) {
          throw liteErr;
        }
        await new Promise((r) => setTimeout(r, 4000));
        try {
          planRes = await callStoryboard("gemini-4-hydrogen", 2, storyboardTimeout);
        } catch {
          planRes = await callStoryboard("gemini-3.1-flash-lite", 2, storyboardTimeout + 5000);
        }
      }
    }

    const parsedPlan = JSON.parse((planRes.text || "{}").trim()) as {
      scriptTitle?: string;
      hookSummary?: string;
      scenes?: Array<Partial<ShortsScenePlan>>;
    };

    const rawScenes = Array.isArray(parsedPlan.scenes) ? parsedPlan.scenes.slice(0, 26) : [];
    if (rawScenes.length < 3) {
      throw new Error("Storyboard agent returned fewer than 3 usable scenes.");
    }

      let cursor = 0;
      scenes = rawScenes.map((s, idx) => {
        const rawSpeaker = String(s.speaker || "").trim().toLowerCase();
        const rawSpeakerName = String(s.speakerName || "").trim().toLowerCase();
        const isCompanion =
          rawSpeaker === "companion" ||
          rawSpeakerName === companion.name.toLowerCase();
        const speaker: "javi" | "companion" = isCompanion ? "companion" : "javi";
        const speakerName = speaker === "companion" ? companion.name : "Javi";

        const dur = Math.max(
          2.8,
          Math.min(35.0, Number(s.durationSec) || Number((targetDurSec / rawScenes.length).toFixed(1)))
        );
        const cleanNarration = (s.narration || "")
          .replace(/\s*—\s*/g, ", ")
          .replace(/\s+--\s+/g, ", ")
          .replace(/\s+/g, " ")
          .trim();
        const rawHeadline = (s.headline || s.title || target.topic)
          .replace(/\s*—\s*/g, " · ")
          .trim();
        const headlineWords = rawHeadline.split(/\s+/).filter(Boolean);
        const conciseHeadline =
          headlineWords.length > 7
            ? headlineWords.slice(0, 6).join(" ")
            : rawHeadline;

        const item: ShortsScenePlan = {
          id: `short_${videoNumber}_s${idx + 1}`,
          order: idx + 1,
          title: (s.title || `Scene ${idx + 1}`).trim(),
          speaker,
          speakerName,
          narration: cleanNarration,
          durationSec: dur,
          startSec: Number(cursor.toFixed(2)),
          endSec: Number((cursor + dur).toFixed(2)),
          visualType: (s.visualType || "diagram_flow").trim(),
          characterAction: (s.characterAction || (speaker === "javi" ? "explaining" : "thinking")).trim(),
          characterEmotion: (s.characterEmotion || (speaker === "javi" ? "happy" : "focused")).trim(),
          companionAction: (s.companionAction || (speaker === "companion" ? "thinking" : "explaining")).trim(),
          companionEmotion: (s.companionEmotion || (speaker === "companion" ? "confused" : "focused")).trim(),
          cameraMotion: (s.cameraMotion || "slow_push").trim(),
          transition: (s.transition || "fade").trim(),
          sfx: (s.sfx || "pop").trim(),
          headline: conciseHeadline,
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

      // Guarantee Javi + Companion both speak in the script
      if (!scenes.some((s) => s.speaker === "companion") && scenes.length >= 2) {
        scenes[1] = {
          ...scenes[1],
          speaker: "companion",
          speakerName: companion.name,
          companionAction: "thinking",
          companionEmotion: "confused",
        };
      }
      if (!scenes.some((s) => s.speaker === "javi") && scenes.length >= 1) {
        scenes[0] = {
          ...scenes[0],
          speaker: "javi",
          speakerName: "Javi",
        };
      }

      const totalWords = scenes.reduce(
        (sum, s) => sum + (s.narration ? s.narration.trim().split(/\s+/).filter(Boolean).length : 0),
        0
      );

      if (totalWords < minTargetWords - 6 || totalWords > maxTargetWords + 8) {
        try {
          const trimRes = await runWithAiPool(
            (ai) =>
              ai.models.generateContent({
                model: "gemini-3.1-flash-lite",
                contents: `Rewrite these ${scenes.length} conversational dual-host video lines (between Javi and ${companion.name}) so the TOTAL word count across all lines combined is strictly ${minTargetWords} to ${maxTargetWords} words (target ~${targetDurSec} seconds spoken at a natural conversational pace). Preserve each scene's speaker role, technical accuracy, and beginner clarity. Return JSON { "narrations": string[] } with exact length ${scenes.length}.\n\nLines:\n${JSON.stringify(
                  scenes.map((s) => ({ speaker: s.speakerName || "Javi", narration: s.narration }))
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

    // Step 6: Per-Scene Speaker-Specific Multi-Voice Synthesis (Javi=Puck, Companion=Fenrir/Kore)
    let cursorSec = 0;
    for (let i = 0; i < scenes.length; i++) {
      const sc = scenes[i];
      const text = sc.narration.trim();
      const speaker: "javi" | "companion" =
        sc.speaker === "companion" ? "companion" : "javi";
      const speakerName = speaker === "companion" ? companion.name : "Javi";

      if (!text) {
        const dur = Math.max(1.5, Number(sc.durationSec) || 2.5);
        const startSec = Number(cursorSec.toFixed(2));
        cursorSec += dur;
        scenes[i] = {
          ...sc,
          speaker,
          speakerName,
          durationSec: dur,
          startSec,
          endSec: Number(cursorSec.toFixed(2)),
        };
        continue;
      }

      const alreadyHasValidAudio =
        isShortAudioValid(sc.audioUrl) && Number(sc.audioDurationSec || 0) > 0.5;

      if (!alreadyHasValidAudio) {
        if (i === 0) {
          await new Promise((r) => setTimeout(r, 900));
        } else {
          await new Promise((r) => setTimeout(r, 280));
        }

        const voiceName = speaker === "companion" ? companion.voiceName : "Puck";
        const voiceDirection =
          speaker === "companion"
            ? companion.voiceDirection
            : JAVI_HOST_VOICE_DIRECTION;

        const voiceRes = await runVoiceAgent({
          projectId: `short_${videoNumber}`,
          sceneId: `${sc.id}_${speaker}`,
          model: "gemini-3.8-flash-lite-tts",
          text,
          voiceDirection,
          voiceName,
        });

        const tightened = tightenWavTurnInPlace(voiceRes.audioUrl);
        const exactSpeechSec = tightened?.durationSec ?? voiceRes.durationSeconds;
        const exactEnvelope = tightened?.speechEnvelope ?? voiceRes.speechEnvelope;

        const dur = Math.max(
          1.6,
          Number((exactSpeechSec + 0.14).toFixed(2))
        );
        const startSec = Number(cursorSec.toFixed(2));
        cursorSec += dur;

        scenes[i] = {
          ...sc,
          speaker,
          speakerName,
          audioUrl: voiceRes.audioUrl,
          audioDurationSec: exactSpeechSec,
          durationSec: dur,
          startSec,
          endSec: Number(cursorSec.toFixed(2)),
          speechEnvelope: exactEnvelope,
        };
      } else {
        const dur = Math.max(
          1.8,
          Number((sc.durationSec || sc.audioDurationSec || 4).toFixed(2))
        );
        const startSec = Number(cursorSec.toFixed(2));
        cursorSec += dur;
        scenes[i] = {
          ...sc,
          speaker,
          speakerName,
          durationSec: dur,
          startSec,
          endSec: Number(cursorSec.toFixed(2)),
        };
      }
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
    const renderWidth =
      targetDurSec > 180 ? 720 : initialState.schedule.targetWidth || 1080;
    const renderHeight =
      targetDurSec > 180 ? 1280 : initialState.schedule.targetHeight || 1920;
    const renderResult = await renderShortServerMp4({
      job: currentJobObj,
      mixedWavPath,
      width: renderWidth,
      height: renderHeight,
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
