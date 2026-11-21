// Shelf art probes: the player is a 1-tile or 4-tile hero, and haunted-forest keeps scenery in
// the top half of its levels instead of an empty sky void.
// Spec: arcade-shelf, task 5.2 (art polish).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cartridgeSizeFns } from "@retrogenie/cartridge";
import { SCHEMA_LIMITS, type ValidRecipe, validateRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { readRecipeDir } from "./health-kit";

const SHELF_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "templates", "shelf");

// The blank glyph that every shelf legend maps to the sky tile.
const SKY_GLYPH = ".";
const SCENERY_ROWS = 8;

// The real counts in rows 0 to 7 are 134, 151, 206, 172, 198 and 215 non-sky cells per level
// (of 96 * 8 = 768). The version before the polish had 0 in every level. About half of the
// smallest real count (67) leaves room for later map tweaks, while 60 is still far above the
// handful of cells that a lone cloud or a stray tree top would give.
const MIN_SCENERY_CELLS = 60;

function validate(file: string, input: unknown): ValidRecipe {
  const result = validateRecipe(input, {
    catalog: [],
    limits: SCHEMA_LIMITS,
    sizeFns: cartridgeSizeFns,
  });
  if (!result.ok) {
    const first = result.error.slice(0, 5).map((e) => `${e.code} at ${JSON.stringify(e.path)}`);
    throw new Error(`${file}: validateRecipe failed: ${first.join("; ")}`);
  }
  return result.value;
}

const shelf = readRecipeDir(SHELF_DIR).map((entry) => ({
  id: entry.id,
  recipe: validate(entry.file, entry.json),
}));

describe("shelf art", () => {
  it("every shelf game has a player size of 8 or 16, and haunted-forest has 16", () => {
    expect(shelf.length).toBeGreaterThan(0);
    for (const { id, recipe } of shelf) {
      expect([8, 16], `${id}: player.size`).toContain(recipe.player.size);
    }
    const forest = shelf.find((entry) => entry.id === "haunted-forest");
    expect(forest, "haunted-forest is on the shelf").toBeDefined();
    expect(forest?.recipe.player.size).toBe(16);
  });

  it("haunted-forest: top 8 rows of every level carry scenery (not an empty sky void)", () => {
    const forest = shelf.find((entry) => entry.id === "haunted-forest");
    expect(forest, "haunted-forest is on the shelf").toBeDefined();
    if (forest === undefined) return;
    expect(forest.recipe.levels).toHaveLength(6);
    for (const level of forest.recipe.levels) {
      let scenery = 0;
      for (const row of level.rows.slice(0, SCENERY_ROWS)) {
        for (const glyph of row) if (glyph !== SKY_GLYPH) scenery++;
      }
      expect(scenery, `${level.id}: non-sky cells in rows 0 to 7`).toBeGreaterThanOrEqual(
        MIN_SCENERY_CELLS,
      );
    }
  });
});
