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
  }

  export const U8C1_t: number;
  export const imgproc: {
    grayscale(src: Uint8ClampedArray, width: number, height: number, dst: matrix_t): void;
  };
  export const fast_corners: {
    detect(src: matrix_t, corners: Corner[], border: number): number;
  };
}
