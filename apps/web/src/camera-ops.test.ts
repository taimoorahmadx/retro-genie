import { avatarFrames, DEFAULT_TRAITS, type SpriteTiles } from "@retrogenie/camera";
import { SCHEMA_LIMITS, type ValidRecipe } from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it } from "vitest";
import { applyAvatar, CAPTURE_MAX_SIDE, fitWithin, privacyLine, spriteToRgba } from "./camera-ops";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

const { seeds } = loadLegacySeeds();
const ctx = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };

describe("fitWithin", () => {
  it("keeps a small photo as it is", () => {
    expect(fitWithin(300, 200)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(384, 384)).toEqual({ width: 384, height: 384 });
  });

  it("shrinks the long side to 384 and keeps the ratio", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 384, height: 288 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 288, height: 384 });
    expect(CAPTURE_MAX_SIDE).toBe(384);
  });

  it("never returns 0 for a thin strip, and falls back to 1 x 1 for non-sizes", () => {
    expect(fitWithin(10_000, 1)).toEqual({ width: 384, height: 1 });
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, 0.4]) {
      expect(fitWithin(bad, 100)).toEqual({ width: 1, height: 1 });
      expect(fitWithin(100, bad)).toEqual({ width: 1, height: 1 });
    }
  });
});

describe("applyAvatar", () => {
  it("puts a two frame walk into the hero slot of every seed, at the size each seed asks for", () => {
    expect(seeds.length).toBe(4);
    for (const s of seeds) {
      const next = applyAvatar(s.recipe, avatarFrames(DEFAULT_TRAITS, s.recipe.player.size), ctx);
      if (!next.ok) throw new Error(`seed ${s.id}: ${next.say}`);
      const slot = next.value.artSlots.find((a) => a.id === s.recipe.player.artSlot);
      expect(slot?.frames).toHaveLength(2);
      const per = s.recipe.player.size === 16 ? 4 : 1;
      expect(slot?.frames.every((f) => f.length === per)).toBe(true);
    }
  });

  it("does not change the recipe it was given", () => {
    const recipe = seeds[0]?.recipe as ValidRecipe;
    const before = JSON.stringify(recipe);
    applyAvatar(recipe, avatarFrames(DEFAULT_TRAITS, recipe.player.size), ctx);
    expect(JSON.stringify(recipe)).toBe(before);
  });

  it("can be applied twice, with fresh tile ids the second time", () => {
    const recipe = seeds[0]?.recipe as ValidRecipe;
    const frames = avatarFrames(DEFAULT_TRAITS, recipe.player.size);
    const first = applyAvatar(recipe, frames, ctx);
    if (!first.ok) throw new Error("first apply failed");
    const second = applyAvatar(first.value, frames, ctx);
    if (!second.ok) throw new Error(`second apply failed: ${second.say}`);
    const ids = second.value.assets.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("refuses frames of the wrong size, with a kind line", () => {
    const recipe = seeds[0]?.recipe as ValidRecipe;
    const wrong = avatarFrames(DEFAULT_TRAITS, recipe.player.size === 16 ? 8 : 16);
    const r = applyAvatar(recipe, wrong, ctx);
    expect(r).toEqual({ ok: false, say: "This hero can't wear a new look. Try another game?" });
  });

  it("says the cartridge is full when the tile bank has no room", () => {
    const recipe = seeds[0]?.recipe as ValidRecipe;
    const filler = Array.from({ length: 256 }, (_, i) => ({
      id: `fill_${i}`,
      kind: "tile",
      rows: Array(8).fill("11111111"),
    }));
    const full = { ...recipe, assets: [...recipe.assets, ...filler] } as unknown as ValidRecipe;
    const r = applyAvatar(full, avatarFrames(DEFAULT_TRAITS, recipe.player.size), ctx);
    expect(r).toEqual({
      ok: false,
      say: "This cartridge has no room for more faces. Pick a fresh game!",
    });
  });
});

describe("spriteToRgba", () => {
  const colors = [0xd8e8b0, 0x8caa6a, 0x3e5c3e, 0x142014];

  it("maps shades to palette colors with full alpha", () => {
    const sprite: SpriteTiles = { size: 8, tiles: [Array.from({ length: 64 }, (_, i) => i % 4)] };
    const rgba = spriteToRgba(sprite, colors);
    expect(rgba).toHaveLength(8 * 8 * 4);
    expect(Array.from(rgba.slice(0, 4))).toEqual([0xd8, 0xe8, 0xb0, 255]);
    expect(Array.from(rgba.slice(12, 16))).toEqual([0x14, 0x20, 0x14, 255]);
  });

  it("lays four tiles out in rows, left to right", () => {
    const flat = (shade: number): number[] => new Array(64).fill(shade);
    const rgba = spriteToRgba({ size: 16, tiles: [flat(0), flat(1), flat(2), flat(3)] }, colors);
    const at = (x: number, y: number): number[] =>
      Array.from(rgba.slice((y * 16 + x) * 4, (y * 16 + x) * 4 + 3));
    expect(at(0, 0)).toEqual([0xd8, 0xe8, 0xb0]);
    expect(at(15, 0)).toEqual([0x8c, 0xaa, 0x6a]);
    expect(at(0, 15)).toEqual([0x3e, 0x5c, 0x3e]);
    expect(at(15, 15)).toEqual([0x14, 0x20, 0x14]);
  });
});

describe("privacyLine", () => {
  it("says the photo is sent once and not kept, and follows the recipe size", () => {
    expect(privacyLine(16)).toBe(
      "Your photo is only used to describe your look, then forgotten. Only 16×16 pixels enter the cartridge.",
    );
    expect(privacyLine(8)).toContain("8×8");
  });
});
