import { applyOps, type ValidRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { explainDroppedSwap, reTheme } from "./retheme";
import { baseRecipe, genreCtx, realLibrary } from "./test-helpers/genre-kit";

// D-113: a sprite of the other size resizes the slot and everything that uses it.
const LIBRARY = realLibrary();
const swap = (slot: string, sprite: string): unknown => ({ type: "swap_art", slot, sprite });
const run = (base: ValidRecipe, ops: readonly unknown[]): ValidRecipe => {
  const themed = reTheme(ops, { base, library: LIBRARY }, { newTitle: null });
  const applied = applyOps(base, themed, genreCtx());
  if (!applied.ok) throw new Error(JSON.stringify(applied.error));
  return applied.value;
};

describe("reTheme: a sprite of another size", () => {
  it("grows an 8 px hero to 16 px, one tile higher, and the game still validates", () => {
    const base = baseRecipe("rival-race");
    const level = base.levels[0];
    const next = run(base, [swap("hero_art", "hero.retro_ufo")]);
    expect(next.player.size).toBe(16);
    expect(next.levels[0]?.start.y).toBe((level?.start.y ?? 0) - 1);
    expect(next.artSlots.find((slot) => slot.id === "hero_art")?.frames[0]).toHaveLength(4);
  });

  it("grows the enemies of a slot too, and moves their placements and spawners up a tile", () => {
    const base = baseRecipe("shoot-bats");
    const before = base.levels[0]?.placements.map((p) => p.y) ?? [];
    const next = run(base, [swap("bat_art", "bat.flap")]);
    expect(next.entityDefs.find((def) => def.id === "bat")?.size).toBe(16);
    expect(next.entityDefs.find((def) => def.id === "bolt")?.size).toBe(8);
    const after = next.levels[0]?.placements.map((p) => p.y) ?? [];
    expect(after).toEqual(before.map((y) => Math.max(0, y - 1)));
  });

  it("keeps the shot slot at 8 px: a 16 px swap there is dropped", () => {
    const base = baseRecipe("shoot-bats");
    const ops = reTheme(
      [swap("bolt_art", "bat.flap")],
      { base, library: LIBRARY },
      { newTitle: null },
    );
    expect(ops).toEqual([]);
    expect(explainDroppedSwap(swap("bolt_art", "bat.flap"), { base, library: LIBRARY })).toContain(
      "holds shots",
    );
  });

  it("keeps the hero of a maze at 8 px", () => {
    const base = baseRecipe("candy-muncher");
    const ops = reTheme(
      [swap(base.player.artSlot, "hero.retro_ufo")],
      { base, library: LIBRARY },
      { newTitle: null },
    );
    expect(ops).toEqual([]);
  });

  it("shrinks a 16 px hero to an 8 px sprite, one tile lower", () => {
    const base = baseRecipe("haunted-forest");
    const level = base.levels[0];
    const next = run(base, [swap(base.player.artSlot, "cat.hero")]);
    expect(next.player.size).toBe(8);
    expect(next.levels[0]?.start.y).toBe((level?.start.y ?? 0) + 1);
  });

  it("fits in one reply: a five-level forest resized takes few ops, not one per placement", () => {
    const base = baseRecipe("haunted-forest");
    const ops = reTheme(
      [
        swap("wisp_art", "bat.flap"),
        swap("gloom_art", "bat.flap"),
        swap("coin_art", "hero.retro_ufo"),
      ],
      { base, library: LIBRARY },
      { newTitle: null },
    );
    expect(ops.length).toBeLessThanOrEqual(40);
    const applied = applyOps(base, ops, genreCtx());
    expect(applied.ok).toBe(true);
  });

  it("leaves a same-size swap exactly as it was: no size, no position ops", () => {
    const base = baseRecipe("rival-race");
    const ops = reTheme(
      [swap("hero_art", "cat.hero")],
      { base, library: LIBRARY },
      { newTitle: null },
    );
    const touched = JSON.stringify(ops);
    expect(touched).not.toContain('"size"');
    expect(touched).not.toContain('"start"');
  });
});
