export type VoiceName = "Puck" | "Fenrir" | "Charon" | "Kore" | "Zephyr";

export type TtsModel = "gemini-3.8-flash-tts" | "gemini-3.8-flash-lite-tts";

export type ProductionMode = "code_engine" | "video_model";

export type AutomationLevel = "manual" | "semi_auto" | "full_auto";

export type AspectRatio = "9:16" | "16:9" | "1:1";

export type ResolutionTier = "480p" | "720p" | "1080p";

export type TargetPlatform =
  | "YouTube Shorts"
  | "TikTok"
  | "Instagram Reels"
  | "Facebook Reels"
  | "YouTube"
  | "General Export";

export type VisualStyle =
  | "minimal_line"
  | "classic_bw"
  | "colorful_handdrawn"
  | "modern_pop"
  | "educational_diagram";

export type MusicMood =
  | "none"
  | "technology"
  | "calm"
  | "inspirational"
  | "energetic";

export type CaptionStyle =
  | "bold_educational"
  | "word_highlight"
  | "minimal_white"
  | "outlined";

export type CharacterAction =
  | "idle"
  | "walking"
  | "pointing"
  | "thinking"
  | "shocked"
  | "explaining"
  | "celebrating"
  | "holding_tool"
  | "writing_board"
  | "waving";

export type CharacterEmotion =
  | "neutral"
  | "happy"
  | "confused"
  | "surprised"
  | "focused"
  | "excited";

export type SceneVisualType =
  | "custom_illustration"
  | "character_scene"
  | "circuit_direct_led"
  | "circuit_series_resistor"
  | "water_pipe_analogy"
  | "formula_board"
  | "comparison_split"
  | "diagram_flow"
  | "cta_card";

export type CameraMotion =
  | "static"
  | "slow_push"
  | "pan_left"
  | "pan_right"
  | "shake";

export type SceneTransition = "fade" | "slide" | "cut";

export type SfxType =
  | "none"
  | "pop"
  | "whoosh"
  | "spark"
  | "ding"
  | "warning"
  | "click";

export interface StickmanCharacter {
  id: string;
  name: string;
  role: string;
  headShape: "circle" | "rounded_square";
  eyes: "dot" | "expressive" | "glasses";
  hair: "none" | "spiky" | "neat" | "curly" | "ponytail";
  clothing: "none" | "tshirt" | "hoodie" | "lab_coat" | "overshirt";
  accessory: "none" | "multimeter" | "pointer" | "cap";
  strokeColor: string;
  accentColor: string;
  clothingColor: string;
  lineWidth: number;
  voiceName: VoiceName;
  voiceDirection: string;
  locked: boolean;
}

export interface CaptionCue {
  id: string;
  sceneId: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface Scene {
  id: string;
  order: number;
  title: string;
  narration: string;
  durationSec: number;
  visualType: SceneVisualType;
  characterAction: CharacterAction;
  characterEmotion: CharacterEmotion;
  cameraMotion: CameraMotion;
  transition: SceneTransition;
  sfx: SfxType;
  sfxVolume: number;
  headline: string;
  diagramLabels: string[];
  visualMetaphor: string;
  modelVideoPrompt: string;
  imagePrompt?: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDurationSec?: number;
  speechEnvelope?: number[];
}

export interface ResearchSource {
  title: string;
  uri: string;
}

export interface QaCheckItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface RenderOutput {
  jobId: string;
  mp4Url: string;
  thumbnailUrl: string | null;
  audioUrl: string | null;
  renderedAt: string;
  probe: {
    verified: boolean;
    formatName: string;
    durationSec: number;
    width: number;
    height: number;
    fps: number;
    videoCodec: string;
    audioCodec: string | null;
    fileSizeBytes: number;
  };
  qaChecks: QaCheckItem[];
  logs: string;
}

export interface Project {
  id: string;
  name: string;
  topic: string;
  audience: string;
  mode: ProductionMode;
  automationLevel: AutomationLevel;
  aspectRatio: AspectRatio;
  resolution: ResolutionTier;
  fps: 24 | 25 | 30;
  platform: TargetPlatform;
  visualStyle: VisualStyle;
  characterId: string;
  ttsModel: TtsModel;
  voiceName: VoiceName;
  voiceDirection: string;
  musicMood: MusicMood;
  musicVolume: number;
  captionStyle: CaptionStyle;
  captionsEnabled: boolean;
  scenes: Scene[];
  captions: CaptionCue[];
  researchSummary?: string;
  researchSources?: ResearchSource[];
  lastRender: RenderOutput | null;
  updatedAt: string;
}

export interface DiagnosticsReport {
  platform: string;
  arch: string;
  cpuCores: number;
  totalMemoryGb: number;
  freeMemoryGb: number;
  nodeVersion: string;
  pythonVersion: string | null;
  ffmpegAvailable: boolean;
  ffmpegVersion: string | null;
  ffprobeAvailable: boolean;
  hasLibx264: boolean;
  hasAac: boolean;
  geminiKeyConfigured: boolean;
  capabilities: {
    basicAnimation: boolean;
    render720p: boolean;
    render1080p: boolean;
    aiVoiceGeneration: boolean;
    aiScriptAndStoryboard: boolean;
  };
}

export type AppSection =
  | "dashboard"
  | "studio"
  | "characters"
  | "diagnostics"
  | "guide";
