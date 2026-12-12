function getLocalPhotoId(photo) {
  const path = typeof photo === "string" ? photo : photo?.path;
  if (typeof path !== "string") return null;
  if (path.startsWith("local://")) return path.slice("local://".length);
  if (path.includes("/") || path.includes(":")) return null;
  return path;
}

export function resolveProgressPhotosForSync(progressPhotos, currentPhotos = []) {
  if (!Array.isArray(progressPhotos)) return progressPhotos;

  const syncedPhotosById = new Map(
    (Array.isArray(currentPhotos) ? currentPhotos : [])
      .filter(photo => photo && typeof photo === "object" && photo.id && photo.path)
      .map(photo => [photo.id, photo])
  );

  return progressPhotos.flatMap(photo => {
    const localPhotoId = getLocalPhotoId(photo);
    if (!localPhotoId) return [photo];

    const syncedPhoto = syncedPhotosById.get(localPhotoId);
    if (!syncedPhoto) return [];
    if (typeof photo === "string") return [syncedPhoto];
    return [{ ...photo, id: syncedPhoto.id, path: syncedPhoto.path }];
  });
}
