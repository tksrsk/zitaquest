interface ColorSample {
  x: number;
  y: number;
  warm: number;
  cool: number;
}

interface ColorRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

const tolerance = .16;
const sampleWidth = 80;
const sampleHeight = 60;

function sampleColors(pixels: ImageData): ColorSample[] {
  const samples: ColorSample[] = [];
  for (let i = 0; i < pixels.width * pixels.height; i++) {
    const [r, g, b] = [pixels.data[i * 4], pixels.data[i * 4 + 1], pixels.data[i * 4 + 2]];
    const sum = r + g + b;
    if (sum < 54 || Math.max(r, g, b) - Math.min(r, g, b) < 15) continue;

    // Normalize channel differences by intensity so a darker copy retains its hue.
    const warm = (r - g) / sum;
    const cool = (b - g) / sum;
    if (Math.hypot(warm, cool) < .065) continue;
    samples.push({ x: i % pixels.width, y: Math.floor(i / pixels.width), warm, cool });
  }
  return samples;
}

function colorDistance(a: ColorSample, b: ColorSample) {
  return Math.hypot(a.warm - b.warm, a.cool - b.cool);
}

export function createColorLocator(image: HTMLImageElement) {
  const sample = document.createElement("canvas");
  sample.width = sampleWidth;
  sample.height = sampleHeight;
  const context = sample.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0, sampleWidth, sampleHeight);
  const pixels = sampleColors(context.getImageData(0, 0, sampleWidth, sampleHeight));

  const bins = new Map<string, { sumWarm: number; sumCool: number; count: number }>();
  for (const pixel of pixels) {
    const key = Math.round(pixel.warm / .1) + ":" + Math.round(pixel.cool / .1);
    const bin = bins.get(key) ?? { sumWarm: 0, sumCool: 0, count: 0 };
    bin.sumWarm += pixel.warm;
    bin.sumCool += pixel.cool;
    bin.count++;
    bins.set(key, bin);
  }
  const colors: ColorSample[] = [];
  for (const bin of Array.from(bins.values()).sort((a, b) => b.count - a.count)) {
    if (bin.count < sampleWidth * sampleHeight * .035) break;
    const color = { x: 0, y: 0, warm: bin.sumWarm / bin.count, cool: bin.sumCool / bin.count };
    if (colors.every(other => colorDistance(color, other) > tolerance * 1.4)) colors.push(color);
    if (colors.length === 2) break;
  }
  if (!colors.length) return null;

  const stride = sampleWidth + 1;
  const integral = new Float32Array(stride * (sampleHeight + 1));
  return (source: CanvasImageSource, width: number, height: number): ColorRegion | null => {
    context.drawImage(source, 0, 0, sampleWidth, sampleHeight);
    const frame = sampleColors(context.getImageData(0, 0, sampleWidth, sampleHeight));
    integral.fill(0);
    for (const pixel of frame) {
      const distance = Math.min(...colors.map(color => colorDistance(pixel, color)));
      if (distance < tolerance) integral[(pixel.y + 1) * stride + pixel.x + 1] = 1 - distance / tolerance;
    }
    for (let y = 1; y <= sampleHeight; y++) {
      for (let x = 1; x <= sampleWidth; x++) {
        const index = y * stride + x;
        integral[index] += integral[index - 1] + integral[index - stride] - integral[index - stride - 1];
      }
    }

    let best: ColorRegion | null = null;
    let bestScore = .095;
    for (const fraction of [.28, .42, .58]) {
      const w = Math.round(sampleWidth * fraction);
      const h = Math.round(sampleHeight * fraction);
      for (let y = 0; y + h <= sampleHeight; y += 2) {
        for (let x = 0; x + w <= sampleWidth; x += 2) {
          const upper = y * stride + x;
          const lower = (y + h) * stride + x;
          const density = (integral[lower + w] - integral[lower] - integral[upper + w] + integral[upper]) / (w * h);
          const score = density * Math.sqrt(fraction);
          if (score <= bestScore) continue;
          bestScore = score;
          best = { x: x / sampleWidth * width, y: y / sampleHeight * height, width: w / sampleWidth * width, height: h / sampleHeight * height };
        }
      }
    }
    return best;
  };
}
