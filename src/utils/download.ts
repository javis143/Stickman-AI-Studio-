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

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const blobUrl = window.URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.style.display = "none";
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  // Keep blob URL alive long enough for Android Chrome's download writer to finish
  setTimeout(() => {
    window.URL.revokeObjectURL(blobUrl);
  }, 60000);
}

export async function downloadVideoOrAsset(
  storageUrl: string,
  filename: string
): Promise<void> {
  if (storageUrl.startsWith("blob:")) {
    const blobRes = await fetch(storageUrl);
    if (!blobRes.ok) {
      throw new Error(`Could not read cached video for ${filename}.`);
    }
    const blob = await blobRes.blob();
    triggerBlobDownload(blob, filename);
    return;
  }

  // Prefer direct static /storage/... URL first when available, or /api/download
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
      "Your browser blocked the studio session cookie for this file download. Open the app directly in a new Chrome tab and tap Download MP4 Alone."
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
  }
): Promise<{ savedToVault: boolean }> {
  const { getVideoFromVault, saveVideoToVault } = await import("./videoVault");

  // 1. Prefer server /storage file when available so we also refresh vault if missing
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
          "Your browser blocked the studio session cookie for this file download. Open the app directly in a new Chrome tab and tap Download MP4 Alone."
        );
      }
      if (res.ok) {
        const buffer = await res.arrayBuffer();
        if (!hasValidMagicBytes(buffer, outputFilename)) {
          throw new Error(
            `Downloaded payload for ${outputFilename} was not a valid MP4 file.`
          );
        }
        const blob = new Blob([buffer], { type: "video/mp4" });
        await saveVideoToVault({
          videoNumber,
          outputFilename,
          mp4Blob: blob,
          durationSec: meta?.durationSec ?? null,
          width: meta?.width ?? null,
          height: meta?.height ?? null,
          fileSizeBytes: blob.size,
          savedAt: new Date().toISOString(),
        }).catch(() => {});
        triggerBlobDownload(blob, outputFilename);
        return { savedToVault: true };
      }
    } catch (err) {
      // Fall through to IndexedDB vault if server returned 404 or network failed
      const vaultFallback = await getVideoFromVault(videoNumber);
      if (vaultFallback?.mp4Blob) {
        triggerBlobDownload(vaultFallback.mp4Blob, outputFilename);
        return { savedToVault: true };
      }
      throw err;
    }
  }

  // 2. Serve directly from IndexedDB Video Vault (e.g. after server container restart)
  const vaultEntry = await getVideoFromVault(videoNumber);
  if (vaultEntry?.mp4Blob) {
    triggerBlobDownload(vaultEntry.mp4Blob, outputFilename);
    return { savedToVault: true };
  }

  if (mp4Url && mp4Url.startsWith("blob:")) {
    await downloadVideoOrAsset(mp4Url, outputFilename);
    return { savedToVault: false };
  }

  throw new Error(
    `Video file ${outputFilename} is not cached in this browser's vault and is no longer on temporary server disk.`
  );
}
