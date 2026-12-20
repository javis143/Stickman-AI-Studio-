import type {
  AspectRatio,
  Project,
  ResolutionTier,
  StickmanCharacter,
  VisualStyle,
} from "../types/studio";

export const DEFAULT_VOICE_DIRECTION =
  "A friendly, confident and energetic male electronics educator. Use a natural, clear international English accent. Speak at a moderately fast pace with conversational rhythm, warmth, enthusiasm and emphasis on important technical words. Avoid robotic delivery, excessive pauses and dramatic overacting. Sound like a young professional teaching electronics to beginners in a short educational video.";

export const DEFAULT_CHARACTERS: StickmanCharacter[] = [
  {
    id: "char-javi",
    name: "Javi",
    role: "Electronics Educator",
    headShape: "circle",
    eyes: "expressive",
    hair: "spiky",
    clothing: "overshirt",
    accessory: "pointer",
    strokeColor: "#0F172A",
    accentColor: "#22C55E",
    clothingColor: "#FFFFFF",
    lineWidth: 4.5,
    voiceName: "Puck",
    voiceDirection: DEFAULT_VOICE_DIRECTION,
    locked: true,
  },
  {
    id: "char-maya",
    name: "Maya",
    role: "Science Explainer",
    headShape: "circle",
    eyes: "glasses",
    hair: "ponytail",
    clothing: "lab_coat",
    accessory: "multimeter",
    strokeColor: "#111827",
    accentColor: "#0F766E",
    clothingColor: "#475569",
    lineWidth: 4.2,
    voiceName: "Kore",
    voiceDirection:
      "Warm, articulate science communicator with clear pacing and encouraging enthusiasm.",
    locked: true,
  },
  {
    id: "char-alex",
    name: "Alex",
    role: "Minimalist Presenter",
    headShape: "circle",
    eyes: "dot",
    hair: "neat",
    clothing: "hoodie",
    accessory: "none",
    strokeColor: "#0F172A",
    accentColor: "#D97706",
    clothingColor: "#1E293B",
    lineWidth: 4.5,
    voiceName: "Fenrir",
    voiceDirection:
      "Confident, crisp, upbeat storyteller explaining everyday ideas clearly.",
    locked: false,
  },
];

export const VISUAL_STYLE_META: Record<
  VisualStyle,
  {
    label: string;
    description: string;
    bg: string;
    gridColor: string;
    ink: string;
    accent: string;
    surface: string;
  }
> = {
  minimal_line: {
    label: "B1 · JAVI Warm Line Art",
    description: "Warm white grid canvas, crisp black strokes, restrained green accent",
    bg: "#FAF8F2",
    gridColor: "#EAE6DA",
    ink: "#171717",
    accent: "#22C55E",
    surface: "#FFFFFF",
  },
  classic_bw: {
    label: "B2 · Classic Black & White",
    description: "High-contrast monochrome sketchbook ink on bright paper",
    bg: "#FFFFFF",
    gridColor: "#F1F5F9",
    ink: "#09090B",
    accent: "#18181B",
    surface: "#F4F4F5",
  },
  colorful_handdrawn: {
    label: "B3 · Colorful Studio Board",
    description: "Warm educational marker board with vibrant diagram highlights",
    bg: "#FEFCE8",
    gridColor: "#FEF08A",
    ink: "#1E293B",
    accent: "#EA580C",
    surface: "#FFFFFF",
  },
  modern_pop: {
    label: "B4 · Modern Dark Pop",
    description: "Deep studio slate canvas with crisp luminous technical lines",
    bg: "#0F172A",
    gridColor: "#1E293B",
    ink: "#F8FAFC",
    accent: "#38BDF8",
    surface: "#1E293B",
  },
  educational_diagram: {
    label: "B5 · Blueprint Schematic",
    description: "Engineering grid canvas designed for technical explainers",
    bg: "#EFF6FF",
    gridColor: "#DBEAFE",
    ink: "#0F172A",
    accent: "#1D4ED8",
    surface: "#FFFFFF",
  },
};

export function resolveCompanionCharacter(
  characters: StickmanCharacter[],
  primaryCharId: string,
  preferredCompanionId?: string
): StickmanCharacter {
  const pool = characters.length > 0 ? characters : DEFAULT_CHARACTERS;
  const primary = pool.find((c) => c.id === primaryCharId) || pool[0];

  if (preferredCompanionId && preferredCompanionId !== primary.id) {
    const exact = pool.find((c) => c.id === preferredCompanionId);
    if (exact) return exact;
  }

  // Always pair Javi with Alex or Maya (never solo!)
  if (primary.id === "char-javi") {
    return (
      pool.find((c) => c.id === "char-alex") ||
      pool.find((c) => c.id === "char-maya") ||
      DEFAULT_CHARACTERS[2]
    );
  }
  return (
    pool.find((c) => c.id === "char-javi") ||
    pool.find((c) => c.id !== primary.id) ||
    DEFAULT_CHARACTERS[0]
  );
}

export const PRODUCTION_PRESETS = [
  {
    id: "educational_short",
    label: "Educational Short",
    aspectRatio: "9:16" as AspectRatio,
    durationSec: 45,
    visualStyle: "minimal_line" as VisualStyle,
    platform: "YouTube Shorts" as const,
    musicMood: "technology" as const,
    summary: "30–60s dual-host vertical explainer",
  },
  {
    id: "engineering_explainer",
    label: "Engineering Explainer",
    aspectRatio: "16:9" as AspectRatio,
    durationSec: 60,
    visualStyle: "educational_diagram" as VisualStyle,
    platform: "YouTube" as const,
    musicMood: "technology" as const,
    summary: "Accurate schematics, 16:9 widescreen clarity",
  },
  {
    id: "youtube_deep_dive",
    label: "YouTube Deep-Dive (5 min)",
    aspectRatio: "16:9" as AspectRatio,
    durationSec: 300,
    visualStyle: "minimal_line" as VisualStyle,
    platform: "YouTube" as const,
    musicMood: "technology" as const,
    summary: "Chaptered 5-minute dual-host breakdown (~19 scenes)",
  },
  {
    id: "long_documentary",
    label: "Long Documentary (10 min)",
    aspectRatio: "16:9" as AspectRatio,
    durationSec: 600,
    visualStyle: "educational_diagram" as VisualStyle,
    platform: "YouTube" as const,
    musicMood: "calm" as const,
    summary: "Full 10-minute deep lesson with 5 chapters (~38 scenes)",
  },
  {
    id: "long_masterclass_20",
    label: "Long Masterclass (20 min)",
    aspectRatio: "16:9" as AspectRatio,
    durationSec: 1200,
    visualStyle: "educational_diagram" as VisualStyle,
    platform: "YouTube" as const,
    musicMood: "technology" as const,
    summary: "Deep 20-minute 6-chapter breakdown for YPP watch hours (~43 scenes)",
  },
  {
    id: "full_course_30",
    label: "Full Course Video (30 min)",
    aspectRatio: "16:9" as AspectRatio,
    durationSec: 1800,
    visualStyle: "educational_diagram" as VisualStyle,
    platform: "YouTube" as const,
    musicMood: "calm" as const,
    summary: "Comprehensive 30-minute 6-chapter deep dive (~48 scenes)",
  },
  {
    id: "long_vertical_story",
    label: "Long Vertical Story (3 min)",
    aspectRatio: "9:16" as AspectRatio,
    durationSec: 180,
    visualStyle: "colorful_handdrawn" as VisualStyle,
    platform: "TikTok" as const,
    musicMood: "inspirational" as const,
    summary: "3-minute vertical story for TikTok & Facebook Reels",
  },
  {
    id: "advertisement",
    label: "Product / App Promo",
    aspectRatio: "9:16" as AspectRatio,
    durationSec: 35,
    visualStyle: "modern_pop" as VisualStyle,
    platform: "Instagram Reels" as const,
    musicMood: "energetic" as const,
    summary: "Fast hook, bold high-contrast pop canvas",
  },
];

export function getDimensionsForConfig(
  aspectRatio: AspectRatio,
  resolution: ResolutionTier
): { width: number; height: number } {
  const baseShortSide =
    resolution === "1080p" ? 1080 : resolution === "720p" ? 720 : 480;
  if (aspectRatio === "9:16") {
    return {
      width: baseShortSide,
      height: Math.round((baseShortSide * 16) / 9),
    };
  }
  if (aspectRatio === "16:9") {
    return {
      width: Math.round((baseShortSide * 16) / 9),
      height: baseShortSide,
    };
  }
  return { width: baseShortSide, height: baseShortSide };
}

export function createLedTestProject(): Project {
  const now = new Date().toISOString();
  return {
    id: "proj-led-resistor-test",
    name: "Why an LED Needs a Resistor",
    topic: "Why an LED needs a resistor connected in series to limit current",
    audience: "Electronics beginners on YouTube Shorts & Reels",
    mode: "code_engine",
    automationLevel: "semi_auto",
    aspectRatio: "9:16",
    resolution: "720p",
    fps: 24,
    platform: "YouTube Shorts",
    visualStyle: "minimal_line",
    characterId: "char-javi",
    companionId: "char-alex",
    ttsModel: "gemini-3.8-flash-lite-tts",
    voiceName: "Puck",
    voiceDirection: DEFAULT_VOICE_DIRECTION,
    musicMood: "technology",
    musicVolume: 0.16,
    captionStyle: "bold_educational",
    captionsEnabled: true,
    lastRender: null,
    updatedAt: now,
    captions: [],
    scenes: [
      {
        id: "scene-led-1",
        order: 1,
        title: "Hook: Direct 5V Connection Danger",
        speaker: "primary",
        speakerName: "Javi",
        narration:
          "Ever wired an LED straight to a battery and watched it pop? Watch what happens with zero current protection!",
        durationSec: 6.0,
        visualType: "circuit_direct_led",
        characterAction: "shocked",
        characterEmotion: "surprised",
        companionAction: "shocked",
        companionEmotion: "surprised",
        cameraMotion: "shake",
        transition: "cut",
        sfx: "spark",
        sfxVolume: 0.7,
        headline: "No Resistor = Instant Overload",
        diagramLabels: ["5V DC Supply", "LED (2V Drop)", "Excess Current!", "Burnout Risk"],
        visualMetaphor:
          "Javi and Alex react in shock as a 5V battery wired straight to an LED overheats with warning sparks.",
        modelVideoPrompt:
          "Two classic 2D stickman characters, Javi and Alex, react in shock as an LED wired directly to a 5V power supply flashes red.",
      },
      {
        id: "scene-led-2",
        order: 2,
        title: "Alex Asks Why It Burns Out",
        speaker: "companion",
        speakerName: "Alex",
        narration:
          "Wait, Javi—why doesn't the LED just take the little bit of current it needs from the battery?",
        durationSec: 5.5,
        visualType: "comparison_split",
        characterAction: "thinking",
        characterEmotion: "focused",
        companionAction: "explaining",
        companionEmotion: "confused",
        cameraMotion: "slow_push",
        transition: "slide",
        sfx: "pop",
        sfxVolume: 0.5,
        headline: "Safe: 20 mA vs Unsafe: 200+ mA",
        diagramLabels: ["Target: 20 mA", "Unrestricted Spike", "Thermal Damage"],
        visualMetaphor:
          "Alex asks Javi why the LED pulls too much current beside a 20mA vs 200+mA comparison.",
        modelVideoPrompt:
          "Alex gestures curiously toward Javi beside a clean comparison chart of 20mA vs 200+mA.",
      },
      {
        id: "scene-led-3",
        order: 3,
        title: "Javi Explains the Series Resistor",
        speaker: "primary",
        speakerName: "Javi",
        narration:
          "Great question, Alex! An LED has almost no resistance once it turns on, so current spikes fast unless a series resistor holds it back.",
        durationSec: 7.5,
        visualType: "circuit_series_resistor",
        characterAction: "pointing",
        characterEmotion: "happy",
        companionAction: "thinking",
        companionEmotion: "focused",
        cameraMotion: "slow_push",
        transition: "fade",
        sfx: "click",
        sfxVolume: 0.6,
        headline: "Wired in Series: Safe Current Loop",
        diagramLabels: ["5V Supply", "220Ω Resistor (Series)", "LED Glows Safely", "20 mA Flow"],
        visualMetaphor:
          "Javi points to the 220-ohm resistor in series while Alex watches the LED glow steady green.",
        modelVideoPrompt:
          "Javi points to a 220-ohm series resistor circuit while Alex nods attentively beside him.",
      },
      {
        id: "scene-led-4",
        order: 4,
        title: "Alex Connects the Water Pipe Analogy",
        speaker: "companion",
        speakerName: "Alex",
        narration:
          "Oh, I get it! So the resistor acts like pinching a water hose so the pressure doesn't blast the nozzle?",
        durationSec: 6.2,
        visualType: "water_pipe_analogy",
        characterAction: "celebrating",
        characterEmotion: "happy",
        companionAction: "holding_tool",
        companionEmotion: "excited",
        cameraMotion: "pan_right",
        transition: "slide",
        sfx: "whoosh",
        sfxVolume: 0.5,
        headline: "Resistor = Flow Restriction",
        diagramLabels: ["High Pressure (Voltage)", "Narrow Pipe (Resistor)", "Controlled Flow (Current)"],
        visualMetaphor:
          "Alex eagerly compares the resistor to a narrow pipe valve while Javi smiles approvingly.",
        modelVideoPrompt:
          "Alex demonstrates the narrowed pipe analogy while Javi smiles approvingly beside the diagram.",
      },
      {
        id: "scene-led-5",
        order: 5,
        title: "Choosing the Right Resistor Value",
        speaker: "primary",
        speakerName: "Javi",
        narration:
          "Spot on! You subtract the LED's two-volt drop from five volts and divide by twenty milliamps—which lands right at a safe 220-ohm resistor.",
        durationSec: 8.0,
        visualType: "formula_board",
        characterAction: "writing_board",
        characterEmotion: "focused",
        companionAction: "pointing",
        companionEmotion: "surprised",
        cameraMotion: "slow_push",
        transition: "fade",
        sfx: "pop",
        sfxVolume: 0.55,
        headline: "Ohm's Law for LEDs",
        diagramLabels: ["R = (Vs − Vf) / I", "(5V − 2V) / 0.02A = 150Ω", "Use 220Ω Standard"],
        visualMetaphor:
          "Javi writes Ohm's Law on the board while Alex points at the 220-ohm answer.",
        modelVideoPrompt:
          "Javi writes Ohm's Law on the classroom board while Alex reacts beside the 220-ohm result.",
      },
      {
        id: "scene-led-6",
        order: 6,
        title: "Key Takeaway & Call to Action",
        speaker: "primary",
        speakerName: "Javi",
        narration:
          "One tiny resistor saves every LED. Follow Javi and Alex for more clear electronics breakdowns!",
        durationSec: 5.5,
        visualType: "cta_card",
        characterAction: "waving",
        characterEmotion: "excited",
        companionAction: "celebrating",
        companionEmotion: "excited",
        cameraMotion: "slow_push",
        transition: "fade",
        sfx: "ding",
        sfxVolume: 0.65,
        headline: "One Resistor. Zero Burnouts.",
        diagramLabels: ["Always Wire in Series", "Protect Every LED", "Javi & Alex"],
        visualMetaphor:
          "Javi waves alongside celebrating Alex and a clean follow call-to-action card.",
        modelVideoPrompt:
          "Javi and Alex wave happily together beside a glowing protected LED card.",
      },
    ],
  };
}
