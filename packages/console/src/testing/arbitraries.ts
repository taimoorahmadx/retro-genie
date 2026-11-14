// Base fast-check arbitraries shared by console, schema, and link tests.
// Spec: console-runtime, task 2.2. Requirements 7.2, 8.2, 9.1, 12.2.
import fc from "fast-check";
import { GLYPHS } from "../font";
import type { Shade } from "../framebuffer";
import { BUTTON_ORDER, type ButtonName } from "../input";
import { LIMITS } from "../limits";
import {
  type BackgroundMap,
  HUD_GLYPH_BASE,
  HUD_TILE_BASE,
  type Scene,
  type Sprite,
} from "../scene";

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

// Scene generators (task 8.2). Ranges follow the binding clarification from the task 8.2
// clarifier run (docs/kiro/BUILD_LOG.md): background maps are mostly 1..32 tiles per axis,
// with about 1 in 10 drawn up to 256. Crowded scenes exceed the sprite caps often enough
// to exercise them.
const SMALL_BANK_TILES = 16;
const HUD_CELLS = LIMITS.screenTilesX * LIMITS.screenTilesY;

export const arbSpritePos: fc.Arbitrary<{ readonly x: number; readonly y: number }> = fc.record({
  x: fc.integer({ min: -16, max: 175 }),
  y: fc.integer({ min: -16, max: 159 }),
});

export const arbOnScreenPos16: fc.Arbitrary<{ readonly x: number; readonly y: number }> = fc.record(
  {
    x: fc.integer({ min: 0, max: 144 }),
    y: fc.integer({ min: 0, max: 128 }),
  },
);

const SPRITE_X = fc.integer({ min: -16, max: 175 });
const SPRITE_Y = fc.integer({ min: -16, max: 159 });

function arbSprite(
  count: number,
  x: fc.Arbitrary<number>,
  y: fc.Arbitrary<number>,
): fc.Arbitrary<Sprite> {
  return fc
    .record({
      x,
      y,
      tile: fc.integer({ min: 0, max: LIMITS.tileBankMax - 1 }),
      flipX: fc.boolean(),
      flipY: fc.boolean(),
    })
    .map((s) => ({ ...s, tile: s.tile % count }));
}

// Two sprites whose 8 x 8 boxes overlap: the later one is 1 to 7 pixels off on each axis.
export const arbOverlappingPair: fc.Arbitrary<readonly [Sprite, Sprite]> = fc
  .record({
    ex: fc.integer({ min: 0, max: 152 }),
    ey: fc.integer({ min: 0, max: 136 }),
    dx: fc.integer({ min: -7, max: 7 }),
    dy: fc.integer({ min: -7, max: 7 }),
    tileA: fc.integer({ min: 0, max: 3 }),
    tileB: fc.integer({ min: 0, max: 3 }),
    flipXA: fc.boolean(),
    flipYA: fc.boolean(),
    flipXB: fc.boolean(),
    flipYB: fc.boolean(),
  })
  .map((p): readonly [Sprite, Sprite] => [
    { x: p.ex, y: p.ey, tile: p.tileA, flipX: p.flipXA, flipY: p.flipYA },
    {
      x: Math.min(152, Math.max(0, p.ex + p.dx)),
      y: Math.min(136, Math.max(0, p.ey + p.dy)),
      tile: p.tileB,
      flipX: p.flipXB,
      flipY: p.flipYB,
    },
  ]);

const arbHudCell: fc.Arbitrary<number> = fc.oneof(
  { weight: 1, arbitrary: fc.constant(0) },
  {
    weight: 1,
    arbitrary: fc.integer({ min: 0, max: LIMITS.tileBankMax - 1 }).map((t) => HUD_TILE_BASE + t),
  },
  {
    weight: 1,
    arbitrary: fc.integer({ min: 0, max: LIMITS.glyphCount - 1 }).map((g) => HUD_GLYPH_BASE + g),
  },
);

export const arbHud: fc.Arbitrary<Uint16Array> = fc
  .array(arbHudCell, { minLength: HUD_CELLS, maxLength: HUD_CELLS })
  .map((cells) => Uint16Array.from(cells));

export const arbScroll: fc.Arbitrary<{ readonly x: number; readonly y: number }> = fc.record({
  x: fc.integer({ min: -300, max: 300 }),
  y: fc.integer({ min: -300, max: 300 }),
});

export const arbOffset: fc.Arbitrary<{ readonly dx: number; readonly dy: number }> = fc.record({
  dx: fc.integer({ min: -20, max: 20 }),
  dy: fc.integer({ min: -20, max: 20 }),
});

// Map sizes: mostly 1..32 per axis, about 1 in 10 scenes up to 256 per axis.
const arbMapDims: fc.Arbitrary<readonly [number, number]> = fc.oneof(
  {
    weight: 9,
    arbitrary: fc.tuple(fc.integer({ min: 1, max: 32 }), fc.integer({ min: 1, max: 32 })),
  },
  {
    weight: 1,
    arbitrary: fc.tuple(fc.integer({ min: 1, max: 256 }), fc.integer({ min: 1, max: 256 })),
  },
);

// Background map whose cells name only tiles 0..count-1.
function arbBackgroundMap(count: number): fc.Arbitrary<BackgroundMap> {
  return arbMapDims.chain(([widthTiles, heightTiles]) => {
    const size = widthTiles * heightTiles;
    return fc
      .uint8Array({ min: 0, max: count - 1, minLength: size, maxLength: size })
      .map((cells) => ({ widthTiles, heightTiles, cells, scrollX: 0, scrollY: 0 }));
  });
}

export const arbBackgroundScene: fc.Arbitrary<Scene> = fc
  .integer({ min: 1, max: LIMITS.tileBankMax })
  .chain((count) =>
    fc
      .tuple(arbBytes(LIMITS.tileBytes * count), arbBackgroundMap(count), arbShade)
      .map(([tiles, background, backdrop]) => ({
        tiles,
        backdrop: backdrop as Shade,
        background,
        sprites: [],
      })),
  );

// Crowded sprite lists: about 20% over the 40-sprite screen cap, and about 30% packed into
// a narrow y band so one line holds more than 10 sprites.
function arbCrowdedSprites(count: number): fc.Arbitrary<Sprite[]> {
  return fc.oneof(
    {
      weight: 5,
      arbitrary: fc.array(arbSprite(count, SPRITE_X, SPRITE_Y), {
        maxLength: LIMITS.spritesPerScreen,
      }),
    },
    {
      weight: 2,
      arbitrary: fc.array(arbSprite(count, SPRITE_X, SPRITE_Y), {
        minLength: LIMITS.spritesPerScreen + 1,
        maxLength: 80,
      }),
    },
    {
      weight: 3,
      arbitrary: fc
        .tuple(
          fc.integer({ min: -16, max: 120 }),
          fc.integer({ min: 0, max: 16 }),
          fc.integer({ min: LIMITS.spritesPerLine + 1, max: LIMITS.spritesPerScreen }),
        )
        .chain(([y0, span, n]) =>
          fc.array(arbSprite(count, SPRITE_X, fc.integer({ min: y0, max: y0 + span })), {
            minLength: n,
            maxLength: n,
          }),
        ),
    },
  );
}

export const arbCrowdedScene: fc.Arbitrary<Scene> = fc
  .integer({ min: 1, max: SMALL_BANK_TILES })
  .chain((count) =>
    fc
      .tuple(arbBytes(LIMITS.tileBytes * count), arbShade, arbCrowdedSprites(count))
      .map(([tiles, backdrop, sprites]) => ({ tiles, backdrop: backdrop as Shade, sprites })),
  );

// A scene that may break any rule checkScene knows about. About 40% of draws stay valid.
interface SceneParts {
  readonly tiles: Uint8Array;
  readonly backdrop: number;
  readonly sprites: readonly Sprite[];
  readonly background?: BackgroundMap | undefined;
  readonly hud?: Uint16Array | undefined;
}

const DEFECTS = [
  "sprite_tile_missing",
  "not_integer",
  "extreme_position",
  "tile_bank_partial",
  "tile_bank_too_large",
  "background_size",
  "background_cells_length",
  "background_tile_missing",
  "background_scroll_fraction",
  "hud_length",
  "hud_cell_invalid",
  "sprites_over_screen_limit",
] as const;
type Defect = (typeof DEFECTS)[number];

const OFF_SCREEN_FILLER: Sprite = { x: -16, y: -16, tile: 0, flipX: false, flipY: false };

function applyDefect(parts: SceneParts, defect: Defect | "none"): Scene {
  const withBackground = (edit: (bg: BackgroundMap) => BackgroundMap): BackgroundMap =>
    edit(
      parts.background ?? {
        widthTiles: 1,
        heightTiles: 1,
        cells: new Uint8Array(1),
        scrollX: 0,
        scrollY: 0,
      },
    );
  let next: SceneParts = parts;
  switch (defect) {
    case "none":
      break;
    case "sprite_tile_missing":
      next = {
        ...parts,
        sprites: [...parts.sprites, { ...OFF_SCREEN_FILLER, tile: LIMITS.tileBankMax - 1 }],
      };
      break;
    case "not_integer":
      next = { ...parts, sprites: [...parts.sprites, { ...OFF_SCREEN_FILLER, x: 0.5 }] };
      break;
    case "extreme_position":
      next = {
        ...parts,
        sprites: [...parts.sprites, { ...OFF_SCREEN_FILLER, x: 2_147_483_647, y: -2_147_483_648 }],
      };
      break;
    case "tile_bank_partial": {
      const tiles = new Uint8Array(parts.tiles.length + 3);
      tiles.set(parts.tiles);
      next = { ...parts, tiles };
      break;
    }
    case "tile_bank_too_large":
      next = { ...parts, tiles: new Uint8Array((LIMITS.tileBankMax + 1) * LIMITS.tileBytes) };
      break;
    case "background_size":
      next = {
        ...parts,
        background: withBackground((bg) => ({ ...bg, widthTiles: 0, cells: new Uint8Array(0) })),
      };
      break;
    case "background_cells_length":
      next = {
        ...parts,
        background: withBackground((bg) => ({
          ...bg,
          cells: new Uint8Array(bg.widthTiles * bg.heightTiles + 1),
        })),
      };
      break;
    case "background_tile_missing":
      next = {
        ...parts,
        background: withBackground((bg) => {
          const cells = new Uint8Array(bg.widthTiles * bg.heightTiles);
          cells[0] = LIMITS.tileBankMax - 1;
          return { ...bg, cells };
        }),
      };
      break;
    case "background_scroll_fraction":
      next = { ...parts, background: withBackground((bg) => ({ ...bg, scrollX: 0.5 })) };
      break;
    case "hud_length":
      next = { ...parts, hud: new Uint16Array(HUD_CELLS - 1) };
      break;
    case "hud_cell_invalid": {
      const hud = new Uint16Array(parts.hud ?? new Uint16Array(HUD_CELLS));
      hud[0] = HUD_GLYPH_BASE + LIMITS.glyphCount;
      next = { ...parts, hud };
      break;
    }
    case "sprites_over_screen_limit":
      next = {
        ...parts,
        sprites: [
          ...parts.sprites,
          ...Array.from({ length: LIMITS.spritesPerScreen + 1 }, () => OFF_SCREEN_FILLER),
        ],
      };
      break;
  }
  return {
    tiles: next.tiles,
    backdrop: next.backdrop as Shade,
    sprites: [...next.sprites],
    ...(next.background ? { background: next.background } : {}),
    ...(next.hud ? { hud: next.hud } : {}),
  };
}

const arbAnyBase: fc.Arbitrary<SceneParts> = fc
  .integer({ min: 1, max: SMALL_BANK_TILES })
  .chain((count) =>
    fc
      .tuple(
        arbBytes(LIMITS.tileBytes * count),
        arbShade,
        fc.array(arbSprite(count, SPRITE_X, SPRITE_Y), { maxLength: LIMITS.spritesPerScreen }),
        fc.option(arbBackgroundMap(count), { nil: undefined }),
        fc.option(arbHud, { nil: undefined }),
      )
      .map(([tiles, backdrop, sprites, background, hud]) => ({
        tiles,
        backdrop,
        sprites,
        background,
        hud,
      })),
  );

const arbDefect: fc.Arbitrary<Defect | "none"> = fc.oneof(
  { weight: 4, arbitrary: fc.constant("none" as const) },
  { weight: 6, arbitrary: fc.constantFrom(...DEFECTS) },
);

export const arbAnyScene: fc.Arbitrary<Scene> = fc
  .tuple(arbAnyBase, arbDefect)
  .map(([parts, defect]) => applyDefect(parts, defect));
