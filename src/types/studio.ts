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

export type SceneImageMode = "auto" | "realistic" | "diagram" | "uploaded";

export type AgentRole =
  | "researcher"
  | "storyboarder"
  | "visual_artist"
  | "voice_actor"
  | "general_manager";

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
  componentPhotoQuery?: string;
  imageMode?: SceneImageMode;
  imageSourceLabel?: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDurationSec?: number;
  speechEnvelope?: number[];
  speaker?: "primary" | "companion";
  speakerName?: string;
  companionAction?: CharacterAction;
  companionEmotion?: CharacterEmotion;
}

export interface ResearchSource {
  title: string;
  uri: string;
}

export interface GeneralManagerSceneCheck {
  sceneId: string;
  sceneOrder: number;
  sceneTitle: string;
  narrationOk: boolean;
  visualOk: boolean;
  visualDetail: string;
  voiceOk: boolean;
  voiceDetail: string;
  restartedAgents: AgentRole[];
}

export interface GeneralManagerReport {
  checkedAt: string;
  approved: boolean;
  summary: string;
  researchOk: boolean;
  storyboardOk: boolean;
  visualsOk: boolean;
  voiceoversOk: boolean;
  incompleteCount: number;
  restartedTasks: string[];
  sceneChecks: GeneralManagerSceneCheck[];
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
  companionId?: string;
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
  gmReport?: GeneralManagerReport;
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

export type AgentQueueStatus =
  | "queued"
  | "running"
  | "rotated"
  | "completed"
  | "paused"
  | "failed";

export interface ApiSlotStatus {
  slotId: string;
  slotIndex: number;
  label: string;
  envName: string;
  maskedKey: string;
  status: "active" | "standby" | "cooldown" | "budget_reached";
  isActive: boolean;
  creditsUsed: number;
  creditBudget: number;
  tokensUsed: number;
  requestsServed: number;
  quotaHits: number;
  cooldownUntil: string | null;
  cooldownRemainingSec: number;
  lastUsedAt: string | null;
  lastError: string | null;
}

export interface AgentCreditMetric {
  role: AgentRole | "translator";
  name: string;
  description: string;
  primaryModel: string;
  fallbackModel: string;
  requestsCompleted: number;
  requestsFailed: number;
  rotationsTriggered: number;
  promptTokens: number;
  outputTokens: number;
  creditsUsed: number;
  lastModelUsed: string | null;
  lastActiveAt: string | null;
}

export interface AgentQueueItem {
  id: string;
  agentRole: AgentRole | "translator";
  agentName: string;
  taskLabel: string;
  status: AgentQueueStatus;
  slotId: string;
  slotLabel: string;
  modelUsed: string;
  attempts: number;
  creditsUsed: number;
  tokensUsed: number;
  startedAt: string;
  completedAt: string | null;
  note: string | null;
}

export interface FailoverEvent {
  id: string;
  timestamp: string;
  agentRole: AgentRole | "translator";
  fromSlotLabel: string;
  toSlotLabel: string;
  reason: string;
}

export interface AgentMonitorSnapshot {
  updatedAt: string;
  activeSlotId: string | null;
  totalSlots: number;
  healthySlots: number;
  totalCreditsUsed: number;
  totalCreditBudget: number;
  totalTokensUsed: number;
  totalRotations: number;
  slots: ApiSlotStatus[];
  agents: AgentCreditMetric[];
  queue: AgentQueueItem[];
  failoverEvents: FailoverEvent[];
}

export type ShortsJobStatus =
  | "queued"
  | "script_generated"
  | "scenes_generated"
  | "rendering"
  | "quality_check"
  | "ready_to_download"
  | "failed"
  | "approved";

export interface ShortsScenePlan {
  id: string;
  order: number;
  title: string;
  narration: string;
  durationSec: number;
  startSec: number;
  endSec: number;
  visualType: string;
  characterAction: string;
  characterEmotion: string;
  cameraMotion: string;
  transition: string;
  sfx: string;
  headline: string;
  diagramLabels: string[];
  visualMetaphor: string;
  visualInstructions: string;
  componentPhotoQuery?: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDurationSec?: number;
  speechEnvelope?: number[];
  speaker?: "javi" | "companion";
  speakerName?: string;
  companionAction?: string;
  companionEmotion?: string;
}

export interface ShortsQaCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface ShortsVideoJob {
  videoNumber: number;
  day: number;
  slotOfDay: 1 | 2;
  topic: string;
  description: string;
  fileSlug: string;
  outputFilename: string;
  companionId?: "char-alex" | "char-maya";
  companionName?: "Alex" | "Maya";
  targetDurationSec?: number;
  status: ShortsJobStatus;
  attempts: number;
  lastError: string | null;
  scriptTitle: string | null;
  hookSummary: string | null;
  researchSummary: string | null;
  scenes: ShortsScenePlan[];
  mp4Url: string | null;
  thumbnailUrl: string | null;
  audioUrl: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  fileSizeBytes: number | null;
  qaPassed: boolean;
  qaChecks: ShortsQaCheck[];
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  approvedAt: string | null;
  vaultSaved?: boolean;
  vaultSavedAt?: string | null;
}

export interface ShortsScheduleConfig {
  enabled: boolean;
  paused: boolean;
  prototypeApproved: boolean;
  timezone: string;
  slot1Time: string;
  slot2Time: string;
  targetDurationSec: number;
  targetWidth: number;
  targetHeight: number;
  characterRefUrl: string;
  characterApproved: boolean;
  lastTickAt: string | null;
  lastRunSlotKey: string | null;
}

export interface ShortsDashboardState {
  schedule: ShortsScheduleConfig;
  jobs: ShortsVideoJob[];
  activeJobNumber: number | null;
  doualaClock: {
    timezone: string;
    dateStr: string;
    timeStr: string;
    minutesOfDay: number;
    formattedDisplay: string;
  };
}

export type AppSection =
  | "shorts"
  | "dashboard"
  | "studio"
  | "characters"
  | "diagnostics"
  | "guide";

