import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createAssetLibrary, libraryMenu } from "./asset-library";
import { legacyLibrary } from "./test-helpers/legacy-library";

// Spec: ai-edit-pipeline, task 1.4. Requirements 3.5, 3.6, 3.7 (design C4, "Asset_Library").
// Spec: arcade-shelf, task 2.1. Requirement 10.6 (design C4, runtime side): Tags on sprites and
// level tiles, and the new libraryMenu line format.
// Spec: arcade-shelf, task 5.1. The committed library now comes from assets/library (checked in
// library-build.test.ts). The seed-based checks below test legacyLibrary(), the fixture the genie
// tests use for the four frozen legacy seeds in templates/*.json.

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
const LEGACY = legacyLibrary();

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

describe("legacyLibrary() test helper", () => {
  it("gives every sprite and level tile an empty Tags list", () => {
    for (const sprite of LEGACY.sprites.values()) expect(sprite.tags).toEqual([]);
    for (const entry of LEGACY.levelTiles) expect(entry.tags).toEqual([]);
  });

  it("equals an in-memory rebuild from templates/*.json: tiles", () => {
    const want = expected();
    const got = [...LEGACY.tiles.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const wanted = [...want.tiles.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    expect(got).toEqual(wanted);
  });

  it("equals an in-memory rebuild: sprites", () => {
    const want = expected();
    const got = [...LEGACY.sprites.entries()]
      .map(([id, sprite]) => [id, { size: sprite.size, frames: sprite.frames }] as const)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const wanted = [...want.sprites.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    expect(got).toEqual(wanted);
  });

  it("equals an in-memory rebuild: level tiles with their solid flag", () => {
    const want = expected();
    const wanted = byKey([...want.levelTiles.entries()].map(([id, solid]) => ({ id, solid })));
    expect(byKey(LEGACY.levelTiles.map((entry) => ({ id: entry.id, solid: entry.solid })))).toEqual(
      wanted,
    );
  });

  it("equals an in-memory rebuild: tile order is the plain code-unit sort of the tile ids", () => {
    const want = [...expected().tiles.keys()].sort();
    expect([...LEGACY.tileOrder]).toEqual(want);
  });
});

describe("createAssetLibrary", () => {
  it("holds every tile asset of the four seeds as <templateId>.<assetId>", () => {
    let count = 0;
    for (const seed of SEEDS) {
      for (const asset of seed.assets) {
        if (asset.kind !== "tile") continue;
        count += 1;
        expect(LEGACY.tiles.get(`${seed.templateId}.${asset.id}`)).toEqual(asset.rows);
      }
    }
    expect(LEGACY.tiles.size).toBe(count);
    expect(LEGACY.tileOrder.length).toBe(count);
  });

  it("keeps tileOrder as a list of exactly the tile ids, with no repeats", () => {
    expect(new Set(LEGACY.tileOrder).size).toBe(LEGACY.tileOrder.length);
    expect([...LEGACY.tileOrder].sort()).toEqual([...LEGACY.tiles.keys()].sort());
  });

  it("stores every tile as 8 rows of 8 shade digits 0 to 3", () => {
    for (const rows of LEGACY.tiles.values()) {
      expect(rows).toHaveLength(8);
      for (const row of rows) expect(row).toMatch(/^[0-3]{8}$/);
    }
  });

  it("holds one sprite per seed art slot, with frames of library tile ids", () => {
    let count = 0;
    for (const seed of SEEDS) {
      for (const slot of seed.artSlots) {
        count += 1;
        const sprite = LEGACY.sprites.get(`${seed.templateId}.${slot.id}`);
        expect(sprite).toBeDefined();
        expect([8, 16]).toContain(sprite?.size);
        expect(sprite?.frames).toHaveLength(slot.frames.length);
        for (const frame of sprite?.frames ?? []) {
          for (const tile of frame) expect(LEGACY.tiles.has(tile)).toBe(true);
        }
      }
    }
    expect(LEGACY.sprites.size).toBe(count);
  });

  it("lists level tiles that exist in the tile table, with solid flags from the seeds", () => {
    for (const entry of LEGACY.levelTiles) expect(LEGACY.tiles.has(entry.id)).toBe(true);
    const solid = new Map(LEGACY.levelTiles.map((entry) => [entry.id, entry.solid]));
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

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const rows = (digit: string): string[] => Array.from({ length: 8 }, () => digit.repeat(8));

// A small raw library written by hand, in deliberately unsorted order.
const rawSmall = (): unknown => ({
  tiles: {
    "crypt.wall": rows("3"),
    "crypt.floor": rows("1"),
    "ghost.float.f0t0": rows("2"),
  },
  tileOrder: ["crypt.floor", "crypt.wall", "ghost.float.f0t0"],
  sprites: {
    "ghost.float": {
      size: 16,
      tags: ["ghost", "ghosts"],
      frames: [["ghost.float.f0t0", "ghost.float.f0t0", "ghost.float.f0t0", "ghost.float.f0t0"]],
    },
    "coin.spin": { size: 8, tags: [], frames: [["ghost.float.f0t0"]] },
  },
  levelTiles: [
    { id: "crypt.wall", solid: true, tags: ["crypt", "stone", "wall"] },
    { id: "crypt.floor", solid: false, tags: [] },
  ],
});

describe("Tags in createAssetLibrary", () => {
  it("accepts Tags and exposes them on sprites and level tiles", () => {
    const library = createAssetLibrary(rawSmall());
    expect(library.sprites.get("ghost.float")?.tags).toEqual(["ghost", "ghosts"]);
    expect(library.levelTiles.find((e) => e.id === "crypt.wall")?.tags).toEqual([
      "crypt",
      "stone",
      "wall",
    ]);
  });

  it("defaults missing Tags to an empty list, for sprites and level tiles", () => {
    const raw = {
      tiles: { "a.b": rows("0") },
      tileOrder: ["a.b"],
      sprites: { "a.spr": { size: 8, frames: [["a.b"]] } },
      levelTiles: [{ id: "a.b", solid: false }],
    };
    const library = createAssetLibrary(raw);
    expect(library.sprites.get("a.spr")?.tags).toEqual([]);
    expect(library.levelTiles[0]?.tags).toEqual([]);
  });

  it("gives every entry of the committed library a Tags list", () => {
    for (const sprite of LIBRARY.sprites.values()) expect(Array.isArray(sprite.tags)).toBe(true);
    for (const entry of LIBRARY.levelTiles) expect(Array.isArray(entry.tags)).toBe(true);
  });

  it("still rejects a key it does not know, on a sprite and on a level tile", () => {
    const withSprite = rawSmall() as { sprites: Record<string, Record<string, unknown>> };
    const coin = withSprite.sprites["coin.spin"];
    if (coin) coin.extra = 1;
    expect(() => createAssetLibrary(withSprite)).toThrow();
    const withTile = rawSmall() as { levelTiles: Record<string, unknown>[] };
    const wall = withTile.levelTiles[0];
    if (wall) wall.extra = 1;
    expect(() => createAssetLibrary(withTile)).toThrow();
  });

  it("rejects Tags that are not a list of strings", () => {
    const raw = rawSmall() as { sprites: Record<string, Record<string, unknown>> };
    const coin = raw.sprites["coin.spin"];
    if (coin) coin.tags = "coin";
    expect(() => createAssetLibrary(raw)).toThrow();
  });
});

describe("libraryMenu", () => {
  it("writes the exact line formats for a sprite and a solid tile", () => {
    const lines = libraryMenu(createAssetLibrary(rawSmall())).split("\n");
    expect(lines).toContain("ghost.float sprite 16 tags=ghost,ghosts");
    expect(lines).toContain("crypt.wall tile solid tags=crypt,stone,wall");
  });

  it("ends a line with no Tags in `tags=`, for sprites and for tiles", () => {
    const lines = libraryMenu(createAssetLibrary(rawSmall())).split("\n");
    expect(lines).toContain("coin.spin sprite 8 tags=");
    expect(lines).toContain("crypt.floor tile tags=");
  });

  it("lists sprites first, then tiles, each group sorted by id", () => {
    expect(libraryMenu(createAssetLibrary(rawSmall())).split("\n")).toEqual([
      "coin.spin sprite 8 tags=",
      "ghost.float sprite 16 tags=ghost,ghosts",
      "crypt.floor tile tags=",
      "crypt.wall tile solid tags=crypt,stone,wall",
    ]);
  });

  it("sorts ids by code unit, not by locale", () => {
    const raw = {
      tiles: { "a.b": rows("0") },
      tileOrder: ["a.b"],
      sprites: {
        "ghostly.x": { size: 8, tags: [], frames: [["a.b"]] },
        "ghost.ab": { size: 8, tags: [], frames: [["a.b"]] },
        "ghost.a_b": { size: 8, tags: [], frames: [["a.b"]] },
      },
      levelTiles: [],
    };
    const ids = libraryMenu(createAssetLibrary(raw))
      .split("\n")
      .map((line) => line.split(" ")[0] ?? "");
    expect(ids).toEqual(["ghost.a_b", "ghost.ab", "ghostly.x"]);
  });

  it("gives an empty text for an empty library", () => {
    const empty = createAssetLibrary({ tiles: {}, tileOrder: [], sprites: {}, levelTiles: [] });
    expect(libraryMenu(empty)).toBe("");
  });

  it("writes one line for every sprite and level tile of the committed library", () => {
    const lines = libraryMenu(LIBRARY).split("\n");
    expect(lines).toHaveLength(LIBRARY.sprites.size + LIBRARY.levelTiles.length);
    for (const [id, sprite] of LIBRARY.sprites) {
      expect(lines).toContain(`${id} sprite ${sprite.size} tags=${sprite.tags.join(",")}`);
    }
    for (const entry of LIBRARY.levelTiles) {
      expect(lines).toContain(
        `${entry.id} tile${entry.solid ? " solid" : ""} tags=${entry.tags.join(",")}`,
      );
    }
  });

  it("puts the sprites before the tiles and sorts each group, for the committed library", () => {
    const lines = libraryMenu(LIBRARY).split("\n");
    const spriteIds = [...LIBRARY.sprites.keys()].sort(cmp);
    const tileIds = LIBRARY.levelTiles.map((e) => e.id).sort(cmp);
    expect(lines.map((line) => line.split(" ")[0])).toEqual([...spriteIds, ...tileIds]);
  });

  it("keeps a hostile __proto__ key as an ordinary entry", () => {
    // JSON.parse makes "__proto__" an own key, as a hostile file would.
    const raw = JSON.parse(
      `{"tiles":{"__proto__":${JSON.stringify(rows("1"))}},"tileOrder":["__proto__"],` +
        `"sprites":{"__proto__":{"size":8,"tags":["ghost"],"frames":[["__proto__"]]}},` +
        `"levelTiles":[{"id":"__proto__","solid":true,"tags":["wall"]}]}`,
    );
    const library = createAssetLibrary(raw);
    expect(library.tiles.has("__proto__")).toBe(true);
    expect(library.sprites.has("__proto__")).toBe(true);
    expect(libraryMenu(library).split("\n")).toEqual([
      "__proto__ sprite 8 tags=ghost",
      "__proto__ tile solid tags=wall",
    ]);
  });

  it("gives equal output for equal input", () => {
    expect(libraryMenu(LIBRARY)).toBe(libraryMenu(LIBRARY));
    expect(libraryMenu(createAssetLibrary(rawSmall()))).toBe(
      libraryMenu(createAssetLibrary(rawSmall())),
    );
  });
});
