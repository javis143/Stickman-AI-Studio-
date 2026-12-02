import { VISUAL_STYLE_META } from "../data/defaults";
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
  isPortrait: boolean
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const lw = char.lineWidth || 4.5;
  ctx.strokeStyle = char.strokeColor || "#0F172A";
  ctx.fillStyle = char.strokeColor || "#0F172A";
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const bob =
    action === "walking"
      ? Math.abs(Math.sin(localTime * 8)) * -8
      : action === "celebrating"
      ? Math.abs(Math.sin(localTime * 6)) * -12
      : action === "shocked"
      ? Math.sin(localTime * 28) * 3
      : Math.sin(localTime * 2.4) * 2.5;

  const walkSwing = action === "walking" ? Math.sin(localTime * 8) * 26 : 0;
  const gestureWave = Math.sin(localTime * 5.2);

  // Legs
  const hipY = 12 + bob;
  const leftFootX = action === "walking" ? -18 + walkSwing : -20;
  const rightFootX = action === "walking" ? 18 - walkSwing : 20;
  const leftKneeX = (0 + leftFootX) * 0.5 - 3;
  const rightKneeX = (0 + rightFootX) * 0.5 + 3;

  ctx.beginPath();
  ctx.moveTo(-4, hipY);
  ctx.lineTo(leftKneeX, hipY + 32);
  ctx.lineTo(leftFootX, 74);
  ctx.moveTo(4, hipY);
  ctx.lineTo(rightKneeX, hipY + 32);
  ctx.lineTo(rightFootX, 74);
  ctx.stroke();

  // Torso
  const shoulderY = -44 + bob;
  ctx.beginPath();
  ctx.moveTo(0, shoulderY);
  ctx.lineTo(0, hipY);
  ctx.stroke();

  // Clothing layer
  if (char.clothing !== "none") {
    ctx.save();
    ctx.fillStyle = char.clothingColor || "#334155";
    ctx.strokeStyle = char.strokeColor || "#0F172A";
    ctx.lineWidth = Math.max(2, lw * 0.7);
    ctx.beginPath();
    if (char.clothing === "lab_coat") {
      ctx.moveTo(-16, shoulderY + 2);
      ctx.lineTo(16, shoulderY + 2);
      ctx.lineTo(22, hipY + 18);
      ctx.lineTo(-22, hipY + 18);
      ctx.closePath();
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.moveTo(-15, shoulderY + 2);
      ctx.lineTo(15, shoulderY + 2);
      ctx.lineTo(17, hipY + 3);
      ctx.lineTo(-17, hipY + 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Iconic green tie and collar for Javi
  if (char.id === "char-javi") {
    ctx.save();
    ctx.strokeStyle = char.strokeColor || "#0F172A";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-7, shoulderY + 2);
    ctx.lineTo(0, shoulderY + 10);
    ctx.lineTo(7, shoulderY + 2);
    ctx.stroke();

    ctx.fillStyle = "#22C55E";
    ctx.strokeStyle = char.strokeColor || "#0F172A";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, shoulderY + 6);
    ctx.lineTo(7, shoulderY + 18);
    ctx.lineTo(0, shoulderY + 34);
    ctx.lineTo(-7, shoulderY + 18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Arms
  let lElbowX = -24;
  let lElbowY = shoulderY + 24;
  let lHandX = -30;
  let lHandY = shoulderY + 46;

  let rElbowX = 24;
  let rElbowY = shoulderY + 24;
  let rHandX = 32;
  let rHandY = shoulderY + 44;

  const speechGesture = Math.sin(localTime * 7.2) * (0.4 + speechLevel * 1.1);

  if (action === "pointing") {
    if (isPortrait) {
      rElbowX = 28;
      rElbowY = shoulderY - 22;
      rHandX = 42;
      rHandY = shoulderY - 56 + speechGesture * 4;
    } else {
      rElbowX = 34;
      rElbowY = shoulderY - 4;
      rHandX = 68;
      rHandY = shoulderY - 12 + speechGesture * 4;
    }
    lHandX = -24;
    lHandY = shoulderY + 36;
  } else if (action === "explaining") {
    lElbowX = -28;
    lElbowY = shoulderY + 14;
    lHandX = -46;
    lHandY = shoulderY + 2 + speechGesture * 7;
    rElbowX = 28;
    rElbowY = shoulderY + 14;
    rHandX = 48;
    rHandY = shoulderY + 4 - speechGesture * 7;
  } else if (action === "thinking") {
    rElbowX = 22;
    rElbowY = shoulderY + 10;
    rHandX = 10;
    rHandY = shoulderY - 18;
    lElbowX = -22;
    lElbowY = shoulderY + 22;
    lHandX = -8;
    lHandY = shoulderY + 30;
  } else if (action === "shocked" || action === "celebrating") {
    lElbowX = -32;
    lElbowY = shoulderY - 12;
    lHandX = -40;
    lHandY = shoulderY - 38 + gestureWave * 6;
    rElbowX = 32;
    rElbowY = shoulderY - 12;
    rHandX = 40;
    rHandY = shoulderY - 38 - gestureWave * 6;
  } else if (action === "waving") {
    rElbowX = 32;
    rElbowY = shoulderY - 10;
    rHandX = 46 + Math.sin(localTime * 11) * 14;
    rHandY = shoulderY - 36;
  } else if (action === "writing_board" || action === "holding_tool") {
    if (isPortrait && action === "writing_board") {
      rElbowX = 26;
      rElbowY = shoulderY - 24;
      rHandX = 40 + Math.sin(localTime * 8) * 12;
      rHandY = shoulderY - 54 + Math.cos(localTime * 6) * 6;
    } else {
      rElbowX = 34;
      rElbowY = shoulderY + 4;
      rHandX = 56;
      rHandY = shoulderY - 14 + Math.sin(localTime * 9) * 7;
    }
  } else if (action === "walking") {
    lHandX = -20 - walkSwing * 0.6;
    lHandY = shoulderY + 42;
    rHandX = 20 + walkSwing * 0.6;
    rHandY = shoulderY + 42;
  }

  ctx.beginPath();
  ctx.moveTo(-10, shoulderY + 4);
  ctx.lineTo(lElbowX, lElbowY);
  ctx.lineTo(lHandX, lHandY);
  ctx.moveTo(10, shoulderY + 4);
  ctx.lineTo(rElbowX, rElbowY);
  ctx.lineTo(rHandX, rHandY);
  ctx.stroke();

  // Accessory in hand
  if (char.accessory === "pointer" && (action === "pointing" || action === "writing_board")) {
    ctx.save();
    ctx.strokeStyle = char.accentColor || "#2563EB";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rHandX, rHandY);
    if (isPortrait) {
      ctx.lineTo(rHandX + 18, rHandY - 36);
    } else {
      ctx.lineTo(rHandX + 36, rHandY - 14);
    }
    ctx.stroke();
    ctx.restore();
  } else if (char.accessory === "multimeter" && action === "holding_tool") {
    ctx.save();
    ctx.fillStyle = "#F59E0B";
    ctx.strokeStyle = char.strokeColor;
    ctx.lineWidth = 2.5;
    drawRoundedRect(ctx, rHandX - 10, rHandY - 16, 22, 30, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#E2E8F0";
    ctx.fillRect(rHandX - 6, rHandY - 12, 14, 9);
    ctx.restore();
  }

  // Head
  const headY = shoulderY - 30;
  const headR = 25;
  ctx.save();
  ctx.fillStyle = "#FFFFFF";
  ctx.strokeStyle = char.strokeColor || "#0F172A";
  ctx.lineWidth = lw;
  ctx.beginPath();
  if (char.headShape === "rounded_square") {
    ctx.roundRect(-headR, headY - headR, headR * 2, headR * 2, 14);
  } else {
    ctx.arc(0, headY, headR, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  // Hair
  ctx.strokeStyle = char.strokeColor;
  ctx.lineWidth = Math.max(2.6, lw * 0.85);
  if (char.id === "char-javi") {
    // Signature 3 short black hair strokes on top crown matching JAVI reference
    ctx.beginPath();
    ctx.moveTo(-10, headY - 23);
    ctx.quadraticCurveTo(-5, headY - 35, 3, headY - 30);
    ctx.moveTo(-3, headY - 24);
    ctx.quadraticCurveTo(3, headY - 37, 11, headY - 29);
    ctx.moveTo(5, headY - 22);
    ctx.quadraticCurveTo(12, headY - 33, 18, headY - 25);
    ctx.stroke();
  } else if (char.hair === "spiky") {
    ctx.beginPath();
    ctx.moveTo(-14, headY - 21);
    ctx.lineTo(-8, headY - 34);
    ctx.lineTo(-1, headY - 24);
    ctx.lineTo(6, headY - 36);
    ctx.lineTo(13, headY - 22);
    ctx.stroke();
  } else if (char.hair === "neat") {
    ctx.beginPath();
    ctx.arc(0, headY - 4, headR - 1, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else if (char.hair === "ponytail") {
    ctx.beginPath();
    ctx.moveTo(-22, headY - 8);
    ctx.quadraticCurveTo(-36, headY - 4, -32, headY + 14);
    ctx.stroke();
  } else if (char.hair === "curly") {
    for (let a = -18; a <= 18; a += 9) {
      ctx.beginPath();
      ctx.arc(a, headY - 24, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Eyes (with occasional blink)
  const blinkPhase = (localTime * 0.45) % 1;
  const isBlinking = blinkPhase > 0.96;
  ctx.fillStyle = char.strokeColor;

  if (isBlinking) {
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-12, headY - 4);
    ctx.lineTo(-5, headY - 4);
    ctx.moveTo(5, headY - 4);
    ctx.lineTo(12, headY - 4);
    ctx.stroke();
  } else {
    const eyeR = char.eyes === "dot" ? 2.6 : 3.2;
    ctx.beginPath();
    ctx.arc(-8, headY - 4, eyeR, 0, Math.PI * 2);
    ctx.arc(8, headY - 4, eyeR, 0, Math.PI * 2);
    ctx.fill();
  }

  if (char.eyes === "glasses") {
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-15, headY - 10, 12, 11, 3);
    ctx.roundRect(3, headY - 10, 12, 11, 3);
    ctx.moveTo(-3, headY - 5);
    ctx.lineTo(3, headY - 5);
    ctx.stroke();
  }

  // Eyebrows based on emotion
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  if (emotion === "surprised" || emotion === "excited") {
    ctx.moveTo(-13, headY - 14);
    ctx.lineTo(-4, headY - 16);
    ctx.moveTo(4, headY - 16);
    ctx.lineTo(13, headY - 14);
  } else if (emotion === "confused" || emotion === "focused") {
    ctx.moveTo(-13, headY - 12);
    ctx.lineTo(-4, headY - 10);
    ctx.moveTo(4, headY - 14);
    ctx.lineTo(13, headY - 12);
  } else {
    ctx.moveTo(-12, headY - 12);
    ctx.lineTo(-5, headY - 12);
    ctx.moveTo(5, headY - 12);
    ctx.lineTo(12, headY - 12);
  }
  ctx.stroke();

  // Mouth (syllable-accurate lip-sync driven by speechLevel 0..1)
  ctx.lineWidth = 2.6;
  const mouthOpen = Math.max(0, Math.min(9.0, speechLevel * 9.5));
  ctx.beginPath();
  if (mouthOpen > 0.55) {
    const rx = 5.2 + mouthOpen * 0.36;
    const ry = 1.6 + mouthOpen * 0.7;
    ctx.ellipse(0, headY + 10, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = char.strokeColor || "#0F172A";
    ctx.fill();
    if (mouthOpen > 2.8) {
      ctx.beginPath();
      ctx.ellipse(0, headY + 10 + ry * 0.34, rx * 0.56, ry * 0.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#F87171";
      ctx.fill();
    }
  } else if (emotion === "surprised") {
    ctx.ellipse(0, headY + 11, 4.5, 4.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (emotion === "happy" || emotion === "excited") {
    ctx.arc(0, headY + 6, 8, 0.2, Math.PI - 0.2);
    ctx.stroke();
  } else {
    ctx.moveTo(-6, headY + 11);
    ctx.lineTo(6, headY + 11);
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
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
    const enterAlpha = Math.min(1, localTime * 3.2);
    const pulseScale = 1 + Math.sin(localTime * 1.4) * 0.012;

    ctx.save();
    ctx.globalAlpha = enterAlpha;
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
    ? Math.round(width * 0.045)
    : Math.round(height * 0.048);
  const yCenter = isPortrait ? height * 0.84 : height * 0.88;
  const maxWidth = width * 0.84;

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
  const boxPadX = 24;
  const boxPadY = 14;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));

  if (captionStyle === "bold_educational" || captionStyle === "word_highlight") {
    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    drawRoundedRect(
      ctx,
      width / 2 - widest / 2 - boxPadX,
      yCenter - totalH / 2 - boxPadY,
      widest + boxPadX * 2,
      totalH + boxPadY * 2,
      14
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
  height: number
): void {
  const style =
    VISUAL_STYLE_META[project.visualStyle] || VISUAL_STYLE_META.minimal_line;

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

  // Camera transform
  ctx.save();
  let camScale = 1;
  let camOffsetX = 0;
  let camOffsetY = 0;
  if (scene.cameraMotion === "slow_push") {
    camScale = 1 + localProgress * 0.05;
  } else if (scene.cameraMotion === "pan_left") {
    camOffsetX = (0.5 - localProgress) * 24;
  } else if (scene.cameraMotion === "pan_right") {
    camOffsetX = (localProgress - 0.5) * 24;
  } else if (scene.cameraMotion === "shake" && localTime < 1.2) {
    camOffsetX = Math.sin(localTime * 36) * 6;
    camOffsetY = Math.cos(localTime * 28) * 4;
  }

  ctx.translate(width / 2 + camOffsetX, height / 2 + camOffsetY);
  ctx.scale(camScale, camScale);
  ctx.translate(-width / 2, -height / 2);

  const isPortrait = height > width;

  // Headline banner
  const titleY = isPortrait ? height * 0.09 : height * 0.1;
  ctx.fillStyle = style.ink;
  ctx.font = `700 ${Math.round(
    Math.min(width, height) * 0.048
  )}px 'Outfit', sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(scene.headline || scene.title, width / 2, titleY, width * 0.88);

  // Subtle divider line
  ctx.strokeStyle = style.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(width / 2 - 42, titleY + 18);
  ctx.lineTo(width / 2 + 42, titleY + 18);
  ctx.stroke();

  const speechLevel = sampleSpeechLevel(scene, localTime);

  if (isPortrait) {
    // 9:16 Vertical Composition: Diagram upper-mid, Stickman presenter lower-mid
    const diagX = width * 0.06;
    const diagY = height * 0.15;
    const diagW = width * 0.88;
    const diagH = height * 0.36;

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

    const charScale = Math.min(width, height) / 420;
    drawStickman(
      ctx,
      character,
      width * 0.5,
      height * 0.65,
      charScale,
      scene.characterAction,
      scene.characterEmotion,
      localTime,
      speechLevel,
      true
    );
  } else {
    // 16:9 / 1:1 Composition: Stickman left, Diagram right
    const charScale = Math.min(width, height) / 400;
    drawStickman(
      ctx,
      character,
      width * 0.22,
      height * 0.56,
      charScale,
      scene.characterAction,
      scene.characterEmotion,
      localTime,
      speechLevel,
      false
    );

    const diagX = width * 0.38;
    const diagY = height * 0.18;
    const diagW = width * 0.56;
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
