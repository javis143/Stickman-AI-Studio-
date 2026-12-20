import type { CaptionCue, Scene } from "../types/studio";

export function buildCaptionsFromScenes(scenes: Scene[]): CaptionCue[] {
  const cues: CaptionCue[] = [];
  const totalSec = getTotalProjectDuration(scenes);
  const wordsPerCue = totalSec > 600 ? 11 : totalSec > 240 ? 8 : 6;
  let cursor = 0;

  for (const scene of scenes) {
    const duration = Math.max(1, scene.audioDurationSec || scene.durationSec);
    const sentences = scene.narration
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);

    // Chunk long sentences into readable caption lines (adapting for long-form projects)
    const chunks: string[] = [];
    for (const sentence of sentences) {
      const words = sentence.split(/\s+/);
      if (words.length <= wordsPerCue + 1) {
        chunks.push(sentence);
      } else {
        for (let i = 0; i < words.length; i += wordsPerCue) {
          chunks.push(words.slice(i, i + wordsPerCue).join(" "));
        }
      }
    }

    if (chunks.length === 0) {
      cursor += duration;
      continue;
    }

    const totalWords = chunks.reduce(
      (sum, ch) => sum + Math.max(1, ch.split(/\s+/).length),
      0
    );

    let localCursor = cursor;
    chunks.forEach((chunk, idx) => {
      const wordShare =
        Math.max(1, chunk.split(/\s+/).length) / Math.max(1, totalWords);
      const chunkDur = duration * wordShare;
      cues.push({
        id: `cap-${scene.id}-${idx}`,
        sceneId: scene.id,
        startSec: Number(localCursor.toFixed(2)),
        endSec: Number((localCursor + chunkDur).toFixed(2)),
        text: chunk,
      });
      localCursor += chunkDur;
    });

    cursor += duration;
  }

  return cues;
}

function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.floor((clamped % 1) * 1000);
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(
    2,
    "0"
  )}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function formatVttTimestamp(sec: number): string {
  return formatSrtTimestamp(sec).replace(",", ".");
}

export function exportCaptionsToSrt(cues: CaptionCue[]): string {
  return cues
    .map(
      (cue, idx) =>
        `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(
          cue.endSec
        )}\n${cue.text}\n`
    )
    .join("\n");
}

export function exportCaptionsToVtt(cues: CaptionCue[]): string {
  const body = cues
    .map(
      (cue) =>
        `${formatVttTimestamp(cue.startSec)} --> ${formatVttTimestamp(
          cue.endSec
        )}\n${cue.text}\n`
    )
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

export function getTotalProjectDuration(scenes: Scene[]): number {
  return scenes.reduce(
    (sum, s) => sum + Math.max(1, s.audioDurationSec || s.durationSec),
    0
  );
}
