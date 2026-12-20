import { Loader2, Sparkles, X } from "lucide-react";
import { useState } from "react";
import {
  DEFAULT_VOICE_DIRECTION,
  PRODUCTION_PRESETS,
  VISUAL_STYLE_META,
  resolveCompanionCharacter,
} from "../data/defaults";
import type {
  AspectRatio,
  AutomationLevel,
  CaptionStyle,
  GeneralManagerReport,
  MusicMood,
  ProductionMode,
  Project,
  ResearchSource,
  ResolutionTier,
  Scene,
  SceneImageMode,
  StickmanCharacter,
  TargetPlatform,
  VisualStyle,
} from "../types/studio";
import { buildCaptionsFromScenes } from "../utils/captions";
import {
  getCachedSceneImage,
  setCachedSceneImage,
} from "../utils/imageCache";

interface NewProjectWizardProps {
  characters: StickmanCharacter[];
  initialPresetId?: string;
  initialTopic?: string;
  initialSourceText?: string;
  initialName?: string;
  initialDurationSec?: number;
  onClose: () => void;
  onCreateProject: (project: Project, autoRunVoiceAndRender: boolean) => void;
}

export function NewProjectWizard({
  characters,
  initialPresetId,
  initialTopic,
  initialSourceText,
  initialName,
  initialDurationSec,
  onClose,
  onCreateProject,
}: NewProjectWizardProps) {
  const preset =
    PRODUCTION_PRESETS.find((p) => p.id === initialPresetId) ||
    PRODUCTION_PRESETS[0];

  const [name, setName] = useState(initialName || "");
  const [topic, setTopic] = useState(initialTopic || "");
  const [sourceText, setSourceText] = useState(initialSourceText || "");
  const [audience, setAudience] = useState(
    "Curious beginners on social video"
  );
  const [targetDurationSec, setTargetDurationSec] = useState<number>(
    initialDurationSec || preset.durationSec
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(
    preset.aspectRatio
  );
  const [resolution, setResolution] = useState<ResolutionTier>("720p");
  const [fps, setFps] = useState<24 | 25 | 30>(24);
  const [platform, setPlatform] = useState<TargetPlatform>(preset.platform);
  const [visualStyle, setVisualStyle] = useState<VisualStyle>(
    preset.visualStyle
  );
  const [characterId, setCharacterId] = useState<string>(
    characters[0]?.id || "char-javi"
  );
  const [companionId, setCompanionId] = useState<string>(() =>
    resolveCompanionCharacter(characters, characters[0]?.id || "char-javi").id
  );
  const [musicMood, setMusicMood] = useState<MusicMood>(preset.musicMood);
  const [captionStyle, setCaptionStyle] =
    useState<CaptionStyle>("bold_educational");
  const [mode, setMode] = useState<ProductionMode>("code_engine");
  const [automationLevel, setAutomationLevel] =
    useState<AutomationLevel>("semi_auto");
  const [imagePreference, setImagePreference] =
    useState<SceneImageMode>("realistic");

  const [selectedPresetId, setSelectedPresetId] = useState<string>(preset.id);
  const [isPlanning, setIsPlanning] = useState(false);
  const [planningStatus, setPlanningStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSelectPreset = (nextPresetId: string) => {
    setSelectedPresetId(nextPresetId);
    const chosen = PRODUCTION_PRESETS.find((p) => p.id === nextPresetId);
    if (!chosen) return;
    setTargetDurationSec(chosen.durationSec);
    setAspectRatio(chosen.aspectRatio);
    setPlatform(chosen.platform);
    setVisualStyle(chosen.visualStyle);
    setMusicMood(chosen.musicMood);
  };

  const selectedChar =
    characters.find((c) => c.id === characterId) || characters[0];
  const selectedCompanion = resolveCompanionCharacter(
    characters,
    selectedChar?.id || characterId,
    companionId
  );

  const handleGenerateAndCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() && !sourceText.trim()) {
      setError("Enter a video topic or paste a script/article.");
      return;
    }

    setError(null);
    setIsPlanning(true);
    setPlanningStatus(
      targetDurationSec >= 180
        ? `Researching topic & planning ${Math.round(targetDurationSec / 60)}-minute chaptered storyboard...`
        : "Researching topic & planning scenes..."
    );

    try {
      const res = await fetch("/api/studio/generate-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: topic.trim(),
          sourceText: sourceText.trim(),
          audience: audience.trim(),
          targetDurationSec,
          orientation: aspectRatio,
          visualStyle,
          narrationStyle: selectedChar?.voiceDirection || DEFAULT_VOICE_DIRECTION,
          characterName: selectedChar?.name || "Javi",
          companionName: selectedCompanion.name,
          companionRole: selectedCompanion.role,
        }),
      });

      const data = (await res.json()) as {
        title?: string;
        voiceDirection?: string;
        researchSummary?: string;
        researchSources?: ResearchSource[];
        scenes?: Array<{
          title: string;
          speaker?: "primary" | "companion";
          speakerName?: string;
          narration: string;
          durationSec: number;
          visualType: Scene["visualType"];
          characterAction: Scene["characterAction"];
          characterEmotion: Scene["characterEmotion"];
          companionAction?: Scene["companionAction"];
          companionEmotion?: Scene["companionEmotion"];
          cameraMotion: Scene["cameraMotion"];
          transition: Scene["transition"];
          sfx: Scene["sfx"];
          headline: string;
          diagramLabels: string[];
          visualMetaphor: string;
          imagePrompt?: string;
          componentPhotoQuery?: string;
          modelVideoPrompt: string;
        }>;
        error?: string;
      };

      if (!res.ok || !Array.isArray(data.scenes) || data.scenes.length === 0) {
        throw new Error(data.error || "Failed to generate video storyboard.");
      }

      const projId = `proj_${Date.now()}`;
      const projectTopic = topic.trim() || data.title || "Custom Script Video";
      const researchSummary =
        typeof data.researchSummary === "string"
          ? data.researchSummary.trim()
          : "";
      const researchSources = Array.isArray(data.researchSources)
        ? data.researchSources
        : [];

      const scenes: Scene[] = data.scenes.map((s, idx) => {
        const speaker = s.speaker === "companion" ? "companion" : "primary";
        const speakerName =
          s.speakerName ||
          (speaker === "companion"
            ? selectedCompanion.name
            : selectedChar?.name || "Javi");
        return {
          id: `${projId}_s${idx + 1}`,
          order: idx + 1,
          title: s.title || `Scene ${idx + 1}`,
          speaker,
          speakerName,
          narration: s.narration || "",
          durationSec: Math.max(2, Number(s.durationSec) || 5),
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
          diagramLabels: Array.isArray(s.diagramLabels) ? s.diagramLabels : [],
          visualMetaphor: s.visualMetaphor || "",
          imagePrompt: s.imagePrompt || s.visualMetaphor || s.title || "",
          componentPhotoQuery: s.componentPhotoQuery || "",
          imageMode: imagePreference,
          modelVideoPrompt: s.modelVideoPrompt || "",
        };
      });

      // Specialist Image Agent: generate realistic component photos or shaded diagrams for tailored scenes
      const targetIndices = scenes
        .map((s, idx) => ({ s, idx }))
        .filter(
          ({ s }) =>
            s.visualType === "custom_illustration" ||
            s.visualType === "character_scene" ||
            s.visualType === "diagram_flow"
        )
        .map(({ idx }) => idx);

      if (targetIndices.length > 0) {
        let completed = 0;
        setPlanningStatus(
          `Image Agent sourcing realistic visuals (0/${targetIndices.length})...`
        );

        for (let i = 0; i < targetIndices.length; i += 3) {
          const chunk = targetIndices.slice(i, i + 3);
          await Promise.all(
            chunk.map(async (sceneIdx) => {
              const sc = scenes[sceneIdx];
              const promptDesc =
                sc.imagePrompt || sc.visualMetaphor || sc.title;
              const cachePrompt = `${promptDesc}|${sc.componentPhotoQuery || ""}`;
              const cachedUrl = getCachedSceneImage(
                projectTopic,
                sc.title,
                cachePrompt,
                visualStyle,
                imagePreference
              );
              if (cachedUrl) {
                scenes[sceneIdx] = {
                  ...scenes[sceneIdx],
                  imageUrl: cachedUrl,
                };
                completed += 1;
                setPlanningStatus(
                  `Image Agent sourcing realistic visuals (${completed}/${targetIndices.length})...`
                );
                return;
              }

              try {
                const imgRes = await fetch("/api/studio/generate-scene-image", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    projectId: projId,
                    sceneId: sc.id,
                    topic: projectTopic,
                    researchSummary,
                    sceneTitle: sc.title,
                    narration: sc.narration,
                    imagePrompt: promptDesc,
                    componentPhotoQuery: sc.componentPhotoQuery,
                    diagramLabels: sc.diagramLabels,
                    visualStyle,
                    imageMode: imagePreference,
                  }),
                });
                if (imgRes.ok) {
                  const imgData = (await imgRes.json()) as {
                    imageUrl?: string;
                    imageMode?: SceneImageMode;
                    imageSourceLabel?: string;
                  };
                  if (imgData.imageUrl) {
                    scenes[sceneIdx] = {
                      ...scenes[sceneIdx],
                      imageUrl: imgData.imageUrl,
                      imageMode: imgData.imageMode || imagePreference,
                      imageSourceLabel: imgData.imageSourceLabel,
                    };
                    setCachedSceneImage(
                      projectTopic,
                      sc.title,
                      cachePrompt,
                      visualStyle,
                      imgData.imageUrl,
                      imagePreference
                    );
                  }
                }
              } catch {
                // Keep scene valid; General Manager can auto-repair missed items
              } finally {
                completed += 1;
                setPlanningStatus(
                  `Image Agent sourcing realistic visuals (${completed}/${targetIndices.length})...`
                );
              }
            })
          );
        }
      }

      let newProject: Project = {
        id: projId,
        name: name.trim() || data.title || topic.trim().slice(0, 48),
        topic: projectTopic,
        audience: audience.trim(),
        mode,
        automationLevel,
        aspectRatio,
        resolution,
        fps,
        platform,
        visualStyle,
        characterId: selectedChar?.id || "char-javi",
        companionId: selectedCompanion.id,
        ttsModel: "gemini-3.8-flash-lite-tts",
        voiceName: selectedChar?.voiceName || "Puck",
        voiceDirection:
          selectedChar?.voiceDirection ||
          data.voiceDirection ||
          DEFAULT_VOICE_DIRECTION,
        musicMood,
        musicVolume: 0.16,
        captionStyle,
        captionsEnabled: true,
        scenes,
        captions: buildCaptionsFromScenes(scenes),
        researchSummary: researchSummary || undefined,
        researchSources:
          researchSources.length > 0 ? researchSources : undefined,
        lastRender: null,
        updatedAt: new Date().toISOString(),
      };

      // General Manager Initial Inspection (auto-restarts any missing visuals)
      try {
        setPlanningStatus("General Manager verifying storyboard & visuals...");
        const gmRes = await fetch("/api/studio/gm-verify-and-repair", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ project: newProject, autoRepair: false }),
        });
        if (gmRes.ok) {
          const gmData = (await gmRes.json()) as {
            report?: GeneralManagerReport;
          };
          if (gmData.report) {
            newProject = { ...newProject, gmReport: gmData.report };
          }
        }
      } catch {
        // Non-blocking audit
      }

      onCreateProject(newProject, automationLevel === "full_auto");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to plan video project."
      );
    } finally {
      setIsPlanning(false);
      setPlanningStatus(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-video-title"
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-xl">
        <div className="sticky top-0 bg-white px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2
              id="new-video-title"
              className="text-lg font-display font-bold text-slate-900"
            >
              Create New Stickman Video
            </h2>
            <p className="text-xs text-slate-500">
              AI plans the script, scenes, diagrams, camera, and SFX automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wizard"
            className="p-2 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleGenerateAndCreate} className="p-6 space-y-5">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="wiz-preset"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Format &amp; Length Preset
              </label>
              <select
                id="wiz-preset"
                value={selectedPresetId}
                onChange={(e) => handleSelectPreset(e.target.value)}
                className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {PRODUCTION_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} · {p.aspectRatio} · {p.platform} — {p.summary}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="wiz-topic"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Topic or Video Prompt
              </label>
              <input
                id="wiz-topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={
                  targetDurationSec >= 180
                    ? 'e.g. "How solar inverters, batteries, and MPPT controllers power a home"'
                    : 'e.g. "Explain how a solar panel works in 45 seconds"'
                }
                className="w-full px-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="wiz-source"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Optional Script, Notes, or Article Text
              </label>
              <textarea
                id="wiz-source"
                rows={3}
                value={sourceText}
                onChange={(e) => setSourceText(e.target.value)}
                placeholder="Paste your own script or reference notes here (leave blank for AI research & writing)..."
                className="w-full px-3.5 py-2 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="wiz-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Project Name (Optional)
              </label>
              <input
                id="wiz-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Auto-named from topic"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="wiz-audience"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Target Audience
              </label>
              <input
                id="wiz-audience"
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Video Format & Engine Grid */}
          <div className="pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Duration
              </label>
              <select
                value={targetDurationSec}
                onChange={(e) => {
                  const nextSec = Number(e.target.value);
                  setTargetDurationSec(nextSec);
                  if (nextSec >= 180 && platform === "YouTube Shorts") {
                    setPlatform("YouTube");
                    setAspectRatio("16:9");
                  }
                }}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <option value={30}>30 seconds</option>
                <option value={45}>45 seconds</option>
                <option value={60}>60 seconds (1 minute)</option>
                <option value={90}>90 seconds</option>
                <option value={120}>2 minutes</option>
                <option value={180}>3 minutes (Long)</option>
                <option value={300}>5 minutes (Long)</option>
                <option value={480}>8 minutes (Long)</option>
                <option value={600}>10 minutes (Long)</option>
                <option value={900}>15 minutes (Long)</option>
                <option value={1200}>20 minutes (Masterclass)</option>
                <option value={1800}>30 minutes (Full Course)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Orientation
              </label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <option value="9:16">9:16 Vertical</option>
                <option value="16:9">16:9 Landscape</option>
                <option value="1:1">1:1 Square</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Resolution
              </label>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value as ResolutionTier)}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <option value="480p">480p Fast</option>
                <option value="720p">720p HD</option>
                <option value="1080p">1080p Full HD</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Frame Rate
              </label>
              <select
                value={fps}
                onChange={(e) => setFps(Number(e.target.value) as 24 | 25 | 30)}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <option value={24}>24 FPS</option>
                <option value={25}>25 FPS</option>
                <option value={30}>30 FPS</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Platform
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as TargetPlatform)}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <option value="YouTube Shorts">YouTube Shorts</option>
                <option value="TikTok">TikTok</option>
                <option value="Instagram Reels">Instagram Reels</option>
                <option value="Facebook Reels">Facebook Reels</option>
                <option value="YouTube">YouTube</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Visual Style
              </label>
              <select
                value={visualStyle}
                onChange={(e) => setVisualStyle(e.target.value as VisualStyle)}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                {Object.entries(VISUAL_STYLE_META).map(([id, meta]) => (
                  <option key={id} value={id}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Primary Host
              </label>
              <select
                value={characterId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setCharacterId(nextId);
                  if (nextId === companionId) {
                    setCompanionId(
                      resolveCompanionCharacter(characters, nextId).id
                    );
                  }
                }}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.voiceName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Companion Co-Host
              </label>
              <select
                value={selectedCompanion.id}
                onChange={(e) => setCompanionId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                {characters
                  .filter((c) => c.id !== characterId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.voiceName})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Music Mood
              </label>
              <select
                value={musicMood}
                onChange={(e) => setMusicMood(e.target.value as MusicMood)}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <option value="technology">Technology</option>
                <option value="calm">Calm</option>
                <option value="inspirational">Inspirational</option>
                <option value="energetic">Energetic</option>
                <option value="none">None</option>
              </select>
            </div>
          </div>

          {targetDurationSec >= 120 && (
            <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 font-mono tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="font-sans font-semibold text-slate-800">
                Long-form chaptered production
              </span>
              <span aria-hidden="true">·</span>
              <span>
                ~{targetDurationSec <= 120
                  ? Math.round(targetDurationSec / 7.5)
                  : Math.max(
                      14,
                      Math.min(
                        48,
                        Math.round(
                          targetDurationSec / (targetDurationSec > 900 ? 28 : 16)
                        )
                      )
                    )}{" "}
                scenes
              </span>
              <span aria-hidden="true">·</span>
              <span>~{Math.round((targetDurationSec / 60) * 150)} spoken words</span>
              <span aria-hidden="true">·</span>
              <span className="font-sans">
                {targetDurationSec >= 180 ? "4–6 structured chapters" : "Extended storyboard"}
              </span>
            </div>
          )}

          {/* Mode, Visual Sourcing & Automation Level */}
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Component Visuals
              </label>
              <select
                value={imagePreference}
                onChange={(e) =>
                  setImagePreference(e.target.value as SceneImageMode)
                }
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <option value="realistic">Realistic Component Photos</option>
                <option value="auto">Auto (Photo + Diagrams)</option>
                <option value="diagram">Shaded Diagrams Only</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Production Engine
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as ProductionMode)}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <option value="code_engine">Mode B · Code Engine (Local MP4)</option>
                <option value="video_model">Mode A · AI Video Model Prompts</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Automation Level
              </label>
              <select
                value={automationLevel}
                onChange={(e) =>
                  setAutomationLevel(e.target.value as AutomationLevel)
                }
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <option value="manual">Manual (Approve every step)</option>
                <option value="semi_auto">Semi-Automatic (Review storyboard)</option>
                <option value="full_auto">Full Automation (Auto-voice &amp; render)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Caption Preset
              </label>
              <select
                value={captionStyle}
                onChange={(e) => setCaptionStyle(e.target.value as CaptionStyle)}
                className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <option value="bold_educational">Bold Educational</option>
                <option value="word_highlight">Word Highlight</option>
                <option value="minimal_white">Minimal White</option>
                <option value="outlined">Outlined White</option>
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPlanning}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer"
            >
              {isPlanning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>{planningStatus || "Researching & Planning..."}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>Research, Plan &amp; Generate Visuals</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
