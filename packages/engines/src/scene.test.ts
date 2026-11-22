// Pins the scene builder: background, sprites, scroll and shake, the HUD rows, and `show_text`.
// Hand-built recipes only. HUD text is read back from the pixels by matching each 8 × 8 cell
// against the console font, so the tests do not depend on how the HUD is assembled.
// Spec: game-schema-and-template-system, task 5.5. Requirements 3.10, 7.1, 12.1, 12.2, 12.3, 12.4.
import {
  checkSimulationContract,
  createFramebuffer,
  FONT_BANK,
  type Framebuffer,
  GLYPHS,
  textToGlyphs,
  tilePixel,
} from "@retrogenie/console";
import type { ValidRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { def, gameStart, put, rule } from "./entity-test-kit";
import { simulation } from "./index";
import { renderGame } from "./scene";
import { createGame, type GameState, hashGameState } from "./state";
import { stepGame } from "./step";

// ----- fixture -----
// The engine trusts the ValidRecipe brand, so the fixture is cast. Every field follows the schema.
// Tile shades: floor (default 0), brick 3, blob 2 (the player), gem 3, dot 1.
const tileAsset = (id: string, rows: string[]) => ({ id, kind: "tile", rows });
const flatTile = (id: string, shade: string) =>
  tileAsset(
    id,
    Array.from({ length: 8 }, () => shade.repeat(8)),
  );
const stripeTile = (id: string, row: string) =>
  tileAsset(
    id,
    Array.from({ length: 8 }, () => row),
  );

const artAssets = (floor: string) => [
  flatTile("floor", floor),
  flatTile("brick", "3"),
  flatTile("blob", "2"),
  flatTile("gem", "3"),
  flatTile("dot", "1"),
  // Pixel 0 is shade 1 and the rest are shade 2, so a flip is visible.
  stripeTile("arrow", "12222222"),
  flatTile("tl", "1"),
  flatTile("tr", "2"),
  flatTile("bl", "3"),
  stripeTile("br", "31313131"),
];

const artSlots = [
  { id: "blob_art", frames: [["blob"]] },
  { id: "gem_art", frames: [["gem"]] },
  { id: "dot_art", frames: [["dot"]] },
  { id: "arrow_art", frames: [["arrow"]] },
  { id: "big_art", frames: [["tl", "tr", "bl", "br"]] },
  { id: "anim_art", frames: [["blob"], ["gem"]] },
  { id: "anim3_art", frames: [["blob"], ["gem"], ["dot"]] },
];

interface Options {
  width?: number;
  height?: number;
  solid?: [number, number][];
  start?: { x: number; y: number };
  floor?: string;
  playerSize?: 8 | 16;
  playerArt?: string;
  defs?: Record<string, unknown>[];
  rules?: unknown[];
  health?: number;
  oneCounter?: boolean;
  wrap?: boolean;
}

function levelOf(o: Options) {
  const width = o.width ?? 16;
  const height = o.height ?? 24;
  const solid = new Set((o.solid ?? []).map(([col, row]) => `${col},${row}`));
  return {
    id: "level_one",
    width,
    height,
    legend: [
      { ch: ".", tile: "floor" },
      { ch: "#", tile: "brick" },
    ],
    rows: Array.from({ length: height }, (_, r) =>
      Array.from({ length: width }, (_, c) => (solid.has(`${c},${r}`) ? "#" : ".")).join(""),
    ),
    solidTiles: ["brick"],
    start: o.start ?? { x: 4, y: 6 },
    areas: [],
    placements: [],
    spawners: [],
  };
}

function sceneRecipe(o: Options = {}): ValidRecipe {
  const base = {
    schemaVersion: 1,
    engine: "arcade",
    engineVersion: 1,
    templateId: "scene-test",
    title: "SCENE TEST",
    world: { gravity: 0, wrap: o.wrap ?? false },
    player: {
      control: "four_way",
      abilities: [],
      health: o.health ?? 5,
      size: o.playerSize ?? 8,
      artSlot: o.playerArt ?? "blob_art",
      walkSpeed: 256,
      runSpeed: 384,
      jumpStrength: 768,
      flapStrength: 512,
      dashSpeed: 768,
      dashFrames: 4,
      projectileSpeed: 512,
      projectileDef: null,
    },
    counters: o.oneCounter
      ? [{ id: "score", label: "SCORE", start: 0, max: 9999 }]
      : [
          { id: "score", label: "SCORE", start: 0, max: 9999 },
          { id: "aux", label: "AUX", start: 0, max: 50 },
        ],
    entityDefs: o.defs ?? [],
    rules: o.rules ?? [],
    winGoals: [],
    loseGoals: [],
    levels: [levelOf(o)],
    assets: artAssets(o.floor ?? "0"),
    artSlots,
    audioSlots: [],
    skin: { palette: "dmg_green", labelStyle: "plain_cart" },
    startingItems: [],
  };
  return base as unknown as ValidRecipe;
}

const sceneState = (o: Options = {}): GameState => createGame(sceneRecipe(o), 1);

// A neutral entity that only draws.
const prop = (id: string, artSlot: string, size = 8) =>
  def(id, "item", "neutral", { artSlot, size });

// ----- reading pixels -----
const SCREEN_W = 160;
const px = (fb: Framebuffer, x: number, y: number): number => fb[y * SCREEN_W + x] ?? -1;

// The x of the first shade 3 pixel on a line, or -1.
function firstInkX(fb: Framebuffer, y: number): number {
  for (let x = 0; x < SCREEN_W; x++) if (px(fb, x, y) === 3) return x;
  return -1;
}
// The y of the first shade 3 pixel in a column, searching below the two HUD rows and above the
// three text rows, or -1.
function firstInkY(fb: Framebuffer, x: number): number {
  for (let y = 16; y < 120; y++) if (px(fb, x, y) === 3) return y;
  return -1;
}

const glyphKey = (glyph: number): string => {
  let key = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) key += tilePixel(FONT_BANK, glyph, x, y);
  return key;
};
const glyphOf = (ch: string): number => textToGlyphs(ch)[0] ?? 0;
const cellKey = (fb: Framebuffer, col: number, row: number): string => {
  let key = "";
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) key += px(fb, col * 8 + x, row * 8 + y);
  }
  return key;
};
const DECODE = new Map(Array.from(GLYPHS).map((ch) => [glyphKey(glyphOf(ch)), ch] as const));
const rowCells = (fb: Framebuffer, row: number): string[] =>
  Array.from({ length: 20 }, (_, col) => cellKey(fb, col, row));
const rowText = (fb: Framebuffer, row: number): string =>
  rowCells(fb, row)
    .map((key) => DECODE.get(key) ?? "\uFFFD")
    .join("");
// The 20 cells a row holds when it shows `text` from column 0 and is blank after it.
const cellsOf = (text: string): string[] =>
  Array.from({ length: 20 }, (_, col) => glyphKey(glyphOf(text.charAt(col) || " ")));

// ----- the first frame and the background -----
describe("renderGame background and the first frame", () => {
  it("returns a full framebuffer of 160 × 144 shade indices", () => {
    const fb = renderGame(sceneState());
    expect(fb.length).toBe(160 * 144);
    expect(Array.from(fb).every((shade) => shade >= 0 && shade <= 3)).toBe(true);
  });

  it("draws the level tiles, the player, and the backdrop at known pixels", () => {
    // Floor shade 1 everywhere, a brick (shade 3) at tile column 2 and row 8, player at (32, 48).
    const state = sceneState({ floor: "1", solid: [[2, 8]] });
    const fb = renderGame(state);
    expect(px(fb, 34, 50)).toBe(2);
    expect(px(fb, 32, 48)).toBe(2);
    expect(px(fb, 39, 55)).toBe(2);
    expect(px(fb, 40, 56)).toBe(1);
    expect(px(fb, 31, 48)).toBe(1);
    expect(px(fb, 20, 66)).toBe(3);
    expect(px(fb, 20, 63)).toBe(1);
    expect(px(fb, 20, 72)).toBe(1);
    // The level is 128 pixels wide, so the screen to its right shows the backdrop.
    expect(px(fb, 127, 100)).toBe(1);
    expect(px(fb, 128, 100)).toBe(0);
    expect(px(fb, 159, 100)).toBe(0);
  });

  it("draws the same pixels for the same state, and does not change the state", () => {
    const state = sceneState({ solid: [[2, 8]] });
    const before = structuredClone(state);
    const a = renderGame(state);
    const b = renderGame(state);
    expect(a).not.toBe(b);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(state).toEqual(before);
    expect(hashGameState(state)).toBe(hashGameState(before));
  });

  it("draws into the given target, returns it, and equals the result without a target", () => {
    const state = sceneState({ floor: "1", solid: [[2, 8]] });
    const target = createFramebuffer();
    target.fill(3);
    const out = renderGame(state, target);
    expect(out).toBe(target);
    expect(Array.from(out)).toEqual(Array.from(renderGame(state)));
  });
});

// ----- scroll -----
describe("renderGame scroll", () => {
  // Vertical: the level is 192 pixels tall. A brick at tile column 2 and row 8 spans y 64 to 71.
  const tall = (playerY: number, playerX = 4): GameState =>
    sceneState({ solid: [[2, 8]], start: { x: playerX, y: playerY } });

  it("does not scroll while the player is in the top half of a tall level", () => {
    // Center y 52 is above 72, so the scroll stays at 0.
    expect(firstInkY(renderGame(tall(6)), 18)).toBe(64);
  });

  it("centers the screen on the player in a tall level", () => {
    // Player at y 96: center 100, scroll 28. The brick is drawn 28 pixels higher, the player too.
    const fb = renderGame(tall(12));
    expect(firstInkY(fb, 18)).toBe(36);
    expect(px(fb, 34, 68)).toBe(2);
    expect(px(fb, 34, 67)).toBe(0);
    expect(px(fb, 34, 75)).toBe(2);
    expect(px(fb, 34, 76)).toBe(0);
  });

  it("stops scrolling at the bottom of the level", () => {
    // Player at y 184: center 188 asks for scroll 116, but the largest scroll is 192 - 144 = 48.
    const fb = renderGame(tall(23));
    expect(firstInkY(fb, 18)).toBe(16);
    expect(px(fb, 34, 138)).toBe(2);
  });

  // Horizontal: the level is 320 pixels wide and 144 tall. Bricks at columns 12 (x 96) and 36
  // (x 288), rows 8 and 9 (y 64 to 79).
  const wide = (playerX: number, size: 8 | 16 = 8, playerArt?: string): GameState =>
    sceneState({
      width: 40,
      height: 18,
      solid: [
        [12, 8],
        [12, 9],
        [36, 8],
        [36, 9],
      ],
      start: { x: playerX / 8, y: 6 },
      playerSize: size,
      ...(playerArt ? { playerArt } : {}),
    });
  const WIDE_ROW = 70;

  it("does not scroll sideways while the player is in the left half", () => {
    expect(firstInkX(renderGame(wide(8)), WIDE_ROW)).toBe(96);
  });

  it("follows the player sideways, keeping the player's center at the middle", () => {
    // Player at x 120: center 124, scroll 44.
    const fb = renderGame(wide(120));
    expect(firstInkX(fb, WIDE_ROW)).toBe(96 - 44);
    expect(px(fb, 120 - 44 + 2, 50)).toBe(2);
    // Player at x 160: center 164, scroll 84.
    const fb2 = renderGame(wide(160));
    expect(firstInkX(fb2, WIDE_ROW)).toBe(96 - 84);
    expect(px(fb2, 160 - 84 + 2, 50)).toBe(2);
  });

  it("centers on the middle of a 16 pixel player", () => {
    // Player at x 120, size 16: center 128, scroll 48.
    const fb = renderGame(wide(120, 16, "big_art"));
    expect(firstInkX(fb, WIDE_ROW)).toBe(96 - 48);
  });

  it("stops scrolling at the right end of the level", () => {
    // Player at x 296: center asks for 220, but the largest scroll is 320 - 160 = 160. The first
    // brick is off screen, the second is at 288 - 160.
    const fb = renderGame(wide(296));
    expect(firstInkX(fb, WIDE_ROW)).toBe(288 - 160);
    expect(px(fb, 296 - 160 + 2, 50)).toBe(2);
  });

  // A wrapping 320-pixel level with bricks at columns 0 (x 0) and 36 (x 288), rows 8 and 9.
  const looped = (playerX: number): GameState =>
    sceneState({
      width: 40,
      height: 18,
      wrap: true,
      solid: [
        [0, 8],
        [0, 9],
        [36, 8],
        [36, 9],
      ],
      start: { x: playerX / 8, y: 6 },
    });
  it("with wrap, keeps following past the right end and shows the level start after it (D-108)", () => {
    // Player at x 296: center 300, scroll 220. Brick 36 is at 288 - 220, brick 0 at 320 - 220.
    const fb = renderGame(looped(296));
    expect(firstInkX(fb, WIDE_ROW)).toBe(68);
    expect(px(fb, 100, WIDE_ROW)).toBe(3);
    expect(px(fb, 296 - 220 + 2, 50)).toBe(2);
  });
  it("with wrap, keeps the player centered near the left end, with the level end before it", () => {
    // Player at x 8: center 12, scroll 12 - 80 wraps to 252. Brick 36 is at 288 - 252, brick 0
    // at 320 - 252, and the player at 8 + 320 - 252.
    const fb = renderGame(looped(8));
    expect(firstInkX(fb, WIDE_ROW)).toBe(36);
    expect(px(fb, 68, WIDE_ROW)).toBe(3);
    expect(px(fb, 76 + 2, 50)).toBe(2);
  });
  it("does not scroll when the level fits the screen", () => {
    // An 80 × 80 level, with a brick at column 2 and row 5. The player's spot makes no difference.
    const near = renderGame(
      sceneState({ width: 10, height: 10, solid: [[2, 5]], start: { x: 3, y: 3 } }),
    );
    const far = renderGame(
      sceneState({ width: 10, height: 10, solid: [[2, 5]], start: { x: 9, y: 9 } }),
    );
    expect(firstInkY(near, 18)).toBe(40);
    expect(firstInkY(far, 18)).toBe(40);
    expect(px(near, 80, 40)).toBe(0);
    expect(px(far, 80, 40)).toBe(0);
    expect(px(far, 74, 74)).toBe(2);
  });
});

// ----- screen shake -----
describe("renderGame screen shake", () => {
  const shakeRules = [rule("shake", gameStart, [{ type: "screen_shake", frames: 10 }])];
  const level = (playerX: number) => ({
    width: 40,
    height: 18,
    solid: [
      [12, 8],
      [12, 9],
      [36, 8],
      [36, 9],
    ] as [number, number][],
    start: { x: playerX / 8, y: 6 },
    rules: shakeRules,
  });
  // The scroll the picture shows, from where the first brick in view is drawn.
  const scrollOf = (fb: Framebuffer, brickX: number): number => brickX - firstInkX(fb, 70);

  function scrolls(
    playerX: number,
    brickX: number,
  ): { base: number; shaken: number[]; after: number } {
    const start = sceneState(level(playerX));
    const base = scrollOf(renderGame(start), brickX);
    const shaken: number[] = [];
    let state = start;
    for (let i = 0; i < 6; i++) {
      state = stepGame(state, 0).state;
      shaken.push(scrollOf(renderGame(state), brickX));
    }
    for (let i = 0; i < 6; i++) state = stepGame(state, 0).state;
    return { base, shaken, after: scrollOf(renderGame(state), brickX) };
  }

  it("moves the picture 2 pixels either way on alternate frames", () => {
    const { base, shaken, after } = scrolls(120, 96);
    expect(base).toBe(44);
    const offsets = shaken.map((scroll) => scroll - base);
    for (const offset of offsets) expect(Math.abs(offset)).toBe(2);
    for (let i = 0; i + 1 < offsets.length; i++) expect(offsets[i]).toBe(-(offsets[i + 1] ?? 0));
    // The shake lasted 10 frames and is over after 12 steps.
    expect(after).toBe(base);
  });

  it("clamps the shaken scroll at the left end of the level", () => {
    const { base, shaken } = scrolls(8, 96);
    expect(base).toBe(0);
    const offsets = shaken.map((scroll) => scroll - base);
    for (const offset of offsets) expect([0, 2]).toContain(offset);
    for (let i = 0; i + 1 < offsets.length; i++) expect(offsets[i]).not.toBe(offsets[i + 1]);
  });

  it("clamps the shaken scroll at the right end of the level", () => {
    const { base, shaken } = scrolls(296, 288);
    expect(base).toBe(160);
    const offsets = shaken.map((scroll) => scroll - base);
    for (const offset of offsets) expect([-2, 0]).toContain(offset);
    for (let i = 0; i + 1 < offsets.length; i++) expect(offsets[i]).not.toBe(offsets[i + 1]);
  });

  it("does not move a level that fits the screen", () => {
    const start = sceneState({ width: 10, height: 10, solid: [[2, 5]], rules: shakeRules });
    let state = start;
    for (let i = 0; i < 6; i++) {
      state = stepGame(state, 0).state;
      expect(firstInkY(renderGame(state), 18)).toBe(40);
    }
  });
});

// ----- sprites -----
describe("renderGame sprites", () => {
  it("draws entities after the player, so the player wins an overlap", () => {
    const state = sceneState({ defs: [prop("gem_e", "gem_art")] });
    put(state, "gem_e", 36, 52);
    const fb = renderGame(state);
    // Overlap of player (32..39, 48..55) and entity (36..43, 52..59).
    expect(px(fb, 37, 53)).toBe(2);
    expect(px(fb, 41, 57)).toBe(3);
    expect(px(fb, 33, 49)).toBe(2);
    expect(px(fb, 44, 57)).toBe(0);
  });

  it("draws entities in ascending spawn index, so the lower index wins an overlap", () => {
    const state = sceneState({ defs: [prop("gem_e", "gem_art"), prop("dot_e", "dot_art")] });
    put(state, "gem_e", 100, 60);
    put(state, "dot_e", 104, 64);
    const fb = renderGame(state);
    expect(px(fb, 101, 61)).toBe(3);
    expect(px(fb, 105, 65)).toBe(3);
    expect(px(fb, 110, 70)).toBe(1);
  });

  it("flips an 8 pixel player by its facing", () => {
    const state = sceneState({ playerArt: "arrow_art" });
    state.player.facing = 1;
    const right = renderGame(state);
    expect(px(right, 32, 50)).toBe(1);
    expect(px(right, 33, 50)).toBe(2);
    expect(px(right, 39, 50)).toBe(2);
    state.player.facing = -1;
    const left = renderGame(state);
    expect(px(left, 39, 50)).toBe(1);
    expect(px(left, 32, 50)).toBe(2);
    expect(px(left, 38, 50)).toBe(2);
  });

  it("flips an entity by its direction", () => {
    const state = sceneState({ defs: [prop("arrow_e", "arrow_art")] });
    put(state, "arrow_e", 100, 60, { dir: 1 });
    put(state, "arrow_e", 100, 80, { dir: -1 });
    const fb = renderGame(state);
    expect(px(fb, 100, 62)).toBe(1);
    expect(px(fb, 107, 62)).toBe(2);
    expect(px(fb, 107, 82)).toBe(1);
    expect(px(fb, 100, 82)).toBe(2);
  });

  it("draws a 16 pixel player from four tiles in order, and mirrors all four when facing left", () => {
    const state = sceneState({ playerSize: 16, playerArt: "big_art" });
    state.player.facing = 1;
    const right = renderGame(state);
    // Player at (32, 48): top left shade 1, top right 2, bottom left 3, bottom right stripes.
    expect(px(right, 33, 49)).toBe(1);
    expect(px(right, 41, 49)).toBe(2);
    expect(px(right, 33, 57)).toBe(3);
    expect(px(right, 40, 57)).toBe(3);
    expect(px(right, 41, 57)).toBe(1);
    state.player.facing = -1;
    const left = renderGame(state);
    expect(px(left, 33, 49)).toBe(2);
    expect(px(left, 41, 49)).toBe(1);
    expect(px(left, 41, 57)).toBe(3);
    expect(px(left, 32, 57)).toBe(1);
    expect(px(left, 33, 57)).toBe(3);
  });

  it("picks the art frame as floor(frame / 8) modulo the frame count", () => {
    const two = sceneState({ playerArt: "anim_art", defs: [prop("anim_e", "anim_art")] });
    put(two, "anim_e", 100, 60);
    const shadeAt = (frame: number): { player: number; entity: number } => {
      two.frame = frame;
      const fb = renderGame(two);
      return { player: px(fb, 34, 50), entity: px(fb, 102, 62) };
    };
    for (const frame of [0, 1, 7, 16, 23, 32])
      expect(shadeAt(frame)).toEqual({ player: 2, entity: 2 });
    for (const frame of [8, 15, 24, 31]) expect(shadeAt(frame)).toEqual({ player: 3, entity: 3 });

    const three = sceneState({ playerArt: "anim3_art" });
    const player = (frame: number): number => {
      three.frame = frame;
      return px(renderGame(three), 34, 50);
    };
    expect([0, 8, 16, 24, 32].map(player)).toEqual([2, 3, 1, 2, 3]);
  });

  it("blinks the player on every other block of 4 frames while hurt", () => {
    const state = sceneState();
    const visible = (frame: number, hurt: number): boolean => {
      state.frame = frame;
      state.hurtFrames = hurt;
      return px(renderGame(state), 34, 50) === 2;
    };
    // Frame and hurt counter move together, as in play, with block edges at multiples of 4.
    const hurt = Array.from({ length: 16 }, (_, f) => visible(f, 63 - f));
    for (let block = 0; block < 4; block++) {
      const first = hurt[block * 4];
      for (let i = 0; i < 4; i++) expect(hurt[block * 4 + i]).toBe(first);
      if (block > 0) expect(first).not.toBe(hurt[block * 4 - 4]);
    }
    expect(hurt.filter(Boolean)).toHaveLength(8);
    const healthy = Array.from({ length: 16 }, (_, f) => visible(f, 0));
    expect(healthy.every(Boolean)).toBe(true);
  });

  it("skips entities wholly off screen without using up the sprite budget", () => {
    // 50 entities to the right of the screen, then one on screen. Counting them would use up all
    // 40 sprites, so the last one would be dropped.
    const state = sceneState({
      width: 40,
      height: 18,
      start: { x: 1, y: 6 },
      defs: [prop("gem_e", "gem_art")],
    });
    for (let i = 0; i < 50; i++)
      put(state, "gem_e", 200 + (i % 10) * 8, 16 + Math.floor(i / 10) * 8);
    put(state, "gem_e", 40, 80);
    const fb = renderGame(state);
    expect(px(fb, 42, 82)).toBe(3);
    expect(px(fb, 10, 50)).toBe(2);
  });

  it("stops at the first sprite past the screen limit, and the player always draws", () => {
    // The player is sprite 1, so entities 0 to 38 fit in 40 sprites.
    const state = sceneState({
      width: 20,
      height: 18,
      start: { x: 15, y: 12 },
      defs: [prop("gem_e", "gem_art")],
    });
    const spot = (i: number) => ({ x: 16 + (i % 4) * 16, y: 16 + Math.floor(i / 4) * 8 });
    for (let i = 0; i < 45; i++) put(state, "gem_e", spot(i).x, spot(i).y);
    const fb = renderGame(state);
    const drawn = (i: number): boolean => px(fb, spot(i).x + 2, spot(i).y + 2) === 3;
    expect(drawn(0)).toBe(true);
    expect(drawn(38)).toBe(true);
    expect(drawn(39)).toBe(false);
    expect(drawn(44)).toBe(false);
    expect(px(fb, 122, 98)).toBe(2);
  });

  it("never draws part of a 4 sprite entity, and stops there", () => {
    // The player takes 1 sprite and each big entity 4, so 9 fit (37) and the 10th would need 41.
    const state = sceneState({
      width: 20,
      height: 18,
      start: { x: 15, y: 12 },
      defs: [prop("big_e", "big_art", 16), prop("gem_e", "gem_art")],
    });
    const spot = (i: number) => ({ x: 8 + (i % 5) * 24, y: 24 + Math.floor(i / 5) * 24 });
    for (let i = 0; i < 10; i++) put(state, "big_e", spot(i).x, spot(i).y);
    // A small entity after the 10th would fit by itself, but drawing stops before the 10th.
    put(state, "gem_e", 140, 80);
    const fb = renderGame(state);
    const quadrants = (i: number): number[] => {
      const { x, y } = spot(i);
      // The bottom right tile has stripes, and its first column is shade 3.
      return [
        px(fb, x + 1, y + 1),
        px(fb, x + 9, y + 1),
        px(fb, x + 1, y + 9),
        px(fb, x + 8, y + 9),
      ];
    };
    expect(quadrants(8)).toEqual([1, 2, 3, 3]);
    expect(quadrants(9)).toEqual([0, 0, 0, 0]);
    expect(px(fb, 142, 82)).toBe(0);
  });

  it("stops at the first sprite past the line limit", () => {
    // 11 entities on one line: 10 fit, the 11th does not, and nothing after it is drawn.
    const state = sceneState({
      width: 20,
      height: 18,
      start: { x: 15, y: 12 },
      defs: [prop("gem_e", "gem_art")],
    });
    for (let i = 0; i < 11; i++) put(state, "gem_e", i * 14, 40);
    put(state, "gem_e", 60, 80);
    const fb = renderGame(state);
    for (let i = 0; i < 10; i++) expect(px(fb, i * 14 + 2, 42)).toBe(3);
    expect(px(fb, 10 * 14 + 2, 42)).toBe(0);
    expect(px(fb, 62, 82)).toBe(0);
  });
});

// ----- HUD -----
describe("renderGame HUD", () => {
  it("shows the first counter on the left of row 0 and the health on the right", () => {
    const state = sceneState({ health: 5 });
    const fb = renderGame(state);
    expect(rowText(fb, 0)).toMatch(/^SCORE\W*0\W+HP\W*5$/);
  });

  it("writes numbers in decimal without leading zeros", () => {
    const state = sceneState();
    state.counters[0] = 1234;
    state.playerHealth = 12;
    expect(rowText(renderGame(state), 0)).toMatch(/^SCORE\W*1234\W+HP\W*12$/);
    state.counters[0] = 7;
    state.playerHealth = 0;
    expect(rowText(renderGame(state), 0)).toMatch(/^SCORE\W*7\W+HP\W*0$/);
  });

  it("starts the label in column 0 and ends the health in column 19", () => {
    const state = sceneState();
    const cells = rowCells(renderGame(state), 0);
    const label = cellsOf("SCORE").slice(0, 5);
    expect(cells.slice(0, 5)).toEqual(label);
    expect(cells[19]).toBe(glyphKey(glyphOf("5")));
  });

  it("shows the second counter on row 1 when it exists", () => {
    const state = sceneState();
    state.counters[1] = 3;
    expect(rowText(renderGame(state), 1)).toMatch(/^AUX\W*3\s*$/);
  });

  it("leaves row 1 empty when the recipe has one counter", () => {
    const fb = renderGame(sceneState({ oneCounter: true }));
    expect(rowCells(fb, 1)).toEqual(cellsOf(""));
    expect(rowText(fb, 0)).toMatch(/^SCORE/);
  });

  it("leaves the rows between the counters and the text empty", () => {
    const fb = renderGame(sceneState());
    for (const row of [2, 8, 14, 15, 16, 17]) expect(rowCells(fb, row)).toEqual(cellsOf(""));
  });
});

describe("renderGame show_text", () => {
  const show = (text: string): Framebuffer => {
    const state = sceneState();
    state.hudText = text;
    return renderGame(state);
  };
  const BLANK = cellsOf("");

  it("anchors a short text to the bottom row", () => {
    const fb = show("BOO!");
    expect(rowCells(fb, 17)).toEqual(cellsOf("BOO!"));
    expect(rowCells(fb, 16)).toEqual(BLANK);
    expect(rowCells(fb, 15)).toEqual(BLANK);
  });

  it("keeps a text of exactly 20 characters on one row", () => {
    const text = "ABCDEFGHIJKLMNOPQRST";
    const fb = show(text);
    expect(rowCells(fb, 17)).toEqual(cellsOf(text));
    expect(rowCells(fb, 16)).toEqual(BLANK);
  });

  it("cuts a longer text into lines of 20 characters, the last line on the bottom row", () => {
    const text = "ABCDEFGHIJKLMNOPQRSTUVWXY";
    const fb = show(text);
    expect(rowCells(fb, 16)).toEqual(cellsOf(text.slice(0, 20)));
    expect(rowCells(fb, 17)).toEqual(cellsOf(text.slice(20)));
    expect(rowCells(fb, 15)).toEqual(BLANK);
    expect(rowText(fb, 17).trimEnd()).toBe("UVWXY");
  });

  it("starts a second line at character 21", () => {
    const text = "ABCDEFGHIJKLMNOPQRSTU";
    const fb = show(text);
    expect(rowCells(fb, 16)).toEqual(cellsOf(text.slice(0, 20)));
    expect(rowCells(fb, 17)).toEqual(cellsOf("U"));
  });

  it("fills all three bottom rows with a text of 60 characters", () => {
    const text = "0123456789".repeat(6);
    const fb = show(text);
    expect(rowCells(fb, 15)).toEqual(cellsOf(text.slice(0, 20)));
    expect(rowCells(fb, 16)).toEqual(cellsOf(text.slice(20, 40)));
    expect(rowCells(fb, 17)).toEqual(cellsOf(text.slice(40)));
    expect(rowCells(fb, 14)).toEqual(BLANK);
  });

  it("cuts in the middle of a word, with no word wrap", () => {
    const text = "hello wonderful world, it is fun";
    const fb = show(text);
    expect(rowCells(fb, 16)).toEqual(cellsOf(text.slice(0, 20)));
    expect(rowCells(fb, 17)).toEqual(cellsOf(text.slice(20)));
  });

  it("draws braces, angle brackets, dollar signs, and backslashes as plain characters", () => {
    for (const text of ["{score} <b>HI</b>", "$HP {{x}} \\n %s", "{{{{ }}}} <<>>"]) {
      expect(rowCells(show(text), 17)).toEqual(cellsOf(text));
    }
  });

  it("draws a leading slash as a character, and does not run it as a command", () => {
    for (const text of ["/win", "/lose now", "/ score"]) {
      const state = sceneState();
      state.hudText = text;
      const fb = renderGame(state);
      expect(rowCells(fb, 17)).toEqual(cellsOf(text));
      expect(state.outcome).toBe(0);
    }
  });

  it("shows the text of a show_text action after the rule fires", () => {
    const state = sceneState({
      rules: [rule("hello", gameStart, [{ type: "show_text", text: "BOO! {x}" }])],
    });
    expect(rowCells(renderGame(state), 17)).toEqual(cellsOf(""));
    const next = stepGame(state, 0).state;
    expect(rowCells(renderGame(next), 17)).toEqual(cellsOf("BOO! {x}"));
    expect(next.outcome).toBe(0);
  });

  it("draws the HUD text over the sprites underneath it", () => {
    const state = sceneState({ defs: [prop("gem_e", "gem_art")] });
    state.hudText = "TEXT";
    put(state, "gem_e", 8, 136);
    const fb = renderGame(state);
    expect(rowCells(fb, 17)).toEqual(cellsOf("TEXT"));
  });
});

// ----- the simulation object -----
describe("the simulation object with a real scene", () => {
  it("passes the console's simulation contract over 90 frames with text, shake, and scrolling", () => {
    const rules = [
      rule("hello", gameStart, [
        { type: "show_text", text: "HELLO {x}" },
        { type: "screen_shake", frames: 6 },
      ]),
    ];
    const inputs = Uint8Array.from({ length: 90 }, (_, i) => (i * 37 + (i >> 3)) & 0xff);
    const violations = checkSimulationContract(
      simulation,
      () => sceneState({ width: 40, height: 18, solid: [[12, 8]], rules }),
      inputs,
      { checkpointEvery: 7 },
    );
    expect(violations).toEqual([]);
  });
});
