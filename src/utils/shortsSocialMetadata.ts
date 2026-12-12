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

function buildSeoShortsTitle(cleanTopic: string): string {
  const suffix = " ⚡ #Shorts";
  const maxTotalLen = 58;
  const maxCoreLen = maxTotalLen - suffix.length;

  let core = cleanTopic.replace(/\s+/g, " ").trim();
  if (core.length > maxCoreLen) {
    // Trim common conversational question prefixes only when needed to avoid mid-word truncation
    const compacted = core
      .replace(/^What Happens When\s+/i, "Why ")
      .replace(/^How Does an?\s+/i, "How ")
      .replace(/^Why Do We Use\s+/i, "Why ")
      .replace(/^What Does an?\s+/i, "What ")
      .replace(/\s+Actually\s+/gi, " ")
      .trim();
    if (compacted.length <= maxCoreLen) {
      core = compacted;
    } else {
      const words = compacted.split(" ");
      let acc = "";
      for (const word of words) {
        const next = acc ? `${acc} ${word}` : word;
        if (next.length <= maxCoreLen) {
          acc = next;
        } else {
          break;
        }
      }
      core = acc || compacted.slice(0, maxCoreLen).trim();
    }
  }
  return `${core}${suffix}`;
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
    questionText = `Quick question from Video #${numPad}: Have you ever wired an LED straight to a battery without a resistor and watched it burn out? Drop what happened below! 👇`;
    pollText = `Which resistor value do you grab most often for a 5V LED: 220Ω, 330Ω, or 1kΩ? Reply with your pick! 👇`;
  } else if (lower.includes("diode")) {
    questionText = `Video #${numPad}: Diodes act like one-way valves in circuits. Where have you spotted one inside real gear you've taken apart? Share below! 👇`;
    pollText = `Quick poll: Did you know the silver stripe on a diode marks the cathode (negative exit side)? Reply YES or NEW TO ME! 👇`;
  } else if (lower.includes("capacitor")) {
    questionText = `Video #${numPad}: Capacitors store and dump charge in milliseconds. Which device do you think needs that burst most: camera flashes, audio filters, or power supplies? 👇`;
    pollText = `Be honest before watching: did you know a capacitor blocks steady DC while letting rapid AC changes pass? Reply YES or NO! 👇`;
  } else if (
    lower.includes("voltage") ||
    lower.includes("current") ||
    lower.includes("resistance")
  ) {
    questionText = `Ohm's Law check from Video #${numPad}: What actually heats up and burns a wire when it spikes too high: voltage (pressure) or current (flow)? Drop your answer! 👇`;
    pollText = `Which analogy clicked faster for you: water pressure vs. flow, or highway traffic vs. speed limit? Reply A or B! 👇`;
  } else if (lower.includes("transistor")) {
    questionText = `Video #${numPad}: Tiny transistors switch billions of times a second inside your phone. What's the first project you'd build using one as a switch? 👇`;
    pollText = `Quick poll: Have you built a circuit using a transistor as a switch or amplifier yet? Reply YES or NOT YET! 👇`;
  } else if (lower.includes("battery") || lower.includes("solar")) {
    questionText = `Video #${numPad}: What surprised you most about how power gets stored here, and which energy topic should JAVI break down next? 👇`;
    pollText = `Which power tech do you want to learn more about next: fast-charging batteries or solar cells? Reply A or B! 👇`;
  } else {
    const companionName =
      job.companionName || (job.videoNumber % 2 === 0 ? "Maya" : "Alex");
    questionText = `Video #${numPad} (${cleanTopic}): Did Javi and ${companionName}'s breakdown click in under a minute, and which topic should we animate next? 👇`;
    pollText = `Honest check before watching: did you already know the real physics behind "${cleanTopic}"? Reply YES or LEARNED IT TODAY! 👇`;
  }

  const cheatsheetText = `📌 Cheat-Sheet (#${numPad}/60 · ${cleanTopic}):\n${coreSummary}\n\nSave this Short for your next build and comment what you want JAVI to explain next! ⚡`;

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

  // 1. YouTube Shorts SEO Title: Front-loaded primary keyword, strictly <= 58 chars so mobile never truncates
  const title = buildSeoShortsTitle(cleanTopic);

  // 2. Derive focused, high-intent topic hashtags (4-6 crisp tags avoid hashtag stuffing penalties)
  const lower = (cleanTopic + " " + job.description).toLowerCase();
  const topicTags: string[] = [];

  if (lower.includes("led") || lower.includes("light emitting")) {
    topicTags.push("#LED", "#Circuits", "#Resistor");
  } else if (lower.includes("capacitor")) {
    topicTags.push("#Capacitor", "#Electricity", "#Circuits");
  } else if (lower.includes("diode")) {
    topicTags.push("#Diode", "#Semiconductor", "#Electronics101");
  } else if (lower.includes("voltage") || lower.includes("current") || lower.includes("resistance")) {
    topicTags.push("#OhmsLaw", "#Voltage", "#Current");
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

  const baseTags = ["#Shorts", "#Electronics", "#Engineering", "#HowItWorks", "#JaviExplains"];
  const combinedTags = Array.from(new Set([...topicTags, ...baseTags])).slice(0, 6);
  const hashtagsString = combinedTags.join(" ");

  // 3. Hook-first YouTube Shorts Description (first 2 lines carry search keywords + payoff above "more")
  const companionName =
    job.companionName || (job.videoNumber % 2 === 0 ? "Maya" : "Alex");
  const hookLead =
    job.hookSummary && job.hookSummary.trim().length > 15
      ? job.hookSummary.trim()
      : job.description;

  const descriptionLines: string[] = [
    `${cleanTopic} — explained in under 60 seconds with Javi & ${companionName}.`,
    "",
    hookLead,
  ];

  if (job.description && job.description.trim() !== hookLead) {
    descriptionLines.push("", job.description.trim());
  }

  descriptionLines.push(
    "",
    `JAVI Explains 60-Day Engineering Series · Day ${job.day} · Video #${numPad}/60`,
    "Subscribe for daily animated science & electronics breakdowns.",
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
