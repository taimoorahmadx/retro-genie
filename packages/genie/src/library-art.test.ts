import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";

// Spec: arcade-shelf, task 5.2 (art polish phase 2). The polish bar for assets/library, written
// as tests: 16x16 heroes with shared heads and a closed outline, small kits with a far layer and
// named joints that meet without a seam. The rules are explained in .kiro/steering/art-style.md.
// The files are read from assets/library, the source of truth the drawings are stored in.

interface SpriteEntry {
  id: string;
  size: 8 | 16;
  tags: string[];
  frames: string[][][];
}
interface KitTile {
  name: string;
  solid: boolean;
  rows: string[];
}
interface Kit {
  id: string;
  tiles: KitTile[];
}
interface Joint {
  kit: string;
  first: string;
  second: string;
  axis: "v" | "h";
}

const LIBRARY_DIR = fileURLToPath(new URL("../../../assets/library", import.meta.url));
const readJson = <T>(relative: string): T =>
  JSON.parse(readFileSync(`${LIBRARY_DIR}/${relative}`, "utf8")) as T;

const SPRITE_FILES = ["heroes", "monsters", "pickups", "props", "cats"] as const;
const SPRITES: SpriteEntry[] = SPRITE_FILES.flatMap(
  (file) => readJson<{ entries: SpriteEntry[] }>(`sprites/${file}.json`).entries,
);
const spriteById = (id: string): SpriteEntry => {
  const found = SPRITES.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`no sprite ${id}`);
  return found;
};
const KIT_IDS = ["forest", "crypt", "graveyard", "night_sky"] as const;
const KITS: Kit[] = KIT_IDS.map((id) => readJson<Kit>(`tilesets/${id}.json`));
const kitById = (id: string): Kit => {
  const found = KITS.find((kit) => kit.id === id);
  if (found === undefined) throw new Error(`no kit ${id}`);
  return found;
};
const JOINTS = readJson<{ joints: Joint[] }>("joints.json").joints;

// A kit stays small, because a shelf game holds 64 tile assets in all (SHELF_BUDGET.tileAssetsMax
// in tests/health-kit.ts) and a tile costs about 129 canonical bytes.
const KIT_TILES_MAX = 24;
const KIT_TILES_MIN = 12;
const SHELF_TILE_ASSETS_MAX = 64;

const HEROES = [
  "hero.forest_kid",
  "hero.crypt_explorer",
  "hero.pumpkin_kid",
  "hero.flap_ghost",
  "hero.dash_runner",
  "hero.muncher",
] as const;
const ENEMIES_16 = ["ghost.chaser", "bat.flap"] as const;
const ENEMIES_8 = ["wisp.glow", "ghost.scared"] as const;
const CHARACTERS = [...HEROES, ...ENEMIES_16, "ghost.float", ...ENEMIES_8] as const;

// The 16 rows of 16 shade digits of one frame. A 16x16 frame is 4 tiles: tl, tr, bl, br.
const pixelsOf = (sprite: SpriteEntry, frame: number): string[] => {
  const tiles = sprite.frames[frame];
  if (tiles === undefined) throw new Error(`${sprite.id} has no frame ${frame}`);
  if (sprite.size === 8) return tiles[0] ?? [];
  const [tl = [], tr = [], bl = [], br = []] = tiles;
  return [...tl.map((row, y) => row + (tr[y] ?? "")), ...bl.map((row, y) => row + (br[y] ?? ""))];
};

// An opaque pixel on the silhouette edge (a transparent or off-sprite neighbour) must be shade 3.
const openOutlinePixels = (pixels: string[]): string[] => {
  const at = (x: number, y: number): string => pixels[y]?.[x] ?? "0";
  const open: string[] = [];
  for (const [y, row] of pixels.entries()) {
    for (const [x, shade] of [...row].entries()) {
      if (shade === "0" || shade === "3") continue;
      const edge = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].includes("0");
      if (edge) open.push(`(${x},${y}) is shade ${shade}`);
    }
  }
  return open;
};
const opaqueCount = (pixels: string[]): number => pixels.join("").replaceAll("0", "").length;
const silhouette = (pixels: string[]): string => pixels.join("").replace(/[123]/g, "1");

describe("library heroes: 16x16, two frames, one shared head (art polish)", () => {
  it("keeps the six hero ids", () => {
    const ids = SPRITES.filter((entry) => entry.id.startsWith("hero.")).map((entry) => entry.id);
    expect([...ids].sort()).toEqual([...HEROES].sort());
  });

  it("draws every hero at 16x16 with exactly 2 frames of 4 tiles", () => {
    for (const id of HEROES) {
      const hero = spriteById(id);
      expect(hero.size, id).toBe(16);
      expect(hero.frames.length, id).toBe(2);
      for (const frame of hero.frames) expect(frame.length, id).toBe(4);
    }
  });

  it("shares the head tiles tl and tr between the two frames, and changes the bottom", () => {
    for (const id of HEROES) {
      const [a, b] = spriteById(id).frames;
      expect(a?.[0], `${id} tl`).toEqual(b?.[0]);
      expect(a?.[1], `${id} tr`).toEqual(b?.[1]);
      const bottomChanges = JSON.stringify([a?.[2], a?.[3]]) !== JSON.stringify([b?.[2], b?.[3]]);
      expect(bottomChanges, `${id} bottom tiles must differ so the walk cycle shows`).toBe(true);
    }
  });

  it("closes the shade 3 outline on both frames, so the hero reads on sky and on a dark trunk", () => {
    for (const id of HEROES) {
      for (const frame of [0, 1]) {
        expect(openOutlinePixels(pixelsOf(spriteById(id), frame)), `${id} frame ${frame}`).toEqual(
          [],
        );
      }
    }
  });

  it("fills a chibi silhouette: 90 to 200 of the 256 pixels", () => {
    for (const id of HEROES) {
      for (const frame of [0, 1]) {
        const count = opaqueCount(pixelsOf(spriteById(id), frame));
        expect(count, `${id} frame ${frame}`).toBeGreaterThanOrEqual(90);
        expect(count, `${id} frame ${frame}`).toBeLessThanOrEqual(200);
      }
    }
  });

  it("gives each hero its own silhouette (at least 24 pixels differ from any other hero)", () => {
    for (const [i, first] of HEROES.entries()) {
      for (const second of HEROES.slice(i + 1)) {
        const a = silhouette(pixelsOf(spriteById(first), 0));
        const b = silhouette(pixelsOf(spriteById(second), 0));
        const differing = [...a].filter((ch, k) => ch !== b[k]).length;
        expect(differing, `${first} against ${second}`).toBeGreaterThanOrEqual(24);
      }
    }
  });
});

describe("library characters and enemies (art polish)", () => {
  it("draws the two main enemies at 16x16 and keeps the swarm and ambient ones at 8x8", () => {
    for (const id of ENEMIES_16) expect(spriteById(id).size, id).toBe(16);
    for (const id of ENEMIES_8) expect(spriteById(id).size, id).toBe(8);
  });

  it("outlines every hero and enemy in shade 3 all the way round", () => {
    for (const id of CHARACTERS) {
      const sprite = spriteById(id);
      for (const frame of sprite.frames.keys()) {
        expect(openOutlinePixels(pixelsOf(sprite, frame)), `${id} frame ${frame}`).toEqual([]);
      }
    }
  });

  it("gives every animated hero and enemy two different frames", () => {
    for (const id of CHARACTERS) {
      const sprite = spriteById(id);
      expect(sprite.frames.length, id).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(sprite.frames[0]), id).not.toBe(JSON.stringify(sprite.frames[1]));
    }
  });
});

describe("every library sprite passes the console limits (art polish)", () => {
  it("is 8x8 or 16x16, with 1 to artFramesMax frames of the right tile count, in shades 0 to 3", () => {
    const problems: string[] = [];
    for (const sprite of SPRITES) {
      if (sprite.size !== 8 && sprite.size !== 16)
        problems.push(`${sprite.id}: size ${sprite.size}`);
      if (sprite.frames.length < 1 || sprite.frames.length > SCHEMA_LIMITS.artFramesMax) {
        problems.push(`${sprite.id}: ${sprite.frames.length} frames`);
      }
      const tilesPerFrame = sprite.size === 16 ? 4 : 1;
      for (const frame of sprite.frames) {
        if (frame.length !== tilesPerFrame) problems.push(`${sprite.id}: ${frame.length} tiles`);
        for (const rows of frame) {
          const valid = rows.length === 8 && rows.every((row) => /^[0-3]{8}$/.test(row));
          if (!valid) problems.push(`${sprite.id}: a tile is not 8 rows of 8 shades`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("keeps a hero, a 16x16 enemy and a kit inside the 64 tile assets of a shelf game", () => {
    const distinct = (ids: string[]): Set<string> => {
      const rows = new Set<string>();
      for (const id of ids)
        for (const frame of spriteById(id).frames)
          for (const tile of frame) rows.add(tile.join("/"));
      return rows;
    };
    const cast = distinct([...HEROES, ...ENEMIES_16]);
    const worstHero = Math.max(...HEROES.map((id) => distinct([id]).size));
    const worstEnemies = ENEMIES_16.reduce((sum, id) => sum + distinct([id]).size, 0);
    const worstKit = Math.max(...KITS.map((kit) => kit.tiles.length));
    expect(cast.size).toBeGreaterThan(0);
    // hero + both big enemies + kit, leaving room for about 8 small pickups and props
    expect(worstHero + worstEnemies + worstKit + 8).toBeLessThanOrEqual(SHELF_TILE_ASSETS_MAX);
  });
});

describe("library kits: small, three layers, no seams (art polish)", () => {
  it("holds 12 to 24 tiles per kit", () => {
    for (const kit of KITS) {
      expect(kit.tiles.length, kit.id).toBeGreaterThanOrEqual(KIT_TILES_MIN);
      expect(kit.tiles.length, kit.id).toBeLessThanOrEqual(KIT_TILES_MAX);
    }
  });

  it("uses no tile name twice, and only lowercase snake_case names", () => {
    for (const kit of KITS) {
      const names = kit.tiles.map((tile) => tile.name);
      expect(new Set(names).size, kit.id).toBe(names.length);
      for (const name of names) expect(name, `${kit.id}.${name}`).toMatch(/^[a-z][a-z0-9_]*$/);
    }
  });

  it("has a far layer: 2 or more far_ tiles, in shades 0 and 1 only, never solid", () => {
    for (const kit of KITS) {
      const far = kit.tiles.filter((tile) => tile.name.startsWith("far_"));
      expect(far.length, kit.id).toBeGreaterThanOrEqual(2);
      for (const tile of far) {
        expect(tile.solid, `${kit.id}.${tile.name} solid`).toBe(false);
        expect(tile.rows.join(""), `${kit.id}.${tile.name}`).toMatch(/^[01]+$/);
      }
    }
  });

  it("has a mid layer in every kit that scrolls past scenery, never solid, with shade 3 kept to clumps", () => {
    for (const id of ["forest", "crypt", "graveyard"]) {
      const mid = kitById(id).tiles.filter((tile) => tile.name.startsWith("mid_"));
      expect(mid.length, id).toBeGreaterThanOrEqual(3);
      for (const tile of mid) {
        expect(tile.solid, `${id}.${tile.name} solid`).toBe(false);
        const pixels = tile.rows.join("");
        const dark = [...pixels].filter((shade) => shade === "3").length;
        const opaque = [...pixels].filter((shade) => shade !== "0").length;
        expect(dark / opaque, `${id}.${tile.name} shade 3 share`).toBeLessThanOrEqual(0.4);
      }
    }
  });

  it("has solid ground: 2 or more solid tiles, and 2 or more walkable top_ variants where there is ground", () => {
    for (const kit of KITS) {
      expect(kit.tiles.filter((tile) => tile.solid).length, kit.id).toBeGreaterThanOrEqual(2);
    }
    for (const id of ["forest", "graveyard", "night_sky"]) {
      const tops = kitById(id).tiles.filter((tile) => tile.name.startsWith("top_"));
      expect(tops.length, id).toBeGreaterThanOrEqual(2);
      expect(tops.length, id).toBeLessThanOrEqual(3);
      for (const tile of tops) expect(tile.solid, `${id}.${tile.name}`).toBe(true);
    }
  });

  it("lists joints for every kit", () => {
    for (const id of KIT_IDS) {
      expect(JOINTS.filter((joint) => joint.kit === id).length, id).toBeGreaterThanOrEqual(3);
    }
  });

  it("closes every joint: where two tiles meet, both edges are filled in the same places", () => {
    const mask = (edge: string): string => [...edge].map((ch) => (ch === "0" ? "." : "#")).join("");
    const problems: string[] = [];
    for (const joint of JOINTS) {
      const kit = kitById(joint.kit);
      const first = kit.tiles.find((tile) => tile.name === joint.first);
      const second = kit.tiles.find((tile) => tile.name === joint.second);
      if (first === undefined || second === undefined) {
        problems.push(`${joint.kit}: ${joint.first} or ${joint.second} does not exist`);
        continue;
      }
      const edgeOf = (tile: KitTile, side: "start" | "end"): string => {
        if (joint.axis === "v") return tile.rows[side === "start" ? 0 : 7] ?? "";
        return tile.rows.map((row) => row[side === "start" ? 0 : 7] ?? "").join("");
      };
      const a = mask(edgeOf(first, "end"));
      const b = mask(edgeOf(second, "start"));
      if (a !== b)
        problems.push(
          `${joint.kit}: ${joint.first} / ${joint.second} (${joint.axis}) ${a} vs ${b}`,
        );
    }
    expect(problems).toEqual([]);
  });
});
