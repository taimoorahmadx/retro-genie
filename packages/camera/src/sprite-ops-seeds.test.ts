// Integration test: the ops of spriteToEditOps are accepted by the real applyOps for each of the
// four seed recipes. This file may import @retrogenie/schema (a devDependency); src files may not.
// Spec: camera-to-sprite, task 1.4. Requirements 4.2 (compile-time view check) and 4.12.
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
import { photoToSprite } from "./photo-to-sprite";
import { type SpriteEditOp, type SpriteRecipeView, spriteToEditOps } from "./sprite-ops";
import type { SpriteSize, SpriteTiles } from "./types";

const SEEDS = [
  "cat-pizza-race",
  "crypt-crawler",
  "falling-pumpkins",
  "haunted-forest-runner",
] as const;

const CTX: EditContext = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };

const loadSeed = (name: string): ValidRecipe => {
  const url = new URL(`../../../templates/${name}.json`, import.meta.url);
  const raw: unknown = JSON.parse(readFileSync(fileURLToPath(url), "utf8"));
  const checked = validateRecipe(raw, CTX);
  if (!checked.ok) throw new Error(`seed ${name} is not valid: ${JSON.stringify(checked.error)}`);
  return checked.value;
};

// A fixed 32 x 32 opaque picture with a diagonal ramp and a dark block, so every shade can occur.
const fixedPhoto = () => {
  const width = 32;
  const height = 32;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dark = x >= 8 && x < 20 && y >= 6 && y < 22;
      const gray = dark ? 40 + ((x * 5 + y * 3) % 30) : (x * 4 + y * 3 + ((x * y) % 7)) % 256;
      const at = (y * width + x) * 4;
      data[at] = gray;
      data[at + 1] = gray;
      data[at + 2] = gray;
      data[at + 3] = 255;
    }
  }
  return { width, height, data };
};

const makeTiles = (size: SpriteSize): SpriteTiles => {
  const result = photoToSprite(fixedPhoto(), { size, visibleShadesOnly: true });
  if (!result.ok) throw new Error(`photoToSprite failed: ${result.error.code}`);
  return result.value;
};

const rowsOf = (tile: readonly number[]): string[] =>
  Array.from({ length: 8 }, (_, y) => tile.slice(y * 8, y * 8 + 8).join(""));

// The parameter type is the compile-time check that a real ValidRecipe fits SpriteRecipeView.
const buildOps = (
  tiles: SpriteTiles,
  recipe: SpriteRecipeView,
  options?: { readonly slotId?: string },
): readonly SpriteEditOp[] => {
  const result = spriteToEditOps(tiles, recipe, options);
  if (!result.ok) throw new Error(`spriteToEditOps failed: ${result.error.code}`);
  return result.value;
};

const newIdsOf = (ops: readonly SpriteEditOp[]): string[] =>
  ops.flatMap((op) => (op.type === "add" ? [op.entry.id] : []));

describe("spriteToEditOps with the four seed recipes and the real applyOps", () => {
  for (const name of SEEDS) {
    describe(name, () => {
      const recipe = loadSeed(name);

      it("is accepted by applyOps and puts one frame of the new ids into the player slot", () => {
        const tiles = makeTiles(recipe.player.size);
        const ops = buildOps(tiles, recipe);
        const applied = applyOps(recipe, ops, CTX);
        if (!applied.ok) throw new Error(`applyOps rejected: ${JSON.stringify(applied.error)}`);
        const next = applied.value;

        const ids = newIdsOf(ops);
        expect(ids).toHaveLength(recipe.player.size === 8 ? 1 : 4);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) expect(recipe.assets.some((a) => a.id === id)).toBe(false);

        const slot = next.artSlots.find((s) => s.id === recipe.player.artSlot);
        expect(slot?.frames).toEqual([ids]);

        ids.forEach((id, n) => {
          const asset = next.assets.find((a) => a.id === id);
          expect(asset?.kind).toBe("tile");
          const tile = tiles.tiles[n];
          if (asset?.kind !== "tile" || tile === undefined) throw new Error("tile asset missing");
          expect(asset.rows).toEqual(rowsOf(tile));
        });

        expect(next.assets).toHaveLength(recipe.assets.length + ids.length);
        expect(validateRecipe(next, CTX).ok).toBe(true);
      });

      it("leaves every other art slot as it was", () => {
        const ops = buildOps(makeTiles(recipe.player.size), recipe);
        const applied = applyOps(recipe, ops, CTX);
        if (!applied.ok) throw new Error(`applyOps rejected: ${JSON.stringify(applied.error)}`);
        for (const before of recipe.artSlots) {
          if (before.id === recipe.player.artSlot) continue;
          expect(applied.value.artSlots.find((s) => s.id === before.id)).toEqual(before);
        }
      });

      it("does not change the recipe that was passed in", () => {
        const before = structuredClone(recipe);
        const ops = buildOps(makeTiles(recipe.player.size), recipe);
        applyOps(recipe, ops, CTX);
        expect(recipe).toEqual(before);
      });

      it("is accepted for an explicit slotId whose first frame holds one tile", () => {
        const other = recipe.artSlots.find(
          (s) => s.id !== recipe.player.artSlot && s.frames[0]?.length === 1,
        );
        if (other === undefined) throw new Error("seed has no other one-tile slot");
        const tiles = makeTiles(8);
        const ops = buildOps(tiles, recipe, { slotId: other.id });
        const applied = applyOps(recipe, ops, CTX);
        if (!applied.ok) throw new Error(`applyOps rejected: ${JSON.stringify(applied.error)}`);
        const slot = applied.value.artSlots.find((s) => s.id === other.id);
        expect(slot?.frames).toEqual([newIdsOf(ops)]);
        const own = applied.value.artSlots.find((s) => s.id === recipe.player.artSlot);
        expect(own?.frames).toEqual(recipe.artSlots.find((s) => s.id === own?.id)?.frames);
      });

      it("gives ops that applyOps accepts a second time on the result, with fresh ids", () => {
        const tiles = makeTiles(recipe.player.size);
        const first = applyOps(recipe, buildOps(tiles, recipe), CTX);
        if (!first.ok) throw new Error("first apply failed");
        const secondOps = buildOps(tiles, first.value);
        const firstIds = newIdsOf(buildOps(tiles, recipe));
        for (const id of newIdsOf(secondOps)) expect(firstIds).not.toContain(id);
        const second = applyOps(first.value, secondOps, CTX);
        expect(second.ok).toBe(true);
      });
    });
  }
});
