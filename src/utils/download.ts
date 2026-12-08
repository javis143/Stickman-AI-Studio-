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

function hasValidMagicBytes(buf: ArrayBuffer, filename: string): boolean {
  const lower = filename.toLowerCase();
  const bytes = new Uint8Array(buf);
  if (lower.endsWith(".mp4")) {
    if (bytes.byteLength < 64) return false;
    // ISO Base Media File Format: 'ftyp' box typically at bytes 4..7 (or within first 32 bytes)
    const headerStr = String.fromCharCode(...bytes.slice(0, 32));
    return headerStr.includes("ftyp");
  }
  if (lower.endsWith(".zip")) {
    return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  }
  return bytes.byteLength > 0;
}

function resolveMimeType(filename: string, responseContentType: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".zip")) return "application/zip";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return responseContentType || "application/octet-stream";
}

function triggerAnchorDownload(href: string, filename: string): void {
  const a = document.createElement("a");
  a.style.position = "fixed";
  a.style.left = "-9999px";
  a.style.top = "0";
  a.style.opacity = "0";
  a.style.pointerEvents = "none";
  a.href = href;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
  }, 1500);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const blobUrl = window.URL.createObjectURL(blob);
  triggerAnchorDownload(blobUrl, filename);

  // Keep blob URL alive long enough for Android Chrome's download writer to finish
  setTimeout(() => {
    window.URL.revokeObjectURL(blobUrl);
  }, 120000);
}

export async function downloadVideoOrAsset(
  storageUrl: string,
  filename: string
): Promise<void> {
  if (storageUrl.startsWith("blob:")) {
    // Trigger synchronously when we already hold a blob URL so user gesture never expires
    triggerAnchorDownload(storageUrl, filename);
    return;
  }

  // Prefer direct static /storage/... URL via /api/download attachment route
  const endpoint = getDownloadUrl(storageUrl, filename);

  // IMPORTANT: Send session cookies ("same-origin") so Cloud Run / AI Studio auth proxy
  // does NOT intercept the request with the "Cookie check" HTML page!
  const res = await fetch(endpoint, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });

  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("text/html")) {
    throw new Error(
      "Your browser blocked the studio session cookie for this file download. Open the app directly in a new Chrome tab or tap 'Save .mp4 file' to download directly."
    );
  }

  if (!res.ok) {
    throw new Error(`Could not download ${filename} (HTTP ${res.status}).`);
  }

  const buffer = await res.arrayBuffer();
  if (!hasValidMagicBytes(buffer, filename)) {
    throw new Error(
      `Downloaded payload for ${filename} was not a valid media file (received ${ct || "unknown type"}). Please open the studio in a new tab and retry.`
    );
  }

  const mimeType = resolveMimeType(filename, ct);
  const blob = new Blob([buffer], { type: mimeType });
  triggerBlobDownload(blob, filename);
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
): Promise<{ savedToVault: boolean }> {
  // 0. If caller already holds a ready blob URL, trigger synchronously with zero awaits
  if (mp4Url && mp4Url.startsWith("blob:")) {
    triggerAnchorDownload(mp4Url, outputFilename);
    return { savedToVault: true };
  }

  const { getVideoFromVault, saveVideoToVault } = await import("./videoVault");

  // 1. Check IndexedDB Video Vault first if it matches the latest file size (keeps user gesture active!)
  const existingVault = await getVideoFromVault(videoNumber);
  if (
    existingVault?.mp4Blob &&
    existingVault.outputFilename === outputFilename &&
    (!meta?.fileSizeBytes || existingVault.fileSizeBytes === meta.fileSizeBytes)
  ) {
    triggerBlobDownload(existingVault.mp4Blob, outputFilename);
    return { savedToVault: true };
  }

  // 2. Otherwise fetch from server /api/download and cache to vault in background
  if (mp4Url && !mp4Url.startsWith("blob:")) {
    try {
      const endpoint = getDownloadUrl(mp4Url, outputFilename);
      const res = await fetch(endpoint, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("text/html")) {
        throw new Error(
          "Your browser blocked the studio session cookie for this file download. Open the app directly in a new Chrome tab or tap 'Save .mp4 file' to download directly."
        );
      }
      if (!res.ok) {
        throw new Error(`Could not download ${outputFilename} (HTTP ${res.status}).`);
      }

      const buffer = await res.arrayBuffer();
      if (!hasValidMagicBytes(buffer, outputFilename)) {
        throw new Error(
          `Downloaded payload for ${outputFilename} was not a valid MP4 file.`
        );
      }
      const blob = new Blob([buffer], { type: "video/mp4" });
      // Trigger download immediately before background IndexedDB persistence
      triggerBlobDownload(blob, outputFilename);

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

      return { savedToVault: true };
    } catch (err) {
      if (existingVault?.mp4Blob) {
        triggerBlobDownload(existingVault.mp4Blob, outputFilename);
        return { savedToVault: true };
      }
      throw err;
    }
  }

  if (existingVault?.mp4Blob) {
    triggerBlobDownload(existingVault.mp4Blob, outputFilename);
    return { savedToVault: true };
  }

  throw new Error(
    `Video file ${outputFilename} is not cached in this browser's vault and is no longer on temporary server disk.`
  );
}
