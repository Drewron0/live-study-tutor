/**
 * Pure helpers for adaptive screen frames: decide whether the screen changed
 * enough to be worth sending, using a small grayscale thumbnail.
 */

export const THUMB_W = 160;
export const THUMB_H = 90;

/** Scale (w, h) down so the longer side is at most `max`; never upscale. */
export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/** RGBA pixels → luma (0..255), one byte per pixel. */
export function toLuma(rgba: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  }
  return out;
}

/** Fraction (0..1) of pixels whose luma differs by more than `pixelThreshold`. */
export function changedFraction(a: Uint8Array, b: Uint8Array, pixelThreshold = 24): number {
  if (a.length !== b.length || a.length === 0) return 1;
  let changed = 0;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > pixelThreshold) changed++;
  }
  return changed / a.length;
}

/**
 * True when the screen changed significantly. 0.3% of a 160×90 thumbnail is
 * about 43 pixels: a scroll, a new slide or a typed line counts; a blinking
 * caret does not.
 */
export function hasChanged(prev: Uint8Array | null, next: Uint8Array, minFraction = 0.003): boolean {
  return prev === null || changedFraction(prev, next) >= minFraction;
}

/** A marked area as fractions (0..1) of the screen. */
export interface AreaFraction {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Drag from (x0, y0) to (x1, y1), in fractions of the preview, → a normalised
 * area; null when it is too small to be a deliberate selection.
 */
export function dragToArea(x0: number, y0: number, x1: number, y1: number, minSize = 0.02): AreaFraction | null {
  const left = clamp01(Math.min(x0, x1));
  const top = clamp01(Math.min(y0, y1));
  const w = clamp01(Math.max(x0, x1)) - left;
  const h = clamp01(Math.max(y0, y1)) - top;
  return w < minSize || h < minSize ? null : { x: left, y: top, w, h };
}

/** Area fraction → whole source pixels inside a (width × height) frame. */
export function areaToPixels(a: AreaFraction, width: number, height: number) {
  const sx = Math.floor(a.x * width);
  const sy = Math.floor(a.y * height);
  return {
    sx,
    sy,
    sw: Math.max(1, Math.min(width - sx, Math.round(a.w * width))),
    sh: Math.max(1, Math.min(height - sy, Math.round(a.h * height))),
  };
}
