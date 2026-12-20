import { Maximize2, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_CHARACTERS,
  resolveCompanionCharacter,
} from "../data/defaults";
import { buildSceneTimeline, renderProjectFrame } from "../engine/stickmanRenderer";
import type { Project, Scene, ShortsVideoJob } from "../types/studio";
import { buildCaptionsFromScenes, getTotalProjectDuration } from "../utils/captions";

interface ShortsPreviewPlayerProps {
  job: ShortsVideoJob;
  maxWidthClass?: string;
  autoPlayDraft?: boolean;
  onExpandPreview?: () => void;
}

function formatSec(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function extractShortKeywords(topic: string, description: string): string[] {
  const cleaned = `${topic} ${description}`
    .replace(/[^a-zA-Z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !/^(does|what|when|with|that|this|from|into|have|they|your|actually|explain|explains|between|about|during)$/i.test(w));
  const unique: string[] = [];
  for (const word of cleaned) {
    const label = word.charAt(0).toUpperCase() + word.slice(1);
    if (!unique.some((u) => u.toLowerCase() === label.toLowerCase())) {
      unique.push(label);
    }
    if (unique.length >= 3) break;
  }
  return unique.length >= 2 ? unique : ["Core Principle", "Real Circuit", "Key Takeaway"];
}

function buildDraftPreviewProject(job: ShortsVideoJob): {
  project: Project;
  companion: (typeof DEFAULT_CHARACTERS)[number];
} {
  const javi = DEFAULT_CHARACTERS[0];
  const preferredCompanionId =
    job.companionId || (job.videoNumber % 2 === 0 ? "char-maya" : "char-alex");
  const companion = resolveCompanionCharacter(
    DEFAULT_CHARACTERS,
    javi.id,
    preferredCompanionId
  );
  const targetSec = Math.max(
    30,
    Math.min(600, job.targetDurationSec || (job.videoNumber % 3 === 0 ? 55 : 42))
  );
  const scale = targetSec / 30;
  let scenes: Scene[];

  if (job.scenes.length > 0) {
    scenes = job.scenes.map((sc) => ({
      id: sc.id,
      order: sc.order,
      title: sc.title,
      speaker: sc.speaker === "companion" ? "companion" : "primary",
      speakerName:
        sc.speakerName ||
        (sc.speaker === "companion" ? companion.name : javi.name),
      narration: sc.narration,
      durationSec: sc.durationSec || 6,
      visualType: (sc.visualType as Scene["visualType"]) || "diagram_flow",
      characterAction:
        (sc.characterAction as Scene["characterAction"]) || "explaining",
      characterEmotion:
        (sc.characterEmotion as Scene["characterEmotion"]) || "happy",
      companionAction:
        (sc.companionAction as Scene["companionAction"]) ||
        (sc.speaker === "companion" ? "thinking" : "explaining"),
      companionEmotion:
        (sc.companionEmotion as Scene["companionEmotion"]) ||
        (sc.speaker === "companion" ? "confused" : "focused"),
      cameraMotion: (sc.cameraMotion as Scene["cameraMotion"]) || "slow_push",
      transition: (sc.transition as Scene["transition"]) || "fade",
      sfx: (sc.sfx as Scene["sfx"]) || "pop",
      sfxVolume: 0.4,
      headline: sc.headline || sc.title,
      diagramLabels: sc.diagramLabels?.length
        ? sc.diagramLabels
        : [job.topic.slice(0, 26)],
      visualMetaphor: sc.visualMetaphor || "",
      modelVideoPrompt: sc.visualInstructions || "",
      imageUrl: sc.imageUrl,
      audioUrl: sc.audioUrl,
      audioDurationSec: sc.audioDurationSec,
      speechEnvelope: sc.speechEnvelope,
    }));
  } else {
    const keywords = extractShortKeywords(job.topic, job.description);
    const shortTopic =
      job.topic.length > 34 ? `${job.topic.slice(0, 32)}…` : job.topic;
    const isLed = job.videoNumber === 1;

    scenes = [
      {
        id: `draft_${job.videoNumber}_1`,
        order: 1,
        title: "Hook",
        speaker: "primary",
        speakerName: javi.name,
        narration: job.topic,
        durationSec: Number((7.5 * scale).toFixed(1)),
        visualType: isLed ? "circuit_direct_led" : "diagram_flow",
        characterAction: "shocked",
        characterEmotion: "surprised",
        companionAction: "thinking",
        companionEmotion: "confused",
        cameraMotion: "slow_push",
        transition: "cut",
        sfx: "pop",
        sfxVolume: 0.4,
        headline: shortTopic,
        diagramLabels: keywords,
        visualMetaphor: job.description,
        modelVideoPrompt: "",
      },
      {
        id: `draft_${job.videoNumber}_2`,
        order: 2,
        title: `${companion.name} Asks Why`,
        speaker: "companion",
        speakerName: companion.name,
        narration: `Wait Javi — why does ${job.topic.toLowerCase()} work like that? ${job.description}`,
        durationSec: Number((8 * scale).toFixed(1)),
        visualType: "comparison_split",
        characterAction: "pointing",
        characterEmotion: "focused",
        companionAction: "thinking",
        companionEmotion: "confused",
        cameraMotion: "static",
        transition: "fade",
        sfx: "none",
        sfxVolume: 0.3,
        headline: `${companion.name}'s Question · #${String(job.videoNumber).padStart(2, "0")}`,
        diagramLabels: [keywords[0] || "Input", keywords[1] || "Output"],
        visualMetaphor: "",
        modelVideoPrompt: "",
      },
      {
        id: `draft_${job.videoNumber}_3`,
        order: 3,
        title: "Javi Breaks It Down",
        speaker: "primary",
        speakerName: javi.name,
        narration: `Day ${job.day}, Slot ${job.slotOfDay}: ${job.description}`,
        durationSec: Number((8 * scale).toFixed(1)),
        visualType: isLed ? "circuit_series_resistor" : "formula_board",
        characterAction: "explaining",
        characterEmotion: "happy",
        companionAction: "pointing",
        companionEmotion: "focused",
        cameraMotion: "slow_push",
        transition: "fade",
        sfx: "none",
        sfxVolume: 0.3,
        headline: "Key Relationship",
        diagramLabels: keywords,
        visualMetaphor: "",
        modelVideoPrompt: "",
      },
      {
        id: `draft_${job.videoNumber}_4`,
        order: 4,
        title: "Takeaway",
        speaker: "primary",
        speakerName: javi.name,
        narration: `Dual-host storyboard preview (${targetSec}s target) ready to render as 1080×1920 MP4.`,
        durationSec: Number((6.5 * scale).toFixed(1)),
        visualType: "cta_card",
        characterAction: "celebrating",
        characterEmotion: "excited",
        companionAction: "celebrating",
        companionEmotion: "happy",
        cameraMotion: "static",
        transition: "fade",
        sfx: "ding",
        sfxVolume: 0.4,
        headline: "JAVI Shorts Studio",
        diagramLabels: [
          `#${String(job.videoNumber).padStart(2, "0")} · ${javi.name} & ${companion.name}`,
        ],
        visualMetaphor: "",
        modelVideoPrompt: "",
      },
    ];
  }

  return {
    companion,
    project: {
      id: `preview_${job.videoNumber}`,
      name: job.topic,
      topic: job.topic,
      audience: "Beginners",
      mode: "code_engine",
      automationLevel: "full_auto",
      aspectRatio: "9:16",
      resolution: "1080p",
      fps: 24,
      platform: "YouTube Shorts",
      visualStyle: "minimal_line",
      characterId: javi.id,
      companionId: companion.id,
      ttsModel: "gemini-3.8-flash-tts",
      voiceName: "Puck",
      voiceDirection: javi.voiceDirection,
      musicMood: "technology",
      musicVolume: 0.12,
      captionStyle: "bold_educational",
      captionsEnabled: true,
      scenes,
      captions: buildCaptionsFromScenes(scenes),
      lastRender: null,
      updatedAt: job.updatedAt,
    },
  };
}

export function ShortsPreviewPlayer({
  job,
  maxWidthClass = "max-w-[260px]",
  autoPlayDraft = false,
  onExpandPreview,
}: ShortsPreviewPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [draftPlaying, setDraftPlaying] = useState(autoPlayDraft);
  const [draftTimeSec, setDraftTimeSec] = useState(0);

  const { project: draftProject, companion: draftCompanion } = useMemo(
    () => buildDraftPreviewProject(job),
    [job]
  );
  const draftDuration = useMemo(
    () => Math.max(1, getTotalProjectDuration(draftProject.scenes)),
    [draftProject.scenes]
  );
  const draftTimeline = useMemo(
    () => buildSceneTimeline(draftProject.scenes),
    [draftProject.scenes]
  );

  // Reset draft scrubber when switching to a different video
  useEffect(() => {
    setDraftTimeSec(0);
    setDraftPlaying(autoPlayDraft && !job.mp4Url);
  }, [job.videoNumber, job.mp4Url, autoPlayDraft]);

  // Draw current frame to 9:16 canvas whenever not rendered to MP4
  useEffect(() => {
    if (job.mp4Url || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    renderProjectFrame(
      ctx,
      draftProject,
      DEFAULT_CHARACTERS[0],
      draftTimeSec,
      360,
      640,
      draftCompanion
    );
  }, [job.mp4Url, draftProject, draftCompanion, draftTimeSec]);

  // Animate canvas playback when playing draft preview
  useEffect(() => {
    if (job.mp4Url || !draftPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      setDraftTimeSec((prev) => {
        const next = prev + dt;
        return next >= draftDuration ? 0 : next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [job.mp4Url, draftPlaying, draftDuration]);

  if (job.mp4Url) {
    return (
      <div className="bg-[#0c0d0f] border border-[#1f2328] rounded-xl p-3 space-y-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#9aa0a6]">
          <span className="text-[#4ade80] font-semibold">
            Final Rendered MP4
          </span>
          {onExpandPreview && (
            <button
              type="button"
              onClick={onExpandPreview}
              className="inline-flex items-center gap-1 text-[#edefef] hover:text-[#4ade80] font-medium transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Theater</span>
            </button>
          )}
        </div>

        <div className={`mx-auto w-full ${maxWidthClass} rounded-lg overflow-hidden bg-black ring-1 ring-white/10`}>
          <video
            key={job.mp4Url + job.updatedAt}
            src={job.mp4Url}
            poster={job.thumbnailUrl || undefined}
            controls
            playsInline
            preload="metadata"
            className="w-full aspect-[9/16] block"
          />
        </div>
      </div>
    );
  }

  const activeScene =
    draftTimeline.find(
      (entry) => draftTimeSec >= entry.startSec && draftTimeSec < entry.endSec
    )?.scene || draftTimeline[0]?.scene;

  return (
    <div className="bg-[#0c0d0f] border border-[#1f2328] rounded-xl p-3 space-y-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#9aa0a6]">
        <span>
          {job.scenes.length > 0
            ? "Storyboard Preview"
            : "Concept Draft"}
        </span>
        {onExpandPreview && (
          <button
            type="button"
            onClick={onExpandPreview}
            className="inline-flex items-center gap-1 text-[#edefef] hover:text-[#4ade80] font-medium transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Theater</span>
          </button>
        )}
      </div>

      <div className={`mx-auto w-full ${maxWidthClass} rounded-lg overflow-hidden bg-[#faf8f2] ring-1 ring-white/15`}>
        <canvas
          ref={canvasRef}
          width={360}
          height={640}
          className="w-full aspect-[9/16] block"
        />
      </div>

      {/* Draft Animation Controls */}
      <div className="bg-[#141619] border border-white/10 rounded-lg p-2.5 space-y-1.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDraftPlaying((p) => !p)}
            aria-label={draftPlaying ? "Pause draft preview" : "Play draft preview"}
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-md bg-white hover:bg-[#e5e7eb] text-[#0c0d0f] transition-colors cursor-pointer shrink-0"
          >
            {draftPlaying ? (
              <Pause className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <input
            type="range"
            min={0}
            max={draftDuration}
            step={0.1}
            value={Math.min(draftDuration, draftTimeSec)}
            onChange={(e) => {
              setDraftPlaying(false);
              setDraftTimeSec(Number(e.target.value));
            }}
            aria-label="Preview timeline"
            className="flex-1 accent-[#4ade80] cursor-pointer"
          />

          <span className="text-[11px] font-mono tabular-nums text-[#edefef] shrink-0">
            {formatSec(draftTimeSec)} / {formatSec(draftDuration)}
          </span>

          <button
            type="button"
            onClick={() => {
              setDraftPlaying(false);
              setDraftTimeSec(0);
            }}
            aria-label="Restart preview"
            className="min-w-[34px] min-h-[34px] inline-flex items-center justify-center rounded-md border border-white/10 bg-[#1a1d21] hover:bg-[#22262b] text-[#d1d5db] transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="text-[11px] text-[#9aa0a6] flex items-center justify-between gap-2">
          <span className="truncate">
            Scene {activeScene?.order || 1}: {activeScene?.title || "Preview"}
          </span>
          <span className="shrink-0">Silent draft</span>
        </div>
      </div>
    </div>
  );
}
