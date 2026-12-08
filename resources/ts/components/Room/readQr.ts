import jsQR from "jsqr";

export function readQr(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  maxSize: number,
): string | null {
  const scale = Math.min(1, maxSize / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  context.canvas.width = w;
  context.canvas.height = h;
  context.drawImage(source, 0, 0, w, h);
  const pixels = context.getImageData(0, 0, w, h);
  return jsQR(pixels.data, w, h)?.data ?? null;
}

export async function readQrPhoto(file: File): Promise<string | null> {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const context = document.createElement("canvas").getContext("2d");
    if (!context) throw new Error("このブラウザでは画像を読み取れません。");
    return readQr(context, image, image.naturalWidth, image.naturalHeight, 1600);
  } finally {
    URL.revokeObjectURL(url);
  }
}
