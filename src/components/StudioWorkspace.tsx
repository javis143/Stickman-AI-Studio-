import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_VOICE_DIRECTION,
  VISUAL_STYLE_META,
  getDimensionsForConfig,
  resolveCompanionCharacter,
} from "../data/defaults";
import {
  computeEnvelopeFromAudioBuffer,
  scheduleBackgroundMusic,
  scheduleSfx,
} from "../engine/audioMixer";
import { runRealMp4Render, type RenderProgress } from "../engine/renderPipeline";
import {
  buildSceneTimeline,
  preloadProjectImages,
  registerImageReadyListener,
  renderProjectFrame,
} from "../engine/stickmanRenderer";
import type {
  AgentMonitorSnapshot,
  AspectRatio,
  CameraMotion,
  CaptionStyle,
  CharacterAction,
  CharacterEmotion,
  GeneralManagerReport,
  MusicMood,
  Project,
  ResolutionTier,
  Scene,
  SceneImageMode,
  SceneTransition,
  SceneVisualType,
  SfxType,
  StickmanCharacter,
  TtsModel,
  VisualStyle,
  VoiceName,
} from "../types/studio";
import {
  buildCaptionsFromScenes,
  exportCaptionsToSrt,
  exportCaptionsToVtt,
  getTotalProjectDuration,
} from "../utils/captions";
import {
  downloadVideoOrAsset,
  toSafeFilename,
} from "../utils/download";
import {
  getCachedSceneImage,
  setCachedSceneImage,
} from "../utils/imageCache";

interface StudioWorkspaceProps {
  project: Project;
  characters: StickmanCharacter[];
  onChangeProject: (project: Project) => void;
  autoTriggerProduction?: boolean;
  onConsumeAutoTrigger?: () => void;
  onOpenMonitor?: () => void;
}

type InspectorTab = "scenes" | "audio" | "captions" | "render" | "crew";

function formatClock(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const tenths = Math.floor((s % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(
    2,
    "0"
  )}.${tenths}`;
}

function formatTimelineTotal(sec: number): string {
  const s = Math.max(0, sec);
  if (s < 60) return `${s.toFixed(1)}s`;
  const mins = Math.floor(s / 60);
  const rem = Math.round(s % 60);
  if (rem === 60) return `${mins + 1}m 00s`;
  return `${mins}m ${String(rem).padStart(2, "0")}s`;
}

function createBrowserAudioContext(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  return new AudioCtx();
}

export function StudioWorkspace({
  project,
  characters,
  onChangeProject,
  autoTriggerProduction,
  onConsumeAutoTrigger,
  onOpenMonitor,
}: StudioWorkspaceProps) {
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("scenes");
  const [poolSummary, setPoolSummary] = useState<AgentMonitorSnapshot | null>(
    null
  );
  const [selectedSceneId, setSelectedSceneId] = useState<string>(
    project.scenes[0]?.id || ""
  );
  const [advancedMode, setAdvancedMode] = useState(false);

  // Playback state (sample-locked to Web Audio clock)
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBufferingAudio, setIsBufferingAudio] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playbackRef = useRef({
    playing: false,
    timeSec: 0,
  });
  const playbackClockRef = useRef({
    ctxStartTime: 0,
    offsetAtStart: 0,
  });

  // Unified Web Audio playback nodes & decoded AudioBuffer cache
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioBufferCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const activeVoiceNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const playbackEpochRef = useRef(0);
  const lastTriggeredSceneRef = useRef<string | null>(null);

  // Voice generation, scene illustration & render states
  const [voicingSceneId, setVoicingSceneId] = useState<string | null>(null);
  const [illustratingSceneId, setIllustratingSceneId] = useState<string | null>(
    null
  );
  const [uploadingSceneId, setUploadingSceneId] = useState<string | null>(null);
  const [isBatchIllustrating, setIsBatchIllustrating] = useState(false);
  const [isRunningGm, setIsRunningGm] = useState(false);
  const [showResearchBrief, setShowResearchBrief] = useState(false);
  const [imageLoadTick, setImageLoadTick] = useState(0);
  const [isBatchVoicing, setIsBatchVoicing] = useState(false);
  const [isExtendingScenes, setIsExtendingScenes] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [translatingLanguage, setTranslatingLanguage] = useState<string | null>(null);
  const [selectedTargetLang, setSelectedTargetLang] = useState("Spanish");
  const [renderProgress, setRenderProgress] = useState<RenderProgress | null>(
    null
  );
  const [isRendering, setIsRendering] = useState(false);
  const [isDownloadingKey, setIsDownloadingKey] = useState<string | null>(null);
  const [readyDownload, setReadyDownload] = useState<{
    filename: string;
    blobUrl: string;
  } | null>(null);
  const [studioError, setStudioError] = useState<string | null>(null);
  const renderAbortRef = useRef<AbortController | null>(null);
  const fileUploadInputRef = useRef<HTMLInputElement | null>(null);

  const projectRef = useRef(project);
  projectRef.current = project;

  const activeChar =
    characters.find((c) => c.id === project.characterId) || characters[0];
  const companionChar = resolveCompanionCharacter(
    characters,
    activeChar?.id || project.characterId,
    project.companionId
  );

  const timeline = buildSceneTimeline(project.scenes);
  const totalDuration = getTotalProjectDuration(project.scenes);
  const selectedScene =
    project.scenes.find((s) => s.id === selectedSceneId) || project.scenes[0];

  useEffect(() => {
    if (!project.scenes.some((s) => s.id === selectedSceneId)) {
      setSelectedSceneId(project.scenes[0]?.id || "");
    }
  }, [project.id, project.scenes, selectedSceneId]);

  useEffect(() => {
    if (inspectorTab !== "crew") return;
    let active = true;
    fetch("/api/agents/monitor", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { snapshot?: AgentMonitorSnapshot } | null) => {
        if (active && data?.snapshot) {
          setPoolSummary(data.snapshot);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [inspectorTab, isRunningGm]);

  const stopPreviewAudio = useCallback(() => {
    playbackEpochRef.current += 1;
    for (const node of activeVoiceNodesRef.current) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already stopped nodes
      }
    }
    activeVoiceNodesRef.current = [];
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    lastTriggeredSceneRef.current = null;
    setIsBufferingAudio(false);
  }, []);

  // Stop playback & reset playhead when switching projects or unmounting
  useEffect(() => {
    playbackRef.current.playing = false;
    playbackRef.current.timeSec = 0;
    setIsPlaying(false);
    setCurrentTime(0);
    setStudioError(null);
    setRenderProgress(null);
    stopPreviewAudio();
    return () => {
      stopPreviewAudio();
    };
  }, [project.id, stopPreviewAudio]);

  const updateProjectWithSyncedCaptions = useCallback(
    (patch: Partial<Project>, rebuildCaptions = false): Project => {
      const current = projectRef.current;
      const nextScenes = patch.scenes || current.scenes;
      const nextCaptions = rebuildCaptions
        ? buildCaptionsFromScenes(nextScenes)
        : patch.captions || current.captions;
      const nextProject: Project = {
        ...current,
        ...patch,
        scenes: nextScenes,
        captions: nextCaptions,
        updatedAt: new Date().toISOString(),
      };
      projectRef.current = nextProject;
      onChangeProject(nextProject);
      return nextProject;
    },
    [onChangeProject]
  );

  // Pre-decode any voiced scene WAVs and backfill missing speechEnvelope
  useEffect(() => {
    let cancelled = false;
    const urlsNeeded = project.scenes
      .filter((s) => s.audioUrl && !audioBufferCacheRef.current.has(s.audioUrl))
      .map((s) => s.audioUrl as string);

    if (urlsNeeded.length === 0) return;

    const decoderCtx = new OfflineAudioContext(1, 1, 24000);
    (async () => {
      let envelopeUpdatesNeeded = false;
      const nextEnvelopes = new Map<string, number[]>();

      await Promise.all(
        urlsNeeded.map(async (url) => {
          try {
            const res = await fetch(url);
            if (!res.ok) return;
            const buf = await res.arrayBuffer();
            const decoded = await decoderCtx.decodeAudioData(buf);
            if (cancelled) return;
            audioBufferCacheRef.current.set(url, decoded);
            const matchingScene = projectRef.current.scenes.find(
              (s) => s.audioUrl === url
            );
            if (
              matchingScene &&
              (!matchingScene.speechEnvelope ||
                matchingScene.speechEnvelope.length === 0)
            ) {
              nextEnvelopes.set(
                matchingScene.id,
                computeEnvelopeFromAudioBuffer(decoded, 20)
              );
              envelopeUpdatesNeeded = true;
            }
          } catch {
            // Skip failed pre-decode; playback will retry if needed
          }
        })
      );

      if (!cancelled && envelopeUpdatesNeeded) {
        const updatedScenes = projectRef.current.scenes.map((s) => {
          const env = nextEnvelopes.get(s.id);
          return env ? { ...s, speechEnvelope: env } : s;
        });
        updateProjectWithSyncedCaptions({ scenes: updatedScenes }, false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [project.scenes, updateProjectWithSyncedCaptions]);

  // Preload custom scene SVG illustrations and redraw canvas when ready
  useEffect(() => {
    let cancelled = false;
    const hasImages = project.scenes.some((s) => Boolean(s.imageUrl));
    if (!hasImages) return;
    preloadProjectImages(project).then(() => {
      if (!cancelled) {
        setImageLoadTick((n) => n + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [project]);

  useEffect(() => {
    return registerImageReadyListener(() => {
      setImageLoadTick((n) => n + 1);
    });
  }, []);

  // Draw current canvas frame whenever project, character, time, or loaded illustrations change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dims = getDimensionsForConfig(project.aspectRatio, "480p");
    if (canvas.width !== dims.width || canvas.height !== dims.height) {
      canvas.width = dims.width;
      canvas.height = dims.height;
    }
    renderProjectFrame(
      ctx,
      project,
      activeChar,
      currentTime,
      canvas.width,
      canvas.height,
      companionChar
    );
  }, [project, activeChar, companionChar, currentTime, imageLoadTick]);

  // Real-time 60fps animation loop synced to the hardware Web Audio clock
  useEffect(() => {
    if (!isPlaying) return;

    let rafId = 0;
    const tick = () => {
      if (!playbackRef.current.playing) return;
      const ctx = audioCtxRef.current;
      const { ctxStartTime, offsetAtStart } = playbackClockRef.current;
      const nextTime = ctx
        ? offsetAtStart + Math.max(0, ctx.currentTime - ctxStartTime)
        : playbackRef.current.timeSec + 1 / 60;

      if (nextTime >= totalDuration) {
        playbackRef.current.timeSec = 0;
        playbackRef.current.playing = false;
        setCurrentTime(0);
        setIsPlaying(false);
        stopPreviewAudio();
        return;
      }

      playbackRef.current.timeSec = nextTime;
      setCurrentTime(nextTime);

      const entry = timeline.find(
        (item) => nextTime >= item.startSec && nextTime < item.endSec
      );
      if (entry && lastTriggeredSceneRef.current !== entry.scene.id) {
        lastTriggeredSceneRef.current = entry.scene.id;
        setSelectedSceneId(entry.scene.id);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isPlaying, totalDuration, timeline, stopPreviewAudio]);

  const startUnifiedPlayback = useCallback(
    async (
      targetProject: Project,
      startOffsetSec?: number,
      preUnlockedCtx?: AudioContext
    ) => {
      stopPreviewAudio();
      const epoch = ++playbackEpochRef.current;
      const tl = buildSceneTimeline(targetProject.scenes);
      const dur = getTotalProjectDuration(targetProject.scenes);
      if (dur <= 0 || tl.length === 0) {
        preUnlockedCtx?.close().catch(() => {});
        return;
      }

      const rawOffset =
        startOffsetSec !== undefined
          ? startOffsetSec
          : playbackRef.current.timeSec >= dur - 0.1
          ? 0
          : playbackRef.current.timeSec;
      const startOffset = Math.max(0, Math.min(dur - 0.05, rawOffset));

      const ctx = preUnlockedCtx || createBrowserAudioContext();
      audioCtxRef.current = ctx;
      ctx.resume().catch(() => {});

      const scenesToPlay = tl.filter((item) => item.endSec > startOffset);
      const uncachedUrls = scenesToPlay
        .map((item) => item.scene.audioUrl)
        .filter(
          (url): url is string =>
            Boolean(url) && !audioBufferCacheRef.current.has(url as string)
        );

      if (uncachedUrls.length > 0) {
        setIsBufferingAudio(true);
        await Promise.all(
          uncachedUrls.map(async (url) => {
            try {
              const res = await fetch(url);
              if (!res.ok) return;
              const arr = await res.arrayBuffer();
              const decoded = await ctx.decodeAudioData(arr);
              audioBufferCacheRef.current.set(url, decoded);
            } catch {
              // Ignore failed fetch; visual playback still continues
            }
          })
        );
      }

      if (playbackEpochRef.current !== epoch) {
        return;
      }

      await ctx.resume().catch(() => {});
      if (playbackEpochRef.current !== epoch) {
        return;
      }

      setIsBufferingAudio(false);

      const audioStartCtxTime = ctx.currentTime + 0.04;
      playbackClockRef.current = {
        ctxStartTime: audioStartCtxTime,
        offsetAtStart: startOffset,
      };

      // Schedule every voiced clip sample-locked to audioStartCtxTime
      const scheduledNodes: AudioBufferSourceNode[] = [];
      for (const item of scenesToPlay) {
        const url = item.scene.audioUrl;
        if (!url) continue;
        const buf = audioBufferCacheRef.current.get(url);
        if (!buf) continue;

        const clipOffset = Math.max(0, startOffset - item.startSec);
        const remainingSceneDur = Math.max(
          0,
          item.endSec - Math.max(startOffset, item.startSec)
        );
        const playDur = Math.min(
          Math.max(0, buf.duration - clipOffset),
          remainingSceneDur
        );
        if (playDur <= 0.02) continue;

        const src = ctx.createBufferSource();
        src.buffer = buf;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(1.0, audioStartCtxTime);
        src.connect(gain);
        gain.connect(ctx.destination);

        const when =
          audioStartCtxTime + Math.max(0, item.startSec - startOffset);
        src.start(when, clipOffset, playDur);
        scheduledNodes.push(src);
      }
      activeVoiceNodesRef.current = scheduledNodes;

      // Schedule scene SFX relative to audioStartCtxTime
      for (const item of scenesToPlay) {
        if (item.scene.sfx === "none") continue;
        const sfxGlobalSec = item.startSec + 0.05;
        if (sfxGlobalSec < startOffset - 0.05) continue;
        const whenSfx =
          audioStartCtxTime + Math.max(0, sfxGlobalSec - startOffset);
        scheduleSfx(
          ctx,
          ctx.destination,
          item.scene.sfx,
          whenSfx,
          item.scene.sfxVolume ?? 0.6
        );
      }

      // Schedule ducked background music starting at audioStartCtxTime
      const remainingDur = Math.max(0.5, dur - startOffset);
      if (targetProject.musicMood !== "none" && targetProject.musicVolume > 0) {
        const duckIntervals = tl
          .filter((item) => Boolean(item.scene.audioUrl))
          .map((item) => ({
            start: Math.max(0, item.startSec - startOffset),
            end: Math.max(0, item.endSec - startOffset),
          }))
          .filter((d) => d.end > 0);
        scheduleBackgroundMusic(
          ctx,
          ctx.destination,
          targetProject.musicMood,
          remainingDur,
          targetProject.musicVolume,
          duckIntervals,
          audioStartCtxTime
        );
      }

      playbackRef.current.timeSec = startOffset;
      playbackRef.current.playing = true;
      setCurrentTime(startOffset);
      setIsPlaying(true);
    },
    [stopPreviewAudio]
  );

  const togglePlayback = () => {
    if (isPlaying || isBufferingAudio) {
      playbackRef.current.playing = false;
      setIsPlaying(false);
      stopPreviewAudio();
    } else {
      const unlockedCtx = createBrowserAudioContext();
      unlockedCtx.resume().catch(() => {});
      void startUnifiedPlayback(projectRef.current, undefined, unlockedCtx);
    }
  };

  const handleScrub = (timeSec: number) => {
    const clamped = Math.max(0, Math.min(totalDuration, timeSec));
    playbackRef.current.timeSec = clamped;
    lastTriggeredSceneRef.current = null;
    setCurrentTime(clamped);
    if (isPlaying || isBufferingAudio) {
      playbackRef.current.playing = false;
      setIsPlaying(false);
      stopPreviewAudio();
    }
  };

  const handleUpdateScene = (sceneId: string, patch: Partial<Scene>) => {
    const nextScenes = projectRef.current.scenes.map((s) => {
      if (s.id !== sceneId) return s;
      const narrationEdited =
        patch.narration !== undefined && patch.narration !== s.narration;
      if (narrationEdited) {
        return {
          ...s,
          ...patch,
          audioUrl: undefined,
          audioDurationSec: undefined,
          speechEnvelope: undefined,
        };
      }
      return { ...s, ...patch };
    });
    updateProjectWithSyncedCaptions({ scenes: nextScenes }, true);
  };

  const handleMoveScene = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= project.scenes.length) return;
    const copy = [...project.scenes];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    const reindexed = copy.map((s, i) => ({ ...s, order: i + 1 }));
    updateProjectWithSyncedCaptions({ scenes: reindexed }, true);
  };

  const handleAddScene = () => {
    const idx = project.scenes.length + 1;
    const newScene: Scene = {
      id: `scene_${Date.now()}`,
      order: idx,
      title: `Scene ${idx}`,
      narration: "Here is the next key insight to remember.",
      durationSec: 4.5,
      visualType: "character_scene",
      characterAction: "explaining",
      characterEmotion: "happy",
      cameraMotion: "slow_push",
      transition: "fade",
      sfx: "pop",
      sfxVolume: 0.55,
      headline: "Key Insight",
      diagramLabels: ["Step 1", "Step 2", "Result"],
      visualMetaphor: "Presenter explains next point",
      modelVideoPrompt: "Minimalist stickman explaining key concept.",
    };
    const nextScenes = [...project.scenes, newScene];
    updateProjectWithSyncedCaptions({ scenes: nextScenes }, true);
    setSelectedSceneId(newScene.id);
  };

  const handleDeleteScene = (sceneId: string) => {
    if (project.scenes.length <= 1) return;
    const filtered = project.scenes
      .filter((s) => s.id !== sceneId)
      .map((s, i) => ({ ...s, order: i + 1 }));
    updateProjectWithSyncedCaptions({ scenes: filtered }, true);
  };

  const handleExtendProjectScenes = async (addDurationSec = 60) => {
    const curProj = projectRef.current;
    if (curProj.scenes.length >= 48) {
      setStudioError(
        "Project already has near the 50-scene cloud sync limit. Increase scene durations (up to 120s) or split into a second episode."
      );
      return;
    }

    setStudioError(null);
    setIsExtendingScenes(true);
    try {
      const hasClosingCta =
        curProj.scenes.length > 1 &&
        curProj.scenes[curProj.scenes.length - 1]?.visualType === "cta_card";
      const baseScenes = hasClosingCta
        ? curProj.scenes.slice(0, -1)
        : curProj.scenes;
      const closingCta = hasClosingCta
        ? curProj.scenes[curProj.scenes.length - 1]
        : null;

      const res = await fetch("/api/studio/extend-scenes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: curProj.topic,
          audience: curProj.audience,
          visualStyle: curProj.visualStyle,
          characterName: activeChar?.name || "Javi",
          companionName: companionChar.name,
          researchSummary: curProj.researchSummary,
          existingSceneTitles: baseScenes.map((s) => s.title),
          lastNarration: baseScenes[baseScenes.length - 1]?.narration || "",
          addDurationSec,
        }),
      });

      const data = (await res.json()) as {
        scenes?: Array<{
          title?: string;
          speaker?: "primary" | "companion";
          speakerName?: string;
          narration?: string;
          durationSec?: number;
          visualType?: SceneVisualType;
          characterAction?: CharacterAction;
          characterEmotion?: CharacterEmotion;
          companionAction?: CharacterAction;
          companionEmotion?: CharacterEmotion;
          cameraMotion?: CameraMotion;
          transition?: SceneTransition;
          sfx?: SfxType;
          headline?: string;
          diagramLabels?: string[];
          visualMetaphor?: string;
          imagePrompt?: string;
          componentPhotoQuery?: string;
          modelVideoPrompt?: string;
        }>;
        error?: string;
      };

      if (!res.ok || !Array.isArray(data.scenes) || data.scenes.length === 0) {
        throw new Error(data.error || "Failed to generate continuation scenes.");
      }

      const maxAddable = Math.max(1, 50 - curProj.scenes.length);
      const stamp = Date.now();
      const addedScenes: Scene[] = data.scenes
        .slice(0, maxAddable)
        .map((s, idx) => {
          const speaker = s.speaker === "companion" ? "companion" : "primary";
          const speakerName =
            s.speakerName ||
            (speaker === "companion"
              ? companionChar.name
              : activeChar?.name || "Javi");
          return {
            id: `${curProj.id}_ext_${stamp}_${idx + 1}`,
            order: baseScenes.length + idx + 1,
            title: s.title || `Continuation ${idx + 1}`,
            speaker,
            speakerName,
            narration: s.narration || "",
            durationSec: Math.max(2, Math.min(120, Number(s.durationSec) || 12)),
            visualType: s.visualType || "custom_illustration",
            characterAction: s.characterAction || "explaining",
            characterEmotion: s.characterEmotion || "neutral",
            companionAction:
              s.companionAction ||
              (speaker === "companion" ? "thinking" : "explaining"),
            companionEmotion:
              s.companionEmotion ||
              (speaker === "companion" ? "confused" : "focused"),
            cameraMotion: s.cameraMotion || "slow_push",
            transition: s.transition || "fade",
            sfx: s.sfx || "pop",
            sfxVolume: 0.6,
            headline: s.headline || s.title || "",
            diagramLabels: Array.isArray(s.diagramLabels)
              ? s.diagramLabels
              : [],
            visualMetaphor: s.visualMetaphor || "",
            imagePrompt: s.imagePrompt || s.visualMetaphor || s.title || "",
            componentPhotoQuery: s.componentPhotoQuery || "",
            imageMode: "realistic",
            modelVideoPrompt: s.modelVideoPrompt || "",
          };
        });

      // Best-effort source visuals for newly extended visual scenes
      const imageTargets = addedScenes.filter(
        (s) =>
          s.visualType === "custom_illustration" ||
          s.visualType === "character_scene" ||
          s.visualType === "diagram_flow"
      );
      for (let i = 0; i < imageTargets.length; i += 3) {
        const chunk = imageTargets.slice(i, i + 3);
        await Promise.all(
          chunk.map(async (sc) => {
            try {
              const vis = await requestSceneIllustration(sc, false, "realistic");
              sc.imageUrl = vis.imageUrl;
              sc.imageMode = vis.imageMode;
              sc.imageSourceLabel = vis.imageSourceLabel;
            } catch {
              // Keep scene usable with stickman/diagram rendering if visual fetch fails
            }
          })
        );
      }

      const merged = [
        ...baseScenes,
        ...addedScenes,
        ...(closingCta ? [closingCta] : []),
      ].map((s, idx) => ({ ...s, order: idx + 1 }));

      updateProjectWithSyncedCaptions({ scenes: merged }, true);
      if (addedScenes[0]) {
        setSelectedSceneId(addedScenes[0].id);
      }
    } catch (err) {
      setStudioError(
        err instanceof Error ? err.message : "Failed to extend scenes."
      );
    } finally {
      setIsExtendingScenes(false);
    }
  };

  const synthesizeSceneVoice = async (
    scene: Scene,
    onWaitStatus?: (msg: string) => void
  ): Promise<Scene> => {
    const curProj = projectRef.current;
    const primaryHost =
      characters.find((c) => c.id === curProj.characterId) || characters[0];
    const compHost = resolveCompanionCharacter(
      characters,
      primaryHost?.id || curProj.characterId,
      curProj.companionId
    );
    const isCompanion = scene.speaker === "companion";
    const sceneVoiceName = isCompanion
      ? compHost.voiceName
      : curProj.voiceName;
    const sceneVoiceDirection = isCompanion
      ? compHost.voiceDirection
      : curProj.voiceDirection;

    const maxRateRetries = 3;
    for (let attempt = 1; attempt <= maxRateRetries; attempt++) {
      const res = await fetch("/api/tts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: curProj.id,
          sceneId: scene.id,
          model: curProj.ttsModel,
          text: scene.narration,
          voiceDirection: sceneVoiceDirection,
          voiceName: sceneVoiceName,
        }),
      });

      const data = (await res.json()) as {
        audioUrl?: string;
        durationSeconds?: number;
        speechEnvelope?: number[];
        retryAfterSeconds?: number;
        error?: string;
      };

      if (res.status === 429 && attempt < maxRateRetries) {
        const waitSec = Math.max(
          5,
          Math.min(65, data.retryAfterSeconds || 32)
        );
        for (let s = waitSec; s > 0; s--) {
          onWaitStatus?.(
            `Free-tier TTS limit — resuming "${scene.title}" in ${s}s...`
          );
          await new Promise((r) => setTimeout(r, 1000));
        }
        continue;
      }

      if (!res.ok || !data.audioUrl) {
        throw new Error(
          data.error || `Voice synthesis failed for ${scene.title}`
        );
      }

      const syncedDuration = Math.max(
        1.5,
        Number(((data.durationSeconds || scene.durationSec) + 0.25).toFixed(2))
      );

      return {
        ...scene,
        audioUrl: data.audioUrl,
        audioDurationSec: syncedDuration,
        durationSec: syncedDuration,
        speechEnvelope: Array.isArray(data.speechEnvelope)
          ? data.speechEnvelope
          : undefined,
      };
    }

    throw new Error(`Voice synthesis timed out for ${scene.title}`);
  };

  const handleGenerateSingleVoice = async (scene: Scene) => {
    setStudioError(null);
    setVoicingSceneId(scene.id);
    try {
      const updatedScene = await synthesizeSceneVoice(scene);
      const nextScenes = projectRef.current.scenes.map((s) =>
        s.id === scene.id ? updatedScene : s
      );
      updateProjectWithSyncedCaptions({ scenes: nextScenes }, true);
    } catch (err) {
      setStudioError(
        err instanceof Error ? err.message : "Failed to generate voice."
      );
    } finally {
      setVoicingSceneId(null);
    }
  };

  const requestSceneIllustration = async (
    scene: Scene,
    forceRegenerate = false,
    overrideMode?: SceneImageMode
  ): Promise<{
    imageUrl: string;
    imageMode: SceneImageMode;
    imageSourceLabel: string;
  }> => {
    const curProj = projectRef.current;
    const effectiveMode: SceneImageMode =
      overrideMode ||
      (scene.imageMode === "uploaded" ? "realistic" : scene.imageMode) ||
      "realistic";

    if (!forceRegenerate && scene.imageUrl) {
      return {
        imageUrl: scene.imageUrl,
        imageMode: scene.imageMode || effectiveMode,
        imageSourceLabel: scene.imageSourceLabel || "Scene Visual",
      };
    }

    const promptDesc = scene.imagePrompt || scene.visualMetaphor || scene.title;
    const cachePrompt = `${promptDesc}|${scene.componentPhotoQuery || ""}`;

    if (!forceRegenerate) {
      const cached = getCachedSceneImage(
        curProj.topic,
        scene.title,
        cachePrompt,
        curProj.visualStyle,
        effectiveMode
      );
      if (cached) {
        return {
          imageUrl: cached,
          imageMode: effectiveMode,
          imageSourceLabel:
            effectiveMode === "diagram"
              ? "AI Shaded Component Diagram"
              : "Cached Component Visual",
        };
      }
    }

    const res = await fetch("/api/studio/generate-scene-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: curProj.id,
        sceneId: scene.id,
        topic: curProj.topic,
        researchSummary: curProj.researchSummary,
        sceneTitle: scene.title,
        narration: scene.narration,
        imagePrompt: promptDesc,
        componentPhotoQuery: scene.componentPhotoQuery,
        diagramLabels: scene.diagramLabels,
        visualStyle: curProj.visualStyle,
        imageMode: effectiveMode,
      }),
    });
    const data = (await res.json()) as {
      imageUrl?: string;
      imageMode?: SceneImageMode;
      imageSourceLabel?: string;
      error?: string;
    };
    if (!res.ok || !data.imageUrl) {
      throw new Error(
        data.error || `Illustration failed for ${scene.title}`
      );
    }

    const resolvedMode = data.imageMode || effectiveMode;
    setCachedSceneImage(
      curProj.topic,
      scene.title,
      cachePrompt,
      curProj.visualStyle,
      data.imageUrl,
      resolvedMode
    );

    return {
      imageUrl: data.imageUrl,
      imageMode: resolvedMode,
      imageSourceLabel: data.imageSourceLabel || "Tailored Scene Visual",
    };
  };

  const handleGenerateSceneIllustration = async (
    scene: Scene,
    forceRegenerate = true,
    overrideMode?: SceneImageMode
  ) => {
    setStudioError(null);
    setIllustratingSceneId(scene.id);
    try {
      const res = await requestSceneIllustration(
        scene,
        forceRegenerate,
        overrideMode
      );
      const nextScenes = projectRef.current.scenes.map((s) => {
        if (s.id !== scene.id) return s;
        const usesImage =
          s.visualType === "custom_illustration" ||
          s.visualType === "character_scene" ||
          s.visualType === "diagram_flow";
        return {
          ...s,
          imageUrl: res.imageUrl,
          imageMode: res.imageMode,
          imageSourceLabel: res.imageSourceLabel,
          visualType: usesImage ? s.visualType : ("custom_illustration" as const),
        };
      });
      const updated = updateProjectWithSyncedCaptions(
        { scenes: nextScenes },
        false
      );
      await preloadProjectImages(updated);
      setImageLoadTick((n) => n + 1);
    } catch (err) {
      setStudioError(
        err instanceof Error
          ? err.message
          : "Failed to generate scene visual."
      );
    } finally {
      setIllustratingSceneId(null);
    }
  };

  const handleUploadCustomSceneImage = async (scene: Scene, file: File) => {
    setStudioError(null);
    setUploadingSceneId(scene.id);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            resolve(reader.result);
          } else {
            reject(new Error("Could not read image file."));
          }
        };
        reader.onerror = () => reject(new Error("Could not read image file."));
        reader.readAsDataURL(file);
      });

      const res = await fetch("/api/studio/upload-scene-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: projectRef.current.id,
          sceneId: scene.id,
          dataBase64,
        }),
      });
      const data = (await res.json()) as {
        imageUrl?: string;
        imageMode?: SceneImageMode;
        imageSourceLabel?: string;
        error?: string;
      };
      if (!res.ok || !data.imageUrl) {
        throw new Error(data.error || "Image upload failed.");
      }

      const nextScenes = projectRef.current.scenes.map((s) => {
        if (s.id !== scene.id) return s;
        const usesImage =
          s.visualType === "custom_illustration" ||
          s.visualType === "character_scene" ||
          s.visualType === "diagram_flow";
        return {
          ...s,
          imageUrl: data.imageUrl,
          imageMode: "uploaded" as const,
          imageSourceLabel: data.imageSourceLabel || "Uploaded Custom Image",
          visualType: usesImage ? s.visualType : ("custom_illustration" as const),
        };
      });
      const updated = updateProjectWithSyncedCaptions(
        { scenes: nextScenes },
        false
      );
      await preloadProjectImages(updated);
      setImageLoadTick((n) => n + 1);
    } catch (err) {
      setStudioError(
        err instanceof Error ? err.message : "Failed to upload scene image."
      );
    } finally {
      setUploadingSceneId(null);
      if (fileUploadInputRef.current) {
        fileUploadInputRef.current.value = "";
      }
    }
  };

  const handleGenerateMissingIllustrations = async () => {
    if (isBatchIllustrating) return;
    const targets = projectRef.current.scenes.filter(
      (s) =>
        (s.visualType === "custom_illustration" ||
          s.visualType === "character_scene" ||
          s.visualType === "diagram_flow") &&
        !s.imageUrl
    );
    if (targets.length === 0) return;

    setStudioError(null);
    setIsBatchIllustrating(true);
    try {
      let currentScenes = [...projectRef.current.scenes];
      for (const sc of targets) {
        setIllustratingSceneId(sc.id);
        try {
          const imgRes = await requestSceneIllustration(sc, false);
          currentScenes = currentScenes.map((item) =>
            item.id === sc.id
              ? {
                  ...item,
                  imageUrl: imgRes.imageUrl,
                  imageMode: imgRes.imageMode,
                  imageSourceLabel: imgRes.imageSourceLabel,
                }
              : item
          );
          const updated = updateProjectWithSyncedCaptions(
            { scenes: currentScenes },
            false
          );
          await preloadProjectImages(updated);
          setImageLoadTick((n) => n + 1);
        } catch (err) {
          setStudioError(
            err instanceof Error
              ? err.message
              : `Failed to source visual for ${sc.title}.`
          );
        }
      }
    } finally {
      setIllustratingSceneId(null);
      setIsBatchIllustrating(false);
    }
  };

  const handleRunGeneralManager = async (autoRepair = true) => {
    if (isRunningGm || isBatchVoicing || isBatchIllustrating || isRendering) {
      return;
    }
    setStudioError(null);
    setIsRunningGm(true);
    try {
      const res = await fetch("/api/studio/gm-verify-and-repair", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project: projectRef.current,
          autoRepair,
        }),
      });
      const data = (await res.json()) as {
        project?: Project;
        report?: GeneralManagerReport;
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error || "General Manager verification failed.");
      }

      const updated = updateProjectWithSyncedCaptions(
        {
          ...(data.project
            ? {
                scenes: data.project.scenes,
                researchSummary: data.project.researchSummary,
                researchSources: data.project.researchSources,
              }
            : {}),
          gmReport: data.report,
        },
        true
      );
      await preloadProjectImages(updated);
      setImageLoadTick((n) => n + 1);
    } catch (err) {
      setStudioError(
        err instanceof Error ? err.message : "General Manager audit failed."
      );
    } finally {
      setIsRunningGm(false);
    }
  };

  const handleTranslateProject = async (targetLang: string) => {
    if (!targetLang || translatingLanguage) return;
    setStudioError(null);
    setTranslatingLanguage(targetLang);
    try {
      const payloadScenes = projectRef.current.scenes.map((s) => ({
        id: s.id,
        narration: s.narration,
        title: s.title,
        headline: s.headline,
        diagramLabels: s.diagramLabels,
      }));

      const res = await fetch("/api/studio/translate-project", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenes: payloadScenes,
          targetLanguage: targetLang,
        }),
      });

      const data = (await res.json()) as {
        translatedScenes?: Array<{
          id: string;
          title: string;
          narration: string;
          headline: string;
          diagramLabels: string[];
        }>;
        error?: string;
      };

      if (!res.ok || !Array.isArray(data.translatedScenes)) {
        throw new Error(data.error || "Translation failed.");
      }

      const nextScenes = projectRef.current.scenes.map((s) => {
        const found = data.translatedScenes?.find((ts) => ts.id === s.id);
        if (!found) return s;
        return {
          ...s,
          title: found.title || s.title,
          narration: found.narration || s.narration,
          headline: found.headline || s.headline,
          diagramLabels: Array.isArray(found.diagramLabels)
            ? found.diagramLabels
            : s.diagramLabels,
          audioUrl: undefined,
          audioDurationSec: undefined,
          speechEnvelope: undefined,
        };
      });

      updateProjectWithSyncedCaptions({ scenes: nextScenes }, true);
    } catch (err) {
      setStudioError(
        err instanceof Error ? err.message : "Project translation failed."
      );
    } finally {
      setTranslatingLanguage(null);
    }
  };

  const ensureAllScenesVoiced = useCallback(
    async (forceAll = false): Promise<Project> => {
      const currentScenes = [...projectRef.current.scenes];
      const indicesToVoice = currentScenes
        .map((s, i) => ({ s, i }))
        .filter(
          ({ s }) =>
            s.narration.trim().length > 0 && (forceAll || !s.audioUrl)
        );

      if (indicesToVoice.length === 0) {
        return projectRef.current;
      }

      setStudioError(null);
      setIsBatchVoicing(true);
      try {
        let latestProject = projectRef.current;
        for (let k = 0; k < indicesToVoice.length; k++) {
          const { i } = indicesToVoice[k];
          setBatchProgress(
            `Synthesizing scene ${k + 1} of ${indicesToVoice.length}...`
          );
          const updated = await synthesizeSceneVoice(
            currentScenes[i],
            (waitMsg) => setBatchProgress(waitMsg)
          );
          currentScenes[i] = updated;
          latestProject = updateProjectWithSyncedCaptions(
            { scenes: [...currentScenes] },
            true
          );
        }
        return latestProject;
      } finally {
        setIsBatchVoicing(false);
        setBatchProgress(null);
      }
    },
    [updateProjectWithSyncedCaptions]
  );

  const handleGenerateAllVoices = useCallback(async () => {
    if (isBatchVoicing) return;
    try {
      await ensureAllScenesVoiced(true);
    } catch (err) {
      setStudioError(
        err instanceof Error ? err.message : "Batch voice synthesis failed."
      );
    }
  }, [isBatchVoicing, ensureAllScenesVoiced]);

  const handleVoiceAndPlay = useCallback(async () => {
    if (isBatchVoicing || isRendering) return;
    const unlockedCtx = createBrowserAudioContext();
    unlockedCtx.resume().catch(() => {});
    try {
      const voicedProject = await ensureAllScenesVoiced(false);
      await startUnifiedPlayback(voicedProject, 0, unlockedCtx);
    } catch (err) {
      unlockedCtx.close().catch(() => {});
      setStudioError(
        err instanceof Error ? err.message : "Voice synthesis failed."
      );
    }
  }, [isBatchVoicing, isRendering, ensureAllScenesVoiced, startUnifiedPlayback]);

  const handleDownloadAsset = useCallback(
    async (url: string, filename: string, key: string) => {
      setStudioError(null);
      setReadyDownload(null);
      setIsDownloadingKey(key);
      try {
        const blobUrl = await downloadVideoOrAsset(url, filename);
        if (filename.toLowerCase().endsWith(".mp4")) {
          setReadyDownload({ filename, blobUrl });
        }
      } catch (err) {
        setStudioError(
          err instanceof Error ? err.message : "Failed to download file."
        );
      } finally {
        setIsDownloadingKey(null);
      }
    },
    []
  );

  const handleRenderMp4 = useCallback(
    async (autoDownload = false) => {
      if (isRendering) return;
      setStudioError(null);
      setReadyDownload(null);
      setIsRendering(true);
      setInspectorTab("render");

      const controller = new AbortController();
      renderAbortRef.current = controller;

      try {
        const hasUnvoiced = projectRef.current.scenes.some(
          (s) => s.narration.trim().length > 0 && !s.audioUrl
        );
        if (hasUnvoiced) {
          setRenderProgress({
            stage: "preparing",
            percent: 2,
            message: "Synthesizing missing scene voiceovers first...",
          });
        }
        const readyProject = await ensureAllScenesVoiced(false);

        const output = await runRealMp4Render({
          project: readyProject,
          character: activeChar,
          companionCharacter: companionChar,
          onProgress: setRenderProgress,
          signal: controller.signal,
        });

        updateProjectWithSyncedCaptions({ lastRender: output }, false);
        setIsRendering(false);
        setRenderProgress(null);
        renderAbortRef.current = null;

        if (autoDownload && output.mp4Url) {
          const filename = toSafeFilename(readyProject.name, "mp4");
          const blobUrl = await downloadVideoOrAsset(output.mp4Url, filename);
          setReadyDownload({ filename, blobUrl });
        }
      } catch (err) {
        setStudioError(
          err instanceof Error ? err.message : "Video rendering failed."
        );
        setRenderProgress(null);
      } finally {
        setIsRendering(false);
        renderAbortRef.current = null;
      }
    },
    [
      isRendering,
      activeChar,
      companionChar,
      ensureAllScenesVoiced,
      updateProjectWithSyncedCaptions,
    ]
  );

  const handleDownloadVideoClick = useCallback(() => {
    const existing = projectRef.current.lastRender?.mp4Url;
    if (existing) {
      void handleDownloadAsset(
        existing,
        toSafeFilename(projectRef.current.name, "mp4"),
        "toolbar-mp4"
      );
    } else {
      void handleRenderMp4(true);
    }
  }, [handleDownloadAsset, handleRenderMp4]);

  // Support Full Automation auto-pipeline when triggered from Wizard
  useEffect(() => {
    if (!autoTriggerProduction) return;
    onConsumeAutoTrigger?.();
    (async () => {
      await handleRenderMp4(true);
    })();
  }, [autoTriggerProduction, onConsumeAutoTrigger, handleRenderMp4]);

  const handleDownloadText = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.style.display = "none";
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const voicedCount = project.scenes.filter((s) => Boolean(s.audioUrl)).length;

  return (
    <div className="space-y-5">
      {/* Workspace Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono">{project.aspectRatio}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{project.resolution}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{project.fps} FPS</span>
            <span aria-hidden="true">·</span>
            <span>{VISUAL_STYLE_META[project.visualStyle]?.label}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {voicedCount}/{project.scenes.length} voiced
            </span>
          </div>
          <h1 className="text-base sm:text-lg font-display font-bold text-slate-900 truncate">
            {project.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() =>
                updateProjectWithSyncedCaptions({ mode: "code_engine" })
              }
              title="Switch studio execution mode to Code Engine"
              className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                project.mode === "code_engine"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Code Engine (B)
            </button>
            <button
              type="button"
              onClick={() =>
                updateProjectWithSyncedCaptions({ mode: "video_model" })
              }
              title="Switch studio execution mode to AI Video Model"
              className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                project.mode === "video_model"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              AI Video Model (A)
            </button>
          </div>

          <button
            type="button"
            onClick={handleGenerateAllVoices}
            disabled={isBatchVoicing || isRendering}
            title="Synthesize voiceover audio for all unvoiced scenes in the project"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {isBatchVoicing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>{batchProgress || "Voicing..."}</span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Voice All Scenes</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleRenderMp4(false)}
            disabled={isRendering || isBatchVoicing}
            title="Render high-definition MP4 video with FFmpeg verification & QA report"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {isRendering ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                <span>
                  Rendering {renderProgress ? `${renderProgress.percent}%` : "..."}
                </span>
              </>
            ) : (
              <>
                <Film className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{project.lastRender?.mp4Url ? "Re-render MP4" : "Render MP4"}</span>
              </>
            )}
          </button>

          {project.lastRender?.mp4Url && !isRendering ? (
            <button
              type="button"
              disabled={isDownloadingKey === "header_mp4"}
              onClick={() =>
                void handleDownloadAsset(
                  project.lastRender!.mp4Url,
                  toSafeFilename(project.name, "mp4"),
                  "header_mp4"
                )
              }
              title="Download rendered MP4 video file"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {isDownloadingKey === "header_mp4" ? "Downloading..." : "Download MP4"}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleDownloadVideoClick}
              disabled={
                isRendering ||
                isBatchVoicing ||
                isDownloadingKey === "toolbar-mp4"
              }
              title="Download rendered MP4 video file"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {isDownloadingKey === "toolbar-mp4" ? (
                <>
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Downloading...</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export Video</span>
                </>
              )}
            </button>
          )}
        </div>
      </section>

      {studioError && (
        <div
          role="alert"
          className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800 flex flex-wrap items-center justify-between gap-4"
        >
          <span>{studioError}</span>
          <div className="flex items-center gap-3">
            {studioError.includes("cookie check") && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#15803d] hover:bg-[#166534] text-white text-xs font-semibold"
              >
                Open App in New Tab
              </a>
            )}
            <button
              type="button"
              onClick={() => setStudioError(null)}
              className="text-xs font-semibold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {readyDownload && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs flex flex-wrap items-center justify-between gap-3">
          <span className="font-medium text-emerald-900 truncate">
            MP4 ready: <span className="font-mono">{readyDownload.filename}</span> — if automatic download was blocked, tap Save MP4 Now.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={readyDownload.blobUrl}
              download={readyDownload.filename}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#15803d] hover:bg-[#166534] text-white font-semibold"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save MP4 Now</span>
            </a>
            <button
              type="button"
              onClick={() => setReadyDownload(null)}
              className="text-emerald-800 hover:underline px-1 cursor-pointer bg-transparent border-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Preview Stage + Timeline */}
        <div className="lg:col-span-7 space-y-5">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="text-xs font-medium text-slate-500">
                Real-Time Code Engine Preview ·{" "}
                <span className="font-mono text-slate-700">
                  {activeChar?.name || "Javi"} &amp; {companionChar.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAdvancedMode((v) => !v)}
                title={advancedMode ? "Switch to simplified studio mode" : "Open advanced configuration controls"}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                {advancedMode ? "Simple Mode" : "Advanced Controls"}
              </button>
            </div>

            {/* Canvas Viewport */}
            <div className="bg-slate-950/95 rounded-lg p-4 flex items-center justify-center">
              <canvas
                ref={canvasRef}
                className={`rounded shadow-md bg-white ${
                  project.aspectRatio === "9:16"
                    ? "h-[430px] w-auto max-w-full"
                    : project.aspectRatio === "1:1"
                    ? "h-[390px] w-auto max-w-full"
                    : "w-full max-w-[640px] h-auto"
                }`}
              />
            </div>

            {/* Transport Controls */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={togglePlayback}
                  disabled={isBufferingAudio}
                  title={isPlaying ? "Pause preview playback" : "Play preview playback"}
                  aria-label={isPlaying ? "Pause preview" : "Play preview"}
                  className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-slate-900 text-white hover:bg-slate-800 disabled:bg-slate-400 cursor-pointer"
                >
                  {isBufferingAudio ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : isPlaying ? (
                    <Pause className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Play className="w-4 h-4 translate-x-[1px]" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleScrub(0)}
                  title="Restart preview from beginning (0:00)"
                  aria-label="Restart preview"
                  className="inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                </button>
                <div className="font-mono text-sm tabular-nums text-slate-700 pl-1">
                  <span className="font-semibold text-slate-900">
                    {formatClock(currentTime)}
                  </span>
                  <span className="text-slate-400 mx-1.5">/</span>
                  <span>{formatClock(totalDuration)}</span>
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={Math.max(1, totalDuration)}
                step={0.05}
                value={currentTime}
                onChange={(e) => handleScrub(Number(e.target.value))}
                aria-label="Timeline playhead"
                className="flex-1 min-w-[140px] accent-blue-600 cursor-pointer"
              />
            </div>

            {voicedCount < project.scenes.length && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-blue-50/70 border border-blue-200 rounded-lg">
                <div className="flex items-center gap-2 text-xs text-slate-700">
                  <Volume2
                    className="w-4 h-4 text-blue-600 shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Voiceover pending ({voicedCount}/{project.scenes.length} scenes voiced). Synthesize narration to hear synchronized speech &amp; lip-sync.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleVoiceAndPlay}
                  disabled={isBatchVoicing || isRendering}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isBatchVoicing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      <span>{batchProgress || "Voicing..."}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Voice &amp; Play</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </section>

          {/* Multi-Track Timeline */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold text-slate-900">
                Production Timeline
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {project.scenes.length} scenes ·{" "}
                {formatTimelineTotal(totalDuration)}
              </span>
            </div>

            {/* Scene Track */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-500">
                Visual &amp; Character Scenes
              </div>
              <div className="flex gap-1 overflow-x-auto pb-1">
                {timeline.map((item) => {
                  const pct = Math.max(
                    10,
                    (item.durationSec / Math.max(1, totalDuration)) * 100
                  );
                  const isSel = item.scene.id === selectedScene?.id;
                  const isNow =
                    currentTime >= item.startSec && currentTime < item.endSec;
                  return (
                    <button
                      key={item.scene.id}
                      type="button"
                      onClick={() => {
                        setSelectedSceneId(item.scene.id);
                        handleScrub(item.startSec + 0.05);
                      }}
                      title={`Jump to Scene ${item.scene.order}: ${item.scene.title} (${item.durationSec.toFixed(1)}s)`}
                      style={{ width: `${pct}%`, minWidth: "96px" }}
                      className={`text-left px-2.5 py-2 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                        isSel
                          ? "border-blue-600 bg-blue-50/70"
                          : isNow
                          ? "border-slate-400 bg-slate-100"
                          : "border-slate-200 bg-slate-50 hover:bg-slate-100"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-slate-500">
                        <span>
                          S{item.scene.order} ·{" "}
                          {item.scene.speaker === "companion"
                            ? companionChar.name
                            : activeChar?.name || "Javi"}
                        </span>
                        <span>{item.durationSec.toFixed(1)}s</span>
                      </div>
                      <div className="text-xs font-semibold text-slate-900 truncate mt-0.5">
                        {item.scene.title}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Narration & Audio Sync Track */}
              <div className="text-[11px] font-semibold text-slate-500 pt-1">
                Narration Voiceover &amp; SFX Sync
              </div>
              <div className="flex gap-1 overflow-x-auto">
                {timeline.map((item) => {
                  const pct = Math.max(
                    10,
                    (item.durationSec / Math.max(1, totalDuration)) * 100
                  );
                  const voiced = Boolean(item.scene.audioUrl);
                  return (
                    <div
                      key={`aud-${item.scene.id}`}
                      style={{ width: `${pct}%`, minWidth: "96px" }}
                      className={`px-2.5 py-1.5 rounded border text-[11px] truncate shrink-0 ${
                        voiced
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : "border-dashed border-slate-200 bg-slate-50 text-slate-400"
                      }`}
                    >
                      {voiced
                        ? `WAV · ${item.scene.sfx !== "none" ? item.scene.sfx : "clean"}`
                        : "Unvoiced"}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Right Inspector */}
        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="grid grid-cols-5 border-b border-slate-200 bg-slate-50/70">
            {(
              [
                { id: "scenes", label: "Scenes" },
                { id: "audio", label: "Audio & Voice" },
                { id: "captions", label: "Captions" },
                { id: "render", label: "Render & QA" },
                { id: "crew", label: "Crew & GM" },
              ] as const
            ).map((tab) => {
              const active = inspectorTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  title={`Switch to ${tab.label} inspector panel`}
                  className={`py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? "border-blue-600 text-slate-900 bg-white"
                      : "border-transparent text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">
            {inspectorTab === "scenes" && selectedScene && (
              <>
                {(project.researchSummary ||
                  (project.researchSources &&
                    project.researchSources.length > 0)) && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowResearchBrief((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 hover:text-blue-700 cursor-pointer"
                      >
                        <BookOpen className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                        <span>
                          Topic Research &amp; Sources
                          {project.researchSources?.length
                            ? ` (${project.researchSources.length})`
                            : ""}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowResearchBrief((v) => !v)}
                        className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showResearchBrief ? "Hide" : "View"}
                      </button>
                    </div>
                    {showResearchBrief && (
                      <div className="space-y-2 pt-1 border-t border-slate-200/70">
                        {project.researchSummary && (
                          <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                            {project.researchSummary}
                          </p>
                        )}
                        {project.researchSources &&
                          project.researchSources.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {project.researchSources.map((src, idx) => (
                                <a
                                  key={`${src.uri}-${idx}`}
                                  href={src.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded border border-blue-200/70 max-w-[210px] truncate"
                                >
                                  <span className="truncate">{src.title}</span>
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                </a>
                              ))}
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                )}

                {project.scenes.some(
                  (s) =>
                    (s.visualType === "custom_illustration" ||
                      s.visualType === "character_scene" ||
                      s.visualType === "diagram_flow") &&
                    !s.imageUrl
                ) && (
                  <button
                    type="button"
                    onClick={handleGenerateMissingIllustrations}
                    disabled={isBatchIllustrating || illustratingSceneId !== null}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 border border-blue-200 rounded-lg cursor-pointer"
                  >
                    {isBatchIllustrating ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Sourcing missing realistic visuals...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Generate Missing Scene Visuals</span>
                      </>
                    )}
                  </button>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500 font-mono">
                    Editing Scene {selectedScene.order} of{" "}
                    {project.scenes.length}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleMoveScene(
                          project.scenes.findIndex(
                            (s) => s.id === selectedScene.id
                          ),
                          -1
                        )
                      }
                      aria-label="Move scene up"
                      className="p-1.5 border border-slate-200 rounded text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleMoveScene(
                          project.scenes.findIndex(
                            (s) => s.id === selectedScene.id
                          ),
                          1
                        )
                      }
                      aria-label="Move scene down"
                      className="p-1.5 border border-slate-200 rounded text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExtendProjectScenes(60)}
                      disabled={isExtendingScenes || project.scenes.length >= 48}
                      title={
                        project.scenes.length >= 48
                          ? "Maximum 50 scenes reached for cloud sync"
                          : "Use AI to write and append ~1 minute of new continuation scenes"
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 border border-blue-200 rounded cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {isExtendingScenes ? (
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>
                        {isExtendingScenes ? "Extending..." : "+1m"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExtendProjectScenes(180)}
                      disabled={isExtendingScenes || project.scenes.length >= 45}
                      title={
                        project.scenes.length >= 45
                          ? "Near 50-scene cloud sync limit"
                          : "Use AI to write and append ~3 minutes of deeper continuation scenes"
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>+3m</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExtendProjectScenes(300)}
                      disabled={isExtendingScenes || project.scenes.length >= 42}
                      title={
                        project.scenes.length >= 42
                          ? "Near 50-scene cloud sync limit"
                          : "Use AI to write and append ~5 minutes of deep-dive continuation scenes"
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>+5m</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAddScene}
                      title="Add scene"
                      className="p-1.5 border border-slate-200 rounded text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteScene(selectedScene.id)}
                      disabled={project.scenes.length <= 1}
                      aria-label="Delete scene"
                      className="p-1.5 border border-slate-200 rounded text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Scene Title
                  </label>
                  <input
                    type="text"
                    value={selectedScene.title}
                    onChange={(e) =>
                      handleUpdateScene(selectedScene.id, {
                        title: e.target.value,
                      })
                    }
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-600">
                      Spoken Narration
                    </label>
                    <button
                      type="button"
                      disabled={voicingSceneId === selectedScene.id}
                      onClick={() => handleGenerateSingleVoice(selectedScene)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer disabled:opacity-50"
                    >
                      {voicingSceneId === selectedScene.id ? (
                        <>
                          <Loader2
                            className="w-3 h-3 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Synthesizing...</span>
                        </>
                      ) : (
                        <>
                          <Mic className="w-3 h-3" aria-hidden="true" />
                          <span>
                            {selectedScene.audioUrl
                              ? "Re-Voice Scene"
                              : "Generate Scene Voice"}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={selectedScene.narration}
                    onChange={(e) =>
                      handleUpdateScene(selectedScene.id, {
                        narration: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  {selectedScene.audioUrl && (
                    <div className="mt-1.5 flex items-center justify-between text-xs text-emerald-700 font-mono">
                      <span>
                        Audio synced ({selectedScene.audioDurationSec?.toFixed(2)}s WAV)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadAsset(
                            selectedScene.audioUrl!,
                            toSafeFilename(
                              `${project.name}-scene-${selectedScene.order}`,
                              "wav"
                            ),
                            `clip-${selectedScene.id}`
                          )
                        }
                        className="underline cursor-pointer"
                      >
                        {isDownloadingKey === `clip-${selectedScene.id}`
                          ? "Downloading..."
                          : "Download clip"}
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Visual Diagram / Scene
                    </label>
                    <select
                      value={selectedScene.visualType}
                      onChange={(e) =>
                        handleUpdateScene(selectedScene.id, {
                          visualType: e.target.value as SceneVisualType,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="custom_illustration">
                        Custom Topic Illustration
                      </option>
                      <option value="character_scene">Character Scene</option>
                      <option value="circuit_direct_led">
                        Circuit: Direct LED (Overload)
                      </option>
                      <option value="circuit_series_resistor">
                        Circuit: Series Resistor (Safe)
                      </option>
                      <option value="water_pipe_analogy">
                        Water Pipe Flow Analogy
                      </option>
                      <option value="formula_board">Formula / Key Board</option>
                      <option value="comparison_split">Comparison Split</option>
                      <option value="diagram_flow">Flow Diagram</option>
                      <option value="cta_card">Closing CTA Card</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Duration (sec)
                    </label>
                    <input
                      type="number"
                      min={1.5}
                      max={120}
                      step={0.5}
                      value={selectedScene.durationSec}
                      onChange={(e) =>
                        handleUpdateScene(selectedScene.id, {
                          durationSec: Number(e.target.value) || 3,
                          audioDurationSec: undefined,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                    />
                  </div>

                  <div className="col-span-2">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Speaker (Unique Voice &amp; Lip-Sync)
                    </label>
                    <select
                      value={
                        selectedScene.speaker === "companion"
                          ? "companion"
                          : "primary"
                      }
                      onChange={(e) => {
                        const nextSpeaker =
                          e.target.value === "companion"
                            ? "companion"
                            : "primary";
                        const nextName =
                          nextSpeaker === "companion"
                            ? companionChar.name
                            : activeChar?.name || "Javi";
                        handleUpdateScene(selectedScene.id, {
                          speaker: nextSpeaker,
                          speakerName: nextName,
                          audioUrl: undefined,
                          audioDurationSec: undefined,
                          speechEnvelope: undefined,
                        });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="primary">
                        {activeChar?.name || "Javi"} ({project.voiceName} · Primary Host)
                      </option>
                      <option value="companion">
                        {companionChar.name} ({companionChar.voiceName} · Companion Co-Host)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {activeChar?.name || "Javi"} Action
                    </label>
                    <select
                      value={selectedScene.characterAction}
                      onChange={(e) =>
                        handleUpdateScene(selectedScene.id, {
                          characterAction: e.target.value as CharacterAction,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="idle">Idle</option>
                      <option value="walking">Walking</option>
                      <option value="pointing">Pointing</option>
                      <option value="explaining">Explaining</option>
                      <option value="thinking">Thinking</option>
                      <option value="shocked">Shocked</option>
                      <option value="holding_tool">Holding Tool</option>
                      <option value="writing_board">Writing on Board</option>
                      <option value="celebrating">Celebrating</option>
                      <option value="waving">Waving</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {activeChar?.name || "Javi"} Emotion
                    </label>
                    <select
                      value={selectedScene.characterEmotion}
                      onChange={(e) =>
                        handleUpdateScene(selectedScene.id, {
                          characterEmotion: e.target.value as CharacterEmotion,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="neutral">Neutral</option>
                      <option value="happy">Happy</option>
                      <option value="focused">Focused</option>
                      <option value="confused">Confused</option>
                      <option value="surprised">Surprised</option>
                      <option value="excited">Excited</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {companionChar.name} Action
                    </label>
                    <select
                      value={selectedScene.companionAction || "thinking"}
                      onChange={(e) =>
                        handleUpdateScene(selectedScene.id, {
                          companionAction: e.target.value as CharacterAction,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="idle">Idle</option>
                      <option value="walking">Walking</option>
                      <option value="pointing">Pointing</option>
                      <option value="explaining">Explaining</option>
                      <option value="thinking">Thinking</option>
                      <option value="shocked">Shocked</option>
                      <option value="holding_tool">Holding Tool</option>
                      <option value="writing_board">Writing on Board</option>
                      <option value="celebrating">Celebrating</option>
                      <option value="waving">Waving</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {companionChar.name} Emotion
                    </label>
                    <select
                      value={selectedScene.companionEmotion || "focused"}
                      onChange={(e) =>
                        handleUpdateScene(selectedScene.id, {
                          companionEmotion: e.target.value as CharacterEmotion,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="neutral">Neutral</option>
                      <option value="happy">Happy</option>
                      <option value="focused">Focused</option>
                      <option value="confused">Confused</option>
                      <option value="surprised">Surprised</option>
                      <option value="excited">Excited</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Camera Motion
                    </label>
                    <select
                      value={selectedScene.cameraMotion}
                      onChange={(e) =>
                        handleUpdateScene(selectedScene.id, {
                          cameraMotion: e.target.value as CameraMotion,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="static">Static</option>
                      <option value="slow_push">Slow Push In</option>
                      <option value="pan_left">Pan Left</option>
                      <option value="pan_right">Pan Right</option>
                      <option value="shake">Impact Shake</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Sound Effect (SFX)
                    </label>
                    <select
                      value={selectedScene.sfx}
                      onChange={(e) =>
                        handleUpdateScene(selectedScene.id, {
                          sfx: e.target.value as SfxType,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="none">None</option>
                      <option value="pop">Pop</option>
                      <option value="whoosh">Whoosh</option>
                      <option value="spark">Electrical Spark</option>
                      <option value="click">Switch Click</option>
                      <option value="warning">Warning Tone</option>
                      <option value="ding">Success Ding</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    On-Screen Headline
                  </label>
                  <input
                    type="text"
                    value={selectedScene.headline}
                    onChange={(e) =>
                      handleUpdateScene(selectedScene.id, {
                        headline: e.target.value,
                      })
                    }
                    className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                {/* Tailored Realistic Component Photo or Vector Visual */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <ImageIcon className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                      <span>Tailored Scene Visual</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        ref={fileUploadInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file && selectedScene) {
                            void handleUploadCustomSceneImage(selectedScene, file);
                          }
                        }}
                      />
                      <button
                        type="button"
                        disabled={
                          uploadingSceneId === selectedScene.id ||
                          illustratingSceneId === selectedScene.id
                        }
                        onClick={() => fileUploadInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded cursor-pointer disabled:opacity-50"
                      >
                        {uploadingSceneId === selectedScene.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Upload className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>Upload Photo</span>
                      </button>
                      <button
                        type="button"
                        disabled={
                          illustratingSceneId === selectedScene.id ||
                          isBatchIllustrating ||
                          uploadingSceneId === selectedScene.id
                        }
                        onClick={() =>
                          handleGenerateSceneIllustration(selectedScene, true)
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 disabled:opacity-50 cursor-pointer"
                      >
                        {illustratingSceneId === selectedScene.id ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                            <span>Sourcing...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3 h-3" aria-hidden="true" />
                            <span>
                              {selectedScene.imageUrl
                                ? "Regenerate Visual"
                                : "Generate Visual"}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {selectedScene.imageUrl && (
                    <div className="bg-white border border-slate-200 rounded-md overflow-hidden p-1.5 space-y-1">
                      <div className="flex items-center justify-center">
                        <img
                          src={selectedScene.imageUrl}
                          alt={selectedScene.title}
                          className="w-full max-h-36 object-contain"
                        />
                      </div>
                      {selectedScene.imageSourceLabel && (
                        <div className="text-[11px] font-medium text-slate-500 text-center truncate">
                          {selectedScene.imageSourceLabel}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Visual Source Mode
                      </label>
                      <select
                        value={
                          selectedScene.imageMode === "uploaded"
                            ? "realistic"
                            : selectedScene.imageMode || "realistic"
                        }
                        onChange={(e) => {
                          const mode = e.target.value as SceneImageMode;
                          handleUpdateScene(selectedScene.id, {
                            imageMode: mode,
                          });
                        }}
                        className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                      >
                        <option value="realistic">Realistic Photo</option>
                        <option value="auto">Auto (Photo / Diagram)</option>
                        <option value="diagram">Shaded Diagram SVG</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Component Search Query
                      </label>
                      <input
                        type="text"
                        value={selectedScene.componentPhotoQuery || ""}
                        onChange={(e) =>
                          handleUpdateScene(selectedScene.id, {
                            componentPhotoQuery: e.target.value,
                          })
                        }
                        placeholder="e.g. electrolytic capacitor"
                        className="w-full px-2 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Visual Direction Prompt
                    </label>
                    <textarea
                      rows={2}
                      value={
                        selectedScene.imagePrompt ??
                        selectedScene.visualMetaphor ??
                        ""
                      }
                      onChange={(e) =>
                        handleUpdateScene(selectedScene.id, {
                          imagePrompt: e.target.value,
                        })
                      }
                      placeholder="Describe the exact component, physical device, or cutaway diagram for this scene..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                    />
                  </div>
                </div>

                {(advancedMode || project.mode === "video_model") && (
                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Diagram Labels (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={selectedScene.diagramLabels.join(", ")}
                        onChange={(e) =>
                          handleUpdateScene(selectedScene.id, {
                            diagramLabels: e.target.value
                              .split(",")
                              .map((x) => x.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Transition
                      </label>
                      <select
                        value={selectedScene.transition}
                        onChange={(e) =>
                          handleUpdateScene(selectedScene.id, {
                            transition: e.target.value as SceneTransition,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                      >
                        <option value="fade">Fade</option>
                        <option value="slide">Slide</option>
                        <option value="cut">Hard Cut</option>
                      </select>
                    </div>

                    {project.mode === "video_model" && (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                        <div className="text-xs font-semibold text-slate-800">
                          Mode A · Video Model Shot Prompt
                        </div>
                        <p className="text-xs text-slate-500">
                          External video generators are not billed automatically; copy this character-locked shot prompt into your preferred video model adapter.
                        </p>
                        <textarea
                          rows={3}
                          value={selectedScene.modelVideoPrompt}
                          onChange={(e) =>
                            handleUpdateScene(selectedScene.id, {
                              modelVideoPrompt: e.target.value,
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded"
                        />
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {inspectorTab === "audio" && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Primary Host
                    </label>
                    <select
                      value={project.characterId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const c = characters.find((ch) => ch.id === nextId);
                        const nextComp =
                          project.companionId === nextId
                            ? resolveCompanionCharacter(characters, nextId).id
                            : project.companionId || companionChar.id;
                        updateProjectWithSyncedCaptions({
                          characterId: nextId,
                          companionId: nextComp,
                          voiceName: c?.voiceName || project.voiceName,
                          voiceDirection:
                            c?.voiceDirection || project.voiceDirection,
                        });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      {characters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.role})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Companion Co-Host
                    </label>
                    <select
                      value={companionChar.id}
                      onChange={(e) =>
                        updateProjectWithSyncedCaptions({
                          companionId: e.target.value,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      {characters
                        .filter((c) => c.id !== project.characterId)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.voiceName} · {c.role})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Visual Theme
                    </label>
                    <select
                      value={project.visualStyle}
                      onChange={(e) =>
                        updateProjectWithSyncedCaptions({
                          visualStyle: e.target.value as VisualStyle,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      {Object.entries(VISUAL_STYLE_META).map(([id, meta]) => (
                        <option key={id} value={id}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      TTS Engine
                    </label>
                    <select
                      value={project.ttsModel}
                      onChange={(e) =>
                        updateProjectWithSyncedCaptions({
                          ttsModel: e.target.value as TtsModel,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="gemini-3.8-flash-lite-tts">
                        Flash Lite TTS (Fast · Recommended)
                      </option>
                      <option value="gemini-3.8-flash-tts">
                        Flash TTS (Voice Design · 3 RPM Free Limit)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Voice Timbre
                    </label>
                    <select
                      value={project.voiceName}
                      onChange={(e) =>
                        updateProjectWithSyncedCaptions({
                          voiceName: e.target.value as VoiceName,
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="Puck">Puck (Energetic Male)</option>
                      <option value="Fenrir">Fenrir (Confident Male)</option>
                      <option value="Charon">Charon (Grounded Male)</option>
                      <option value="Zephyr">Zephyr (Clear Neutral)</option>
                      <option value="Kore">Kore (Bright Female)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-600">
                      Voice Direction
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateProjectWithSyncedCaptions({
                          voiceDirection: DEFAULT_VOICE_DIRECTION,
                        })
                      }
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Reset Default
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={project.voiceDirection}
                    onChange={(e) =>
                      updateProjectWithSyncedCaptions({
                        voiceDirection: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Background Music
                      </label>
                      <select
                        value={project.musicMood}
                        onChange={(e) =>
                          updateProjectWithSyncedCaptions({
                            musicMood: e.target.value as MusicMood,
                          })
                        }
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                      >
                        <option value="technology">Technology</option>
                        <option value="calm">Calm</option>
                        <option value="inspirational">Inspirational</option>
                        <option value="energetic">Energetic</option>
                        <option value="none">No Music</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Music Ducking Level (
                        {Math.round(project.musicVolume * 100)}%)
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={0.45}
                        step={0.02}
                        value={project.musicVolume}
                        onChange={(e) =>
                          updateProjectWithSyncedCaptions({
                            musicVolume: Number(e.target.value),
                          })
                        }
                        className="w-full mt-2 accent-blue-600"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGenerateAllVoices}
                    disabled={isBatchVoicing}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg cursor-pointer"
                  >
                    {isBatchVoicing ? (
                      <>
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          aria-hidden="true"
                        />
                        <span>{batchProgress || "Synthesizing..."}</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-4 h-4" aria-hidden="true" />
                        <span>Generate &amp; Sync All Scene Voices</span>
                      </>
                    )}
                  </button>

                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Multi-Language AI Localization &amp; Translation
                    </label>
                    <div className="flex items-center gap-2">
                      <select
                        value={selectedTargetLang}
                        onChange={(e) => setSelectedTargetLang(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="Spanish">Spanish (Español)</option>
                        <option value="French">French (Français)</option>
                        <option value="German">German (Deutsch)</option>
                        <option value="Mandarin Chinese">Mandarin Chinese (中文)</option>
                        <option value="Japanese">Japanese (日本語)</option>
                        <option value="Portuguese">Portuguese (Português)</option>
                        <option value="Hindi">Hindi (हिन्दी)</option>
                        <option value="Italian">Italian (Italiano)</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleTranslateProject(selectedTargetLang)}
                        disabled={translatingLanguage !== null || isBatchVoicing}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        {translatingLanguage ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            <span>Translating to {translatingLanguage}...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                            <span>Translate Script</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {inspectorTab === "captions" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={project.captionsEnabled}
                      onChange={(e) =>
                        updateProjectWithSyncedCaptions({
                          captionsEnabled: e.target.checked,
                        })
                      }
                      className="rounded accent-blue-600"
                    />
                    <span>Enable Burned-In Captions</span>
                  </label>

                  <button
                    type="button"
                    onClick={() =>
                      updateProjectWithSyncedCaptions({}, true)
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    <span>Auto-Sync Captions</span>
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Caption Style Preset
                  </label>
                  <select
                    value={project.captionStyle}
                    onChange={(e) =>
                      updateProjectWithSyncedCaptions({
                        captionStyle: e.target.value as CaptionStyle,
                      })
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                  >
                    <option value="bold_educational">Bold Educational Box</option>
                    <option value="word_highlight">
                      Word-by-Word Highlight
                    </option>
                    <option value="minimal_white">Minimal White</option>
                    <option value="outlined">Outlined High-Contrast</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadText(
                        exportCaptionsToSrt(project.captions),
                        `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.srt`,
                        "text/plain"
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Export SRT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleDownloadText(
                        exportCaptionsToVtt(project.captions),
                        `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.vtt`,
                        "text/vtt"
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Export VTT</span>
                  </button>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  {project.captions.map((cue) => (
                    <div
                      key={cue.id}
                      className="flex items-center gap-2 text-xs"
                    >
                      <span className="font-mono tabular-nums text-slate-400 w-24 shrink-0">
                        {cue.startSec.toFixed(1)}–{cue.endSec.toFixed(1)}s
                      </span>
                      <input
                        type="text"
                        value={cue.text}
                        onChange={(e) => {
                          const next = project.captions.map((c) =>
                            c.id === cue.id ? { ...c, text: e.target.value } : c
                          );
                          updateProjectWithSyncedCaptions({ captions: next });
                        }}
                        className="flex-1 px-2.5 py-1 border border-slate-200 rounded text-slate-800"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {inspectorTab === "render" && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Aspect Ratio
                    </label>
                    <select
                      value={project.aspectRatio}
                      onChange={(e) =>
                        updateProjectWithSyncedCaptions({
                          aspectRatio: e.target.value as AspectRatio,
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="9:16">9:16</option>
                      <option value="16:9">16:9</option>
                      <option value="1:1">1:1</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Resolution
                    </label>
                    <select
                      value={project.resolution}
                      onChange={(e) =>
                        updateProjectWithSyncedCaptions({
                          resolution: e.target.value as ResolutionTier,
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value="480p">480p</option>
                      <option value="720p">720p HD</option>
                      <option value="1080p">1080p FHD</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      FPS
                    </label>
                    <select
                      value={project.fps}
                      onChange={(e) =>
                        updateProjectWithSyncedCaptions({
                          fps: Number(e.target.value) as 24 | 25 | 30,
                        })
                      }
                      className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg"
                    >
                      <option value={24}>24</option>
                      <option value={25}>25</option>
                      <option value={30}>30</option>
                    </select>
                  </div>
                </div>

                {totalDuration >= 120 && (
                  <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                    Long-form video ({formatTimelineTotal(totalDuration)}):{" "}
                    <span className="font-semibold text-slate-800">
                      720p @ 24fps
                    </span>{" "}
                    is recommended for faster browser encoding and smooth playback.
                  </div>
                )}

                {isRendering && renderProgress ? (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                      <span>{renderProgress.message}</span>
                      <span className="font-mono tabular-nums">
                        {renderProgress.percent}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 transition-all duration-150"
                        style={{ width: `${renderProgress.percent}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => renderAbortRef.current?.abort()}
                      className="text-xs font-semibold text-red-600 hover:underline cursor-pointer"
                    >
                      Cancel Render
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {studioError && (
                      <div
                        role="alert"
                        className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
                      >
                        {studioError}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRenderMp4(false)}
                      disabled={isBatchVoicing}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 rounded-lg cursor-pointer"
                    >
                      <Film className="w-4 h-4" aria-hidden="true" />
                      <span>Render Verified MP4 Video</span>
                    </button>
                  </div>
                )}

                {project.lastRender && (
                  <div className="pt-3 border-t border-slate-200 space-y-4">
                    <div className="text-xs font-semibold text-slate-800">
                      Rendered MP4 Output &amp; FFprobe Verification
                    </div>

                    <video
                      controls
                      src={project.lastRender.mp4Url}
                      poster={project.lastRender.thumbnailUrl || undefined}
                      className="w-full max-h-[300px] rounded-lg bg-slate-950 border border-slate-200"
                    />

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isDownloadingKey === "render_mp4"}
                        onClick={() =>
                          void handleDownloadAsset(
                            project.lastRender!.mp4Url,
                            toSafeFilename(project.name, "mp4"),
                            "render_mp4"
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {isDownloadingKey === "render_mp4"
                            ? "Downloading..."
                            : `Download MP4 (${(
                                project.lastRender.probe.fileSizeBytes /
                                (1024 * 1024)
                              ).toFixed(1)} MB)`}
                        </span>
                      </button>
                      {project.lastRender.thumbnailUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadAsset(
                              project.lastRender!.thumbnailUrl!,
                              toSafeFilename(`${project.name}-thumbnail`, "png"),
                              "panel-thumb"
                            )
                          }
                          disabled={isDownloadingKey === "panel-thumb"}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Thumbnail</span>
                        </button>
                      )}
                      {project.lastRender.audioUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadAsset(
                              project.lastRender!.audioUrl!,
                              toSafeFilename(`${project.name}-audio`, "wav"),
                              "panel-wav"
                            )
                          }
                          disabled={isDownloadingKey === "panel-wav"}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Audio WAV</span>
                        </button>
                      )}
                    </div>

                    {/* Automated QA Report */}
                    <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                      <div className="px-3.5 py-2 bg-slate-50 text-xs font-semibold text-slate-700">
                        Automated QA Inspection Report
                      </div>
                      {project.lastRender.qaChecks.map((qa) => (
                        <div
                          key={qa.id}
                          className="px-3.5 py-2 flex items-start justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">
                              {qa.label}
                            </div>
                            <div className="text-slate-500">{qa.detail}</div>
                          </div>
                          {qa.passed ? (
                            <CheckCircle2
                              className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                              aria-label="Passed"
                            />
                          ) : (
                            <XCircle
                              className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                              aria-label="Needs attention"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {inspectorTab === "crew" && (
              <div className="space-y-4">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <ShieldCheck
                          className="w-4 h-4 text-emerald-600"
                          aria-hidden="true"
                        />
                        <span>General Manager &amp; Specialist Agent Crew</span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Each task runs on a dedicated specialist agent. The General Manager verifies all deliverables and restarts only missing or incomplete work.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="p-2 bg-white border border-slate-200 rounded text-xs">
                      <div className="font-semibold text-slate-800">
                        1. Research Agent
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Fact grounding &amp; component specs
                      </div>
                    </div>
                    <div className="p-2 bg-white border border-slate-200 rounded text-xs">
                      <div className="font-semibold text-slate-800">
                        2. Storyboard Agent
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Scripts, pacing &amp; visual prompts
                      </div>
                    </div>
                    <div className="p-2 bg-white border border-slate-200 rounded text-xs">
                      <div className="font-semibold text-slate-800">
                        3. Image Agent
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Realistic photos &amp; shaded SVG
                      </div>
                    </div>
                    <div className="p-2 bg-white border border-slate-200 rounded text-xs">
                      <div className="font-semibold text-slate-800">
                        4. Voiceover Agent
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Speech WAV &amp; lip-sync envelope
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      disabled={
                        isRunningGm ||
                        isBatchVoicing ||
                        isBatchIllustrating ||
                        isRendering
                      }
                      onClick={() => handleRunGeneralManager(true)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg cursor-pointer"
                    >
                      {isRunningGm ? (
                        <>
                          <Loader2
                            className="w-3.5 h-3.5 animate-spin"
                            aria-hidden="true"
                          />
                          <span>Verifying &amp; Restarting Agents...</span>
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Verify &amp; Auto-Fix Incomplete Work</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isRunningGm}
                      onClick={() => handleRunGeneralManager(false)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Audit Only</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="text-slate-600 font-mono tabular-nums">
                      {poolSummary
                        ? `${poolSummary.healthySlots}/${poolSummary.totalSlots} slots healthy · ${poolSummary.totalCreditsUsed}/${poolSummary.totalCreditBudget} cr · ${poolSummary.totalRotations} rotations`
                        : "Live credit & slot queue active"}
                    </div>
                    {onOpenMonitor && (
                      <button
                        type="button"
                        onClick={onOpenMonitor}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open Credit &amp; Queue Monitor</span>
                      </button>
                    )}
                  </div>
                </div>

                {project.gmReport && (
                  <div className="space-y-3">
                    <div
                      className={`p-3 border rounded-lg text-xs space-y-2 ${
                        project.gmReport.approved
                          ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                          : "bg-amber-50 border-amber-200 text-amber-900"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 font-semibold">
                        <span className="inline-flex items-center gap-1.5">
                          {project.gmReport.approved ? (
                            <CheckCircle2
                              className="w-4 h-4 text-emerald-600 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <AlertTriangle
                              className="w-4 h-4 text-amber-600 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span>{project.gmReport.summary}</span>
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 text-[11px] font-medium pt-1">
                        <div className="px-2 py-1 bg-white/80 rounded border border-black/5">
                          Research: {project.gmReport.researchOk ? "OK" : "Retry"}
                        </div>
                        <div className="px-2 py-1 bg-white/80 rounded border border-black/5">
                          Script: {project.gmReport.storyboardOk ? "OK" : "Retry"}
                        </div>
                        <div className="px-2 py-1 bg-white/80 rounded border border-black/5">
                          Visuals: {project.gmReport.visualsOk ? "OK" : "Retry"}
                        </div>
                        <div className="px-2 py-1 bg-white/80 rounded border border-black/5">
                          Voice: {project.gmReport.voiceoversOk ? "OK" : "Pending"}
                        </div>
                      </div>
                    </div>

                    {project.gmReport.restartedTasks.length > 0 && (
                      <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg space-y-1">
                        <div className="text-xs font-semibold text-blue-900">
                          Agent Tasks Restarted by General Manager
                        </div>
                        <ul className="space-y-1 text-xs text-blue-800 list-disc list-inside">
                          {project.gmReport.restartedTasks.map((task, idx) => (
                            <li key={idx}>{task}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                      <div className="px-3 py-2 bg-slate-50 text-xs font-semibold text-slate-700">
                        Per-Scene Deliverable Verification
                      </div>
                      {project.gmReport.sceneChecks.map((sc) => (
                        <div
                          key={sc.sceneId}
                          className="px-3 py-2.5 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                            <span className="truncate">
                              S{sc.sceneOrder}. {sc.sceneTitle}
                            </span>
                            {sc.narrationOk && sc.visualOk && sc.voiceOk ? (
                              <CheckCircle2
                                className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                                aria-label="All deliverables verified"
                              />
                            ) : (
                              <AlertTriangle
                                className="w-3.5 h-3.5 text-amber-600 shrink-0"
                                aria-label="Incomplete deliverable"
                              />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>
                              Script: {sc.narrationOk ? "OK" : "Missing"}
                            </span>
                            <span>
                              Visual:{" "}
                              {sc.visualOk
                                ? sc.visualDetail
                                : `Missing (${sc.visualDetail})`}
                            </span>
                            <span>
                              Voice:{" "}
                              {sc.voiceOk
                                ? sc.voiceDetail
                                : `Missing (${sc.voiceDetail})`}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
