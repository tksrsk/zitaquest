import { createColorLocator } from "./patternColors";

interface MindController {
  addImageTargetsFromBuffer(buffer: ArrayBuffer): void;
  detect(input: HTMLCanvasElement): Promise<{ featurePoints: unknown[] }>;
  match(points: unknown[], index: number): Promise<{ modelViewTransform: number[] | null }>;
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
  async function detectsPattern() {
    const { featurePoints } = await controller.detect(canvas);
    if (disposed) return false;
    const { modelViewTransform } = await controller.match(featurePoints, 0);
    return !disposed && Boolean(modelViewTransform);
  }

  return {
    async match(source: CanvasImageSource, width: number, height: number) {
      if (disposed || pending || !width || !height) return false;
      const scale = Math.min(canvas.width / width, canvas.height / height);
      const w = width * scale;
      const h = height * scale;
      context.fillStyle = "#000";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(source, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
      pending = true;
      try {
        if (await detectsPattern()) return true;
        if (disposed || !locateColor) return false;

        // Use the palette to position a second crop, then verify its original texture.
        const region = locateColor(canvas, canvas.width, canvas.height);
        if (!region) return false;
        context.fillStyle = "#000";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(source,
          (region.x - (canvas.width - w) / 2) / scale,
          (region.y - (canvas.height - h) / 2) / scale,
          region.width / scale, region.height / scale,
          canvas.width / 4, canvas.height / 4, canvas.width / 2, canvas.height / 2);
        return await detectsPattern();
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
