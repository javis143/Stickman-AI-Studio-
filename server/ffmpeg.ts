import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export interface DiagnosticsReport {
  platform: string;
  arch: string;
  cpuCores: number;
  totalMemoryGb: number;
  freeMemoryGb: number;
  nodeVersion: string;
  pythonVersion: string | null;
  ffmpegAvailable: boolean;
  ffmpegVersion: string | null;
  ffprobeAvailable: boolean;
  hasLibx264: boolean;
  hasAac: boolean;
  geminiKeyConfigured: boolean;
  capabilities: {
    basicAnimation: boolean;
    render720p: boolean;
    render1080p: boolean;
    aiVoiceGeneration: boolean;
    aiScriptAndStoryboard: boolean;
  };
}

export interface ProbeSummary {
  verified: boolean;
  formatName: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string | null;
  fileSizeBytes: number;
}

async function runSimple(
  cmd: string,
  args: string[]
): Promise<{ ok: boolean; stdout: string }> {
  try {
    const { stdout } = await execFileAsync(cmd, args, { timeout: 10000 });
    return { ok: true, stdout: stdout.trim() };
  } catch {
    return { ok: false, stdout: "" };
  }
}

export async function getSystemDiagnostics(): Promise<DiagnosticsReport> {
  const [ffmpegRes, ffprobeRes, pythonRes, encodersRes] = await Promise.all([
    runSimple("ffmpeg", ["-version"]),
    runSimple("ffprobe", ["-version"]),
    runSimple("python3", ["--version"]),
    runSimple("ffmpeg", ["-encoders"]),
  ]);

  const ffmpegLine = ffmpegRes.ok ? ffmpegRes.stdout.split("\n")[0] || "" : null;
  const hasLibx264 = encodersRes.ok && encodersRes.stdout.includes("libx264");
  const hasAac = encodersRes.ok && encodersRes.stdout.includes(" aac ");
  const totalMemGb = Number((os.totalmem() / 1024 ** 3).toFixed(2));
  const freeMemGb = Number((os.freemem() / 1024 ** 3).toFixed(2));
  const geminiKey = process.env.GEMINI_API_KEY;
  const geminiKeyConfigured = Boolean(
    geminiKey && geminiKey !== "MY_GEMINI_API_KEY"
  );

  return {
    platform: `${os.type()} ${os.release()}`,
    arch: os.arch(),
    cpuCores: os.cpus().length,
    totalMemoryGb: totalMemGb,
    freeMemoryGb: freeMemGb,
    nodeVersion: process.version,
    pythonVersion: pythonRes.ok ? pythonRes.stdout : null,
    ffmpegAvailable: ffmpegRes.ok,
    ffmpegVersion: ffmpegLine,
    ffprobeAvailable: ffprobeRes.ok,
    hasLibx264,
    hasAac,
    geminiKeyConfigured,
    capabilities: {
      basicAnimation: true,
      render720p: ffmpegRes.ok && hasLibx264,
      render1080p: ffmpegRes.ok && hasLibx264 && totalMemGb >= 2,
      aiVoiceGeneration: geminiKeyConfigured,
      aiScriptAndStoryboard: geminiKeyConfigured,
    },
  };
}

export async function encodeMp4FromH264Stream(options: {
  h264Path: string;
  fps: number;
  audioWavPath: string | null;
  outputMp4Path: string;
  thumbnailPath: string;
}): Promise<{ logs: string }> {
  const { h264Path, fps, audioWavPath, outputMp4Path, thumbnailPath } = options;

  const streamSize = fs.existsSync(h264Path) ? fs.statSync(h264Path).size : 0;
  // Hardware WebCodecs encoders sometimes ignore low bitrate caps and emit >10 MB streams;
  // compacting with veryfast CRF 24 cuts download size by ~5x in a few seconds.
  const shouldCompact = streamSize > 4 * 1024 * 1024;

  const args: string[] = [
    "-y",
    "-fflags",
    "+genpts",
    "-r",
    String(fps),
    "-f",
    "h264",
    "-i",
    h264Path,
  ];

  if (audioWavPath && fs.existsSync(audioWavPath)) {
    args.push("-i", audioWavPath);
  }

  if (shouldCompact) {
    args.push(
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "24",
      "-pix_fmt",
      "yuv420p"
    );
  } else {
    args.push("-c:v", "copy");
  }

  if (audioWavPath && fs.existsSync(audioWavPath)) {
    args.push(
      "-af",
      "loudnorm=I=-14:TP=-1.0:LRA=11",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-shortest"
    );
  }

  args.push("-nostats", "-loglevel", "warning", "-movflags", "+faststart", outputMp4Path);

  const { stdout, stderr } = await execFileAsync("ffmpeg", args, {
    timeout: 900000,
    maxBuffer: 16 * 1024 * 1024,
  });

  if (!fs.existsSync(thumbnailPath)) {
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", outputMp4Path, "-vframes", "1", thumbnailPath],
      { timeout: 15000 }
    ).catch(() => {});
  }

  return { logs: [stdout, stderr].filter(Boolean).join("\n") };
}

export async function encodeMp4FromFrames(options: {
  framesDir: string;
  frameExt: "jpg" | "png" | "webp";
  fps: number;
  audioWavPath: string | null;
  outputMp4Path: string;
  thumbnailPath: string;
}): Promise<{ logs: string }> {
  const { framesDir, frameExt, fps, audioWavPath, outputMp4Path, thumbnailPath } =
    options;

  const inputPattern = path.join(framesDir, `frame_%05d.${frameExt}`);
  const args: string[] = [
    "-y",
    "-framerate",
    String(fps),
    "-i",
    inputPattern,
  ];

  if (audioWavPath && fs.existsSync(audioWavPath)) {
    args.push("-i", audioWavPath);
  }

  // Ensure even dimensions for yuv420p H.264 compatibility
  args.push(
    "-vf",
    "scale=trunc(iw/2)*2:trunc(ih/2)*2",
    "-c:v",
    "libx264",
    "-preset",
    "fast",
    "-crf",
    "20",
    "-pix_fmt",
    "yuv420p"
  );

  if (audioWavPath && fs.existsSync(audioWavPath)) {
    args.push(
      "-af",
      "loudnorm=I=-14:TP=-1.0:LRA=11",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-shortest"
    );
  }

  args.push("-nostats", "-loglevel", "warning", "-movflags", "+faststart", outputMp4Path);

  const { stdout, stderr } = await execFileAsync("ffmpeg", args, {
    timeout: 900000,
    maxBuffer: 16 * 1024 * 1024,
  });

  // Extract representative thumbnail frame (~18% into video)
  const files = fs
    .readdirSync(framesDir)
    .filter((f) => f.endsWith(`.${frameExt}`))
    .sort();
  if (files.length > 0) {
    const thumbIdx = Math.min(files.length - 1, Math.max(0, Math.floor(files.length * 0.18)));
    const sourceThumb = path.join(framesDir, files[thumbIdx]);
    await execFileAsync(
      "ffmpeg",
      ["-y", "-i", sourceThumb, "-vframes", "1", thumbnailPath],
      { timeout: 15000 }
    );
  }

  return { logs: [stdout, stderr].filter(Boolean).join("\n") };
}

export async function probeMp4File(filePath: string): Promise<ProbeSummary> {
  if (!fs.existsSync(filePath)) {
    throw new Error("Rendered MP4 file does not exist on disk.");
  }

  const stat = fs.statSync(filePath);
  if (stat.size < 1024) {
    throw new Error("Rendered MP4 file is unexpectedly small or empty.");
  }

  const { stdout } = await execFileAsync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_format",
      "-show_streams",
      "-of",
      "json",
      filePath,
    ],
    { timeout: 15000 }
  );

  const parsed = JSON.parse(stdout) as {
    format?: { format_name?: string; duration?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
    }>;
  };

  const videoStream = parsed.streams?.find((s) => s.codec_type === "video");
  const audioStream = parsed.streams?.find((s) => s.codec_type === "audio");

  if (!videoStream || !videoStream.width || !videoStream.height) {
    throw new Error("FFprobe could not verify a valid video stream.");
  }

  let fps = 24;
  if (videoStream.r_frame_rate) {
    const [num, den] = videoStream.r_frame_rate.split("/").map(Number);
    if (num && den) {
      fps = Math.round((num / den) * 100) / 100;
    }
  }

  return {
    verified: true,
    formatName: parsed.format?.format_name || "mp4",
    durationSec: Number(parsed.format?.duration || 0),
    width: videoStream.width,
    height: videoStream.height,
    fps,
    videoCodec: videoStream.codec_name || "h264",
    audioCodec: audioStream?.codec_name || null,
    fileSizeBytes: stat.size,
  };
}
