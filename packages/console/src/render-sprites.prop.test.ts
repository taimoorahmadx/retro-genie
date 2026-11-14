// CR-P5 to CR-P9: single-sprite placement, flips, and transparency; sprite priority;
// per-screen and per-line sprite caps; metasprite flip.
// design.md, Correctness Properties, and section 5 "Scene and layers" (shade 0 is
// transparent, earlier sprites win, only the first spritesPerScreen sprites are considered,
// the first spritesPerLine eligible sprites per line are drawn).
// Spec: console-runtime, task 8.5. Requirements 3.3, 5.1 to 5.7.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Shade } from "./framebuffer";
import { LIMITS } from "./limits";
import { renderScene } from "./render";
import { metaSprite, type Scene, type Sprite } from "./scene";
import {
  arbCrowdedScene,
  arbOnScreenPos16,
  arbOverlappingPair,
  arbShade,
  arbSpritePos,
  arbTileBank,
  arbTileBytes,
} from "./testing";
import { unpackTile } from "./tile";

const NUM_RUNS = 200;

const W = LIMITS.screenWidth;
const H = LIMITS.screenHeight;
const TILE = LIMITS.tileSize;

// Index of the first differing entry, or -1, so a failure names a pixel instead of
// dumping two 23,040-entry buffers.
function firstDiff(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) {
    return Math.min(a.length, b.length);
  }
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      return i;
    }
  }
  return -1;
}

// The shade a sprite shows at (px, py) inside its own 8 x 8 box, flips applied.
// Computed from unpackTile so the expectation does not reuse the renderer's index math.
function spritePixel(tiles: Uint8Array, sprite: Sprite, px: number, py: number): number {
  const pixels = unpackTile(tiles, sprite.tile * LIMITS.tileBytes);
  const sx = sprite.flipX ? TILE - 1 - px : px;
  const sy = sprite.flipY ? TILE - 1 - py : py;
  return pixels[sy * TILE + sx] as number;
}

// Design section 5: eligible on line y when sy <= y < sy + 8 and the box overlaps the
// screen horizontally.
function eligibleOnLine(sprite: Sprite, y: number): boolean {
  return sprite.y <= y && y < sprite.y + TILE && sprite.x < W && sprite.x + TILE > 0;
}

describe("renderScene sprite properties", () => {
  it("CR-P5 single sprite placement, flips, and transparency: non-zero flipped tile pixels inside the box, backdrop elsewhere", () => {
    fc.assert(
      fc.property(
        arbTileBytes,
        arbSpritePos,
        fc.boolean(),
        fc.boolean(),
        arbShade,
        (tiles, pos, flipX, flipY, backdrop) => {
          const sprite: Sprite = { x: pos.x, y: pos.y, tile: 0, flipX, flipY };
          const scene: Scene = { tiles, backdrop: backdrop as Shade, sprites: [sprite] };
          const fb = renderScene(scene);
          expect(fb.length).toBe(LIMITS.framebufferSize);

          let mismatch = -1;
          for (let y = 0; y < H && mismatch === -1; y++) {
            for (let x = 0; x < W; x++) {
              const px = x - pos.x;
              const py = y - pos.y;
              let expected = backdrop;
              if (px >= 0 && px < TILE && py >= 0 && py < TILE) {
                const shade = spritePixel(tiles, sprite, px, py);
                if (shade !== 0) {
                  expected = shade;
                }
              }
              if (fb[y * W + x] !== expected) {
                mismatch = y * W + x;
                break;
              }
            }
          }
          expect(mismatch).toBe(-1);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P6 sprite priority: where the earlier of two overlapping sprites is non-zero, its pixel shows", () => {
    // The pair names tiles 0 to 3, so the bank holds 4 tiles.
    fc.assert(
      fc.property(arbOverlappingPair, arbTileBank(4), arbShade, (pair, tiles, backdrop) => {
        const [first, second] = pair;
        const scene: Scene = { tiles, backdrop: backdrop as Shade, sprites: [first, second] };
        const fb = renderScene(scene);

        let mismatch = -1;
        for (let py = 0; py < TILE && mismatch === -1; py++) {
          for (let px = 0; px < TILE; px++) {
            const x = first.x + px;
            const y = first.y + py;
            if (x < 0 || x >= W || y < 0 || y >= H) {
              continue;
            }
            const shade = spritePixel(tiles, first, px, py);
            if (shade !== 0 && fb[y * W + x] !== shade) {
              mismatch = y * W + x;
              break;
            }
          }
        }
        expect(mismatch).toBe(-1);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P7 per-screen sprite cap: rendering equals rendering with sprites cut to the first spritesPerScreen", () => {
    fc.assert(
      fc.property(arbCrowdedScene, (scene) => {
        const full = renderScene(scene);
        const cut = renderScene({
          ...scene,
          sprites: scene.sprites.slice(0, LIMITS.spritesPerScreen),
        });
        expect(firstDiff(full, cut)).toBe(-1);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P8 per-line sprite cap: row y equals row y rendered with only the first spritesPerLine sprites eligible on y", () => {
    fc.assert(
      fc.property(arbCrowdedScene, fc.integer({ min: 0, max: H - 1 }), (scene, y) => {
        const considered = scene.sprites.slice(0, LIMITS.spritesPerScreen);
        const drawn = considered
          .filter((sprite) => eligibleOnLine(sprite, y))
          .slice(0, LIMITS.spritesPerLine);

        const full = renderScene(scene);
        const capped = renderScene({ ...scene, sprites: drawn });
        const rowFull = full.subarray(y * W, (y + 1) * W);
        const rowCapped = capped.subarray(y * W, (y + 1) * W);
        expect(firstDiff(rowFull, rowCapped)).toBe(-1);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P9 metasprite flip: the flipped 16 x 16 metasprite equals the unflipped one mirrored on the same axes", () => {
    const SIZE = 2 * TILE;
    fc.assert(
      fc.property(
        arbTileBank(4),
        arbOnScreenPos16,
        fc.boolean(),
        fc.boolean(),
        arbShade,
        (tiles, pos, flipX, flipY, backdrop) => {
          const ids = [0, 1, 2, 3] as const;
          const plain = renderScene({
            tiles,
            backdrop: backdrop as Shade,
            sprites: metaSprite(pos.x, pos.y, ids, false, false),
          });
          const flipped = renderScene({
            tiles,
            backdrop: backdrop as Shade,
            sprites: metaSprite(pos.x, pos.y, ids, flipX, flipY),
          });

          let mismatch = -1;
          for (let y = 0; y < H && mismatch === -1; y++) {
            for (let x = 0; x < W; x++) {
              const i = x - pos.x;
              const j = y - pos.y;
              let expected: number | undefined;
              if (i >= 0 && i < SIZE && j >= 0 && j < SIZE) {
                const mi = flipX ? SIZE - 1 - i : i;
                const mj = flipY ? SIZE - 1 - j : j;
                expected = plain[(pos.y + mj) * W + pos.x + mi];
              } else {
                // Outside the 16 x 16 area neither frame has sprite pixels.
                expected = plain[y * W + x];
              }
              if (flipped[y * W + x] !== expected) {
                mismatch = y * W + x;
                break;
              }
            }
          }
          expect(mismatch).toBe(-1);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
