import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LIMITS } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import {
  type AssetError,
  type AssetSummary,
  listAssets,
  loadMusic,
  loadSfx,
  loadSprite,
  loadTileset,
} from "./assets";

function readRepoJson(relPath: string): unknown {
  const fullPath = fileURLToPath(new URL(`../../../${relPath}`, import.meta.url));
  return JSON.parse(readFileSync(fullPath, "utf8")) as unknown;
}

const VALID_TILE = [
  "00000000",
  "01233210",
  "01233210",
  "01233210",
  "01233210",
  "01233210",
  "01233210",
  "00000000",
];

const VALID_INSTRUMENT = {
  volume: 10,
  envelope: { dir: -1, period: 2 },
  duty: 2,
  wave: new Array(LIMITS.waveSamples).fill(8),
  noiseMode: 0,
  sweep: { delta: 0, period: 0 },
};

const MINI_LIBRARY = {
  entries: [
    {
      id: "hero.alpha",
      kind: "sprite",
      size: 8,
      tags: ["hero", "forest"],
      frames: [[VALID_TILE]],
    },
    {
      id: "hero.beta",
      kind: "sprite",
      size: 8,
      tags: ["hero"],
      frames: [[VALID_TILE]],
    },
    {
      id: "hero.gamma",
      kind: "sprite",
      size: 8,
      tags: ["npc"],
      frames: [[VALID_TILE]],
    },
    {
      id: "hero.delta",
      kind: "sprite",
      size: 8,
      tags: ["npc"],
      frames: [[VALID_TILE]],
    },
    {
      id: "hero.epsilon",
      kind: "sprite",
      size: 8,
      tags: ["npc"],
      frames: [[VALID_TILE]],
    },
    {
      id: "hero.zeta",
      kind: "sprite",
      size: 8,
      tags: ["npc"],
      frames: [[VALID_TILE]],
    },
    {
      id: "sfx.hit",
      kind: "sfx",
      tags: ["hit"],
      channel: 0,
      instrument: VALID_INSTRUMENT,
      steps: [{ pitch: 440, frames: 6 }],
    },
    {
      id: "music.theme",
      kind: "music",
      tags: ["forest"],
      rowFrames: 12,
      rows: 4,
      tracks: [
        { instrument: VALID_INSTRUMENT, cells: [440, -1, -2, -2] },
        { instrument: VALID_INSTRUMENT, cells: [-2, -2, -2, -2] },
        { instrument: VALID_INSTRUMENT, cells: [-2, -2, -2, -2] },
        { instrument: VALID_INSTRUMENT, cells: [-2, -2, -2, -2] },
      ],
    },
    {
      id: "tiles.stone",
      kind: "tileset",
      tags: ["stone"],
      tiles: [{ name: "wall", solid: true, rows: VALID_TILE }],
    },
  ],
};

describe("asset-library loader", () => {
  it("loads sprite, tileset, sfx, and music from in-memory library JSON", () => {
    const sprite = loadSprite(MINI_LIBRARY, "hero.alpha");
    expect(sprite.ok).toBe(true);
    if (sprite.ok) {
      expect(sprite.value.size).toBe(8);
      expect(sprite.value.tags).toEqual(["hero", "forest"]);
      expect(sprite.value.frames).toHaveLength(1);
    }

    const tileset = loadTileset(MINI_LIBRARY, "tiles.stone");
    expect(tileset.ok).toBe(true);
    if (tileset.ok) {
      expect(tileset.value.tiles[0]?.name).toBe("wall");
      expect(tileset.value.tiles[0]?.solid).toBe(true);
    }

    const sfx = loadSfx(MINI_LIBRARY, "sfx.hit");
    expect(sfx.ok).toBe(true);
    if (sfx.ok) {
      expect(sfx.value.channel).toBe(0);
      expect(sfx.value.steps).toEqual([{ pitch: 440, frames: 6 }]);
    }

    const music = loadMusic(MINI_LIBRARY, "music.theme");
    expect(music.ok).toBe(true);
    if (music.ok) {
      expect(music.value.rows).toBe(4);
      expect(music.value.tracks).toHaveLength(4);
    }
  });

  it("loads real assets/library JSON files", () => {
    const heroes = readRepoJson("assets/library/sprites/heroes.json");
    const pickups = readRepoJson("assets/library/sprites/pickups.json");
    const crypt = readRepoJson("assets/library/tilesets/crypt.json");
    const sfxJson = readRepoJson("assets/library/sounds/sfx.json");
    const musicJson = readRepoJson("assets/library/sounds/music.json");

    expect(loadSprite(heroes, "hero.forest_kid").ok).toBe(true);
    expect(loadSprite(pickups, "pumpkin.good").ok).toBe(true);
    expect(loadTileset(crypt, "crypt").ok).toBe(true);
    expect(loadSfx(sfxJson, "sfx.coin").ok).toBe(true);
    expect(loadMusic(musicJson, "music.forest").ok).toBe(true);
  });

  it("returns not_found with at most 5 suggestions ordered by edit distance", () => {
    const res = loadSprite(MINI_LIBRARY, "hero.alph");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const err: AssetError = res.error;
      expect(err.code).toBe("not_found");
      expect(err.suggestions.length).toBeGreaterThan(0);
      expect(err.suggestions.length).toBeLessThanOrEqual(5);
      expect(err.suggestions[0]).toBe("hero.alpha");
    }
  });

  it("returns bad_shape with detail for malformed library or entry values", () => {
    const badRoot = loadSprite("not-an-object", "hero.alpha");
    expect(badRoot.ok).toBe(false);
    if (!badRoot.ok) {
      expect(badRoot.error.code).toBe("bad_shape");
      expect(badRoot.error.detail.length).toBeGreaterThan(0);
    }

    const malformed = {
      entries: [{ id: "hero.bad", kind: "sprite", size: 12, tags: [], frames: [] }],
    };
    const badEntry = loadSprite(malformed, "hero.bad");
    expect(badEntry.ok).toBe(false);
    if (!badEntry.ok) {
      expect(badEntry.error.code).toBe("bad_shape");
      expect(badEntry.error.detail.length).toBeGreaterThan(0);
    }
  });

  it("listAssets filters by tag and kind", () => {
    const all: readonly AssetSummary[] = listAssets(MINI_LIBRARY);
    expect(all.length).toBe(9);

    const heroes = listAssets(MINI_LIBRARY, { kind: "sprite", tag: "hero" });
    expect(heroes.map((a) => a.id)).toEqual(["hero.alpha", "hero.beta"]);

    const forest = listAssets(MINI_LIBRARY, { tag: "forest" });
    expect(forest.map((a) => a.id)).toEqual(["hero.alpha", "music.theme"]);
  });

  it("has no fs or process usage in src/assets.ts", () => {
    const srcPath = fileURLToPath(new URL("./assets.ts", import.meta.url));
    const source = readFileSync(srcPath, "utf8");
    expect(source).not.toMatch(/\bnode:fs\b|\bfrom\s+["']fs["']|\bprocess\b/);
  });
});
