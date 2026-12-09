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

export function triggerBlobDownload(blob: Blob, filename: string): string {
  const blobUrl = window.URL.createObjectURL(blob);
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
  }, 120000);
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
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 2000);
    return storageUrl;
  }

  const endpoint = getDownloadUrl(storageUrl, filename);
  const res = await fetch(endpoint, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });

  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("text/html")) {
    throw new Error(
      "Cloud Run authentication cookie check intercepted this file download inside the iframe. Please open the app in a new tab to download MP4 files instantly without restrictions."
    );
  }

  if (!res.ok) {
    throw new Error(`Could not download ${filename} (HTTP ${res.status}).`);
  }

  const blob = await res.blob();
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
): Promise<{ readyBlobUrl: string; directServerUrl: string | null }> {
  if (mp4Url && mp4Url.startsWith("blob:")) {
    const a = document.createElement("a");
    a.style.display = "none";
    a.href = mp4Url;
    a.download = outputFilename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 2000);
    return {
      readyBlobUrl: mp4Url,
      directServerUrl: null,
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
    const readyBlobUrl = triggerBlobDownload(existingVault.mp4Blob, outputFilename);
    return {
      readyBlobUrl,
      directServerUrl: mp4Url && mp4Url.startsWith("/storage/") ? getDownloadUrl(mp4Url, outputFilename) : null,
    };
  }

  // 2. Fetch via fetch blob to guarantee zero proxy cookie-check redirection issues and trigger reliable blob download
  if (mp4Url && mp4Url.startsWith("/storage/")) {
    const endpoint = getDownloadUrl(mp4Url, outputFilename);
    try {
      const res = await fetch(endpoint, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && !ct.includes("text/html")) {
        const blob = await res.blob();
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
          directServerUrl: endpoint,
        };
      }
      if (ct.includes("text/html")) {
        throw new Error(
          "Cloud Run authentication cookie check intercepted this file download inside the iframe. Please open the app in a new tab to download MP4 files instantly without restrictions."
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("cookie check")) {
        throw err;
      }
    }
  }

  if (existingVault?.mp4Blob) {
    const readyBlobUrl = triggerBlobDownload(existingVault.mp4Blob, outputFilename);
    return {
      readyBlobUrl,
      directServerUrl: null,
    };
  }

  if (mp4Url) {
    const endpoint = getDownloadUrl(mp4Url, outputFilename);
    const res = await fetch(endpoint, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
    });
    if (res.ok) {
      const blob = await res.blob();
      const readyBlobUrl = triggerBlobDownload(blob, outputFilename);
      return {
        readyBlobUrl,
        directServerUrl: endpoint,
      };
    }
  }

  throw new Error(
    `Video file ${outputFilename} is not available for download. Tap "Restore MP4 from Saved Script" to rebuild it.`
  );
}
