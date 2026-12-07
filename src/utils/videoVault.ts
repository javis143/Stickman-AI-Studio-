import type { ShortsVideoJob } from "../types/studio";
import { getDownloadUrl } from "./download";

const DB_NAME = "javi_shorts_vault";
const DB_VERSION = 1;
const STORE_NAME = "videos";

export interface VaultVideoEntry {
  videoNumber: number;
  outputFilename: string;
  mp4Blob: Blob;
  thumbBlob?: Blob | null;
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
  fileSizeBytes: number;
  savedAt: string;
}

export interface VaultSummaryItem {
  videoNumber: number;
  outputFilename: string;
  fileSizeBytes: number;
  savedAt: string;
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is unavailable in this browser."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "videoNumber" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error("Failed to open Video Vault database."));
  });
}

export async function saveVideoToVault(entry: VaultVideoEntry): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    store.put(entry);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Failed to save video to IndexedDB vault."));
    };
  });
}

export async function getVideoFromVault(
  videoNumber: number
): Promise<VaultVideoEntry | null> {
  try {
    const db = await openVaultDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(videoNumber);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as VaultVideoEntry | undefined) || null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

export async function listAllVaultVideos(): Promise<VaultVideoEntry[]> {
  try {
    const db = await openVaultDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        db.close();
        resolve(Array.isArray(req.result) ? (req.result as VaultVideoEntry[]) : []);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return [];
  }
}

export async function listVaultSummaries(): Promise<VaultSummaryItem[]> {
  const entries = await listAllVaultVideos();
  return entries.map((e) => ({
    videoNumber: e.videoNumber,
    outputFilename: e.outputFilename,
    fileSizeBytes: e.fileSizeBytes,
    savedAt: e.savedAt,
    durationSec: e.durationSec,
    width: e.width,
    height: e.height,
  }));
}

export async function deleteVideoFromVault(videoNumber: number): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(videoNumber);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore cleanup failures
  }
}

function isMp4MagicBuffer(buf: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buf);
  if (bytes.byteLength < 64) return false;
  const headerStr = String.fromCharCode(...bytes.slice(0, 32));
  return headerStr.includes("ftyp");
}

export async function fetchAndCacheMp4InVault(
  job: ShortsVideoJob
): Promise<VaultVideoEntry | null> {
  if (!job.mp4Url || job.mp4Url.startsWith("blob:")) return null;

  const endpoint = getDownloadUrl(job.mp4Url, job.outputFilename);
  const res = await fetch(endpoint, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok || ct.includes("text/html")) {
    return null;
  }

  const buffer = await res.arrayBuffer();
  if (!isMp4MagicBuffer(buffer)) {
    return null;
  }

  const mp4Blob = new Blob([buffer], { type: "video/mp4" });
  let thumbBlob: Blob | null = null;

  if (job.thumbnailUrl && !job.thumbnailUrl.startsWith("blob:")) {
    try {
      const thumbRes = await fetch(job.thumbnailUrl, {
        credentials: "same-origin",
      });
      if (thumbRes.ok) {
        const thumbCt = (thumbRes.headers.get("content-type") || "").toLowerCase();
        if (thumbCt.startsWith("image/")) {
          thumbBlob = await thumbRes.blob();
        }
      }
    } catch {
      // thumbnail cache is optional
    }
  }

  const entry: VaultVideoEntry = {
    videoNumber: job.videoNumber,
    outputFilename: job.outputFilename,
    mp4Blob,
    thumbBlob,
    durationSec: job.durationSec,
    width: job.width,
    height: job.height,
    fileSizeBytes: mp4Blob.size,
    savedAt: new Date().toISOString(),
  };

  await saveVideoToVault(entry);
  return entry;
}
