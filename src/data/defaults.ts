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

export const PRODUCTION_PRESETS = [
  {
    id: "educational_short",
    label: "Educational Short",
    aspectRatio: "9:16" as AspectRatio,
    durationSec: 36,
    visualStyle: "minimal_line" as VisualStyle,
    platform: "YouTube Shorts" as const,
    musicMood: "technology" as const,
    summary: "30–60s vertical, crisp visuals, punchy hook",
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
    id: "storytelling",
    label: "Storytelling",
    aspectRatio: "16:9" as AspectRatio,
    durationSec: 90,
    visualStyle: "colorful_handdrawn" as VisualStyle,
    platform: "YouTube" as const,
    musicMood: "inspirational" as const,
    summary: "Narrative pacing, warm tones, expressive poses",
  },
  {
    id: "advertisement",
    label: "Product / App Promo",
    aspectRatio: "9:16" as AspectRatio,
    durationSec: 30,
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
        narration:
          "Ever connected an LED directly to a power supply? You could burn it out! Here's why.",
        durationSec: 5.5,
        visualType: "circuit_direct_led",
        characterAction: "shocked",
        characterEmotion: "surprised",
        cameraMotion: "shake",
        transition: "cut",
        sfx: "spark",
        sfxVolume: 0.7,
        headline: "No Resistor = Instant Overload",
        diagramLabels: ["5V DC Supply", "LED (2V Drop)", "Excess Current!", "Burnout Risk"],
        visualMetaphor:
          "Stickman reacts in shock as a 5V battery wired straight to an LED overheats with warning sparks.",
        modelVideoPrompt:
          "Minimalist 2D stickman animation, 9:16 vertical, clean white drafting background. A stickman presenter looks shocked as an LED wired directly to a 5V power supply flashes red and emits tiny comic smoke puffs.",
      },
      {
        id: "scene-led-2",
        order: 2,
        title: "Excess Current Explained",
        narration:
          "An LED needs controlled current. Without a limit, current spikes way past what the diode can handle.",
        durationSec: 6.0,
        visualType: "comparison_split",
        characterAction: "explaining",
        characterEmotion: "focused",
        cameraMotion: "slow_push",
        transition: "slide",
        sfx: "warning",
        sfxVolume: 0.55,
        headline: "Safe: 20 mA vs Unsafe: 200+ mA",
        diagramLabels: ["Target: 20 mA", "Unrestricted Spike", "Thermal Damage"],
        visualMetaphor:
          "Split comparison showing safe 20mA steady glow vs unsafe unrestricted current spike.",
        modelVideoPrompt:
          "Minimalist 2D stickman explaining a clean side-by-side chart comparing 20mA safe current and a red current spike.",
      },
      {
        id: "scene-led-3",
        order: 3,
        title: "Enter the Series Resistor",
        narration:
          "That's where the resistor comes in. Connected in series, it limits the current flowing through the LED and protects it.",
        durationSec: 6.8,
        visualType: "circuit_series_resistor",
        characterAction: "pointing",
        characterEmotion: "happy",
        cameraMotion: "slow_push",
        transition: "fade",
        sfx: "click",
        sfxVolume: 0.6,
        headline: "Wired in Series: Safe Current Loop",
        diagramLabels: ["5V Supply", "220Ω Resistor (Series)", "LED Glows Safely", "20 mA Flow"],
        visualMetaphor:
          "Accurate series schematic: 5V supply -> 220Ω resistor in series -> LED glowing steady green with smooth electron dots.",
        modelVideoPrompt:
          "Clean technical stickman animation pointing to an accurate circuit schematic with a 5V battery connected in series through a 220-ohm resistor to a glowing green LED.",
      },
      {
        id: "scene-led-4",
        order: 4,
        title: "Water Pipe Restriction Analogy",
        narration:
          "Think of the resistor like a narrow restriction in a water pipe. It controls the flow so nothing gets overwhelmed.",
        durationSec: 6.5,
        visualType: "water_pipe_analogy",
        characterAction: "holding_tool",
        characterEmotion: "focused",
        cameraMotion: "pan_right",
        transition: "slide",
        sfx: "whoosh",
        sfxVolume: 0.5,
        headline: "Resistor = Flow Restriction",
        diagramLabels: ["High Pressure (Voltage)", "Narrow Pipe (Resistor)", "Controlled Flow (Current)"],
        visualMetaphor:
          "Animated water pipe narrowing in the middle to calm rushing water into steady droplets.",
        modelVideoPrompt:
          "Clean 2D vector diagram showing rushing blue water entering a narrowed pipe section labeled Resistor and exiting as a steady controlled stream.",
      },
      {
        id: "scene-led-5",
        order: 5,
        title: "Choosing the Right Resistor Value",
        narration:
          "Don't just pick any resistor. Its value depends on your supply voltage, the LED's voltage drop, and the current you want.",
        durationSec: 7.2,
        visualType: "formula_board",
        characterAction: "writing_board",
        characterEmotion: "focused",
        cameraMotion: "slow_push",
        transition: "fade",
        sfx: "pop",
        sfxVolume: 0.55,
        headline: "Ohm's Law for LEDs",
        diagramLabels: ["R = (Vs − Vf) / I", "(5V − 2V) / 0.02A = 150Ω", "Use 220Ω Standard"],
        visualMetaphor:
          "Stickman writes Ohm's Law on a crisp board showing 5V supply minus 2V LED drop divided by 20mA.",
        modelVideoPrompt:
          "Minimalist stickman writing R = (Vs - Vf) / I on a clean classroom board with 220 ohm highlighted.",
      },
      {
        id: "scene-led-6",
        order: 6,
        title: "Key Takeaway & Call to Action",
        narration:
          "One small component, a huge difference. Follow Javi for more practical electronics!",
        durationSec: 5.0,
        visualType: "cta_card",
        characterAction: "waving",
        characterEmotion: "excited",
        cameraMotion: "slow_push",
        transition: "fade",
        sfx: "ding",
        sfxVolume: 0.65,
        headline: "One Resistor. Zero Burnouts.",
        diagramLabels: ["Always Wire in Series", "Protect Every LED", "Follow Javi"],
        visualMetaphor:
          "Stickman waves beside a glowing protected LED and clean follow call-to-action card.",
        modelVideoPrompt:
          "Friendly stickman waving beside a glowing LED icon and bold text 'One Small Component. Huge Difference.'",
      },
    ],
  };
}
