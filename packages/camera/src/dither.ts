// Pure integer steps of the photo pipeline. Only floor, min, and max are used from Math, and
// every division that feeds a value is rounded by an explicit rule from requirements R2 and R3.
// Spec: camera-to-sprite, design C3. Requirements R2.1 to R2.10, R3.1 to R3.9.
import type { Result } from "@retrogenie/console";
import { type CameraError, err, ok } from "./types";

export interface SquareRegion {
  readonly x: number;
  readonly y: number;
  readonly side: number;
}

// Fields are optional because a missing field is a bad_crop, not a type error (R2.3).
export interface RawCrop {
  readonly x?: unknown;
  readonly y?: unknown;
  readonly side?: unknown;
}

export function cropSquare(
  width: number,
  height: number,
  crop: RawCrop | undefined,
): Result<SquareRegion, CameraError> {
  if (crop === undefined) {
    const side = Math.min(width, height);
    return ok({
      x: Math.floor((width - side) / 2),
      y: Math.floor((height - side) / 2),
      side,
    });
  }
  const { x, y, side } = crop;
  if (typeof x !== "number" || typeof y !== "number" || typeof side !== "number") {
    return err("bad_crop");
  }
  if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(side)) {
    return err("bad_crop");
  }
  if (side < 1 || x < 0 || y < 0 || x + side > width || y + side > height) {
    return err("bad_crop");
  }
  return ok({ x, y, side });
}

// Composites the pixel over opaque white, then takes its luma. The fast path for alpha 255
// is not needed: the composite of a channel at alpha 255 is the channel itself.
export function compositeLuma(data: ArrayLike<number>, offset: number): number {
  const a = data[offset + 3] as number;
  const comp = (c: number): number => Math.floor((c * a + 255 * (255 - a)) / 255);
  const r = comp(data[offset] as number);
  const g = comp(data[offset + 1] as number);
  const b = comp(data[offset + 2] as number);
  return (77 * r + 150 * g + 29 * b + 128) >> 8;
}

function byteOffset(width: number, region: SquareRegion, x: number, y: number): number {
  return ((region.y + y) * width + region.x + x) * 4;
}

export function lumaHistogram(
  data: ArrayLike<number>,
  width: number,
  region: SquareRegion,
): Uint32Array {
  const bins = new Uint32Array(256);
  for (let y = 0; y < region.side; y++) {
    for (let x = 0; x < region.side; x++) {
      const luma = compositeLuma(data, byteOffset(width, region, x, y));
      bins[luma] = (bins[luma] as number) + 1;
    }
  }
  return bins;
}

// Smallest level whose cumulative count, times 100, reaches percent times the total.
function percentileLevel(histogram: Uint32Array, total: number, percent: number): number {
  let cumulative = 0;
  for (let v = 0; v < 256; v++) {
    cumulative += histogram[v] as number;
    if (cumulative * 100 >= percent * total) return v;
  }
  return 255;
}

export function stretchLevels(
  histogram: Uint32Array,
  total: number,
): { low: number; high: number } {
  return {
    low: percentileLevel(histogram, total, 2),
    high: percentileLevel(histogram, total, 98),
  };
}

export function stretchTable(low: number, high: number): Uint8Array {
  const table = new Uint8Array(256);
  for (let l = 0; l < 256; l++) {
    if (high <= low) {
      table[l] = l;
    } else if (l <= low) {
      table[l] = 0;
    } else if (l >= high) {
      table[l] = 255;
    } else {
      table[l] = Math.floor(((l - low) * 255) / (high - low));
    }
  }
  return table;
}

export function downscaleArea(
  data: ArrayLike<number>,
  width: number,
  region: SquareRegion,
  table: Uint8Array,
  size: number,
): Uint8Array {
  const out = new Uint8Array(size * size);
  const s = region.side;
  for (let ty = 0; ty < size; ty++) {
    const y0 = Math.floor((ty * s) / size);
    const y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * s) / size));
    for (let tx = 0; tx < size; tx++) {
      const x0 = Math.floor((tx * s) / size);
      const x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * s) / size));
      let sum = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          sum += table[compositeLuma(data, byteOffset(width, region, x, y))] as number;
        }
      }
      const n = (x1 - x0) * (y1 - y0);
      out[ty * size + tx] = Math.floor((2 * sum + n) / (2 * n));
    }
  }
  return out;
}

// Error diffusion in row-major order. Shares are truncated toward zero, and working values are
// clamped only when a cell is visited, never when a share is added.
export function atkinsonDither(gray: Uint8Array, size: number): Uint8Array {
  const work = Int32Array.from(gray.subarray(0, size * size));
  const out = new Uint8Array(size * size);
  const targets: readonly (readonly [number, number])[] = [
    [1, 0],
    [2, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
    [0, 2],
  ];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const v = Math.min(255, Math.max(0, work[i] as number));
      const shade = v >= 213 ? 0 : v >= 128 ? 1 : v >= 43 ? 2 : 3;
      const level = v >= 213 ? 255 : v >= 128 ? 170 : v >= 43 ? 85 : 0;
      const share = ((v - level) / 8) | 0;
      for (const [dx, dy] of targets) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
          const j = ny * size + nx;
          work[j] = (work[j] as number) + share;
        }
      }
      out[i] = shade;
    }
  }
  return out;
}
