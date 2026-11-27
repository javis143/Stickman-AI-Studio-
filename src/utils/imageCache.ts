const sceneImageCacheStore = new Map<string, string>();

export function getSceneImageCacheKey(
  topic: string,
  sceneTitle: string,
  imagePrompt: string,
  visualStyle: string
): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "_");
  return `${norm(topic)}|${norm(sceneTitle)}|${norm(imagePrompt)}|${norm(visualStyle)}`;
}

export function getCachedSceneImage(
  topic: string,
  sceneTitle: string,
  imagePrompt: string,
  visualStyle: string
): string | undefined {
  const key = getSceneImageCacheKey(topic, sceneTitle, imagePrompt, visualStyle);
  return sceneImageCacheStore.get(key);
}

export function setCachedSceneImage(
  topic: string,
  sceneTitle: string,
  imagePrompt: string,
  visualStyle: string,
  imageUrl: string
): void {
  const key = getSceneImageCacheKey(topic, sceneTitle, imagePrompt, visualStyle);
  sceneImageCacheStore.set(key, imageUrl);
}
