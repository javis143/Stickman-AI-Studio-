import type { ShortsVideoJob } from "../types/studio";

export interface VideoSocialMetadata {
  title: string;
  description: string;
  hashtags: string[];
  hashtagsString: string;
  formattedUploadPack: string;
}

/**
 * Generate platform-tailored social metadata (Title, Description, Hashtags)
 * optimized for YouTube Shorts, TikTok, and Instagram Reels.
 */
export function generateVideoSocialMetadata(
  job: ShortsVideoJob
): VideoSocialMetadata {
  const cleanTopic = job.topic.replace(/\s+/g, " ").trim();
  const numPad = String(job.videoNumber).padStart(2, "0");

  // 1. YouTube Shorts Title: Punchy, curiosity-driven, educational, includes #Shorts tag (< 70 chars)
  const title = `${cleanTopic} ⚡ #Shorts`;

  // 2. Derive topic-specific hashtags based on keywords
  const lower = (cleanTopic + " " + job.description).toLowerCase();
  const topicTags: string[] = [];

  if (lower.includes("led") || lower.includes("light emitting")) {
    topicTags.push("#LED", "#Circuits", "#Resistor");
  } else if (lower.includes("capacitor")) {
    topicTags.push("#Capacitor", "#Electricity", "#EnergyStorage");
  } else if (lower.includes("diode")) {
    topicTags.push("#Diode", "#Semiconductor", "#Electronics101");
  } else if (lower.includes("voltage") || lower.includes("current") || lower.includes("resistance")) {
    topicTags.push("#OhmsLaw", "#Voltage", "#Current", "#Resistance");
  } else if (lower.includes("transistor")) {
    topicTags.push("#Transistor", "#Switching", "#Silicon");
  } else if (lower.includes("inductor") || lower.includes("magnetic")) {
    topicTags.push("#Inductor", "#Electromagnetism", "#Coil");
  } else if (lower.includes("transformer")) {
    topicTags.push("#Transformer", "#ACPower", "#HighVoltage");
  } else if (lower.includes("battery") || lower.includes("cell")) {
    topicTags.push("#Battery", "#Electrochemistry", "#Power");
  } else if (lower.includes("solar") || lower.includes("photovoltaic")) {
    topicTags.push("#SolarEnergy", "#CleanTech", "#Renewable");
  } else if (lower.includes("motor") || lower.includes("generator")) {
    topicTags.push("#ElectricMotor", "#Generator", "#Electromagnetism");
  } else if (lower.includes("sensor")) {
    topicTags.push("#Sensors", "#Automation", "#IoT");
  } else if (lower.includes("relay") || lower.includes("switch")) {
    topicTags.push("#Relay", "#Switch", "#CircuitProtection");
  } else {
    // Extract first two main words
    const words = cleanTopic
      .replace(/[^a-zA-Z0-9\s]/g, "")
      .split(/\s+/)
      .filter((w) => !["what", "how", "why", "does", "when", "with", "from", "the", "and"].includes(w.toLowerCase()));
    for (const w of words.slice(0, 2)) {
      if (w.length >= 3) {
        topicTags.push(`#${w.charAt(0).toUpperCase() + w.slice(1)}`);
      }
    }
  }

  // Base high-performing evergreen tags for educational STEM Shorts
  const baseTags = [
    "#Shorts",
    "#Electronics",
    "#Engineering",
    "#Physics",
    "#HowItWorks",
    "#Science",
    "#STEM",
    "#JaviExplains",
  ];

  // Combine unique tags
  const combinedTags = Array.from(new Set([...topicTags, ...baseTags]));
  const hashtagsString = combinedTags.join(" ");

  // 3. YouTube Shorts Description with overview, takeaway, and series info
  const descriptionLines: string[] = [
    `Learn ${cleanTopic.toLowerCase()} in 30 seconds with JAVI!`,
    "",
    job.description,
  ];

  if (job.hookSummary && job.hookSummary !== job.description) {
    descriptionLines.push("", `💡 Quick Takeaway: ${job.hookSummary}`);
  }

  descriptionLines.push(
    "",
    `⚡ Part of the JAVI Explains 60-Day Electronics Series (Day ${job.day}, Video #${numPad} of 60).`,
    "🔔 Subscribe for daily bite-sized animated engineering breakdowns!",
    "",
    hashtagsString
  );

  const description = descriptionLines.join("\n");

  // 4. Formatted All-in-One Upload Pack ready to paste into creator studio
  const formattedUploadPack = `[TITLE]
${title}

[DESCRIPTION]
${description}
`;

  return {
    title,
    description,
    hashtags: combinedTags,
    hashtagsString,
    formattedUploadPack,
  };
}

/**
 * Universal clipboard copy helper with native API and hidden textarea fallback
 * for bulletproof execution across desktop, mobile Chrome/Android, and iframes.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand
  }

  try {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    textArea.setAttribute("readonly", "");
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand("copy");
    document.body.removeChild(textArea);
    return successful;
  } catch {
    return false;
  }
}
