// candy-muncher sprite budget: candy art is one 8 x 8 tile, ghosts use shades 1 and 3, and on an
// idle 600-frame run of every maze the sprites demanded by the entities stay inside the per-screen
// and per-line limits of the console, so the engine culls nothing and the ghost is drawn.
// Spec: arcade-shelf, task 5.8. Requirements 1.1 to 1.4, 2.1 to 2.6, 3.1, 3.7, 3.8; design C1, D-107.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cartridgeSizeFns } from "@retrogenie/cartridge";
import { fxFloor, LIMITS } from "@retrogenie/console";
import { createGame, type GameState, renderGame, stepGame } from "@retrogenie/engines";
import { SCHEMA_LIMITS, type ValidRecipe, validateRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { startAtLevel } from "./health-kit";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CANDY_FILE = join(ROOT, "templates", "shelf", "candy-muncher.json");
const PICKUPS_FILE = join(ROOT, "assets", "library", "sprites", "pickups.json");
const FRAMES = 600;
const SEED = 1;
const TILE = 8;
const SCREEN_W = LIMITS.screenWidth;
const SCREEN_H = LIMITS.screenHeight;
// The 8 x 8 pellet of task 5.8.
const CANDY_PELLET_ROWS = [
  "00000000",
  "00300300",
  "03133130",
  "31133113",
  "31133113",
  "03133130",
  "00300300",
  "00000000",
];

interface LibraryEntry {
  readonly id: string;
  readonly size: number;
  readonly frames: readonly (readonly (readonly string[])[])[];
}

const validated = validateRecipe(JSON.parse(readFileSync(CANDY_FILE, "utf8")), {
  catalog: [],
  limits: SCHEMA_LIMITS,
  sizeFns: cartridgeSizeFns,
});
if (!validated.ok) throw new Error("candy-muncher.json does not validate");
const recipe: ValidRecipe = validated.value;

const tileRows = new Map<string, readonly string[]>();
for (const asset of recipe.assets) {
  if (asset.kind === "tile") tileRows.set(asset.id, asset.rows);
}
function rowsOf(tileId: string): readonly string[] {
  const rows = tileRows.get(tileId);
  expect(rows, `tile ${tileId} exists`).toBeDefined();
  return rows ?? [];
}
function slotFrames(slotId: string): readonly (readonly string[])[] {
  const slot = recipe.artSlots.find((item) => item.id === slotId);
  expect(slot, `art slot ${slotId}`).toBeDefined();
  return slot?.frames ?? [];
}

describe("candy-muncher art (5.8)", () => {
  it("candy_art is one frame of one 8 x 8 tile, the pellet", () => {
    const frames = slotFrames("candy_art");
    expect(frames).toHaveLength(1);
    expect(frames[0]).toHaveLength(1);
    const tileId = frames[0]?.[0] ?? "";
    expect(rowsOf(tileId)).toEqual(CANDY_PELLET_ROWS);
    expect(tileId).toBe("candy_pellet");
  });

  it("power_art frames are one tile each, equal to candy.power in the pickups library", () => {
    const library = JSON.parse(readFileSync(PICKUPS_FILE, "utf8")) as {
      entries: readonly LibraryEntry[];
    };
    const entry = library.entries.find((item) => item.id === "candy.power");
    expect(entry, "candy.power in the library").toBeDefined();
    const expected = entry?.frames ?? [];
    const frames = slotFrames("power_art");
    expect(frames.length).toBe(expected.length);
    for (const [i, frame] of frames.entries()) {
      expect(frame, `power_art frame ${i} has one tile`).toHaveLength(1);
      expect(rowsOf(frame[0] ?? ""), `power_art frame ${i} rows`).toEqual(expected[i]?.[0] ?? []);
    }
  });

  it("ghost_art tiles use shade 1 for the body and shade 3 for the eyes, never shade 2", () => {
    const frames = slotFrames("ghost_art");
    expect(frames.length).toBeGreaterThan(0);
    const pixels = frames.flatMap((frame) => frame.flatMap((tileId) => rowsOf(tileId).join("")));
    const all = pixels.join("");
    expect(all, "no shade 2 in the ghost art").not.toContain("2");
    expect(all, "shade 1 body").toContain("1");
    expect(all, "shade 3 eyes").toContain("3");
    // The body is the biggest shade: more shade 1 pixels than shade 3 pixels.
    const count = (shade: string) => [...all].filter((glyph) => glyph === shade).length;
    expect(count("1")).toBeGreaterThan(count("3"));
  });
});

interface Box {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

// The on-screen 8 px sprites of one body: 1 for an 8 px entity, 4 for a 16 px one.
function bodyCells(box: Box): { x: number; y: number }[] {
  const cells: { x: number; y: number }[] = [];
  for (let dy = 0; dy < box.size; dy += TILE) {
    for (let dx = 0; dx < box.size; dx += TILE) {
      const x = box.x + dx;
      const y = box.y + dy;
      const onScreen = x < SCREEN_W && x + TILE > 0 && y < SCREEN_H && y + TILE > 0;
      if (onScreen) cells.push({ x, y });
    }
  }
  return cells;
}

function bodies(state: GameState): Box[] {
  const list: Box[] = [
    { x: fxFloor(state.player.x), y: fxFloor(state.player.y), size: state.def.playerSize },
  ];
  for (const entity of state.entities) {
    const def = state.def.entityDefs[entity.def];
    if (def === undefined) continue;
    list.push({ x: fxFloor(entity.x), y: fxFloor(entity.y), size: def.size });
  }
  return list;
}

// The sprites that all entities ask for. The engine culls from the first group over a limit, so
// a demand inside both limits means nothing is culled.
function demand(state: GameState): { total: number; maxLine: number } {
  const lines = new Array<number>(SCREEN_H).fill(0);
  let total = 0;
  for (const box of bodies(state)) {
    for (const cell of bodyCells(box)) {
      total += 1;
      const top = Math.max(0, cell.y);
      const bottom = Math.min(SCREEN_H, cell.y + TILE);
      for (let y = top; y < bottom; y++) lines[y] = (lines[y] ?? 0) + 1;
    }
  }
  return { total, maxLine: Math.max(...lines) };
}

function sameFrame(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function overlapsPlayer(state: GameState, box: Box): boolean {
  const px = fxFloor(state.player.x);
  const py = fxFloor(state.player.y);
  const size = state.def.playerSize;
  return px < box.x + box.size && box.x < px + size && py < box.y + box.size && box.y < py + size;
}

// The picture without the chosen entities. HUD text is cleared in both renders, so a story line
// can never hide the ghost from this comparison.
function drawsEntities(state: GameState, pick: (entityDef: number) => boolean): boolean {
  const full = renderGame({ ...state, hudText: "" });
  const without = renderGame({
    ...state,
    hudText: "",
    entities: state.entities.filter((entity) => !pick(entity.def)),
  });
  return !sameFrame(full, without);
}

describe("candy-muncher sprite limits on an idle run (5.8)", () => {
  it("has five 20 x 18 mazes, so the camera never scrolls", () => {
    expect(recipe.levels).toHaveLength(5);
    for (const level of recipe.levels) expect([level.width, level.height]).toEqual([20, 18]);
  });

  it.each([0, 1, 2, 3, 4])(
    "level %i: demand stays inside both sprite limits and the ghost is drawn on every frame",
    (n) => {
      const level = recipe.levels[n];
      expect(level).toBeDefined();
      const ghostDefs = new Set(
        recipe.entityDefs.flatMap((def, i) => (def.kind === "ghost" ? [i] : [])),
      );
      expect(ghostDefs.size).toBeGreaterThan(0);

      let state = createGame(startAtLevel(recipe, n), SEED);

      // The first ghost placement, g1, is drawn by itself on frame 0.
      const g1Index = level?.placements.findIndex((placement) => placement.id === "g1") ?? -1;
      expect(g1Index, "placement g1").toBeGreaterThanOrEqual(0);
      const g1 = state.entities[g1Index];
      expect(g1?.def, "the entity at the g1 position is the g1 def").toBe(
        recipe.entityDefs.findIndex((def) => def.id === level?.placements[g1Index]?.def),
      );
      const g1Index0 = g1?.index;
      const alone = renderGame({
        ...state,
        hudText: "",
        entities: state.entities.filter((entity) => entity.index !== g1Index0),
      });
      expect(
        sameFrame(renderGame({ ...state, hudText: "" }), alone),
        "g1 is drawn on frame 0",
      ).toBe(false);

      let checkedGhostFrames = 0;
      for (let frame = 0; frame < FRAMES; frame++) {
        const seen = demand(state);
        expect(seen.total, `frame ${frame}: sprites on screen`).toBeLessThanOrEqual(
          LIMITS.spritesPerScreen,
        );
        expect(seen.maxLine, `frame ${frame}: sprites on one line`).toBeLessThanOrEqual(
          LIMITS.spritesPerLine,
        );

        const ghosts = state.entities.flatMap((entity) => {
          const def = state.def.entityDefs[entity.def];
          return ghostDefs.has(entity.def) && def !== undefined
            ? [{ x: fxFloor(entity.x), y: fxFloor(entity.y), size: def.size }]
            : [];
        });
        // A ghost under the player is hidden by design (the player is drawn first), and the
        // picture after the game ends is not the maze.
        if (
          state.outcome === 0 &&
          ghosts.length > 0 &&
          ghosts.every((box) => !overlapsPlayer(state, box))
        ) {
          expect(
            drawsEntities(state, (def) => ghostDefs.has(def)),
            `frame ${frame}: a ghost is drawn`,
          ).toBe(true);
          checkedGhostFrames += 1;
        }
        state = stepGame(state, 0).state;
      }
      expect(checkedGhostFrames, "the ghost check ran on many frames").toBeGreaterThanOrEqual(60);
    },
  );
});
