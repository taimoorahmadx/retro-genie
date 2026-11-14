// Base fast-check arbitraries shared by console, schema, and link tests.
// Spec: console-runtime, task 2.2. Requirements 7.2, 8.2, 9.1, 12.2.
import fc from "fast-check";
import { GLYPHS } from "../font";
import { BUTTON_ORDER, type ButtonName } from "../input";
import { LIMITS } from "../limits";

const INT32_MIN = -2_147_483_648;
const INT32_MAX = 2_147_483_647;
const U32_MAX = 4_294_967_295;
const FX_FAST_PATH_BOUNDARY = 67_108_864;

// Edge values are listed explicitly because uniform int32 sampling almost never
// lands on them. fxMul's fast path switches at 2^26, so both sides of that line
// are included.
const INT32_EDGES = [
  INT32_MIN,
  INT32_MIN + 1,
  -1,
  0,
  1,
  INT32_MAX - 1,
  INT32_MAX,
  -(FX_FAST_PATH_BOUNDARY + 1),
  -FX_FAST_PATH_BOUNDARY,
  -(FX_FAST_PATH_BOUNDARY - 1),
  FX_FAST_PATH_BOUNDARY - 1,
  FX_FAST_PATH_BOUNDARY,
  FX_FAST_PATH_BOUNDARY + 1,
];

// Replay logs can reach 216,000 frames. Sampling that size on every draw would
// make property runs slow, so most draws stay short and only a few are long.
const LONG_LOG_MIN = 1_000;

export const arbShade: fc.Arbitrary<number> = fc.integer({
  min: 0,
  max: LIMITS.shadeCount - 1,
});

export const arbInt32: fc.Arbitrary<number> = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom(...INT32_EDGES) },
  { weight: 1, arbitrary: fc.integer({ min: INT32_MIN, max: INT32_MAX }) },
);

export const arbU32: fc.Arbitrary<number> = fc.integer({ min: 0, max: U32_MAX });

export function arbBytes(n: number): fc.Arbitrary<Uint8Array> {
  return fc.uint8Array({ minLength: n, maxLength: n });
}

export const arbButtons: fc.Arbitrary<number> = fc.integer({
  min: 0,
  max: (1 << LIMITS.buttonCount) - 1,
});

export const arbButtonLog: fc.Arbitrary<Uint8Array> = fc.oneof(
  { weight: 1, arbitrary: fc.constant(new Uint8Array(0)) },
  {
    weight: 4,
    arbitrary: fc.uint8Array({ minLength: 1, maxLength: 300 }),
  },
  {
    weight: 1,
    arbitrary: fc.uint8Array({
      minLength: LONG_LOG_MIN,
      maxLength: LIMITS.replayFramesMax,
    }),
  },
);

// Input latch scripts (task 5.3, CR-P14). Sources come from a pool of 12 ids, so repeated
// downs, slides, and ups of a live source are common.
export type LatchScriptEvent =
  | { readonly kind: "down"; readonly source: string; readonly button: ButtonName }
  | { readonly kind: "up"; readonly source: string }
  | { readonly kind: "releaseAll" }
  | { readonly kind: "sample" };

const LATCH_SOURCE_POOL: readonly string[] = Array.from({ length: 12 }, (_, i) => `pointer:${i}`);
const LATCH_SCRIPT_MAX = 200;

const arbLatchEvent: fc.Arbitrary<LatchScriptEvent> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant("down" as const),
      source: fc.constantFrom(...LATCH_SOURCE_POOL),
      button: fc.constantFrom(...BUTTON_ORDER),
    }),
  },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant("up" as const),
      source: fc.constantFrom(...LATCH_SOURCE_POOL),
    }),
  },
  { weight: 1, arbitrary: fc.constant({ kind: "releaseAll" as const }) },
  { weight: 3, arbitrary: fc.constant({ kind: "sample" as const }) },
);

export const arbLatchScript: fc.Arbitrary<readonly LatchScriptEvent[]> = fc.array(arbLatchEvent, {
  maxLength: LATCH_SCRIPT_MAX,
});

// Text made only of built-in glyph characters (task 7.2, CR-P12). Every code point
// maps to a glyph, so none of these strings should hit the fallback.
export const arbGlyphText: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom(...GLYPHS),
  maxLength: 40,
});

// Tile generators (task 6.1, CR-P4, CR-P5, CR-P9). Pixels and bytes are drawn
// uniformly because every 2-bit pattern is a valid tile.
const TILE_PIXEL_COUNT = LIMITS.tileSize * LIMITS.tileSize;

/** 64 shade indices (0 to 3) for one 8 × 8 tile, row-major. */
export const arbTilePixels: fc.Arbitrary<Uint8Array> = fc.uint8Array({
  minLength: TILE_PIXEL_COUNT,
  maxLength: TILE_PIXEL_COUNT,
  min: 0,
  max: LIMITS.shadeCount - 1,
});

/** The 16 packed bytes of one tile. */
export const arbTileBytes: fc.Arbitrary<Uint8Array> = arbBytes(LIMITS.tileBytes);

/** A tile bank of exactly n packed tiles, so 16 * n bytes. */
export function arbTileBank(n: number): fc.Arbitrary<Uint8Array> {
  return arbBytes(LIMITS.tileBytes * n);
}

// Framebuffer and palette generators (task 6.3). CR-P3 uses both.
// fast-check builds a 23,040-element array per draw, which is too slow for
// repeated sampling. This draws a 32-bit seed instead and fills the buffer from a
// small PRNG, so the shades are still uniform and shrinking acts on the seed.
function fillShades(seed: number): Uint8Array {
  const out = new Uint8Array(LIMITS.framebufferSize);
  let a = seed >>> 0;
  for (let i = 0; i < out.length; i++) {
    // mulberry32: 32-bit state, Math.imul only, no floats.
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    out[i] = (t ^ (t >>> 14)) >>> 30;
  }
  return out;
}

export const arbFramebuffer: fc.Arbitrary<Uint8Array> = fc
  .integer({ min: 0, max: U32_MAX })
  .map(fillShades);

const arbRgb: fc.Arbitrary<number> = fc.integer({ min: 0, max: 0xffffff });

/** Four 0xRRGGBB colors, one per shade. Not limited to the built-in palettes. */
export const arbPalette: fc.Arbitrary<readonly [number, number, number, number]> = fc.tuple(
  arbRgb,
  arbRgb,
  arbRgb,
  arbRgb,
);
