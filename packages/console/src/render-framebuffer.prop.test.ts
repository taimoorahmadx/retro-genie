// CR-P1, CR-P2, CR-P10, CR-P11: framebuffer totality, render purity, background scroll
// translation, and HUD layering.
// design.md, Correctness Properties, and section 5 "Scene and layers" (D-39 layer order,
// no wrap-around, blank tile for a missing bank tile, opaque HUD cells).
// Spec: console-runtime, task 8.4. Requirements 2.1 to 2.4, 4.1 to 4.7, 5.6, 5.8.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FONT_BANK } from "./font";
import { LIMITS } from "./limits";
import { renderScene } from "./render";
import { HUD_GLYPH_BASE, HUD_TILE_BASE, type Scene } from "./scene";
import { arbAnyScene, arbBackgroundScene, arbBytes, arbHud, arbOffset, arbScroll } from "./testing";
import { unpackTile } from "./tile";

// Each run renders at least one full 23,040-pixel frame.
const NUM_RUNS = 200;

const W = LIMITS.screenWidth;
const H = LIMITS.screenHeight;
const TILE = LIMITS.tileSize;
const HUD_COLS = LIMITS.screenTilesX;
const HUD_CELLS = LIMITS.screenTilesX * LIMITS.screenTilesY;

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

function withoutHud(scene: Scene): Scene {
  const { hud: _hud, ...rest } = scene;
  return rest;
}

// The 64 pixels a non-empty HUD cell must show. A tile past the bank is a blank tile
// (shade 0), the same rule the design gives for background cells.
function hudCellPixels(scene: Scene, value: number): Uint8Array | undefined {
  const tileCount = Math.floor(scene.tiles.length / LIMITS.tileBytes);
  if (value >= HUD_TILE_BASE && value < HUD_TILE_BASE + LIMITS.tileBankMax) {
    const t = value - HUD_TILE_BASE;
    return t < tileCount
      ? unpackTile(scene.tiles, t * LIMITS.tileBytes)
      : new Uint8Array(TILE * TILE);
  }
  if (value >= HUD_GLYPH_BASE && value < HUD_GLYPH_BASE + LIMITS.glyphCount) {
    return unpackTile(FONT_BANK, (value - HUD_GLYPH_BASE) * LIMITS.tileBytes);
  }
  return undefined;
}

describe("renderScene framebuffer properties", () => {
  it("CR-P1 framebuffer totality: any scene renders 23,040 shades from 0 to 3 without throwing", () => {
    fc.assert(
      fc.property(arbAnyScene, (scene) => {
        const fb = renderScene(scene);
        expect(fb).toBeInstanceOf(Uint8Array);
        expect(fb.length).toBe(LIMITS.framebufferSize);
        let bad = -1;
        for (let i = 0; i < fb.length; i++) {
          if ((fb[i] as number) > LIMITS.shadeCount - 1) {
            bad = i;
            break;
          }
        }
        expect(bad).toBe(-1);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P2 render purity: rendering into any prior target equals a fresh render, and the scene is unchanged", () => {
    fc.assert(
      fc.property(arbAnyScene, arbBytes(LIMITS.framebufferSize), (scene, prior) => {
        const before = structuredClone(scene);
        const fresh = renderScene(scene);
        const target = new Uint8Array(prior);
        const out = renderScene(scene, target);
        expect(out).toBe(target);
        expect(firstDiff(out, fresh)).toBe(-1);
        expect(scene).toEqual(before);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P10 background scroll translation: scroll s + d shifts the frame at s by d, and off-map pixels show the backdrop", () => {
    fc.assert(
      fc.property(arbBackgroundScene, arbScroll, arbOffset, (base, s, d) => {
        const bg = base.background;
        expect(bg).toBeDefined();
        if (!bg) {
          return;
        }
        const atS: Scene = { ...base, background: { ...bg, scrollX: s.x, scrollY: s.y } };
        const atSd: Scene = {
          ...base,
          background: { ...bg, scrollX: s.x + d.dx, scrollY: s.y + d.dy },
        };
        const a = renderScene(atS);
        const b = renderScene(atSd);

        // Pixel (x, y) at s + d equals pixel (x + dx, y + dy) at s.
        let shiftMismatch = -1;
        for (let y = 0; y < H && shiftMismatch === -1; y++) {
          const ys = y + d.dy;
          if (ys < 0 || ys >= H) {
            continue;
          }
          for (let x = 0; x < W; x++) {
            const xs = x + d.dx;
            if (xs < 0 || xs >= W) {
              continue;
            }
            if (b[y * W + x] !== a[ys * W + xs]) {
              shiftMismatch = y * W + x;
              break;
            }
          }
        }
        expect(shiftMismatch).toBe(-1);

        // No wrap-around: a screen pixel whose map position is outside the map shows the
        // backdrop, in both frames.
        const mapW = bg.widthTiles * TILE;
        const mapH = bg.heightTiles * TILE;
        const frames: ReadonlyArray<readonly [Uint8Array, number, number]> = [
          [a, s.x, s.y],
          [b, s.x + d.dx, s.y + d.dy],
        ];
        for (const [fb, sx, sy] of frames) {
          let backdropMismatch = -1;
          for (let y = 0; y < H && backdropMismatch === -1; y++) {
            const my = y + sy;
            for (let x = 0; x < W; x++) {
              const mx = x + sx;
              const outside = my < 0 || my >= mapH || mx < 0 || mx >= mapW;
              if (outside && fb[y * W + x] !== base.backdrop) {
                backdropMismatch = y * W + x;
                break;
              }
            }
          }
          expect(backdropMismatch).toBe(-1);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P11 HUD layering: an empty HUD equals no HUD, and each non-empty cell shows exactly its tile or glyph", () => {
    fc.assert(
      fc.property(arbAnyScene, arbHud, (scene, hud) => {
        const bare = withoutHud(scene);
        const noHud = renderScene(bare);

        const emptyHud = renderScene({ ...bare, hud: new Uint16Array(HUD_CELLS) });
        expect(firstDiff(emptyHud, noHud)).toBe(-1);

        const withHud = renderScene({ ...bare, hud });
        let mismatch = -1;
        for (let cell = 0; cell < HUD_CELLS && mismatch === -1; cell++) {
          const value = hud[cell] as number;
          const ox = (cell % HUD_COLS) * TILE;
          const oy = Math.floor(cell / HUD_COLS) * TILE;
          const pixels = hudCellPixels(bare, value);
          for (let py = 0; py < TILE && mismatch === -1; py++) {
            for (let px = 0; px < TILE; px++) {
              const i = (oy + py) * W + ox + px;
              // An empty cell leaves whatever lies below; a non-empty cell is opaque.
              const expected = pixels ? pixels[py * TILE + px] : noHud[i];
              if (withHud[i] !== expected) {
                mismatch = i;
                break;
              }
            }
          }
        }
        expect(mismatch).toBe(-1);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
