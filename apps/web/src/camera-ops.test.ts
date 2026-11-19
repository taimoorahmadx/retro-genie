import type { PixelBuffer, SpriteTiles } from "@retrogenie/camera";
import { SCHEMA_LIMITS, type ValidRecipe } from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it } from "vitest";
import {
  applySelfie,
  CAPTURE_MAX_SIDE,
  fitWithin,
  makeSelfieSprite,
  privacyLine,
  spriteToRgba,
} from "./camera-ops";
import { loadSeedCatalog } from "./seed-catalog";

const { seeds } = loadSeedCatalog();
const ctx = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };

// A soft diagonal ramp with a dark blob in the middle, so both dithers have something to do.
function photo(width = 48, height = 36): PixelBuffer {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x - width / 2;
      const dy = y - height / 2;
      const blob = dx * dx + dy * dy < 80 ? 40 : 0;
      const v = Math.max(0, Math.floor(((x + y) * 255) / (width + height - 2)) - blob);
      data.set([v, v, v, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

function solid(value: number, width = 20, height = 20): PixelBuffer {
  const data = new Uint8Array(width * height * 4).fill(value);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width, height, data };
}

const seed = (): ValidRecipe => {
  const first = seeds[0];
  if (!first) throw new Error("no seed");
  return first.recipe;
};

describe("fitWithin", () => {
  it("keeps a small photo as it is", () => {
    expect(fitWithin(300, 200)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(512, 512)).toEqual({ width: 512, height: 512 });
  });

  it("shrinks the long side to 512 and keeps the ratio", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 512, height: 384 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 384, height: 512 });
    expect(CAPTURE_MAX_SIDE).toBe(512);
  });

  it("never returns 0 for a thin strip", () => {
    expect(fitWithin(10_000, 1)).toEqual({ width: 512, height: 1 });
  });

  it("falls back to 1 x 1 for values that are not sizes", () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, 0.4]) {
      expect(fitWithin(bad, 100)).toEqual({ width: 1, height: 1 });
      expect(fitWithin(100, bad)).toEqual({ width: 1, height: 1 });
    }
  });
});

describe("makeSelfieSprite", () => {
  it("builds a sprite at the size the recipe asks for, not a fixed 16", () => {
    const eight = makeSelfieSprite(photo(), "atkinson", { player: { artSlot: "a", size: 8 } });
    const sixteen = makeSelfieSprite(photo(), "atkinson", { player: { artSlot: "a", size: 16 } });
    expect(eight.ok && eight.value.size).toBe(8);
    expect(eight.ok && eight.value.tiles.length).toBe(1);
    expect(sixteen.ok && sixteen.value.size).toBe(16);
    expect(sixteen.ok && sixteen.value.tiles.length).toBe(4);
  });

  it("never uses transparent shade 0, for either dither", () => {
    for (const dither of ["atkinson", "bayer"] as const) {
      for (const source of [photo(), solid(255), solid(0), solid(128)]) {
        const r = makeSelfieSprite(source, dither, seed());
        if (!r.ok) throw new Error("expected ok");
        for (const tile of r.value.tiles) expect(Math.min(...tile)).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("gives different pictures for the two dithers on the same photo", () => {
    const a = makeSelfieSprite(photo(), "atkinson", seed());
    const b = makeSelfieSprite(photo(), "bayer", seed());
    expect(a).not.toEqual(b);
  });

  it("is repeatable", () => {
    expect(makeSelfieSprite(photo(), "bayer", seed())).toEqual(
      makeSelfieSprite(photo(), "bayer", seed()),
    );
  });

  it("answers a broken photo with a kind line, not an error code", () => {
    const broken = { width: 4, height: 4, data: new Uint8Array(3) };
    const r = makeSelfieSprite(broken, "atkinson", seed());
    expect(r).toEqual({ ok: false, say: "I couldn't read that photo. Try another one?" });
  });
});

describe("applySelfie", () => {
  it("puts the selfie into the hero's art slot in every seed", () => {
    expect(seeds.length).toBeGreaterThan(0);
    for (const s of seeds) {
      const sprite = makeSelfieSprite(photo(), "atkinson", s.recipe);
      if (!sprite.ok) throw new Error("expected a sprite");
      const next = applySelfie(s.recipe, sprite.value, ctx);
      if (!next.ok) throw new Error(`seed ${s.id}: ${next.say}`);
      const slot = next.value.artSlots.find((a) => a.id === s.recipe.player.artSlot);
      expect(slot?.frames).toHaveLength(1);
      const ids = slot?.frames[0] ?? [];
      expect(ids).toHaveLength(sprite.value.tiles.length);
      for (const id of ids) {
        expect(next.value.assets.some((a) => a.id === id && a.kind === "tile")).toBe(true);
      }
    }
  });

  it("does not change the recipe it was given", () => {
    const recipe = seed();
    const before = JSON.stringify(recipe);
    const sprite = makeSelfieSprite(photo(), "bayer", recipe);
    if (!sprite.ok) throw new Error("expected a sprite");
    applySelfie(recipe, sprite.value, ctx);
    expect(JSON.stringify(recipe)).toBe(before);
  });

  it("can be applied twice, with fresh tile ids the second time", () => {
    const recipe = seed();
    const sprite = makeSelfieSprite(photo(), "atkinson", recipe);
    if (!sprite.ok) throw new Error("expected a sprite");
    const first = applySelfie(recipe, sprite.value, ctx);
    if (!first.ok) throw new Error("first apply failed");
    const second = applySelfie(first.value, sprite.value, ctx);
    if (!second.ok) throw new Error(`second apply failed: ${second.say}`);
    const ids = second.value.assets.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("refuses a sprite of the wrong size with a kind line", () => {
    const recipe = seed();
    const wrong: SpriteTiles = {
      size: recipe.player.size === 16 ? 8 : 16,
      tiles: recipe.player.size === 16 ? [new Array(64).fill(1)] : [[], [], [], []],
    };
    const r = applySelfie(recipe, wrong, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.say).toBe("This hero can't wear a selfie. Try another game?");
  });

  it("says the cartridge is full when the tile bank has no room", () => {
    const recipe = seed();
    const sprite = makeSelfieSprite(photo(), "atkinson", recipe);
    if (!sprite.ok) throw new Error("expected a sprite");
    const filler = Array.from({ length: 256 }, (_, i) => ({
      id: `fill_${i}`,
      kind: "tile",
      rows: Array(8).fill("11111111"),
    }));
    const full = { ...recipe, assets: [...recipe.assets, ...filler] } as unknown as ValidRecipe;
    const r = applySelfie(full, sprite.value, ctx);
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
    expect(Array.from(rgba.slice(4, 8))).toEqual([0x8c, 0xaa, 0x6a, 255]);
    expect(Array.from(rgba.slice(12, 16))).toEqual([0x14, 0x20, 0x14, 255]);
  });

  it("lays four tiles out in rows, left to right", () => {
    const flat = (shade: number): number[] => new Array(64).fill(shade);
    const sprite: SpriteTiles = { size: 16, tiles: [flat(0), flat(1), flat(2), flat(3)] };
    const rgba = spriteToRgba(sprite, colors);
    const at = (x: number, y: number): number[] =>
      Array.from(rgba.slice((y * 16 + x) * 4, (y * 16 + x) * 4 + 3));
    expect(at(0, 0)).toEqual([0xd8, 0xe8, 0xb0]);
    expect(at(15, 0)).toEqual([0x8c, 0xaa, 0x6a]);
    expect(at(0, 15)).toEqual([0x3e, 0x5c, 0x3e]);
    expect(at(15, 15)).toEqual([0x14, 0x20, 0x14]);
  });
});

describe("privacyLine", () => {
  it("matches the agreed wording at 16 and follows the recipe size at 8", () => {
    expect(privacyLine(16)).toBe(
      "Your photo never leaves this device. Only 16×16 pixels enter the cartridge.",
    );
    expect(privacyLine(8)).toContain("8×8");
  });
});
