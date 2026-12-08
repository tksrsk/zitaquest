declare module "jsfeat" {
  export interface Point {
    x: number;
    y: number;
  }

  export interface Corner extends Point {
    score: number;
    angle: number;
  }

  export class matrix_t {
    constructor(cols: number, rows: number, type: number);
    data: Uint8Array | Float32Array;
  }

  export const U8C1_t: number;
  export const F32C1_t: number;
  export const imgproc: {
    grayscale(src: Uint8ClampedArray, width: number, height: number, dst: matrix_t): void;
    gaussian_blur(src: matrix_t, dst: matrix_t, size: number): void;
  };
  export const fast_corners: {
    detect(src: matrix_t, corners: Corner[], border: number): number;
  };
  export const orb: {
    describe(src: matrix_t, corners: Corner[], count: number, dst: matrix_t): void;
  };
  export const motion_model: { homography2d: new () => object };
  export class ransac_params_t {
    constructor(size: number, threshold: number, outlierRatio: number, probability: number);
  }
  export const motion_estimator: {
    ransac(params: ransac_params_t, kernel: object, from: Point[], to: Point[], count: number,
      model: matrix_t, mask: matrix_t, maxIterations: number): boolean;
  };
}
