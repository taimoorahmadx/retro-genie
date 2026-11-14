// Unit tests for the scene types and helpers (design.md "Scene and layers"):
// HUD cell helpers, metaSprite order, and one test per checkScene issue code.
// Spec: console-runtime, task 8.1. Requirements 4.4, 4.7, 5.7, 5.8.
import { describe, expect, it } from "vitest";
import { FALLBACK_GLYPH } from "./font";
import { LIMITS } from "./limits";
import {
  type BackgroundMap,
  checkScene,
  HUD_EMPTY,
  HUD_GLYPH_BASE,
  HUD_TILE_BASE,
  hudGlyph,
  hudTile,
  metaSprite,
  type Scene,
  type Sprite,
  withHudText,
} from "./scene";

const HUD_CELLS = LIMITS.screenTilesX * LIMITS.screenTilesY;

function bank(tileCount: number): Uint8Array {
  return new Uint8Array(tileCount * LIMITS.tileBytes);
}

function sprite(x: number, y: number, tile = 0): Sprite {
  return { x, y, tile, flipX: false, flipY: false };
}

function sceneWith(patch: Partial<Scene> = {}): Scene {
  return { tiles: bank(4), backdrop: 0, sprites: [], ...patch };
}

function codes(scene: Scene): string[] {
  return checkScene(scene).map((issue) => issue.code);
}

function background(patch: Partial<BackgroundMap> = {}): BackgroundMap {
  return {
    widthTiles: 2,
    heightTiles: 2,
    cells: new Uint8Array([0, 1, 2, 3]),
    scrollX: 0,
    scrollY: 0,
    ...patch,
  };
}

describe("HUD constants and cell helpers (R4.4)", () => {
  it("pins the cell encoding: 0 empty, 0x100 + t tile, 0x200 + g glyph", () => {
    expect(HUD_EMPTY).toBe(0);
    expect(HUD_TILE_BASE).toBe(0x100);
    expect(HUD_GLYPH_BASE).toBe(0x200);
  });

  it("hudTile adds the tile base", () => {
    expect(hudTile(0)).toBe(0x100);
    expect(hudTile(5)).toBe(0x105);
    expect(hudTile(255)).toBe(0x1ff);
  });

  it("hudGlyph adds the glyph base", () => {
    expect(hudGlyph(0)).toBe(0x200);
    expect(hudGlyph(33)).toBe(0x221);
    expect(hudGlyph(95)).toBe(0x25f);
  });
});

describe("withHudText (R4.4)", () => {
  it("writes one glyph cell per character, starting at (col, row)", () => {
    const out = withHudText(new Uint16Array(HUD_CELLS), 2, 1, "Hi");
    const at = 1 * LIMITS.screenTilesX + 2;
    // 'H' is U+0048 and 'i' is U+0069; glyph g is the character 0x20 + g.
    expect(out[at]).toBe(hudGlyph(0x48 - 0x20));
    expect(out[at + 1]).toBe(hudGlyph(0x69 - 0x20));
  });

  it("returns a new array of the same length and leaves the input unchanged", () => {
    const hud = new Uint16Array(HUD_CELLS);
    const out = withHudText(hud, 0, 0, "Score");
    expect(out).not.toBe(hud);
    expect(out).toBeInstanceOf(Uint16Array);
    expect(out.length).toBe(HUD_CELLS);
    expect(Array.from(hud).every((cell) => cell === HUD_EMPTY)).toBe(true);
  });

  it("keeps cells it does not write", () => {
    const hud = new Uint16Array(HUD_CELLS).fill(hudTile(7));
    const out = withHudText(hud, 3, 0, "A");
    expect(out[2]).toBe(hudTile(7));
    expect(out[3]).toBe(hudGlyph(0x41 - 0x20));
    expect(out[4]).toBe(hudTile(7));
  });

  it("clips at the end of the row and never wraps to the next row", () => {
    const out = withHudText(new Uint16Array(HUD_CELLS), LIMITS.screenTilesX - 2, 2, "ABCD");
    const rowStart = 2 * LIMITS.screenTilesX;
    expect(out[rowStart + LIMITS.screenTilesX - 2]).toBe(hudGlyph(0x41 - 0x20));
    expect(out[rowStart + LIMITS.screenTilesX - 1]).toBe(hudGlyph(0x42 - 0x20));
    // The next row stays empty.
    for (let c = 0; c < LIMITS.screenTilesX; c++) {
      expect(out[rowStart + LIMITS.screenTilesX + c], `next row col ${c}`).toBe(HUD_EMPTY);
    }
  });

  it("shows a character outside the font as the fallback glyph", () => {
    const out = withHudText(new Uint16Array(HUD_CELLS), 0, 0, "\n");
    expect(out[0]).toBe(hudGlyph(FALLBACK_GLYPH));
  });

  it("writes nothing for empty text", () => {
    const out = withHudText(new Uint16Array(HUD_CELLS), 0, 0, "");
    expect(Array.from(out).every((cell) => cell === HUD_EMPTY)).toBe(true);
  });
});

describe("metaSprite tile order (R5.7)", () => {
  const tiles = [10, 11, 12, 13] as const;

  it("returns 4 sprites in screen order with no flip", () => {
    expect(metaSprite(20, 30, tiles, false, false)).toEqual([
      { x: 20, y: 30, tile: 10, flipX: false, flipY: false },
      { x: 28, y: 30, tile: 11, flipX: false, flipY: false },
      { x: 20, y: 38, tile: 12, flipX: false, flipY: false },
      { x: 28, y: 38, tile: 13, flipX: false, flipY: false },
    ]);
  });

  it("with flipX, swaps left and right tiles and sets flipX on each sprite", () => {
    expect(metaSprite(20, 30, tiles, true, false)).toEqual([
      { x: 20, y: 30, tile: 11, flipX: true, flipY: false },
      { x: 28, y: 30, tile: 10, flipX: true, flipY: false },
      { x: 20, y: 38, tile: 13, flipX: true, flipY: false },
      { x: 28, y: 38, tile: 12, flipX: true, flipY: false },
    ]);
  });

  it("with flipY, swaps top and bottom tiles and sets flipY on each sprite", () => {
    expect(metaSprite(20, 30, tiles, false, true)).toEqual([
      { x: 20, y: 30, tile: 12, flipX: false, flipY: true },
      { x: 28, y: 30, tile: 13, flipX: false, flipY: true },
      { x: 20, y: 38, tile: 10, flipX: false, flipY: true },
      { x: 28, y: 38, tile: 11, flipX: false, flipY: true },
    ]);
  });

  it("with both flips, swaps in both directions", () => {
    expect(metaSprite(20, 30, tiles, true, true)).toEqual([
      { x: 20, y: 30, tile: 13, flipX: true, flipY: true },
      { x: 28, y: 30, tile: 12, flipX: true, flipY: true },
      { x: 20, y: 38, tile: 11, flipX: true, flipY: true },
      { x: 28, y: 38, tile: 10, flipX: true, flipY: true },
    ]);
  });

  it("accepts negative positions", () => {
    const sprites = metaSprite(-4, -12, tiles, false, false);
    expect(sprites.map((s) => [s.x, s.y])).toEqual([
      [-4, -12],
      [4, -12],
      [-4, -4],
      [4, -4],
    ]);
  });
});

describe("checkScene: clean scenes (R4.7)", () => {
  it("reports nothing for a minimal scene", () => {
    expect(checkScene(sceneWith())).toEqual([]);
  });

  it("reports nothing for a valid scene with background, sprites, and HUD", () => {
    const hud = new Uint16Array(HUD_CELLS);
    hud[0] = hudTile(3);
    hud[1] = hudGlyph(95);
    hud[2] = HUD_EMPTY;
    const scene = sceneWith({
      background: background({ scrollX: -5, scrollY: 300 }),
      sprites: [sprite(-20, 150, 3), sprite(100, 50, 0)],
      hud,
    });
    expect(checkScene(scene)).toEqual([]);
  });

  it("accepts a bank of exactly the maximum size", () => {
    expect(codes(sceneWith({ tiles: bank(LIMITS.tileBankMax) }))).toEqual([]);
  });

  it("does not change the scene it checks", () => {
    const scene = sceneWith({ sprites: [sprite(1.5, 2, 99)], tiles: new Uint8Array(20) });
    const before = JSON.stringify(scene);
    checkScene(scene);
    expect(JSON.stringify(scene)).toBe(before);
  });
});

describe("checkScene: tile_bank_partial", () => {
  it("reports a bank whose length is not a multiple of 16", () => {
    expect(codes(sceneWith({ tiles: new Uint8Array(LIMITS.tileBytes * 2 + 4) }))).toContain(
      "tile_bank_partial",
    );
  });

  it("does not report a whole number of tiles", () => {
    expect(codes(sceneWith({ tiles: bank(2) }))).not.toContain("tile_bank_partial");
  });
});

describe("checkScene: tile_bank_too_large", () => {
  it("reports more than the maximum number of tiles", () => {
    expect(codes(sceneWith({ tiles: bank(LIMITS.tileBankMax + 1) }))).toContain(
      "tile_bank_too_large",
    );
  });

  it("does not report exactly the maximum", () => {
    expect(codes(sceneWith({ tiles: bank(LIMITS.tileBankMax) }))).not.toContain(
      "tile_bank_too_large",
    );
  });
});

describe("checkScene: background_size", () => {
  it("reports a width of 0", () => {
    const bg = background({ widthTiles: 0, heightTiles: 2, cells: new Uint8Array(0) });
    expect(codes(sceneWith({ background: bg }))).toContain("background_size");
  });

  it("reports a height of 0", () => {
    const bg = background({ widthTiles: 2, heightTiles: 0, cells: new Uint8Array(0) });
    expect(codes(sceneWith({ background: bg }))).toContain("background_size");
  });

  it("reports a width above the maximum", () => {
    const width = LIMITS.mapMaxTiles + 1;
    const bg = background({ widthTiles: width, heightTiles: 1, cells: new Uint8Array(width) });
    expect(codes(sceneWith({ background: bg }))).toContain("background_size");
  });

  it("does not report a map at the maximum size", () => {
    const max = LIMITS.mapMaxTiles;
    const bg = background({ widthTiles: max, heightTiles: 1, cells: new Uint8Array(max) });
    expect(codes(sceneWith({ background: bg }))).not.toContain("background_size");
  });
});

describe("checkScene: background_cells_length", () => {
  it("reports a cells array shorter than width times height", () => {
    const bg = background({ cells: new Uint8Array(3) });
    expect(codes(sceneWith({ background: bg }))).toContain("background_cells_length");
  });

  it("reports a cells array longer than width times height", () => {
    const bg = background({ cells: new Uint8Array(5) });
    expect(codes(sceneWith({ background: bg }))).toContain("background_cells_length");
  });

  it("does not report a matching length", () => {
    expect(codes(sceneWith({ background: background() }))).not.toContain("background_cells_length");
  });
});

describe("checkScene: background_tile_missing (R4.7)", () => {
  it("reports a cell that names a tile beyond the bank", () => {
    const bg = background({ cells: new Uint8Array([0, 1, 2, 4]) });
    expect(codes(sceneWith({ tiles: bank(4), background: bg }))).toContain(
      "background_tile_missing",
    );
  });

  it("does not report when every cell is inside the bank", () => {
    const bg = background({ cells: new Uint8Array([0, 1, 2, 3]) });
    expect(codes(sceneWith({ tiles: bank(4), background: bg }))).not.toContain(
      "background_tile_missing",
    );
  });
});

describe("checkScene: sprite_tile_missing (R5.8)", () => {
  it("reports a sprite that names a tile beyond the bank", () => {
    expect(codes(sceneWith({ tiles: bank(4), sprites: [sprite(10, 10, 4)] }))).toContain(
      "sprite_tile_missing",
    );
  });

  it("reports a sprite when the bank is empty", () => {
    expect(codes(sceneWith({ tiles: bank(0), sprites: [sprite(10, 10, 0)] }))).toContain(
      "sprite_tile_missing",
    );
  });

  it("does not report the last tile in the bank", () => {
    expect(codes(sceneWith({ tiles: bank(4), sprites: [sprite(10, 10, 3)] }))).not.toContain(
      "sprite_tile_missing",
    );
  });
});

describe("checkScene: not_integer (R4.7)", () => {
  it("reports a fractional sprite x", () => {
    expect(codes(sceneWith({ sprites: [sprite(1.5, 2)] }))).toContain("not_integer");
  });

  it("reports a fractional sprite y", () => {
    expect(codes(sceneWith({ sprites: [sprite(1, 2.25)] }))).toContain("not_integer");
  });

  it("reports NaN and Infinity in a sprite position", () => {
    expect(codes(sceneWith({ sprites: [sprite(Number.NaN, 2)] }))).toContain("not_integer");
    expect(codes(sceneWith({ sprites: [sprite(1, Number.POSITIVE_INFINITY)] }))).toContain(
      "not_integer",
    );
  });

  it("reports a fractional background scroll", () => {
    expect(codes(sceneWith({ background: background({ scrollX: 0.5 }) }))).toContain("not_integer");
    expect(codes(sceneWith({ background: background({ scrollY: -2.5 }) }))).toContain(
      "not_integer",
    );
  });

  it("does not report negative or off-screen integers", () => {
    const scene = sceneWith({
      sprites: [sprite(-100, -100), sprite(1000, 1000)],
      background: background({ scrollX: -7, scrollY: 999 }),
    });
    expect(codes(scene)).not.toContain("not_integer");
  });
});

describe("checkScene: sprites_over_screen_limit", () => {
  // Spread over rows so these scenes never hit the per-line limit by accident.
  function spread(count: number): Sprite[] {
    return Array.from({ length: count }, (_, i) => sprite((i % 20) * 8, (i % 18) * 8, 0));
  }

  it("reports more sprites than the per-screen limit", () => {
    const scene = sceneWith({ sprites: spread(LIMITS.spritesPerScreen + 1) });
    expect(codes(scene)).toContain("sprites_over_screen_limit");
  });

  it("does not report exactly the per-screen limit", () => {
    const scene = sceneWith({ sprites: spread(LIMITS.spritesPerScreen) });
    expect(codes(scene)).not.toContain("sprites_over_screen_limit");
  });
});

describe("checkScene: sprites_over_line_limit", () => {
  function row(count: number, y: number, x0 = 0): Sprite[] {
    return Array.from({ length: count }, (_, i) => sprite(x0 + i * 8, y, 0));
  }

  it("reports more eligible sprites than the per-line limit, naming the line", () => {
    const scene = sceneWith({ sprites: row(LIMITS.spritesPerLine + 1, 77) });
    const issues = checkScene(scene).filter((i) => i.code === "sprites_over_line_limit");
    expect(issues.length).toBeGreaterThan(0);
    // The detail carries the line number. Its exact shape is the implementer's choice.
    expect(issues.some((i) => JSON.stringify(i).includes("77"))).toBe(true);
  });

  it("does not report exactly the per-line limit", () => {
    const scene = sceneWith({ sprites: row(LIMITS.spritesPerLine, 77) });
    expect(codes(scene)).not.toContain("sprites_over_line_limit");
  });

  it("does not count sprites that are fully off screen horizontally", () => {
    const onScreen = row(LIMITS.spritesPerLine, 40);
    const offRight = row(5, 40, 200);
    const offLeft = row(5, 40, -100);
    const scene = sceneWith({ sprites: [...onScreen, ...offRight, ...offLeft] });
    expect(codes(scene)).not.toContain("sprites_over_line_limit");
  });

  it("does not report sprites on different lines", () => {
    const scene = sceneWith({
      sprites: [...row(LIMITS.spritesPerLine, 0), ...row(LIMITS.spritesPerLine, 8)],
    });
    expect(codes(scene)).not.toContain("sprites_over_line_limit");
  });
});

describe("checkScene: hud_length", () => {
  it("reports a HUD that is too short", () => {
    expect(codes(sceneWith({ hud: new Uint16Array(HUD_CELLS - 1) }))).toContain("hud_length");
  });

  it("reports a HUD that is too long", () => {
    expect(codes(sceneWith({ hud: new Uint16Array(HUD_CELLS + 1) }))).toContain("hud_length");
  });

  it("does not report a HUD of exactly 20 × 18 cells", () => {
    expect(codes(sceneWith({ hud: new Uint16Array(HUD_CELLS) }))).not.toContain("hud_length");
  });
});

describe("checkScene: hud_cell_invalid", () => {
  function hudWith(index: number, value: number): Uint16Array {
    const hud = new Uint16Array(HUD_CELLS);
    hud[index] = value;
    return hud;
  }

  it("reports a value between empty and the tile range", () => {
    expect(codes(sceneWith({ hud: hudWith(3, 1) }))).toContain("hud_cell_invalid");
    expect(codes(sceneWith({ hud: hudWith(3, 0xff) }))).toContain("hud_cell_invalid");
  });

  it("reports a value between the tile range and the glyph range", () => {
    expect(codes(sceneWith({ hud: hudWith(3, 0x1ff + 1) }))).toContain("hud_cell_invalid");
  });

  it("reports a glyph above 95", () => {
    expect(codes(sceneWith({ hud: hudWith(3, 0x200 + 96) }))).toContain("hud_cell_invalid");
  });

  it("reports a value above the glyph range", () => {
    expect(codes(sceneWith({ hud: hudWith(3, 0x300) }))).toContain("hud_cell_invalid");
    expect(codes(sceneWith({ hud: hudWith(3, 0xffff) }))).toContain("hud_cell_invalid");
  });

  it("does not report the first and last valid tile and glyph cells", () => {
    for (const value of [HUD_EMPTY, hudTile(0), hudTile(255), hudGlyph(0), hudGlyph(95)]) {
      expect(codes(sceneWith({ hud: hudWith(3, value) })), `value ${value}`).not.toContain(
        "hud_cell_invalid",
      );
    }
  });

  it("does not also report hud_length for a full-length HUD with a bad cell", () => {
    expect(codes(sceneWith({ hud: hudWith(3, 0x300) }))).not.toContain("hud_length");
  });
});

describe("checkScene: several problems at once", () => {
  it("lists every issue code that applies", () => {
    const scene = sceneWith({
      tiles: new Uint8Array(LIMITS.tileBytes * 2 + 1),
      sprites: [sprite(0.5, 0, 50)],
      hud: new Uint16Array(3),
    });
    const found = codes(scene);
    expect(found).toContain("tile_bank_partial");
    expect(found).toContain("not_integer");
    expect(found).toContain("hud_length");
  });
});
