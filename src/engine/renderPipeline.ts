import { getDimensionsForConfig } from "../data/defaults";
import { buildMixedProjectAudioWavBytes } from "./audioMixer";
import {
  preloadProjectImages,
  renderProjectFrame,
} from "./stickmanRenderer";
import type {
  Project,
  QaCheckItem,
  RenderOutput,
  StickmanCharacter,
} from "../types/studio";
import { getTotalProjectDuration } from "../utils/captions";

export interface RenderProgress {
  stage: "preparing" | "frames" | "audio" | "encoding" | "verifying" | "done";
  percent: number;
  message: string;
}

interface WebCodecsChunk {
  byteLength: number;
  copyTo(destination: Uint8Array): void;
}

interface WebCodecsEncoder {
  readonly encodeQueueSize: number;
  configure(config: Record<string, unknown>): void;
  encode(frame: unknown, options?: { keyFrame?: boolean }): void;
  flush(): Promise<void>;
  close(): void;
}

interface WebCodecsEncoderConstructor {
  isConfigSupported(
    config: Record<string, unknown>
  ): Promise<{ supported?: boolean }>;
  new (init: {
    output: (chunk: WebCodecsChunk) => void;
    error: (err: unknown) => void;
  }): WebCodecsEncoder;
}

interface WebCodecsFrameConstructor {
  new (
    source: HTMLCanvasElement,
    init: { timestamp: number; duration: number }
  ): { close(): void };
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  externalSignal?: AbortSignal,
  timeoutMs = 45000,
  maxAttempts = 3
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (externalSignal?.aborted) {
      throw new Error("Render cancelled by user.");
    }

    const attemptController = new AbortController();
    const timer = setTimeout(() => attemptController.abort(), timeoutMs);
    const onExternalAbort = () => attemptController.abort();
    externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

    try {
      const res = await fetch(url, {
        ...init,
        signal: attemptController.signal,
      });
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);

      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 408)) {
        return res;
      }
      lastErr = new Error(`Upload failed with HTTP ${res.status}`);
    } catch (err) {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
      if (externalSignal?.aborted) {
        throw new Error("Render cancelled by user.");
      }
      lastErr = err;
    }

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, attempt * 600));
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error("Network upload failed after retries.");
}

async function tryRenderH264Stream(options: {
  jobId: string;
  project: Project;
  character: StickmanCharacter;
  companionCharacter?: StickmanCharacter;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  onProgress: (p: RenderProgress) => void;
  signal?: AbortSignal;
}): Promise<boolean> {
  const {
    jobId,
    project,
    character,
    companionCharacter,
    canvas,
    ctx,
    width,
    height,
    fps,
    totalFrames,
    onProgress,
    signal,
  } = options;

  const g = globalThis as unknown as {
    VideoEncoder?: WebCodecsEncoderConstructor;
    VideoFrame?: WebCodecsFrameConstructor;
  };
  if (!g.VideoEncoder || !g.VideoFrame) {
    return false;
  }

  const VideoEncoderCtor = g.VideoEncoder;
  const VideoFrameCtor = g.VideoFrame;

  const isHighRes = width * height > 921600;
  const codecCandidates = isHighRes
    ? ["avc1.42002a", "avc1.4d002a", "avc1.42001f"]
    : ["avc1.42001f", "avc1.42002a", "avc1.4d002a"];
  // 2D stickman vector line-art compresses cleanly at 650 kbps (720p) / 1.2 Mbps (1080p),
  // cutting upload size by ~4x vs 2.2+ Mbps
  const bitrate = isHighRes ? 1_200_000 : 650_000;

  let chosenConfig: Record<string, unknown> | null = null;
  for (const codec of codecCandidates) {
    for (const latencyMode of ["quality", "realtime"] as const) {
      try {
        const candidate: Record<string, unknown> = {
          codec,
          width,
          height,
          bitrate,
          bitrateMode: "variable",
          framerate: fps,
          latencyMode,
          avc: { format: "annexb" },
        };
        const support = await VideoEncoderCtor.isConfigSupported(candidate);
        if (support?.supported) {
          chosenConfig = candidate;
          break;
        }
      } catch {
        // Try next profile/mode
      }
    }
    if (chosenConfig) break;
  }

  if (!chosenConfig) {
    return false;
  }

  const encodedChunks: Uint8Array[] = [];
  let encoderError: unknown = null;
  let encoder: WebCodecsEncoder | null = null;

  try {
    encoder = new VideoEncoderCtor({
      output: (chunk) => {
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        if (bytes.length > 0) {
          encodedChunks.push(bytes);
        }
      },
      error: (err) => {
        encoderError = err;
      },
    });
    encoder.configure(chosenConfig);

    const frameDurationUs = Math.round(1_000_000 / fps);

    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) {
        throw new Error("Render cancelled by user.");
      }
      if (encoderError) {
        throw encoderError;
      }

      renderProjectFrame(
        ctx,
        project,
        character,
        i / fps,
        width,
        height,
        companionCharacter
      );

      while (encoder.encodeQueueSize > 6) {
        if (signal?.aborted) {
          throw new Error("Render cancelled by user.");
        }
        await new Promise((r) => setTimeout(r, 2));
      }

      const timestampUs = Math.round((i * 1_000_000) / fps);
      const videoFrame = new VideoFrameCtor(canvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });
      try {
        encoder.encode(videoFrame, { keyFrame: i % (fps * 2) === 0 });
      } finally {
        videoFrame.close();
      }

      if ((i & 3) === 3 || i === totalFrames - 1) {
        const pct = 5 + Math.round(((i + 1) / totalFrames) * 40);
        onProgress({
          stage: "frames",
          percent: pct,
          message: `Encoding frame ${i + 1} / ${totalFrames} (${width}×${height} @ ${fps}fps)`,
        });
        await yieldToUi();
      }
    }

    await encoder.flush();
    encoder.close();
    encoder = null;
  } catch (err) {
    try {
      encoder?.close();
    } catch {
      // Ignore close error
    }
    if (signal?.aborted) {
      throw err;
    }
    return false;
  }

  if (encoderError || encodedChunks.length === 0) {
    return false;
  }

  let totalBytes = 0;
  for (const c of encodedChunks) totalBytes += c.length;
  if (totalBytes < 512) {
    return false;
  }

  const h264Stream = new Uint8Array(totalBytes);
  let writeOffset = 0;
  for (const c of encodedChunks) {
    h264Stream.set(c, writeOffset);
    writeOffset += c.length;
  }

  // Verify Annex-B NAL start code prefix (0x00 0x00 0x01 or 0x00 0x00 0x00 0x01)
  const hasStartCode =
    (h264Stream[0] === 0 && h264Stream[1] === 0 && h264Stream[2] === 1) ||
    (h264Stream[0] === 0 &&
      h264Stream[1] === 0 &&
      h264Stream[2] === 0 &&
      h264Stream[3] === 1);
  if (!hasStartCode) {
    return false;
  }

  // Upload compact H.264 stream in 256 KB binary chunks for frequent progress feedback
  const chunkBytes = 256 * 1024;
  const totalChunks = Math.max(1, Math.ceil(h264Stream.length / chunkBytes));

  for (let cIdx = 0; cIdx < totalChunks; cIdx++) {
    const start = cIdx * chunkBytes;
    const end = Math.min(h264Stream.length, start + chunkBytes);
    const slice = h264Stream.subarray(start, end);

    const pct = 45 + Math.round(((cIdx + 1) / totalChunks) * 30);
    onProgress({
      stage: "frames",
      percent: pct,
      message: `Uploading compressed H.264 stream (${Math.round(
        end / 1024
      )} / ${Math.round(h264Stream.length / 1024)} KB)...`,
    });

    const uploadRes = await fetchWithRetry(
      `/api/render/${jobId}/video-h264?append=${cIdx > 0 ? "1" : "0"}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: slice.slice().buffer,
      },
      signal,
      45000,
      3
    );

    if (!uploadRes.ok) {
      const errData = (await uploadRes.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new Error(errData.error || "Failed to upload video stream.");
    }
  }

  return true;
}

function packBinaryFrameBatch(
  items: Array<{ index: number; bytes: Uint8Array }>
): ArrayBuffer {
  let totalSize = 0;
  for (const item of items) {
    totalSize += 8 + item.bytes.length;
  }
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);

  let offset = 0;
  for (const item of items) {
    view.setUint32(offset, item.index, true);
    view.setUint32(offset + 4, item.bytes.length, true);
    offset += 8;
    out.set(item.bytes, offset);
    offset += item.bytes.length;
  }
  return buffer;
}

async function renderBinaryFrameBatches(options: {
  jobId: string;
  project: Project;
  character: StickmanCharacter;
  companionCharacter?: StickmanCharacter;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  onProgress: (p: RenderProgress) => void;
  signal?: AbortSignal;
}): Promise<"webp" | "jpg"> {
  const {
    jobId,
    project,
    character,
    companionCharacter,
    canvas,
    ctx,
    width,
    height,
    fps,
    totalFrames,
    onProgress,
    signal,
  } = options;

  // Prefer WebP (~4-5x smaller for stickman graphics) when browser supports it
  renderProjectFrame(
    ctx,
    project,
    character,
    0,
    width,
    height,
    companionCharacter
  );
  const probeWebp = await canvasToBlobAsync(canvas, "image/webp", 0.8);
  const useWebp = Boolean(probeWebp && probeWebp.type === "image/webp");
  const mime = useWebp ? "image/webp" : "image/jpeg";
  const ext: "webp" | "jpg" = useWebp ? "webp" : "jpg";
  const quality = 0.8;

  const batchSize = 8;
  let batch: Array<{ index: number; bytes: Uint8Array }> = [];
  let pendingUpload: Promise<void> | null = null;

  const flushBatch = async (
    items: Array<{ index: number; bytes: Uint8Array }>,
    lastFrameIndex: number
  ) => {
    const payload = packBinaryFrameBatch(items);
    const uploadRes = await fetchWithRetry(
      `/api/render/${jobId}/frames-bin?ext=${ext}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: payload,
      },
      signal,
      45000,
      3
    );
    if (!uploadRes.ok) {
      const errData = (await uploadRes.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new Error(errData.error || "Failed to upload rendered frames.");
    }
    const pct = 6 + Math.round(((lastFrameIndex + 1) / totalFrames) * 64);
    onProgress({
      stage: "frames",
      percent: pct,
      message: `Uploaded frame ${lastFrameIndex + 1} / ${totalFrames} (${width}×${height} @ ${fps}fps)`,
    });
  };

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      throw new Error("Render cancelled by user.");
    }

    renderProjectFrame(
      ctx,
      project,
      character,
      i / fps,
      width,
      height,
      companionCharacter
    );
    const blob = await canvasToBlobAsync(canvas, mime, quality);
    if (!blob) {
      throw new Error("Failed to encode canvas frame.");
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    batch.push({ index: i, bytes });

    if ((i & 3) === 3 || i === totalFrames - 1) {
      const pct = 5 + Math.round(((i + 1) / totalFrames) * 58);
      onProgress({
        stage: "frames",
        percent: pct,
        message: `Rendering frame ${i + 1} / ${totalFrames} (${width}×${height} @ ${fps}fps)`,
      });
      await yieldToUi();
    }

    if (batch.length >= batchSize || i === totalFrames - 1) {
      if (pendingUpload) {
        await pendingUpload;
      }
      const batchToSend = batch;
      const lastIdx = i;
      batch = [];
      pendingUpload = flushBatch(batchToSend, lastIdx);
    }
  }

  if (pendingUpload) {
    await pendingUpload;
  }

  return ext;
}

export async function runRealMp4Render(options: {
  project: Project;
  character: StickmanCharacter;
  companionCharacter?: StickmanCharacter;
  onProgress: (p: RenderProgress) => void;
  signal?: AbortSignal;
}): Promise<RenderOutput> {
  const { project, character, companionCharacter, onProgress, signal } = options;

  if (project.scenes.length === 0) {
    throw new Error("Project has no scenes to render.");
  }

  onProgress({
    stage: "preparing",
    percent: 4,
    message: "Initializing FFmpeg render job...",
  });

  const startRes = await fetchWithRetry(
    "/api/render/start",
    { method: "POST" },
    signal,
    20000,
    2
  );
  if (!startRes.ok) {
    throw new Error("Could not initialize render job on server.");
  }
  const { jobId } = (await startRes.json()) as { jobId: string };

  const dims = getDimensionsForConfig(project.aspectRatio, project.resolution);
  const width = dims.width & ~1;
  const height = dims.height & ~1;
  const fps = project.fps || 24;
  const totalSec = getTotalProjectDuration(project.scenes);
  const totalFrames = Math.max(1, Math.ceil(totalSec * fps));

  onProgress({
    stage: "frames",
    percent: 5,
    message: `Loading illustrations & preparing ${width}×${height} canvas (${totalFrames} frames)...`,
  });
  await preloadProjectImages(project);
  await yieldToUi();

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is unavailable in this browser.");
  }

  let frameExt: "webp" | "jpg" = "jpg";
  const encodedViaWebCodecs = await tryRenderH264Stream({
    jobId,
    project,
    character,
    companionCharacter,
    canvas,
    ctx,
    width,
    height,
    fps,
    totalFrames,
    onProgress,
    signal,
  });

  if (!encodedViaWebCodecs) {
    frameExt = await renderBinaryFrameBatches({
      jobId,
      project,
      character,
      companionCharacter,
      canvas,
      ctx,
      width,
      height,
      fps,
      totalFrames,
      onProgress,
      signal,
    });
  }

  onProgress({
    stage: "audio",
    percent: 76,
    message: "Mixing narration, sound effects, and ducked background music...",
  });

  const mixed = await buildMixedProjectAudioWavBytes(project);
  const audioChunkBytes = 2 * 1024 * 1024;
  const totalAudioChunks = Math.max(
    1,
    Math.ceil(mixed.wavBytes.length / audioChunkBytes)
  );
  for (let cIdx = 0; cIdx < totalAudioChunks; cIdx++) {
    const start = cIdx * audioChunkBytes;
    const end = Math.min(mixed.wavBytes.length, start + audioChunkBytes);
    const slice = mixed.wavBytes.subarray(start, end);
    if (totalAudioChunks > 1) {
      onProgress({
        stage: "audio",
        percent: 76 + Math.round(((cIdx + 1) / totalAudioChunks) * 8),
        message: `Uploading mixed audio track (${Math.round(
          end / (1024 * 1024)
        )} / ${Math.max(1, Math.round(mixed.wavBytes.length / (1024 * 1024)))} MB)...`,
      });
    }
    const audioUploadRes = await fetchWithRetry(
      `/api/render/${jobId}/audio-bin?append=${cIdx > 0 ? "1" : "0"}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: slice.slice().buffer,
      },
      signal,
      60000,
      3
    );
    if (!audioUploadRes.ok) {
      throw new Error("Failed to upload mixed audio master.");
    }
  }

  onProgress({
    stage: "encoding",
    percent: 86,
    message: encodedViaWebCodecs
      ? "Muxing H.264 / AAC MP4 with FFmpeg..."
      : "Encoding H.264 / AAC MP4 with FFmpeg...",
  });

  const finalizeRes = await fetchWithRetry(
    `/api/render/${jobId}/finalize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fps, ext: frameExt }),
    },
    signal,
    900000,
    1
  );

  const finalizeData = (await finalizeRes.json()) as {
    jobId?: string;
    mp4Url?: string;
    thumbnailUrl?: string | null;
    audioUrl?: string | null;
    probe?: RenderOutput["probe"];
    logs?: string;
    error?: string;
  };

  if (!finalizeRes.ok || !finalizeData.mp4Url || !finalizeData.probe) {
    throw new Error(finalizeData.error || "FFmpeg encoding failed.");
  }

  onProgress({
    stage: "verifying",
    percent: 96,
    message: "Running FFprobe & automated QA verification...",
  });

  const allNarrationsPresent = project.scenes.every(
    (s) => s.narration.trim().length > 0
  );
  const allVoicesGenerated = project.scenes.every((s) => Boolean(s.audioUrl));
  const durationDelta = Math.abs(finalizeData.probe.durationSec - totalSec);

  const qaChecks: QaCheckItem[] = [
    {
      id: "qa-file",
      label: "Output MP4 verified on disk",
      passed:
        finalizeData.probe.verified &&
        finalizeData.probe.fileSizeBytes > 1024,
      detail: `${(finalizeData.probe.fileSizeBytes / 1024).toFixed(1)} KB (${
        finalizeData.probe.videoCodec
      } / ${finalizeData.probe.audioCodec || "no audio"})`,
    },
    {
      id: "qa-resolution",
      label: "Resolution & aspect ratio match",
      passed:
        Math.abs(finalizeData.probe.width - width) <= 2 &&
        Math.abs(finalizeData.probe.height - height) <= 2,
      detail: `${finalizeData.probe.width}×${finalizeData.probe.height} @ ${finalizeData.probe.fps}fps`,
    },
    {
      id: "qa-sync",
      label: "Timeline & audio duration sync",
      passed: durationDelta < 1.25,
      detail: `Rendered ${finalizeData.probe.durationSec.toFixed(
        2
      )}s vs timeline ${totalSec.toFixed(2)}s`,
    },
    {
      id: "qa-voiceover",
      label: "Scene narration voiceovers",
      passed: allVoicesGenerated && mixed.hasNarrationAudio,
      detail: allVoicesGenerated
        ? `All ${project.scenes.length} scenes voiced`
        : "Some scenes missing TTS audio — generate voices for full narration",
    },
    {
      id: "qa-clipping",
      label: "Audio headroom & anti-clipping",
      passed: mixed.peakLevel <= 0.995,
      detail: `Peak amplitude ${(mixed.peakLevel * 100).toFixed(1)}%`,
    },
    {
      id: "qa-captions",
      label: "Mobile-safe captions & script coverage",
      passed:
        allNarrationsPresent &&
        (!project.captionsEnabled || project.captions.length > 0),
      detail: project.captionsEnabled
        ? `${project.captions.length} timed caption cues`
        : "Captions disabled by user",
    },
  ];

  onProgress({
    stage: "done",
    percent: 100,
    message: "MP4 render and QA verification complete.",
  });

  return {
    jobId,
    mp4Url: finalizeData.mp4Url,
    thumbnailUrl: finalizeData.thumbnailUrl || null,
    audioUrl: finalizeData.audioUrl || null,
    renderedAt: new Date().toISOString(),
    probe: finalizeData.probe,
    qaChecks,
    logs: finalizeData.logs || "",
  };
}
