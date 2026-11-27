import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import {
  encodeMp4FromFrames,
  encodeMp4FromH264Stream,
  getSystemDiagnostics,
  probeMp4File,
} from "./server/ffmpeg.ts";
import {
  CHARACTERS_FILE,
  PROJECTS_FILE,
  STORAGE_ROOT,
  ensureStorageDirs,
  getRenderJobDir,
  readJsonStore,
  saveAudioFile,
  saveImageFile,
  writeJsonStore,
} from "./server/storage.ts";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_TTS_MODELS = new Set([
  "gemini-3.8-flash-tts",
  "gemini-3.8-flash-lite-tts",
]);

const ALLOWED_VOICES = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);

function getGenAIClient(apiVersion = "v1beta"): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please verify your key in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function wrapPcmAsWav(pcmBuffer: Buffer, sampleRate = 24000): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function ensureWavBuffer(rawBuffer: Buffer): {
  wavBuffer: Buffer;
  sampleRate: number;
  durationSeconds: number;
} {
  const isRiffWav =
    rawBuffer.length >= 44 &&
    rawBuffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    rawBuffer.subarray(8, 12).toString("ascii") === "WAVE";

  const wavBuffer = isRiffWav ? rawBuffer : wrapPcmAsWav(rawBuffer, 24000);
  const sampleRate = wavBuffer.readUInt32LE(24) || 24000;
  const byteRate = wavBuffer.readUInt32LE(28) || 48000;
  const dataLength = Math.max(0, wavBuffer.length - 44);
  const durationSeconds = byteRate > 0 ? dataLength / byteRate : 0;

  return { wavBuffer, sampleRate, durationSeconds };
}

function computeWavEnvelope(wavBuffer: Buffer, hz = 20): number[] {
  if (wavBuffer.length <= 44) return [];
  const sampleRate = wavBuffer.readUInt32LE(24) || 24000;
  const pcmBytes = wavBuffer.length - 44;
  const totalSamples = Math.floor(pcmBytes / 2);
  const windowSize = Math.max(1, Math.floor(sampleRate / hz));
  const envelope: number[] = [];

  for (let i = 0; i < totalSamples; i += windowSize) {
    const end = Math.min(totalSamples, i + windowSize);
    let sumSq = 0;
    for (let j = i; j < end; j++) {
      const sample = wavBuffer.readInt16LE(44 + j * 2) / 32768;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - i));
    // Boost conversational speech RMS into expressive 0..1 range
    envelope.push(Math.min(1, Math.round(rms * 4.2 * 1000) / 1000));
  }
  return envelope;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : "";
      const isTransient =
        msg.includes("503") ||
        msg.includes("unavailable") ||
        msg.includes("high demand") ||
        msg.includes("econnreset");
      if (!isTransient || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, attempt * 900));
    }
  }
  throw lastErr;
}

function extractApiError(err: unknown): {
  status: number;
  message: string;
  retryAfterSeconds?: number;
} {
  const raw =
    err instanceof Error ? err.message : "Operation failed unexpectedly.";
  let message = raw;
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      message = parsed.error.message;
    }
  } catch {
    // keep raw message
  }

  const lower = message.toLowerCase();

  if (lower.includes("api_key_invalid") || lower.includes("permission_denied")) {
    return {
      status: 403,
      message:
        "Gemini API key was rejected or lacks permission. Please verify your key in Settings > Secrets.",
    };
  }
  if (
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("429")
  ) {
    const retryMatch = message.match(/retry in\s+([\d.]+)s/i);
    const retryAfterSeconds = retryMatch
      ? Math.max(5, Math.min(90, Math.ceil(Number(retryMatch[1]))))
      : undefined;
    return {
      status: 429,
      message: retryAfterSeconds
        ? `Gemini TTS rate limit reached. Retrying automatically in ${retryAfterSeconds}s.`
        : "Rate limit or quota reached for Gemini API. Wait a moment and retry.",
      retryAfterSeconds,
    };
  }
  if (lower.includes("unavailable") || lower.includes("high demand")) {
    return {
      status: 503,
      message:
        "Gemini model is temporarily busy due to high demand. Please try again in a few seconds.",
    };
  }
  if (lower.includes("not configured")) {
    return { status: 500, message };
  }
  return { status: 500, message };
}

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

  // Helper to ensure SVG illustrations are strictly self-contained and safe for Canvas export
  function sanitizeSvgMarkup(raw: string): string | null {
    const trimmed = raw.trim();
    const match = trimmed.match(/<svg[\s\S]*?<\/svg>/i);
    if (!match) return null;
    let svg = match[0];
    // Remove script, foreignObject, event handlers, and external URLs so canvas is never tainted
    svg = svg.replace(/<script[\s\S]*?<\/script>/gi, "");
    svg = svg.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "");
    svg = svg.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    svg = svg.replace(/javascript:/gi, "");
    svg = svg.replace(/https?:\/\/[^"'\s)]+/gi, "");
    // Ensure xmlns and viewBox attributes exist on root <svg>
    svg = svg.replace(/^<svg([^>]*)>/i, (_full, attrs: string) => {
      let nextAttrs = attrs;
      if (!/xmlns\s*=/i.test(nextAttrs)) {
        nextAttrs += ' xmlns="http://www.w3.org/2000/svg"';
      }
      if (!/viewBox\s*=/i.test(nextAttrs)) {
        nextAttrs += ' viewBox="0 0 800 500"';
      }
      if (!/width\s*=/i.test(nextAttrs)) {
        nextAttrs += ' width="800"';
      }
      if (!/height\s*=/i.test(nextAttrs)) {
        nextAttrs += ' height="500"';
      }
      return `<svg${nextAttrs}>`;
    });
    return svg;
  }

  // AI Research + Script + Storyboard Generation (gemini-4-hydrogen + Google Search Grounding)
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
        15,
        Math.min(600, Number(body.targetDurationSec) || 40)
      );
      const sceneCount = Math.max(
        3,
        Math.min(12, Math.round(targetDurationSec / 6.5))
      );
      const targetWords = Math.round((targetDurationSec / 60) * 150);

      const ai = getGenAIClient();

      // Step 1: Topic Research with Google Search Grounding
      let researchSummary = "";
      let researchSources: Array<{ title: string; uri: string }> = [];
      try {
        const researchPrompt = `Research the following video topic thoroughly so our educational animation is factually accurate, concrete, and tailored to this exact subject.
Topic: ${topic || "See source notes"}
User notes/description: ${sourceText || "None provided"}
Target Audience: ${body.audience || "Beginners and curious general viewers"}

Provide a concise factual brief covering:
1. Core mechanism / how it works step-by-step
2. Real-world components, parts, or key figures/metrics involved
3. Specific visual diagrams or analogies that clearly explain each part
4. Common misconceptions or mistakes to highlight.`;

        const researchRes = await withRetry(() =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: researchPrompt,
            config: {
              tools: [{ googleSearch: {} }],
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          })
        );

        researchSummary = (researchRes.text || "").trim();
        const chunks =
          researchRes.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const seen = new Set<string>();
        for (const ch of chunks) {
          const uri = ch?.web?.uri;
          const title = ch?.web?.title;
          if (uri && !seen.has(uri)) {
            seen.add(uri);
            researchSources.push({
              title: title || uri,
              uri,
            });
          }
        }
        researchSources = researchSources.slice(0, 6);
      } catch (searchErr) {
        console.warn(
          "[generate-plan] Google Search grounding skipped/unavailable, falling back to model research:",
          searchErr instanceof Error ? searchErr.message : String(searchErr)
        );
      }

      if (!researchSummary) {
        try {
          const fallbackResearchPrompt = `Create a factual, concrete technical & visual research brief for an educational explainer video.
Topic: ${topic || "See source notes"}
User notes/description: ${sourceText || "None provided"}
Target Audience: ${body.audience || "Beginners and curious general viewers"}

Cover concisely in 4 short labeled sections:
1. Core mechanism / how it works step-by-step
2. Real-world components, parts, or key figures/metrics involved
3. Specific visual diagrams or analogies tailored to this subject
4. Common misconceptions or mistakes to highlight.`;

          const fallbackRes = await withRetry(() =>
            ai.models.generateContent({
              model: "gemini-4-hydrogen",
              contents: fallbackResearchPrompt,
              config: {
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
            })
          );
          researchSummary = (fallbackRes.text || "").trim();
        } catch {
          try {
            const liteRes = await withRetry(() =>
              ai.models.generateContent({
                model: "gemini-3.1-flash-lite",
                contents: `Summarize the key facts, components, and best visual analogies for explaining "${topic || sourceText}" to ${body.audience || "beginners"} in 4 short bullet points.`,
              })
            );
            researchSummary = (liteRes.text || "").trim();
          } catch {
            // Proceed even if standalone research synthesis fails
          }
        }
      }

      // Step 2: Structured Storyboard & Per-Scene Visual Prompts
      const prompt = `Create a complete stickman animated explainer video production plan tailored specifically to the researched facts below.
Topic: ${topic || "Based on provided script/article"}
Source notes or script: ${sourceText || "None provided — use the researched facts below."}
Researched Facts & Context:
${researchSummary || "Research the topic accurately using technical and domain knowledge."}

Target Audience: ${body.audience || "Beginners and curious general viewers"}
Target Duration: ${targetDurationSec} seconds (~${targetWords} spoken words total across ${sceneCount} scenes)
Aspect Ratio: ${body.orientation || "9:16"}
Visual Style: ${body.visualStyle || "minimal_line"}
Narration Style: ${body.narrationStyle || "Educational, friendly, energetic"}
Presenter Character Name: ${body.characterName || "Javi"}

Rules:
1. Write crisp, high-retention spoken narration per scene grounded in the researched facts. Avoid robotic phrasing.
2. Tailor EVERY scene's visuals and components strictly to THIS topic and description. Never reuse unrelated templates (do NOT use LED/resistor circuit visuals unless the topic is actually about LEDs/circuits/resistors!).
3. Choose the best visualType for each scene from:
   - "custom_illustration": bespoke topic-specific diagram/illustration tailored to this scene's exact concept (RECOMMENDED for most content scenes depicting physical systems, objects, biology, tech, finance, or step-by-step visuals)
   - "formula_board": whiteboard showing topic-specific equations, numbers, or rules
   - "comparison_split": side-by-side comparison using 6 diagramLabels: [Left Title, Left Metric, Left Takeaway, Right Title, Right Metric, Right Takeaway]
   - "diagram_flow": 3-step connected cause-and-effect block diagram using diagramLabels
   - "character_scene": presenter speaking/demonstrating key ideas
   - "cta_card": closing takeaway and call to action
   - "circuit_direct_led" / "circuit_series_resistor" / "water_pipe_analogy": ONLY if the topic specifically covers LEDs, resistors, or fluid flow restriction.
4. Choose characterAction from: "idle", "walking", "pointing", "thinking", "shocked", "explaining", "celebrating", "holding_tool", "writing_board", "waving".
5. Choose characterEmotion from: "neutral", "happy", "confused", "surprised", "focused", "excited".
6. Choose cameraMotion from: "static", "slow_push", "pan_left", "pan_right", "shake".
7. Choose transition from: "fade", "slide", "cut".
8. Choose sfx from: "none", "pop", "whoosh", "spark", "ding", "warning", "click".
9. Populate diagramLabels (3-6 short crisp labels relevant to that scene — for comparison_split provide 6 labels: Left Title, Left Value, Left Subtext, Right Title, Right Value, Right Subtext).
10. Populate imagePrompt: a concrete, detailed visual illustration prompt describing the exact custom 2D vector diagram/illustration, objects, arrows, and callouts to draw for THIS scene.
11. Populate modelVideoPrompt for Mode A AI video generators.`;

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
                imagePrompt: { type: Type.STRING },
                modelVideoPrompt: { type: Type.STRING },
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
                "imagePrompt",
                "modelVideoPrompt",
              ],
            },
          },
        },
        required: ["title", "hookSummary", "voiceDirection", "scenes"],
      };

      const systemInstruction =
        "You are an expert stickman animation director, researcher, and educational scriptwriter. Return valid structured JSON matching the schema precisely.";

      let response;
      try {
        response = await withRetry(() =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: prompt,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: planSchema,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          })
        );
      } catch (primaryErr) {
        const msg =
          primaryErr instanceof Error ? primaryErr.message.toLowerCase() : "";
        const isBusy =
          msg.includes("503") ||
          msg.includes("unavailable") ||
          msg.includes("high demand");
        if (!isBusy) throw primaryErr;

        response = await withRetry(() =>
          ai.models.generateContent({
            model: "gemini-3.1-flash-lite",
            contents: prompt,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: planSchema,
            },
          })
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

  // Per-Scene Custom Tailored Vector Illustration Generation (Free-tier compatible SVG)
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
        diagramLabels?: string[];
        visualStyle?: string;
      };

      const promptDesc = (
        body.imagePrompt ||
        body.narration ||
        body.sceneTitle ||
        ""
      ).trim();
      if (!promptDesc) {
        res.status(400).json({ error: "Scene description or prompt is required." });
        return;
      }

      const stylePaletteMap: Record<string, { bg: string; ink: string; accent: string; soft: string }> = {
        minimal_line: { bg: "#FFFFFF", ink: "#0F172A", accent: "#2563EB", soft: "#EFF6FF" },
        classic_bw: { bg: "#FAFAFA", ink: "#111827", accent: "#111827", soft: "#E5E7EB" },
        colorful_handdrawn: { bg: "#FFFBEB", ink: "#1E293B", accent: "#EA580C", soft: "#FEF3C7" },
        modern_pop: { bg: "#F8FAFC", ink: "#0F172A", accent: "#7C3AED", soft: "#EDE9FE" },
        educational_diagram: { bg: "#F0F9FF", ink: "#0C4A6E", accent: "#0284C7", soft: "#E0F2FE" },
      };
      const pal = stylePaletteMap[body.visualStyle || "minimal_line"] || stylePaletteMap.minimal_line;

      const ai = getGenAIClient();
      const svgPrompt = `Create a crisp, clean, highly informative 800x500 SVG vector illustration tailored specifically for this animated explainer video scene.

Video Topic: ${body.topic || "Educational Explainer"}
Research Context: ${(body.researchSummary || "").slice(0, 600)}
Scene Title: ${body.sceneTitle || "Scene"}
Spoken Narration: ${body.narration || ""}
Visual Direction / Prompt: ${promptDesc}
Key Labels to Include: ${(body.diagramLabels || []).slice(0, 5).join(" | ")}

Color Palette:
- Background/Canvas: ${pal.bg}
- Primary Ink/Stroke: ${pal.ink}
- Accent Highlight: ${pal.accent}
- Soft Fill: ${pal.soft}
- Supporting semantic colors allowed (e.g. #16A34A green, #EF4444 red, #F59E0B amber, #38BDF8 sky) where helpful.

SVG Requirements:
1. Root tag MUST be <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500" width="800" height="500">.
2. Draw actual domain-specific shapes, mechanisms, objects, diagrams, arrows, icons, or charts matching "${promptDesc}" — NOT generic empty boxes!
3. Include 2-4 crisp readable text labels (font-family="sans-serif", font-weight="700", font-size 18-24) placed cleanly inside shapes or beside arrows with zero overlapping text.
4. Keep margins >= 36px from all edges so nothing is clipped.
5. NO <script>, NO <foreignObject>, NO external URLs, NO <image> tags. Pure vector <rect>, <circle>, <ellipse>, <path>, <polygon>, <line>, <polyline>, <g>, <defs>, <text>.`;

      const svgSchema = {
        type: Type.OBJECT,
        properties: {
          svgMarkup: { type: Type.STRING },
        },
        required: ["svgMarkup"],
      };

      const callSvgModel = (model: string) =>
        withRetry(() =>
          ai.models.generateContent({
            model,
            contents: svgPrompt,
            config: {
              systemInstruction:
                "You are a senior technical vector illustrator. Return valid JSON containing self-contained, clean 800x500 SVG markup.",
              responseMimeType: "application/json",
              responseSchema: svgSchema,
              ...(model === "gemini-4-hydrogen"
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
            },
          })
        );

      let response;
      try {
        response = await callSvgModel("gemini-4-hydrogen");
      } catch (primaryErr) {
        const msg =
          primaryErr instanceof Error ? primaryErr.message.toLowerCase() : "";
        const isTransient =
          msg.includes("503") ||
          msg.includes("429") ||
          msg.includes("unavailable") ||
          msg.includes("high demand") ||
          msg.includes("quota");
        if (!isTransient) throw primaryErr;
        response = await callSvgModel("gemini-3.1-flash-lite");
      }

      const parsed = JSON.parse((response.text || "{}").trim()) as {
        svgMarkup?: string;
      };
      const cleanSvg = sanitizeSvgMarkup(parsed.svgMarkup || "");
      if (!cleanSvg) {
        res.status(502).json({
          error: "Generated illustration did not contain valid SVG markup.",
        });
        return;
      }

      const safeProj = (body.projectId || "proj").replace(/[^a-zA-Z0-9_-]/g, "");
      const safeScene = (body.sceneId || "scene").replace(/[^a-zA-Z0-9_-]/g, "");
      const fileName = `${safeProj}_${safeScene}_${Date.now()}.svg`;
      const imageUrl = saveImageFile(fileName, cleanSvg);

      res.json({ imageUrl });
    } catch (err) {
      const { status, message } = extractApiError(err);
      res.status(status).json({ error: message });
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

      const ai = getGenAIClient();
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
        withRetry(() =>
          ai.models.generateContent({
            model,
            contents: translationPrompt,
            config: {
              systemInstruction: "You are a professional audiovisual translator and localization expert. Return valid JSON.",
              responseMimeType: "application/json",
              responseSchema: translationSchema,
              ...(model === "gemini-4-hydrogen" ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            },
          })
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

  // Real Gemini TTS Voiceover Synthesis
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
      const voiceDirection =
        typeof body.voiceDirection === "string"
          ? body.voiceDirection.trim()
          : "";
      const voiceName =
        typeof body.voiceName === "string" && ALLOWED_VOICES.has(body.voiceName)
          ? body.voiceName
          : "Puck";

      if (!text) {
        res.status(400).json({ error: "Narration text cannot be empty." });
        return;
      }

      const ai = getGenAIClient();
      const part: { text: string; speechMetadata?: { style: string } } = {
        text,
      };
      if (voiceDirection) {
        part.speechMetadata = { style: voiceDirection };
      }

      const synthesizeWithModel = (modelName: string) =>
        withRetry(() =>
          ai.models.generateContent({
            model: modelName,
            contents: [{ role: "user", parts: [part] }],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          })
        );

      let activeModel = requestedModel;
      let response;
      try {
        response = await synthesizeWithModel(requestedModel);
      } catch (primaryErr) {
        const primaryInfo = extractApiError(primaryErr);
        if (
          primaryInfo.status === 429 &&
          requestedModel === "gemini-3.8-flash-tts"
        ) {
          activeModel = "gemini-3.8-flash-lite-tts";
          response = await synthesizeWithModel(activeModel);
        } else {
          throw primaryErr;
        }
      }

      const base64Data =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Data) {
        res.status(502).json({
          error: "No audio data was returned by Gemini TTS.",
        });
        return;
      }

      const rawBuffer = Buffer.from(base64Data, "base64");
      const { wavBuffer, sampleRate, durationSeconds } =
        ensureWavBuffer(rawBuffer);
      const speechEnvelope = computeWavEnvelope(wavBuffer, 20);

      const safeProj = (body.projectId || "proj").replace(/[^a-zA-Z0-9_-]/g, "");
      const safeScene = (body.sceneId || "clip").replace(/[^a-zA-Z0-9_-]/g, "");
      const fileName = `${safeProj}_${safeScene}_${Date.now()}.wav`;
      const audioUrl = saveAudioFile(fileName, wavBuffer);

      res.json({
        audioUrl,
        audioBase64: wavBuffer.toString("base64"),
        mimeType: "audio/wav",
        sampleRate,
        durationSeconds,
        byteLength: wavBuffer.length,
        speechEnvelope,
        modelUsed: activeModel,
      });
    } catch (err) {
      const { status, message, retryAfterSeconds } = extractApiError(err);
      res.status(status).json({ error: message, retryAfterSeconds });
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
  });
}

createApp();
