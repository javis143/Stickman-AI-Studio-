const sceneImageCacheStore = new Map<string, string>();

export function getSceneImageCacheKey(
  topic: string,
  sceneTitle: string,
  imagePrompt: string,
  visualStyle: string,
  imageMode = "auto"
): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, "_");
  return `${norm(topic)}|${norm(sceneTitle)}|${norm(imagePrompt)}|${norm(
    visualStyle
  )}|${norm(imageMode)}`;
}

export function getCachedSceneImage(
  topic: string,
  sceneTitle: string,
  imagePrompt: string,
  visualStyle: string,
  imageMode = "auto"
): string | undefined {
  const key = getSceneImageCacheKey(
    topic,
    sceneTitle,
    imagePrompt,
    visualStyle,
    imageMode
  );
  return sceneImageCacheStore.get(key);
}

export function setCachedSceneImage(
  topic: string,
  sceneTitle: string,
  imagePrompt: string,
  visualStyle: string,
  imageUrl: string,
  imageMode = "auto"
): void {
  const key = getSceneImageCacheKey(
    topic,
    sceneTitle,
    imagePrompt,
    visualStyle,
    imageMode
  );
  sceneImageCacheStore.set(key, imageUrl);
}
