import fs from "fs";
import path from "path";
import type { ShortsScenePlan } from "./shortsData.ts";
import { STORAGE_ROOT } from "./storage.ts";

const SAMPLE_RATE = 24000;

interface DecodedWav {
  sampleRate: number;
  samples: Float32Array;
}

function readWavMonoFloat(filePath: string): DecodedWav | null {
  if (!fs.existsSync(filePath)) return null;
  const buf = fs.readFileSync(filePath);
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF") {
    return null;
  }

  let offset = 12;
  let sampleRate = SAMPLE_RATE;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataLength = 0;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkId === "fmt " && offset + 24 <= buf.length) {
      numChannels = buf.readUInt16LE(offset + 10) || 1;
      sampleRate = buf.readUInt32LE(offset + 12) || SAMPLE_RATE;
      bitsPerSample = buf.readUInt16LE(offset + 22) || 16;
    } else if (chunkId === "data") {
      dataStart = offset + 8;
      dataLength = Math.min(chunkSize, buf.length - dataStart);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataStart < 0 || dataLength < 2) return null;

  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const frameStride = bytesPerSample * numChannels;
  const frameCount = Math.floor(dataLength / frameStride);
  const mono = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const pos = dataStart + i * frameStride + ch * bytesPerSample;
      if (bitsPerSample === 16 && pos + 2 <= buf.length) {
        sum += buf.readInt16LE(pos) / 32768;
      } else if (bitsPerSample === 8 && pos < buf.length) {
        sum += (buf.readUInt8(pos) - 128) / 128;
      }
    }
    mono[i] = sum / numChannels;
  }

  if (sampleRate === SAMPLE_RATE) {
    return { sampleRate: SAMPLE_RATE, samples: mono };
  }

  // Linear resample to 24 kHz
  const ratio = sampleRate / SAMPLE_RATE;
  const outLen = Math.max(1, Math.round(mono.length / ratio));
  const resampled = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcIdx = i * ratio;
    const i0 = Math.floor(srcIdx);
    const i1 = Math.min(mono.length - 1, i0 + 1);
    const frac = srcIdx - i0;
    resampled[i] = mono[i0] * (1 - frac) + mono[i1] * frac;
  }
  return { sampleRate: SAMPLE_RATE, samples: resampled };
}

function addProceduralSfx(
  mix: Float32Array,
  startSec: number,
  sfxType: string,
  gain = 0.24
): void {
  if (!sfxType || sfxType === "none") return;
  const startIdx = Math.max(0, Math.round(startSec * SAMPLE_RATE));

  const addTone = (durSec: number, fn: (t: number) => number) => {
    const len = Math.round(durSec * SAMPLE_RATE);
    for (let i = 0; i < len; i++) {
      const idx = startIdx + i;
      if (idx >= mix.length) break;
      const t = i / SAMPLE_RATE;
      mix[idx] += fn(t) * gain;
    }
  };

  if (sfxType === "pop") {
    addTone(0.14, (t) => {
      const env = Math.exp(-t * 28);
      const freq = 380 + t * 1400;
      return Math.sin(2 * Math.PI * freq * t) * env;
    });
  } else if (sfxType === "click") {
    addTone(0.08, (t) => {
      const env = Math.exp(-t * 55);
      return Math.sin(2 * Math.PI * 1150 * t) * env * 0.85;
    });
  } else if (sfxType === "ding") {
    addTone(0.48, (t) => {
      const env = Math.exp(-t * 7);
      return (
        (Math.sin(2 * Math.PI * 880 * t) * 0.7 +
          Math.sin(2 * Math.PI * 1320 * t) * 0.3) *
        env
      );
    });
  } else if (sfxType === "spark") {
    addTone(0.28, (t) => {
      const env = Math.exp(-t * 14);
      const buzz = Math.sin(2 * Math.PI * (240 + Math.sin(t * 95) * 140) * t);
      return buzz * env * 0.75;
    });
  } else if (sfxType === "warning") {
    addTone(0.32, (t) => {
      const env = Math.exp(-t * 9);
      const freq = t < 0.14 ? 540 : 410;
      return Math.sin(2 * Math.PI * freq * t) * env * 0.7;
    });
  } else if (sfxType === "whoosh") {
    addTone(0.34, (t) => {
      const env = Math.sin((t / 0.34) * Math.PI);
      const sweep = Math.sin(2 * Math.PI * (160 + t * 520) * t);
      return sweep * env * 0.45;
    });
  }
}

function encodeFloatToWav(samples: Float32Array, sampleRate = SAMPLE_RATE): Buffer {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataBytes, 40);

  const pcm = Buffer.alloc(dataBytes);
  for (let i = 0; i < numSamples; i++) {
    const clipped = Math.max(-0.98, Math.min(0.98, samples[i]));
    pcm.writeInt16LE(Math.round(clipped * 32767), i * 2);
  }
  return Buffer.concat([header, pcm]);
}

function trimSpeechSilence(
  samples: Float32Array,
  sampleRate = SAMPLE_RATE
): Float32Array {
  if (samples.length < sampleRate * 0.25) return samples;
  const threshold = 0.012;
  let firstSpeech = 0;
  let lastSpeech = samples.length - 1;

  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) >= threshold) {
      firstSpeech = i;
      break;
    }
  }
  for (let i = samples.length - 1; i >= firstSpeech; i--) {
    if (Math.abs(samples[i]) >= threshold) {
      lastSpeech = i;
      break;
    }
  }

  const leadPad = Math.round(0.055 * sampleRate);
  const trailPad = Math.round(0.085 * sampleRate);
  const start = Math.max(0, firstSpeech - leadPad);
  const end = Math.min(samples.length, lastSpeech + trailPad);

  if (end - start < Math.round(0.35 * sampleRate)) {
    return samples;
  }

  const trimmed = samples.slice(start, end);
  // Apply short 8ms micro-fades to avoid clicks
  const fadeSamples = Math.min(Math.round(0.008 * sampleRate), Math.floor(trimmed.length / 4));
  for (let i = 0; i < fadeSamples; i++) {
    const g = i / fadeSamples;
    trimmed[i] *= g;
    trimmed[trimmed.length - 1 - i] *= g;
  }
  return trimmed;
}

export function tightenWavTurnInPlace(audioUrl?: string): {
  durationSec: number;
  speechEnvelope: number[];
} | null {
  if (!audioUrl || !audioUrl.startsWith("/storage/")) return null;
  const rel = audioUrl.replace(/^\/storage\//, "");
  const wavPath = path.resolve(STORAGE_ROOT, rel);
  if (!wavPath.startsWith(path.resolve(STORAGE_ROOT) + path.sep)) return null;

  const decoded = readWavMonoFloat(wavPath);
  if (!decoded) return null;

  const trimmed = trimSpeechSilence(decoded.samples, SAMPLE_RATE);
  const savedTrimmedSec = (decoded.samples.length - trimmed.length) / SAMPLE_RATE;
  if (savedTrimmedSec > 0.08) {
    fs.writeFileSync(wavPath, encodeFloatToWav(trimmed, SAMPLE_RATE));
  }

  return {
    durationSec: Number((trimmed.length / SAMPLE_RATE).toFixed(2)),
    speechEnvelope: computeSamplesEnvelope(trimmed, 20),
  };
}

export function buildMixedShortsWav(options: {
  scenes: ShortsScenePlan[];
  totalDurationSec: number;
  outputWavPath: string;
}): { outputWavPath: string; durationSec: number } {
  const totalSamples = Math.max(
    SAMPLE_RATE,
    Math.round(options.totalDurationSec * SAMPLE_RATE)
  );
  const mix = new Float32Array(totalSamples);
  const voicePresence = new Float32Array(totalSamples);

  // 1. Place each scene's Gemini WAV narration at exact scene start timestamp
  for (const scene of options.scenes) {
    if (!scene.audioUrl || !scene.audioUrl.startsWith("/storage/")) continue;
    const rel = scene.audioUrl.replace(/^\/storage\//, "");
    const wavPath = path.resolve(STORAGE_ROOT, rel);
    if (!wavPath.startsWith(path.resolve(STORAGE_ROOT) + path.sep)) continue;

    const decoded = readWavMonoFloat(wavPath);
    if (!decoded) continue;

    const cleanSamples = trimSpeechSilence(decoded.samples, SAMPLE_RATE);
    const startSample = Math.max(0, Math.round(scene.startSec * SAMPLE_RATE));
    for (let i = 0; i < cleanSamples.length; i++) {
      const idx = startSample + i;
      if (idx >= totalSamples) break;
      const sample = cleanSamples[i];
      mix[idx] += sample;
      voicePresence[idx] = Math.max(voicePresence[idx], Math.abs(sample));
    }

    // 2. Mix original procedural SFX on scene transitions
    addProceduralSfx(mix, scene.startSec + 0.04, scene.sfx, 0.2);
  }

  // 3. Original light educational marimba/pad pulse gently ducked behind narration
  const chords = [
    [261.63, 329.63, 392.0], // C major
    [293.66, 369.99, 440.0], // D major
    [246.94, 329.63, 392.0], // Em7
    [220.0, 261.63, 329.63], // Am
  ];
  let smoothVoiceEnv = 0;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    smoothVoiceEnv = smoothVoiceEnv * 0.995 + voicePresence[i] * 0.005;
    const duck = Math.max(0.38, 1 - smoothVoiceEnv * 3.8);
    const fadeIn = Math.min(1, t / 0.6);
    const fadeOut = Math.min(1, Math.max(0, (options.totalDurationSec - t) / 1.0));

    const chord = chords[Math.floor(t / 4) % chords.length];
    const pulsePhase = (t * 2) % 1;
    const noteEnv = Math.exp(-pulsePhase * 5.2);
    const noteFreq = chord[Math.floor(t * 2) % chord.length];

    const bed =
      (Math.sin(2 * Math.PI * noteFreq * t) * 0.55 +
        Math.sin(2 * Math.PI * (chord[0] * 0.5) * t) * 0.45) *
      noteEnv *
      0.065 *
      duck *
      fadeIn *
      fadeOut;

    mix[i] += bed;
  }

  const wavBuffer = encodeFloatToWav(mix, SAMPLE_RATE);
  fs.writeFileSync(options.outputWavPath, wavBuffer);

  return {
    outputWavPath: options.outputWavPath,
    durationSec: totalSamples / SAMPLE_RATE,
  };
}

function computeSamplesEnvelope(samples: Float32Array, hz = 20): number[] {
  const windowSize = Math.max(1, Math.floor(SAMPLE_RATE / hz));
  const env: number[] = [];
  for (let i = 0; i < samples.length; i += windowSize) {
    const end = Math.min(samples.length, i + windowSize);
    let sumSq = 0;
    for (let j = i; j < end; j++) {
      sumSq += samples[j] * samples[j];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - i));
    env.push(Math.min(1, Math.round(rms * 4.2 * 1000) / 1000));
  }
  return env;
}

export function sliceFullNarrationWavToScenes(options: {
  fullAudioUrl: string;
  videoNumber: number;
  scenes: ShortsScenePlan[];
}): ShortsScenePlan[] {
  const rel = options.fullAudioUrl.replace(/^\/storage\//, "");
  const fullPath = path.resolve(STORAGE_ROOT, rel);
  const decoded = readWavMonoFloat(fullPath);
  if (!decoded || decoded.samples.length < SAMPLE_RATE) {
    throw new Error("Combined narration WAV is too short or unreadable.");
  }

  const samples = decoded.samples;
  const totalSamples = samples.length;
  const weights = options.scenes.map((s) =>
    Math.max(3, s.narration.trim().split(/\s+/).filter(Boolean).length)
  );
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  // Locate natural quiet pause near each proportional scene split point
  const boundaries: number[] = [0];
  let cumWeight = 0;
  const searchRadius = Math.round(0.45 * SAMPLE_RATE);
  const rmsWin = Math.round(0.04 * SAMPLE_RATE);

  for (let i = 0; i < options.scenes.length - 1; i++) {
    cumWeight += weights[i];
    const targetSample = Math.round((cumWeight / totalWeight) * totalSamples);
    const minSearch = Math.max(
      boundaries[i] + Math.round(1.2 * SAMPLE_RATE),
      targetSample - searchRadius
    );
    const maxSearch = Math.min(
      totalSamples - Math.round(1.2 * SAMPLE_RATE),
      targetSample + searchRadius
    );

    let bestPos = Math.max(minSearch, Math.min(maxSearch, targetSample));
    let bestEnergy = Infinity;
    for (let pos = minSearch; pos <= maxSearch; pos += Math.round(0.02 * SAMPLE_RATE)) {
      let energy = 0;
      const end = Math.min(totalSamples, pos + rmsWin);
      for (let k = pos; k < end; k++) {
        energy += Math.abs(samples[k]);
      }
      if (energy < bestEnergy) {
        bestEnergy = energy;
        bestPos = pos;
      }
    }
    boundaries.push(bestPos);
  }
  boundaries.push(totalSamples);

  const audioDir = path.join(STORAGE_ROOT, "audio");
  let cursorSec = 0;

  return options.scenes.map((scene, idx) => {
    const startSample = boundaries[idx];
    const endSample = boundaries[idx + 1];
    const slice = samples.subarray(startSample, endSample);
    const durSec = Math.max(1.8, Number((slice.length / SAMPLE_RATE).toFixed(2)));

    const clipName = `short_${options.videoNumber}_s${idx + 1}_${Date.now()}.wav`;
    const clipPath = path.join(audioDir, clipName);
    fs.writeFileSync(clipPath, encodeFloatToWav(slice, SAMPLE_RATE));

    const startSec = Number(cursorSec.toFixed(2));
    cursorSec += durSec;
    const endSec = Number(cursorSec.toFixed(2));

    return {
      ...scene,
      audioUrl: `/storage/audio/${clipName}`,
      audioDurationSec: durSec,
      durationSec: durSec,
      startSec,
      endSec,
      speechEnvelope: computeSamplesEnvelope(slice, 20),
    };
  });
}
