import * as cv from "jsfeat";

const cornerPool: cv.Corner[] = [];

export async function loadPatternImage(source: string | File): Promise<HTMLImageElement> {
  const image = new Image();
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  try {
    image.src = url;
    await image.decode();
    return image;
  } finally {
    if (typeof source !== "string") URL.revokeObjectURL(url);
  }
}

function extractCorners(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  x = 0,
  y = 0,
) {
  const scale = Math.min(1, 640 / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  context.canvas.width = w;
  context.canvas.height = h;
  context.drawImage(source, x, y, width, height, 0, 0, w, h);
  const pixels = context.getImageData(0, 0, w, h);
  const gray = new cv.matrix_t(w, h, cv.U8C1_t);
  cv.imgproc.grayscale(pixels.data, w, h, gray);

  // FAST suppresses neighboring corners in each 2×2 block.
  const capacity = Math.ceil(w / 2) * Math.ceil(h / 2);
  while (cornerPool.length < capacity) cornerPool.push({ x: 0, y: 0, score: 0, angle: 0 });
  const count = cv.fast_corners.detect(gray, cornerPool, 20);
  const candidates = cornerPool.slice(0, count).sort((a, b) => b.score - a.score);
  const cells = new Uint8Array(25);
  const points: cv.Point[] = [];
  for (const point of candidates) {
    const cell = Math.floor(point.y * 5 / h) * 5 + Math.floor(point.x * 5 / w);
    if (cells[cell] >= 11) continue;
    cells[cell]++;
    points.push({ x: point.x, y: point.y });
  }

  return { width: w, height: h, points };
}

export async function preparePattern(file: File): Promise<string> {
  const image = await loadPatternImage(file);
  const context = document.createElement("canvas").getContext("2d")!;
  const features = extractCorners(context, image, image.naturalWidth, image.naturalHeight);
  if (features.points.length < 30) {
    throw new Error("図柄の特徴が少なすぎます。模様全体を明るい場所で大きく撮ってください。");
  }
  return context.canvas.toDataURL("image/jpeg", 0.76);
}

export function assessPatternCapture(
  context: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  frame: HTMLElement,
) {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;

  const view = video.getBoundingClientRect();
  const region = frame.getBoundingClientRect();
  if (!view.width || !view.height || !region.width || !region.height) return null;

  // Translate the visible guide through the same centered cover crop as the preview.
  const scale = Math.max(view.width / video.videoWidth, view.height / video.videoHeight);
  const left = view.left + (view.width - video.videoWidth * scale) / 2;
  const top = view.top + (view.height - video.videoHeight * scale) / 2;
  const x = Math.max(0, (region.left - left) / scale);
  const y = Math.max(0, (region.top - top) / scale);
  const width = Math.min(region.width / scale, video.videoWidth - x);
  const height = Math.min(region.height / scale, video.videoHeight - y);
  if (width < 32 || height < 32) return null;

  const features = extractCorners(context, video, width, height, x, y);
  if (features.points.length < 30) return "sparse";

  const quadrants = [0, 0, 0, 0];
  for (const point of features.points) {
    quadrants[Number(point.x >= features.width / 2) + 2 * Number(point.y >= features.height / 2)]++;
  }
  const xs = features.points.map(point => point.x);
  const ys = features.points.map(point => point.y);
  if (quadrants.filter(count => count >= 4).length < 3
    || Math.max(...xs) - Math.min(...xs) < features.width * .45
    || Math.max(...ys) - Math.min(...ys) < features.height * .45) return "clustered";

  return "ready";
}
