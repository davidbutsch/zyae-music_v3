import { createCanvas } from "canvas";

export type RGB = [number, number, number];

export const mix = (a: RGB, b: RGB, t: number) =>
  a.map((v, i) => Math.round(v + (b[i] - v) * t)) as RGB;

/** A seeded generator (xorshift), so a radio keeps its scene. */
export const seeded = (seed: number) => {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
};

/** 4×4 Bayer matrix: ordered dithering, the pixel-art way to draw a gradient. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (v) => (v + 0.5) / 16
);
export const dither = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)];

/**
 * A small picture drawn pixel by pixel, without smoothing, then enlarged with
 * square pixels: the scene's canvas.
 */
export class Pixels {
  data: Uint8ClampedArray;
  /** which pixels were drawn: the rest stay see-through (a layer over others) */
  drawn: Uint8Array;
  /** how opaque each drawn pixel is (0-255), for shaded strokes on a layer */
  opacity: Uint8Array;

  constructor(public width: number, public height: number) {
    this.data = new Uint8ClampedArray(width * height * 3);
    this.drawn = new Uint8Array(width * height);
    this.opacity = new Uint8Array(width * height);
  }

  /**
   * Puts a see-through pixel on a layer: its colour, at `alpha`. Where there is one
   * already, the more opaque stays.
   */
  shade(x: number, y: number, color: RGB, alpha: number) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const p = y * this.width + x;
    const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
    if (a <= this.opacity[p]) return;
    this.drawn[p] = 1;
    this.opacity[p] = a;
    this.data.set(color, p * 3);
  }

  get(x: number, y: number): RGB {
    const o = (y * this.width + x) * 3;
    return [this.data[o], this.data[o + 1], this.data[o + 2]];
  }

  set(x: number, y: number, color: RGB, alpha = 1) {
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.drawn[y * this.width + x] = 1;
    this.opacity[y * this.width + x] = 255;
    const o = (y * this.width + x) * 3;
    for (let i = 0; i < 3; i++)
      this.data[o + i] =
        alpha >= 1 ? color[i] : this.data[o + i] + (color[i] - this.data[o + i]) * alpha;
  }

  rect(x: number, y: number, w: number, h: number, color: RGB) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, color);
  }

  hline(x1: number, x2: number, y: number, color: RGB) {
    for (let x = Math.round(x1); x <= Math.round(x2); x++) this.set(x, y, color);
  }

  /** A one-pixel line (Bresenham): no anti-aliasing. */
  line(x0: number, y0: number, x1: number, y1: number, color: RGB) {
    [x0, y0, x1, y1] = [x0, y0, x1, y1].map(Math.round);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, color);
      if (x0 == x1 && y0 == y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** The picture enlarged `scale` times, square pixels, as a canvas (undrawn pixels see-through). */
  toCanvas(scale: number) {
    const canvas = createCanvas(this.width * scale, this.height * scale);
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y++)
      for (let x = 0; x < canvas.width; x++) {
        const p = Math.floor(y / scale) * this.width + Math.floor(x / scale);
        const s = p * 3;
        const o = (y * canvas.width + x) * 4;
        image.data[o] = this.data[s];
        image.data[o + 1] = this.data[s + 1];
        image.data[o + 2] = this.data[s + 2];
        image.data[o + 3] = this.opacity[p];
      }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
}
