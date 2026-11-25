import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { createAssetLibrary } from "./asset-library";
import { buildAssetLibrary, type LibraryBuildErrorCode, type LibrarySource } from "./library-build";
import { isTag } from "./tags";
import { LEGACY_TEMPLATE_IDS } from "./test-helpers/legacy-library";

// Spec: arcade-shelf, task 2.1. Requirements 10.3, 10.4, 10.5 (design C4, Library_Builder).
// Every case runs on in-memory sources. The builder reads no file.

type Json = Record<string, unknown>;

// 8 rows of 8 shade digits 0 to 3. The seed makes tiles differ, so a mix-up of tiles shows.
const tileRows = (seed: number): string[] =>
  Array.from({ length: 8 }, (_, r) =>
    Array.from({ length: 8 }, (_, c) => String((seed + r + c) % 4)).join(""),
  );

const sprite = (id: string, size: 8 | 16, tags: string[], frames: string[][][]): Json => ({
  id,
  kind: "sprite",
  size,
  tags,
  frames,
});

const oneFrame = (tiles: number, seed = 0): string[][] =>
  Array.from({ length: tiles }, (_, t) => tileRows(seed + t));

const spriteFile = (path: string, entries: Json[]): LibrarySource => ({
  path,
  text: JSON.stringify({ entries }),
});

const tileset = (id: string, tags: string[], tiles: Json[]): Json => ({
  id,
  kind: "tileset",
  tags,
  tiles,
});

const tilesetFile = (path: string, entry: Json): LibrarySource => ({
  path,
  text: JSON.stringify(entry),
});

const GHOST = sprite("ghost.float", 16, ["ghosts", "ghost"], [oneFrame(4, 0), oneFrame(4, 1)]);
const COIN = sprite("coin.spin", 8, ["coin"], [oneFrame(1, 2)]);
const CRYPT = tileset(
  "crypt",
  ["stone", "crypt"],
  [
    { name: "floor", solid: false, rows: tileRows(1) },
    { name: "wall", solid: true, tags: ["wall", "stone"], rows: tileRows(2) },
  ],
);
const FOREST = tileset(
  "forest",
  ["forest"],
  [{ name: "grass_top", solid: true, tags: ["grass"], rows: tileRows(3) }],
);

const GOOD: LibrarySource[] = [
  spriteFile("sprites/ghost.json", [GHOST]),
  spriteFile("sprites/pickups.json", [COIN]),
  tilesetFile("tilesets/crypt.json", CRYPT),
  tilesetFile("tilesets/forest.json", FOREST),
];

const build = (sources: readonly LibrarySource[]) => buildAssetLibrary(sources);

interface BuiltJson {
  tiles: Record<string, string[]>;
  tileOrder: string[];
  sprites: Record<string, { size: number; tags: string[]; frames: string[][] }>;
  levelTiles: { id: string; solid: boolean; tags: string[] }[];
}

const built = (sources: readonly LibrarySource[]): { text: string; json: BuiltJson } => {
  const result = build(sources);
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result.error)}`);
  return { text: result.value, json: JSON.parse(result.value) };
};

const expectErrors = (
  sources: readonly LibrarySource[],
  code: LibraryBuildErrorCode,
  path: string,
  entryId: unknown,
): void => {
  const result = build(sources);
  expect(result.ok).toBe(false);
  if (result.ok) return;
  // No output text at all on an error, so the script cannot write a half result.
  expect("value" in result).toBe(false);
  expect(result.error.length).toBeGreaterThan(0);
  expect(result.error).toContainEqual(expect.objectContaining({ path, entryId, code }));
};

describe("buildAssetLibrary: success output", () => {
  it("returns ok with text that is JSON in the generated-file shape", () => {
    const { json } = built(GOOD);
    expect(Object.keys(json)).toEqual(["levelTiles", "sprites", "tileOrder", "tiles"]);
  });

  it("names sprite tiles <spriteId>.f<frame>t<tile> and keeps their rows", () => {
    const { json } = built(GOOD);
    expect(json.tiles["ghost.float.f0t0"]).toEqual(tileRows(0));
    expect(json.tiles["ghost.float.f0t3"]).toEqual(tileRows(3));
    expect(json.tiles["ghost.float.f1t0"]).toEqual(tileRows(1));
    expect(json.tiles["ghost.float.f1t2"]).toEqual(tileRows(3));
    expect(json.tiles["coin.spin.f0t0"]).toEqual(tileRows(2));
  });

  it("lists each sprite with size, sorted Tags, and its frames of tile ids", () => {
    const { json } = built(GOOD);
    expect(json.sprites["ghost.float"]).toEqual({
      size: 16,
      tags: ["ghost", "ghosts"],
      frames: [
        ["ghost.float.f0t0", "ghost.float.f0t1", "ghost.float.f0t2", "ghost.float.f0t3"],
        ["ghost.float.f1t0", "ghost.float.f1t1", "ghost.float.f1t2", "ghost.float.f1t3"],
      ],
    });
    expect(json.sprites["coin.spin"]).toEqual({
      size: 8,
      tags: ["coin"],
      frames: [["coin.spin.f0t0"]],
    });
  });

  it("names tile-set tiles <setId>.<name> with solid and rows", () => {
    const { json } = built(GOOD);
    expect(json.tiles["crypt.floor"]).toEqual(tileRows(1));
    expect(json.tiles["crypt.wall"]).toEqual(tileRows(2));
    expect(json.tiles["forest.grass_top"]).toEqual(tileRows(3));
  });

  it("gives each tile the sorted union of its set Tags and its own Tags", () => {
    const { json } = built(GOOD);
    const byId = new Map<string, { solid: boolean; tags: string[] }>(
      json.levelTiles.map((e) => [e.id, e]),
    );
    expect(byId.get("crypt.floor")).toEqual({
      id: "crypt.floor",
      solid: false,
      tags: ["crypt", "stone"],
    });
    // "stone" is in both lists and appears once.
    expect(byId.get("crypt.wall")).toEqual({
      id: "crypt.wall",
      solid: true,
      tags: ["crypt", "stone", "wall"],
    });
    expect(byId.get("forest.grass_top")).toEqual({
      id: "forest.grass_top",
      solid: true,
      tags: ["forest", "grass"],
    });
  });

  it("puts only tile-set tiles in levelTiles, sorted by id", () => {
    const { json } = built(GOOD);
    expect(json.levelTiles.map((e) => e.id)).toEqual([
      "crypt.floor",
      "crypt.wall",
      "forest.grass_top",
    ]);
  });

  it("sorts tileOrder by id and includes the tiles of sprites and tile sets", () => {
    const { json } = built(GOOD);
    const all = [
      "coin.spin.f0t0",
      "crypt.floor",
      "crypt.wall",
      "forest.grass_top",
      "ghost.float.f0t0",
      "ghost.float.f0t1",
      "ghost.float.f0t2",
      "ghost.float.f0t3",
      "ghost.float.f1t0",
      "ghost.float.f1t1",
      "ghost.float.f1t2",
      "ghost.float.f1t3",
    ];
    expect(json.tileOrder).toEqual([...all].sort());
    expect(Object.keys(json.tiles).sort()).toEqual([...all].sort());
  });

  it("puts Tags on every sprite and every level tile", () => {
    const { json } = built(GOOD);
    for (const entry of Object.values(json.sprites)) {
      expect(entry.tags.length).toBeGreaterThanOrEqual(1);
    }
    for (const entry of json.levelTiles) {
      expect(entry.tags.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("produces text that createAssetLibrary accepts and that keeps the Tags", () => {
    const { json } = built(GOOD);
    const library = createAssetLibrary(json);
    expect(library.sprites.get("ghost.float")?.tags).toEqual(["ghost", "ghosts"]);
    expect(library.levelTiles.find((e) => e.id === "crypt.wall")?.tags).toEqual([
      "crypt",
      "stone",
      "wall",
    ]);
    for (const id of library.tileOrder) expect(library.tiles.has(id)).toBe(true);
  });

  it("builds an empty library from no sources", () => {
    const { json } = built([]);
    expect(json).toEqual({ levelTiles: [], sprites: {}, tileOrder: [], tiles: {} });
  });
});

describe("buildAssetLibrary: byte stability (R10.5)", () => {
  const sortedKeysEverywhere = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) sortedKeysEverywhere(item);
    } else if (value !== null && typeof value === "object") {
      const keys = Object.keys(value);
      expect(keys).toEqual([...keys].sort());
      for (const item of Object.values(value)) sortedKeysEverywhere(item);
    }
  };

  it("writes JSON.stringify(value, null, 2) plus one newline", () => {
    const { text, json } = built(GOOD);
    expect(text).toBe(`${JSON.stringify(json, null, 2)}\n`);
    expect(text.endsWith("}\n")).toBe(true);
  });

  it("sorts the keys of every object", () => {
    sortedKeysEverywhere(built(GOOD).json);
  });

  it("gives byte-equal text for two builds of the same sources", () => {
    expect(built(GOOD).text).toBe(built(GOOD).text);
  });

  it("gives the same bytes for a shuffled source order", () => {
    const reversed = [...GOOD].reverse();
    const rotated = [GOOD[2], GOOD[0], GOOD[3], GOOD[1]] as LibrarySource[];
    const base = built(GOOD).text;
    expect(built(reversed).text).toBe(base);
    expect(built(rotated).text).toBe(base);
  });

  it("gives the same bytes when the entries inside a file change order", () => {
    const a = [spriteFile("sprites/all.json", [GHOST, COIN]), ...GOOD.slice(2)];
    const b = [spriteFile("sprites/all.json", [COIN, GHOST]), ...GOOD.slice(2)];
    expect(built(a).text).toBe(built(b).text);
  });

  it("gives the same bytes when the Tags of an entry change order", () => {
    const flipped = sprite(
      "ghost.float",
      16,
      ["ghost", "ghosts"],
      [oneFrame(4, 0), oneFrame(4, 1)],
    );
    const a = [spriteFile("sprites/ghost.json", [GHOST]), ...GOOD.slice(1)];
    const b = [spriteFile("sprites/ghost.json", [flipped]), ...GOOD.slice(1)];
    expect(built(a).text).toBe(built(b).text);
  });

  it("does not change its sources", () => {
    const before = JSON.stringify(GOOD);
    build(GOOD);
    expect(JSON.stringify(GOOD)).toBe(before);
  });
});

describe("buildAssetLibrary: errors name the path and the entry id", () => {
  it("bad_json: text that is not JSON, with no entry id", () => {
    expectErrors(
      [{ path: "sprites/broken.json", text: "{ not json" }],
      "bad_json",
      "sprites/broken.json",
      null,
    );
  });

  it("bad_entry: a sprite with a size that is not 8 or 16", () => {
    const entry = sprite("ghost.float", 8, ["ghost"], [oneFrame(1)]);
    entry.size = 12;
    expectErrors(
      [spriteFile("sprites/ghost.json", [entry])],
      "bad_entry",
      "sprites/ghost.json",
      "ghost.float",
    );
  });

  it("bad_entry: a sprite with an id that is not <group>.<name>", () => {
    expectErrors(
      [spriteFile("sprites/ghost.json", [sprite("Ghost", 8, ["ghost"], [oneFrame(1)])])],
      "bad_entry",
      "sprites/ghost.json",
      "Ghost",
    );
  });

  it("bad_entry: a sprite file whose entries is not a list", () => {
    expectErrors(
      [{ path: "sprites/ghost.json", text: JSON.stringify({ entries: 5 }) }],
      "bad_entry",
      "sprites/ghost.json",
      null,
    );
  });

  it("duplicate_id: two sprites with the same id in different files", () => {
    const other = sprite("ghost.float", 8, ["ghost"], [oneFrame(1)]);
    const result = build([
      spriteFile("sprites/a.json", [GHOST]),
      spriteFile("sprites/b.json", [other]),
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect("value" in result).toBe(false);
    const dup = result.error.filter((e) => e.code === "duplicate_id");
    expect(dup.length).toBeGreaterThan(0);
    for (const e of dup) {
      expect(e.entryId).toBe("ghost.float");
      expect(["sprites/a.json", "sprites/b.json"]).toContain(e.path);
    }
  });

  it("duplicate_id: two sprites with the same id in one file", () => {
    const result = build([spriteFile("sprites/a.json", [COIN, COIN])]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContainEqual(
      expect.objectContaining({
        path: "sprites/a.json",
        entryId: "coin.spin",
        code: "duplicate_id",
      }),
    );
  });

  it("bad_tag: a sprite Tag that is not in the vocabulary", () => {
    expectErrors(
      [spriteFile("sprites/a.json", [sprite("coin.spin", 8, ["coin", "banana"], [oneFrame(1)])])],
      "bad_tag",
      "sprites/a.json",
      "coin.spin",
    );
  });

  it("bad_tag: a tile Tag that is not in the vocabulary", () => {
    const set = tileset(
      "crypt",
      ["crypt"],
      [{ name: "floor", solid: false, tags: ["Banana"], rows: tileRows(0) }],
    );
    const result = build([tilesetFile("tilesets/crypt.json", set)]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContainEqual(
      expect.objectContaining({
        path: "tilesets/crypt.json",
        code: "bad_tag",
        entryId: expect.stringMatching(/^crypt(\.floor)?$/),
      }),
    );
  });

  it("tag_count: a sprite with no Tags", () => {
    expectErrors(
      [spriteFile("sprites/a.json", [sprite("coin.spin", 8, [], [oneFrame(1)])])],
      "tag_count",
      "sprites/a.json",
      "coin.spin",
    );
  });

  it("tag_count: a sprite with 9 Tags, while 8 Tags are fine", () => {
    const nine = ["bat", "cat", "coin", "door", "exit", "fall", "gap", "hero", "key"];
    expectErrors(
      [spriteFile("sprites/a.json", [sprite("coin.spin", 8, nine, [oneFrame(1)])])],
      "tag_count",
      "sprites/a.json",
      "coin.spin",
    );
    const ok = build([
      spriteFile("sprites/a.json", [sprite("coin.spin", 8, nine.slice(0, 8), [oneFrame(1)])]),
    ]);
    expect(ok.ok).toBe(true);
  });

  it("tag_count: a tile whose set Tags plus own Tags make 9, while 8 after merging is fine", () => {
    const setTags = ["crypt", "stone", "wall", "door", "key"];
    const nine = tileset("crypt", setTags, [
      { name: "floor", solid: false, tags: ["tree", "moon", "exit", "fall"], rows: tileRows(0) },
    ]);
    const result = build([tilesetFile("tilesets/crypt.json", nine)]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContainEqual(
        expect.objectContaining({
          path: "tilesets/crypt.json",
          code: "tag_count",
          entryId: expect.stringMatching(/^crypt(\.floor)?$/),
        }),
      );
    }
    // "crypt" is in both lists, so the union is 5 + 3 = 8.
    const eight = tileset("crypt", setTags, [
      { name: "floor", solid: false, tags: ["crypt", "tree", "moon", "exit"], rows: tileRows(0) },
    ]);
    const ok = build([tilesetFile("tilesets/crypt.json", eight)]);
    expect(ok.ok).toBe(true);
  });

  it("bad_row: a row with 7 digits", () => {
    const rows = tileRows(0);
    rows[3] = "0123012";
    expectErrors(
      [spriteFile("sprites/a.json", [sprite("coin.spin", 8, ["coin"], [[rows]])])],
      "bad_row",
      "sprites/a.json",
      "coin.spin",
    );
  });

  it("bad_row: a row with the digit 4", () => {
    const rows = tileRows(0);
    rows[0] = "01230124";
    expectErrors(
      [spriteFile("sprites/a.json", [sprite("coin.spin", 8, ["coin"], [[rows]])])],
      "bad_row",
      "sprites/a.json",
      "coin.spin",
    );
  });

  it("bad_row: a tile-set tile with 7 rows", () => {
    const set = tileset(
      "crypt",
      ["crypt"],
      [{ name: "floor", solid: false, rows: tileRows(0).slice(0, 7) }],
    );
    const result = build([tilesetFile("tilesets/crypt.json", set)]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContainEqual(
      expect.objectContaining({
        path: "tilesets/crypt.json",
        code: "bad_row",
        entryId: expect.stringMatching(/^crypt(\.floor)?$/),
      }),
    );
  });

  it("too_many_frames: one frame above the frame limit, while the limit itself is fine", () => {
    const frames = (n: number): string[][][] => Array.from({ length: n }, (_, i) => oneFrame(1, i));
    expectErrors(
      [
        spriteFile("sprites/a.json", [
          sprite("coin.spin", 8, ["coin"], frames(SCHEMA_LIMITS.artFramesMax + 1)),
        ]),
      ],
      "too_many_frames",
      "sprites/a.json",
      "coin.spin",
    );
    const ok = build([
      spriteFile("sprites/a.json", [
        sprite("coin.spin", 8, ["coin"], frames(SCHEMA_LIMITS.artFramesMax)),
      ]),
    ]);
    expect(ok.ok).toBe(true);
  });

  it("bad_frame_size: a size 8 sprite with a 4-tile frame", () => {
    expectErrors(
      [spriteFile("sprites/a.json", [sprite("coin.spin", 8, ["coin"], [oneFrame(4)])])],
      "bad_frame_size",
      "sprites/a.json",
      "coin.spin",
    );
  });

  it("bad_frame_size: a size 16 sprite with a 1-tile frame", () => {
    expectErrors(
      [spriteFile("sprites/a.json", [sprite("ghost.float", 16, ["ghost"], [oneFrame(1)])])],
      "bad_frame_size",
      "sprites/a.json",
      "ghost.float",
    );
  });

  // 10,000 unique ids from letters only, so no id rule about digits can interfere.
  const manySprites = (count: number): Json[] =>
    Array.from({ length: count }, (_, i) => {
      const name = String(i)
        .padStart(5, "0")
        .replace(/\d/g, (d) => String.fromCharCode(97 + Number(d)));
      return sprite(`lot.s${name}`, 8, ["coin"], [oneFrame(1, i)]);
    });

  it("tile_order_overflow: 10,000 tiles fail, while 9,999 tiles are fine", () => {
    const over = build([spriteFile("sprites/lot.json", manySprites(10_000))]);
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect("value" in over).toBe(false);
      const hit = over.error.filter((e) => e.code === "tile_order_overflow");
      expect(hit.length).toBeGreaterThan(0);
      for (const e of hit) expect(e.path).toBeTypeOf("string");
    }
    const under = build([spriteFile("sprites/lot.json", manySprites(9_999))]);
    expect(under.ok).toBe(true);
  });

  it("returns every error found, from several sources", () => {
    const result = build([
      { path: "sprites/broken.json", text: "nope" },
      spriteFile("sprites/tags.json", [sprite("coin.spin", 8, ["banana"], [oneFrame(1)])]),
      spriteFile("sprites/size.json", [sprite("ghost.float", 16, ["ghost"], [oneFrame(1)])]),
      tilesetFile("tilesets/forest.json", FOREST),
    ]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect("value" in result).toBe(false);
    expect(result.error).toContainEqual(
      expect.objectContaining({ path: "sprites/broken.json", code: "bad_json" }),
    );
    expect(result.error).toContainEqual(
      expect.objectContaining({ path: "sprites/tags.json", entryId: "coin.spin", code: "bad_tag" }),
    );
    expect(result.error).toContainEqual(
      expect.objectContaining({
        path: "sprites/size.json",
        entryId: "ghost.float",
        code: "bad_frame_size",
      }),
    );
  });

  it("gives the same errors in the same order for the same sources", () => {
    const sources = [
      { path: "sprites/broken.json", text: "nope" },
      spriteFile("sprites/tags.json", [sprite("coin.spin", 8, ["banana"], [oneFrame(1)])]),
    ];
    expect(build(sources)).toEqual(build(sources));
  });
});

// Spec: arcade-shelf, task 5.1. Requirements 10.1 to 10.5, 8.4 (design C4, "Wave 1 slice").
// These cases read the real assets/library folder and the committed generated file.
const fromHere = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const LIBRARY_DIR = fromHere("../../../assets/library");
const COMMITTED_PATH = fromHere("../generated/asset-library.json");

// Every *.json file one level below assets/library, named relative to it, in sorted order.
const readRealSources = (): LibrarySource[] => {
  const sources: LibrarySource[] = [];
  for (const group of readdirSync(LIBRARY_DIR, { withFileTypes: true })) {
    if (!group.isDirectory()) continue;
    for (const file of readdirSync(`${LIBRARY_DIR}/${group.name}`)) {
      if (!file.endsWith(".json")) continue;
      const path = `${group.name}/${file}`;
      sources.push({ path, text: readFileSync(`${LIBRARY_DIR}/${path}`, "utf8") });
    }
  }
  return sources.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
};
const REAL = readRealSources();
const entriesOf = (path: string): Json[] => {
  const source = REAL.find((s) => s.path === path);
  if (source === undefined) throw new Error(`missing ${path}`);
  return (JSON.parse(source.text) as { entries: Json[] }).entries;
};

const ALL_SETS = [
  "candy",
  "castle",
  "city",
  "crypt",
  "desert",
  "forest",
  "graveyard",
  "lava",
  "night_sky",
  "ocean",
  "snow",
  "space",
  "swamp",
];
describe("the real Asset_Library in assets/library", () => {
  it("has sprite files, the thirteen tile set files, and the two sound files", () => {
    const paths = REAL.map((s) => s.path);
    expect(paths.filter((p) => p.startsWith("sprites/")).length).toBeGreaterThanOrEqual(1);
    expect(paths.filter((p) => p.startsWith("tilesets/")).sort()).toEqual(
      ALL_SETS.map((id) => `tilesets/${id}.json`),
    );
    expect(paths).toContain("sounds/sfx.json");
    expect(paths).toContain("sounds/music.json");
  });

  it("builds without errors, and each error would name its path and entry", () => {
    const result = build(REAL);
    if (!result.ok) {
      throw new Error(
        result.error.map((e) => `${e.path}: ${e.entryId ?? "-"}: ${e.code}`).join("\n"),
      );
    }
    expect(result.ok).toBe(true);
  });

  it("is the only input: the committed file equals a fresh build, byte for byte (R10.5)", () => {
    const fresh = build(REAL);
    expect(fresh.ok).toBe(true);
    if (!fresh.ok) return;
    expect(readFileSync(COMMITTED_PATH, "utf8")).toBe(fresh.value);
  });

  it("builds the same bytes from a reversed file order", () => {
    const a = build(REAL);
    const b = build([...REAL].reverse());
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(b.value).toBe(a.value);
  });

  it("holds 24 to 600 sprites and exactly 13 tile sets (R10.2, phase 3)", () => {
    const committed = JSON.parse(readFileSync(COMMITTED_PATH, "utf8")) as BuiltJson;
    const spriteCount = Object.keys(committed.sprites).length;
    expect(spriteCount).toBeGreaterThanOrEqual(24);
    expect(spriteCount).toBeLessThanOrEqual(600);
    const tileSetIds = REAL.filter((s) => s.path.startsWith("tilesets/")).map(
      (s) => (JSON.parse(s.text) as { id: string }).id,
    );
    expect([...tileSetIds].sort()).toEqual(ALL_SETS);
    const setPrefixes = new Set(committed.levelTiles.map((entry) => entry.id.split(".")[0]));
    expect([...setPrefixes].sort()).toEqual(ALL_SETS);
  });

  it("gives every sprite and every level tile 1 to 8 Tags (R10.1)", () => {
    const committed = JSON.parse(readFileSync(COMMITTED_PATH, "utf8")) as BuiltJson;
    for (const [id, sprite] of Object.entries(committed.sprites)) {
      expect(sprite.tags.length, id).toBeGreaterThanOrEqual(1);
      expect(sprite.tags.length, id).toBeLessThanOrEqual(8);
    }
    for (const tile of committed.levelTiles) {
      expect(tile.tags.length, tile.id).toBeGreaterThanOrEqual(1);
      expect(tile.tags.length, tile.id).toBeLessThanOrEqual(8);
    }
  });

  it("makes a committed file that createAssetLibrary accepts, with every tile id in tileOrder", () => {
    const library = createAssetLibrary(JSON.parse(readFileSync(COMMITTED_PATH, "utf8")));
    expect(library.tileOrder.length).toBeLessThanOrEqual(9999);
    for (const sprite of library.sprites.values()) {
      for (const frame of sprite.frames)
        for (const tile of frame) expect(library.tiles.has(tile)).toBe(true);
    }
    for (const entry of library.levelTiles) expect(library.tiles.has(entry.id)).toBe(true);
  });

  it("names sprite ids <group>.<name> in snake_case", () => {
    const committed = JSON.parse(readFileSync(COMMITTED_PATH, "utf8")) as BuiltJson;
    for (const id of Object.keys(committed.sprites)) {
      expect(id).toMatch(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/);
    }
  });

  it("uses no id that starts with a legacy template id (R8.4)", () => {
    const committed = JSON.parse(readFileSync(COMMITTED_PATH, "utf8")) as BuiltJson;
    const ids = [
      ...Object.keys(committed.tiles),
      ...committed.tileOrder,
      ...Object.keys(committed.sprites),
      ...committed.levelTiles.map((entry) => entry.id),
    ];
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      for (const legacy of LEGACY_TEMPLATE_IDS) expect(id.startsWith(legacy), id).toBe(false);
    }
  });

  it("keeps the sound entries: sfx and music ids are unique, tagged 1 to 8 Tags from the vocabulary", () => {
    const sfx = entriesOf("sounds/sfx.json");
    const music = entriesOf("sounds/music.json");
    expect(sfx.length).toBeGreaterThanOrEqual(1);
    expect(music.length).toBeGreaterThanOrEqual(1);
    const ids: string[] = [];
    for (const [kind, list] of [
      ["sfx", sfx],
      ["music", music],
    ] as const) {
      for (const entry of list) {
        expect(entry.kind).toBe(kind);
        expect(entry.id).toMatch(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/);
        const tags = entry.tags as string[];
        expect(tags.length, String(entry.id)).toBeGreaterThanOrEqual(1);
        expect(tags.length, String(entry.id)).toBeLessThanOrEqual(8);
        for (const tag of tags) expect(isTag(tag), `${entry.id}: ${tag}`).toBe(true);
        ids.push(String(entry.id));
      }
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  // @retrogenie/genie does not depend on @retrogenie/console and the schema package does not
  // re-export its LIMITS, so these mirror packages/console/src/limits.ts (and CELL_HOLD and
  // CELL_REST from audio/types.ts) as literals. The recipe schema checks the same bounds.
  const SOUND_LIMITS = {
    pitchMax: 2047,
    musicRowsMax: 64,
    rowFramesMax: 60,
    sfxStepsMax: 32,
    sfxStepFramesMax: 255,
    volumeMax: 15,
    envelopePeriodMax: 15,
    sweepPeriodMax: 15,
    sweepDeltaMax: 64,
    waveSamples: 32,
    waveLevels: 16,
  } as const;
  const CELL_HOLD = -1;
  const CELL_REST = -2;

  const inInt = (value: unknown, min: number, max: number): boolean =>
    typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

  // Returns what is wrong with an instrument, so one failure names the entry and the field.
  const instrumentProblems = (id: string, raw: unknown): string[] => {
    const problems: string[] = [];
    const ins = raw as {
      volume?: unknown;
      envelope?: { dir?: unknown; period?: unknown };
      duty?: unknown;
      wave?: unknown;
      noiseMode?: unknown;
      sweep?: { delta?: unknown; period?: unknown };
    } | null;
    if (ins === null || typeof ins !== "object") return [`${id}: instrument is missing`];
    if (!inInt(ins.volume, 0, SOUND_LIMITS.volumeMax)) problems.push(`${id}: volume ${ins.volume}`);
    if (![-1, 0, 1].includes(ins.envelope?.dir as number)) problems.push(`${id}: envelope.dir`);
    if (!inInt(ins.envelope?.period, 0, SOUND_LIMITS.envelopePeriodMax))
      problems.push(`${id}: envelope.period ${ins.envelope?.period}`);
    if (!inInt(ins.duty, 0, 3)) problems.push(`${id}: duty ${ins.duty}`);
    if (!inInt(ins.noiseMode, 0, 1)) problems.push(`${id}: noiseMode ${ins.noiseMode}`);
    if (!inInt(ins.sweep?.delta, -SOUND_LIMITS.sweepDeltaMax, SOUND_LIMITS.sweepDeltaMax))
      problems.push(`${id}: sweep.delta ${ins.sweep?.delta}`);
    if (!inInt(ins.sweep?.period, 0, SOUND_LIMITS.sweepPeriodMax))
      problems.push(`${id}: sweep.period ${ins.sweep?.period}`);
    const wave = ins.wave;
    if (!Array.isArray(wave) || wave.length !== SOUND_LIMITS.waveSamples) {
      problems.push(`${id}: wave must have ${SOUND_LIMITS.waveSamples} samples`);
    } else {
      for (const [i, level] of wave.entries()) {
        if (!inInt(level, 0, SOUND_LIMITS.waveLevels - 1))
          problems.push(`${id}: wave[${i}] ${level}`);
      }
    }
    return problems;
  };

  it("every music and sfx entry in assets/library/sounds passes the recipe asset limits", () => {
    const problems: string[] = [];

    for (const entry of entriesOf("sounds/music.json")) {
      const id = String(entry.id);
      if (!inInt(entry.rows, 1, SOUND_LIMITS.musicRowsMax))
        problems.push(`${id}: rows ${entry.rows} is not 1 to ${SOUND_LIMITS.musicRowsMax}`);
      if (!inInt(entry.rowFrames, 1, SOUND_LIMITS.rowFramesMax))
        problems.push(`${id}: rowFrames ${entry.rowFrames}`);
      const tracks = entry.tracks as { instrument: unknown; cells: unknown[] }[];
      if (!Array.isArray(tracks) || tracks.length !== 4) {
        problems.push(`${id}: needs exactly 4 tracks`);
        continue;
      }
      for (const [t, track] of tracks.entries()) {
        problems.push(...instrumentProblems(`${id} track ${t}`, track.instrument));
        for (const [c, cell] of track.cells.entries()) {
          const ok =
            cell === CELL_HOLD || cell === CELL_REST || inInt(cell, 0, SOUND_LIMITS.pitchMax);
          if (!ok) problems.push(`${id} track ${t} cell ${c}: ${cell}`);
        }
      }
    }

    for (const entry of entriesOf("sounds/sfx.json")) {
      const id = String(entry.id);
      if (!inInt(entry.channel, 0, 3)) problems.push(`${id}: channel ${entry.channel}`);
      problems.push(...instrumentProblems(id, entry.instrument));
      const steps = entry.steps as { pitch: unknown; frames: unknown }[];
      if (!Array.isArray(steps) || steps.length < 1 || steps.length > SOUND_LIMITS.sfxStepsMax) {
        problems.push(`${id}: steps must be 1 to ${SOUND_LIMITS.sfxStepsMax}`);
        continue;
      }
      for (const [s, step] of steps.entries()) {
        const pitchOk = step.pitch === CELL_REST || inInt(step.pitch, 0, SOUND_LIMITS.pitchMax);
        if (!pitchOk) problems.push(`${id} step ${s}: pitch ${step.pitch}`);
        if (!inInt(step.frames, 1, SOUND_LIMITS.sfxStepFramesMax))
          problems.push(`${id} step ${s}: frames ${step.frames}`);
      }
    }

    expect(problems).toEqual([]);
  });
});
