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

export async function downloadVideoOrAsset(
  storageUrl: string,
  filename: string
): Promise<void> {
  const endpoint = getDownloadUrl(storageUrl, filename);

  // Verify the file exists with a fast HEAD check (no multi-MB body buffering in JS)
  const checkRes = await fetch(endpoint, { method: "HEAD" });
  if (!checkRes.ok) {
    throw new Error(`Could not download ${filename} (HTTP ${checkRes.status}).`);
  }

  // Hand off directly to the browser's native download manager (Content-Disposition: attachment)
  const a = document.createElement("a");
  a.style.display = "none";
  a.href = endpoint;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
