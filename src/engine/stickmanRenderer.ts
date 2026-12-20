import {
  DEFAULT_CHARACTERS,
  VISUAL_STYLE_META,
  resolveCompanionCharacter,
} from "../data/defaults";
import type {
  CaptionCue,
  CaptionStyle,
  CharacterAction,
  CharacterEmotion,
  Project,
  Scene,
  StickmanCharacter,
} from "../types/studio";

interface SceneTimelineEntry {
  scene: Scene;
  startSec: number;
  endSec: number;
  durationSec: number;
}

const sceneImageCache = new Map<
  string,
  { status: "loading" | "ready" | "error"; img: HTMLImageElement }
>();

const imageReadyListeners = new Set<() => void>();

export function registerImageReadyListener(listener: () => void): () => void {
  imageReadyListeners.add(listener);
  return () => {
    imageReadyListeners.delete(listener);
  };
}

export function getOrLoadSceneImage(
  url: string,
  onReady?: () => void
): HTMLImageElement | null {
  if (!url || typeof Image === "undefined") return null;
  const cached = sceneImageCache.get(url);
  if (cached) {
    return cached.status === "ready" ? cached.img : null;
  }

  const img = new Image();
  const entry: { status: "loading" | "ready" | "error"; img: HTMLImageElement } = {
    status: "loading",
    img,
  };
  sceneImageCache.set(url, entry);

  img.onload = () => {
    entry.status = "ready";
    onReady?.();
    for (const listener of imageReadyListeners) {
      listener();
    }
  };
  img.onerror = () => {
    entry.status = "error";
  };
  img.src = url;
  return null;
}

export async function preloadProjectImages(project: Project): Promise<void> {
  if (typeof Image === "undefined") return;
  const urls = Array.from(
    new Set(
      project.scenes
        .map((s) => s.imageUrl)
        .filter((u): u is string => Boolean(u))
    )
  );
  if (urls.length === 0) return;

  await Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const existing = sceneImageCache.get(url);
          if (existing?.status === "ready" || existing?.status === "error") {
            resolve();
            return;
          }
          const img = existing?.img || new Image();
          const entry = existing || {
            status: "loading" as const,
            img,
          };
          sceneImageCache.set(url, entry);
          const done = (ok: boolean) => {
            entry.status = ok ? "ready" : "error";
            resolve();
          };
          img.addEventListener("load", () => done(true), { once: true });
          img.addEventListener("error", () => done(false), { once: true });
          if (!existing) {
            img.src = url;
          } else if (img.complete) {
            done(img.naturalWidth > 0);
          }
          setTimeout(resolve, 6000);
        })
    )
  );
}

export function buildSceneTimeline(scenes: Scene[]): SceneTimelineEntry[] {
  let cursor = 0;
  return scenes.map((scene) => {
    const dur = Math.max(1, scene.audioDurationSec || scene.durationSec);
    const entry = {
      scene,
      startSec: cursor,
      endSec: cursor + dur,
      durationSec: dur,
    };
    cursor += dur;
    return entry;
  });
}

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

function easeInOutSine(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * clamped) - 1) / 2;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function sampleSpeechLevel(scene: Scene, localTime: number): number {
  if (scene.speechEnvelope && scene.speechEnvelope.length > 0) {
    const pos = localTime * 20;
    const idx = Math.floor(pos);
    if (idx < 0) return 0;
    if (idx >= scene.speechEnvelope.length) return 0;
    const frac = pos - idx;
    const a = scene.speechEnvelope[idx] || 0;
    const b = scene.speechEnvelope[Math.min(scene.speechEnvelope.length - 1, idx + 1)] || a;
    return a + (b - a) * frac;
  }
  if (!scene.narration.trim()) return 0;
  // Smooth conversational cadence fallback when unvoiced
  const burst = Math.max(0, Math.sin(localTime * 11) * 0.6 + Math.sin(localTime * 4.3) * 0.4);
  return burst * 0.65;
}

function drawClassicStickHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  gesture: "point" | "open" | "fist" | "relaxed",
  inkColor: string,
  lw: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.strokeStyle = inkColor;
  ctx.fillStyle = inkColor;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (gesture === "point") {
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(2.6, lw * 0.72);
    ctx.beginPath();
    ctx.moveTo(1.5, -0.5);
    ctx.lineTo(10.5, -0.5);
    ctx.stroke();
  } else if (gesture === "fist") {
    ctx.beginPath();
    ctx.arc(0, 0, 4.3, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Classic curved C-shaped hand loop matching Javi's original stickman hand
    ctx.lineWidth = Math.max(3.0, lw * 0.85);
    ctx.beginPath();
    ctx.arc(1.5, 0, 5.2, -Math.PI * 0.78, Math.PI * 0.68);
    ctx.stroke();
  }
  ctx.restore();
}

function drawClassicHair(
  ctx: CanvasRenderingContext2D,
  char: StickmanCharacter,
  headR: number,
  inkColor: string
) {
  ctx.save();
  ctx.fillStyle = inkColor;
  ctx.strokeStyle = inkColor;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (char.id === "char-javi") {
    // Iconic 3 sleek curved black tufts matching original Javi stickman
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-6, -headR + 1);
    ctx.quadraticCurveTo(-1, -headR - 8, 7, -headR - 5);
    ctx.moveTo(-1, -headR);
    ctx.quadraticCurveTo(3, -headR - 11, 11, -headR - 7);
    ctx.moveTo(5, -headR + 2);
    ctx.quadraticCurveTo(9, -headR - 6, 15, -headR - 2);
    ctx.stroke();
  } else if (char.hair === "spiky") {
    ctx.beginPath();
    ctx.moveTo(-14, -headR + 5);
    ctx.lineTo(-9, -headR - 9);
    ctx.lineTo(-2, -headR + 1);
    ctx.lineTo(4, -headR - 11);
    ctx.lineTo(10, -headR + 1);
    ctx.lineTo(15, -headR - 7);
    ctx.lineTo(17, -headR + 6);
    ctx.quadraticCurveTo(0, -headR + 2, -14, -headR + 5);
    ctx.closePath();
    ctx.fill();
  } else if (char.hair === "neat") {
    ctx.beginPath();
    ctx.moveTo(-21, -7);
    ctx.quadraticCurveTo(-18, -headR - 3, 2, -headR - 3);
    ctx.quadraticCurveTo(20, -headR - 2, 21, -7);
    ctx.quadraticCurveTo(8, -16, -21, -7);
    ctx.closePath();
    ctx.fill();
  } else if (char.hair === "ponytail") {
    ctx.beginPath();
    ctx.moveTo(-19, -7);
    ctx.quadraticCurveTo(-34, -4, -31, 14);
    ctx.quadraticCurveTo(-26, 15, -24, 9);
    ctx.quadraticCurveTo(-25, 0, -17, -2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-21, -6);
    ctx.quadraticCurveTo(-17, -headR - 3, 2, -headR - 3);
    ctx.quadraticCurveTo(19, -headR - 2, 21, -6);
    ctx.quadraticCurveTo(5, -17, -21, -6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = char.accentColor || "#0F766E";
    ctx.beginPath();
    ctx.arc(-20, -5, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (char.hair === "curly") {
    for (let a = -16; a <= 16; a += 8) {
      const cy = -headR + 2 + Math.abs(a) * 0.2;
      ctx.beginPath();
      ctx.arc(a, cy, 6.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawStickman(
  ctx: CanvasRenderingContext2D,
  char: StickmanCharacter,
  x: number,
  y: number,
  scale: number,
  action: CharacterAction,
  emotion: CharacterEmotion,
  localTime: number,
  speechLevel: number,
  isPortrait: boolean,
  isSpeaking = true
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const inkColor = char.strokeColor || "#0F172A";
  const accentColor = char.accentColor || "#22C55E";
  const lw = Math.max(3.6, char.lineWidth || 4.5);
  const isJavi = char.id === "char-javi";

  const breathe = Math.sin(localTime * 2.3) * 1.3;
  const bob =
    action === "walking"
      ? Math.abs(Math.sin(localTime * 8)) * -7.5
      : action === "celebrating"
      ? Math.abs(Math.sin(localTime * 6)) * -10
      : action === "shocked"
      ? Math.sin(localTime * 26) * 2.5
      : breathe;

  const walkSwing = action === "walking" ? Math.sin(localTime * 8) * 22 : 0;
  const gestureWave = Math.sin(localTime * 5.2);
  const headTilt =
    action === "thinking"
      ? -0.06
      : speechLevel > 0.15
      ? Math.sin(localTime * 4.5) * 0.032
      : Math.sin(localTime * 1.7) * 0.015;

  // 1. Simple clean floor shadow
  ctx.fillStyle = "rgba(15, 23, 42, 0.08)";
  ctx.beginPath();
  ctx.ellipse(0, 75, 28, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Classic Clean Stick Legs & Simple Rounded Oval Feet
  const hipY = 14 + bob;
  const leftFootX = action === "walking" ? -12 + walkSwing : -11.5;
  const rightFootX = action === "walking" ? 12 - walkSwing : 11.5;
  const leftFootLift = action === "walking" ? Math.max(0, Math.sin(localTime * 8)) * 6 : 0;
  const rightFootLift = action === "walking" ? Math.max(0, -Math.sin(localTime * 8)) * 6 : 0;
  const leftKneeX = leftFootX * 0.65 - 1;
  const rightKneeX = rightFootX * 0.65 + 1;

  ctx.strokeStyle = inkColor;
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.beginPath();
  ctx.moveTo(-6.5, hipY - 2);
  ctx.lineTo(leftKneeX, hipY + 28);
  ctx.lineTo(leftFootX, 68 - leftFootLift);
  ctx.moveTo(6.5, hipY - 2);
  ctx.lineTo(rightKneeX, hipY + 28);
  ctx.lineTo(rightFootX, 68 - rightFootLift);
  ctx.stroke();

  ctx.fillStyle = inkColor;
  ctx.beginPath();
  ctx.ellipse(leftFootX - 6, 70 - leftFootLift, 9.5, 3.8, 0, 0, Math.PI * 2);
  ctx.ellipse(rightFootX + 6, 70 - rightFootLift, 9.5, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3. Sleek Classic 2D Stickman Torso (smooth tapered curved silhouette, never square/boxy)
  const shoulderY = -36 + bob;
  const shirtColor = char.clothingColor || "#FFFFFF";
  const armAnchorX = char.clothing === "none" ? 0 : 12.5;
  const armAnchorY = char.clothing === "none" ? shoulderY + 7 : shoulderY + 11;

  if (char.clothing === "none") {
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(0, shoulderY);
    ctx.lineTo(0, hipY);
    ctx.stroke();
  } else {
    ctx.save();
    const isLabCoat = char.clothing === "lab_coat";
    const isHoodie = char.clothing === "hoodie";
    const isTshirt = char.clothing === "tshirt";
    const baseFill = isLabCoat ? "#FFFFFF" : shirtColor;
    const hemY = isLabCoat ? hipY + 6 : hipY;

    // Smooth curved bell-like stickman shirt outline (no boxy corners or sleeves)
    ctx.fillStyle = baseFill;
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = lw * 0.92;
    ctx.lineJoin = "round";

    ctx.beginPath();
    ctx.moveTo(-10, shoulderY + 2);
    ctx.quadraticCurveTo(0, shoulderY - 1, 10, shoulderY + 2);
    ctx.quadraticCurveTo(16.5, shoulderY + 24, 15.5, hemY - 2);
    ctx.quadraticCurveTo(0, hemY + 4, -15.5, hemY - 2);
    ctx.quadraticCurveTo(-16.5, shoulderY + 24, -10, shoulderY + 2);
    ctx.closePath();
    ctx.fill();

    // Subtle 2D flat cel highlight on white shirts matching original Javi illustration
    if (baseFill.toUpperCase() === "#FFFFFF") {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "rgba(148, 163, 184, 0.24)";
      ctx.beginPath();
      ctx.moveTo(6, shoulderY);
      ctx.quadraticCurveTo(17, shoulderY + 24, 16, hemY + 4);
      ctx.lineTo(-16, hemY + 4);
      ctx.lineTo(-16, hemY - 6);
      ctx.quadraticCurveTo(6, hemY - 5, 6, shoulderY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.stroke();

    if (isHoodie) {
      // Minimalist hoodie collar curve & drawstrings
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(-4, shoulderY + 5);
      ctx.lineTo(-4.5, shoulderY + 19);
      ctx.moveTo(4, shoulderY + 5);
      ctx.lineTo(4.5, shoulderY + 19);
      ctx.stroke();
    } else if (isTshirt) {
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, shoulderY + 2, 6.5, 0.2, Math.PI - 0.2);
      ctx.stroke();
    } else if (isLabCoat) {
      // Inner teal V-neck + coat lapel line
      ctx.fillStyle = shirtColor !== "#FFFFFF" ? shirtColor : "#0F766E";
      ctx.beginPath();
      ctx.moveTo(-6, shoulderY + 2);
      ctx.lineTo(6, shoulderY + 2);
      ctx.lineTo(0, shoulderY + 17);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = inkColor;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(0, shoulderY + 17);
      ctx.lineTo(0, hemY + 1);
      ctx.stroke();
    } else if (isJavi) {
      // Iconic bold-outlined emerald green tie (#22C55E) matching original Javi avatar
      const tieSway = Math.sin(localTime * 3.2) * 1.0;
      ctx.fillStyle = accentColor;
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = 2.5;
      ctx.lineJoin = "round";

      // Tie blade
      ctx.beginPath();
      ctx.moveTo(-2.5, shoulderY + 10);
      ctx.lineTo(2.5, shoulderY + 10);
      ctx.lineTo(6.2 + tieSway, shoulderY + 28);
      ctx.lineTo(tieSway, shoulderY + 37);
      ctx.lineTo(-6.2 + tieSway, shoulderY + 28);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tie knot
      ctx.beginPath();
      ctx.roundRect(-4.0, shoulderY + 3, 8.0, 7.2, 2.5);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Classic Smooth Curved Stickman Arms (Zero boxy sleeve cuffs!)
  let lElbowX = -22;
  let lElbowY = shoulderY + 22;
  let lHandX = -26;
  let lHandY = shoulderY + 42;
  let lGesture: "point" | "open" | "fist" | "relaxed" = "relaxed";

  let rElbowX = 22;
  let rElbowY = shoulderY + 22;
  let rHandX = 26;
  let rHandY = shoulderY + 42;
  let rGesture: "point" | "open" | "fist" | "relaxed" = "relaxed";

  const speechGesture = Math.sin(localTime * 7.0) * (0.4 + speechLevel * 1.1);

  if (action === "pointing") {
    if (isPortrait) {
      rElbowX = 26;
      rElbowY = shoulderY - 14;
      rHandX = 38;
      rHandY = shoulderY - 44 + speechGesture * 3.5;
    } else {
      rElbowX = 30;
      rElbowY = shoulderY - 2;
      rHandX = 58;
      rHandY = shoulderY - 12 + speechGesture * 3.5;
    }
    rGesture = "point";
    lElbowX = -20;
    lElbowY = shoulderY + 22;
    lHandX = -22;
    lHandY = shoulderY + 38;
    lGesture = "relaxed";
  } else if (action === "explaining") {
    lElbowX = -26;
    lElbowY = shoulderY + 14;
    lHandX = -38;
    lHandY = shoulderY - 2 + speechGesture * 6;
    lGesture = "open";
    rElbowX = 26;
    rElbowY = shoulderY + 14;
    rHandX = 40;
    rHandY = shoulderY - 1 - speechGesture * 6;
    rGesture = "open";
  } else if (action === "thinking") {
    rElbowX = 22;
    rElbowY = shoulderY + 12;
    rHandX = 11;
    rHandY = shoulderY - 12;
    rGesture = "fist";
    lElbowX = -20;
    lElbowY = shoulderY + 23;
    lHandX = -9;
    lHandY = shoulderY + 31;
    lGesture = "relaxed";
  } else if (action === "shocked" || action === "celebrating") {
    lElbowX = -27;
    lElbowY = shoulderY - 6;
    lHandX = -36;
    lHandY = shoulderY - 34 + gestureWave * 5;
    lGesture = "open";
    rElbowX = 27;
    rElbowY = shoulderY - 6;
    rHandX = 36;
    rHandY = shoulderY - 34 - gestureWave * 5;
    rGesture = "open";
  } else if (action === "waving") {
    rElbowX = 29;
    rElbowY = shoulderY - 8;
    rHandX = 42 + Math.sin(localTime * 11) * 11;
    rHandY = shoulderY - 34;
    rGesture = "open";
  } else if (action === "writing_board" || action === "holding_tool") {
    if (isPortrait && action === "writing_board") {
      rElbowX = 26;
      rElbowY = shoulderY - 18;
      rHandX = 38 + Math.sin(localTime * 8) * 10;
      rHandY = shoulderY - 46 + Math.cos(localTime * 6) * 5;
      rGesture = "point";
    } else {
      rElbowX = 30;
      rElbowY = shoulderY + 6;
      rHandX = 48;
      rHandY = shoulderY - 10 + Math.sin(localTime * 7) * 5;
      rGesture = action === "holding_tool" ? "fist" : "point";
    }
  } else if (action === "walking") {
    lHandX = -19 - walkSwing * 0.55;
    lHandY = shoulderY + 39;
    rHandX = 19 + walkSwing * 0.55;
    rHandY = shoulderY + 39;
  }

  ctx.strokeStyle = inkColor;
  ctx.lineWidth = lw * 0.9;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-armAnchorX, armAnchorY);
  ctx.quadraticCurveTo(lElbowX, lElbowY, lHandX, lHandY);
  ctx.moveTo(armAnchorX, armAnchorY);
  ctx.quadraticCurveTo(rElbowX, rElbowY, rHandX, rHandY);
  ctx.stroke();

  drawClassicStickHand(
    ctx,
    lHandX,
    lHandY,
    Math.atan2(lHandY - lElbowY, lHandX - lElbowX),
    lGesture,
    inkColor,
    lw
  );
  drawClassicStickHand(
    ctx,
    rHandX,
    rHandY,
    Math.atan2(rHandY - rElbowY, rHandX - rElbowX),
    rGesture,
    inkColor,
    lw
  );

  // Classic Pointer or Multimeter accessory
  if (char.accessory === "pointer" && (action === "pointing" || action === "writing_board")) {
    ctx.save();
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    const tipX = isPortrait ? rHandX + 18 : rHandX + 32;
    const tipY = isPortrait ? rHandY - 30 : rHandY - 13;
    ctx.beginPath();
    ctx.moveTo(rHandX + 2, rHandY - 2);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (char.accessory === "multimeter" && action === "holding_tool") {
    ctx.save();
    ctx.translate(rHandX, rHandY);
    ctx.fillStyle = "#FACC15";
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.0;
    drawRoundedRect(ctx, -9, -15, 18, 26, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#D1FAE5";
    ctx.fillRect(-6, -12, 12, 7);
    ctx.fillStyle = inkColor;
    ctx.beginPath();
    ctx.arc(0, 3, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. Clean Neck & Crisp Flat White Stickman Head
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = lw * 0.85;
  ctx.beginPath();
  ctx.moveTo(0, shoulderY + 2);
  ctx.lineTo(0, shoulderY - 8);
  ctx.stroke();

  const headY = shoulderY - 29;
  const headR = 25.5;
  ctx.save();
  ctx.translate(0, headY);
  ctx.rotate(headTilt);

  ctx.fillStyle = "#FFFFFF";
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = lw * 0.92;
  ctx.beginPath();
  if (char.headShape === "rounded_square") {
    ctx.roundRect(-headR, -headR, headR * 2, headR * 2, 14);
  } else {
    ctx.arc(0, 0, headR, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  // Crisp 2D Hair
  drawClassicHair(ctx, char, headR, inkColor);

  // Classic Solid Stickman Eyes
  const blinkPhase = (localTime * 0.44) % 1;
  const isBlinking = blinkPhase > 0.962;
  const gazeX =
    action === "pointing" ? 1.1 : action === "thinking" ? -1.0 : Math.sin(localTime * 1.1) * 0.45;
  const gazeY = action === "thinking" ? -0.9 : 0;

  for (const side of [-1, 1]) {
    const ex = side * 7.8 + gazeX;
    const ey = -5.5 + gazeY;

    if (isBlinking) {
      ctx.strokeStyle = inkColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(ex - 4, ey);
      ctx.quadraticCurveTo(ex, ey + 2, ex + 4, ey);
      ctx.stroke();
    } else {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      const rx = char.eyes === "dot" ? 2.8 : 3.2;
      const ry = char.eyes === "dot" ? 3.0 : 4.4;
      ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Clean Glasses (for Maya)
  if (char.eyes === "glasses") {
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.roundRect(-15.5, -11, 12.5, 11, 3);
    ctx.roundRect(3, -11, 12.5, 11, 3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-3, -5.5);
    ctx.lineTo(3, -5.5);
    ctx.stroke();
  }

  // Simple Expressive Eyebrows
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 2.0;
  ctx.lineCap = "round";
  ctx.beginPath();
  if (emotion === "surprised" || emotion === "excited") {
    ctx.moveTo(-13, -13);
    ctx.quadraticCurveTo(-8, -16, -3.5, -13);
    ctx.moveTo(3.5, -13);
    ctx.quadraticCurveTo(8, -16, 13, -13);
  } else if (emotion === "confused" || emotion === "focused") {
    ctx.moveTo(-12.5, -12);
    ctx.quadraticCurveTo(-8, -11, -3.5, -10);
    ctx.moveTo(3.5, -13);
    ctx.quadraticCurveTo(8, -14.5, 12.5, -12);
  } else {
    ctx.moveTo(-12, -11.5);
    ctx.quadraticCurveTo(-8, -13, -4, -11.5);
    ctx.moveTo(4, -11.5);
    ctx.quadraticCurveTo(8, -13, 12, -11.5);
  }
  ctx.stroke();

  // Dynamic Classic Cartoon Lip-Synced Mouth (only active speaker opens mouth)
  const mouthOpen = isSpeaking ? Math.max(0, Math.min(9.0, speechLevel * 9.5)) : 0;
  const mouthY = 8.5;
  ctx.save();
  ctx.strokeStyle = inkColor;
  ctx.lineCap = "round";
  if (mouthOpen > 0.55) {
    const rx = 7.2 + mouthOpen * 0.35;
    const ry = 2.0 + mouthOpen * 0.72;
    ctx.fillStyle = inkColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 1, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 1 - ry * 0.48, rx * 0.72, Math.max(1.2, ry * 0.32), 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (emotion === "surprised") {
    ctx.fillStyle = inkColor;
    ctx.beginPath();
    ctx.ellipse(0, mouthY + 1, 4.2, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (emotion === "happy" || emotion === "excited" || isJavi) {
    // Wide classic Javi cartoon smile matching original avatar
    ctx.fillStyle = "#FFFFFF";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(-12, mouthY - 2);
    ctx.quadraticCurveTo(0, mouthY + 13, 12, mouthY - 2);
    ctx.quadraticCurveTo(0, mouthY + 4.5, -12, mouthY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-6.5, mouthY + 1);
    ctx.quadraticCurveTo(0, mouthY + 3.5, 6.5, mouthY + 1);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore(); // end head

  // Crisp host nameplate below feet + active speaker underline
  ctx.fillStyle = isSpeaking ? inkColor : "rgba(71, 85, 105, 0.72)";
  ctx.font = "700 11px 'JetBrains Mono', monospace";
  ctx.textAlign = "center";
  ctx.fillText(char.name.toUpperCase(), 0, 91);
  if (isSpeaking) {
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-16, 95);
    ctx.lineTo(16, 95);
    ctx.stroke();
  }

  ctx.restore(); // end character
}

function drawResistorSymbol(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  length: number,
  ink: string,
  accent: string,
  label: string
) {
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.beginPath();
  const half = length / 2;
  const zigStart = x - half + 12;
  const zigW = length - 24;
  const peaks = 6;
  ctx.moveTo(x - half, y);
  ctx.lineTo(zigStart, y);
  for (let i = 0; i < peaks; i++) {
    const px = zigStart + ((i + 0.5) / peaks) * zigW;
    const py = y + (i % 2 === 0 ? -12 : 12);
    ctx.lineTo(px, py);
  }
  ctx.lineTo(x + half - 12, y);
  ctx.lineTo(x + half, y);
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.font = "700 18px 'JetBrains Mono', monospace";
  ctx.textAlign = "center";
  ctx.fillText(label, x, y - 22);
  ctx.restore();
}

function drawLedComponent(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  state: "overheat" | "safe",
  localTime: number,
  ink: string
) {
  ctx.save();
  ctx.translate(x, y);

  // Glow aura
  if (state === "safe") {
    const pulse = 0.75 + Math.sin(localTime * 4) * 0.2;
    const grad = ctx.createRadialGradient(0, -10, 6, 0, -10, 56);
    grad.addColorStop(0, `rgba(34, 197, 94, ${0.55 * pulse})`);
    grad.addColorStop(1, "rgba(34, 197, 94, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -10, 56, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const flash = 0.5 + Math.abs(Math.sin(localTime * 14)) * 0.5;
    const grad = ctx.createRadialGradient(0, -10, 6, 0, -10, 62);
    grad.addColorStop(0, `rgba(239, 68, 68, ${0.7 * flash})`);
    grad.addColorStop(1, "rgba(239, 68, 68, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, -10, 62, 0, Math.PI * 2);
    ctx.fill();
  }

  // LED Dome
  ctx.fillStyle = state === "safe" ? "#22C55E" : "#EF4444";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, -14, 22, Math.PI, 0);
  ctx.lineTo(22, 12);
  ctx.lineTo(-22, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Base flange
  ctx.fillStyle = state === "safe" ? "#16A34A" : "#B91C1C";
  ctx.fillRect(-26, 12, 52, 8);
  ctx.strokeRect(-26, 12, 52, 8);

  // Overheat smoke puffs if burning out
  if (state === "overheat") {
    for (let i = 0; i < 3; i++) {
      const puffT = (localTime * 1.4 + i * 0.33) % 1;
      const py = -42 - puffT * 46;
      const px = Math.sin(puffT * 7 + i) * 14;
      ctx.fillStyle = `rgba(100, 116, 139, ${(1 - puffT) * 0.65})`;
      ctx.beginPath();
      ctx.arc(px, py, 8 + puffT * 10, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = ink;
  ctx.font = "700 16px 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(state === "safe" ? "LED (Safe 20mA)" : "LED OVERLOAD!", 0, 42);
  ctx.restore();
}

function drawSceneVisuals(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  style: typeof VISUAL_STYLE_META["minimal_line"],
  localTime: number,
  sceneDur: number,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
) {
  const cx = boxX + boxW / 2;
  const cy = boxY + boxH / 2;
  const progress = Math.min(1, localTime / Math.max(0.5, sceneDur));

  const customImg = scene.imageUrl ? getOrLoadSceneImage(scene.imageUrl) : null;

  if (customImg) {
    const pad = 14;
    const cardX = boxX + pad;
    const cardY = boxY + pad;
    const cardW = boxW - pad * 2;
    const cardH = boxH - pad * 2;
    const enterT = easeOutCubic(Math.min(1, localTime / 0.28));
    const slideOffset = (1 - enterT) * 10;
    const pulseScale = 1 + Math.sin(localTime * 1.4) * 0.01;

    ctx.save();
    ctx.globalAlpha = Math.max(0.15, enterT);
    ctx.translate(0, slideOffset);
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 16);
    ctx.fill();
    ctx.stroke();

    // Clip to rounded stage card and fit realistic component photo or SVG diagram cleanly
    ctx.beginPath();
    ctx.roundRect(cardX + 4, cardY + 4, cardW - 8, cardH - 8, 12);
    ctx.clip();

    const iw = customImg.naturalWidth || 800;
    const ih = customImg.naturalHeight || 500;
    const innerW = cardW - 14;
    const innerH = cardH - 14;
    const fitScale = Math.min(innerW / iw, innerH / ih) * pulseScale;
    const drawW = iw * fitScale;
    const drawH = ih * fitScale;
    ctx.drawImage(
      customImg,
      cx - drawW / 2,
      cy - drawH / 2,
      drawW,
      drawH
    );
    ctx.restore();
  } else if (scene.visualType === "circuit_direct_led") {
    // 5V Battery on left, LED on right, direct wires with fast red overload pulses
    const leftX = boxX + boxW * 0.2;
    const rightX = boxX + boxW * 0.78;
    const topY = boxY + boxH * 0.32;
    const botY = boxY + boxH * 0.74;

    ctx.strokeStyle = "#EF4444";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(leftX, topY);
    ctx.lineTo(rightX, topY);
    ctx.lineTo(rightX, cy - 10);
    ctx.moveTo(rightX, cy + 20);
    ctx.lineTo(rightX, botY);
    ctx.lineTo(leftX, botY);
    ctx.lineTo(leftX, topY);
    ctx.stroke();

    // Fast red overload current dots
    for (let i = 0; i < 6; i++) {
      const p = ((localTime * 1.4 + i / 6) % 1);
      const px = leftX + p * (rightX - leftX);
      ctx.fillStyle = "#DC2626";
      ctx.beginPath();
      ctx.arc(px, topY, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Battery symbol on left
    ctx.fillStyle = style.surface;
    ctx.strokeStyle = style.ink;
    ctx.lineWidth = 3.5;
    drawRoundedRect(ctx, leftX - 42, cy - 36, 84, 72, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = style.ink;
    ctx.font = "700 20px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText("5V DC", leftX, cy + 6);

    drawLedComponent(ctx, rightX, cy, "overheat", localTime, style.ink);

    // Warning callout pill inside diagram
    ctx.fillStyle = "#FEE2E2";
    ctx.strokeStyle = "#EF4444";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, cx - 125, topY - 46, 250, 34, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#991B1B";
    ctx.font = "700 15px 'JetBrains Mono', monospace";
    ctx.fillText("NO RESISTOR: 200+ mA!", cx, topY - 24);
  } else if (scene.visualType === "circuit_series_resistor") {
    // Accurate series loop: Battery -> 220Ω Resistor (TOP SERIES) -> LED (RIGHT) -> Ground return
    const leftX = boxX + boxW * 0.18;
    const rightX = boxX + boxW * 0.8;
    const topY = boxY + boxH * 0.3;
    const botY = boxY + boxH * 0.74;
    const resX = (leftX + rightX) / 2;

    ctx.strokeStyle = style.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(leftX, topY);
    ctx.lineTo(resX - 58, topY);
    ctx.moveTo(resX + 58, topY);
    ctx.lineTo(rightX, topY);
    ctx.lineTo(rightX, cy - 10);
    ctx.moveTo(rightX, cy + 20);
    ctx.lineTo(rightX, botY);
    ctx.lineTo(leftX, botY);
    ctx.lineTo(leftX, topY);
    ctx.stroke();

    // Smooth controlled green electron particles along loop
    for (let i = 0; i < 6; i++) {
      const p = (localTime * 0.5 + i / 6) % 1;
      const px = leftX + p * (rightX - leftX);
      ctx.fillStyle = "#16A34A";
      ctx.beginPath();
      ctx.arc(px, botY, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Battery
    ctx.fillStyle = style.surface;
    ctx.strokeStyle = style.ink;
    ctx.lineWidth = 3.5;
    drawRoundedRect(ctx, leftX - 42, cy - 36, 84, 72, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = style.ink;
    ctx.font = "700 20px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText("5V DC", leftX, cy + 6);

    // Resistor strictly IN SERIES on top wire, highlighted during explanation midpoint
    if (progress >= 0.2 && progress <= 0.85) {
      ctx.save();
      ctx.strokeStyle = "rgba(37, 99, 235, 0.28)";
      ctx.lineWidth = 5;
      drawRoundedRect(ctx, resX - 66, topY - 40, 132, 66, 12);
      ctx.stroke();
      ctx.restore();
    }
    drawResistorSymbol(ctx, resX, topY, 116, style.ink, style.accent, "220Ω Series");

    // Protected LED
    drawLedComponent(ctx, rightX, cy, "safe", localTime, style.ink);
  } else if (scene.visualType === "water_pipe_analogy") {
    const pipeY = cy - 10;
    const pipeLeft = boxX + 40;
    const pipeRight = boxX + boxW - 40;
    const chokeX = cx;

    // Pipe walls narrowing in the center
    ctx.fillStyle = "#DBEAFE";
    ctx.strokeStyle = style.ink;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(pipeLeft, pipeY - 46);
    ctx.lineTo(chokeX - 65, pipeY - 46);
    ctx.lineTo(chokeX - 35, pipeY - 16);
    ctx.lineTo(chokeX + 35, pipeY - 16);
    ctx.lineTo(chokeX + 65, pipeY - 46);
    ctx.lineTo(pipeRight, pipeY - 46);
    ctx.lineTo(pipeRight, pipeY + 46);
    ctx.lineTo(chokeX + 65, pipeY + 46);
    ctx.lineTo(chokeX + 35, pipeY + 16);
    ctx.lineTo(chokeX - 35, pipeY + 16);
    ctx.lineTo(chokeX - 65, pipeY + 46);
    ctx.lineTo(pipeLeft, pipeY + 46);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Animated water droplets
    for (let i = 0; i < 8; i++) {
      const p = (localTime * 0.45 + i / 8) % 1;
      const dx = pipeLeft + 18 + p * (pipeRight - pipeLeft - 36);
      const isNarrow = Math.abs(dx - chokeX) < 50;
      const r = isNarrow ? 5 : 9;
      ctx.fillStyle = "#2563EB";
      ctx.beginPath();
      ctx.arc(dx, pipeY + (isNarrow ? 0 : Math.sin(i * 2) * 14), r, 0, Math.PI * 2);
      ctx.fill();
    }

    const leftLabel = scene.diagramLabels[0] || "High Pressure";
    const midLabel = scene.diagramLabels[1] || "Restriction";
    const rightLabel = scene.diagramLabels[2] || "Controlled Flow";

    ctx.fillStyle = style.ink;
    ctx.font = "700 17px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(leftLabel, pipeLeft + 80, pipeY - 64, 150);
    ctx.fillStyle = style.accent;
    ctx.fillText(midLabel, chokeX, pipeY - 38, 160);
    ctx.fillStyle = style.ink;
    ctx.fillText(rightLabel, pipeRight - 85, pipeY - 64, 150);
  } else if (scene.visualType === "formula_board") {
    // Whiteboard card with progressive reveal of labels
    ctx.fillStyle = style.surface;
    ctx.strokeStyle = style.ink;
    ctx.lineWidth = 3.5;
    drawRoundedRect(ctx, boxX + 24, boxY + 24, boxW - 48, boxH - 48, 16);
    ctx.fill();
    ctx.stroke();

    const labels = scene.diagramLabels.length
      ? scene.diagramLabels
      : [scene.headline || scene.title];

    labels.forEach((line, idx) => {
      const revealAt = idx / Math.max(1, labels.length);
      if (progress < revealAt * 0.65) return;
      const ly = boxY + 90 + idx * 62;
      ctx.fillStyle = idx === 0 ? style.accent : style.ink;
      ctx.font =
        idx === 0
          ? "700 24px 'JetBrains Mono', monospace"
          : "600 20px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(line, cx, ly, boxW - 84);
    });
  } else if (scene.visualType === "comparison_split") {
    const halfW = (boxW - 48) / 2;
    const focusLeft = progress < 0.48;
    const labels = scene.diagramLabels || [];
    const isLedDefaults =
      labels.length === 0 ||
      labels.some((l) => /20\s*mA|Unrestricted Spike|Thermal Damage/i.test(l));

    const leftTitle = isLedDefaults
      ? "Without Resistor"
      : labels[0] || "Before / Risk";
    const leftValue = isLedDefaults ? "200+ mA" : labels[1] || "Problem";
    const leftSub = isLedDefaults ? "LED Burns Out" : labels[2] || "";

    const rightTitle = isLedDefaults
      ? "With Resistor"
      : labels.length >= 6
      ? labels[3]
      : labels[2] || "After / Solution";
    const rightValue = isLedDefaults
      ? "20 mA"
      : labels.length >= 6
      ? labels[4]
      : labels[3] || "Improved";
    const rightSub = isLedDefaults
      ? "Steady & Protected"
      : labels.length >= 6
      ? labels[5]
      : labels[4] || "";

    // Left (Before / Caution)
    ctx.fillStyle = "#FEF2F2";
    ctx.strokeStyle = "#EF4444";
    ctx.lineWidth = focusLeft ? 4.5 : 2.5;
    drawRoundedRect(ctx, boxX + 16, boxY + 26, halfW, boxH - 52, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#B91C1C";
    ctx.font = "700 19px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(leftTitle, boxX + 16 + halfW / 2, boxY + 72, halfW - 20);
    ctx.font = "700 28px 'JetBrains Mono', monospace";
    ctx.fillText(leftValue, boxX + 16 + halfW / 2, cy + 8, halfW - 20);
    if (leftSub) {
      ctx.font = "600 16px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(leftSub, boxX + 16 + halfW / 2, cy + 48, halfW - 20);
    }

    // Right (After / Better)
    const rightStart = boxX + 32 + halfW;
    ctx.fillStyle = "#F0FDF4";
    ctx.strokeStyle = "#16A34A";
    ctx.lineWidth = !focusLeft ? 4.5 : 2.5;
    drawRoundedRect(ctx, rightStart, boxY + 26, halfW, boxH - 52, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#15803D";
    ctx.font = "700 19px 'Plus Jakarta Sans', sans-serif";
    ctx.fillText(rightTitle, rightStart + halfW / 2, boxY + 72, halfW - 20);
    ctx.font = "700 28px 'JetBrains Mono', monospace";
    ctx.fillText(rightValue, rightStart + halfW / 2, cy + 8, halfW - 20);
    if (rightSub) {
      ctx.font = "600 16px 'Plus Jakarta Sans', sans-serif";
      ctx.fillText(rightSub, rightStart + halfW / 2, cy + 48, halfW - 20);
    }
  } else {
    // custom_illustration fallback / diagram_flow / character_scene / cta_card: dynamic technical schematic node graph
    const labels = scene.diagramLabels.length
      ? scene.diagramLabels
      : [scene.headline || scene.title, scene.visualMetaphor || "Core System", "Output Ready"];
    
    // Draw outer technical container card
    ctx.fillStyle = style.surface;
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, boxX + 24, boxY + 24, boxW - 48, boxH - 48, 16);
    ctx.fill();
    ctx.stroke();

    // Central pulsing core node
    const coreR = 48;
    ctx.save();
    ctx.fillStyle = style.accent;
    ctx.globalAlpha = 0.15;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR + Math.sin(localTime * 4) * 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = style.surface;
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = style.ink;
    ctx.font = "700 16px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CORE", cx, cy - 6);
    ctx.font = "600 12px 'Plus Jakarta Sans', sans-serif";
    ctx.fillStyle = style.accent;
    ctx.fillText("SYSTEM", cx, cy + 14);
    ctx.textBaseline = "alphabetic";

    // Orbiting nodes connected by lines
    const count = Math.min(3, labels.length);
    const orbitR = Math.min(boxW, boxH) * 0.32;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2 + localTime * 0.2;
      const nx = cx + Math.cos(angle) * orbitR;
      const ny = cy + Math.sin(angle) * orbitR * 0.65;

      // Connection line to core
      ctx.strokeStyle = style.ink;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      ctx.setLineDash([]);

      // Node badge
      ctx.fillStyle = style.surface;
      ctx.strokeStyle = style.ink;
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, nx - 65, ny - 22, 130, 44, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = style.ink;
      ctx.font = "700 13px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(labels[i].slice(0, 22), nx, ny + 4, 120);
    }
    ctx.restore();
  }
}

function drawCaptionOverlay(
  ctx: CanvasRenderingContext2D,
  cue: CaptionCue | undefined,
  captionStyle: Project["captionStyle"],
  timeSec: number,
  width: number,
  height: number
) {
  if (!cue || !cue.text.trim()) return;

  const isPortrait = height > width;
  const fontSize = isPortrait
    ? Math.round(width * 0.05)
    : Math.round(height * 0.048);
  // Keep 9:16 mobile captions large, high-contrast, centered away from edges & above bottom 24% UI chrome
  const yCenter = isPortrait ? height * 0.742 : height * 0.88;
  const maxWidth = isPortrait ? width * 0.72 : width * 0.84;

  ctx.save();
  ctx.font = `700 ${fontSize}px 'Outfit', 'Plus Jakarta Sans', sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  // Simple 2-line wrap if text is wide
  const words = cue.text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  const lineHeight = fontSize * 1.28;
  const totalH = lines.length * lineHeight;
  const boxPadX = 28;
  const boxPadY = 16;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));

  if (captionStyle === "bold_educational" || captionStyle === "word_highlight") {
    ctx.fillStyle = "rgba(15, 23, 42, 0.94)";
    drawRoundedRect(
      ctx,
      width / 2 - widest / 2 - boxPadX,
      yCenter - totalH / 2 - boxPadY,
      widest + boxPadX * 2,
      totalH + boxPadY * 2,
      16
    );
    ctx.fill();
  }

  const cueProg = Math.max(
    0,
    Math.min(1, (timeSec - cue.startSec) / Math.max(0.1, cue.endSec - cue.startSec))
  );
  const activeWordIdx = Math.floor(cueProg * words.length);
  let globalWordIdx = 0;

  lines.forEach((line, lineIdx) => {
    const ly = yCenter - totalH / 2 + lineHeight * (lineIdx + 0.5);
    if (captionStyle === "word_highlight") {
      const lineWords = line.split(/\s+/);
      const totalLineW = ctx.measureText(line).width;
      let wx = width / 2 - totalLineW / 2;
      ctx.textAlign = "left";
      for (const lw of lineWords) {
        const isHighlighted = globalWordIdx <= activeWordIdx;
        ctx.fillStyle = isHighlighted ? "#FACC15" : "#FFFFFF";
        ctx.fillText(lw, wx, ly);
        wx += ctx.measureText(lw + " ").width;
        globalWordIdx++;
      }
      ctx.textAlign = "center";
    } else {
      if (captionStyle === "outlined" || captionStyle === "minimal_white") {
        ctx.lineWidth = 6;
        ctx.strokeStyle = "rgba(15, 23, 42, 0.92)";
        ctx.strokeText(line, width / 2, ly);
      }
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(line, width / 2, ly);
    }
  });

  ctx.restore();
}

export function renderProjectFrame(
  ctx: CanvasRenderingContext2D,
  project: Project,
  character: StickmanCharacter,
  timeSec: number,
  width: number,
  height: number,
  companionCharacter?: StickmanCharacter
): void {
  const style =
    VISUAL_STYLE_META[project.visualStyle] || VISUAL_STYLE_META.minimal_line;
  const companion =
    companionCharacter ||
    resolveCompanionCharacter(DEFAULT_CHARACTERS, character.id, project.companionId);

  const timeline = buildSceneTimeline(project.scenes);
  if (timeline.length === 0) {
    ctx.fillStyle = style.bg;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const totalDur = timeline[timeline.length - 1].endSec;
  const clampedTime = Math.max(0, Math.min(totalDur - 0.001, timeSec));
  const currentEntry =
    timeline.find(
      (item) => clampedTime >= item.startSec && clampedTime < item.endSec
    ) || timeline[timeline.length - 1];

  const { scene, startSec, durationSec } = currentEntry;
  const localTime = Math.max(0, clampedTime - startSec);
  const localProgress = Math.min(1, localTime / Math.max(0.2, durationSec));

  // Background fill + subtle technical grid
  ctx.fillStyle = style.bg;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.strokeStyle = style.gridColor;
  ctx.lineWidth = 1;
  const step = Math.round(Math.min(width, height) / 14);
  for (let gx = 0; gx < width; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = 0; gy < height; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }
  ctx.restore();

  // Camera transform with smooth sine easing
  ctx.save();
  let camScale = 1;
  let camOffsetX = 0;
  let camOffsetY = 0;
  const easedMotion = easeInOutSine(localProgress);
  if (scene.cameraMotion === "slow_push") {
    camScale = 1 + easedMotion * 0.048;
  } else if (scene.cameraMotion === "pan_left") {
    camOffsetX = (0.5 - easedMotion) * 24;
  } else if (scene.cameraMotion === "pan_right") {
    camOffsetX = (easedMotion - 0.5) * 24;
  } else if (scene.cameraMotion === "shake" && localTime < 1.2) {
    const decay = Math.max(0, 1 - localTime / 1.2);
    camOffsetX = Math.sin(localTime * 36) * 6 * decay;
    camOffsetY = Math.cos(localTime * 28) * 4 * decay;
  }

  ctx.translate(width / 2 + camOffsetX, height / 2 + camOffsetY);
  ctx.scale(camScale, camScale);
  ctx.translate(-width / 2, -height / 2);

  const isPortrait = height > width;

  // Headline banner (portrait clears top Shorts/Reels UI & stays centered inside mobile safe zone)
  const titleY = isPortrait ? height * 0.135 : height * 0.1;
  ctx.fillStyle = style.ink;
  ctx.font = `700 ${Math.round(
    Math.min(width, height) * (isPortrait ? 0.049 : 0.048)
  )}px 'Outfit', sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(
    scene.headline || scene.title,
    width / 2,
    titleY,
    isPortrait ? width * 0.74 : width * 0.88
  );

  // Subtle divider line
  ctx.strokeStyle = style.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 42, titleY + 18);
  ctx.lineTo(width / 2 + 42, titleY + 18);
  ctx.stroke();

  const speechLevel = sampleSpeechLevel(scene, localTime);
  const isCompanionSpeaking = scene.speaker === "companion";
  const primaryAction: CharacterAction = isCompanionSpeaking
    ? scene.characterAction === "pointing"
      ? "pointing"
      : "thinking"
    : scene.characterAction;
  const companionAction: CharacterAction =
    scene.companionAction || (isCompanionSpeaking ? "explaining" : "thinking");
  const companionEmotion: CharacterEmotion =
    scene.companionEmotion || (isCompanionSpeaking ? "confused" : "focused");

  if (isPortrait) {
    // 9:16 Mobile-First Safe-Zone Composition: Diagram centered away from edges & right UI buttons, Dual-Host Stickmen above caption safe zone
    const diagX = width * 0.08;
    const diagY = height * 0.172;
    const diagW = width * 0.76;
    const diagH = height * 0.305;

    drawSceneVisuals(
      ctx,
      scene,
      style,
      localTime,
      durationSec,
      diagX,
      diagY,
      diagW,
      diagH
    );

    const charScale = Math.min(width, height) / 510;
    drawStickman(
      ctx,
      character,
      width * 0.31,
      height * 0.595,
      charScale,
      primaryAction,
      scene.characterEmotion,
      localTime,
      isCompanionSpeaking ? 0 : speechLevel,
      true,
      !isCompanionSpeaking
    );
    drawStickman(
      ctx,
      companion,
      width * 0.69,
      height * 0.595,
      charScale,
      companionAction,
      companionEmotion,
      localTime,
      isCompanionSpeaking ? speechLevel : 0,
      true,
      isCompanionSpeaking
    );
  } else {
    // 16:9 / 1:1 Composition: Dual-Host Stickmen left, Diagram right
    const charScale = Math.min(width, height) / 475;
    drawStickman(
      ctx,
      character,
      width * 0.145,
      height * 0.58,
      charScale,
      primaryAction,
      scene.characterEmotion,
      localTime,
      isCompanionSpeaking ? 0 : speechLevel,
      false,
      !isCompanionSpeaking
    );
    drawStickman(
      ctx,
      companion,
      width * 0.285,
      height * 0.58,
      charScale,
      companionAction,
      companionEmotion,
      localTime,
      isCompanionSpeaking ? speechLevel : 0,
      false,
      isCompanionSpeaking
    );

    const diagX = width * 0.4;
    const diagY = height * 0.18;
    const diagW = width * 0.54;
    const diagH = height * 0.58;

    drawSceneVisuals(
      ctx,
      scene,
      style,
      localTime,
      durationSec,
      diagX,
      diagY,
      diagW,
      diagH
    );
  }

  ctx.restore();

  // Scene fade transition at scene entry
  if (scene.transition === "fade" && localTime < 0.28) {
    const alpha = 1 - localTime / 0.28;
    ctx.fillStyle = style.bg;
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  // Mobile-safe synchronized captions
  if (project.captionsEnabled) {
    const activeCue = project.captions.find(
      (c) => clampedTime >= c.startSec && clampedTime < c.endSec
    );
    drawCaptionOverlay(
      ctx,
      activeCue,
      project.captionStyle,
      clampedTime,
      width,
      height
    );
  }
}
