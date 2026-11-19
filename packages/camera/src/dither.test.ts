// Fixed-vector tests for the pure pipeline steps in dither.ts.
// Spec: camera-to-sprite, task 1.2. Requirements 2.1 to 2.10, 3.1 to 3.9.
import { describe, expect, it } from "vitest";
import {
  atkinsonDither,
  compositeLuma,
  cropSquare,
  downscaleArea,
  lumaHistogram,
  stretchLevels,
  stretchTable,
} from "./dither";
import { UNREADABLE } from "./safe-read";

// An opaque gray RGBA buffer: for gray c the luma weights sum to 256, so luma(c) is exactly c.
const grayRgba = (values: readonly number[]): Uint8Array => {
  const data = new Uint8Array(values.length * 4);
  values.forEach((v, i) => {
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  });
  return data;
};

const identityTable = (): Uint8Array => Uint8Array.from({ length: 256 }, (_, i) => i);

const histogramOf = (counts: Readonly<Record<number, number>>): Uint32Array => {
  const h = new Uint32Array(256);
  for (const [bin, n] of Object.entries(counts)) h[Number(bin)] = n;
  return h;
};

describe("compositeLuma (R2.4, R2.5)", () => {
  it.each([
    ["red", [255, 0, 0, 255], 77],
    ["green", [0, 255, 0, 255], 149],
    ["blue", [0, 0, 255, 255], 29],
    ["white", [255, 255, 255, 255], 255],
    ["black", [0, 0, 0, 255], 0],
    ["(100,150,200)", [100, 150, 200, 255], 141],
  ])("opaque %s has luma %i", (_name, rgba, expected) => {
    expect(compositeLuma(rgba as number[], 0)).toBe(expected);
  });

  it.each([
    ["c=100 with a=128", 100, 128, 177],
    ["c=0 with a=0 (transparent is white)", 0, 0, 255],
    ["c=0 with a=1", 0, 1, 254],
    ["c=255 with a=10", 255, 10, 255],
  ])("composite channel %s gives %i", (_name, c, a, expected) => {
    // A gray pixel has luma equal to its composited channel.
    expect(compositeLuma([c, c, c, a], 0)).toBe(expected);
  });

  it("composites a colored partial-alpha pixel per channel before the luma weights", () => {
    // r 227, g 177, b 152 after compositing: (77*227 + 150*177 + 29*152 + 128) >> 8 = 189.
    expect(compositeLuma([200, 100, 50, 128], 0)).toBe(189);
  });

  it("ignores the color of a fully transparent pixel", () => {
    expect(compositeLuma([0, 0, 0, 0], 0)).toBe(255);
    expect(compositeLuma([13, 200, 99, 0], 0)).toBe(255);
  });

  it("reads the pixel that starts at the byte offset", () => {
    const data = [255, 255, 255, 255, 0, 0, 0, 255, 100, 100, 100, 255];
    expect(compositeLuma(data, 0)).toBe(255);
    expect(compositeLuma(data, 4)).toBe(0);
    expect(compositeLuma(data, 8)).toBe(100);
  });

  it("works on a Uint8ClampedArray", () => {
    expect(compositeLuma(Uint8ClampedArray.of(255, 0, 0, 255), 0)).toBe(77);
  });
});

describe("lumaHistogram (R2.6)", () => {
  it("returns 256 bins that count the luma of the crop pixels only", () => {
    // 3 x 3 source, crop the 2 x 2 block at (1, 1): values 40, 50, 70, 80.
    const data = grayRgba([0, 10, 20, 30, 40, 50, 60, 70, 80]);
    const h = lumaHistogram(data, 3, { x: 1, y: 1, side: 2 });
    expect(h).toBeInstanceOf(Uint32Array);
    expect(h.length).toBe(256);
    const nonZero = Array.from(h).flatMap((n, bin) => (n > 0 ? [[bin, n]] : []));
    expect(nonZero).toEqual([
      [40, 1],
      [50, 1],
      [70, 1],
      [80, 1],
    ]);
  });

  it("counts every pixel of a uniform crop in one bin", () => {
    const data = grayRgba(new Array(16).fill(77));
    const h = lumaHistogram(data, 4, { x: 0, y: 0, side: 4 });
    expect(h[77]).toBe(16);
    expect(Array.from(h).reduce((a, b) => a + b, 0)).toBe(16);
  });

  it("uses the composited luma of a transparent pixel", () => {
    const data = Uint8Array.of(0, 0, 0, 0);
    const h = lumaHistogram(data, 1, { x: 0, y: 0, side: 1 });
    expect(h[255]).toBe(1);
  });
});

describe("stretchLevels and stretchTable (R2.6 to R2.8)", () => {
  it("finds low 10 and high 200 for luma [10, 20, 30, 200] and maps [10, 20, 30, 200] to [0, 13, 26, 255]", () => {
    const h = histogramOf({ 10: 1, 20: 1, 30: 1, 200: 1 });
    const { low, high } = stretchLevels(h, 4);
    expect(low).toBe(10);
    expect(high).toBe(200);
    const table = stretchTable(low, high);
    expect([10, 20, 30, 200].map((l) => table[l])).toEqual([0, 13, 26, 255]);
  });

  it("returns a 256-entry table that clips below low and above high", () => {
    const table = stretchTable(10, 200);
    expect(table).toBeInstanceOf(Uint8Array);
    expect(table.length).toBe(256);
    expect(table[0]).toBe(0);
    expect(table[9]).toBe(0);
    expect(table[10]).toBe(0);
    expect(table[199]).toBe(253);
    expect(table[200]).toBe(255);
    expect(table[255]).toBe(255);
  });

  it("is monotonic non-decreasing", () => {
    const table = stretchTable(37, 190);
    for (let i = 1; i < 256; i++) expect(table[i]).toBeGreaterThanOrEqual(table[i - 1] as number);
  });

  it("takes the 2 percent level at exactly 2 percent (count * 100 >= 2 * total)", () => {
    // 1 of 50 pixels at 0: 1 * 100 >= 2 * 50, so low is 0. 50 * 100 >= 98 * 50 first at 100.
    expect(stretchLevels(histogramOf({ 0: 1, 100: 49 }), 50)).toEqual({ low: 0, high: 100 });
  });

  it("moves the low level up when the dark pixels are just below 2 percent", () => {
    // 1 of 51 pixels at 0: 100 < 102, so low is the next bin that reaches the threshold.
    expect(stretchLevels(histogramOf({ 0: 1, 100: 50 }), 51)).toEqual({ low: 100, high: 100 });
  });

  it("gives equal levels for one pixel, and an identity table", () => {
    const { low, high } = stretchLevels(histogramOf({ 77: 1 }), 1);
    expect(low).toBe(77);
    expect(high).toBe(77);
    const table = stretchTable(low, high);
    expect(Array.from(table)).toEqual(Array.from(identityTable()));
  });

  it("gives equal levels for 99 pixels of 255 and one of 0, and an identity table", () => {
    const { low, high } = stretchLevels(histogramOf({ 0: 1, 255: 99 }), 100);
    expect(low).toBe(high);
    expect(Array.from(stretchTable(low, high))).toEqual(Array.from(identityTable()));
  });

  it("gives the identity table for equal levels at both ends of the range", () => {
    expect(Array.from(stretchTable(0, 0))).toEqual(Array.from(identityTable()));
    expect(Array.from(stretchTable(255, 255))).toEqual(Array.from(identityTable()));
  });

  it("gives low <= high for a spread of histograms", () => {
    const cases: [Record<number, number>, number][] = [
      [{ 0: 5 }, 5],
      [{ 255: 5 }, 5],
      [{ 0: 3, 255: 3 }, 6],
      [{ 12: 1, 13: 1, 14: 1 }, 3],
    ];
    for (const [counts, total] of cases) {
      const { low, high } = stretchLevels(histogramOf(counts), total);
      expect(low).toBeLessThanOrEqual(high);
    }
  });
});

describe("downscaleArea (R2.9, R2.10)", () => {
  it("averages a 3 x 3 source into 2 x 2 with boxes 1 and 2 wide: [0, 15, 45, 60]", () => {
    const data = grayRgba([0, 10, 20, 30, 40, 50, 60, 70, 80]);
    const out = downscaleArea(data, 3, { x: 0, y: 0, side: 3 }, identityTable(), 2);
    expect(out).toBeInstanceOf(Uint8Array);
    expect(Array.from(out)).toEqual([0, 15, 45, 60]);
  });

  it("repeats a 1 x 1 source into 64 equal cells at size 8", () => {
    const out = downscaleArea(grayRgba([200]), 1, { x: 0, y: 0, side: 1 }, identityTable(), 8);
    expect(out.length).toBe(64);
    expect(new Set(out)).toEqual(new Set([200]));
  });

  it("repeats source pixels when the crop is smaller than the size (2 x 2 into 4 x 4)", () => {
    const data = grayRgba([10, 20, 30, 40]);
    const out = downscaleArea(data, 2, { x: 0, y: 0, side: 2 }, identityTable(), 4);
    expect(Array.from(out)).toEqual([
      10, 10, 20, 20, 10, 10, 20, 20, 30, 30, 40, 40, 30, 30, 40, 40,
    ]);
  });

  it("copies the source when the crop side equals the size", () => {
    const data = grayRgba([5, 6, 7, 8]);
    const out = downscaleArea(data, 2, { x: 0, y: 0, side: 2 }, identityTable(), 2);
    expect(Array.from(out)).toEqual([5, 6, 7, 8]);
  });

  it("rounds half up: (2 * sum + n) / (2 * n)", () => {
    // 2 x 2 into 1 x 1, n = 4: sum 2 is exactly 0.5 and rounds up, sum 1 gives 0.25, sum 3 gives 0.75.
    const one = (values: number[]) =>
      downscaleArea(grayRgba(values), 2, { x: 0, y: 0, side: 2 }, identityTable(), 1)[0];
    expect(one([0, 0, 1, 1])).toBe(1);
    expect(one([0, 0, 0, 1])).toBe(0);
    expect(one([0, 1, 1, 1])).toBe(1);
  });

  it("rounds half up in a 2-pixel box", () => {
    // 3 x 3 into 2 x 2: cell (1, 0) averages the pair (1, 0) in row 0 and equals 0.5, which rounds to 1.
    const data = grayRgba([9, 1, 0, 0, 0, 0, 0, 0, 0]);
    const out = downscaleArea(data, 3, { x: 0, y: 0, side: 3 }, identityTable(), 2);
    expect(out[1]).toBe(1);
  });

  it("reads only the crop region of a larger source", () => {
    // 4 x 4 source with value y * 4 + x, crop the 2 x 2 block at (1, 1): 5, 6, 9, 10.
    const data = grayRgba(Array.from({ length: 16 }, (_, i) => i));
    const out = downscaleArea(data, 4, { x: 1, y: 1, side: 2 }, identityTable(), 2);
    expect(Array.from(out)).toEqual([5, 6, 9, 10]);
  });

  it("maps luma through the stretch table before averaging", () => {
    const invert = Uint8Array.from({ length: 256 }, (_, i) => 255 - i);
    const square = grayRgba([0, 100, 255, 0, 100, 255, 0, 100, 255]);
    const out = downscaleArea(square, 3, { x: 0, y: 0, side: 3 }, invert, 3);
    expect(Array.from(out.slice(0, 3))).toEqual([255, 155, 0]);
  });

  it("outputs exactly size * size values from 0 to 255 for a non-divisible crop", () => {
    const values = Array.from({ length: 49 }, (_, i) => (i * 37) % 256);
    const out = downscaleArea(grayRgba(values), 7, { x: 0, y: 0, side: 7 }, identityTable(), 4);
    expect(out.length).toBe(16);
    for (const v of out) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(255);
    }
  });
});

describe("atkinsonDither (R3)", () => {
  const ORACLE_INPUT = [200, 60, 50, 128, 255, 0, 60, 180, 221];

  it("matches the hand-computed 3 x 3 oracle", () => {
    const out = atkinsonDither(Uint8Array.from(ORACLE_INPUT), 3);
    expect(out).toBeInstanceOf(Uint8Array);
    expect(Array.from(out)).toEqual([1, 2, 2, 1, 0, 3, 2, 1, 0]);
  });

  it("a test-local variant without the clamp gives a different result on the same input", () => {
    // Same algorithm as R3, except the working value is not clamped at the visit.
    const noClamp = (gray: readonly number[], size: number): number[] => {
      const w = [...gray];
      const shades: number[] = [];
      const levels = [255, 170, 85, 0];
      const targets = [
        [1, 0],
        [2, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
        [0, 2],
      ] as const;
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const v = w[y * size + x] as number;
          const shade = v >= 213 ? 0 : v >= 128 ? 1 : v >= 43 ? 2 : 3;
          const share = Math.trunc((v - (levels[shade] as number)) / 8);
          for (const [dx, dy] of targets) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
              w[ny * size + nx] = (w[ny * size + nx] as number) + share;
            }
          }
          shades.push(shade);
        }
      }
      return shades;
    };
    expect(noClamp(ORACLE_INPUT, 3)).toEqual([1, 2, 2, 1, 0, 3, 2, 1, 1]);
    expect(Array.from(atkinsonDither(Uint8Array.from(ORACLE_INPUT), 3))).not.toEqual(
      noClamp(ORACLE_INPUT, 3),
    );
  });

  it("leaves the input grid unchanged and returns a new array (R3.6)", () => {
    const input = Uint8Array.from(ORACLE_INPUT);
    const out = atkinsonDither(input, 3);
    expect(Array.from(input)).toEqual(ORACLE_INPUT);
    expect(out).not.toBe(input);
    expect(out.buffer).not.toBe(input.buffer);
    expect(out.length).toBe(9);
  });

  it("returns equal grids on two calls with the same input (R3.8)", () => {
    const input = Uint8Array.from(ORACLE_INPUT);
    expect(Array.from(atkinsonDither(input, 3))).toEqual(Array.from(atkinsonDither(input, 3)));
  });

  it("maps an all-255 grid to shade 0 and an all-0 grid to shade 3 (R3.9)", () => {
    for (const size of [3, 8, 16]) {
      const white = atkinsonDither(new Uint8Array(size * size).fill(255), size);
      const black = atkinsonDither(new Uint8Array(size * size), size);
      expect(new Set(white)).toEqual(new Set([0]));
      expect(new Set(black)).toEqual(new Set([3]));
      expect(white.length).toBe(size * size);
    }
  });

  it.each([
    [255, 0],
    [213, 0],
    [212, 1],
    [128, 1],
    [127, 2],
    [43, 2],
    [42, 3],
    [0, 3],
  ])("chooses the shade for a lone value %i at the thresholds: %i", (value, shade) => {
    // A 1 x 1 grid has no neighbors, so only the thresholds decide.
    expect(Array.from(atkinsonDither(Uint8Array.of(value), 1))).toEqual([shade]);
  });

  it("rounds a negative share toward zero: error -7 gives share 0, not -1", () => {
    // (0,0) = 163 picks shade 1 (level 170), error -7. A floor would push (1,0) from 128 to 127 (shade 2).
    const input = Uint8Array.of(163, 128, 255, 255, 255, 255, 255, 255, 255);
    expect(Array.from(atkinsonDither(input, 3))).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("rounds a positive share toward zero: error 42 gives share 5, not 6", () => {
    // (0,0) = 212 picks shade 1, error 42, share 5. (1,0) = 122 + 5 = 127 is shade 2. A share of 6 gives 128 (shade 1).
    const input = Uint8Array.of(212, 122, 255, 255, 255, 255, 255, 255, 255);
    expect(Array.from(atkinsonDither(input, 3))).toEqual([1, 2, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("discards shares that fall outside the grid", () => {
    // 2 x 2: only (1,0), (0,1), (1,1) are inside for the error of (0,0). Must not throw or wrap.
    const out = atkinsonDither(Uint8Array.of(212, 122, 255, 255), 2);
    expect(Array.from(out)).toEqual([1, 2, 0, 0]);
  });

  it("outputs only shades 0 to 3 on a 16 x 16 grid of mixed values (R3.7)", () => {
    const grid = Uint8Array.from({ length: 256 }, (_, i) => (i * 97 + 13) % 256);
    const out = atkinsonDither(grid, 16);
    expect(out.length).toBe(256);
    for (const s of out) expect([0, 1, 2, 3]).toContain(s);
  });
});

describe("cropSquare (R2.1 to R2.3)", () => {
  it.each([
    [10, 7, { x: 1, y: 0, side: 7 }],
    [7, 10, { x: 0, y: 1, side: 7 }],
    [8, 7, { x: 0, y: 0, side: 7 }],
    [5, 5, { x: 0, y: 0, side: 5 }],
    [1, 1, { x: 0, y: 0, side: 1 }],
    [11, 4, { x: 3, y: 0, side: 4 }],
  ])("takes the center square of %i x %i", (width, height, region) => {
    expect(cropSquare(width, height, undefined)).toEqual({ ok: true, value: region });
  });

  it("uses an explicit crop as is", () => {
    expect(cropSquare(10, 7, { x: 2, y: 1, side: 4 })).toEqual({
      ok: true,
      value: { x: 2, y: 1, side: 4 },
    });
  });

  it("accepts a crop that touches the right and bottom edges", () => {
    expect(cropSquare(10, 7, { x: 3, y: 0, side: 7 }).ok).toBe(true);
    expect(cropSquare(10, 7, { x: 9, y: 6, side: 1 }).ok).toBe(true);
  });

  it("accepts a crop of the whole image when it is square", () => {
    expect(cropSquare(6, 6, { x: 0, y: 0, side: 6 })).toEqual({
      ok: true,
      value: { x: 0, y: 0, side: 6 },
    });
  });

  const BAD = { ok: false, error: { code: "bad_crop" } };

  it.each([
    ["x is fractional", { x: 1.5, y: 0, side: 3 }],
    ["y is fractional", { x: 0, y: 0.5, side: 3 }],
    ["side is fractional", { x: 0, y: 0, side: 2.5 }],
    ["side is 0", { x: 0, y: 0, side: 0 }],
    ["side is negative", { x: 0, y: 0, side: -1 }],
    ["x is negative", { x: -1, y: 0, side: 3 }],
    ["y is negative", { x: 0, y: -1, side: 3 }],
    ["x + side is above the width", { x: 8, y: 0, side: 3 }],
    ["y + side is above the height", { x: 0, y: 5, side: 3 }],
    ["side is larger than the image", { x: 0, y: 0, side: 11 }],
    ["x is NaN", { x: Number.NaN, y: 0, side: 3 }],
    ["side is Infinity", { x: 0, y: 0, side: Number.POSITIVE_INFINITY }],
    ["x is a string", { x: "1", y: 0, side: 3 }],
    ["side is a string", { x: 0, y: 0, side: "3" }],
    ["y is null", { x: 0, y: null, side: 3 }],
    ["x is missing", { y: 0, side: 3 }],
    ["side is missing", { x: 0, y: 0 }],
    ["x is unreadable", { x: UNREADABLE, y: 0, side: 3 }],
    ["side is unreadable", { x: 0, y: 0, side: UNREADABLE }],
  ])("returns bad_crop when %s (10 x 7 image)", (_name, crop) => {
    expect(cropSquare(10, 7, crop)).toEqual(BAD);
  });

  it("returns bad_crop for the exact boundary one past the edge", () => {
    expect(cropSquare(10, 7, { x: 4, y: 0, side: 7 })).toEqual(BAD);
    expect(cropSquare(10, 7, { x: 0, y: 1, side: 7 })).toEqual(BAD);
  });
});
