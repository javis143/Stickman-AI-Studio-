import fs from "fs";
import path from "path";
import { SHORTS_DIR, SHORTS_STORE_FILE, STORAGE_ROOT, readJsonStore, writeJsonStore } from "./storage.ts";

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
}

export interface ShortsScheduleConfig {
  enabled: boolean;
  paused: boolean;
  prototypeApproved: boolean;
  timezone: string;
  slot1Time: string; // HH:MM (24h), default "10:00"
  slot2Time: string; // HH:MM (24h), default "18:00"
  targetDurationSec: number;
  targetWidth: number;
  targetHeight: number;
  characterRefUrl: string;
  characterApproved: boolean;
  lastTickAt: string | null;
  lastRunSlotKey: string | null;
}

export interface ShortsStoreState {
  schedule: ShortsScheduleConfig;
  jobs: ShortsVideoJob[];
}

export interface ShortsTopicSeed {
  videoNumber: number;
  topic: string;
  fileSlug: string;
  description: string;
}

export const LOCKED_JAVI_CHARACTER_URL =
  "/assets/aistudio/78e2541315d5358a2194a27fd0abf0a4f7664321a455b9850f02ea39f83cdfb6_03c0e799.jpg";
const REALISTIC_JAVI_AVATAR_URL = "/assets/javi_realistic_avatar.jpg";

export const SHORTS_TOPICS_60: ShortsTopicSeed[] = [
  { videoNumber: 1, topic: "Why Does an LED Need a Resistor?", fileSlug: "LED_Resistor", description: "How an LED behaves with voltage and why a series resistor limits current to prevent instant burnout." },
  { videoNumber: 2, topic: "Why Does a Diode Allow Current in One Direction?", fileSlug: "Diode_One_Way", description: "How the P-N junction barrier opens under forward bias and blocks reverse current." },
  { videoNumber: 3, topic: "Voltage, Current and Resistance Explained", fileSlug: "Voltage_Current_Resistance", description: "Clear beginner explanation of electrical pressure (V), flow rate (A), and opposition (Ω)." },
  { videoNumber: 4, topic: "What Does a Capacitor Actually Do?", fileSlug: "Capacitor_Explained", description: "How two conductive plates store electric charge rapidly and smooth out voltage spikes." },
  { videoNumber: 5, topic: "What Is a Short Circuit?", fileSlug: "Short_Circuit", description: "Why an unintended low-resistance path causes massive current, heat, and circuit damage." },
  { videoNumber: 6, topic: "Why Do We Use Fuses?", fileSlug: "Why_Use_Fuses", description: "How a calibrated thin metal link intentionally melts to protect wiring and devices from overload." },
  { videoNumber: 7, topic: "What Is a Transistor?", fileSlug: "What_Is_Transistor", description: "How a tiny control signal switches or amplifies a much larger current with no moving parts." },
  { videoNumber: 8, topic: "What Does a Relay Do?", fileSlug: "What_Does_Relay_Do", description: "How an electromagnet inside a small switch lets low-voltage electronics safely control high power." },
  { videoNumber: 9, topic: "AC vs DC: What’s the Difference?", fileSlug: "AC_vs_DC", description: "Comparing steady one-direction DC battery flow against alternating AC grid electricity." },
  { videoNumber: 10, topic: "Why Do Batteries Have Positive and Negative Terminals?", fileSlug: "Battery_Terminals", description: "How chemical potential pushes electrons out of the negative terminal toward the positive terminal." },
  { videoNumber: 11, topic: "What Happens When Batteries Are Connected in Series?", fileSlug: "Batteries_Series", description: "Why chaining batteries end-to-end adds their voltages together while keeping capacity the same." },
  { videoNumber: 12, topic: "What Happens When You Connect Batteries in Parallel Instead of Series?", fileSlug: "Batteries_Parallel", description: "Part 2 follow-up to Series Batteries: wiring positive-to-positive keeps voltage steady while doubling runtime capacity." },
  { videoNumber: 13, topic: "Why Do Wires Have Different Thicknesses?", fileSlug: "Wire_Thicknesses", description: "Why thicker copper carries high current safely with lower resistance and less heating." },
  { videoNumber: 14, topic: "Why Do Electronics Get Hot?", fileSlug: "Why_Electronics_Hot", description: "How electrical resistance turns moving electrons into wasted thermal energy inside chips and wires." },
  { videoNumber: 15, topic: "How Does a Phone Charge Its Battery?", fileSlug: "Phone_Battery_Charging", description: "How a charger regulates voltage and constant-current/constant-voltage stages inside lithium cells." },
  { videoNumber: 16, topic: "How Does a Touchscreen Detect Your Finger?", fileSlug: "Capacitive_Touchscreen", description: "How a grid of tiny electrodes senses the subtle capacitance shift caused by your conductive finger." },
  { videoNumber: 17, topic: "How Does Wi-Fi Send Information Without Wires?", fileSlug: "How_WiFi_Works", description: "How routers encode ones and zeros onto high-frequency radio waves bouncing through the air." },
  { videoNumber: 18, topic: "How Does Bluetooth Connect Devices?", fileSlug: "How_Bluetooth_Works", description: "How short-range 2.4 GHz radio hops frequencies rapidly to pair headphones and phones reliably." },
  { videoNumber: 19, topic: "How Does a Speaker Turn Electricity into Sound?", fileSlug: "How_Speaker_Works", description: "How an electromagnet coil pushes and pulls a paper cone against a magnet to vibrate air." },
  { videoNumber: 20, topic: "How Does a Microphone Work?", fileSlug: "How_Microphone_Works", description: "How sound pressure vibrates a diaphragm to turn acoustic waves back into electrical signals." },
  { videoNumber: 21, topic: "How Does a TV Remote Work?", fileSlug: "How_TV_Remote_Works", description: "How invisible pulsed infrared LED flashes transmit binary button codes to your television." },
  { videoNumber: 22, topic: "How Does GPS Know Your Location?", fileSlug: "How_GPS_Works", description: "How timing radio signals from four orbiting satellites pinpoints your exact position on Earth." },
  { videoNumber: 23, topic: "How Does a Solar Panel Make Electricity?", fileSlug: "Solar_Panel_Electricity", description: "How photons knock electrons loose inside doped silicon layers to generate direct current." },
  { videoNumber: 24, topic: "How Does a Power Bank Work?", fileSlug: "Power_Bank_Explained", description: "How lithium cells and a boost converter step 3.7V up to steady 5V USB power." },
  { videoNumber: 25, topic: "How Does a Refrigerator Keep Food Cold?", fileSlug: "Refrigerator_Cooling", description: "How refrigerant absorbs heat inside and dumps it outside through compression and expansion." },
  { videoNumber: 26, topic: "How Does an Induction Cooker Heat a Pot?", fileSlug: "Induction_Cooker", description: "How alternating magnetic fields generate heating eddy currents directly inside iron cookware." },
  { videoNumber: 27, topic: "How Does an Automatic Door Detect You?", fileSlug: "Automatic_Door_Sensor", description: "How microwave Doppler radar or infrared sensors spot motion and trigger the door motor." },
  { videoNumber: 28, topic: "How Does a Smoke Detector Work?", fileSlug: "Smoke_Detector_Explained", description: "How smoke particles scatter light inside an optical chamber to trigger an instant alarm." },
  { videoNumber: 29, topic: "How Does an Electric Motor Spin?", fileSlug: "Electric_Motor_Spin", description: "How magnetic attraction and repulsion on a current-carrying coil create continuous rotation." },
  { videoNumber: 30, topic: "How Does a Generator Produce Electricity?", fileSlug: "Generator_Electricity", description: "How spinning a wire coil inside a magnetic field induces voltage and pushes current." },
  { videoNumber: 31, topic: "How Does a Transformer Change Voltage?", fileSlug: "Transformer_Voltage", description: "How two AC coils sharing an iron core step voltage up or down by winding ratio." },
  { videoNumber: 32, topic: "Why Do Power Lines Use High Voltage?", fileSlug: "High_Voltage_Power_Lines", description: "Why raising voltage lowers current and slashes I²R heat losses over long distances." },
  { videoNumber: 33, topic: "How Does an Electric Fan Change Speed?", fileSlug: "Electric_Fan_Speed", description: "How speed knobs alter voltage, motor windings, or pulse duty cycle to slow or speed airflow." },
  { videoNumber: 34, topic: "What Does a Gearbox Do?", fileSlug: "What_Gearbox_Does", description: "How interlocking gear teeth trade rotational speed for higher torque—and back again." },
  { videoNumber: 35, topic: "How Does a Hydraulic Jack Lift a Car?", fileSlug: "Hydraulic_Jack", description: "How Pascal’s principle multiplies small piston force into massive lifting power using fluid." },
  { videoNumber: 36, topic: "How Does a Pneumatic Cylinder Move?", fileSlug: "Pneumatic_Cylinder", description: "How compressed air pushes a sealed piston back and forth for fast factory automation." },
  { videoNumber: 37, topic: "What Is a Sensor?", fileSlug: "What_Is_Sensor", description: "How transducers measure temperature, light, or motion and translate them into electrical signals." },
  { videoNumber: 38, topic: "How Does a Thermostat Control Temperature?", fileSlug: "Thermostat_Control", description: "How a temperature sensor compares room heat to a target setpoint and switches heating or cooling." },
  { videoNumber: 39, topic: "How Does a Robot Know Where to Move?", fileSlug: "Robot_Navigation", description: "How wheel encoders, IMUs, and distance sensors build an awareness of position and obstacles." },
  { videoNumber: 40, topic: "What Is Feedback in Automation?", fileSlug: "Automation_Feedback", description: "How closed-loop systems measure output and continuously correct errors automatically." },
  { videoNumber: 41, topic: "How Does a Conveyor Belt Work?", fileSlug: "Conveyor_Belt", description: "How a geared drive pulley tensions and moves a continuous loop across support rollers." },
  { videoNumber: 42, topic: "How Does an Elevator Know Which Floor It’s On?", fileSlug: "Elevator_Floor_Tracking", description: "How shaft encoders and optical limit switches track exact cabin height and level alignment." },
  { videoNumber: 43, topic: "Why Does a Magnet Attract Some Metals?", fileSlug: "Magnet_Attract_Metals", description: "How aligned magnetic domains inside iron, nickel, and cobalt snap toward an external field." },
  { videoNumber: 44, topic: "Can Electricity Travel Through Water?", fileSlug: "Electricity_In_Water", description: "Why pure water resists current, while dissolved salt ions turn everyday water conductive." },
  { videoNumber: 45, topic: "Why Does Metal Feel Colder Than Wood?", fileSlug: "Metal_Feels_Colder", description: "Why high thermal conductivity pulls heat out of your hand much faster than wood at the same temperature." },
  { videoNumber: 46, topic: "Why Does Ice Float on Water?", fileSlug: "Why_Ice_Floats", description: "How hydrogen bonds lock ice molecules into an open lattice that is less dense than liquid water." },
  { videoNumber: 47, topic: "How Does Sound Travel?", fileSlug: "How_Sound_Travels", description: "How vibrating objects create chain-reaction compression waves through air, liquids, and solids." },
  { videoNumber: 48, topic: "Why Can’t We Hear Sound in Space?", fileSlug: "No_Sound_In_Space", description: "Why vacuum has too few molecules to bump together and carry mechanical pressure waves." },
  { videoNumber: 49, topic: "How Wireless Chargers Send Power Through Thin Air Without Any Wires", fileSlug: "Wireless_Charging_Power", description: "Builds on Wi-Fi & Power Bank Shorts: how twin copper induction coils beam energy across an air gap to charge your phone." },
  { videoNumber: 50, topic: "What Is Actually Inside Your Phone Charger Brick?", fileSlug: "Phone_Charger_Teardown", description: "Connects Diodes, Electronics Heat, and Power Banks: how four tiny parts step 230V AC safely down to 5V USB." },
  { videoNumber: 51, topic: "What Happens If One Battery Dies in Series vs Parallel?", fileSlug: "Battery_Failure_Series_Parallel", description: "Part 3 battery series follow-up: why one dead cell kills a series string—or drains healthy neighbors in parallel." },
  { videoNumber: 52, topic: "Why Does Lightning Happen?", fileSlug: "Why_Lightning_Happens", description: "How storm-cloud static buildup ionizes air to discharge a giant high-voltage spark." },
  { videoNumber: 53, topic: "What Is Artificial Intelligence?", fileSlug: "What_Is_AI", description: "How software learns patterns from large datasets to recognize images, language, and predictions." },
  { videoNumber: 54, topic: "How Does a QR Code Work?", fileSlug: "How_QR_Code_Works", description: "How finder squares and black-and-white grid modules store error-corrected URLs and text." },
  { videoNumber: 55, topic: "How Does a 3D Printer Build an Object?", fileSlug: "How_3D_Printer_Works", description: "How melted filament is extruded layer by layer along sliced X-Y-Z coordinates." },
  { videoNumber: 56, topic: "How Does a Computer Store Information?", fileSlug: "Computer_Data_Storage", description: "How tiny electric charges and logic switches represent text, photos, and video as 1s and 0s." },
  { videoNumber: 57, topic: "Why Do Some Materials Conduct Electricity?", fileSlug: "Conductors_vs_Insulators", description: "Why loosely held outer electrons flow freely in metals while insulators hold electrons tight." },
  { videoNumber: 58, topic: "What Is Grounding in an Electrical System?", fileSlug: "Electrical_Grounding", description: "How a dedicated low-resistance earth path diverts dangerous fault voltage safely away." },
  { videoNumber: 59, topic: "How Does a Circuit Breaker Protect a Home?", fileSlug: "Circuit_Breaker_Explained", description: "How a resettable magnetic/thermal trip mechanism cuts power instantly during overload." },
  { videoNumber: 60, topic: "What Happens When You Flip a Light Switch?", fileSlug: "Flip_Light_Switch", description: "How closing metal contacts completes the mains loop so electricity lights the bulb immediately." },
];

export interface ShortsCompanionProfile {
  id: "char-alex" | "char-maya";
  name: "Alex" | "Maya";
  voiceName: "Fenrir" | "Kore";
  role: string;
  voiceDirection: string;
}

export const JAVI_HOST_VOICE_DIRECTION =
  "A friendly, confident, engaging male electronics educator speaking in clear, natural international English at a lively conversational pace with warm emphasis on technical concepts.";

export function getCompanionForTopic(
  videoNumber: number,
  preferredId?: string
): ShortsCompanionProfile {
  const useMaya =
    preferredId === "char-maya"
      ? true
      : preferredId === "char-alex"
      ? false
      : videoNumber % 2 === 0;

  if (useMaya) {
    return {
      id: "char-maya",
      name: "Maya",
      voiceName: "Kore",
      role: "Curious Science Partner",
      voiceDirection:
        "A warm, bright, inquisitive female co-host speaking natural international English at an upbeat conversational pace. Sound genuinely curious when asking questions and excited when concepts click.",
    };
  }
  return {
    id: "char-alex",
    name: "Alex",
    voiceName: "Fenrir",
    role: "Curious Co-Host",
    voiceDirection:
      "A crisp, expressive young adult male co-host speaking natural international English at an energetic conversational pace. Sound genuinely inquisitive when asking beginner questions and reacting to Javi's explanations.",
  };
}

export function getAdaptiveTargetDurationSec(
  videoNumber: number,
  topic: string,
  description: string
): number {
  const text = `${topic} ${description}`.toLowerCase();
  const deepKeywords = [
    "transistor",
    "relay",
    "ac vs dc",
    "touchscreen",
    "wi-fi",
    "wifi",
    "bluetooth",
    "gps",
    "solar",
    "refrigerator",
    "induction",
    "motor",
    "generator",
    "transformer",
    "high voltage",
    "hydraulic",
    "pneumatic",
    "thermostat",
    "robot",
    "feedback",
    "elevator",
    "lightning",
    "artificial intelligence",
    "3d printer",
    "computer",
    "grounding",
    "circuit breaker",
  ];
  const conciseKeywords = [
    "light switch",
    "fuse",
    "ice float",
    "shadows",
    "sound in space",
    "balloon",
    "metal feel colder",
    "wire",
    "short circuit",
  ];

  if (deepKeywords.some((kw) => text.includes(kw))) {
    // Tight multi-step mechanism tuned for 55%+ completion (>0:21 avg view duration): 40-46s
    return 40 + (videoNumber % 4) * 2;
  }
  if (conciseKeywords.some((kw) => text.includes(kw))) {
    // Snappy single-concept explanation: 32-38s
    return 32 + (videoNumber % 4) * 2;
  }
  // Balanced conceptual breakdown: 36-42s
  return 36 + (videoNumber % 4) * 2;
}

export function formatShortsFilename(videoNumber: number, fileSlug: string): string {
  const num = String(videoNumber).padStart(2, "0");
  const cleanSlug = fileSlug.replace(/[^a-zA-Z0-9_]+/g, "_");
  return `JAVI_${num}_${cleanSlug}.mp4`;
}

export function createInitialShortsState(): ShortsStoreState {
  const now = new Date().toISOString();
  const jobs: ShortsVideoJob[] = SHORTS_TOPICS_60.map((seed) => {
    const companion = getCompanionForTopic(seed.videoNumber);
    const targetDurationSec = getAdaptiveTargetDurationSec(
      seed.videoNumber,
      seed.topic,
      seed.description
    );
    return {
      videoNumber: seed.videoNumber,
      day: Math.ceil(seed.videoNumber / 2),
      slotOfDay: seed.videoNumber % 2 === 1 ? 1 : 2,
      topic: seed.topic,
      description: seed.description,
      fileSlug: seed.fileSlug,
      outputFilename: formatShortsFilename(seed.videoNumber, seed.fileSlug),
      companionId: companion.id,
      companionName: companion.name,
      targetDurationSec,
      status: "queued",
      attempts: 0,
      lastError: null,
      scriptTitle: null,
      hookSummary: null,
      researchSummary: null,
      scenes: [],
      mp4Url: null,
      thumbnailUrl: null,
      audioUrl: null,
      durationSec: null,
      width: null,
      height: null,
      fps: null,
      videoCodec: null,
      audioCodec: null,
      fileSizeBytes: null,
      qaPassed: false,
      qaChecks: [],
      createdAt: now,
      updatedAt: now,
      completedAt: null,
      approvedAt: null,
    };
  });

  return {
    schedule: {
      enabled: false,
      paused: true,
      prototypeApproved: false,
      timezone: "Africa/Douala",
      slot1Time: "10:00",
      slot2Time: "18:00",
      targetDurationSec: 45,
      targetWidth: 1080,
      targetHeight: 1920,
      characterRefUrl: LOCKED_JAVI_CHARACTER_URL,
      characterApproved: true,
      lastTickAt: null,
      lastRunSlotKey: null,
    },
    jobs,
  };
}

function fileExistsOnDisk(storageUrl: string | null): boolean {
  if (!storageUrl || !storageUrl.startsWith("/storage/")) return false;
  const rel = storageUrl.replace(/^\/storage\//, "");
  const resolvedRoot = path.resolve(STORAGE_ROOT);
  const fullPath = path.resolve(resolvedRoot, rel);
  if (!fullPath.startsWith(resolvedRoot + path.sep)) return false;
  return fs.existsSync(fullPath) && fs.statSync(fullPath).isFile();
}

let didRunBootRecovery = false;

export function loadShortsState(): ShortsStoreState {
  const fresh = createInitialShortsState();
  const saved = readJsonStore<Partial<ShortsStoreState>>(SHORTS_STORE_FILE, {});
  const shouldRecoverBoot = !didRunBootRecovery;
  didRunBootRecovery = true;

  const schedule: ShortsScheduleConfig = {
    ...fresh.schedule,
    ...(saved.schedule || {}),
  };

  const savedByNum = new Map<number, ShortsVideoJob>();
  if (Array.isArray(saved.jobs)) {
    for (const j of saved.jobs) {
      if (j && typeof j.videoNumber === "number") {
        savedByNum.set(j.videoNumber, j);
      }
    }
  }

  let mutatedOnLoad = false;
  if (
    !schedule.characterRefUrl ||
    schedule.characterRefUrl === REALISTIC_JAVI_AVATAR_URL
  ) {
    schedule.characterRefUrl = LOCKED_JAVI_CHARACTER_URL;
    mutatedOnLoad = true;
  }

  // Enforce exact 1..60 order and verify disk artifacts still exist
  const jobs: ShortsVideoJob[] = fresh.jobs.map((baseJob) => {
    const prev = savedByNum.get(baseJob.videoNumber);
    if (!prev) return baseJob;

    const merged: ShortsVideoJob = {
      ...baseJob,
      ...prev,
      // Keep canonical ordering, slot, topic, companion defaults, and filename authoritative
      videoNumber: baseJob.videoNumber,
      day: baseJob.day,
      slotOfDay: baseJob.slotOfDay,
      topic: baseJob.topic,
      description: baseJob.description,
      fileSlug: baseJob.fileSlug,
      outputFilename: baseJob.outputFilename,
      companionId: prev.companionId || baseJob.companionId,
      companionName: prev.companionName || baseJob.companionName,
      targetDurationSec: prev.targetDurationSec || baseJob.targetDurationSec,
    };

    // Recover interrupted in-progress jobs once on server boot
    if (
      shouldRecoverBoot &&
      (merged.status === "rendering" || merged.status === "quality_check")
    ) {
      merged.status = merged.scenes.length > 0 ? "scenes_generated" : "queued";
      merged.lastError = "Render interrupted by server restart — ready to retry safely.";
      mutatedOnLoad = true;
    }

    if (
      (merged.status === "ready_to_download" || merged.status === "approved") &&
      merged.mp4Url &&
      !merged.mp4Url.startsWith("blob:") &&
      !fileExistsOnDisk(merged.mp4Url)
    ) {
      merged.mp4Url = null;
      if (!merged.qaPassed) {
        merged.status = "failed";
        merged.lastError =
          "Rendered MP4 file missing on disk — click Retry to re-render cleanly.";
      }
      mutatedOnLoad = true;
    }

    if (merged.thumbnailUrl && !fileExistsOnDisk(merged.thumbnailUrl)) {
      merged.thumbnailUrl = null;
    }

    return merged;
  });

  const result = { schedule, jobs };
  if (mutatedOnLoad) {
    saveShortsState(result);
  }
  return result;
}

export function saveShortsState(state: ShortsStoreState): void {
  writeJsonStore(SHORTS_STORE_FILE, state);
}

export function getShortMp4DiskPath(outputFilename: string): string {
  const safeName = outputFilename.replace(/[^a-zA-Z0-9._-]/g, "");
  return path.join(SHORTS_DIR, safeName);
}

export function getDoualaClockInfo(timezone = "Africa/Douala"): {
  timezone: string;
  dateStr: string;
  timeStr: string;
  minutesOfDay: number;
  formattedDisplay: string;
} {
  let effectiveTz = timezone;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: timezone }).format(new Date());
  } catch {
    effectiveTz = "Africa/Douala";
  }

  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: effectiveTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = Number(map.hour === "24" ? "0" : map.hour || 0);
  const minute = Number(map.minute || 0);
  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const timeStr = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

  return {
    timezone: effectiveTz,
    dateStr,
    timeStr,
    minutesOfDay: hour * 60 + minute,
    formattedDisplay: `${dateStr} ${timeStr}:${map.second || "00"} (${effectiveTz})`,
  };
}
