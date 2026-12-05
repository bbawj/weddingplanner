// Downscale an image file in the browser so it's small enough to store and sync
// (Evolu copies every row to every device). Output: JPEG data URL, longest side <= MAX.
const MAX = 1600;
const QUALITY = 0.82;
const MAX_CHARS = 600_000; // leaves room under Evolu's maxMutationSize for the other columns

export async function resizeImage(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // JPEG has no alpha: flatten transparent PNGs onto white
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  // Evolu refuses changes over 640,000 bytes; step the quality down until the data URL fits.
  let dataUrl = "";
  for (let q = QUALITY; q >= 0.3; q -= 0.1) {
    dataUrl = canvas.toDataURL("image/jpeg", q);
    if (dataUrl.length <= MAX_CHARS) break;
  }
  return { dataUrl, width, height };
}
