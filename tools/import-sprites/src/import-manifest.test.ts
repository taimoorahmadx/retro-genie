import { describe, expect, it } from "vitest";
import { importManifest, TILE_TOTAL_MAX } from "./import-manifest";

// A fixture manifest of three sprites and one tileset, made in the test. Pixels are (r, g, b, a).
type Pixel = readonly [number, number, number, number];
const CLEAR: Pixel = [0, 0, 0, 0];
const INK: Pixel = [249, 250, 251, 255];
const DARK: Pixel = [0, 0, 0, 255];
const GRAY: Pixel = [120, 120, 120, 255];
const picture = (size: number, at: (x: number, y: number) => Pixel) => {
  const bytes = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) bytes.set(at(x, y), (y * size + x) * 4);
  }
  return Buffer.from(bytes).toString("base64");
};
const frame = (size: 8 | 16, at: (x: number, y: number) => Pixel) => ({
  width: size,
  height: size,
  rgba: picture(size, at),
});
const sprite = (id: string, size: 8 | 16, frames: number, roles: string[] = ["hero"]) => ({
  id,
  label: id.split(".")[1]?.replace(/_/g, " ") ?? "",
  roles,
  size,
  tags: ["one", "two", "three", "four"],
  frames: Array.from({ length: frames }, (_, f) =>
    frame(size, (x, y) => (x === f && y === 0 ? INK : CLEAR)),
  ),
});
const tile = (name: string, role: string, solid: boolean, at: (x: number, y: number) => Pixel) => ({
  name,
  role,
  solid,
  tags: [role],
  rgba: picture(8, at),
});
const FIXTURE = {
  sprites: [
    sprite("hero.frog", 16, 2),
    sprite("hero.tiny_frog", 8, 2),
    sprite("pickup.fly", 8, 1, ["pickup"]),
  ],
  tilesets: [
    {
      id: "lava",
      tags: ["lava", "fire"],
      tiles: [
        tile("ground", "ground", true, (_x, y) => (y === 0 ? INK : CLEAR)),
        tile("sky", "sky", false, () => CLEAR),
        tile("hazard", "hazard", false, () => INK),
        tile("ground_copy", "ground", true, (_x, y) => (y === 0 ? INK : CLEAR)),
      ],
    },
  ],
};

type Entry = { id: string; size: number; frames: string[][][]; label: string; roles: string[] };
const entriesOf = (out: ReturnType<typeof importManifest>, group: string): Entry[] => {
  if ("error" in out) throw new Error(out.error);
  return (out.sprites[group] as { entries: Entry[] }).entries;
};
const none = { dither: "none" } as const;

describe("importManifest", () => {
  it("converts the fixture into one file per group and one per tileset", () => {
    const out = importManifest(FIXTURE, none);
    if ("error" in out) throw new Error(out.error);
    expect(Object.keys(out.sprites).sort()).toEqual(["hero", "pickup"]);
    expect(Object.keys(out.tilesets)).toEqual(["lava"]);
    const frog = entriesOf(out, "hero").find((entry) => entry.id === "hero.frog");
    expect(frog).toMatchObject({ size: 16, label: "frog", roles: ["hero"] });
    expect(frog?.frames).toHaveLength(2);
    expect(frog?.frames[0]).toHaveLength(4);
  });
  it("turns transparent pixels into shade 0 and bright ink into shade 3", () => {
    const hero = entriesOf(importManifest(FIXTURE, none), "hero").find((e) => e.id === "hero.frog");
    expect(hero?.frames[0]?.[0]?.[0]).toBe("30000000");
    expect(hero?.frames[1]?.[0]?.[0]).toBe("03000000");
    expect(hero?.frames[0]?.[0]?.[1]).toBe("00000000");
  });
  it("never gives an opaque sprite pixel shade 0, even a black one", () => {
    const manifest = {
      ...FIXTURE,
      sprites: [
        {
          ...sprite("hero.dark", 8, 1),
          frames: [frame(8, (x, y) => (x === y ? DARK : x === 7 ? GRAY : CLEAR))],
        },
      ],
    };
    const tiles = entriesOf(importManifest(manifest, none), "hero")[0]?.frames[0]?.[0] ?? [];
    for (let y = 0; y < 8; y += 1) {
      expect(tiles[y]?.[y]).toBe("1");
      expect(tiles[y]?.[7]).not.toBe("0");
    }
  });
  it("cuts a 16 px frame into tiles in the order top left, top right, bottom left, bottom right", () => {
    const marks = new Map<string, string>([
      ["0,0", "tl"],
      ["8,0", "tr"],
      ["0,8", "bl"],
      ["8,8", "br"],
    ]);
    const manifest = {
      ...FIXTURE,
      sprites: [
        {
          ...sprite("hero.order", 16, 1),
          frames: [frame(16, (x, y) => (marks.has(`${x},${y}`) ? INK : CLEAR))],
        },
      ],
    };
    const tiles = entriesOf(importManifest(manifest, none), "hero").find(
      (entry) => entry.id === "hero.order",
    )?.frames[0];
    expect(tiles?.map((rows) => rows[0])).toEqual(["30000000", "30000000", "30000000", "30000000"]);
    const lone = {
      ...manifest,
      sprites: [
        {
          ...manifest.sprites[0],
          frames: [frame(16, (x, y) => (x === 9 && y === 1 ? INK : CLEAR))],
        },
      ],
    };
    const only = entriesOf(importManifest(lone, none), "hero")[0]?.frames[0] ?? [];
    expect(only.map((rows) => rows.join("").replaceAll("0", "").length)).toEqual([0, 1, 0, 0]);
  });
  it("uses shades 0 to 3 for tiles: ink is 3 and a clear tile is all 0", () => {
    const out = importManifest(FIXTURE, none);
    if ("error" in out) throw new Error(out.error);
    const tiles = (out.tilesets.lava as { tiles: { name: string; rows: string[]; role: string }[] })
      .tiles;
    expect(tiles.find((t) => t.name === "sky")?.rows).toEqual(Array(8).fill("00000000"));
    expect(tiles.find((t) => t.name === "hazard")?.rows).toEqual(Array(8).fill("33333333"));
    expect(tiles.find((t) => t.name === "ground")?.role).toBe("ground");
  });
  it("drops a tile that repeats an earlier tile of the same set", () => {
    const out = importManifest(FIXTURE, none);
    if ("error" in out) throw new Error(out.error);
    const names = (out.tilesets.lava as { tiles: { name: string }[] }).tiles.map((t) => t.name);
    expect(names).toEqual(["ground", "sky", "hazard"]);
  });
  it("draws a 16 px sprite again at 8 px, unless the manifest has an 8 px one of that name", () => {
    const manifest = {
      ...FIXTURE,
      sprites: [
        sprite("hero.frog", 16, 2),
        sprite("enemy.bat", 16, 1, ["enemy"]),
        { ...sprite("hero.tiny_frog", 8, 2), label: "frog" },
      ],
    };
    const out = importManifest(manifest, none);
    const ids = [...entriesOf(out, "hero"), ...entriesOf(out, "enemy")].map((entry) => entry.id);
    expect(ids).toContain("enemy.bat_8");
    expect(ids).not.toContain("hero.frog_8");
    const small = entriesOf(out, "enemy").find((entry) => entry.id === "enemy.bat_8");
    expect(small?.size).toBe(8);
    expect(small?.frames[0]).toHaveLength(1);
  });
  it("works with Atkinson dithering and still never gives an opaque sprite pixel shade 0", () => {
    const out = importManifest(FIXTURE, { dither: "atkinson" });
    for (const entry of entriesOf(out, "hero")) {
      for (const tiles of entry.frames) {
        for (const rows of tiles) for (const row of rows) expect(row).toMatch(/^[0-3]{8}$/);
      }
    }
    const frog = entriesOf(out, "hero").find((e) => e.id === "hero.frog");
    expect(frog?.frames[0]?.[0]?.[0]?.[0]).not.toBe("0");
  });
  it("fails when the library would pass 999 tiles", () => {
    const many = Array.from({ length: 70 }, (_, i) => ({
      ...sprite(`hero.s${i}`, 16, 4),
      label: `s${i}`,
    }));
    const out = importManifest({ sprites: many, tilesets: [] }, none);
    expect(out).toHaveProperty("error");
    if ("error" in out) expect(out.error).toContain(String(TILE_TOTAL_MAX));
  });
  it("stays under the limit at the largest size that fits", () => {
    const fits = Array.from({ length: 20 }, (_, i) => ({
      ...sprite(`hero.s${i}`, 16, 4),
      label: `s${i}`,
    }));
    expect(importManifest({ sprites: fits, tilesets: [] }, none)).not.toHaveProperty("error");
  });
  it("reports an invalid manifest, a wrong picture size and a repeated id", () => {
    expect(importManifest({ sprites: 1 }, none)).toHaveProperty("error");
    expect(importManifest(null, none)).toHaveProperty("error");
    const wrong = {
      ...FIXTURE,
      sprites: [{ ...sprite("hero.x", 8, 1), frames: [{ width: 8, height: 8, rgba: "AAAA" }] }],
    };
    expect(importManifest(wrong, none)).toHaveProperty("error");
    const twice = { ...FIXTURE, sprites: [sprite("hero.x", 8, 1), sprite("hero.x", 8, 1)] };
    expect(importManifest(twice, none)).toHaveProperty("error");
    const badId = { ...FIXTURE, sprites: [sprite("Hero.X", 8, 1)] };
    expect(importManifest(badId, none)).toHaveProperty("error");
  });
});
