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
];
// Integer luma weights (BT.601 x 1000) keep this free of float rounding.
function luma(rgb: number): number {
  const r = (rgb >> 16) & 0xff;
  const g = (rgb >> 8) & 0xff;
  const b = rgb & 0xff;
  return 299 * r + 587 * g + 114 * b;
}

describe("PALETTES", () => {
  it("has exactly 4 palettes", () => {
    expect(PALETTES.length).toBe(4);
  });

  it("lists graveyard_green, haunted_purple, pumpkin_dusk, bone_white in that order", () => {
    expect(PALETTES.map((p) => p.id)).toEqual([
      "graveyard_green",
      "haunted_purple",
      "pumpkin_dusk",
      "bone_white",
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
    for (let i = 0; i < EXPECTED.length; i++) {
      expect(Array.from(PALETTES[i].colors)).toEqual(EXPECTED[i].colors);
    }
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
