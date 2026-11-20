// framesToEditOps: an animated sprite goes into an art slot through the real applyOps.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  applyOps,
  type EditContext,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it } from "vitest";
import { avatarFrames } from "./avatar-sprite";
import { DEFAULT_TRAITS } from "./avatar-traits";
import { framesToEditOps, spriteToEditOps } from "./sprite-ops";

const SEEDS = ["cat-pizza-race", "crypt-crawler", "falling-pumpkins", "haunted-forest-runner"];
const CTX: EditContext = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };
const load = (name: string): ValidRecipe => {
  const url = new URL(`../../../templates/${name}.json`, import.meta.url);
  const checked = validateRecipe(JSON.parse(readFileSync(fileURLToPath(url), "utf8")), CTX);
  if (!checked.ok) throw new Error(`seed ${name} is not valid`);
  return checked.value;
};

describe("framesToEditOps", () => {
  it("puts a two frame walk into the hero slot of every seed, keeping the animation", () => {
    for (const name of SEEDS) {
      const recipe = load(name);
      const frames = avatarFrames(DEFAULT_TRAITS, recipe.player.size);
      const ops = framesToEditOps(frames, recipe);
      if (!ops.ok) throw new Error(`${name}: ${ops.error.code}`);
      const applied = applyOps(recipe, ops.value, CTX);
      if (!applied.ok) throw new Error(`${name}: applyOps rejected the ops`);
      const slot = applied.value.artSlots.find((a) => a.id === recipe.player.artSlot);
      expect(slot?.frames).toHaveLength(2);
      const per = recipe.player.size === 8 ? 1 : 4;
      expect(slot?.frames.every((f) => f.length === per)).toBe(true);
      const ids = (slot?.frames ?? []).flat();
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("is the same as spriteToEditOps for one frame", () => {
    const recipe = load("haunted-forest-runner");
    const [frame] = avatarFrames(DEFAULT_TRAITS, 16);
    expect(framesToEditOps([frame], recipe)).toEqual(spriteToEditOps(frame, recipe));
  });

  it("refuses no frames, too many frames, and mixed sizes", () => {
    const recipe = load("haunted-forest-runner");
    const [a] = avatarFrames(DEFAULT_TRAITS, 16);
    const [small] = avatarFrames(DEFAULT_TRAITS, 8);
    expect(framesToEditOps([], recipe)).toEqual({ ok: false, error: { code: "bad_tiles" } });
    expect(framesToEditOps([a, a, a, a, a], recipe)).toEqual({
      ok: false,
      error: { code: "bad_tiles" },
    });
    expect(framesToEditOps([a, small], recipe)).toEqual({
      ok: false,
      error: { code: "size_mismatch" },
    });
  });

  it("checks the tile bank for all frames together", () => {
    const recipe = load("haunted-forest-runner");
    const frames = avatarFrames(DEFAULT_TRAITS, 16);
    const filler = Array.from({ length: 250 }, (_, i) => ({ id: `f${i}`, kind: "tile" }));
    const crowded = {
      ...recipe,
      assets: [...recipe.assets.filter((a) => a.kind !== "tile"), ...filler],
    };
    expect(framesToEditOps(frames, crowded)).toEqual({
      ok: false,
      error: { code: "tile_bank_full" },
    });
  });
});
