// Pipeline tests for photoToSprite: reference comparison, input errors and their order,
// hostile inputs, visibleShadesOnly, and the 4096 x 4096 limit-size input.
// Spec: camera-to-sprite, task 1.2. Requirements 1.1 to 1.14, 2.x, 3.x.
import { describe, expect, it } from "vitest";
import { PHOTO_PIXELS_MAX, photoToSprite } from "./photo-to-sprite";
import { CAMERA_ERROR_CODES, type PhotoOptions, type PixelBuffer, type SpriteTiles } from "./types";

const call = (pixels: unknown, options?: unknown) =>
  photoToSprite(pixels as PixelBuffer, options as PhotoOptions | undefined);

const expectError = (result: ReturnType<typeof call>, code: string) => {
  expect(result).toEqual({ ok: false, error: { code } });
};

const okValue = (result: ReturnType<typeof call>): SpriteTiles => {
  if (!result.ok) throw new Error(`expected ok, got error ${result.error.code}`);
  return result.value;
};

// REFERENCE-START (fixtures and the literal reference pipeline, written straight from R2 and R3)
const lcg = (seed: number) => {
  let s = seed >>> 0;
  return (): number => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s >>> 24;
  };
};

const opaqueRandom = (w: number, h: number, seed: number): Uint8Array => {
  const next = lcg(seed);
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = next();
    data[i * 4 + 1] = next();
    data[i * 4 + 2] = next();
    data[i * 4 + 3] = 255;
  }
  return data;
};

const alphaRandom = (w: number, h: number, seed: number): Uint8Array => {
  const next = lcg(seed);
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < data.length; i++) data[i] = next();
  return data;
};

const narrowRandom = (w: number, h: number, seed: number, lo: number, hi: number): Uint8Array => {
  const next = lcg(seed);
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = lo + (next() % (hi - lo + 1));
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  return data;
};

const uniform = (w: number, h: number, r: number, g: number, b: number, a: number): Uint8Array => {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = a;
  }
  return data;
};

const gradient = (w: number, h: number, horizontal: boolean): Uint8Array => {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const span = horizontal ? w : h;
      const pos = horizontal ? x : y;
      const v = span > 1 ? Math.floor((pos * 255) / (span - 1)) : 0;
      const o = (y * w + x) * 4;
      data[o] = v;
      data[o + 1] = v;
      data[o + 2] = v;
      data[o + 3] = 255;
    }
  }
  return data;
};

interface RefOptions {
  size?: 8 | 16;
  visibleShadesOnly?: boolean;
  crop?: { x: number; y: number; side: number };
}

const referenceDither = (grid: readonly number[], size: number): number[] => {
  const work = [...grid];
  const shades: number[] = new Array(size * size).fill(0);
  const levels = [255, 170, 85, 0];
  const targets = [
    [1, 0],
    [2, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
    [0, 2],
  ];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = Math.min(255, Math.max(0, work[y * size + x] as number));
      const shade = v >= 213 ? 0 : v >= 128 ? 1 : v >= 43 ? 2 : 3;
      const share = Math.trunc((v - (levels[shade] as number)) / 8);
      for (const [dx, dy] of targets) {
        const nx = x + (dx as number);
        const ny = y + (dy as number);
        if (nx >= 0 && nx < size && ny >= 0 && ny < size) {
          work[ny * size + nx] = (work[ny * size + nx] as number) + share;
        }
      }
      shades[y * size + x] = shade;
    }
  }
  return shades;
};

const referencePhotoToSprite = (
  width: number,
  height: number,
  data: ArrayLike<number>,
  options: RefOptions,
): number[][] => {
  const size = options.size ?? 16;
  let rx: number;
  let ry: number;
  let side: number;
  if (options.crop) {
    rx = options.crop.x;
    ry = options.crop.y;
    side = options.crop.side;
  } else {
    side = Math.min(width, height);
    rx = Math.floor((width - side) / 2);
    ry = Math.floor((height - side) / 2);
  }

  // Composite over white, then luma, for every pixel of the crop (full-size array).
  const luma: number[] = [];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const o = ((ry + y) * width + rx + x) * 4;
      const a = data[o + 3] as number;
      const channel = (c: number) => Math.floor((c * a + 255 * (255 - a)) / 255);
      const r = channel(data[o] as number);
      const g = channel(data[o + 1] as number);
      const b = channel(data[o + 2] as number);
      luma.push(Math.floor((77 * r + 150 * g + 29 * b + 128) / 256));
    }
  }

  // Levels from the unstretched luma: smallest v with count(luma <= v) * 100 >= percent * N.
  const n = luma.length;
  const level = (percent: number): number => {
    for (let v = 0; v <= 255; v++) {
      const count = luma.filter((l) => l <= v).length;
      if (count * 100 >= percent * n) return v;
    }
    return 255;
  };
  const low = level(2);
  const high = level(98);

  // Stretch the whole crop first.
  const stretched = luma.map((l) => {
    if (high <= low) return l;
    if (l <= low) return 0;
    if (l >= high) return 255;
    return Math.floor(((l - low) * 255) / (high - low));
  });

  // Then downscale by area average with half-up rounding.
  const grid: number[] = [];
  for (let ty = 0; ty < size; ty++) {
    for (let tx = 0; tx < size; tx++) {
      const x0 = Math.floor((tx * side) / size);
      const x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * side) / size));
      const y0 = Math.floor((ty * side) / size);
      const y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * side) / size));
      let sum = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) sum += stretched[y * side + x] as number;
      const count = (x1 - x0) * (y1 - y0);
      grid.push(Math.floor((2 * sum + count) / (2 * count)));
    }
  }

  // Then dither, then optionally lift shade 0.
  let shades = referenceDither(grid, size);
  if (options.visibleShadesOnly) shades = shades.map((s) => (s === 0 ? 1 : s));

  // Split into 8 x 8 tiles in metasprite order.
  const tile = (tileRow: number, tileCol: number): number[] => {
    const out: number[] = [];
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++)
        out.push(shades[(tileRow * 8 + y) * size + tileCol * 8 + x] as number);
    return out;
  };
  return size === 8 ? [tile(0, 0)] : [tile(0, 0), tile(0, 1), tile(1, 0), tile(1, 1)];
};
// REFERENCE-END

describe("test-local reference pipeline (sanity)", () => {
  it("reproduces the 3 x 3 Atkinson oracle", () => {
    expect(referenceDither([200, 60, 50, 128, 255, 0, 60, 180, 221], 3)).toEqual([
      1, 2, 2, 1, 0, 3, 2, 1, 0,
    ]);
  });
});

interface Fixture {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly data: () => Uint8Array | Uint8ClampedArray;
  readonly options?: RefOptions;
}

const FIXTURES: readonly Fixture[] = [
  {
    name: "16x16 random, default size",
    width: 16,
    height: 16,
    data: () => opaqueRandom(16, 16, 1),
  },
  {
    name: "16x16 random, size 8",
    width: 16,
    height: 16,
    data: () => opaqueRandom(16, 16, 2),
    options: { size: 8 },
  },
  {
    name: "20x13 landscape, odd height",
    width: 20,
    height: 13,
    data: () => opaqueRandom(20, 13, 3),
  },
  { name: "13x20 portrait, odd width", width: 13, height: 20, data: () => opaqueRandom(13, 20, 4) },
  {
    name: "17x17 odd square, size 8",
    width: 17,
    height: 17,
    data: () => opaqueRandom(17, 17, 5),
    options: { size: 8 },
  },
  {
    name: "32x32 exact 2x boxes",
    width: 32,
    height: 32,
    data: () => opaqueRandom(32, 32, 6),
    options: { size: 16 },
  },
  {
    name: "40x24 explicit crop",
    width: 40,
    height: 24,
    data: () => opaqueRandom(40, 24, 7),
    options: { crop: { x: 5, y: 3, side: 17 } },
  },
  {
    name: "50x40 crop at the far corner",
    width: 50,
    height: 40,
    data: () => opaqueRandom(50, 40, 8),
    options: { crop: { x: 30, y: 20, side: 20 } },
  },
  {
    name: "30x30 crop smaller than size 16",
    width: 30,
    height: 30,
    data: () => opaqueRandom(30, 30, 9),
    options: { crop: { x: 4, y: 9, side: 10 } },
  },
  { name: "5x5 smaller than size 16", width: 5, height: 5, data: () => opaqueRandom(5, 5, 10) },
  {
    name: "5x5 smaller than size 8",
    width: 5,
    height: 5,
    data: () => opaqueRandom(5, 5, 11),
    options: { size: 8 },
  },
  { name: "1x1", width: 1, height: 1, data: () => opaqueRandom(1, 1, 12) },
  {
    name: "1x1, size 8",
    width: 1,
    height: 1,
    data: () => opaqueRandom(1, 1, 13),
    options: { size: 8 },
  },
  { name: "3x50 thin", width: 3, height: 50, data: () => opaqueRandom(3, 50, 14) },
  { name: "50x3 flat", width: 50, height: 3, data: () => opaqueRandom(50, 3, 15) },
  {
    name: "24x24 partial alpha",
    width: 24,
    height: 24,
    data: () => alphaRandom(24, 24, 16),
  },
  {
    name: "24x24 fully transparent",
    width: 24,
    height: 24,
    data: () => uniform(24, 24, 10, 20, 30, 0),
  },
  {
    name: "24x24 uniform mid gray",
    width: 24,
    height: 24,
    data: () => uniform(24, 24, 128, 128, 128, 255),
  },
  {
    name: "64x48 horizontal ramp",
    width: 64,
    height: 48,
    data: () => gradient(64, 48, true),
  },
  {
    name: "31x31 vertical ramp, visibleShadesOnly",
    width: 31,
    height: 31,
    data: () => gradient(31, 31, false),
    options: { visibleShadesOnly: true },
  },
  {
    name: "26x26 narrow luma range 100..140 (stretch matters)",
    width: 26,
    height: 26,
    data: () => narrowRandom(26, 26, 17, 100, 140),
  },
  {
    name: "26x26 narrow range with crop and size 8",
    width: 26,
    height: 26,
    data: () => narrowRandom(26, 26, 18, 90, 120),
    options: { size: 8, crop: { x: 2, y: 3, side: 19 } },
  },
  {
    name: "97x61 non-divisible",
    width: 97,
    height: 61,
    data: () => opaqueRandom(97, 61, 19),
  },
  {
    name: "1x1 crop out of a random image",
    width: 12,
    height: 9,
    data: () => opaqueRandom(12, 9, 20),
    options: { crop: { x: 0, y: 0, side: 1 } },
  },
  {
    name: "Uint8ClampedArray data with partial alpha",
    width: 18,
    height: 22,
    data: () => new Uint8ClampedArray(alphaRandom(18, 22, 21)),
    options: { size: 8, visibleShadesOnly: true },
  },
];

describe("photoToSprite against the literal reference pipeline (R1.3, R2, R3)", () => {
  it("uses about 20 fixed buffers", () => {
    expect(FIXTURES.length).toBeGreaterThanOrEqual(20);
  });

  it.each(FIXTURES.map((f) => [f.name, f] as const))("matches the reference: %s", (_name, f) => {
    const data = f.data();
    const options = f.options ?? {};
    const expected = referencePhotoToSprite(f.width, f.height, data, options);
    const result = photoToSprite({ width: f.width, height: f.height, data }, f.options);
    expect(result).toEqual({ ok: true, value: { size: options.size ?? 16, tiles: expected } });
  });
});

describe("output shape (R1.1, R1.2)", () => {
  const px = { width: 20, height: 20, data: opaqueRandom(20, 20, 30) };

  it.each([
    ["no options at all", undefined],
    ["empty options", {}],
    ["size undefined", { size: undefined }],
    ["size 16", { size: 16 }],
  ])("defaults to size 16 with 4 tiles: %s", (_name, options) => {
    const value = okValue(call(px, options));
    expect(value.size).toBe(16);
    expect(value.tiles.length).toBe(4);
  });

  it("returns one tile for size 8", () => {
    const value = okValue(call(px, { size: 8 }));
    expect(value.size).toBe(8);
    expect(value.tiles.length).toBe(1);
  });

  it("returns tiles as plain arrays of 64 integers from 0 to 3 that share no memory with data", () => {
    for (const size of [8, 16]) {
      const value = okValue(call(px, { size }));
      for (const tile of value.tiles) {
        expect(Array.isArray(tile)).toBe(true);
        expect(tile.length).toBe(64);
        for (const s of tile) {
          expect(Number.isInteger(s)).toBe(true);
          expect(s).toBeGreaterThanOrEqual(0);
          expect(s).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  it("orders 16 x 16 tiles top-left, top-right, bottom-left, bottom-right", () => {
    // Quadrants of the exact dither levels 255, 170, 85, 0 diffuse no error: shades 0, 1, 2, 3.
    const levels = [
      [255, 170],
      [85, 0],
    ];
    const data = new Uint8Array(16 * 16 * 4);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const v = (levels[y < 8 ? 0 : 1] as number[])[x < 8 ? 0 : 1] as number;
        data.set([v, v, v, 255], (y * 16 + x) * 4);
      }
    }
    const value = okValue(call({ width: 16, height: 16, data }));
    expect(value.tiles.map((t) => [...new Set(t)])).toEqual([[0], [1], [2], [3]]);
  });

  it("reads each tile row by row from its top-left corner", () => {
    // Shade (x + 2y) % 4 per cell, from the exact levels, 16 cells of each value.
    const levels = [255, 170, 85, 0];
    const data = new Uint8Array(8 * 8 * 4);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const v = levels[(x + 2 * y) % 4] as number;
        data.set([v, v, v, 255], (y * 8 + x) * 4);
      }
    }
    const value = okValue(call({ width: 8, height: 8, data }, { size: 8 }));
    const expected = Array.from({ length: 64 }, (_, i) => ((i % 8) + 2 * Math.floor(i / 8)) % 4);
    expect(value.tiles[0]).toEqual(expected);
  });

  it("ignores properties of options other than size, visibleShadesOnly, and crop (R1.12)", () => {
    const base = okValue(call(px, { size: 8 }));
    expect(okValue(call(px, { size: 8, flavor: "mint", extra: [1, 2] }))).toEqual(base);
  });

  it("never reads an unrelated option property", () => {
    let reads = 0;
    const options = {
      size: 8,
      get unrelated(): number {
        reads++;
        throw new Error("must not be read");
      },
    };
    expect(call(px, options).ok).toBe(true);
    expect(reads).toBe(0);
  });

  it("gives the same output for a Uint8ClampedArray and a Uint8Array with the same bytes", () => {
    const bytes = alphaRandom(14, 11, 31);
    const a = call({ width: 14, height: 11, data: bytes });
    const b = call({ width: 14, height: 11, data: new Uint8ClampedArray(bytes) });
    expect(a.ok).toBe(true);
    expect(b).toEqual(a);
  });

  it("returns equal output on two calls with the same input (R1.5)", () => {
    expect(call(px, { size: 16 })).toEqual(call(px, { size: 16 }));
  });
});

describe("inputs stay unchanged (R1.8)", () => {
  it("leaves pixels, data, options, and crop untouched, even when frozen", () => {
    const data = alphaRandom(15, 12, 32);
    const dataCopy = Uint8Array.from(data);
    const crop = Object.freeze({ x: 1, y: 0, side: 11 });
    const options = Object.freeze({ size: 8 as const, visibleShadesOnly: true, crop });
    const pixels = Object.freeze({ width: 15, height: 12, data });
    const result = call(pixels, options);
    expect(result.ok).toBe(true);
    expect(Array.from(data)).toEqual(Array.from(dataCopy));
    expect(options).toEqual({ size: 8, visibleShadesOnly: true, crop: { x: 1, y: 0, side: 11 } });
    expect(pixels.width).toBe(15);
    expect(pixels.height).toBe(12);
  });

  it("does not let the result alias the data buffer", () => {
    const data = uniform(8, 8, 0, 0, 0, 255);
    const value = okValue(call({ width: 8, height: 8, data }, { size: 8 }));
    data.fill(255);
    expect(new Set(value.tiles[0])).toEqual(new Set([3]));
  });
});

describe("visibleShadesOnly (R1.7)", () => {
  const withZeroes = [
    ["random", { width: 24, height: 24, data: opaqueRandom(24, 24, 40) }],
    ["fully transparent", { width: 8, height: 8, data: uniform(8, 8, 0, 0, 0, 0) }],
    ["bright ramp", { width: 33, height: 33, data: gradient(33, 33, true) }],
  ] as const;

  it.each(withZeroes)("true equals false with each 0 replaced by 1: %s", (_name, pixels) => {
    for (const size of [8, 16] as const) {
      const off = okValue(call(pixels, { size, visibleShadesOnly: false }));
      const on = okValue(call(pixels, { size, visibleShadesOnly: true }));
      expect(on.size).toBe(size);
      expect(on.tiles).toEqual(off.tiles.map((t) => t.map((s) => (s === 0 ? 1 : s))));
      for (const tile of on.tiles) for (const s of tile) expect(s).toBeGreaterThanOrEqual(1);
    }
  });

  it("defaults to false: a fully transparent photo is all shade 0", () => {
    const pixels = { width: 8, height: 8, data: uniform(8, 8, 0, 0, 0, 0) };
    const value = okValue(call(pixels, { size: 8 }));
    expect(new Set(value.tiles[0])).toEqual(new Set([0]));
    const lifted = okValue(call(pixels, { size: 8, visibleShadesOnly: true }));
    expect(new Set(lifted.tiles[0])).toEqual(new Set([1]));
  });

  it("keeps shade 3 for a black photo with either setting", () => {
    const pixels = { width: 8, height: 8, data: uniform(8, 8, 0, 0, 0, 255) };
    for (const visibleShadesOnly of [false, true]) {
      const value = okValue(call(pixels, { size: 8, visibleShadesOnly }));
      expect(new Set(value.tiles[0])).toEqual(new Set([3]));
    }
  });
});

describe("input errors and their order (R1.9 to R1.13, R2.3)", () => {
  const px = (w: number, h: number, data?: unknown) => ({
    width: w,
    height: h,
    data: data ?? new Uint8Array(w * h * 4),
  });

  describe("bad_dimensions", () => {
    it.each([
      ["null", null],
      ["undefined", undefined],
      ["a number", 5],
      ["a string", "pixels"],
      ["an empty object", {}],
      ["an array", []],
    ])("rejects pixels that are %s", (_name, pixels) => {
      expectError(call(pixels), "bad_dimensions");
    });

    const BAD_SIZES: [string, unknown][] = [
      ["zero", 0],
      ["negative", -1],
      ["fractional", 1.5],
      ["NaN", Number.NaN],
      ["Infinity", Number.POSITIVE_INFINITY],
      ["2^53 (not a safe integer)", 9_007_199_254_740_992],
      ["a string", "4"],
      ["null", null],
      ["undefined", undefined],
      ["a bigint", 4n],
    ];

    it.each(BAD_SIZES)("rejects a width that is %s", (_name, width) => {
      expectError(call({ width, height: 4, data: new Uint8Array(64) }), "bad_dimensions");
    });

    it.each(BAD_SIZES)("rejects a height that is %s", (_name, height) => {
      expectError(call({ width: 4, height, data: new Uint8Array(64) }), "bad_dimensions");
    });
  });

  describe("too_many_pixels", () => {
    it("has the limit 16,777,216", () => {
      expect(PHOTO_PIXELS_MAX).toBe(16_777_216);
    });

    it.each([
      [4097, 4096],
      [16_777_217, 1],
      [1, 16_777_217],
      [Number.MAX_SAFE_INTEGER, 2],
      [1e9, 1e9],
    ])("rejects %d x %d before looking at the data", (width, height) => {
      expectError(call({ width, height, data: new Uint8Array(0) }), "too_many_pixels");
    });

    it("never reads data for an oversized claim (1e9 x 1e9)", () => {
      let reads = 0;
      const pixels = {
        width: 1e9,
        height: 1e9,
        get data(): Uint8Array {
          reads++;
          return new Uint8Array(0);
        },
      };
      expectError(call(pixels), "too_many_pixels");
      expect(reads).toBe(0);
    });

    it("never reads data when the claim is one pixel over the limit", () => {
      let reads = 0;
      const pixels = {
        width: 16_777_217,
        height: 1,
        get data(): Uint8Array {
          reads++;
          return new Uint8Array(4);
        },
      };
      expectError(call(pixels), "too_many_pixels");
      expect(reads).toBe(0);
    });

    it("accepts a claim of exactly the limit and then checks the data length", () => {
      expectError(call({ width: 4096, height: 4096, data: new Uint8Array(0) }), "bad_data_length");
      expectError(
        call({ width: 16_777_216, height: 1, data: new Uint8Array(4) }),
        "bad_data_length",
      );
    });
  });

  describe("bad_data", () => {
    // Each of these has the byte length a 2 x 2 buffer needs (16), so only the type is wrong.
    it.each([
      ["undefined", undefined],
      ["null", null],
      ["a plain array", new Array(16).fill(0)],
      ["a string", "0123456789abcdef"],
      ["a number", 16],
      ["a Uint16Array", new Uint16Array(16)],
      ["an Int8Array", new Int8Array(16)],
      ["a Float32Array", new Float32Array(16)],
      ["an ArrayBuffer", new ArrayBuffer(16)],
      ["a DataView", new DataView(new ArrayBuffer(16))],
      ["an object with a length", { length: 16 }],
    ])("rejects data that is %s", (_name, data) => {
      expectError(call({ width: 2, height: 2, data }), "bad_data");
    });

    it("rejects a missing data property", () => {
      expectError(call({ width: 2, height: 2 }), "bad_data");
    });
  });

  describe("bad_data_length", () => {
    it.each([
      ["empty", 0],
      ["one byte short", 15],
      ["one byte long", 17],
      ["RGB instead of RGBA", 12],
      ["twice as long", 32],
    ])("rejects a Uint8Array that is %s for 2 x 2", (_name, length) => {
      expectError(call({ width: 2, height: 2, data: new Uint8Array(length) }), "bad_data_length");
    });

    it("rejects a Uint8ClampedArray of the wrong length", () => {
      expectError(
        call({ width: 2, height: 2, data: new Uint8ClampedArray(15) }),
        "bad_data_length",
      );
    });

    it("accepts the exact length for both array kinds", () => {
      expect(call({ width: 2, height: 2, data: new Uint8Array(16) }).ok).toBe(true);
      expect(call({ width: 2, height: 2, data: new Uint8ClampedArray(16) }).ok).toBe(true);
    });
  });

  describe("bad_options", () => {
    const pixels = px(4, 4);

    it.each([
      ["null", null],
      ["a number", 5],
      ["a string", "big"],
      ["true", true],
    ])("rejects options that are %s", (_name, options) => {
      expectError(call(pixels, options), "bad_options");
    });

    it.each([
      ["7", 7],
      ["0", 0],
      ["32", 32],
      ["the string 8", "8"],
      ["NaN", Number.NaN],
      ["null", null],
      ["8.5", 8.5],
    ])("rejects size %s", (_name, size) => {
      expectError(call(pixels, { size }), "bad_options");
    });

    it.each([
      ["1", 1],
      ["0", 0],
      ["the string true", "true"],
      ["null", null],
      ["an object", {}],
    ])("rejects visibleShadesOnly %s", (_name, visibleShadesOnly) => {
      expectError(call(pixels, { visibleShadesOnly }), "bad_options");
    });

    it("accepts undefined options and undefined option fields", () => {
      expect(call(pixels, undefined).ok).toBe(true);
      expect(call(pixels, { size: undefined, visibleShadesOnly: undefined }).ok).toBe(true);
      expect(call(pixels, { crop: undefined }).ok).toBe(true);
    });
  });

  describe("bad_crop", () => {
    // 10 x 7 buffer, so the largest crop square is 7.
    const pixels = px(10, 7);

    it.each([
      ["x fractional", { x: 1.5, y: 0, side: 3 }],
      ["y fractional", { x: 0, y: 0.5, side: 3 }],
      ["side fractional", { x: 0, y: 0, side: 2.5 }],
      ["side 0", { x: 0, y: 0, side: 0 }],
      ["side negative", { x: 0, y: 0, side: -2 }],
      ["x negative", { x: -1, y: 0, side: 3 }],
      ["y negative", { x: 0, y: -1, side: 3 }],
      ["x + side above the width", { x: 8, y: 0, side: 3 }],
      ["y + side above the height", { x: 0, y: 5, side: 3 }],
      ["side above both dimensions", { x: 0, y: 0, side: 11 }],
      ["NaN", { x: Number.NaN, y: 0, side: 3 }],
      ["a string field", { x: "0", y: 0, side: 3 }],
      ["a missing field", { x: 0, y: 0 }],
      ["an empty object", {}],
    ])("rejects a crop with %s", (_name, crop) => {
      expectError(call(pixels, { crop }), "bad_crop");
    });

    it.each([
      ["null", null],
      ["a number", 3],
      ["a string", "center"],
    ])("rejects a crop that is %s", (_name, crop) => {
      expectError(call(pixels, { crop }), "bad_crop");
    });

    it("accepts crops that touch the edges", () => {
      expect(call(pixels, { crop: { x: 3, y: 0, side: 7 } }).ok).toBe(true);
      expect(call(pixels, { crop: { x: 9, y: 6, side: 1 } }).ok).toBe(true);
    });

    it("returns no sprite data and leaves the buffer unchanged on bad_crop", () => {
      const data = alphaRandom(10, 7, 50);
      const copy = Uint8Array.from(data);
      const result = call({ width: 10, height: 7, data }, { crop: { x: 8, y: 0, side: 3 } });
      expectError(result, "bad_crop");
      expect(Array.from(data)).toEqual(Array.from(copy));
    });
  });

  describe("order of checks (R1.13)", () => {
    const badOptions = { size: 7, crop: { x: -1, y: 0, side: 0 } };

    it("reports bad_dimensions before everything else", () => {
      expectError(call({ width: 0, height: 1e9, data: "nope" }, badOptions), "bad_dimensions");
      expectError(
        call({ width: 4, height: Number.NaN, data: "nope" }, badOptions),
        "bad_dimensions",
      );
      expectError(call(null, badOptions), "bad_dimensions");
    });

    it("reports too_many_pixels before bad_data, bad_data_length, bad_options, bad_crop", () => {
      expectError(call({ width: 1e9, height: 1e9, data: "nope" }, badOptions), "too_many_pixels");
      expectError(
        call({ width: 1e9, height: 1e9, data: new Uint8Array(3) }, badOptions),
        "too_many_pixels",
      );
    });

    it("reports bad_data before bad_data_length, bad_options, bad_crop", () => {
      expectError(call({ width: 2, height: 2, data: new Uint16Array(3) }, badOptions), "bad_data");
    });

    it("reports bad_data_length before bad_options and bad_crop", () => {
      expectError(
        call({ width: 2, height: 2, data: new Uint8Array(3) }, badOptions),
        "bad_data_length",
      );
    });

    it("reports bad_options before bad_crop", () => {
      const pixels = px(4, 4);
      expectError(call(pixels, badOptions), "bad_options");
      expectError(
        call(pixels, { visibleShadesOnly: "yes", crop: { x: 0, y: 0, side: 99 } }),
        "bad_options",
      );
      expectError(call(pixels, null), "bad_options");
    });

    it("reports bad_crop once everything else is fixed", () => {
      expectError(
        call(px(4, 4), { size: 8, visibleShadesOnly: true, crop: { x: -1, y: 0, side: 2 } }),
        "bad_crop",
      );
    });

    it("walks down the table as each defect is fixed, one at a time", () => {
      const options = { size: 7, crop: { x: -1, y: 0, side: 0 } };
      expectError(
        call({ width: 0, height: 2, data: new Uint8Array(3) }, options),
        "bad_dimensions",
      );
      expectError(
        call({ width: 1e9, height: 1e9, data: new Uint8Array(3) }, options),
        "too_many_pixels",
      );
      expectError(call({ width: 2, height: 2, data: [1, 2, 3] }, options), "bad_data");
      expectError(
        call({ width: 2, height: 2, data: new Uint8Array(3) }, options),
        "bad_data_length",
      );
      expectError(call({ width: 2, height: 2, data: new Uint8Array(16) }, options), "bad_options");
      expectError(
        call({ width: 2, height: 2, data: new Uint8Array(16) }, { ...options, size: 8 }),
        "bad_crop",
      );
      expect(
        call(
          { width: 2, height: 2, data: new Uint8Array(16) },
          { size: 8, crop: { x: 0, y: 0, side: 2 } },
        ).ok,
      ).toBe(true);
    });
  });

  it("only returns codes from CAMERA_ERROR_CODES", () => {
    const results = [
      call(null),
      call({ width: 1e9, height: 1e9, data: new Uint8Array(0) }),
      call({ width: 2, height: 2, data: [] }),
      call({ width: 2, height: 2, data: new Uint8Array(1) }),
      call(px(2, 2), null),
      call(px(2, 2), { crop: null }),
    ];
    for (const r of results) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(CAMERA_ERROR_CODES).toContain(r.error.code);
    }
  });
});

describe("hostile inputs never throw (R1.14)", () => {
  const throwing = (base: Record<string, unknown>, key: string): Record<string, unknown> => {
    const o: Record<string, unknown> = { ...base };
    Object.defineProperty(o, key, {
      enumerable: true,
      configurable: true,
      get() {
        throw new Error(`hostile read of ${key}`);
      },
    });
    return o;
  };
  const goodPixels = { width: 2, height: 2, data: new Uint8Array(16) };

  it("treats a throwing width getter as invalid width", () => {
    expectError(call(throwing(goodPixels, "width")), "bad_dimensions");
  });

  it("treats a throwing height getter as invalid height", () => {
    expectError(call(throwing(goodPixels, "height")), "bad_dimensions");
  });

  it("treats a throwing data getter as invalid data", () => {
    expectError(call(throwing(goodPixels, "data")), "bad_data");
  });

  it("treats a throwing size getter in options as bad_options", () => {
    expectError(call(goodPixels, throwing({}, "size")), "bad_options");
  });

  it("treats a throwing visibleShadesOnly getter in options as bad_options", () => {
    expectError(call(goodPixels, throwing({}, "visibleShadesOnly")), "bad_options");
  });

  it("treats a throwing crop getter in options as bad_crop", () => {
    expectError(call(goodPixels, throwing({}, "crop")), "bad_crop");
  });

  it.each(["x", "y", "side"])("treats a throwing crop.%s getter as bad_crop", (key) => {
    const crop = throwing({ x: 0, y: 0, side: 2 }, key);
    expectError(call(goodPixels, { crop }), "bad_crop");
  });

  it("handles a revoked Proxy as pixels", () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expectError(call(proxy), "bad_dimensions");
  });

  it("handles a revoked Proxy as options", () => {
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expectError(call(goodPixels, proxy), "bad_options");
  });

  it("handles a Proxy whose every get throws, as pixels and as options", () => {
    const hostile = new Proxy(
      {},
      {
        get() {
          throw new Error("trap");
        },
        has() {
          throw new Error("trap");
        },
        ownKeys() {
          throw new Error("trap");
        },
      },
    );
    expectError(call(hostile), "bad_dimensions");
    expectError(call(goodPixels, hostile), "bad_options");
  });

  it("does not throw for any hostile top-level value", () => {
    const values: unknown[] = [
      null,
      undefined,
      0,
      -1,
      Number.NaN,
      "",
      "pixels",
      true,
      Symbol("s"),
      12n,
      [],
      [1, 2, 3],
      () => 1,
      new Map(),
    ];
    for (const v of values) {
      expect(() => call(v)).not.toThrow();
      expect(() => call(goodPixels, v)).not.toThrow();
      const r = call(v);
      expect(r.ok).toBe(false);
    }
  });

  it("rejects a DataView as data with the right dimensions", () => {
    expectError(call({ width: 2, height: 2, data: new DataView(new ArrayBuffer(16)) }), "bad_data");
  });

  it("rejects an ArrayBuffer as data", () => {
    expectError(call({ width: 2, height: 2, data: new ArrayBuffer(16) }), "bad_data");
  });

  it("rejects a Uint16Array as data", () => {
    expectError(call({ width: 2, height: 2, data: new Uint16Array(16) }), "bad_data");
  });

  describe("a Uint8Array subclass with a lying length", () => {
    class Bytes extends Uint8Array {}
    const lying = (real: number, claimed: number): Uint8Array => {
      const bytes = new Bytes(real);
      Object.defineProperty(bytes, "length", { get: () => claimed });
      return bytes;
    };

    it("uses the intrinsic length: a short buffer that claims to be long is bad_data_length", () => {
      expectError(call({ width: 2, height: 2, data: lying(8, 16) }), "bad_data_length");
    });

    it("uses the intrinsic length: an exact buffer that claims to be short still converts", () => {
      const real = alphaRandom(2, 2, 60);
      const bytes = new Bytes(real);
      Object.defineProperty(bytes, "length", { get: () => 3 });
      const result = call({ width: 2, height: 2, data: bytes }, { size: 8 });
      expect(result).toEqual(call({ width: 2, height: 2, data: real }, { size: 8 }));
      expect(result.ok).toBe(true);
    });

    it("accepts a plain subclass with a truthful length", () => {
      const real = alphaRandom(2, 2, 61);
      const result = call({ width: 2, height: 2, data: new Bytes(real) }, { size: 8 });
      expect(result).toEqual(call({ width: 2, height: 2, data: real }, { size: 8 }));
    });
  });
});

describe("4096 x 4096 limit-size input", () => {
  it("converts a horizontal ramp and returns the right shape", () => {
    const width = 4096;
    const height = 4096;
    const rowBytes = width * 4;
    const data = new Uint8Array(width * height * 4);
    for (let x = 0; x < width; x++) {
      const v = Math.floor((x * 255) / (width - 1));
      data.set([v, v, v, 255], x * 4);
    }
    for (let y = 1; y < height; y++) data.copyWithin(y * rowBytes, 0, rowBytes);

    const result = call({ width, height, data });
    const value = okValue(result);
    expect(value.size).toBe(16);
    expect(value.tiles.length).toBe(4);
    for (const tile of value.tiles) {
      expect(tile.length).toBe(64);
      for (const s of tile) {
        expect(Number.isInteger(s)).toBe(true);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(3);
      }
    }
    // Dark on the left, light on the right: the left tile column is darker than the right one.
    const sum = (t: readonly number[]) => t.reduce((a, b) => a + b, 0);
    expect(sum(value.tiles[0] as number[])).toBeGreaterThan(sum(value.tiles[1] as number[]));
    expect(sum(value.tiles[2] as number[])).toBeGreaterThan(sum(value.tiles[3] as number[]));
  }, 120_000);
});
