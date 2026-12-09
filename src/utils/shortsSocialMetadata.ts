import type { ShortsVideoJob } from "../types/studio";

export interface FirstCommentOption {
  id: "question" | "cheatsheet" | "poll";
  label: string;
  text: string;
}

export interface VideoSocialMetadata {
  title: string;
  description: string;
  hashtags: string[];
  hashtagsString: string;
  firstComments: FirstCommentOption[];
  pinnedFirstComment: string;
  formattedUploadPack: string;
}

function buildFirstComments(
  job: ShortsVideoJob,
  cleanTopic: string,
  numPad: string,
  lower: string
): FirstCommentOption[] {
  const coreSummary = (
    job.hookSummary && job.hookSummary.trim().length > 15
      ? job.hookSummary
      : job.description
  ).trim();

  let questionText = "";
  let pollText = "";

  if (lower.includes("led") || lower.includes("resistor")) {
    questionText = `Quick question from Video #${numPad} ⚡ Have you ever accidentally burned out an LED by wiring it straight to a battery without a resistor? Drop what happened in the comments! 👇`;
    pollText = `Quick check for builders: Which resistor value do you grab most often for a 5V LED—220Ω, 330Ω, or 1kΩ? Reply with your pick! 👇`;
  } else if (lower.includes("diode")) {
    questionText = `From Video #${numPad} ⚡ Why do you think diodes are called the "one-way valves" of electronics—and where have you seen one used in real gear? Share your example below! 👇`;
    pollText = `Quick poll: Did you know the silver stripe on a diode marks the cathode (negative exit side)? Reply YES or LEARNED IT TODAY! 👇`;
  } else if (lower.includes("capacitor")) {
    questionText = `Video #${numPad} Check ⚡ If a capacitor stores charge like a tiny rapid tank, what circuit do you think needs it most—camera flashes, audio filters, or power supplies? Drop your guess! 👇`;
    pollText = `Be honest before watching this—did you know a capacitor blocks steady DC while letting quick AC changes pass? Reply YES or NO! 👇`;
  } else if (
    lower.includes("voltage") ||
    lower.includes("current") ||
    lower.includes("resistance")
  ) {
    questionText = `Ohm's Law check from Video #${numPad} ⚡ In simple terms, which one actually causes heat and damage when it gets too high—voltage (pressure) or current (flow)? Drop your answer below! 👇`;
    pollText = `Which analogy clicks fastest for you—water pressure vs. flow, or highway traffic vs. speed limit? Reply A or B! 👇`;
  } else if (lower.includes("transistor")) {
    questionText = `Video #${numPad} Question ⚡ Tiny transistors switch billions of times a second inside your phone—what's the first project you'd build with one as a switch? Comment below! 👇`;
    pollText = `Quick poll: Have you ever built a circuit using a transistor as an electronic switch or amplifier yet? Reply YES or NOT YET! 👇`;
  } else if (lower.includes("battery") || lower.includes("solar")) {
    questionText = `From Video #${numPad} 🔋 What's the most surprising thing about how energy gets stored or converted here—and which power topic should JAVI cover next? Tell me below! 👇`;
    pollText = `Quick poll: Which power tech excites you more for everyday builds—faster batteries or higher-efficiency solar cells? Reply A or B! 👇`;
  } else {
    const companionName =
      job.companionName || (job.videoNumber % 2 === 0 ? "Maya" : "Alex");
    questionText = `Quick question after watching Video #${numPad} (${cleanTopic}) ⚡ Did Javi and ${companionName}'s breakdown make sense in under a minute, and which topic should we animate next in the 60-video series? Comment below! 👇`;
    pollText = `Be honest—before this Short, did you already know the real reason behind "${cleanTopic}"? Reply YES or LEARNED SOMETHING NEW! 👇`;
  }

  const cheatsheetText = `📌 Pin Cheat-Sheet (#${numPad}/60 · ${cleanTopic}):\n${coreSummary}\n\nSave this Short for your next build & comment what you want JAVI to explain next! ⚡`;

  return [
    {
      id: "question",
      label: "Question Hook",
      text: questionText,
    },
    {
      id: "cheatsheet",
      label: "Cheat-Sheet Pin",
      text: cheatsheetText,
    },
    {
      id: "poll",
      label: "Quick Poll",
      text: pollText,
    },
  ];
}

/**
 * Generate platform-tailored social metadata (Title, Description, First Comments, Hashtags)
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
  const companionName =
    job.companionName || (job.videoNumber % 2 === 0 ? "Maya" : "Alex");
  const descriptionLines: string[] = [
    `Learn ${cleanTopic.toLowerCase()} in under a minute with JAVI & ${companionName}!`,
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

  // 4. First Comments to pin right after publishing
  const firstComments = buildFirstComments(job, cleanTopic, numPad, lower);
  const pinnedFirstComment = firstComments[0]?.text || "";

  // 5. Formatted All-in-One Upload Pack ready to paste into creator studio
  const formattedUploadPack = `[TITLE]
${title}

[DESCRIPTION]
${description}

[FIRST PINNED COMMENT]
${pinnedFirstComment}
`;

  return {
    title,
    description,
    hashtags: combinedTags,
    hashtagsString,
    firstComments,
    pinnedFirstComment,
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
