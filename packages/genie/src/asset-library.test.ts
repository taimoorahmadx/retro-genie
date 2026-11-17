import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createAssetLibrary, libraryMenu } from "./asset-library";

// Spec: ai-edit-pipeline, task 1.4. Requirements 3.5, 3.6, 3.7 (design C4, "Asset_Library").
// The committed generated/asset-library.json must equal what the build step would produce from
// templates/*.json. The tests rebuild the expected library on their own from the seed files and
// compare through the AssetLibrary interface, so the raw JSON layout stays the implementer's choice.

const TEMPLATE_FILES = [
  "cat-pizza-race",
  "crypt-crawler",
  "falling-pumpkins",
  "haunted-forest-runner",
] as const;

interface SeedAsset {
  id: string;
  kind: string;
  rows: string[];
}
interface SeedLevel {
  legend: { ch: string; tile: string }[];
  solidTiles: string[];
}
interface Seed {
  templateId: string;
  assets: SeedAsset[];
  artSlots: { id: string; frames: string[][] }[];
  levels: SeedLevel[];
}

const fromHere = (relative: string): URL => new URL(relative, import.meta.url);
const loadSeed = (name: string): Seed =>
  JSON.parse(readFileSync(fileURLToPath(fromHere(`../../../templates/${name}.json`)), "utf8"));
const SEEDS: readonly Seed[] = TEMPLATE_FILES.map(loadSeed);

const COMMITTED_PATH = fileURLToPath(fromHere("../generated/asset-library.json"));
const loadCommitted = (): unknown => JSON.parse(readFileSync(COMMITTED_PATH, "utf8"));
const LIBRARY = createAssetLibrary(loadCommitted());

const byKey = <T extends { id: string }>(list: readonly T[]): T[] =>
  [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

// The library the build step should produce, written without any code of the library itself.
const expected = () => {
  const tiles = new Map<string, string[]>();
  const sprites = new Map<string, { size: number; frames: string[][] }>();
  const levelTiles = new Map<string, boolean>();
  for (const seed of SEEDS) {
    for (const asset of seed.assets) {
      if (asset.kind === "tile") tiles.set(`${seed.templateId}.${asset.id}`, asset.rows);
    }
    for (const slot of seed.artSlots) {
      const frames = slot.frames.map((frame) => frame.map((tile) => `${seed.templateId}.${tile}`));
      const tilesPerFrame = slot.frames[0]?.length ?? 0;
      sprites.set(`${seed.templateId}.${slot.id}`, { size: tilesPerFrame === 4 ? 16 : 8, frames });
    }
    for (const level of seed.levels) {
      for (const entry of level.legend) {
        const id = `${seed.templateId}.${entry.tile}`;
        levelTiles.set(id, (levelTiles.get(id) ?? false) || level.solidTiles.includes(entry.tile));
      }
    }
  }
  return { tiles, sprites, levelTiles };
};

describe("committed generated/asset-library.json", () => {
  it("exists, is JSON, and createAssetLibrary accepts it", () => {
    expect(() => createAssetLibrary(loadCommitted())).not.toThrow();
  });

  it("equals an in-memory rebuild from templates/*.json: tiles", () => {
    const want = expected();
    const got = [...LIBRARY.tiles.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const wanted = [...want.tiles.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    expect(got).toEqual(wanted);
  });

  it("equals an in-memory rebuild: sprites", () => {
    const want = expected();
    const got = [...LIBRARY.sprites.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const wanted = [...want.sprites.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    expect(got).toEqual(wanted);
  });

  it("equals an in-memory rebuild: level tiles with their solid flag", () => {
    const want = expected();
    const wanted = byKey([...want.levelTiles.entries()].map(([id, solid]) => ({ id, solid })));
    expect(
      byKey(LIBRARY.levelTiles.map((entry) => ({ id: entry.id, solid: entry.solid }))),
    ).toEqual(wanted);
  });

  it("equals an in-memory rebuild: tile order is the plain code-unit sort of the tile ids", () => {
    const want = [...expected().tiles.keys()].sort();
    expect([...LIBRARY.tileOrder]).toEqual(want);
  });
});

describe("createAssetLibrary", () => {
  it("holds every tile asset of the four seeds as <templateId>.<assetId>", () => {
    let count = 0;
    for (const seed of SEEDS) {
      for (const asset of seed.assets) {
        if (asset.kind !== "tile") continue;
        count += 1;
        expect(LIBRARY.tiles.get(`${seed.templateId}.${asset.id}`)).toEqual(asset.rows);
      }
    }
    expect(LIBRARY.tiles.size).toBe(count);
    expect(LIBRARY.tileOrder.length).toBe(count);
  });

  it("keeps tileOrder as a list of exactly the tile ids, with no repeats", () => {
    expect(new Set(LIBRARY.tileOrder).size).toBe(LIBRARY.tileOrder.length);
    expect([...LIBRARY.tileOrder].sort()).toEqual([...LIBRARY.tiles.keys()].sort());
  });

  it("stores every tile as 8 rows of 8 shade digits 0 to 3", () => {
    for (const rows of LIBRARY.tiles.values()) {
      expect(rows).toHaveLength(8);
      for (const row of rows) expect(row).toMatch(/^[0-3]{8}$/);
    }
  });

  it("holds one sprite per seed art slot, with frames of library tile ids", () => {
    let count = 0;
    for (const seed of SEEDS) {
      for (const slot of seed.artSlots) {
        count += 1;
        const sprite = LIBRARY.sprites.get(`${seed.templateId}.${slot.id}`);
        expect(sprite).toBeDefined();
        expect([8, 16]).toContain(sprite?.size);
        expect(sprite?.frames).toHaveLength(slot.frames.length);
        for (const frame of sprite?.frames ?? []) {
          for (const tile of frame) expect(LIBRARY.tiles.has(tile)).toBe(true);
        }
      }
    }
    expect(LIBRARY.sprites.size).toBe(count);
  });

  it("lists level tiles that exist in the tile table, with solid flags from the seeds", () => {
    for (const entry of LIBRARY.levelTiles) expect(LIBRARY.tiles.has(entry.id)).toBe(true);
    const solid = new Map(LIBRARY.levelTiles.map((entry) => [entry.id, entry.solid]));
    expect(solid.get("cat-pizza-race.wall_tile")).toBe(true);
    expect(solid.get("cat-pizza-race.floor_tile")).toBe(false);
    expect(solid.get("haunted-forest-runner.ground_top")).toBe(true);
    expect(solid.get("haunted-forest-runner.sky_tile")).toBe(false);
  });

  it("gives equal output for the same raw input", () => {
    const a = createAssetLibrary(loadCommitted());
    const b = createAssetLibrary(loadCommitted());
    expect([...a.tiles.entries()]).toEqual([...b.tiles.entries()]);
    expect([...a.tileOrder]).toEqual([...b.tileOrder]);
    expect([...a.sprites.entries()]).toEqual([...b.sprites.entries()]);
    expect([...a.levelTiles]).toEqual([...b.levelTiles]);
  });

  it("does not change its raw input", () => {
    const raw = loadCommitted();
    const before = JSON.stringify(raw);
    createAssetLibrary(raw);
    expect(JSON.stringify(raw)).toBe(before);
  });
});

describe("libraryMenu", () => {
  it("names every sprite with its size, one line per entry", () => {
    const menu = libraryMenu(LIBRARY);
    expect(typeof menu).toBe("string");
    const lines = menu.split("\n");
    for (const [id, sprite] of LIBRARY.sprites) {
      expect(lines).toContain(`${id} sprite ${sprite.size}`);
    }
  });

  it("names every level tile id", () => {
    const menu = libraryMenu(LIBRARY);
    for (const entry of LIBRARY.levelTiles) expect(menu).toContain(entry.id);
  });

  it("gives equal output for equal input", () => {
    expect(libraryMenu(LIBRARY)).toBe(libraryMenu(LIBRARY));
  });
});
