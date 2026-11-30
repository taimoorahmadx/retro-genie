import { describe, expect, it } from "vitest";
import { checkPlayable } from "./play-check";
import { seedEditContext } from "./seeds";

// The headless play check (genie fix 4): the six shelf games pass, and the failures a small model
// makes, which pass validation, do not.
const SHELF = [
  "haunted-forest",
  "crypt-crawler",
  "pumpkin-patch",
  "ghost-flap",
  "graveyard-dash",
  "candy-muncher",
  "star-blaster",
] as const;
const catalog = seedEditContext().catalog;
const recipeOf = (id: string) => {
  const entry = catalog.find((candidate) => candidate.id === id);
  if (entry === undefined) throw new Error(`no ${id}`);
  return structuredClone(entry.recipe) as unknown as Record<string, unknown> & {
    levels: { rows: string[]; start: { x: number; y: number } }[];
    winGoals: unknown[];
  };
};
// The game as plain data, checked again by the validator before the engine sees it.
const asValid = (recipe: unknown) => recipe as Parameters<typeof checkPlayable>[0];

describe("checkPlayable", () => {
  it.each(SHELF)("passes the shelf game %s", (id) => {
    expect(checkPlayable(asValid(recipeOf(id)))).toEqual({ ok: true });
  });

  it("rejects a platformer with no ground: the hero falls into the pit at once", () => {
    const recipe = recipeOf("haunted-forest");
    const level = recipe.levels[0];
    if (level === undefined) throw new Error("no level");
    level.rows = level.rows.map((row) => row.replace(/[^.]/g, "."));
    const verdict = checkPlayable(asValid(recipe));
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.reason).toContain("loses");
  });

  it("rejects a game that is won within four seconds", () => {
    const recipe = recipeOf("haunted-forest");
    recipe.winGoals = [{ type: "survive", frames: 30 }];
    const verdict = checkPlayable(asValid(recipe));
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.reason).toContain("won within");
  });

  it("does not throw on a broken recipe, and rejects it", () => {
    expect(checkPlayable(asValid({}))).toEqual({
      ok: false,
      reason: "the game crashes when it runs",
    });
  });
});
