const MAX_EDGE = 1024;
const JPEG_QUALITY = 0.8;

export async function compressImage(file) {
  if (!(file instanceof Blob)) throw new Error("La foto debe ser un archivo.");
  if (!file.type.startsWith("image/")) throw new Error("El archivo no es una imagen.");

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No se pudo comprimir la foto.");
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) {
        reject(new Error("No se pudo comprimir la foto."));
        return;
      }
      resolve(blob);
    }, "image/jpeg", JPEG_QUALITY);
  });
}
