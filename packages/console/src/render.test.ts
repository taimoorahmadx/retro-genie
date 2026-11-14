// Unit tests for renderScene (design.md "Scene and layers"): small hand-made scenes with
// exact expected pixels, the two sprite caps, the HUD layer, number handling, the target
// buffer, and five frozen golden hashes.
// Spec: console-runtime, task 8.3. Requirements 2.1, 4.1, 4.2, 4.3, 4.6, 5.1 to 5.6, 15.2.
import { describe, expect, it } from "vitest";
import { FONT_BANK, textToGlyphs } from "./font";
import { hashBytes } from "./hash";
import { LIMITS } from "./limits";
import { renderScene } from "./render";
import {
  type BackgroundMap,
  hudGlyph,
  hudTile,
  type Scene,
  type Sprite,
  withHudText,
} from "./scene";
import { packTile, unpackTile } from "./tile";

const WIDTH = LIMITS.screenWidth;
const HEIGHT = LIMITS.screenHeight;
const HUD_CELLS = LIMITS.screenTilesX * LIMITS.screenTilesY;

// <test-helpers>
// A tile from 8 strings of 8 digits (0 to 3). The expected pixels in the tests come from
// these strings, not from unpackTile, so the tests do not lean on the code under test.
function tileFromRows(rows: readonly string[]): Uint8Array {
  const pixels: number[] = [];
  for (const row of rows) {
    for (const ch of row) {
      pixels.push(Number(ch));
    }
  }
  return packTile(pixels);
}

function rowsFromFn(fn: (x: number, y: number) => number): string[] {
  const rows: string[] = [];
  for (let y = 0; y < 8; y++) {
    let row = "";
    for (let x = 0; x < 8; x++) {
      row += String(fn(x, y));
    }
    rows.push(row);
  }
  return rows;
}

function bankOf(tiles: readonly Uint8Array[]): Uint8Array {
  const bank = new Uint8Array(tiles.length * LIMITS.tileBytes);
  tiles.forEach((tile, i) => {
    bank.set(tile, i * LIMITS.tileBytes);
  });
  return bank;
}

// Rows are distinct in every corner, so each flip gives a different image.
const ASYM_ROWS = [
  "12300000",
  "10000000",
  "10000000",
  "00000000",
  "00000000",
  "00000002",
  "00000020",
  "00003210",
];
const GRAD_ROWS = rowsFromFn((x, y) => (x + 2 * y) & 3);
const CHECK_ROWS = rowsFromFn((x, y) => ((x + y) & 1) * 3);
const SOLID1_ROWS = rowsFromFn(() => 1);
const SOLID2_ROWS = rowsFromFn(() => 2);
const SOLID3_ROWS = rowsFromFn(() => 3);
const BLANK_ROWS = rowsFromFn(() => 0);

// Bank indexes used throughout the file.
const T_BLANK = 0;
const T_SOLID3 = 1;
const T_ASYM = 2;
const T_GRAD = 3;
const T_SOLID1 = 4;
const T_SOLID2 = 5;
const T_CHECK = 6;
const BANK_TILES = 7;

const BANK = bankOf([
  tileFromRows(BLANK_ROWS),
  tileFromRows(SOLID3_ROWS),
  tileFromRows(ASYM_ROWS),
  tileFromRows(GRAD_ROWS),
  tileFromRows(SOLID1_ROWS),
  tileFromRows(SOLID2_ROWS),
  tileFromRows(CHECK_ROWS),
]);

const TILE_ROWS: readonly (readonly string[])[] = [
  BLANK_ROWS,
  SOLID3_ROWS,
  ASYM_ROWS,
  GRAD_ROWS,
  SOLID1_ROWS,
  SOLID2_ROWS,
  CHECK_ROWS,
];

function spriteAt(x: number, y: number, tile: number, flipX = false, flipY = false): Sprite {
  return { x, y, tile, flipX, flipY };
}

function sceneOf(patch: Partial<Scene> = {}): Scene {
  return { tiles: BANK, backdrop: 0, sprites: [], ...patch };
}

function mapOf(
  widthTiles: number,
  heightTiles: number,
  cells: ArrayLike<number>,
  scrollX = 0,
  scrollY = 0,
): BackgroundMap {
  return { widthTiles, heightTiles, cells: Uint8Array.from(cells), scrollX, scrollY };
}
// </test-helpers>

// <golden-scenes>
// Five hand-made scenes, built from integer arithmetic only so every platform builds the
// same scene. Their hashes are frozen below.
function goldenScenes(): Scene[] {
  // 1. A large background scrolled so the right and bottom edges show the backdrop.
  const bigCells: number[] = [];
  for (let i = 0; i < 24 * 20; i++) {
    bigCells.push((i * 7 + 3) % 7);
  }
  const scrolled = sceneOf({
    backdrop: 1,
    background: mapOf(24, 20, bigCells, 40, 30),
  });

  // 2. All four flip combinations, an overlap, and sprites cut by the screen edges.
  const hudlessCells: number[] = [];
  for (let i = 0; i < 20 * 18; i++) {
    hudlessCells.push(i % 3 === 0 ? T_GRAD : T_BLANK);
  }
  const flips = sceneOf({
    backdrop: 0,
    background: mapOf(20, 18, hudlessCells),
    sprites: [
      spriteAt(10, 10, T_ASYM, false, false),
      spriteAt(30, 10, T_ASYM, true, false),
      spriteAt(50, 10, T_ASYM, false, true),
      spriteAt(70, 10, T_ASYM, true, true),
      spriteAt(14, 14, T_SOLID1),
      spriteAt(150, 136, T_CHECK),
      spriteAt(-4, -4, T_ASYM, true, true),
      spriteAt(156, 140, T_ASYM),
    ],
  });

  // 3. Twelve sprites on line 60 and 45 sprites in all, so both caps apply.
  const crowded: Sprite[] = [];
  for (let i = 0; i < 12; i++) {
    crowded.push(spriteAt(i * 12, 60, i % 2 === 0 ? T_ASYM : T_CHECK, i % 3 === 0, i % 4 === 0));
  }
  for (let i = 12; i < 45; i++) {
    crowded.push(spriteAt((i * 37) % 150, (i * 53) % 136, 1 + (i % 6), i % 2 === 0, i % 5 === 0));
  }
  const crowdedScene = sceneOf({ backdrop: 2, sprites: crowded });

  // 4. Text and tiles in the HUD over sprites, plus empty and invalid cells.
  let hud = new Uint16Array(HUD_CELLS);
  hud = withHudText(hud, 1, 0, "SCORE 0042");
  hud = withHudText(hud, 2, 17, "Hello, world!");
  hud[8 * LIMITS.screenTilesX + 19] = hudTile(T_CHECK);
  hud[5 * LIMITS.screenTilesX] = 0x300;
  hud[5 * LIMITS.screenTilesX + 1] = hudGlyph(40);
  const hudScene = sceneOf({
    backdrop: 2,
    sprites: [
      spriteAt(8, 0, T_SOLID3),
      spriteAt(16, 2, T_ASYM),
      spriteAt(0, 40, T_SOLID1),
      spriteAt(8, 40, T_SOLID1),
      spriteAt(70, 136, T_SOLID3),
    ],
    hud,
  });

  // 5. Everything together, with fractional sprite positions.
  const smallCells: number[] = [];
  for (let i = 0; i < 8 * 8; i++) {
    smallCells.push(1 + (i % 6));
  }
  const mixed: Sprite[] = [];
  for (let i = 0; i < 40; i++) {
    mixed.push(spriteAt(((i * 29) % 170) - 5 + 0.5, ((i * 17) % 150) - 4 + 0.9, 1 + (i % 6)));
  }
  let mixedHud = new Uint16Array(HUD_CELLS);
  mixedHud = withHudText(mixedHud, 0, 1, "Everything");
  mixedHud[17 * LIMITS.screenTilesX + 10] = hudTile(T_GRAD);
  const everything = sceneOf({
    backdrop: 3,
    background: mapOf(8, 8, smallCells, -9, -5),
    sprites: mixed,
    hud: mixedHud,
  });

  return [scrolled, flips, crowdedScene, hudScene, everything];
}
// </golden-scenes>

// Test-side model helpers. They paint rows of digits, so the expected frame never comes
// from the renderer.
function frameFrom(fn: (x: number, y: number) => number): Uint8Array {
  const fb = new Uint8Array(LIMITS.framebufferSize);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      fb[y * WIDTH + x] = fn(x, y);
    }
  }
  return fb;
}

function flat(backdrop: number): Uint8Array {
  return frameFrom(() => backdrop);
}

interface Layer {
  readonly rows: readonly string[];
  readonly x: number;
  readonly y: number;
}

// layers are listed earliest first, like a sprite list; the earliest ends up on top.
function paint(base: Uint8Array, layers: readonly Layer[]): Uint8Array {
  const out = Uint8Array.from(base);
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i];
    if (!layer) {
      continue;
    }
    layer.rows.forEach((row, py) => {
      for (let px = 0; px < row.length; px++) {
        const shade = Number(row[px]);
        const sx = layer.x + px;
        const sy = layer.y + py;
        if (shade !== 0 && sx >= 0 && sx < WIDTH && sy >= 0 && sy < HEIGHT) {
          out[sy * WIDTH + sx] = shade;
        }
      }
    });
  }
  return out;
}

function flipRowsX(rows: readonly string[]): string[] {
  return rows.map((row) => [...row].reverse().join(""));
}

function flipRowsY(rows: readonly string[]): string[] {
  return [...rows].reverse();
}

function rowsOfTile(tile: number, flipX: boolean, flipY: boolean): string[] {
  let rows = [...(TILE_ROWS[tile] ?? BLANK_ROWS)];
  if (flipX) {
    rows = flipRowsX(rows);
  }
  if (flipY) {
    rows = flipRowsY(rows);
  }
  return rows;
}

function region(fb: Uint8Array, x: number, y: number, w: number, h: number): string[] {
  const rows: string[] = [];
  for (let py = y; py < y + h; py++) {
    let row = "";
    for (let px = x; px < x + w; px++) {
      row += String(fb[py * WIDTH + px]);
    }
    rows.push(row);
  }
  return rows;
}

function pixelAt(fb: Uint8Array, x: number, y: number): number {
  return fb[y * WIDTH + x] ?? -1;
}

function everyPixelIs(fb: Uint8Array, shade: number): boolean {
  return fb.every((v) => v === shade);
}

// What a map shows at screen pixel (x, y): the map pixel at (x + scrollX, y + scrollY), or
// the backdrop when that lands outside the map. A cell beyond the bank is a blank tile.
function backgroundFrame(backdrop: number, map: BackgroundMap): Uint8Array {
  return frameFrom((x, y) => {
    const mx = x + map.scrollX;
    const my = y + map.scrollY;
    if (mx < 0 || my < 0 || mx >= map.widthTiles * 8 || my >= map.heightTiles * 8) {
      return backdrop;
    }
    const cell = map.cells[(my >> 3) * map.widthTiles + (mx >> 3)] ?? 0;
    const rows = TILE_ROWS[cell];
    if (!rows) {
      return 0;
    }
    return Number(rows[my & 7]?.[mx & 7]);
  });
}

describe("renderScene: empty scene and the target buffer (R2.1, R2.3, R15.2)", () => {
  it("returns a 160 x 144 framebuffer of the backdrop shade", () => {
    for (const backdrop of [0, 1, 2, 3] as const) {
      const fb = renderScene(sceneOf({ backdrop }));
      expect(fb).toBeInstanceOf(Uint8Array);
      expect(fb.length).toBe(23_040);
      expect(everyPixelIs(fb, backdrop)).toBe(true);
    }
  });

  it("renders an empty tile bank and an empty sprite list without error", () => {
    const fb = renderScene({ tiles: new Uint8Array(0), backdrop: 2, sprites: [] });
    expect(everyPixelIs(fb, 2)).toBe(true);
  });

  it("returns a new buffer on each call when no target is given", () => {
    const scene = sceneOf({ backdrop: 1 });
    const a = renderScene(scene);
    const b = renderScene(scene);
    expect(a).not.toBe(b);
    expect(a).toEqual(b);
  });

  it("writes into the target and returns that same buffer", () => {
    const target = new Uint8Array(LIMITS.framebufferSize);
    const fb = renderScene(sceneOf({ backdrop: 2 }), target);
    expect(fb).toBe(target);
    expect(everyPixelIs(target, 2)).toBe(true);
  });

  it("overwrites every pixel of the target, whatever it held before", () => {
    const scene = sceneOf({
      backdrop: 1,
      background: mapOf(2, 2, [T_GRAD, T_BLANK, T_CHECK, T_SOLID3], 3, 3),
      sprites: [spriteAt(20, 20, T_ASYM), spriteAt(100, 100, T_CHECK)],
      hud: withHudText(new Uint16Array(HUD_CELLS), 0, 0, "Hi"),
    });
    const fresh = renderScene(scene);
    for (const fill of [0, 1, 3, 0xaa, 0xff]) {
      const target = new Uint8Array(LIMITS.framebufferSize).fill(fill);
      renderScene(scene, target);
      expect(target).toEqual(fresh);
    }
  });

  it("does not modify the scene", () => {
    const hud = withHudText(new Uint16Array(HUD_CELLS), 0, 0, "Hi");
    const map = mapOf(2, 2, [1, 2, 3, 4], 5, 6);
    const sprites = [spriteAt(3, 4, T_ASYM, true, false)];
    const scene = sceneOf({ backdrop: 2, background: map, sprites, hud });
    const tilesBefore = Uint8Array.from(scene.tiles);
    const cellsBefore = Uint8Array.from(map.cells);
    const hudBefore = Uint16Array.from(hud);
    const spritesBefore = sprites.map((s) => ({ ...s }));
    renderScene(scene);
    renderScene(scene, new Uint8Array(LIMITS.framebufferSize));
    expect(scene.tiles).toEqual(tilesBefore);
    expect(map.cells).toEqual(cellsBefore);
    expect(map.scrollX).toBe(5);
    expect(map.scrollY).toBe(6);
    expect(hud).toEqual(hudBefore);
    expect(sprites).toEqual(spritesBefore);
    expect(scene.backdrop).toBe(2);
  });
});

describe("renderScene: background (R4.1, R4.2, R4.3, R4.4, R4.5)", () => {
  it("draws one background tile at the top left and the backdrop everywhere else", () => {
    const scene = sceneOf({ backdrop: 2, background: mapOf(1, 1, [T_GRAD]) });
    const fb = renderScene(scene);
    expect(region(fb, 0, 0, 8, 8)).toEqual(GRAD_ROWS);
    expect(fb).toEqual(backgroundFrame(2, mapOf(1, 1, [T_GRAD])));
    expect(pixelAt(fb, 8, 0)).toBe(2);
    expect(pixelAt(fb, 0, 8)).toBe(2);
    expect(pixelAt(fb, 159, 143)).toBe(2);
  });

  it("shows shade 0 of a background tile as shade 0, not as the backdrop", () => {
    const scene = sceneOf({ backdrop: 3, background: mapOf(1, 1, [T_ASYM]) });
    const fb = renderScene(scene);
    expect(region(fb, 0, 0, 8, 8)).toEqual(ASYM_ROWS);
    expect(pixelAt(fb, 7, 0)).toBe(0);
    expect(pixelAt(fb, 8, 0)).toBe(3);
  });

  it("places each cell by row-major order", () => {
    const map = mapOf(3, 2, [T_GRAD, T_SOLID3, T_ASYM, T_CHECK, T_SOLID1, T_SOLID2]);
    const fb = renderScene(sceneOf({ backdrop: 1, background: map }));
    expect(region(fb, 0, 0, 8, 8)).toEqual(GRAD_ROWS);
    expect(region(fb, 8, 0, 8, 8)).toEqual(SOLID3_ROWS);
    expect(region(fb, 16, 0, 8, 8)).toEqual(ASYM_ROWS);
    expect(region(fb, 0, 8, 8, 8)).toEqual(CHECK_ROWS);
    expect(region(fb, 8, 8, 8, 8)).toEqual(SOLID1_ROWS);
    expect(region(fb, 16, 8, 8, 8)).toEqual(SOLID2_ROWS);
    expect(fb).toEqual(backgroundFrame(1, map));
  });

  it("draws a cell that names a tile outside the bank as a blank tile, not the backdrop", () => {
    const map = mapOf(2, 1, [200, T_SOLID3]);
    const fb = renderScene(sceneOf({ backdrop: 3, background: map }));
    expect(region(fb, 0, 0, 8, 8)).toEqual(BLANK_ROWS);
    expect(region(fb, 8, 0, 8, 8)).toEqual(SOLID3_ROWS);
    expect(pixelAt(fb, 16, 0)).toBe(3);
  });

  it("scrolls: the pixel at (x, y) shows the map pixel at (x + scrollX, y + scrollY)", () => {
    const map = mapOf(
      20,
      18,
      Array.from({ length: 360 }, (_, i) => (i % 2 === 0 ? T_GRAD : T_CHECK)),
    );
    const scrolled = { ...map, scrollX: 5, scrollY: 11 };
    const fb = renderScene(sceneOf({ backdrop: 2, background: scrolled }));
    expect(fb).toEqual(backgroundFrame(2, scrolled));
    // Map pixel (5, 11) is tile 0 (GRAD) pixel (5, 3).
    expect(pixelAt(fb, 0, 0)).toBe(Number(GRAD_ROWS[3]?.[5]));
  });

  it("shows the backdrop where the scroll runs past the right and bottom map edge", () => {
    const map = mapOf(3, 2, [T_GRAD, T_CHECK, T_SOLID3, T_ASYM, T_SOLID1, T_GRAD], 20, 12);
    const fb = renderScene(sceneOf({ backdrop: 2, background: map }));
    expect(fb).toEqual(backgroundFrame(2, map));
    // Map is 24 x 16 pixels. At scroll (20, 12) it covers screen x 0..3 and y 0..3 only.
    expect(pixelAt(fb, 4, 0)).toBe(2);
    expect(pixelAt(fb, 0, 4)).toBe(2);
    expect(pixelAt(fb, 4, 4)).toBe(2);
  });

  it("shows the backdrop where a negative scroll puts the map origin on screen", () => {
    const map = mapOf(3, 2, [T_SOLID3, T_SOLID3, T_SOLID3, T_SOLID3, T_SOLID3, T_SOLID3], -5, -3);
    const fb = renderScene(sceneOf({ backdrop: 1, background: map }));
    expect(fb).toEqual(backgroundFrame(1, map));
    expect(pixelAt(fb, 4, 10)).toBe(1);
    expect(pixelAt(fb, 5, 3)).toBe(3);
    expect(pixelAt(fb, 5, 2)).toBe(1);
    expect(pixelAt(fb, 28, 18)).toBe(3);
    expect(pixelAt(fb, 29, 18)).toBe(1);
    expect(pixelAt(fb, 28, 19)).toBe(1);
  });

  it("does not wrap: a scroll far past any edge shows only the backdrop", () => {
    const scrolls: [number, number][] = [
      [1_000_000, 0],
      [0, 1_000_000],
      [-1_000_000, 0],
      [0, -1_000_000],
      [160, 0],
      [0, 144],
    ];
    for (const [scrollX, scrollY] of scrolls) {
      const map = mapOf(2, 2, [T_SOLID3, T_SOLID3, T_SOLID3, T_SOLID3], scrollX, scrollY);
      const fb = renderScene(sceneOf({ backdrop: 1, background: map }));
      expect(fb).toEqual(backgroundFrame(1, map));
    }
  });

  it("accepts the largest map size and shows its far edge", () => {
    const cells = new Uint8Array(256).fill(T_SOLID3);
    const map = mapOf(256, 1, cells, 2040, 0);
    const fb = renderScene(sceneOf({ backdrop: 1, background: map }));
    expect(fb).toEqual(backgroundFrame(1, map));
    expect(pixelAt(fb, 7, 0)).toBe(3);
    expect(pixelAt(fb, 8, 0)).toBe(1);
    expect(pixelAt(fb, 0, 8)).toBe(1);
  });

  it("ignores a background whose size is out of range", () => {
    for (const [w, h] of [
      [0, 1],
      [1, 0],
      [257, 1],
      [1, 257],
      [-1, 2],
    ] as const) {
      const cells = new Uint8Array(Math.max(0, w * h)).fill(T_SOLID3);
      const fb = renderScene(sceneOf({ backdrop: 2, background: mapOf(w, h, cells) }));
      expect(everyPixelIs(fb, 2)).toBe(true);
    }
  });

  it("ignores a background whose cells array has the wrong length", () => {
    for (const length of [0, 3, 5]) {
      const cells = new Uint8Array(length).fill(T_SOLID3);
      const fb = renderScene(sceneOf({ backdrop: 2, background: mapOf(2, 2, cells) }));
      expect(everyPixelIs(fb, 2)).toBe(true);
    }
  });
});

describe("renderScene: sprites (R5.1, R5.2, R5.5, R5.6, R5.8)", () => {
  it("draws one sprite with each flip combination and the backdrop around it", () => {
    for (const flipX of [false, true]) {
      for (const flipY of [false, true]) {
        const fb = renderScene(
          sceneOf({ backdrop: 2, sprites: [spriteAt(10, 20, T_ASYM, flipX, flipY)] }),
        );
        const rows = rowsOfTile(T_ASYM, flipX, flipY);
        expect(fb).toEqual(paint(flat(2), [{ rows, x: 10, y: 20 }]));
      }
    }
  });

  it("flips ASYM horizontally and vertically as pinned pixels", () => {
    const none = renderScene(sceneOf({ sprites: [spriteAt(0, 0, T_ASYM)] }));
    expect(region(none, 0, 0, 8, 1)).toEqual(["12300000"]);
    const flipX = renderScene(sceneOf({ sprites: [spriteAt(0, 0, T_ASYM, true, false)] }));
    expect(region(flipX, 0, 0, 8, 1)).toEqual(["00000321"]);
    expect(region(flipX, 0, 7, 8, 1)).toEqual(["01230000"]);
    const flipY = renderScene(sceneOf({ sprites: [spriteAt(0, 0, T_ASYM, false, true)] }));
    expect(region(flipY, 0, 0, 8, 1)).toEqual(["00003210"]);
    expect(region(flipY, 0, 7, 8, 1)).toEqual(["12300000"]);
    const both = renderScene(sceneOf({ sprites: [spriteAt(0, 0, T_ASYM, true, true)] }));
    expect(region(both, 0, 0, 8, 1)).toEqual(["01230000"]);
    expect(region(both, 0, 7, 8, 1)).toEqual(["00000321"]);
  });

  it("shows the pixel below for sprite shade 0 and the sprite shade for any other shade", () => {
    const map = mapOf(
      20,
      18,
      Array.from({ length: 360 }, () => T_GRAD),
    );
    const base = backgroundFrame(1, map);
    const fb = renderScene(
      sceneOf({ backdrop: 1, background: map, sprites: [spriteAt(33, 41, T_ASYM)] }),
    );
    expect(fb).toEqual(paint(base, [{ rows: ASYM_ROWS, x: 33, y: 41 }]));
    // Sprite shade 0 at (7, 0) leaves the background pixel; shade 1 at (0, 0) replaces it.
    expect(pixelAt(fb, 33 + 7, 41)).toBe(pixelAt(base, 33 + 7, 41));
    expect(pixelAt(fb, 33, 41)).toBe(1);
  });

  it("shows the backdrop through a fully blank sprite tile", () => {
    const fb = renderScene(sceneOf({ backdrop: 3, sprites: [spriteAt(40, 40, T_BLANK)] }));
    expect(everyPixelIs(fb, 3)).toBe(true);
  });

  it("lets the earlier sprite in the list win where two overlap", () => {
    const left = rowsFromFn((x) => (x < 4 ? 1 : 0));
    const right = SOLID2_ROWS;
    const bank = bankOf([tileFromRows(BLANK_ROWS), tileFromRows(left), tileFromRows(right)]);
    const a = spriteAt(10, 10, 1);
    const b = spriteAt(12, 10, 2);
    const first = renderScene({ tiles: bank, backdrop: 0, sprites: [a, b] });
    expect(first).toEqual(
      paint(flat(0), [
        { rows: left, x: 10, y: 10 },
        { rows: right, x: 12, y: 10 },
      ]),
    );
    // Overlap is x 12..17. A is non-zero at x 10..13, so x 12 and 13 show A's shade 1.
    expect(region(first, 12, 10, 6, 1)).toEqual(["112222"]);
    const second = renderScene({ tiles: bank, backdrop: 0, sprites: [b, a] });
    expect(region(second, 12, 10, 6, 1)).toEqual(["222222"]);
  });

  it("draws only the on-screen pixels of a sprite cut by any screen edge", () => {
    const spots: [number, number][] = [
      [-3, 10],
      [-7, 10],
      [157, 10],
      [159, 10],
      [10, -5],
      [10, -7],
      [10, 141],
      [10, 143],
      [-4, -4],
      [156, 140],
    ];
    for (const [x, y] of spots) {
      const fb = renderScene(sceneOf({ backdrop: 1, sprites: [spriteAt(x, y, T_ASYM)] }));
      expect(fb).toEqual(paint(flat(1), [{ rows: ASYM_ROWS, x, y }]));
    }
  });

  it("draws nothing for a sprite that is fully off screen", () => {
    const spots: [number, number][] = [
      [-8, 10],
      [160, 10],
      [10, -8],
      [10, 144],
      [1_000_000_000, 0],
      [-1_000_000_000, 0],
      [0, 1_000_000_000],
      [0, -1_000_000_000],
    ];
    for (const [x, y] of spots) {
      const fb = renderScene(sceneOf({ backdrop: 2, sprites: [spriteAt(x, y, 1)] }));
      expect(everyPixelIs(fb, 2)).toBe(true);
    }
  });

  it("draws nothing for a sprite whose tile is not in the bank", () => {
    for (const tile of [BANK_TILES, 99, 255, 1000, -1]) {
      const fb = renderScene(sceneOf({ backdrop: 2, sprites: [spriteAt(20, 20, tile)] }));
      expect(everyPixelIs(fb, 2)).toBe(true);
    }
  });

  it("draws the other sprites when one names a missing tile", () => {
    const fb = renderScene(
      sceneOf({
        backdrop: 0,
        sprites: [spriteAt(0, 0, 99), spriteAt(40, 40, T_SOLID3)],
      }),
    );
    expect(fb).toEqual(paint(flat(0), [{ rows: SOLID3_ROWS, x: 40, y: 40 }]));
  });
});

describe("renderScene: sprite caps (R5.3, R5.4)", () => {
  it("draws the first 10 sprites on a line and drops the 11th in list order", () => {
    const sprites: Sprite[] = [];
    for (let i = 0; i < 10; i++) {
      sprites.push(spriteAt(8 * (i + 1), 10, T_SOLID3));
    }
    // The 11th is leftmost on screen, but it is last in the list, so it is the one dropped.
    sprites.push(spriteAt(0, 10, T_SOLID2));
    const fb = renderScene(sceneOf({ backdrop: 1, sprites }));
    const expected = paint(
      flat(1),
      sprites.slice(0, 10).map((s) => ({ rows: SOLID3_ROWS, x: s.x, y: s.y })),
    );
    expect(fb).toEqual(expected);
    expect(region(fb, 0, 10, 8, 1)).toEqual(["11111111"]);
  });

  it("applies the line cap per line: the 11th sprite shows on lines the first 10 do not cover", () => {
    const sprites: Sprite[] = [];
    for (let i = 0; i < 10; i++) {
      sprites.push(spriteAt(8 * (i + 1), 10, T_SOLID3));
    }
    sprites.push(spriteAt(0, 12, T_SOLID2));
    const fb = renderScene(sceneOf({ backdrop: 1, sprites }));
    // The 11th covers lines 12..19. Lines 12..17 already have 10 sprites; 18 and 19 do not.
    for (let y = 10; y < 18; y++) {
      expect(region(fb, 0, y, 8, 1)).toEqual(["11111111"]);
    }
    expect(region(fb, 0, 18, 8, 1)).toEqual(["22222222"]);
    expect(region(fb, 0, 19, 8, 1)).toEqual(["22222222"]);
    expect(region(fb, 0, 20, 8, 1)).toEqual(["11111111"]);
  });

  it("draws all of 10 sprites on a line, which is exactly the limit", () => {
    const sprites: Sprite[] = [];
    for (let i = 0; i < 10; i++) {
      sprites.push(spriteAt(8 * i, 30, T_SOLID3));
    }
    const fb = renderScene(sceneOf({ backdrop: 0, sprites }));
    expect(region(fb, 0, 30, 80, 1)).toEqual(["3".repeat(80)]);
  });

  it("does not count sprites fully off screen horizontally against the line limit", () => {
    const sprites: Sprite[] = [];
    for (let i = 0; i < 5; i++) {
      sprites.push(spriteAt(-8, 20, T_SOLID3));
      sprites.push(spriteAt(160, 20, T_SOLID3));
    }
    for (let i = 0; i < 10; i++) {
      sprites.push(spriteAt(8 * i, 20, T_SOLID2));
    }
    const fb = renderScene(sceneOf({ backdrop: 0, sprites }));
    expect(region(fb, 0, 20, 80, 8)).toEqual(Array.from({ length: 8 }, () => "2".repeat(80)));
  });

  it("counts a sprite that is cut by the left or right screen edge", () => {
    const sprites: Sprite[] = [spriteAt(-7, 20, T_SOLID3), spriteAt(159, 20, T_SOLID3)];
    for (let i = 0; i < 9; i++) {
      sprites.push(spriteAt(8 * (i + 1), 20, T_SOLID2));
    }
    // 2 edge sprites + 9 = 11 eligible. The 11th in list order is the last SOLID2 at x = 72.
    const fb = renderScene(sceneOf({ backdrop: 0, sprites }));
    expect(region(fb, 0, 20, 1, 1)).toEqual(["3"]);
    expect(region(fb, 159, 20, 1, 1)).toEqual(["3"]);
    expect(region(fb, 64, 20, 8, 1)).toEqual(["22222222"]);
    expect(region(fb, 72, 20, 8, 1)).toEqual(["00000000"]);
  });

  it("does not count sprites that sit on other lines", () => {
    const sprites: Sprite[] = [];
    for (let i = 0; i < 10; i++) {
      sprites.push(spriteAt(8 * i, 0, T_SOLID3));
    }
    sprites.push(spriteAt(80, 8, T_SOLID2));
    const fb = renderScene(sceneOf({ backdrop: 0, sprites }));
    expect(region(fb, 80, 8, 8, 8)).toEqual(Array.from({ length: 8 }, () => "22222222"));
  });

  it("draws the first 40 sprites and none of the 41st", () => {
    const sprites: Sprite[] = [];
    for (let i = 0; i < 41; i++) {
      sprites.push(spriteAt((i % 10) * 8, Math.floor(i / 10) * 8, T_SOLID3));
    }
    const fb = renderScene(sceneOf({ backdrop: 0, sprites }));
    // Sprite 39 is the last drawn, at column 9 of row 3. Sprite 40 would sit at (0, 32).
    expect(region(fb, 72, 24, 8, 8)).toEqual(Array.from({ length: 8 }, () => "33333333"));
    expect(region(fb, 0, 32, 8, 8)).toEqual(Array.from({ length: 8 }, () => "00000000"));
    const first40 = renderScene(sceneOf({ backdrop: 0, sprites: sprites.slice(0, 40) }));
    expect(fb).toEqual(first40);
  });

  it("ignores every sprite past the 40th, even in empty screen areas", () => {
    const sprites: Sprite[] = [];
    for (let i = 0; i < 40; i++) {
      sprites.push(spriteAt(150, 140, T_BLANK));
    }
    for (let i = 0; i < 20; i++) {
      sprites.push(spriteAt(40, 40, T_SOLID3));
    }
    const fb = renderScene(sceneOf({ backdrop: 0, sprites }));
    expect(everyPixelIs(fb, 0)).toBe(true);
  });
});

describe("renderScene: HUD (R4.1, R4.6)", () => {
  it("draws a glyph opaquely over a sprite, including the glyph's shade 0 pixels", () => {
    const glyph = textToGlyphs("A")[0] ?? 0;
    const glyphPixels = unpackTile(FONT_BANK, glyph * LIMITS.tileBytes);
    expect(glyphPixels.includes(0)).toBe(true);
    const hud = new Uint16Array(HUD_CELLS);
    hud[0] = hudGlyph(glyph);
    const fb = renderScene(
      sceneOf({
        backdrop: 1,
        sprites: [spriteAt(0, 0, T_SOLID3), spriteAt(8, 0, T_SOLID3)],
        hud,
      }),
    );
    const expectedRows: string[] = [];
    for (let y = 0; y < 8; y++) {
      expectedRows.push(
        Array.from({ length: 8 }, (_, x) => String(glyphPixels[y * 8 + x] ?? 0)).join(""),
      );
    }
    expect(region(fb, 0, 0, 8, 8)).toEqual(expectedRows);
    // The empty cell next to it leaves the sprite untouched.
    expect(region(fb, 8, 0, 8, 8)).toEqual(SOLID3_ROWS);
  });

  it("draws a HUD tile opaquely over the background, including shade 0 pixels", () => {
    const hud = new Uint16Array(HUD_CELLS);
    hud[2 * LIMITS.screenTilesX + 3] = hudTile(T_CHECK);
    const map = mapOf(
      20,
      18,
      Array.from({ length: 360 }, () => T_SOLID3),
    );
    const fb = renderScene(sceneOf({ backdrop: 1, background: map, hud }));
    expect(region(fb, 24, 16, 8, 8)).toEqual(CHECK_ROWS);
    expect(pixelAt(fb, 23, 16)).toBe(3);
    expect(pixelAt(fb, 32, 16)).toBe(3);
    expect(pixelAt(fb, 24, 15)).toBe(3);
    expect(pixelAt(fb, 24, 24)).toBe(3);
  });

  it("draws the HUD over sprites, which draw over the background", () => {
    const hud = new Uint16Array(HUD_CELLS);
    hud[1] = hudTile(T_SOLID1);
    const fb = renderScene(
      sceneOf({
        backdrop: 0,
        background: mapOf(1, 1, [T_GRAD]),
        sprites: [spriteAt(4, 0, T_SOLID3)],
        hud,
      }),
    );
    expect(region(fb, 8, 0, 8, 8)).toEqual(SOLID1_ROWS);
    // x 4..7 of the first cell: the sprite covers the background gradient.
    expect(region(fb, 4, 0, 4, 1)).toEqual(["3333"]);
    expect(region(fb, 0, 0, 4, 1)).toEqual([GRAD_ROWS[0]?.slice(0, 4)]);
  });

  it("places cells by column and row, including the last cell", () => {
    const hud = new Uint16Array(HUD_CELLS);
    hud[HUD_CELLS - 1] = hudTile(T_SOLID3);
    hud[LIMITS.screenTilesX - 1] = hudTile(T_SOLID2);
    const fb = renderScene(sceneOf({ backdrop: 0, hud }));
    expect(region(fb, 152, 136, 8, 8)).toEqual(SOLID3_ROWS);
    expect(region(fb, 152, 0, 8, 8)).toEqual(SOLID2_ROWS);
    expect(pixelAt(fb, 151, 136)).toBe(0);
    expect(pixelAt(fb, 152, 135)).toBe(0);
  });

  it("renders an all-empty HUD the same as no HUD", () => {
    const base = sceneOf({
      backdrop: 2,
      background: mapOf(2, 2, [T_GRAD, T_CHECK, T_SOLID1, T_ASYM], 3, 2),
      sprites: [spriteAt(5, 5, T_ASYM), spriteAt(60, 60, T_CHECK)],
    });
    expect(renderScene({ ...base, hud: new Uint16Array(HUD_CELLS) })).toEqual(renderScene(base));
  });

  it("treats a cell with an invalid value as empty", () => {
    const hud = new Uint16Array(HUD_CELLS);
    hud[0] = 0x0ff;
    hud[1] = 0x260;
    hud[2] = 0x300;
    hud[3] = 0xffff;
    const map = mapOf(
      20,
      18,
      Array.from({ length: 360 }, () => T_SOLID3),
    );
    const withBad = renderScene(sceneOf({ backdrop: 1, background: map, hud }));
    const without = renderScene(sceneOf({ backdrop: 1, background: map }));
    expect(withBad).toEqual(without);
  });

  it("draws the first and the last valid glyph", () => {
    const hud = new Uint16Array(HUD_CELLS);
    hud[0] = hudGlyph(0);
    hud[1] = hudGlyph(95);
    const fb = renderScene(sceneOf({ backdrop: 3, hud }));
    for (const [cell, glyph] of [
      [0, 0],
      [1, 95],
    ] as const) {
      const pixels = unpackTile(FONT_BANK, glyph * LIMITS.tileBytes);
      const rows: string[] = [];
      for (let y = 0; y < 8; y++) {
        rows.push(Array.from({ length: 8 }, (_, x) => String(pixels[y * 8 + x] ?? 0)).join(""));
      }
      expect(region(fb, cell * 8, 0, 8, 8)).toEqual(rows);
    }
  });

  it("ignores a HUD array of the wrong length", () => {
    const base = sceneOf({ backdrop: 2, sprites: [spriteAt(20, 20, T_SOLID3)] });
    const clean = renderScene(base);
    for (const length of [0, 100, HUD_CELLS - 1, HUD_CELLS + 1]) {
      const hud = new Uint16Array(length).fill(hudTile(T_SOLID1));
      expect(renderScene({ ...base, hud })).toEqual(clean);
    }
  });
});

describe("renderScene: number handling (design: every numeric field is read with ToInt32)", () => {
  it("reads fractional sprite positions as their integer part toward zero", () => {
    const frac = renderScene(sceneOf({ sprites: [spriteAt(2.9, 3.9, T_ASYM)] }));
    const whole = renderScene(sceneOf({ sprites: [spriteAt(2, 3, T_ASYM)] }));
    expect(frac).toEqual(whole);
    const negFrac = renderScene(sceneOf({ sprites: [spriteAt(-2.9, -3.9, T_ASYM)] }));
    const negWhole = renderScene(sceneOf({ sprites: [spriteAt(-2, -3, T_ASYM)] }));
    expect(negFrac).toEqual(negWhole);
  });

  it("reads NaN and Infinity sprite positions as 0", () => {
    const origin = renderScene(sceneOf({ sprites: [spriteAt(0, 0, T_ASYM)] }));
    expect(renderScene(sceneOf({ sprites: [spriteAt(Number.NaN, Number.NaN, T_ASYM)] }))).toEqual(
      origin,
    );
    expect(
      renderScene(
        sceneOf({
          sprites: [spriteAt(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, T_ASYM)],
        }),
      ),
    ).toEqual(origin);
  });

  it("reads a fractional scroll as its integer part toward zero", () => {
    const cells = Array.from({ length: 360 }, (_, i) => (i % 2 === 0 ? T_GRAD : T_CHECK));
    const frac = renderScene(sceneOf({ background: mapOf(20, 18, cells, 3.9, 2.9) }));
    const whole = renderScene(sceneOf({ background: mapOf(20, 18, cells, 3, 2) }));
    expect(frac).toEqual(whole);
  });

  it("reads a non-integer tile index of a sprite as an integer", () => {
    const frac = renderScene(sceneOf({ sprites: [spriteAt(5, 5, 2.9)] }));
    const whole = renderScene(sceneOf({ sprites: [spriteAt(5, 5, 2)] }));
    expect(frac).toEqual(whole);
  });
});

describe("renderScene: golden hashes (frozen; R2.1, R4.1, R5.1 to R5.6)", () => {
  // Computed once from an independent per-pixel reference model of the design, not from
  // renderScene. A change to any of these values is a change to frozen render behavior (D-36).
  const GOLDEN_HASHES: readonly number[] = [
    0x5e5a4123, 0x7b12d9ab, 0x1994ac3b, 0xd8d85b41, 0x5e5df0d6,
  ];

  it("builds five scenes", () => {
    expect(goldenScenes()).toHaveLength(5);
  });

  it("renders each golden scene to the frozen hashBytes value", () => {
    const hashes = goldenScenes().map((scene) => hashBytes(renderScene(scene)));
    expect(hashes).toEqual(GOLDEN_HASHES);
  });

  it("renders each golden scene to the same hash into a dirty target", () => {
    const hashes = goldenScenes().map((scene) => {
      const target = new Uint8Array(LIMITS.framebufferSize).fill(0x55);
      return hashBytes(renderScene(scene, target));
    });
    expect(hashes).toEqual(GOLDEN_HASHES);
  });
});
