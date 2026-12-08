import * as cv from "jsfeat";

interface Features {
  points: cv.Point[];
  descriptors: Uint32Array;
  width: number;
  height: number;
}

const cornerPool: cv.Corner[] = [];
const wordsPerDescriptor = 8;
const minimumMatches = 12;

interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
}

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

function extract(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  maxSize: number,
  describe = true,
  region?: Region,
): Features {
  const scale = Math.min(1, maxSize / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  context.canvas.width = w;
  context.canvas.height = h;
  const { x, y, width: sourceWidth, height: sourceHeight } = region ?? { x: 0, y: 0, width, height };
  context.drawImage(source, x, y, sourceWidth, sourceHeight, 0, 0, w, h);
  const pixels = context.getImageData(0, 0, w, h);
  const gray = new cv.matrix_t(w, h, cv.U8C1_t);
  cv.imgproc.grayscale(pixels.data, w, h, gray);

  // FAST suppresses neighboring corners in each 2×2 block.
  const capacity = Math.ceil(w / 2) * Math.ceil(h / 2);
  while (cornerPool.length < capacity) cornerPool.push({ x: 0, y: 0, score: 0, angle: 0 });
  const count = cv.fast_corners.detect(gray, cornerPool, 20);
  const candidates = cornerPool.slice(0, count).sort((a, b) => b.score - a.score);
  const cells = new Uint8Array(25);
  const points: cv.Corner[] = [];
  for (const point of candidates) {
    const cell = Math.floor(point.y * 5 / h) * 5 + Math.floor(point.x * 5 / w);
    if (cells[cell] >= 11) continue;
    cells[cell]++;
    points.push({ ...point, angle: describe ? orientation(gray.data, w, point) : 0 });
  }

  if (!describe) return { width: w, height: h, points, descriptors: new Uint32Array(0) };

  const descriptors = new cv.matrix_t(32, Math.max(1, points.length), cv.U8C1_t);
  if (points.length) {
    const smooth = new cv.matrix_t(w, h, cv.U8C1_t);
    cv.imgproc.gaussian_blur(gray, smooth, 5);
    cv.orb.describe(smooth, points, points.length, descriptors);
  }
  return { width: w, height: h, points, descriptors: new Uint32Array(descriptors.data.buffer, 0, points.length * wordsPerDescriptor) };
}

function orientation(pixels: Uint8Array | Float32Array, stride: number, point: cv.Point) {
  let horizontal = 0;
  let vertical = 0;
  for (let y = -8; y <= 8; y++) {
    const radius = Math.floor(Math.sqrt(64 - y * y));
    for (let x = -radius; x <= radius; x++) {
      const value = pixels[(point.y + y) * stride + point.x + x];
      horizontal += x * value;
      vertical += y * value;
    }
  }
  return Math.atan2(vertical, horizontal);
}

function bitCount(value: number) {
  value -= (value >>> 1) & 0x55555555;
  value = (value & 0x33333333) + ((value >>> 2) & 0x33333333);
  return (((value + (value >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function match(reference: Features, frame: Features) {
  const matches: Array<{ target: number; scene: number; distance: number }> = [];
  for (let target = 0; target < reference.points.length; target++) {
    let first = 257;
    let second = 257;
    let best = -1;
    for (let scene = 0; scene < frame.points.length; scene++) {
      let distance = 0;
      for (let i = 0; i < wordsPerDescriptor; i++) {
        distance += bitCount(reference.descriptors[target * wordsPerDescriptor + i] ^ frame.descriptors[scene * wordsPerDescriptor + i]);
      }
      if (distance < first) {
        second = first;
        first = distance;
        best = scene;
      } else if (distance < second) {
        second = distance;
      }
    }
    if (best >= 0 && first < 72 && first < 0.77 * second) matches.push({ target, scene: best, distance: first });
  }
  const used = new Set<number>();
  const from: cv.Point[] = [];
  const to: cv.Point[] = [];
  matches.sort((a, b) => a.distance - b.distance).forEach(({ target, scene }) => {
    if (used.has(scene)) return;
    used.add(scene);
    from.push(reference.points[target]);
    to.push(frame.points[scene]);
  });

  if (from.length < minimumMatches) return false;
  const mask = new cv.matrix_t(from.length, 1, cv.U8C1_t);
  const transform = new cv.matrix_t(3, 3, cv.F32C1_t);
  const params = new cv.ransac_params_t(4, 4, 0.6, 0.99);
  if (!cv.motion_estimator.ransac(params, new cv.motion_model.homography2d(), from, to, from.length, transform, mask, 240)) return false;

  const inliers = from.filter((_, index) => mask.data[index]);
  if (inliers.length < minimumMatches || inliers.length < from.length * 0.45) return false;
  const xs = inliers.map(point => point.x);
  const ys = inliers.map(point => point.y);
  return Math.max(...xs) - Math.min(...xs) > reference.width * 0.22
    && Math.max(...ys) - Math.min(...ys) > reference.height * 0.22;
}

export async function preparePattern(file: File): Promise<string> {
  const image = await loadPatternImage(file);
  const context = document.createElement("canvas").getContext("2d")!;
  const features = extract(context, image, image.naturalWidth, image.naturalHeight, 640, false);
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

  const resize = Math.min(1, 640 / Math.max(width, height));
  const crop = document.createElement("canvas");
  crop.width = Math.round(width * resize);
  crop.height = Math.round(height * resize);
  crop.getContext("2d")!.drawImage(video, x, y, width, height, 0, 0, crop.width, crop.height);

  const features = extract(context, crop, crop.width, crop.height, 640, false);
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

function visibleVideoRegion(video: HTMLVideoElement): Region {
  const width = video.clientWidth;
  const height = video.clientHeight;
  if (!width || !height) return { x: 0, y: 0, width: video.videoWidth, height: video.videoHeight };

  // The full-screen player uses object-fit: cover to crop the camera image.
  const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
  const visibleWidth = width / scale;
  const visibleHeight = height / scale;
  return {
    x: Math.max(0, (video.videoWidth - visibleWidth) / 2),
    y: Math.max(0, (video.videoHeight - visibleHeight) / 2),
    width: visibleWidth,
    height: visibleHeight,
  };
}

export function createPatternDetector(image: HTMLImageElement) {
  const context = document.createElement("canvas").getContext("2d")!;
  const references = [640, 480, 340, 240, 170, 120]
    .map(size => extract(context, image, image.naturalWidth, image.naturalHeight, size))
    .filter(features => features.points.length >= minimumMatches);

  const matches = (source: CanvasImageSource, region: Region, size: number) => {
    const frame = extract(context, source, region.width, region.height, size, true, region);
    return frame.points.length >= minimumMatches && references.some(reference => match(reference, frame));
  };

  return (source: CanvasImageSource, width: number, height: number) => {
    const video = source instanceof HTMLVideoElement ? source : undefined;
    const visible = video ? visibleVideoRegion(video) : { x: 0, y: 0, width, height };
    const focus = {
      x: visible.x + visible.width * .2,
      y: visible.y + visible.height * (video ? .195 : .25),
      width: visible.width * .6,
      height: visible.height * .5,
    };

    // Keep details around the aiming guide at their original resolution when possible.
    return matches(source, focus, 640) || matches(source, visible, 480);
  };
}
