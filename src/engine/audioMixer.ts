import type { MusicMood, Project, SfxType } from "../types/studio";

function createNoiseBuffer(
  ctx: BaseAudioContext,
  durationSec: number
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

export function scheduleSfx(
  ctx: BaseAudioContext,
  dest: AudioNode,
  sfx: SfxType,
  startTime: number,
  volume = 0.6
): void {
  if (sfx === "none" || volume <= 0) return;
  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.min(1, Math.max(0.05, volume)), startTime);
  master.connect(dest);

  if (sfx === "pop") {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(340, startTime);
    osc.frequency.exponentialRampToValueAtTime(760, startTime + 0.08);
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(0.45, startTime + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.14);
    osc.connect(g);
    g.connect(master);
    osc.start(startTime);
    osc.stop(startTime + 0.15);
  } else if (sfx === "click") {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1100, startTime);
    osc.frequency.exponentialRampToValueAtTime(280, startTime + 0.045);
    g.gain.setValueAtTime(0.5, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.05);
    osc.connect(g);
    g.connect(master);
    osc.start(startTime);
    osc.stop(startTime + 0.06);
  } else if (sfx === "ding") {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g = ctx.createGain();
    osc1.type = "sine";
    osc2.type = "sine";
    osc1.frequency.setValueAtTime(880, startTime);
    osc2.frequency.setValueAtTime(1320, startTime);
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(0.32, startTime + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.55);
    osc1.connect(g);
    osc2.connect(g);
    g.connect(master);
    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(startTime + 0.56);
    osc2.stop(startTime + 0.56);
  } else if (sfx === "whoosh") {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 0.35);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.setValueAtTime(1.6, startTime);
    filter.frequency.setValueAtTime(260, startTime);
    filter.frequency.exponentialRampToValueAtTime(1800, startTime + 0.18);
    filter.frequency.exponentialRampToValueAtTime(420, startTime + 0.33);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(0.35, startTime + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.34);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(startTime);
    src.stop(startTime + 0.35);
  } else if (sfx === "spark") {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 0.32);
    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(1800, startTime);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.45, startTime);
    g.gain.exponentialRampToValueAtTime(0.02, startTime + 0.12);
    g.gain.setValueAtTime(0.35, startTime + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + 0.3);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(startTime);
    src.stop(startTime + 0.32);

    const buzz = ctx.createOscillator();
    const bg = ctx.createGain();
    buzz.type = "sawtooth";
    buzz.frequency.setValueAtTime(140, startTime);
    buzz.frequency.linearRampToValueAtTime(95, startTime + 0.25);
    bg.gain.setValueAtTime(0.18, startTime);
    bg.gain.exponentialRampToValueAtTime(0.001, startTime + 0.26);
    buzz.connect(bg);
    bg.connect(master);
    buzz.start(startTime);
    buzz.stop(startTime + 0.27);
  } else if (sfx === "warning") {
    for (let i = 0; i < 2; i++) {
      const t = startTime + i * 0.18;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(620, t);
      osc.frequency.setValueAtTime(480, t + 0.08);
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.16);
    }
  }
}

export function computeEnvelopeFromAudioBuffer(
  buffer: AudioBuffer,
  hz = 20
): number[] {
  const data = buffer.getChannelData(0);
  const windowSize = Math.max(1, Math.floor(buffer.sampleRate / hz));
  const env: number[] = [];
  for (let i = 0; i < data.length; i += windowSize) {
    const end = Math.min(data.length, i + windowSize);
    let sumSq = 0;
    for (let j = i; j < end; j++) {
      sumSq += data[j] * data[j];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - i));
    env.push(Math.min(1, Math.round(rms * 4.2 * 1000) / 1000));
  }
  return env;
}

export function scheduleBackgroundMusic(
  ctx: BaseAudioContext,
  dest: AudioNode,
  mood: MusicMood,
  totalDurationSec: number,
  baseVolume: number,
  duckIntervals: Array<{ start: number; end: number }>,
  startTimeOffset?: number
): void {
  if (mood === "none" || baseVolume <= 0 || totalDurationSec <= 0) return;

  const musicGain = ctx.createGain();
  const startAt = startTimeOffset ?? ctx.currentTime;
  const duckedLevel = baseVolume * 0.32;
  const startsDucked = duckIntervals.some((d) => d.start <= 0.3 && d.end > 0.1);
  const initialTarget = startsDucked ? duckedLevel : baseVolume;

  musicGain.gain.setValueAtTime(0.001, startAt);
  musicGain.gain.linearRampToValueAtTime(
    initialTarget,
    startAt + Math.min(0.25, totalDurationSec * 0.1)
  );

  for (const interval of duckIntervals) {
    const s = Math.max(0.26, interval.start - 0.08);
    const e = Math.min(totalDurationSec - 0.2, interval.end + 0.12);
    if (e > s) {
      musicGain.gain.setTargetAtTime(duckedLevel, startAt + s, 0.06);
      musicGain.gain.setTargetAtTime(baseVolume, startAt + e, 0.12);
    }
  }

  const outStart = Math.max(0.25, totalDurationSec - 0.9);
  musicGain.gain.setTargetAtTime(0.0005, startAt + outStart, 0.2);
  musicGain.connect(dest);

  // Subtle royalty-free procedural chord progressions by mood
  const chordSets: Record<Exclude<MusicMood, "none">, number[][]> = {
    technology: [
      [220, 261.63, 329.63], // Am
      [174.61, 220, 261.63], // F
      [196, 246.94, 293.66], // G
      [164.81, 196, 246.94], // Em
    ],
    calm: [
      [261.63, 329.63, 392.0], // C
      [220, 261.63, 329.63], // Am
      [174.61, 220, 261.63], // F
      [196, 246.94, 293.66], // G
    ],
    inspirational: [
      [261.63, 329.63, 392.0], // C
      [196, 246.94, 392.0], // G
      [220, 261.63, 329.63], // Am
      [174.61, 261.63, 349.23], // F
    ],
    energetic: [
      [146.83, 220, 293.66], // Dm
      [174.61, 261.63, 349.23], // F
      [196, 293.66, 392.0], // G
      [220, 329.63, 440], // A
    ],
  };

  const chords = chordSets[mood];
  const stepSec = mood === "energetic" ? 1.5 : mood === "technology" ? 2.0 : 2.5;

  // For long-form videos (>45s), pre-synthesize a seamless 4-chord PCM loop buffer
  // so 5–15 minute mixes only need a single AudioBufferSourceNode instead of thousands of oscillators.
  if (totalDurationSec > 45) {
    const cycleSec = stepSec * chords.length;
    const sr = ctx.sampleRate || 24000;
    const totalSamples = Math.max(1, Math.round(cycleSec * sr));
    const loopBuf = ctx.createBuffer(1, totalSamples, sr);
    const out = loopBuf.getChannelData(0);
    const hasPulse = mood === "technology" || mood === "energetic";

    for (let i = 0; i < totalSamples; i++) {
      const tGlobal = i / sr;
      const stepIdxLocal = Math.min(chords.length - 1, Math.floor(tGlobal / stepSec));
      const tLocal = tGlobal - stepIdxLocal * stepSec;
      const chord = chords[stepIdxLocal];

      const attack = Math.min(1, tLocal / Math.min(0.25, stepSec * 0.3));
      const release = Math.min(1, Math.max(0, (stepSec - tLocal) / Math.min(0.25, stepSec * 0.3)));
      const padEnv = 0.085 * Math.min(attack, release);

      let sample = 0;
      for (const freq of chord) {
        if (mood === "technology") {
          const phase = (tGlobal * freq) % 1;
          const tri = 4 * Math.abs(phase - 0.5) - 1;
          sample += tri * padEnv;
        } else {
          sample += Math.sin(2 * Math.PI * freq * tGlobal) * padEnv;
        }
      }

      if (hasPulse) {
        const pulseIdx = Math.floor(tLocal / 0.5);
        const pt = tLocal - pulseIdx * 0.5;
        if (pt >= 0 && pt < 0.22) {
          const pAttack = Math.min(1, pt / 0.02);
          const pDecay = Math.exp(-pt * 14);
          const pFreq = chord[pulseIdx % chord.length] * 2;
          sample += Math.sin(2 * Math.PI * pFreq * tGlobal) * 0.055 * pAttack * pDecay;
        }
      }

      out[i] = Math.max(-0.9, Math.min(0.9, sample));
    }

    const loopSrc = ctx.createBufferSource();
    loopSrc.buffer = loopBuf;
    loopSrc.loop = true;
    loopSrc.connect(musicGain);
    loopSrc.start(startAt);
    loopSrc.stop(startAt + totalDurationSec + 0.05);
    return;
  }

  let elapsed = 0;
  let stepIdx = 0;

  while (elapsed < totalDurationSec) {
    const chord = chords[stepIdx % chords.length];
    const dur = Math.min(stepSec, totalDurationSec - elapsed);
    const t = startAt + elapsed;

    // Warm low-passed pad notes
    for (const freq of chord) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = mood === "technology" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, t);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(950, t);

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + Math.min(0.25, dur * 0.3));
      g.gain.linearRampToValueAtTime(0.001, t + dur);

      osc.connect(filter);
      filter.connect(g);
      g.connect(musicGain);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // Subtle rhythmic pulse for technology / energetic moods
    if (mood === "technology" || mood === "energetic") {
      const pulseCount = Math.floor(dur / 0.5);
      for (let p = 0; p < pulseCount; p++) {
        const pt = t + p * 0.5;
        const note = chord[p % chord.length] * 2;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(note, pt);
        g.gain.setValueAtTime(0.001, pt);
        g.gain.linearRampToValueAtTime(0.07, pt + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, pt + 0.22);
        osc.connect(g);
        g.connect(musicGain);
        osc.start(pt);
        osc.stop(pt + 0.24);
      }
    }

    elapsed += stepSec;
    stepIdx += 1;
  }
}

function encodeAudioBufferToWavBytes(buffer: AudioBuffer): Uint8Array {
  const numChannels = 1;
  const sampleRate = buffer.sampleRate;
  const data = buffer.getChannelData(0);
  const pcmBytes = data.length * 2;
  const wav = new ArrayBuffer(44 + pcmBytes);
  const view = new DataView(wav);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + pcmBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, pcmBytes, true);

  let offset = 44;
  for (let i = 0; i < data.length; i++) {
    const clamped = Math.max(-1, Math.min(1, data[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(wav);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function buildMixedProjectAudioWavBytes(
  project: Project
): Promise<{ wavBytes: Uint8Array; hasNarrationAudio: boolean; peakLevel: number }> {
  const sampleRate = 24000;
  const totalSec = Math.max(
    1,
    project.scenes.reduce(
      (sum, s) => sum + Math.max(1, s.audioDurationSec || s.durationSec),
      0
    )
  );

  const offline = new OfflineAudioContext(
    1,
    Math.ceil(totalSec * sampleRate),
    sampleRate
  );

  // Soft compressor to avoid clipping
  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-3, 0);
  compressor.ratio.setValueAtTime(4, 0);
  compressor.connect(offline.destination);

  let cursor = 0;
  let hasNarrationAudio = false;
  const duckIntervals: Array<{ start: number; end: number }> = [];

  for (const scene of project.scenes) {
    const dur = Math.max(1, scene.audioDurationSec || scene.durationSec);

    if (scene.audioUrl) {
      try {
        const res = await fetch(scene.audioUrl);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          const decoded = await offline.decodeAudioData(buf);
          const src = offline.createBufferSource();
          src.buffer = decoded;
          const voiceGain = offline.createGain();
          voiceGain.gain.setValueAtTime(1.0, cursor);
          src.connect(voiceGain);
          voiceGain.connect(compressor);
          src.start(cursor);
          hasNarrationAudio = true;
          duckIntervals.push({
            start: cursor,
            end: cursor + Math.min(dur, decoded.duration),
          });
        }
      } catch {
        // Skip failed fetch gracefully
      }
    }

    if (scene.sfx !== "none") {
      scheduleSfx(
        offline,
        compressor,
        scene.sfx,
        cursor + 0.08,
        scene.sfxVolume ?? 0.6
      );
    }

    cursor += dur;
  }

  scheduleBackgroundMusic(
    offline,
    compressor,
    project.musicMood,
    totalSec,
    project.musicVolume ?? 0.16,
    duckIntervals
  );

  const rendered = await offline.startRendering();
  const samples = rendered.getChannelData(0);
  let peakLevel = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peakLevel) peakLevel = abs;
  }

  return {
    wavBytes: encodeAudioBufferToWavBytes(rendered),
    hasNarrationAudio,
    peakLevel,
  };
}

export async function buildMixedProjectAudioWavBase64(
  project: Project
): Promise<{ audioBase64: string; hasNarrationAudio: boolean; peakLevel: number }> {
  const { wavBytes, hasNarrationAudio, peakLevel } =
    await buildMixedProjectAudioWavBytes(project);
  return {
    audioBase64: uint8ToBase64(wavBytes),
    hasNarrationAudio,
    peakLevel,
  };
}
