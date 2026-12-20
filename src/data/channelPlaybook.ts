export interface ChannelBenchmarkShort {
  videoNumber?: number;
  title: string;
  youtubeId: string;
  views: number;
  watchHours: number;
  avgViewDuration: string;
  avgViewSec: number;
  subscribersGained: number;
  takeaway: string;
}

export interface TailoredNextVideoIdea {
  id: "wireless_charger" | "parallel_batteries" | "charger_brick";
  queueVideoNumber: number;
  title: string;
  subtitle: string;
  summary: string;
  whyItFits: string;
  openingHook: string;
  teasesOrBuildsOn: string[];
  presetId: string;
  topicPrompt: string;
  sourceNotes: string;
  recommendedDurationSec: number;
}

export interface SeriesConnection {
  seriesLabel: string;
  previousTitle?: string;
  nextTitle: string;
  nextVideoNumber?: number;
  spokenTeaserHint: string;
  pinnedCrossLink: string;
}

export const JAVI_CHANNEL_ANALYTICS = {
  channelName: "JAVIExplains",
  createdDate: "December 2, 2026",
  periodLabel: "Dec 2–16, 2026",
  views: 17015,
  engagedViews: 8804,
  watchHours: 48.62,
  avgViewDuration: "0:18",
  subscribersNet: 18,
  impressions: 6854,
  ctrPercent: 1.97,
  newViewerPct: 99.75,
  newViewers: 8043,
  returningViewers: 20,
  returningViewerPct: 0.25,
  yppTargets: {
    subscribers: 1000,
    shortsViews90d: 10_000_000,
    watchHours12m: 4000,
  },
} as const;

export const JAVI_DISCOVERY_SOURCES = [
  {
    source: "Shorts feed",
    sharePct: 91.28,
    views: 15532,
    note: "Primary discovery engine — 1–2s hook & rewatch pacing",
  },
  {
    source: "YouTube search",
    sharePct: 5.02,
    views: 854,
    note: "Question-based titles (e.g. What Does a Relay Do?)",
  },
  {
    source: "Other YT & channel pages",
    sharePct: 3.61,
    views: 615,
    note: "Series cross-links & channel page browsing",
  },
] as const;

export const JAVI_AUDIENCE_DEMOGRAPHICS = {
  malePct: 89,
  femalePct: 10.6,
  femaleHighlight: "Ages 35–44 (3.79%) · 25–34 (2.48%)",
  topRetentionSegment: "13–17 Male (0:23 avg · 65.29% viewed)",
  segments: [
    { label: "25–34 Male", sharePct: 34.83, avgDuration: "0:18" },
    { label: "18–24 Male", sharePct: 21.28, avgDuration: "0:18" },
    { label: "35–44 Male", sharePct: 14.54, avgDuration: "0:18" },
    { label: "13–17 Male", sharePct: 11.37, avgDuration: "0:23" },
    { label: "45–54 Male", sharePct: 6.74, avgDuration: "0:15" },
  ],
} as const;

export const JAVI_TOP_COUNTRIES = [
  { country: "Philippines", sharePct: 9.62, views: 1636 },
  { country: "India", sharePct: 8.48, views: 1443 },
  { country: "Italy", sharePct: 3.94, views: 670 },
  { country: "South Africa", sharePct: 3.41, views: 580 },
  { country: "Poland", sharePct: 2.86, views: 486 },
  { country: "Canada", sharePct: 2.66, views: 452 },
  { country: "United Kingdom", sharePct: 2.66, views: 452 },
  { country: "Indonesia", sharePct: 2.63, views: 447 },
  { country: "United States", sharePct: 1.91, views: 325 },
  { country: "Australia", sharePct: 1.90, views: 324 },
] as const;

export const JAVI_DEVICE_SPLIT = [
  { device: "Mobile phone", sharePct: 81.73, views: 13907 },
  { device: "Computer", sharePct: 10.22, views: 1739 },
  { device: "Tablet", sharePct: 5.01, views: 852 },
  { device: "TV", sharePct: 2.92, views: 497 },
] as const;

export const TOP_PERFORMING_SHORTS: ChannelBenchmarkShort[] = [
  {
    videoNumber: 3,
    title: "Voltage, Current and Resistance Explained #Shorts",
    youtubeId: "_ddD8iotb9o",
    views: 1418,
    watchHours: 4.01,
    avgViewDuration: "0:18",
    avgViewSec: 18,
    subscribersGained: 1,
    takeaway: "Most views — foundational everyday electricity curiosity",
  },
  {
    videoNumber: 8,
    title: "What Does a Relay Do? #Shorts",
    youtubeId: "5AzM-mXs_Vg",
    views: 1336,
    watchHours: 3.28,
    avgViewDuration: "0:13",
    avgViewSec: 13,
    subscribersGained: 3,
    takeaway: "Top subscriber driver (+3 subs) — focused component mystery",
  },
  {
    videoNumber: 11,
    title: "What Happens When Batteries Are Connected in Series? #Shorts",
    youtubeId: "7aKJcyIoE4g",
    views: 1330,
    watchHours: 4.36,
    avgViewDuration: "0:21",
    avgViewSec: 21,
    subscribersGained: 0,
    takeaway: "Highest retention (0:21 avg & 4.36h) — pacing benchmark",
  },
  {
    videoNumber: 13,
    title: "Why Do Wires Have Different Thicknesses? #Shorts",
    youtubeId: "50k1kWDZDwc",
    views: 1305,
    watchHours: 3.45,
    avgViewDuration: "0:14",
    avgViewSec: 14,
    subscribersGained: 0,
    takeaway: "Practical visual comparison keeps fast early retention",
  },
  {
    videoNumber: 2,
    title: "Why Does a Diode Allow Current in One Direction?",
    youtubeId: "yvPhs4b_R9E",
    views: 1284,
    watchHours: 3.63,
    avgViewDuration: "0:17",
    avgViewSec: 17,
    subscribersGained: 1,
    takeaway: "Strong semiconductor breakdown + subscriber conversion",
  },
];

export const TAILORED_NEXT_VIDEOS: TailoredNextVideoIdea[] = [
  {
    id: "wireless_charger",
    queueVideoNumber: 49,
    title: "How Wireless Chargers Send Power Through Thin Air Without Any Wires",
    subtitle: "Inspired by your Wi-Fi & Power Bank Shorts",
    summary:
      "Builds on audience interest in wireless tech and power electronics with a simple, everyday visual demonstration of hidden copper coils.",
    whyItFits:
      "Connects directly to How Does Wi-Fi Send Information Without Wires? and How Power Banks Boost 3.7V to 5V USB.",
    openingHook: "Zero wires, yet your phone battery climbs—what's actually passing through the air?",
    teasesOrBuildsOn: ["#17 Wi-Fi Without Wires", "#24 Power Bank 3.7V to 5V"],
    presetId: "educational_short",
    topicPrompt:
      "How Wireless Chargers Send Power Through Thin Air Without Any Wires (magnetic induction coils between charger pad and phone)",
    sourceNotes:
      "Open in 1-2 seconds on a phone charging on a pad with no cable plugged in. Contrast with Wi-Fi radio waves, explain the two copper coils acting like an air-gap transformer, show why alignment and heat matter, and end teasing our next Short on what happens inside a wired phone charger brick.",
    recommendedDurationSec: 38,
  },
  {
    id: "parallel_batteries",
    queueVideoNumber: 12,
    title: "What Happens When You Connect Batteries In Parallel Instead Of Series",
    subtitle: "Part 2 follow-up to your #1 retention Short (0:21 avg)",
    summary:
      "Direct Part 2 to your highest-retention Short (Series Batteries, 0:21 avg view duration) giving viewers a clear reason to compare both setups and subscribe.",
    whyItFits:
      "Series Batteries earned 0:21 avg retention & 4.36 watch hours—making this explicit Part 2 builds a bingeable mini-series.",
    openingHook: "Part 2: Connect these two batteries side-by-side instead of end-to-end—voltage stays flat, runtime doubles!",
    teasesOrBuildsOn: ["#11 Series Batteries (0:21 avg)", "#51 If One Battery Dies (Part 3)"],
    presetId: "educational_short",
    topicPrompt:
      "Part 2: What Happens When You Connect Batteries In Parallel Instead Of Series",
    sourceNotes:
      "Match the crisp 0:21+ retention pacing of Series Batteries. Open directly with the Series vs Parallel split demo in the first 2 seconds. Show positive-to-positive and negative-to-negative keeping 1.5V steady while doubling mAh runtime, then tease Part 3: what happens if one dead battery sits inside a parallel pack.",
    recommendedDurationSec: 38,
  },
  {
    id: "charger_brick",
    queueVideoNumber: 50,
    title: "What Is Actually Inside Your Phone Charger Brick And Why It Matters",
    subtitle: "Connects your Diode, Heat & Power Bank Shorts",
    summary:
      "Unifies rectifier diodes, thermal heat losses, and DC voltage conversion inside an everyday object every viewer uses daily.",
    whyItFits:
      "Ties together Why Does a Diode Allow Current in One Direction? (1,284 views), Why Do Electronics Get Hot?, and Power Bank Boost.",
    openingHook: "Crack open a phone charger brick—four tiny parts turn 230V AC into safe 5V USB!",
    teasesOrBuildsOn: ["#2 Diode One-Way Valve", "#14 Electronics Heat", "#24 Power Bank"],
    presetId: "educational_short",
    topicPrompt:
      "What Is Actually Inside Your Phone Charger Brick And Why It Matters (bridge rectifier diodes, high-frequency transformer, switching transistor, and heat)",
    sourceNotes:
      "Open in 1-2 seconds on a split-view inside a USB phone charger brick. Walk quickly from wall AC -> 4 rectifier diodes (link back to our Diode Short) -> tiny transformer -> regulated 5V DC + why cheap bricks get hot (link to Electronics Heat). End with a teaser on how wireless chargers ditch the cable altogether.",
    recommendedDurationSec: 42,
  },
];

export const YPP_WATCH_HOUR_DEEP_DIVE_BLUEPRINT = {
  presetId: "youtube_deep_dive",
  name: "How Everyday Power Electronics Work (6-Min Deep Dive)",
  topic:
    "How Voltage, Current, Series & Parallel Batteries, Diodes, Relays, and Phone Chargers Power Everything Around You",
  durationSec: 360,
  sourceNotes:
    "6-minute long-form YouTube deep dive combining JAVIExplains' top-performing Shorts into one cohesive masterclass for watch-hour growth:\n" +
    "Chapter 1 (Hook): Why everyday power supplies are smarter than you think (Voltage, Current & Resistance recap).\n" +
    "Chapter 2: Batteries in Series vs Parallel — voltage vs runtime, plus what happens when one cell fails.\n" +
    "Chapter 3: Diodes & Relays — one-way valves and electromagnetic switches protecting circuits.\n" +
    "Chapter 4: Wire Thickness & Why Electronics Heat Up — I^2R losses and copper gauge choices.\n" +
    "Chapter 5: Inside a Phone Charger Brick & Wireless Charging Coils — putting every component together.\n" +
    "Closing: Clear summary recap + prompt to explore each focused Short in the JAVIExplains series.",
} as const;

export const SERIES_CONNECTIONS: Record<number, SeriesConnection> = {
  1: {
    seriesLabel: "Foundations · Ep 1",
    nextTitle: "Why Does a Diode Allow Current in One Direction?",
    nextVideoNumber: 2,
    spokenTeaserHint: "Next up, see the diode that forces current to flow one way only.",
    pinnedCrossLink: "Next watch: Why Does a Diode Allow Current in One Direction? on JAVIExplains!",
  },
  2: {
    seriesLabel: "Semiconductors · Ep 2",
    previousTitle: "Why Does an LED Need a Resistor?",
    nextTitle: "What Is Actually Inside Your Phone Charger Brick?",
    nextVideoNumber: 50,
    spokenTeaserHint: "Next up, we crack open your phone charger brick to spot four diodes in action.",
    pinnedCrossLink: "See diodes inside real gear next: What Is Inside Your Phone Charger Brick? on JAVIExplains!",
  },
  3: {
    seriesLabel: "Electricity Basics · Top Short",
    nextTitle: "Why Do Wires Have Different Thicknesses?",
    nextVideoNumber: 13,
    spokenTeaserHint: "Next up, see why thick copper wires carry heavy current without melting.",
    pinnedCrossLink: "Watch next: Why Do Wires Have Different Thicknesses? (#13) on JAVIExplains!",
  },
  8: {
    seriesLabel: "Switches & Control · Top Sub Driver",
    previousTitle: "What Is a Transistor?",
    nextTitle: "What Is a Transistor?",
    nextVideoNumber: 7,
    spokenTeaserHint: "Next up, see how transistors switch billions of times faster with zero moving parts.",
    pinnedCrossLink: "Like electromechanical switches? Watch What Is a Transistor? next on JAVIExplains!",
  },
  11: {
    seriesLabel: "Battery Pack Series · Part 1",
    nextTitle: "What Happens When Batteries Are Connected in Parallel?",
    nextVideoNumber: 12,
    spokenTeaserHint: "Subscribe for Part 2—we wire those same batteries in parallel to double runtime instead.",
    pinnedCrossLink: "Part 2 is live next: Batteries in Parallel Instead of Series (#12) on JAVIExplains!",
  },
  12: {
    seriesLabel: "Battery Pack Series · Part 2",
    previousTitle: "What Happens When Batteries Are Connected in Series?",
    nextTitle: "What Happens If One Battery Dies in Series vs Parallel?",
    nextVideoNumber: 51,
    spokenTeaserHint: "Next in Part 3, see what happens if just one weak battery sits inside the pack.",
    pinnedCrossLink: "Missed Part 1 (Series Batteries)? Watch it on JAVIExplains—Part 3 covers what happens if one cell dies!",
  },
  13: {
    seriesLabel: "Power & Heat · Part 1",
    previousTitle: "Voltage, Current and Resistance Explained",
    nextTitle: "Why Do Electronics Get Hot?",
    nextVideoNumber: 14,
    spokenTeaserHint: "Next up, see exactly how all that electrical resistance turns straight into heat.",
    pinnedCrossLink: "Connects directly to our Short: Why Do Electronics Get Hot? (#14) on JAVIExplains!",
  },
  14: {
    seriesLabel: "Power & Heat · Part 2",
    previousTitle: "Why Do Wires Have Different Thicknesses?",
    nextTitle: "What Is Actually Inside Your Phone Charger Brick?",
    nextVideoNumber: 50,
    spokenTeaserHint: "Next up, see why your phone charger brick gets warm while stepping 230V down to 5V.",
    pinnedCrossLink: "Watch next: What Is Actually Inside Your Phone Charger Brick? on JAVIExplains!",
  },
  17: {
    seriesLabel: "Wireless Tech · Part 1",
    nextTitle: "How Wireless Chargers Send Power Through Thin Air",
    nextVideoNumber: 49,
    spokenTeaserHint: "Next up, see how wireless chargers send real battery power—not just data—through thin air.",
    pinnedCrossLink: "Follow-up Short: How Wireless Chargers Send Power Through Thin Air on JAVIExplains!",
  },
  24: {
    seriesLabel: "Charging Tech · Part 1",
    previousTitle: "How Does a Phone Charge Its Battery?",
    nextTitle: "What Is Actually Inside Your Phone Charger Brick?",
    nextVideoNumber: 50,
    spokenTeaserHint: "Next up, see what's inside the wall charger brick feeding your power bank in the first place.",
    pinnedCrossLink: "Compare with: How Wireless Chargers Send Power Through Thin Air & Inside Your Charger Brick on JAVIExplains!",
  },
  49: {
    seriesLabel: "Wireless Tech · Follow-Up",
    previousTitle: "How Does Wi-Fi Send Information Without Wires?",
    nextTitle: "What Is Actually Inside Your Phone Charger Brick?",
    nextVideoNumber: 50,
    spokenTeaserHint: "Next up, crack open a wired charger brick to see the tiny transformer doing this at the wall.",
    pinnedCrossLink: "Builds on our Wi-Fi (#17) & Power Bank (#24) Shorts—watch both on JAVIExplains!",
  },
  50: {
    seriesLabel: "Charger Deep Dive · Connects Diodes + Heat",
    previousTitle: "How Does a Power Bank Work?",
    nextTitle: "How Wireless Chargers Send Power Through Thin Air",
    nextVideoNumber: 49,
    spokenTeaserHint: "Next up, see how wireless pads send power to your phone without any cable at all.",
    pinnedCrossLink: "Connects our Diode (#2), Electronics Heat (#14) & Power Bank (#24) Shorts—watch the series on JAVIExplains!",
  },
  51: {
    seriesLabel: "Battery Pack Series · Part 3",
    previousTitle: "What Happens When Batteries Are Connected in Parallel?",
    nextTitle: "How Does a Phone Charge Its Battery?",
    nextVideoNumber: 15,
    spokenTeaserHint: "Next up, see how your phone's charging chip protects lithium cells from dying early.",
    pinnedCrossLink: "Watch Part 1 (Series #11) & Part 2 (Parallel #12) on JAVIExplains to see the full battery series!",
  },
};
