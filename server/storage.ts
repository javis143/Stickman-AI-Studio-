import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const STORAGE_ROOT = path.resolve(__dirname, "storage");
export const PROJECTS_FILE = path.join(STORAGE_ROOT, "projects.json");
export const CHARACTERS_FILE = path.join(STORAGE_ROOT, "characters.json");
export const AGENT_TELEMETRY_FILE = path.join(STORAGE_ROOT, "agent_telemetry.json");
export const SHORTS_STORE_FILE = path.join(STORAGE_ROOT, "shorts_studio.json");
export const VIDIQ_SEO_CACHE_FILE = path.join(STORAGE_ROOT, "vidiq_seo_cache.json");
export const AUDIO_DIR = path.join(STORAGE_ROOT, "audio");
export const IMAGES_DIR = path.join(STORAGE_ROOT, "images");
export const RENDERS_DIR = path.join(STORAGE_ROOT, "renders");
export const SHORTS_DIR = path.join(STORAGE_ROOT, "shorts");

export function ensureStorageDirs(): void {
  for (const dir of [STORAGE_ROOT, AUDIO_DIR, IMAGES_DIR, RENDERS_DIR, SHORTS_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
  if (!fs.existsSync(PROJECTS_FILE)) {
    fs.writeFileSync(PROJECTS_FILE, "[]", "utf8");
  }
  if (!fs.existsSync(CHARACTERS_FILE)) {
    fs.writeFileSync(CHARACTERS_FILE, "[]", "utf8");
  }
}

export function readJsonStore<T>(filePath: string, fallback: T): T {
  ensureStorageDirs();
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonStore<T>(filePath: string, data: T): void {
  ensureStorageDirs();
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

export function getRenderJobDir(jobId: string): string {
  const safeId = jobId.replace(/[^a-zA-Z0-9_-]/g, "");
  const dir = path.join(RENDERS_DIR, safeId);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function saveAudioFile(filename: string, buffer: Buffer): string {
  ensureStorageDirs();
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "");
  const fullPath = path.join(AUDIO_DIR, safeName);
  fs.writeFileSync(fullPath, buffer);
  return `/storage/audio/${safeName}`;
}

export function saveImageFile(filename: string, content: Buffer | string): string {
  ensureStorageDirs();
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "");
  const fullPath = path.join(IMAGES_DIR, safeName);
  fs.writeFileSync(fullPath, content);
  return `/storage/images/${safeName}`;
}
