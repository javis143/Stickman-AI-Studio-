import { SERIES_CONNECTIONS } from "../data/channelPlaybook";
import type { ShortsVideoJob } from "../types/studio";

export interface FirstCommentOption {
  id: "question" | "cheatsheet" | "poll";
  label: string;
  text: string;
}

export interface VidIqLiveSeoData {
  videoNumber: number;
  title: string;
  searchLead: string;
  keywordsLine: string;
  hashtags: string[];
  trendingKeywords: string[];
  searchInsight: string;
  sources: Array<{ title: string; url: string }>;
  fetchedAt: string;
  cached?: boolean;
}

export interface VideoSocialMetadata {
  title: string;
  description: string;
  hashtags: string[];
  hashtagsString: string;
  trendingKeywords: string[];
  searchInsight: string | null;
  sources: Array<{ title: string; url: string }>;
  isLiveVidIq: boolean;
  fetchedAt: string | null;
  firstComments: FirstCommentOption[];
  pinnedFirstComment: string;
  formattedUploadPack: string;
}

interface CuratedShortsSeo {
  title: string;
  searchLead: string;
  keywordsLine: string;
  hashtags: [string, string, string, string, string];
}

/**
 * Curated high-search-volume Titles (<= 52 chars, zero title hashtag clutter),
 * natural search-indexed Descriptions, and 2026 3-layer Hashtags (top 3 classifier
 * tags placed first because YouTube renders the first 3 above the video title).
 */
const CURATED_SHORTS_SEO: Record<number, CuratedShortsSeo> = {
  1: {
    title: "Why LEDs Burn Out Without a Resistor",
    searchLead:
      "Why every LED needs a resistor explained in 45 seconds. See how a tiny 220-ohm resistor stops instant LED burnout by limiting runaway current.",
    keywordsLine:
      "Topics covered: LED resistor calculation, electronics for beginners, basic circuits, and how light emitting diodes work.",
    hashtags: ["#electronics", "#electricalengineering", "#diy", "#howthingswork", "#shorts"],
  },
  2: {
    title: "How Diodes Block Reverse Electricity",
    searchLead:
      "How a diode acts as a one-way valve for electricity. Watch how the silicon P-N junction lets forward current pass while blocking reverse voltage.",
    keywordsLine:
      "Topics covered: diode explained, electronics for beginners, semiconductor physics, and circuit protection.",
    hashtags: ["#electronics", "#electricalengineering", "#physics", "#howthingswork", "#shorts"],
  },
  3: {
    title: "Voltage vs Current vs Resistance Explained",
    searchLead:
      "Voltage, current, and resistance finally explained simply using Ohm's Law. Understand volts (pressure), amps (flow), and ohms (opposition) in under a minute.",
    keywordsLine:
      "Topics covered: Ohm's law explained, voltage vs current, electrical engineering basics, and everyday physics.",
    hashtags: ["#electricalengineering", "#physics", "#electronics", "#stem", "#shorts"],
  },
  4: {
    title: "What Capacitors Actually Do in Circuits",
    searchLead:
      "What a capacitor actually does inside your electronics. See how two metal plates store electric charge in milliseconds and smooth voltage drops.",
    keywordsLine:
      "Topics covered: capacitor explained, electronics components, circuit board repair, and DIY electronics.",
    hashtags: ["#electronics", "#circuit", "#electricalengineering", "#howthingswork", "#shorts"],
  },
  5: {
    title: "What Really Happens in a Short Circuit?",
    searchLead:
      "What happens inside a wire during a short circuit? When electricity takes a zero-resistance shortcut, current spikes instantly and melts insulation.",
    keywordsLine:
      "Topics covered: short circuit explained, electrical safety, circuit physics, and house wiring basics.",
    hashtags: ["#electricalengineering", "#physics", "#sciencefacts", "#howthingswork", "#shorts"],
  },
  6: {
    title: "How One Tiny Fuse Saves Your Electronics",
    searchLead:
      "Why we still use fuses in modern electronics and cars. Watch how a calibrated thin wire melts in milliseconds to stop electrical fires.",
    keywordsLine:
      "Topics covered: how fuses work, circuit protection, electronics for beginners, and car electrical basics.",
    hashtags: ["#electronics", "#diy", "#engineering", "#howthingswork", "#shorts"],
  },
  7: {
    title: "How Transistors Changed Everything",
    searchLead:
      "Transistors explained simply: how a microscopic switch with zero moving parts powers every smartphone, AI chip, and computer on Earth.",
    keywordsLine:
      "Topics covered: how transistors work, electronics engineering, semiconductors, and computer hardware.",
    hashtags: ["#electronics", "#technology", "#engineering", "#computerscience", "#shorts"],
  },
  8: {
    title: "How a Tiny Relay Controls High Voltage",
    searchLead:
      "How a relay works to switch dangerous high voltage using a safe low-voltage signal. See the hidden electromagnet inside automotive and smart-home relays.",
    keywordsLine:
      "Topics covered: relay switch explained, DIY electronics, Arduino projects, and electrical engineering.",
    hashtags: ["#electronics", "#diy", "#arduino", "#electricalengineering", "#shorts"],
  },
  9: {
    title: "AC vs DC Power: The Real Difference",
    searchLead:
      "AC vs DC electricity explained clearly: why wall outlets use alternating current while phone batteries and microchips run on direct current.",
    keywordsLine:
      "Topics covered: AC vs DC difference, electrical engineering, everyday science, and power grids.",
    hashtags: ["#electricalengineering", "#science", "#physics", "#howthingswork", "#shorts"],
  },
  10: {
    title: "Why Batteries Have + and - Terminals",
    searchLead:
      "Why every battery has a positive and negative side. Watch electrons flow from the negative anode to the positive cathode to power your devices.",
    keywordsLine:
      "Topics covered: how batteries work, science facts, electrochemistry, and electronics basics.",
    hashtags: ["#science", "#electronics", "#physics", "#stem", "#shorts"],
  },
  11: {
    title: "Batteries in Series: Double the Voltage?",
    searchLead:
      "What happens when you wire batteries in series? Chaining positive to negative adds their voltages together while keeping capacity unchanged. Watch Part 2 for parallel!",
    keywordsLine:
      "Topics covered: batteries in series, series vs parallel batteries, DIY battery pack, voltage explained, and electronics.",
    hashtags: ["#electronics", "#diy", "#electricalengineering", "#techshorts", "#shorts"],
  },
  12: {
    title: "Batteries in Parallel vs Series (Part 2)",
    searchLead:
      "Part 2 of our battery series! Connecting batteries in parallel (positive to positive) keeps voltage steady while doubling runtime capacity.",
    keywordsLine:
      "Topics covered: batteries in parallel vs series, DIY battery pack, double battery capacity, and power electronics.",
    hashtags: ["#electronics", "#diy", "#electricalengineering", "#howthingswork", "#shorts"],
  },
  13: {
    title: "Why Thick Wires Carry Way More Power",
    searchLead:
      "Why wire thickness (AWG gauge) matters so much in electrical circuits. Thin wires choke current and overheat, while thick copper carries heavy loads safely.",
    keywordsLine:
      "Topics covered: wire gauge explained, electrical wiring, physics of resistance, and DIY electronics.",
    hashtags: ["#electricalengineering", "#diy", "#physics", "#howthingswork", "#shorts"],
  },
  14: {
    title: "Why Your Phone & Electronics Get So Hot",
    searchLead:
      "Why your phone, charger, and laptop get warm under load. See how electrical resistance converts billions of moving electrons into heat.",
    keywordsLine:
      "Topics covered: why phone heats up, charger gets warm physics, electronics cooling, and tech explained.",
    hashtags: ["#technology", "#physics", "#electronics", "#sciencefacts", "#shorts"],
  },
  15: {
    title: "What Really Happens When Phones Charge",
    searchLead:
      "Inside a smartphone battery during fast charging. How constant-current and constant-voltage stages push lithium ions fast without ruining battery health.",
    keywordsLine:
      "Topics covered: how phone charging works, fast charger physics, lithium battery science, and tech tips.",
    hashtags: ["#technology", "#science", "#electronics", "#techshorts", "#shorts"],
  },
  16: {
    title: "How Touchscreens Actually Feel Your Finger",
    searchLead:
      "How touchscreens actually work without pressure. Your finger disturbs a microscopic grid of electric fields on the glass to pinpoint every tap.",
    keywordsLine:
      "Topics covered: how touchscreens work, capacitive screen physics, smartphone tech, and everyday science.",
    hashtags: ["#technology", "#science", "#physics", "#howthingswork", "#shorts"],
  },
  17: {
    title: "How Wi-Fi Sends Data Through Thin Air",
    searchLead:
      "How Wi-Fi sends videos and messages invisibly through walls. Watch routers encode 1s and 0s onto high-frequency radio waves in real time.",
    keywordsLine:
      "Topics covered: how WiFi works, invisible tech, radio waves explained, and wireless networking.",
    hashtags: ["#technology", "#science", "#engineering", "#howthingswork", "#shorts"],
  },
  18: {
    title: "How Bluetooth Pairs Without Interference",
    searchLead:
      "How Bluetooth connects wireless earbuds in crowded rooms. It hops across 79 radio channels 1,600 times per second to stop signal drops.",
    keywordsLine:
      "Topics covered: how Bluetooth works, wireless audio tech, radio frequency hopping, and tech explained.",
    hashtags: ["#technology", "#techshorts", "#engineering", "#howthingswork", "#shorts"],
  },
  19: {
    title: "How Speakers Turn Electricity Into Sound",
    searchLead:
      "How a speaker turns an electrical signal into bass and music. Inside every speaker, a pulsing copper coil and magnet vibrate air waves.",
    keywordsLine:
      "Topics covered: how speakers work, electromagnetism demo, audio engineering, and physics in action.",
    hashtags: ["#engineering", "#physics", "#electronics", "#howthingswork", "#shorts"],
  },
  20: {
    title: "How Microphones Turn Voices Into Data",
    searchLead:
      "How a microphone captures your voice using simple physics. Sound waves shake a tiny diaphragm and magnet coil to generate matching electrical signals.",
    keywordsLine:
      "Topics covered: how microphones work, audio tech explained, sound waves physics, and electronics.",
    hashtags: ["#technology", "#physics", "#electronics", "#howthingswork", "#shorts"],
  },
  21: {
    title: "The Invisible Light Inside Every TV Remote",
    searchLead:
      "Why you can't see your TV remote's LED blink—unless you point a phone camera at it. Watch how pulsed infrared flashes send binary codes.",
    keywordsLine:
      "Topics covered: how TV remote works, infrared light trick, physics experiment, and everyday tech.",
    hashtags: ["#technology", "#sciencefacts", "#physics", "#howthingswork", "#shorts"],
  },
  22: {
    title: "How 4 Satellites Pinpoint Your Exact GPS",
    searchLead:
      "How GPS works without internet data. Your phone listens to atomic clocks on 4 orbiting satellites and uses light-speed timing to find your exact spot.",
    keywordsLine:
      "Topics covered: how GPS works, satellite physics, space technology, and everyday science.",
    hashtags: ["#science", "#technology", "#space", "#howthingswork", "#shorts"],
  },
  23: {
    title: "How Sunlight Turns Into Electricity",
    searchLead:
      "How solar panels make electricity with zero moving parts. Watch sunlight photons knock electrons free inside silicon wafers to power your home.",
    keywordsLine:
      "Topics covered: how solar panels work, photovoltaic effect, renewable energy, and engineering.",
    hashtags: ["#science", "#engineering", "#solarenergy", "#technology", "#shorts"],
  },
  24: {
    title: "How Power Banks Boost 3.7V to 5V USB",
    searchLead:
      "What's inside a power bank? See how a tiny boost-converter circuit steps 3.7V lithium battery cells up to clean 5V–20V USB fast charging.",
    keywordsLine:
      "Topics covered: how power bank works, boost converter circuit, electronics teardown, and gadgets.",
    hashtags: ["#electronics", "#technology", "#diy", "#howthingswork", "#shorts"],
  },
  25: {
    title: "How Your Fridge Moves Heat Out of Food",
    searchLead:
      "Refrigerators don't create cold—they pump heat out. Watch how refrigerant gas compresses and expands to cool food continuously.",
    keywordsLine:
      "Topics covered: how refrigerator works, thermodynamics physics, everyday engineering, and science.",
    hashtags: ["#physics", "#engineering", "#sciencefacts", "#howthingswork", "#shorts"],
  },
  26: {
    title: "How Induction Stoves Heat Pots Stay Cool",
    searchLead:
      "Why induction cooktops stay cool while boiling water fast. Alternating magnetic fields induce heating eddy currents directly inside the iron pan.",
    keywordsLine:
      "Topics covered: how induction stove works, eddy currents physics, magnets experiment, and kitchen tech.",
    hashtags: ["#physics", "#scienceexperiment", "#engineering", "#howthingswork", "#shorts"],
  },
  27: {
    title: "How Automatic Doors Sense You Walking",
    searchLead:
      "How automatic sliding doors know when you walk up—and ignore parked cars. Inside the Doppler radar and infrared sensors above the glass.",
    keywordsLine:
      "Topics covered: how automatic doors work, motion sensors explained, robotics, and everyday engineering.",
    hashtags: ["#technology", "#engineering", "#sensors", "#howthingswork", "#shorts"],
  },
  28: {
    title: "How Smoke Detectors See Invisible Smoke",
    searchLead:
      "How a smoke detector catches fires before flames appear. Optical sensors spot tiny airborne particles scattering an internal light beam.",
    keywordsLine:
      "Topics covered: how smoke detector works, sensor engineering, home safety tech, and science facts.",
    hashtags: ["#engineering", "#science", "#technology", "#howthingswork", "#shorts"],
  },
  29: {
    title: "How Magnets Make Electric Motors Spin",
    searchLead:
      "How an electric motor turns battery power into nonstop torque. Attracting and repelling magnetic poles spin the copper coil thousands of RPM.",
    keywordsLine:
      "Topics covered: how electric motor works, DIY motor physics, EV engineering, and electromagnetism.",
    hashtags: ["#engineering", "#physics", "#electronics", "#diy", "#shorts"],
  },
  30: {
    title: "How Spinning Magnets Create Electricity",
    searchLead:
      "How every power plant and wind turbine generates electricity. Spinning a magnet past copper coils pushes electrons down the grid.",
    keywordsLine:
      "Topics covered: how generators work, Faraday's law physics, energy engineering, and electricity.",
    hashtags: ["#physics", "#engineering", "#science", "#howthingswork", "#shorts"],
  },
  31: {
    title: "How Transformers Step Voltage Up & Down",
    searchLead:
      "How power transformers change thousands of volts down to wall-outlet power using only two wire coils and a magnetic iron core.",
    keywordsLine:
      "Topics covered: how transformers work, electrical engineering, high voltage physics, and power grid.",
    hashtags: ["#electricalengineering", "#physics", "#engineering", "#howthingswork", "#shorts"],
  },
  32: {
    title: "Why Power Lines Carry 500,000 Volts",
    searchLead:
      "Why long-distance power lines run at hundreds of thousands of volts. High voltage drops current way down so miles of cable don't overheat.",
    keywordsLine:
      "Topics covered: high voltage power lines, electrical grid physics, I2R loss, and engineering.",
    hashtags: ["#electricalengineering", "#engineering", "#physics", "#sciencefacts", "#shorts"],
  },
  33: {
    title: "How Fan Speed Buttons Actually Work",
    searchLead:
      "What really changes inside a fan when you press 1, 2, or 3? See how motor coil taps, capacitors, and PWM pulse control alter blade speed.",
    keywordsLine:
      "Topics covered: how electric fan works, motor speed control, electronics repair, and everyday tech.",
    hashtags: ["#engineering", "#electronics", "#diy", "#howthingswork", "#shorts"],
  },
  34: {
    title: "How Gears Trade Speed for Massive Torque",
    searchLead:
      "How a gearbox lets a small motor pull heavy loads. Interlocking gear ratios multiply twisting torque while slowing down output speed.",
    keywordsLine:
      "Topics covered: how gearboxes work, mechanical engineering, torque vs speed, and physics.",
    hashtags: ["#engineering", "#mechanics", "#physics", "#howthingswork", "#shorts"],
  },
  35: {
    title: "How Tiny Fluid Pressure Lifts a Car",
    searchLead:
      "How a hydraulic jack lifts a 2-ton car with one hand. Pascal's principle multiplies small piston force across incompressible hydraulic oil.",
    keywordsLine:
      "Topics covered: how hydraulic jack works, fluid mechanics physics, mechanical engineering, and tools.",
    hashtags: ["#engineering", "#physics", "#mechanics", "#howthingswork", "#shorts"],
  },
  36: {
    title: "How Compressed Air Powers Factory Robots",
    searchLead:
      "How pneumatic cylinders snap factory machines into motion in milliseconds using high-pressure air valves and sealed pistons.",
    keywordsLine:
      "Topics covered: pneumatics vs hydraulics, factory automation, mechanical engineering, and robotics.",
    hashtags: ["#engineering", "#robotics", "#automation", "#mechanics", "#shorts"],
  },
  37: {
    title: "How Sensors Turn Physics Into Digital Data",
    searchLead:
      "How sensors let phones, cars, and robots see the real world. Transducers convert temperature, pressure, and motion into clean voltage signals.",
    keywordsLine:
      "Topics covered: how sensors work, IoT electronics, robotics engineering, and Arduino sensors.",
    hashtags: ["#electronics", "#robotics", "#technology", "#stem", "#shorts"],
  },
  38: {
    title: "How Thermostats Keep Rooms Exact Temp",
    searchLead:
      "How a thermostat regulates room temperature automatically without overshooting. Inside temperature sensors, setpoints, and relay switching.",
    keywordsLine:
      "Topics covered: how thermostat works, smart home engineering, control systems, and electronics.",
    hashtags: ["#engineering", "#technology", "#smarthome", "#howthingswork", "#shorts"],
  },
  39: {
    title: "How Robots Navigate Without Getting Lost",
    searchLead:
      "How autonomous robots map rooms and dodge obstacles. Wheel encoders, IMUs, and distance sensors fuse motion data in real time.",
    keywordsLine:
      "Topics covered: how robots navigate, robotics engineering, SLAM sensors, and STEM education.",
    hashtags: ["#robotics", "#engineering", "#technology", "#stem", "#shorts"],
  },
  40: {
    title: "How Self-Correcting Automation Works",
    searchLead:
      "The feedback loop secret behind drones, cruise control, and rockets. Closed-loop control measures error every millisecond and fixes it instantly.",
    keywordsLine:
      "Topics covered: control systems feedback loop, PID automation, robotics engineering, and tech.",
    hashtags: ["#engineering", "#robotics", "#automation", "#science", "#shorts"],
  },
  41: {
    title: "The Engineering Behind Conveyor Belts",
    searchLead:
      "How industrial conveyor belts move tons of cargo without slipping. Geared drive pulleys, tension rollers, and friction keep lines running 24/7.",
    keywordsLine:
      "Topics covered: conveyor belt engineering, mechanical systems, factory automation, and physics.",
    hashtags: ["#engineering", "#mechanics", "#automation", "#howthingswork", "#shorts"],
  },
  42: {
    title: "How Elevators Never Miss Your Exact Floor",
    searchLead:
      "How elevators stop level within millimeters on every floor. Rotary shaft encoders and optical sensors track exact cabin height nonstop.",
    keywordsLine:
      "Topics covered: how elevators work, mechanical engineering, optical sensors, and everyday science.",
    hashtags: ["#engineering", "#technology", "#sciencefacts", "#howthingswork", "#shorts"],
  },
  43: {
    title: "Why Magnets Stick to Iron But Not Copper",
    searchLead:
      "Why a magnet snaps to steel and iron—yet ignores aluminum and copper. Inside the aligned magnetic domains of ferromagnetic metals.",
    keywordsLine:
      "Topics covered: magnetism physics, why magnets attract iron, science experiments, and STEM.",
    hashtags: ["#physics", "#science", "#sciencefacts", "#stem", "#shorts"],
  },
  44: {
    title: "Why Pure Water Blocks Electricity",
    searchLead:
      "Does water actually conduct electricity? Pure distilled water is an insulator—until dissolved salt ions turn it into a dangerous conductor.",
    keywordsLine:
      "Topics covered: electricity in water physics, chemistry science facts, electrical safety, and STEM.",
    hashtags: ["#science", "#physics", "#sciencefacts", "#electricalengineering", "#shorts"],
  },
  45: {
    title: "Why Metal Feels Freezing vs Wood",
    searchLead:
      "Why metal feels ice-cold while wood next to it feels warm—even at the exact same room temperature! Thermal conductivity explained.",
    keywordsLine:
      "Topics covered: thermal conductivity physics, everyday science trick, thermodynamics, and STEM.",
    hashtags: ["#physics", "#sciencefacts", "#science", "#stem", "#shorts"],
  },
  46: {
    title: "Why Ice Floats Instead of Sinking",
    searchLead:
      "Almost every solid sinks in its own liquid—so why does ice float? Hydrogen bonds lock water into an open crystal cage that expands.",
    keywordsLine:
      "Topics covered: why ice floats physics, water density anomaly, chemistry facts, and science.",
    hashtags: ["#science", "#physics", "#sciencefacts", "#stem", "#shorts"],
  },
  47: {
    title: "How Sound Waves Travel Through Air",
    searchLead:
      "How sound travels from a speaker to your eardrum at 343 m/s. Air molecules don't fly across the room—they pass a pressure wave forward.",
    keywordsLine:
      "Topics covered: how sound travels physics, acoustic waves, everyday science, and STEM education.",
    hashtags: ["#physics", "#science", "#sciencefacts", "#howthingswork", "#shorts"],
  },
  48: {
    title: "Why Space Is Completely Silent (Physics)",
    searchLead:
      "Why giant explosions in deep space make zero sound. Without air molecules to bump together, pressure waves simply cannot travel in vacuum.",
    keywordsLine:
      "Topics covered: why space is silent, astrophysics facts, sound waves physics, and space science.",
    hashtags: ["#space", "#physics", "#sciencefacts", "#astrophysics", "#shorts"],
  },
  49: {
    title: "How Wireless Chargers Send Power Without Wires",
    searchLead:
      "How wireless chargers beam power through thin air with zero cables. Just like Wi-Fi moves data wirelessly, twin copper coils send energy via magnetic induction.",
    keywordsLine:
      "Topics covered: how wireless charging works, electromagnetic induction coil, smartphone charger physics, and everyday tech.",
    hashtags: ["#technology", "#electronics", "#engineering", "#howthingswork", "#shorts"],
  },
  50: {
    title: "What's Actually Inside Your Phone Charger Brick",
    searchLead:
      "What is actually inside your phone charger brick and why it warms up. See how rectifier diodes, switching transistors, and a mini transformer convert 230V AC to safe 5V USB.",
    keywordsLine:
      "Topics covered: inside phone charger brick, rectifier diode circuit, why chargers get hot, and power electronics.",
    hashtags: ["#electronics", "#engineering", "#technology", "#howthingswork", "#shorts"],
  },
  51: {
    title: "What If One Battery Dies in Series or Parallel?",
    searchLead:
      "Part 3 of our battery series! Watch what actually happens when one dead cell sits inside a series battery string versus a parallel battery pack.",
    keywordsLine:
      "Topics covered: dead battery in series vs parallel, battery pack safety, DIY lithium pack, and electronics.",
    hashtags: ["#electronics", "#diy", "#electricalengineering", "#sciencefacts", "#shorts"],
  },
  52: {
    title: "How Clouds Build Million-Volt Lightning",
    searchLead:
      "How colliding ice crystals inside storm clouds generate 100-million-volt lightning bolts hot enough to glow brighter than the Sun's surface.",
    keywordsLine:
      "Topics covered: how lightning forms, atmospheric physics, high voltage science, and weather.",
    hashtags: ["#science", "#physics", "#sciencefacts", "#engineering", "#shorts"],
  },
  53: {
    title: "How Artificial Intelligence Actually Learns",
    searchLead:
      "How AI models learn to write, see, and predict without human rules. Inside neural networks, weights, and massive pattern training.",
    keywordsLine:
      "Topics covered: how AI works, artificial intelligence explained, machine learning, and future tech.",
    hashtags: ["#ai", "#technology", "#computerscience", "#artificialintelligence", "#shorts"],
  },
  54: {
    title: "How QR Codes Work Even When Scratched",
    searchLead:
      "Why you can cover part of a QR code and your phone still scans it instantly. Inside Reed-Solomon error correction and finder squares.",
    keywordsLine:
      "Topics covered: how QR codes work, computer science secrets, everyday tech, and digital encoding.",
    hashtags: ["#technology", "#computerscience", "#techshorts", "#howthingswork", "#shorts"],
  },
  55: {
    title: "How 3D Printers Build Solid Objects",
    searchLead:
      "How a 3D printer turns a digital file into real plastic hardware layer by layer along X, Y, and Z stepper-motor coordinates.",
    keywordsLine:
      "Topics covered: how 3D printing works, maker DIY tech, mechanical engineering, and additive manufacturing.",
    hashtags: ["#3dprinting", "#engineering", "#maker", "#diy", "#shorts"],
  },
  56: {
    title: "How Computers Store Data Using 1s & 0s",
    searchLead:
      "How billions of microscopic switches and trapped electric charges turn photos, music, and code into binary 1s and 0s.",
    keywordsLine:
      "Topics covered: how computer memory works, SSD & RAM explained, binary code, and tech basics.",
    hashtags: ["#computerscience", "#technology", "#electronics", "#howthingswork", "#shorts"],
  },
  57: {
    title: "Why Copper Conducts Power & Rubber Blocks",
    searchLead:
      "Why free outer electrons race effortlessly through copper wire while rubber insulators hold every electron tightly locked in place.",
    keywordsLine:
      "Topics covered: conductors vs insulators, electrical physics, science explained, and electronics 101.",
    hashtags: ["#physics", "#electronics", "#science", "#electricalengineering", "#shorts"],
  },
  58: {
    title: "Why Electrical Grounding Saves Lives",
    searchLead:
      "What the third prong on your wall plug actually does. Electrical grounding gives dangerous fault current a fast escape path into Earth.",
    keywordsLine:
      "Topics covered: electrical grounding explained, home wiring safety, electrical engineering, and physics.",
    hashtags: ["#electricalengineering", "#diy", "#physics", "#howthingswork", "#shorts"],
  },
  59: {
    title: "How Circuit Breakers Trip in Milliseconds",
    searchLead:
      "How a circuit breaker detects overload or short circuits and snaps your power off in milliseconds—then resets with one flip.",
    keywordsLine:
      "Topics covered: how circuit breaker works, home electrical panel, electrical engineering, and safety.",
    hashtags: ["#electricalengineering", "#engineering", "#diy", "#howthingswork", "#shorts"],
  },
  60: {
    title: "What Happens When You Flip a Light Switch",
    searchLead:
      "What actually happens inside your walls the instant you flip a light switch? Completing the AC mains loop sends energy moving immediately.",
    keywordsLine:
      "Topics covered: how light switch works, house electrical circuit, everyday physics, and engineering.",
    hashtags: ["#electricalengineering", "#physics", "#howthingswork", "#science", "#shorts"],
  },
};

function buildSeoShortsTitle(cleanTopic: string): string {
  const maxCoreLen = 52;
  let core = cleanTopic.replace(/\s+/g, " ").trim();
  if (core.length > maxCoreLen) {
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
  return core;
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

  const series = SERIES_CONNECTIONS[job.videoNumber];
  const crossLinkSuffix = series ? `\n\n👉 ${series.pinnedCrossLink}` : "";

  if (lower.includes("wireless charg")) {
    questionText = `Builds on our Wi-Fi & Power Bank Shorts! Have you noticed wireless chargers get warmer than cables—can you guess why? 👇${crossLinkSuffix}`;
    pollText = `Which do you reach for every night: a fast USB-C cable or a wireless charging pad? Reply CABLE or WIRELESS! 👇`;
  } else if (lower.includes("charger brick")) {
    questionText = `Did you expect those 4 tiny rectifier diodes and a transformer inside a phone charger brick? What device should we open up next? 👇${crossLinkSuffix}`;
    pollText = `Have you ever felt a cheap phone charger overheat? Check our Electronics Heat Short on the channel & drop your thoughts! 👇`;
  } else if (lower.includes("led") || lower.includes("resistor")) {
    questionText = `Quick question: Have you ever wired an LED straight to a battery without a resistor and watched it pop? Drop what happened below! 👇${crossLinkSuffix}`;
    pollText = `Which resistor value do you grab most for a 5V LED: 220Ω, 330Ω, or 1kΩ? Reply with your pick! 👇`;
  } else if (lower.includes("diode")) {
    questionText = `Diodes act like one-way valves in circuits—including 4 inside every phone charger brick! Where have you spotted one? 👇${crossLinkSuffix}`;
    pollText = `Quick poll: Did you know the silver stripe on a diode marks the cathode (negative exit side)? Reply YES or NEW TO ME! 👇`;
  } else if (lower.includes("relay")) {
    questionText = `Relays let tiny 5V signals switch dangerous high power with one click. Want to see how transistors do this with zero moving parts next? 👇${crossLinkSuffix}`;
    pollText = `Where have you heard a relay click before: a car turn signal, smart plug, or microwave? Drop your guess! 👇`;
  } else if (lower.includes("capacitor")) {
    questionText = `Capacitors store and dump charge in milliseconds. Which device needs that burst most: camera flashes, audio filters, or power supplies? 👇${crossLinkSuffix}`;
    pollText = `Honest check: did you know a capacitor blocks steady DC while letting rapid AC signals pass? Reply YES or NO! 👇`;
  } else if (
    lower.includes("voltage") ||
    lower.includes("current") ||
    lower.includes("resistance")
  ) {
    questionText = `Ohm's Law check: What actually heats up and melts a wire when it spikes too high—voltage (pressure) or current (flow)? Drop your answer! 👇${crossLinkSuffix}`;
    pollText = `Which analogy clicked faster for you: water pressure vs. flow, or wire thickness? Reply below! 👇`;
  } else if (lower.includes("transistor")) {
    questionText = `Tiny transistors switch billions of times a second inside your phone. What's the first DIY circuit you'd build using one? 👇${crossLinkSuffix}`;
    pollText = `Quick poll: Have you wired a transistor as a switch or amplifier yet? Reply YES or NOT YET! 👇`;
  } else if (lower.includes("battery") || lower.includes("solar")) {
    questionText = `Series adds voltage, parallel doubles runtime—which setup would you wire for a DIY power pack? 👇${crossLinkSuffix}`;
    pollText = `Quick Part-2 check: Would you wire two 3.7V cells in Series (7.4V) or Parallel (double runtime) for your next project? 👇`;
  } else {
    questionText = `Did this breakdown of "${cleanTopic}" click in under a minute? Drop the everyday tech you want explained next! 👇${crossLinkSuffix}`;
    pollText = `Honest check: did you already know the real physics behind "${cleanTopic}" before watching? Reply YES or LEARNED IT TODAY! 👇`;
  }

  const cheatsheetText = `📌 Quick Recap (${cleanTopic}):\n${coreSummary}${crossLinkSuffix}\n\nSubscribe to JAVIExplains for the next part in this series! ⚡`;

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
 * Generate 2026 search-optimized social metadata (Title, Description, First Comments, Hashtags)
 * using top-searched STEM/Electronics/How-Things-Work keywords and 3-layer Shorts tags.
 */
export function generateVideoSocialMetadata(
  job: ShortsVideoJob,
  liveVidIq?: VidIqLiveSeoData | null
): VideoSocialMetadata {
  const cleanTopic = job.topic.replace(/\s+/g, " ").trim();
  const numPad = String(job.videoNumber).padStart(2, "0");
  const lower = (cleanTopic + " " + job.description).toLowerCase();
  const curated = CURATED_SHORTS_SEO[job.videoNumber];
  const hasLiveVidIq = Boolean(
    liveVidIq && liveVidIq.videoNumber === job.videoNumber
  );

  // 1. High-CTR Search Title (strictly <= 56 chars so mobile never truncates; no #Shorts spam in title)
  const title =
    hasLiveVidIq && liveVidIq?.title?.trim()
      ? liveVidIq.title.trim()
      : curated
      ? curated.title
      : buildSeoShortsTitle(cleanTopic);

  // 2. Layered Most-Searched Hashtags (3 strong classifier tags first + broad discovery tags, 5 total)
  let combinedTags: string[];
  if (hasLiveVidIq && liveVidIq?.hashtags && liveVidIq.hashtags.length > 0) {
    combinedTags = Array.from(
      new Set(
        liveVidIq.hashtags
          .map((t) => `#${t.trim().toLowerCase().replace(/^#+/, "").replace(/[^a-z0-9]/g, "")}`)
          .filter((t) => t.length > 2)
      )
    ).slice(0, 5);
  } else if (curated) {
    combinedTags = [...curated.hashtags];
  } else {
    const topicTags: string[] = [];
    if (lower.includes("led") || lower.includes("resistor")) {
      topicTags.push("#electronics", "#electricalengineering", "#diy");
    } else if (lower.includes("capacitor") || lower.includes("circuit")) {
      topicTags.push("#electronics", "#circuit", "#electricalengineering");
    } else if (lower.includes("diode") || lower.includes("transistor")) {
      topicTags.push("#electronics", "#engineering", "#technology");
    } else if (lower.includes("voltage") || lower.includes("current") || lower.includes("resistance")) {
      topicTags.push("#electricalengineering", "#physics", "#electronics");
    } else if (lower.includes("battery") || lower.includes("solar")) {
      topicTags.push("#science", "#engineering", "#technology");
    } else if (lower.includes("ai") || lower.includes("computer") || lower.includes("qr")) {
      topicTags.push("#ai", "#technology", "#computerscience");
    } else if (lower.includes("robot") || lower.includes("sensor") || lower.includes("motor")) {
      topicTags.push("#engineering", "#robotics", "#physics");
    } else {
      topicTags.push("#science", "#physics", "#engineering");
    }
    combinedTags = Array.from(
      new Set([...topicTags, "#howthingswork", "#shorts"])
    ).slice(0, 5);
  }
  const hashtagsString = combinedTags.join(" ");

  // 3. Search-Indexed First-2-Lines Description (natural search intent phrases + clean hashtags at bottom)
  const hookLead =
    job.hookSummary && job.hookSummary.trim().length > 20
      ? job.hookSummary.trim()
      : null;

  const searchLead =
    hasLiveVidIq && liveVidIq?.searchLead?.trim()
      ? liveVidIq.searchLead.trim()
      : curated
      ? curated.searchLead
      : `${title}: ${job.description.trim()}`;

  const keywordsLine =
    hasLiveVidIq && liveVidIq?.keywordsLine?.trim()
      ? liveVidIq.keywordsLine.trim()
      : curated
      ? curated.keywordsLine
      : `Topics covered: ${cleanTopic}, how things work, everyday physics, and electronics for beginners.`;

  const descriptionLines: string[] = [
    searchLead,
    ...(hookLead && hookLead !== searchLead ? ["", hookLead] : []),
    "",
    keywordsLine,
    "",
    hashtagsString,
  ];

  const description = descriptionLines.join("\n");
  const trendingKeywords =
    hasLiveVidIq && Array.isArray(liveVidIq?.trendingKeywords)
      ? liveVidIq.trendingKeywords
      : [];

  // 4. First Comments to pin right after publishing to boost engagement signals
  const firstComments = buildFirstComments(job, cleanTopic, numPad, lower);
  const pinnedFirstComment = firstComments[0]?.text || "";

  // 5. Formatted All-in-One Upload Pack ready to paste into YouTube Studio / TikTok / Reels
  const tagsSection =
    trendingKeywords.length > 0
      ? `\n[VIDIQ KEYWORDS]\n${trendingKeywords.join(", ")}\n`
      : "";
  const formattedUploadPack = `[TITLE]
${title}

[DESCRIPTION]
${description}
${tagsSection}
[FIRST PINNED COMMENT]
${pinnedFirstComment}
`;

  return {
    title,
    description,
    hashtags: combinedTags,
    hashtagsString,
    trendingKeywords,
    searchInsight:
      hasLiveVidIq && liveVidIq?.searchInsight ? liveVidIq.searchInsight : null,
    sources: hasLiveVidIq && Array.isArray(liveVidIq?.sources) ? liveVidIq.sources : [],
    isLiveVidIq: hasLiveVidIq,
    fetchedAt: hasLiveVidIq && liveVidIq?.fetchedAt ? liveVidIq.fetchedAt : null,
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
