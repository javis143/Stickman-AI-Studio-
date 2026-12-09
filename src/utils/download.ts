export function toSafeFilename(name: string, ext: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "stickman-video";
  const cleanExt = ext.replace(/^\./, "");
  return `${base}.${cleanExt}`;
}

export function getDownloadUrl(storageUrl: string, filename: string): string {
  if (storageUrl.startsWith("/storage/")) {
    return `/api/download?path=${encodeURIComponent(
      storageUrl
    )}&filename=${encodeURIComponent(filename)}`;
  }
  return storageUrl;
}

const inFlightBlobFetches = new Map<string, Promise<Blob>>();

async function fetchWithTimeout(
  url: string,
  timeoutMs = 45000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error(
        "Download timed out while fetching the video from the server. Please check your connection and try again."
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchVerifiedAssetBlob(
  storageUrl: string,
  filename: string
): Promise<Blob> {
  const endpoint = getDownloadUrl(storageUrl, filename);
  const existing = inFlightBlobFetches.get(endpoint);
  if (existing) {
    return existing;
  }

  const task = (async () => {
    const res = await fetchWithTimeout(endpoint, 45000);
    const ct = (res.headers.get("content-type") || "").toLowerCase();

    if (ct.includes("text/html")) {
      throw new Error(
        "Cloud Run authentication cookie check intercepted this file download inside the iframe. Please open the app in a new tab to download MP4 files instantly without restrictions."
      );
    }

    if (!res.ok) {
      throw new Error(`Could not download ${filename} (HTTP ${res.status}).`);
    }

    const rawBlob = await res.blob();
    if (rawBlob.size < 64) {
      throw new Error(`Downloaded file ${filename} was empty or incomplete.`);
    }

    if (filename.toLowerCase().endsWith(".mp4") && rawBlob.type !== "video/mp4") {
      return new Blob([rawBlob], { type: "video/mp4" });
    }
    return rawBlob;
  })();

  inFlightBlobFetches.set(endpoint, task);
  try {
    return await task;
  } finally {
    inFlightBlobFetches.delete(endpoint);
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): string {
  const typedBlob =
    filename.toLowerCase().endsWith(".mp4") && blob.type !== "video/mp4"
      ? new Blob([blob], { type: "video/mp4" })
      : blob;
  const blobUrl = window.URL.createObjectURL(typedBlob);
  const a = document.createElement("a");
  a.style.display = "none";
  a.href = blobUrl;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    window.URL.revokeObjectURL(blobUrl);
  }, 300000);
  return blobUrl;
}

export async function downloadVideoOrAsset(
  storageUrl: string,
  filename: string
): Promise<string> {
  if (storageUrl.startsWith("blob:")) {
    const a = document.createElement("a");
    a.style.display = "none";
    a.href = storageUrl;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 2000);
    return storageUrl;
  }

  const blob = await fetchVerifiedAssetBlob(storageUrl, filename);
  return triggerBlobDownload(blob, filename);
}

export async function downloadShortMp4WithVault(
  videoNumber: number,
  mp4Url: string | null,
  outputFilename: string,
  meta?: {
    durationSec?: number | null;
    width?: number | null;
    height?: number | null;
    fileSizeBytes?: number | null;
  }
): Promise<{
  readyBlobUrl: string;
  directServerUrl: string | null;
  fileSizeBytes: number | null;
}> {
  if (mp4Url && mp4Url.startsWith("blob:")) {
    const a = document.createElement("a");
    a.style.display = "none";
    a.href = mp4Url;
    a.download = outputFilename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 2000);
    return {
      readyBlobUrl: mp4Url,
      directServerUrl: null,
      fileSizeBytes: meta?.fileSizeBytes ?? null,
    };
  }

  const { getVideoFromVault, saveVideoToVault } = await import("./videoVault");

  // 1. Check IndexedDB Video Vault first
  const existingVault = await getVideoFromVault(videoNumber);
  if (
    existingVault?.mp4Blob &&
    existingVault.outputFilename === outputFilename &&
    (!meta?.fileSizeBytes || existingVault.fileSizeBytes === meta.fileSizeBytes)
  ) {
    const readyBlobUrl = triggerBlobDownload(
      existingVault.mp4Blob,
      outputFilename
    );
    return {
      readyBlobUrl,
      directServerUrl: null,
      fileSizeBytes: existingVault.fileSizeBytes,
    };
  }

  // 2. Fetch into a verified in-memory MP4 Blob (deduplicated + timeout guarded)
  if (mp4Url) {
    try {
      const blob = await fetchVerifiedAssetBlob(mp4Url, outputFilename);
      const readyBlobUrl = triggerBlobDownload(blob, outputFilename);

      void saveVideoToVault({
        videoNumber,
        outputFilename,
        mp4Blob: blob,
        durationSec: meta?.durationSec ?? null,
        width: meta?.width ?? null,
        height: meta?.height ?? null,
        fileSizeBytes: blob.size,
        savedAt: new Date().toISOString(),
      }).catch(() => {});

      return {
        readyBlobUrl,
        directServerUrl: null,
        fileSizeBytes: blob.size,
      };
    } catch (err) {
      if (existingVault?.mp4Blob) {
        const readyBlobUrl = triggerBlobDownload(
          existingVault.mp4Blob,
          outputFilename
        );
        return {
          readyBlobUrl,
          directServerUrl: null,
          fileSizeBytes: existingVault.fileSizeBytes,
        };
      }
      throw err;
    }
  }

  if (existingVault?.mp4Blob) {
    const readyBlobUrl = triggerBlobDownload(
      existingVault.mp4Blob,
      outputFilename
    );
    return {
      readyBlobUrl,
      directServerUrl: null,
      fileSizeBytes: existingVault.fileSizeBytes,
    };
  }

  throw new Error(
    `Video file ${outputFilename} is not available for download. Tap "Restore MP4 from Saved Script" to rebuild it.`
  );
}
