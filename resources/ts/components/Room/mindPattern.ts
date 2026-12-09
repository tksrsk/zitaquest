import { createColorLocator } from "./patternColors";

interface MindController {
  addImageTargetsFromBuffer(buffer: ArrayBuffer): void;
  detect(input: HTMLCanvasElement): Promise<{ featurePoints: unknown[] }>;
  match(points: unknown[], index: number): Promise<{ modelViewTransform: number[][] | null }>;
  dispose(): void;
}

interface MindImage {
  Controller: new (options: { inputWidth: number; inputHeight: number }) => MindController;
  Compiler: new () => {
    compileImageTargets(images: HTMLImageElement[], progress: (percent: number) => void): Promise<unknown>;
    exportData(): Uint8Array;
  };
}

const moduleUrl = "https://cdn.jsdelivr.net/npm/mind-ar@1.2.5/dist/mindar-image.prod.js";
const compiledTargets = new Map<string, Promise<ArrayBuffer>>();
let loading: Promise<MindImage> | undefined;

function loadMindImage() {
  if (loading) return loading;

  loading = new Promise<MindImage>((resolve, reject) => {
    const script = document.createElement("script");
    script.type = "module";
    script.src = moduleUrl;
    script.onload = () => {
      const mindImage = (window as Window & { MINDAR?: { IMAGE?: MindImage } }).MINDAR?.IMAGE;
      if (mindImage) resolve(mindImage);
      else reject(new Error("MindAR did not initialize"));
    };
    script.onerror = () => reject(new Error("MindAR could not be downloaded"));
    document.head.appendChild(script);
  }).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export interface PatternAnchor {
  x: number;
  y: number;
  size: number;
  rotation: number[][];
  bearing: number;
  facing: number;
}

export function placeVideoAnchor(video: HTMLVideoElement, anchor: PatternAnchor): PatternAnchor {
  const scale = Math.max(video.clientWidth / video.videoWidth, video.clientHeight / video.videoHeight);
  const w = video.videoWidth * scale;
  const h = video.videoHeight * scale;
  return {
    ...anchor,
    size: anchor.size * w / video.clientWidth,
    x: .5 + (anchor.x - .5) * w / video.clientWidth,
    y: .5 + (anchor.y - .5) * h / video.clientHeight,
  };
}

export async function prepareMindPattern(image: HTMLImageElement, useColor: boolean) {
  const { Compiler, Controller } = await loadMindImage();
  const key = image.src;
  let compiled = compiledTargets.get(key);
  if (!compiled) {
    compiled = (async () => {
      const compiler = new Compiler();
      await compiler.compileImageTargets([image], () => {});
      return compiler.exportData().slice().buffer;
    })().catch(error => {
      compiledTargets.delete(key);
      throw error;
    });
    if (compiledTargets.size >= 4) {
      const oldest = compiledTargets.keys().next().value;
      if (oldest !== undefined) compiledTargets.delete(oldest);
    }
    compiledTargets.set(key, compiled);
  }
  const buffer = await compiled;
  const locateColor = useColor ? createColorLocator(image) : null;
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 720;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");

  const controller = new Controller({ inputWidth: canvas.width, inputHeight: canvas.height });
  try {
    controller.addImageTargetsFromBuffer(buffer);
  } catch (error) {
    controller.dispose();
    throw error;
  }
  let disposed = false;
  let pending = false;
  async function patternCenter(): Promise<PatternAnchor | null> {
    const { featurePoints } = await controller.detect(canvas);
    if (disposed) return null;
    const { modelViewTransform: pose } = await controller.match(featurePoints, 0);
    if (disposed || !pose) return null;

    const markerSize = Math.min(image.naturalWidth, image.naturalHeight);
    const centerX = image.naturalWidth / 2;
    const centerY = image.naturalHeight / 2 - markerSize * .28;
    const [x, y, depth] = pose.map(row => row[0] * centerX + row[1] * centerY - row[2] * markerSize * .48 + row[3]);
    if (depth <= 0) return null;
    const focal = canvas.height / (2 * Math.tan(Math.PI / 8));
    const rotation = pose.map(row => row.slice(0, 3));
    const cameraX = -(rotation[0][0] * x + rotation[1][0] * y + rotation[2][0] * depth);
    const cameraY = -(rotation[0][1] * x + rotation[1][1] * y + rotation[2][1] * depth);
    const cameraZ = -(rotation[0][2] * x + rotation[1][2] * y + rotation[2][2] * depth);
    const bearing = Math.atan2(cameraX, -cameraZ);
    // The upright guardian faces the bottom edge of a marker laid on the floor.
    const facing = Math.hypot(cameraX, cameraY) > markerSize * .1 ? Math.atan2(cameraX, cameraY) : 0;
    const center = {
      x: canvas.width / 2 + focal * x / depth,
      y: canvas.height / 2 + focal * y / depth,
      size: focal * markerSize * 1.5 / depth,
      rotation,
      bearing,
      facing,
    };
    return [center.x, center.y, center.size, center.bearing, center.facing].every(Number.isFinite) ? center : null;
  }

  return {
    async locate(source: CanvasImageSource, width: number, height: number) {
      if (disposed || pending || !width || !height) return null;
      const scale = Math.min(canvas.width / width, canvas.height / height);
      const w = width * scale;
      const h = height * scale;
      context.fillStyle = "#000";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(source, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      pending = true;
      try {
        const center = await patternCenter();
        const left = (canvas.width - w) / 2;
        const top = (canvas.height - h) / 2;
        if (center) return { ...center, x: (center.x - left) / w, y: (center.y - top) / h, size: center.size / w };
        if (disposed || !locateColor) return null;

        // Use the palette to position a second crop, then verify its original texture.
        const region = locateColor(canvas, canvas.width, canvas.height);
        if (!region) return null;
        context.fillStyle = "#000";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(source,
          (region.x - (canvas.width - w) / 2) / scale,
          (region.y - (canvas.height - h) / 2) / scale,
          region.width / scale, region.height / scale,
          canvas.width / 4, canvas.height / 4, canvas.width / 2, canvas.height / 2);
        const cropped = await patternCenter();
        if (!cropped) return null;
        return {
          ...cropped,
          size: cropped.size * 2 * region.width / (canvas.width * w),
          x: (region.x - left + (cropped.x / canvas.width - .25) * 2 * region.width) / w,
          y: (region.y - top + (cropped.y / canvas.height - .25) * 2 * region.height) / h,
        };
      } finally {
        pending = false;
        if (disposed) controller.dispose();
      }
    },
    dispose() {
      disposed = true;
      if (!pending) controller.dispose();
    },
  };
}
