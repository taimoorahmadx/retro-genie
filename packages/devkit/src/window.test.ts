import { HUD_EMPTY, hudGlyph, hudTile, LIMITS, textToGlyphs } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import { gridToTile } from "./sprite";
import { drawDialogue, drawWindow, pageText, type WindowRect, windowTileGrids } from "./window";

function emptyHud(): Uint16Array {
  return new Uint16Array(LIMITS.screenTilesX * LIMITS.screenTilesY).fill(HUD_EMPTY);
}

describe("windowTileGrids", () => {
  it("provides 9 valid 8x8 grids that each pass gridToTile", () => {
    expect(windowTileGrids).toHaveLength(9);
    for (const grid of windowTileGrids) {
      const res = gridToTile(grid);
      expect(res.ok).toBe(true);
    }
  });
});

describe("drawWindow", () => {
  it("returns a copy without mutating the input HUD and draws frame with hudTile(tileBase + i)", () => {
    const hud = emptyHud();
    const rect: WindowRect = { x: 2, y: 3, w: 4, h: 3 };
    const tileBase = 10;

    const out = drawWindow(hud, rect, tileBase);
    expect(out).not.toBe(hud);
    expect(Array.from(hud).every((c) => c === HUD_EMPTY)).toBe(true);

    // Top row: 0, 1, 1, 2
    expect(out[3 * LIMITS.screenTilesX + 2]).toBe(hudTile(tileBase + 0));
    expect(out[3 * LIMITS.screenTilesX + 3]).toBe(hudTile(tileBase + 1));
    expect(out[3 * LIMITS.screenTilesX + 4]).toBe(hudTile(tileBase + 1));
    expect(out[3 * LIMITS.screenTilesX + 5]).toBe(hudTile(tileBase + 2));
    // Middle row: 3, 4, 4, 5
    expect(out[4 * LIMITS.screenTilesX + 2]).toBe(hudTile(tileBase + 3));
    expect(out[4 * LIMITS.screenTilesX + 3]).toBe(hudTile(tileBase + 4));
    expect(out[4 * LIMITS.screenTilesX + 4]).toBe(hudTile(tileBase + 4));
    expect(out[4 * LIMITS.screenTilesX + 5]).toBe(hudTile(tileBase + 5));
    // Bottom row: 6, 7, 7, 8
    expect(out[5 * LIMITS.screenTilesX + 2]).toBe(hudTile(tileBase + 6));
    expect(out[5 * LIMITS.screenTilesX + 3]).toBe(hudTile(tileBase + 7));
    expect(out[5 * LIMITS.screenTilesX + 4]).toBe(hudTile(tileBase + 7));
    expect(out[5 * LIMITS.screenTilesX + 5]).toBe(hudTile(tileBase + 8));
  });

  it("clips a rectangle that leaves the 20x18 grid without writing outside it", () => {
    const hud = emptyHud();
    const rect: WindowRect = { x: -1, y: -1, w: 25, h: 22 };
    const out = drawWindow(hud, rect, 0);

    expect(out.length).toBe(LIMITS.screenTilesX * LIMITS.screenTilesY);
    // (0, 0) corresponds to rect col=1, row=1 -> center fill (tile 4)
    expect(out[0]).toBe(hudTile(4));
    // (19, 17) corresponds to rect col=20, row=18 -> center fill (tile 4)
    expect(out[17 * LIMITS.screenTilesX + 19]).toBe(hudTile(4));
  });
});

describe("pageText", () => {
  it("wraps on spaces, splits long words, and chunks into pages of rows", () => {
    const pages = pageText("hello world superlongword end", 8, 2);
    expect(pages).toEqual([["hello", "world"], ["superlon", "gword"], ["end"]]);
  });

  it("returns one empty page for empty text and is deterministic", () => {
    expect(pageText("", 10, 2)).toEqual([[]]);
    const a = pageText("one two three four", 7, 2);
    const b = pageText("one two three four", 7, 2);
    expect(a).toEqual(b);
  });
});

describe("drawDialogue", () => {
  it("draws the requested page and clamps a page index beyond the last page", () => {
    const hud = emptyHud();
    const rect: WindowRect = { x: 1, y: 12, w: 10, h: 4 }; // inner 8x2
    const text = "alpha beta gamma delta";

    const page1 = drawDialogue(hud, rect, 20, text, 1);
    const pages = pageText(text, 8, 2);
    expect(pages.length).toBeGreaterThan(1);

    const expectedLine = pages[1]?.[0] ?? "";
    const glyphs = textToGlyphs(expectedLine);
    for (let i = 0; i < glyphs.length; i++) {
      expect(page1[13 * LIMITS.screenTilesX + 2 + i]).toBe(hudGlyph(glyphs[i] ?? 0));
    }

    const clamped = drawDialogue(hud, rect, 20, text, 999);
    const lastPage = drawDialogue(hud, rect, 20, text, pages.length - 1);
    expect(Array.from(clamped)).toEqual(Array.from(lastPage));
  });
});
