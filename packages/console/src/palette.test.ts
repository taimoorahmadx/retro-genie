// Unit tests for the built-in palettes. Colors are pinned to the table in art-style.md,
// so a palette change has to update this test on purpose.
// Spec: console-runtime, task 6.3. Requirements 2.6.
import { describe, expect, it } from "vitest";
import { LIMITS } from "./limits";
import { DEFAULT_PALETTE_ID, PALETTES } from "./palette";

const EXPECTED = [
  {
    id: "graveyard_green",
    name: "Graveyard Green",
    colors: [0xd8e8b0, 0x8caa6a, 0x3e5c3e, 0x142014],
  },
  {
    id: "haunted_purple",
    name: "Haunted Purple",
    colors: [0xe8def2, 0xa48ac6, 0x5a4078, 0x1c1028],
  },
  {
    id: "pumpkin_dusk",
    name: "Pumpkin Dusk",
    colors: [0xf6e2b4, 0xe08a42, 0x7c3a2a, 0x201010],
  },
  {
    id: "bone_white",
    name: "Bone White",
    colors: [0xecece4, 0xa8a8a0, 0x58584f, 0x181818],
  },
  {
    id: "swamp_green",
    name: "Swamp Green",
    colors: [0xe0f0c0, 0x98c070, 0x4a7a3a, 0x1a2e14],
  },
  {
    id: "lava_red",
    name: "Lava Red",
    colors: [0xffe0a0, 0xf08030, 0xa02818, 0x300808],
  },
  {
    id: "snow_white",
    name: "Snow White",
    colors: [0xffffff, 0xc8dcf0, 0x7890b0, 0x283048],
  },
  {
    id: "deep_space",
    name: "Deep Space",
    colors: [0xe8e8ff, 0x8080c8, 0x383870, 0x08081c],
  },
  {
    id: "ocean_blue",
    name: "Ocean Blue",
    colors: [0xd8f4ff, 0x60b8e0, 0x206090, 0x082038],
  },
  {
    id: "candy_pink",
    name: "Candy Pink",
    colors: [0xfff0f8, 0xf8a0c8, 0xb04880, 0x401028],
  },
  {
    id: "desert_gold",
    name: "Desert Gold",
    colors: [0xfff4d0, 0xe8c070, 0xa07030, 0x402810],
  },
  {
    id: "mystic_purple",
    name: "Mystic Purple",
    colors: [0xf0e0ff, 0xb088e0, 0x604098, 0x200c38],
  },
];
// Integer luma weights (BT.601 x 1000) keep this free of float rounding.
function luma(rgb: number): number {
  const r = (rgb >> 16) & 0xff;
  const g = (rgb >> 8) & 0xff;
  const b = rgb & 0xff;
  return 299 * r + 587 * g + 114 * b;
}

describe("PALETTES", () => {
  it("has exactly 12 palettes", () => {
    expect(PALETTES.length).toBe(12);
  });

  it("lists the 4 Halloween palettes, then the 8 setting palettes (D-110), in that order", () => {
    expect(PALETTES.map((p) => p.id)).toEqual([
      "graveyard_green",
      "haunted_purple",
      "pumpkin_dusk",
      "bone_white",
      "swamp_green",
      "lava_red",
      "snow_white",
      "deep_space",
      "ocean_blue",
      "candy_pink",
      "desert_gold",
      "mystic_purple",
    ]);
  });

  it("uses snake_case ids", () => {
    for (const p of PALETTES) expect(p.id).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });

  it("has unique ids", () => {
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(PALETTES.length);
  });

  it("gives every palette a non-empty display name", () => {
    for (const p of PALETTES) {
      expect(typeof p.name).toBe("string");
      expect(p.name.length).toBeGreaterThan(0);
    }
  });

  it("has the names from art-style.md", () => {
    expect(PALETTES.map((p) => p.name)).toEqual(EXPECTED.map((e) => e.name));
  });

  it("has the colors from art-style.md for every palette", () => {
    expect(PALETTES.map((p) => Array.from(p.colors))).toEqual(EXPECTED.map((e) => e.colors));
  });

  it("has one color per shade, each an integer from 0x000000 to 0xFFFFFF", () => {
    for (const p of PALETTES) {
      expect(p.colors.length).toBe(LIMITS.shadeCount);
      for (const c of p.colors) {
        expect(Number.isInteger(c)).toBe(true);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(0xffffff);
      }
    }
  });

  it("makes shade 0 brighter than shade 3 in every palette", () => {
    for (const p of PALETTES) {
      expect(luma(p.colors[0])).toBeGreaterThan(luma(p.colors[3]));
    }
  });
});

describe("DEFAULT_PALETTE_ID", () => {
  it("is graveyard_green (D-16)", () => {
    expect(DEFAULT_PALETTE_ID).toBe("graveyard_green");
  });

  it("names one of the built-in palettes", () => {
    expect(PALETTES.some((p) => p.id === DEFAULT_PALETTE_ID)).toBe(true);
  });
});
