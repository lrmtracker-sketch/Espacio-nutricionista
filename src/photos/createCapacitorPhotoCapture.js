import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { ensurePhotoDirectory } from "./ensurePhotoDirectory.js";

export function createCapacitorPhotoCapture({
  localData,
  camera = Camera,
  filesystem = Filesystem
}) {
  if (!localData) throw new Error("Se requiere persistencia local para capturar fotos.");

  async function capturePhoto(ownerUid, patientId, followupId = "", caption = "") {
    const photo = await camera.getPhoto({
      quality: 80,
      width: 1024,
      height: 1024,
      correctOrientation: true,
      resultType: CameraResultType.Uri,
      source: CameraSource.Camera
    });
    if (!photo.path) throw new Error("La cámara no devolvió una ruta local.");

    const id = crypto.randomUUID();
    const localPath = `photos/${id}.jpg`;
    await ensurePhotoDirectory(filesystem);
    await filesystem.copy({
      from: photo.path,
      to: localPath,
      toDirectory: Directory.Data
    });
    const stat = await filesystem.stat({
      path: localPath,
      directory: Directory.Data
    });
    const saved = await localData.savePhoto(
      ownerUid,
      patientId,
      { localPath, mime: "image/jpeg", size: stat.size },
      followupId,
      caption
    );
    return saved.id;
  }

  return Object.freeze({ capturePhoto });
}
