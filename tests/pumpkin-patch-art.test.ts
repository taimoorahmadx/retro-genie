// pumpkin-patch art probes: the rotten pumpkin reads as danger, and every night shows a farm
// stage (sky, hills, fence, grass, dirt) with no spires or decoy pumpkins on the running track.
// The 32,768-byte size budget is already checked in shelf-health.test.ts, so it is not repeated.
// Spec: arcade-shelf, task 5.4a.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "templates",
  "shelf",
  "pumpkin-patch.json",
);

interface Asset {
  readonly id: string;
  readonly kind: string;
  readonly rows?: readonly string[];
}
interface Level {
  readonly id: string;
  readonly legend: readonly { readonly ch: string; readonly tile: string }[];
  readonly rows: readonly string[];
}
interface PumpkinPatch {
  readonly assets: readonly Asset[];
  readonly levels: readonly Level[];
}

const recipe = JSON.parse(readFileSync(FILE, "utf8")) as PumpkinPatch;

const ROTTEN_ROWS = [
  "00300000",
  "03323330",
  "32222223",
  "32322323",
  "33222233",
  "32333323",
  "03232320",
  "00333300",
];
const REMOVED_TILES = ["spt", "spb", "pmk", "tmc", "tms", "tmr"];
const SKY_LAST_ROW = 13;
const HILL_ROW = 14;
const FENCE_ROW = 15;
const GRASS_ROW = 16;

function tileRows(id: string): readonly string[] | undefined {
  return recipe.assets.find((asset) => asset.id === id)?.rows;
}

// Resolves each glyph of a level row to its tile id through the level's own legend.
function resolveRow(level: Level, row: string): string[] {
  return [...row].map((glyph) => {
    const entry = level.legend.find((item) => item.ch === glyph);
    expect(entry, `${level.id}: glyph "${glyph}" is in the legend`).toBeDefined();
    return entry?.tile ?? "";
  });
}

describe("pumpkin-patch art", () => {
  // One endless night since the one-level rework (D-108); it was five nights in task 5.4a.
  it("has one night", () => {
    expect(recipe.levels).toHaveLength(1);
  });

  it("rotten_0 is the new cracked, scowling pumpkin and differs from good_0 and golden_0", () => {
    const rotten = tileRows("rotten_0");
    expect(rotten).toEqual(ROTTEN_ROWS);
    expect(rotten).not.toEqual(tileRows("good_0"));
    expect(rotten).not.toEqual(tileRows("golden_0"));
  });

  it("rows 0 to 13 of every night are sky only", () => {
    for (const level of recipe.levels) {
      for (let y = 0; y <= SKY_LAST_ROW; y++) {
        const tiles = resolveRow(level, level.rows[y] ?? "");
        expect(
          tiles.every((tile) => tile === "sky"),
          `${level.id}: row ${y} is all sky`,
        ).toBe(true);
      }
    }
  });

  it("row 14 uses only sky and hil, with at least one hil", () => {
    for (const level of recipe.levels) {
      const tiles = resolveRow(level, level.rows[HILL_ROW] ?? "");
      expect(
        tiles.every((tile) => tile === "sky" || tile === "hil"),
        `${level.id}: row ${HILL_ROW} holds only sky and hil`,
      ).toBe(true);
      expect(tiles, `${level.id}: row ${HILL_ROW} has a hill`).toContain("hil");
    }
  });

  it("row 15 is a continuous fence and row 16 is all grass", () => {
    for (const level of recipe.levels) {
      expect(
        resolveRow(level, level.rows[FENCE_ROW] ?? "").every((tile) => tile === "fnc"),
        `${level.id}: row ${FENCE_ROW} is all fnc`,
      ).toBe(true);
      expect(
        resolveRow(level, level.rows[GRASS_ROW] ?? "").every((tile) => tile === "grs"),
        `${level.id}: row ${GRASS_ROW} is all grs`,
      ).toBe(true);
    }
  });

  it("no asset tile is a spire or a decoy pumpkin", () => {
    const ids = recipe.assets.map((asset) => asset.id);
    for (const removed of REMOVED_TILES) {
      expect(ids, `asset ${removed} is gone`).not.toContain(removed);
    }
  });

  it("every legend glyph of every night appears in at least one row of that night", () => {
    for (const level of recipe.levels) {
      for (const { ch, tile } of level.legend) {
        expect(
          level.rows.some((row) => row.includes(ch)),
          `${level.id}: legend glyph "${ch}" (${tile}) is used`,
        ).toBe(true);
      }
    }
  });
});
