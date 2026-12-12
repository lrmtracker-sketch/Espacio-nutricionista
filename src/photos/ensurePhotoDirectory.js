import { Directory, Filesystem } from "@capacitor/filesystem";

export async function ensurePhotoDirectory(filesystem = Filesystem) {
  try {
    await filesystem.stat({
      path: "photos",
      directory: Directory.Data
    });
  } catch (error) {
    if (error?.code !== "OS-PLUG-FILE-0008") throw error;
    await filesystem.mkdir({
      path: "photos",
      directory: Directory.Data,
      recursive: true
    });
  }
}
