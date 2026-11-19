# Design Document

## Overview

Spec CS adds `packages/camera`: two pure functions and nothing else. `photoToSprite(pixels, options)` turns RGBA pixels into a 1-tile (8 × 8) or 4-tile (16 × 16) four-shade sprite with Atkinson dithering. `spriteToEditOps(tiles, recipe, options)` turns those tiles into the `add` and `set` edit operations that put the sprite into a game's art slot. Capture, preview, and touch-up stay in `apps/web`. The web app passes the operations to `applyOps` with its own context.

This design follows `docs/architecture.md` section 12 with the departures listed in "Open decisions and assumptions" (credit plan D-86: lean, one live property).

**Key decisions**

| # | Decision | Why |
|---|---|---|
| 1 | Two passes over the crop and no full-size gray buffer: pass 1 builds a 256-bin luma histogram, pass 2 computes luma again, maps it through a 256-entry stretch table, and adds it into the downscale box. | A 16.7 million pixel photo needs no extra 16 MB array and no sort. Stretch is a per-pixel map, so stretch-then-downscale and map-while-downscaling give the same numbers. A literal reference pipeline in the tests proves it (see Testing Strategy). |
| 2 | Every function returns `Result<T, CameraError>` and the entry points wrap their body in `try/catch`. All reads of caller-supplied objects go through one `readProp` helper. | R1.14 and R4.11: hostile values (throwing getters, proxies) must give an error value, never an exception. |
| 3 | Typed arrays are recognized with the intrinsic `%TypedArray%` getters, not `instanceof` or `.length`. | A subclass with a lying `length`, a Proxy, or an array from another realm cannot fool the check. No exception path is left in the type test. |
| 4 | `camera` has no schema import in `src/`. `SpriteRecipeView` and `SpriteEditOp` are local structural types. | Dependency rules in `tech-conventions.md`. A compile-time check in a test file proves a real `ValidRecipe` is assignable to the view. |
| 5 | The shared test arbitraries and the contract check live in an exported `testing` entry. | The vibe-coded Bayer half of the experiment runs the same CS-P1 check against its own function. |

## Architecture

### Module map

| File | Contents | Requirements |
|---|---|---|
| `src/types.ts` | `PixelBuffer`, `PhotoCrop`, `PhotoOptions`, `SpriteSize`, `SpriteTile`, `SpriteTiles`, `CAMERA_ERROR_CODES`, `CameraErrorCode`, `CameraError`, local `ok` and `err` helpers | R1, R2, R4 |
| `src/safe-read.ts` | `UNREADABLE`, `readProp`, `asByteArray`, `isTypedArray`, `intrinsicLength` | R1.14, R4.11 |
| `src/dither.ts` | Pure steps: `cropSquare`, `compositeLuma`, `lumaHistogram`, `stretchLevels`, `stretchTable`, `downscaleArea`, `atkinsonDither` | R2, R3 |
| `src/photo-to-sprite.ts` | `PHOTO_PIXELS_MAX`, input checking, `photoToSprite` orchestrator, `liftShadeZero`, `splitTiles` | R1, R2.3 |
| `src/sprite-ops.ts` | `SpriteRecipeView`, `SpriteEditOp`, `SpriteOpOptions`, `spriteToEditOps` | R4 |
| `src/index.ts` | Named exports of the public API (below). Step functions are not exported from the package | |
| `src/testing/index.ts` | `arbPixelInput`, `arbHostilePixels`, `arbHostileOptions`, `checkPhotoContract`, `checkNeverThrows` | CS-P1 |
| `src/testing/pixel-buffer-arb.ts`, `src/testing/photo-contract.ts` | The implementations behind the testing entry | CS-P1 |

Public API of `index.ts`: `photoToSprite`, `spriteToEditOps`, `PHOTO_PIXELS_MAX`, `CAMERA_ERROR_CODES`, and the types `PixelBuffer`, `PhotoCrop`, `PhotoOptions`, `SpriteSize`, `SpriteTile`, `SpriteTiles`, `CameraError`, `CameraErrorCode`, `SpriteRecipeView`, `SpriteEditOp`, `SpriteOpOptions`.

### Package setup

`packages/camera` holds only a `README.md` today. The package follows the pattern of `packages/genie` and `packages/engines`.

```json
{
  "name": "@retrogenie/camera",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "description": "RetroGenie camera-to-sprite: photo to four-shade sprite tiles, and the edit ops that assign them.",
  "sideEffects": false,
  "exports": {
    ".": { "types": "./src/index.ts", "default": "./src/index.ts" },
    "./testing": { "types": "./src/testing/index.ts", "default": "./src/testing/index.ts" }
  },
  "scripts": { "test": "vitest run", "typecheck": "tsc -p tsconfig.json" },
  "dependencies": { "@retrogenie/console": "workspace:*" },
  "peerDependencies": { "fast-check": "^4.10.2" },
  "peerDependenciesMeta": { "fast-check": { "optional": true } },
  "devDependencies": {
    "@retrogenie/schema": "workspace:*",
    "@types/node": "26.6.6",
    "fast-check": "4.10.2"
  }
}
```

- `tsconfig.json` is the same as `packages/engines`: extends `../../tsconfig.base.json`, `rootDir "."`, `types ["node"]`, `include ["src/**/*.ts"]`. Tests read `templates/*.json` with `readFileSync`, as `packages/genie` does, so no `resolveJsonModule` is needed.
- A `vitest.config.ts` is not required. `packages/genie` has none. Add the 30 s `testTimeout` copy from `packages/console` only if CS-P1 times out under full-suite load.
- The only new edges are workspace links (`pnpm install` rewrites the lockfile, no new third-party version). The `devDependencies` edge on `@retrogenie/schema` is the one the requirements assume. It never ships: no file in `src/` outside tests imports it.

### Data flow of `photoToSprite`

```mermaid
flowchart LR
    subgraph camChecks["checks, first error wins"]
        camDims["pixels, width, height"]
        camMax["pixel limit"]
        camData["data type and length"]
        camOpts["options"]
        camCropChk["crop"]
    end
    subgraph camSteps["steps in dither.ts"]
        camHist["luma histogram of the crop"]
        camLevels["low and high percentile"]
        camTable["stretch table of 256 entries"]
        camBox["area average to size x size"]
        camAtk["Atkinson to shades 0 to 3"]
    end
    camIn["PixelBuffer and options"] --> camDims
    camDims --> camMax
    camMax --> camData
    camData --> camOpts
    camOpts --> camCropChk
    camCropChk -->|"valid"| camHist
    camHist --> camLevels
    camLevels --> camTable
    camTable --> camBox
    camBox --> camAtk
    camAtk -->|"visibleShadesOnly: 0 becomes 1"| camSplit["split into 8x8 tiles, metasprite order"]
    camSplit --> camOut["ok SpriteTiles"]
    camDims -->|"any check fails"| camErr["err CameraError"]
```

## Components and Interfaces

`Result<T, E>` is the type exported by `@retrogenie/console`. That package exports only the type, not `ok` or `err` helpers (the schema package has its own). `types.ts` declares two three-line helpers instead of redefining `Result`.

### C1. Types (`types.ts`)

```ts
import type { Result } from "@retrogenie/console";

export interface PixelBuffer {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray; // RGBA, 4 bytes per pixel, row-major
}
export interface PhotoCrop { readonly x: number; readonly y: number; readonly side: number }
export interface PhotoOptions {
  readonly size?: SpriteSize;                // default 16
  readonly visibleShadesOnly?: boolean;      // default false
  readonly crop?: PhotoCrop;                 // default: center square
}
export type SpriteSize = 8 | 16;
export type SpriteTile = readonly number[];  // 64 integers 0..3, row-major, accepted by packTile
export interface SpriteTiles { readonly size: SpriteSize; readonly tiles: readonly SpriteTile[] }

export const CAMERA_ERROR_CODES = [
  "bad_dimensions", "too_many_pixels", "bad_data", "bad_data_length", "bad_options",
  "bad_crop", "unknown_slot", "size_mismatch", "bad_tiles", "tile_bank_full",
] as const;
export type CameraErrorCode = (typeof CAMERA_ERROR_CODES)[number];
export interface CameraError { readonly code: CameraErrorCode }

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = (code: CameraErrorCode): Result<never, CameraError> => ({ ok: false, error: { code } });
```

`SpriteTile` is a plain `number[]` at runtime (not `Uint8Array`), so hostile-input tests and JSON fixtures use the same shape. `packTile(pixels: ArrayLike<number>)` in `@retrogenie/console` reads 64 row-major values and masks each to 2 bits, so a `SpriteTile` is a valid argument (verified in `packages/console/src/tile.ts`). `packTile` does not validate. `spriteToEditOps` does (R4.6).

### C2. Safe reads (`safe-read.ts`)

```ts
export const UNREADABLE: unique symbol;
export function readProp(target: unknown, key: string): unknown;       // UNREADABLE if target is null or undefined, or the read throws
export function asByteArray(value: unknown): Uint8Array | Uint8ClampedArray | null;
export function isTypedArray(value: unknown): boolean;
export function intrinsicLength(typed: Uint8Array | Uint8ClampedArray): number;
```

- `readProp` is `try { return target[key] } catch { return UNREADABLE }` after a null and undefined guard. A value that is `UNREADABLE` fails every check that follows, so "a throwing read is treated as invalid" (R1.14) is one rule in one place.
- `asByteArray` calls the getter of `Symbol.toStringTag` on `%TypedArray%.prototype` (`Object.getPrototypeOf(Uint8Array.prototype)`) with `value` as receiver. The getter returns `undefined` for anything that is not a real typed array (plain objects, Proxies, `DataView`, `ArrayBuffer`), and a type name otherwise. The function returns `value` only for `"Uint8Array"` and `"Uint8ClampedArray"`. Subclasses (such as Node `Buffer`) count as `Uint8Array`, and arrays from another realm are accepted.
- `intrinsicLength` calls the `%TypedArray%.prototype.length` getter, so an overridden `length` property cannot lie about the buffer size. After `asByteArray` and the length check, indexing inside `0 .. length - 1` never reads `undefined`.

### C3. Pure steps (`dither.ts`)

All steps are pure and use integer arithmetic. Only `Math.floor` and `Math.min`/`Math.max` appear (all allowed by `biome-plugins/determinism.grit`; `Math.trunc` is allowed there too and not needed).

```ts
export interface SquareRegion { readonly x: number; readonly y: number; readonly side: number }
export interface RawCrop { readonly x: unknown; readonly y: unknown; readonly side: unknown }

export function cropSquare(width: number, height: number, crop: RawCrop | undefined): Result<SquareRegion, CameraError>;
export function compositeLuma(data: ArrayLike<number>, offset: number): number;         // 0..255
export function lumaHistogram(data: ArrayLike<number>, width: number, region: SquareRegion): Uint32Array; // 256 bins
export function stretchLevels(histogram: Uint32Array, total: number): { low: number; high: number };
export function stretchTable(low: number, high: number): Uint8Array;                     // 256 entries
export function downscaleArea(data: ArrayLike<number>, width: number, region: SquareRegion,
                              table: Uint8Array, size: number): Uint8Array;               // size * size, 0..255
export function atkinsonDither(gray: Uint8Array, size: number): Uint8Array;               // size * size, 0..3
```

`size` is a plain number in `downscaleArea` and `atkinsonDither`. The pipeline only passes 8 or 16 (R3.7), and the unit tests also pass 2 and 3 to use hand-computed oracles.

**`cropSquare` (R2.1 to R2.3).** With `crop` undefined: `side = min(width, height)`, `x = floor((width - side) / 2)`, `y = floor((height - side) / 2)`. With a crop: `x`, `y`, `side` must satisfy `Number.isInteger`, `side >= 1`, `x >= 0`, `y >= 0`, `x + side <= width`, `y + side <= height`. Anything else (including a non-number or `UNREADABLE` field) returns `bad_crop`. Nothing is read from the pixel data here.

**`compositeLuma` (R2.4, R2.5).** For the pixel at byte `offset`, with `a = data[offset + 3]`:
- Fast path `a === 255`: the composite of a channel `c` is `floor((c * 255 + 0) / 255) = c`, so `luma = (77 * r + 150 * g + 29 * b + 128) >> 8`.
- Otherwise each channel becomes `floor((c * a + 255 * (255 - a)) / 255)` (the dividend is at most 65,025, so a double division and `Math.floor` is exact), then the same luma formula.
- `>> 8` is safe because the dividend is at most 65,408 and never negative, so it equals `floor(x / 256)`.

**`lumaHistogram` and `stretchLevels` (R2.6).** The histogram counts the Luma of every pixel of the crop. `stretchLevels(histogram, total)` computes the level for a percentile `p` (2 and 98) as the smallest `v` with `cumulative(v) * 100 >= p * total`. A running sum over the 256 bins finds it with no sort. `cumulative * 100` is at most 1.7 × 10^9, which is exact in a double. For any `total >= 1` the loop ends at `v = 255` at the latest, so a level always exists, and `low <= high` always holds because the 2 percent threshold is below the 98 percent one.

**`stretchTable` (R2.7, R2.8).** For `high > low`: entry `l` is 0 if `l <= low`, 255 if `l >= high`, else `floor((l - low) * 255 / (high - low))` (dividend at most 65,025, exact). For `high <= low` (equal levels): the identity table. Applying the table per pixel is the same as stretching the whole crop first.

**`downscaleArea` (R2.9, R2.10).** For each target cell `(tx, ty)`, with `s = region.side`:
- `x0 = floor(tx * s / size)`, `x1 = max(x0 + 1, floor((tx + 1) * s / size))`. The same for rows.
- `sum` is the sum of `table[compositeLuma(...)]` over the box. `n = (x1 - x0) * (y1 - y0)`.
- Value = `floor((2 * sum + n) / (2 * n))`, which rounds half up.
- For `s >= size` the boxes tile the crop. For `s < size` each box is one source pixel and source pixels repeat, so the output still has exactly `size * size` cells (R2.10).
- Source byte offset: `((region.y + y) * width + region.x + x) * 4`, at most 67 million for any accepted buffer.

**`atkinsonDither` (R3).** Copies `gray` into an `Int32Array` working buffer `w` of `size * size`, then for `y = 0 .. size - 1`, `x = 0 .. size - 1` (row-major, never alternating):
1. `v = min(255, max(0, w[i]))`.
2. `shade = v >= 213 ? 0 : v >= 128 ? 1 : v >= 43 ? 2 : 3`; `level = [255, 170, 85, 0][shade]`.
3. `share = ((v - level) / 8) | 0`.
4. Add `share` to `w` at `(x+1, y)`, `(x+2, y)`, `(x-1, y+1)`, `(x, y+1)`, `(x+1, y+1)`, `(x, y+2)`, skipping cells outside the grid. No clamp on add.
5. Write `shade` to the output `Uint8Array`.

### C4. `photoToSprite` (`photo-to-sprite.ts`)

```ts
export const PHOTO_PIXELS_MAX = 16_777_216;
export function photoToSprite(pixels: PixelBuffer, options?: PhotoOptions): Result<SpriteTiles, CameraError>;
```

The parameter types describe valid callers. At runtime every value is treated as `unknown`, and tests pass hostile values with a cast.

**Check order (R1.9 to R1.13, R2.3).** One internal function `checkInput(pixels: unknown, options: unknown)` returns `Result<Checked, CameraError>` and runs these checks in this order. The first failure is returned.

| # | Check | Code |
|---|---|---|
| 1 | `typeof pixels === "object" && pixels !== null` | `bad_dimensions` |
| 2 | `width = readProp(pixels, "width")`, `Number.isSafeInteger(width) && width > 0` | `bad_dimensions` |
| 3 | the same for `height` | `bad_dimensions` |
| 4 | `width * height <= PHOTO_PIXELS_MAX` | `too_many_pixels` |
| 5 | `data = readProp(pixels, "data")` read only now, `asByteArray(data) !== null` | `bad_data` |
| 6 | `intrinsicLength(data) === width * height * 4` | `bad_data_length` |
| 7 | `options === undefined`, or `typeof options === "object" && options !== null` (so `null` fails) | `bad_options` |
| 8 | `size = readProp(options, "size")`: `undefined` means 16, else must be 8 or 16 (an `UNREADABLE` value fails) | `bad_options` |
| 9 | `visibleShadesOnly`: `undefined` means false, else `typeof === "boolean"` | `bad_options` |
| 10 | `crop = readProp(options, "crop")`: `undefined` means center square, else its `x`, `y`, `side` are read with `readProp` and passed to `cropSquare` | `bad_crop` |

Check 4 uses only the two numbers, so `data` is not read, and its bytes are never read, for an oversized claim. Other properties of `options` are never read (R1.12). Check 10 needs `width` and `height` only, so it comes last (R2.3). An `UNREADABLE` `crop` is a `bad_crop`, because `crop` is the property that R2.3 owns.

**Orchestration.**

```ts
export function photoToSprite(pixels, options) {
  try {
    const checked = checkInput(pixels, options);
    if (!checked.ok) return checked;
    const { width, data, size, visibleShadesOnly, region } = checked.value;
    const table = stretchTable(...Object.values(stretchLevels(lumaHistogram(data, width, region), region.side * region.side)));
    const gray = downscaleArea(data, width, region, table, size);
    const shades = atkinsonDither(gray, size);
    if (visibleShadesOnly) liftShadeZero(shades);       // 0 becomes 1 after dithering (R1.7)
    return ok({ size, tiles: splitTiles(shades, size) });
  } catch {
    return err("bad_data");
  }
}
```

(The sketch shows the order of steps. The real code names `low` and `high` explicitly.) `splitTiles` cuts the `size × size` grid into 8 × 8 tiles in Metasprite_Order: top-left, top-right, bottom-left, bottom-right for size 16, and one tile for size 8. Tiles are new arrays, so the output shares no memory with `data` (R1.8). Nothing in the pipeline writes to `data`, `pixels`, or `options`.

The final `catch` can only be reached by a defect or by a hostile container that passes every check above, which the intrinsic getters make practically impossible. It returns `bad_data` because a hostile container is the only plausible cause. See OD-6.

### C5. `spriteToEditOps` (`sprite-ops.ts`)

```ts
export interface SpriteRecipeView {
  readonly player: { readonly artSlot: string; readonly size: SpriteSize };
  readonly assets: readonly { readonly id: string; readonly kind: string }[];
  readonly artSlots: readonly { readonly id: string; readonly frames: readonly (readonly string[])[] }[];
}
export interface SpriteOpOptions { readonly slotId?: string }
export type SpriteEditOp =
  | { readonly type: "add"; readonly path: readonly ["assets"];
      readonly entry: { readonly id: string; readonly kind: "tile"; readonly rows: readonly string[] } }
  | { readonly type: "set"; readonly path: readonly ["artSlots", string, "frames"];
      readonly value: readonly (readonly string[])[] };

export function spriteToEditOps(tiles: SpriteTiles, recipe: SpriteRecipeView,
  options?: SpriteOpOptions | null): Result<readonly SpriteEditOp[], CameraError>;
```

The real `Recipe` is assignable to `SpriteRecipeView`: `player.size` is `8 | 16`, `assets` is a union of objects that each have `id` and `kind`, and `artSlots` hold `frames: string[][]` (checked in `packages/schema/src/recipe.ts`). The integration test passes a `ValidRecipe` to the typed parameter, so a schema change that breaks the view fails at compile time.

**Algorithm.** Each step returns the first error (R4.13), in this order:

1. **`bad_tiles`.** In one `try`: `tiles` is an object; `readProp(tiles, "size")` is 8 or 16; `readProp(tiles, "tiles")` is an array (`Array.isArray`) of length 1 for size 8 or 4 for size 16; each tile is an array or typed array (`Array.isArray` or `isTypedArray`) of length 64 whose values are all integers from 0 to 3. A throw or `UNREADABLE` anywhere gives `bad_tiles`.
2. **`unknown_slot`.** In one `try`, read the view: `player.artSlot` is a string, `player.size` is 8 or 16, `artSlots` and `assets` are arrays, and `options.slotId` (when `options` is not `undefined` or `null`, and `readProp` is not `undefined`) is a string. Target id = `slotId`, else `player.artSlot`. Find the first art slot whose `id` equals it. It needs `frames` as an array with `frames[0]` an array. Required count = `player.size === 8 ? 1 : 4` without `slotId`, else `frames[0].length`. Any throw, wrong type, missing slot, or missing first frame gives `unknown_slot`.
3. **`size_mismatch`.** `tiles.tiles.length !== required`.
4. **`tile_bank_full`.** `tileAssets + tiles.tiles.length > LIMITS.tileBankMax` (256, from `@retrogenie/console`), where `tileAssets` counts assets with `kind === "tile"`. The schema validator uses the same rule (`limit_tile_bank_max` in `validate.ts`).
5. **Ids (R4.9, R4.10).** Build a `Set` of every string `id` in `assets` (any kind). Then `n = 0`; for each tile in order: `while (ids.has("cam_" + n)) n++`, take `cam_<n>`, `n++`. The ids depend only on the recipe's asset ids. `cam_` plus an integer below 10^20 is at most 24 characters. Here `n` is at most `assets.length + 4`, so the ids stay short, and they match the schema id rule `^[a-z][a-z0-9]*(_[a-z0-9]+)*$` (checked in `packages/schema/src/primitives.ts`; `cam_12` is `cam` plus `_12`).
6. **Ops (R4.8).** One `add` per tile in Metasprite_Order: `{ type: "add", path: ["assets"], entry: { id, kind: "tile", rows } }`, where `rows[y]` is the 8 digits of tile values `y * 8 .. y * 8 + 7` joined as a string. Then one `set`: `{ type: "set", path: ["artSlots", targetId, "frames"], value: [[...newIds]] }`.

The function reads from `tiles`, `recipe`, and `options` and writes only to fresh arrays, so inputs stay deeply equal (R4.11). The whole body is inside `try/catch`, and the catch returns `unknown_slot`, the code of the step that reads the recipe, in case something slips through. The ops contain only strings and numbers, so they are accepted by the op parser (`add` keys `path`, `entry`; `set` keys `path`, `value`). `set` on `["artSlots", id, "frames"]` is walkable: the `frames` node is an index array, a leaf for `set`.

### Requirements traceability

| Requirement | Component | Verified by |
|---|---|---|
| R1.1, R1.2, R1.4, R1.5, R1.7, R1.8, R1.14 | C4, C2 | **CS-P1** |
| R1.3 | C4 order | `photo-to-sprite.test.ts` reference pipeline comparison |
| R1.6 | all `src/` files | `biome check` with the determinism plugin and the banned-globals rule (OD-4) |
| R1.9 to R1.13, R2.3 | C4 `checkInput`, C3 `cropSquare` | `photo-to-sprite.test.ts` error table, including the order case and the no-`data`-read case |
| R2.1, R2.2, R2.4 to R2.9 | C3 | `dither.test.ts` fixed vectors |
| R2.10 | C3 | **CS-P1** (tiny buffers), `dither.test.ts` |
| R3.1 to R3.5 | C3 `atkinsonDither` | `dither.test.ts` hand-computed oracle |
| R3.6, R3.7, R3.8 | C3 | **CS-P1** (whole pipeline), `dither.test.ts` |
| R3.9 | C3 | `dither.test.ts` |
| R4.1, R4.3 to R4.11, R4.13 | C5 | `sprite-ops.test.ts` |
| R4.2 | C5, `src/` imports | `source-rules.test.ts` (no schema import, no seed art slot id literal) |
| R4.12 | C5 plus real `applyOps` | `sprite-ops-seeds.test.ts` |

## Data Models

| Type | Where | Shape |
|---|---|---|
| `PixelBuffer`, `PhotoOptions`, `PhotoCrop` | `types.ts` | C1 |
| `SpriteTiles`, `SpriteTile`, `SpriteSize` | `types.ts` | `{ size: 8 \| 16, tiles: number[][] }`, each tile 64 integers 0..3, row-major |
| `CameraError`, `CameraErrorCode` | `types.ts` | `{ code }`, ten codes |
| `SquareRegion`, `RawCrop` | `dither.ts` | internal |
| `SpriteRecipeView`, `SpriteEditOp`, `SpriteOpOptions` | `sprite-ops.ts` | C5, local to `camera` |

No type of `packages/schema` is redefined. `SpriteEditOp` is a structural subset of the schema's `EditOp` (`add` and `set` only).

### Worked oracle for `atkinsonDither`

Input grid, size 3, row-major `[200, 60, 50, 128, 255, 0, 60, 180, 221]`. The table lists the cell, its working value at the visit, the clamped value, the shade chosen, the error, and the share. Values were computed by hand and checked with a throwaway script.

| Cell (x, y) | Working | Clamped | Shade | Error | Share | Effect |
|---|---|---|---|---|---|---|
| (0,0) | 200 | 200 | 1 | 30 | +3 | adds to (1,0), (2,0), (0,1), (1,1), (0,2) |
| (1,0) | 63 | 63 | 2 | -22 | -2 | `-22 / 8` is -2.75, toward zero is -2 |
| (2,0) | 51 | 51 | 2 | -34 | -4 | right neighbors are outside, discarded |
| (0,1) | 129 | 129 | 1 | -41 | -5 | the cell at (-1, 2) is outside, discarded |
| (1,1) | 247 | 247 | 0 | -8 | -1 | |
| (2,1) | **-12** | **0** | 3 | 0 | 0 | the clamp matters here |
| (0,2) | 57 | 57 | 2 | -28 | -3 | `-28 / 8` is -3.5, toward zero is -3 |
| (1,2) | 169 | 169 | 1 | -1 | 0 | `-1 / 8` truncates to 0 |
| (2,2) | 213 | 213 | 0 | -42 | -5 | exactly the threshold 213 |

Expected shades: `[1, 2, 2, 1, 0, 3, 2, 1, 0]`. Two mistakes give a different answer. If the working value of (2,1) is not clamped before the error is computed, the share becomes -1, cell (2,2) ends at 212, and the last shade becomes 1 (`[1, 2, 2, 1, 0, 3, 2, 1, 1]`). If the share is rounded with `Math.floor`, the negative shares change and the shades differ later in the grid.

Other fixed vectors for `dither.test.ts`:

| Step | Input | Expected |
|---|---|---|
| `compositeLuma` | opaque (255,0,0), (0,255,0), (0,0,255), white, black, (100,150,200) | 77, 149, 29, 255, 0, 141 |
| composite channel | c=100 with a=128, c=0 with a=0, c=0 with a=1, c=255 with a=10 | 177, 255, 254, 255 (alpha 0 is white) |
| `stretchLevels` + `stretchTable` | luma `[10, 20, 30, 200]` | low 10, high 200, mapped `[0, 13, 26, 255]` |
| `stretchLevels` | one pixel, or 99 pixels of 255 and one of 0 | low equals high, identity table, no error |
| `downscaleArea` | 3 × 3 source `0,10,...,80`, size 2, identity table | `[0, 15, 45, 60]` (boxes are 1 and 2 wide) |
| `downscaleArea` | 1 × 1 source, size 8 | 64 equal cells |
| `atkinsonDither` | 3 × 3 all 255, all 0 | all shade 0, all shade 3 |
| `cropSquare` | 10 × 7, 7 × 10, 8 × 7 | (1,0,7), (0,1,7), (0,0,7) |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Credit plan (D-86): one live property. The rest of R2, R3, and R4 are fixed-vector and example tests. No retired or deferred property is added.

### Property 1: CS-P1, a photo can never break the pipeline

*For any* pixel buffer (including 1 × 1, single row or column, extreme aspect ratios, all 0, all 255, fully transparent, and uniform images, in either typed array kind) and *for any* option combination in the valid option space (`size` 8 or 16, `visibleShadesOnly` true or false, a valid crop or none), `photoToSprite` does not throw and returns ok. The output has `size` equal to the requested size (16 by default) and `size === 8 ? 1 : 4` tiles in Metasprite_Order, each with exactly 64 integer shades, so the grid holds exactly `size × size` pixels. Every shade is in 0..3, or in 1..3 when `visibleShadesOnly` is true. Two calls with equal inputs return deeply equal output. The output with `visibleShadesOnly` true equals the output with it false with each 0 replaced by 1. `pixels`, `pixels.data`, and `options` are deeply equal to their snapshots after the call. *For any* hostile value as `pixels` or `options` (any type, including `null`, `undefined`, objects whose properties throw when read, and Proxies), `photoToSprite` does not throw and returns either ok or an error whose code is in `CAMERA_ERROR_CODES`.

**Validates: Requirements 1.1, 1.2, 1.4, 1.5, 1.7, 1.8, 1.14, 2.10, 3.6, 3.7**

- **Test file and name:** `packages/camera/src/photo-to-sprite.prop.test.ts`, test names start with `CS-P1`. At least 100 runs (set 200), tagged `Feature: camera-to-sprite, Property CS-P1`. Two `fc.assert` calls: one on well-formed input (`checkPhotoContract`), one on hostile input (`checkNeverThrows`).
- **Generators (fast-check), in `src/testing/pixel-buffer-arb.ts`:**
  - `arbPixelInput`: `fc.record({ pixels, options })` built with `chain`, so the crop fits the buffer. Width and height come from `fc.oneof` of: `fc.integer({ min: 1, max: 40 })` (weight 6), `fc.constant(1)` (weight 2), a thin buffer `1 × fc.integer({ min: 1, max: 200 })` and its transpose (weight 2), and `fc.integer({ min: 41, max: 120 })` (weight 1). Sizes that are smaller than the sprite size (below 8 and below 16) come out often, which exercises R2.10.
  - `data`: `fc.oneof` of random bytes (`fc.uint8Array`), all 0, all 255, alpha 0 with random color, alpha 255 with random color, a single uniform RGBA, and a horizontal ramp, each as `Uint8Array` or `Uint8ClampedArray`.
  - `options`: `size` from `fc.constantFrom(undefined, 8, 16)`, `visibleShadesOnly` from `fc.constantFrom(undefined, true, false)`, `crop` from `undefined` or a record with `side` in `1 .. min(w, h)`, `x` in `0 .. w - side`, `y` in `0 .. h - side`. Absent keys are left out. An `options` of `undefined` is generated too.
  - `arbHostilePixels` and `arbHostileOptions`: `fc.oneof` of `null`, `undefined`, numbers (NaN, 0, -1, 1.5, Infinity, 2^53), strings, arrays, and plain objects. For pixels also: objects with a throwing getter on each of `width`, `height`, `data`; a revoked or throwing Proxy; width and height claims above the limit with a short `data`; `data` that is a `Uint16Array`, `ArrayBuffer`, `DataView`, plain array, or a `Uint8Array` subclass with a lying `length`; a `data` of the wrong length. For options also: `size` of 7, `"8"`, `NaN`; `visibleShadesOnly` of 1 or `"true"`; `crop` of `null`, a number, and records with fractional, negative, or too large fields; throwing getters on each key.
- **`checkPhotoContract(fn, pixels, options)`** (in `src/testing/photo-contract.ts`): takes the function under test as `(pixels: unknown, options: unknown) => unknown`. It snapshots `data` (a copy) and `options` (`structuredClone`), calls `fn` twice and once more with `visibleShadesOnly` flipped, and asserts every clause of the property with `node:assert/strict` (`deepStrictEqual` treats -0 and 0 as different, which is the strict reading of "deeply equal"). It throws on a violation, so it works in any test runner.
- **`checkNeverThrows(fn, pixels, options)`:** calls `fn` inside a `try`, fails if it throws, and checks the result is `{ ok: true }` or `{ ok: false, error: { code } }` with a known code. It takes no snapshot, because hostile values cannot be cloned.
- **Shared with the Bayer half.** Both helpers take the function as an argument, so the vibe-coded Bayer function runs the same two `fc.assert` calls without copying a generator or a check. This design does not specify Bayer.
- **Regression rule:** a shrunk counterexample becomes a unit test and gets a row in `docs/kiro/pbt-catches.md` (tech-conventions).

## Error Handling

Neither function throws. Neither writes to its inputs. On an error the caller gets `{ ok: false, error: { code } }` and no partial output, and the `apps/web` caller keeps its recipe and shows its own message.

| Code | Returned by | When | What the caller sees |
|---|---|---|---|
| `bad_dimensions` | `photoToSprite` | `pixels` is not a non-null object, or `width` or `height` is not a positive safe integer, or reading either throws | error value, no sprite |
| `too_many_pixels` | `photoToSprite` | `width * height` is above `PHOTO_PIXELS_MAX`. Checked before `data` is read | error value, no bytes read |
| `bad_data` | `photoToSprite` | `data` is not a `Uint8Array` or `Uint8ClampedArray`, or reading it throws. Also the last-resort catch (OD-6) | error value |
| `bad_data_length` | `photoToSprite` | `data` length is not `width * height * 4` | error value |
| `bad_options` | `photoToSprite` | `options` is not `undefined` or a non-null object, `size` is not 8 or 16, `visibleShadesOnly` is not a boolean, or reading one throws | error value |
| `bad_crop` | `photoToSprite` | `crop` is present and a field is not an integer, `side < 1`, a coordinate is negative, the square leaves the image, or reading the crop throws | error value, input unchanged |
| `unknown_slot` | `spriteToEditOps` | no art slot with the target id, no first frame, `slotId` present but not a string, the view fields are missing or throw (including `assets`, OD-5), or the last-resort catch | error value, no ops |
| `size_mismatch` | `spriteToEditOps` | tile count differs from the count the target slot needs | error value, no ops |
| `bad_tiles` | `spriteToEditOps` | `tiles` is not valid `SpriteTiles` | error value, no ops |
| `tile_bank_full` | `spriteToEditOps` | tile assets plus new tiles exceed the console tile bank limit | error value, no ops |

When more than one error applies, `photoToSprite` returns the first in the order of the check table (C4) and `spriteToEditOps` returns the first of `bad_tiles`, `unknown_slot`, `size_mismatch`, `tile_bank_full` (R4.13).

Valid ops can still be rejected later by `applyOps` (for example, the 64 KB cartridge limit). That error is the web app's to show, and the recipe stays unchanged because `applyOps` works on a copy.

## Testing Strategy

PBT applies to `photoToSprite`: a pure function with a large input space and clear universal invariants (shape, range, determinism, no mutation, totality), so it gets the one live property CS-P1 with `fast-check`. The step functions and `spriteToEditOps` have small, fully specified behavior, so they get fixed-vector and example tests.

| Layer | File | Notes |
|---|---|---|
| Property | `photo-to-sprite.prop.test.ts` (CS-P1) | At least 100 runs, tagged `Feature: camera-to-sprite, Property CS-P1`. Uses the helpers of the `testing` entry. |
| Steps | `dither.test.ts` | The vector table and the 3 × 3 Atkinson oracle in "Data Models". Also a clamp-less variant that must differ, and a check that the input grid is unchanged and the output is a new array (R3.6). |
| Reference pipeline | `photo-to-sprite.test.ts` | A test-local literal implementation of R2 and R3 as written (full-size arrays, stretch the whole crop, then downscale) is compared with `photoToSprite` on about 20 fixed buffers: odd and even aspect, explicit crops, partial alpha, `s < size`. This proves the two-pass shortcut (decision 1) and the step order (R1.3). |
| Input errors | `photo-to-sprite.test.ts` | One case per code, a case with several defects to check the order (R1.13), and `too_many_pixels` with `width = 1e9`, `height = 1e9`, and a `data` getter that counts reads: the count stays 0. Throwing getters on each property, `options: null`, a `Proxy`, a `Uint8Array` subclass with a lying `length`, and a `DataView`. |
| Big input | `photo-to-sprite.test.ts` | A 4096 × 4096 `Uint8Array` (64 MB) of a horizontal ramp returns ok with the right shape. No timing assertion. It shows the limit input works and the downscale sums stay exact: the largest box sum is 262,144 pixels times 255, about 6.7 × 10^7, far below 2^53. The sum is never taken with `\| 0` anyway. |
| Ops | `sprite-ops.test.ts` | One case per error and for the precedence order (all four defects, then fix them one at a time). Id gaps (`cam_0`, `cam_2` present gives `cam_1`, `cam_3`), a recipe with an asset of a non-tile kind named `cam_0`, an explicit `slotId`, `options` of `undefined` and `null`, a 254-tile recipe (`tile_bank_full` for 4 tiles, ok for 2), hostile recipes (throwing getters, `assets` not an array), and a deep-equal check that `tiles`, `recipe`, and `options` are unchanged. |
| Seed integration | `sprite-ops-seeds.test.ts` | For each of the four `templates/*.json` (loaded with `readFileSync`, validated with `validateRecipe`): build tiles of the size `player.size` requires with `photoToSprite` from a fixed buffer, call `spriteToEditOps`, run `applyOps(recipe, ops, { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns })` from `@retrogenie/schema` and `@retrogenie/schema/stand-in`, and assert ok, one frame in the target slot listing the new ids, and rows that match the tile shades. The recipe is passed to a parameter typed `SpriteRecipeView`, a compile-time check of R4.2. The ids pass the schema id rules because `applyOps` validates the final recipe. |
| Source rules | `source-rules.test.ts` | Covers R4.2 only. Reads the non-test `src/*.ts` files as text. Asserts no import of `@retrogenie/schema`, and no string literal of a seed art slot id (`"hero_art"`, `"kid_art"`, `"cat_art"`, `"crawler_art"`). R1.6 is not scanned here: `biome check` enforces it (see the next row). |
| Compile and lint | `pnpm typecheck`, `biome check packages/camera` | `src/testing/` is part of `src/`, so it is type-checked. `biome check` enforces R1.6 with the determinism plugin and the banned-globals rule (OD-4). Both also apply to test files and `src/testing/`, because they sit under `src/`. That is fine, since none of them uses a banned call. The scaffold task verifies the rule fires: it temporarily adds a file with `Math.random()` under `packages/camera/src/`, confirms `biome check` fails, then deletes the file. |

Property-based tests are not used for `spriteToEditOps` (small input space with example coverage, credit plan) or for the web capture (out of scope). The `tests/` cross-package folder is not needed for this spec.

## Open decisions and assumptions

| ID | Item | Assumption or choice in this design |
|---|---|---|
| D-09 | Sprite transparency | Decided: index 0 is transparent, and the decision text says camera sprites use shades 1 to 3. The requirements default `visibleShadesOnly` to false, so the Bayer vs Atkinson experiment can compare four-shade output. **Confirmed by the human:** `apps/web` passes `visibleShadesOnly: true` for entity art. The web hook in a later phase does this, and nothing in this spec changes. |
| D-86 | Credit plan | Lean spec, one live property, Atkinson only. The Bayer 4 × 4 mode is the vibe-coded half (`docs/kiro/experiments/spec-vs-vibe.md`) and is not specified here. |
| EXP | Experiment pairing | The `testing` entry (arbitraries plus `checkPhotoContract` and `checkNeverThrows`) is built to be reused by the Bayer half, so the shared property test ("output contains only indices 0 to 3 at the target size") is the same code for both. |
| Deferred | Camera extras | The 16 × 16 touch editor, other dither modes, portrait sizes, and the palette picker stay in `docs/deferred.md` ("Camera extras"). Nothing here depends on them. |
| OD-1 | Departures from `docs/architecture.md` section 12 | (a) The "Pack tiles" step is not in `camera`: `SpriteTiles` holds 64 unpacked shades per tile, and the caller uses `packTile` when it needs bytes (the requirements' out-of-scope list says so). (b) The architecture's `photoToSprite(pixels, options) -> SpriteTiles` is now a `Result<SpriteTiles, CameraError>`, and the options type is `PhotoOptions`, not `DitherOptions`. (c) `camera` also exports `spriteToEditOps`, which section 12 gives to `apps/web` ("Assign"). `apps/web` still calls `applyOps`. (d) The architecture suggests stretching again after the downscale. The requirements stretch once, before it. (e) A test-only `devDependency` on `@retrogenie/schema`, while the package table says camera never imports schema. **Note, not edited:** section 12 and the `camera` row of the package table need a one-line update: "`photoToSprite` returns `Result<SpriteTiles, CameraError>`, `SpriteTiles` is unpacked 8 × 8 shade grids in metasprite order, `spriteToEditOps` builds the assignment ops, and the package imports only `console`." |
| OD-2 | Dependency edge | The `@retrogenie/schema` devDependency edge (test-only) is **confirmed by the human**. |
| OD-3 | New package install | A new workspace package needs `pnpm install` to link `node_modules`. The agent session cannot assume it ran. |
| OD-4 | Determinism lint | **Decided and approved by the human.** `packages/camera/src/**` is added to the `includes` of the first override in the root `biome.json`, the one that attaches `biome-plugins/determinism.grit` and the banned-globals rule. The scaffold task makes this change and verifies the rule fires (see the "Compile and lint" row of the Testing Strategy). `biome check` then enforces R1.6. |
| OD-5 | R4.4 and unreadable `assets` | R4.4 puts "the recipe does not provide the art slot list and `player` fields" under `unknown_slot` but does not name `assets`. This design returns `unknown_slot` for a missing or unreadable `assets` too, so a hostile recipe always gets one of the ten codes. A dedicated `bad_recipe` code would be clearer for callers, but it would add a code to the glossary (a requirements change, not made here). |
| OD-6 | Last-resort catch in `photoToSprite` | R1.14 requires no throw but names no code for an unexpected failure. This design returns `bad_data`. The catch should be unreachable. |
| OD-7 | `options: null` | R1.12 says `options` must be `undefined` or an object, so `photoToSprite` returns `bad_options` for `null`. `spriteToEditOps` accepts `null` as "no options" because R4.3 says so. The two functions differ on purpose. |
| OD-8 | Percentile definition (R2.6) | Checked: for `N >= 1` a level always exists (`v = 255` satisfies the test), and `low <= high` always holds. Consequences worth knowing, not defects: the darkest 2 percent of pixels map to 0 and the lightest 2 percent to 255, and an image with at least 98 percent of one luma has equal levels and is not stretched. |
| OD-9 | R3.1 grid sizes | R3 states the dither for sizes 8 and 16. The step takes any positive `size`, so the oracle tests can use 3 × 3. The public function still accepts only 8 and 16. |
| OD-10 | Glossary claims verified | `packTile` accepts an `ArrayLike<number>` of 64 row-major shades (true, `packages/console/src/tile.ts`). `Result` is exported from `@retrogenie/console` as a type only (no `ok` or `err`). `LIMITS.tileBankMax` is 256. `applyOps`, `standInSizeFns` (`@retrogenie/schema/stand-in`), and the types `Recipe`, `ValidRecipe`, `EditContext` exist. **`parseOps` exists in `packages/schema/src/ops.ts` but is not exported from the package entry**, and the id helper `id()` is internal. The tests reach both only through `applyOps`, which calls `parseOps` and validates ids. |
| OD-11 | Art slot frames lost | The seed art slots have two frames (a walk animation). R4.8 replaces them with one frame, as the requirements' out-of-scope list says, so a player who assigns a selfie loses that animation. **Accepted by the human for the selfie demo** (one frame is fine). A product note for the web hook, not a design change. |
| OD-12 | Known limit | `spriteToEditOps` scans `assets` once, so its cost grows with `assets.length`. A recipe that passed `validateRecipe` is bounded by the cartridge size limit. A hostile sparse array with a huge `length` is outside CS-P1 and has no guard. |
| OD-13 | Architecture doc update | `docs/architecture.md` section 12 and the `camera` row of the package table get the one-line update given in OD-1. It is done in the last task of this spec, in the same change set as this design's departures (spec-conventions). It is a plan note: nothing in `docs/architecture.md` is edited by this design update. |
