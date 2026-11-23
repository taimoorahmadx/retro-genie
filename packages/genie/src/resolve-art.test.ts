import { describe, expect, it } from "vitest";
import { GENRES } from "./genres/index";
import type { GenreDef } from "./genres/types";
import { findNounFor, normalizeNoun, resolveArtByTags, spriteWord } from "./resolve-art";
import { makeForm, realLibrary } from "./test-helpers/genre-kit";

const genre = (id: "catcher" | "flapper" | "shooter" | "platformer"): GenreDef =>
  GENRES[id] as GenreDef;

describe("resolveArtByTags", () => {
  const library = realLibrary();

  it('resolves "bat" to bat.flap, for the plural and a describing word too', () => {
    for (const bad of ["bat", "bats", "Evil Bat", "  BAT "]) {
      const { art, notes } = resolveArtByTags(makeForm({ bad }), genre("flapper"), library);
      expect(art.bad).toBe("bat.flap");
      expect(notes.find((note) => note.slot === "bad")).toBeUndefined();
    }
  });

  it("resolves by the name after the dot, with underscores read as spaces", () => {
    const { art } = resolveArtByTags(makeForm({ hero: "pumpkin kid" }), genre("catcher"), library);
    expect(art.hero).toBe("hero.pumpkin_kid");
  });

  it('gives "frog" the fallback and an honest note', () => {
    const { art, notes } = resolveArtByTags(makeForm({ hero: "frog" }), genre("catcher"), library);
    expect(art.hero).toBe("hero.pumpkin_kid");
    expect(notes).toEqual([{ slot: "hero", noun: "frog", used: "pumpkin kid" }]);
  });

  it("gives an empty noun the fallback with no note", () => {
    const { art, notes } = resolveArtByTags(makeForm(), genre("catcher"), library);
    expect(art).toEqual({
      hero: "hero.pumpkin_kid",
      good: "pumpkin.good",
      bad: "pumpkin.rotten",
      shot: null,
    });
    expect(notes).toEqual([]);
  });

  it("only matches a sprite of the slot's size", () => {
    // bat.flap is 16 px, and the catcher's bad slot is 8 px.
    const { art, notes } = resolveArtByTags(makeForm({ bad: "bat" }), genre("catcher"), library);
    expect(library.sprites.get(art.bad)?.size).toBe(8);
    expect(art.bad).not.toBe("bat.flap");
    expect(notes.map((note) => note.slot)).toEqual(["bad"]);
  });

  it("uses no sprite twice, and never a blank one", () => {
    const forms = [
      makeForm({ hero: "kid", good: "pumpkin", bad: "pumpkin" }),
      makeForm({ hero: "ghost", good: "", bad: "", archetype: "shooter", shot: "pumpkin" }),
      makeForm({ hero: "clock", good: "timer", bad: "timer" }),
    ];
    for (const form of forms) {
      for (const id of ["catcher", "shooter", "platformer", "flapper"] as const) {
        const { art } = resolveArtByTags(form, genre(id), library);
        const ids = [art.hero, art.good, art.bad, ...(art.shot === null ? [] : [art.shot])];
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids).not.toContain("clock.blank");
      }
    }
  });

  it("moves a fallback that another slot's match took", () => {
    // wisp.glow is the shooter's fallback for the bad slot, and the hero noun "wisp" takes it first.
    const { art } = resolveArtByTags(makeForm({ hero: "wisp" }), genre("shooter"), library);
    expect(art.hero).toBe("wisp.glow");
    expect(art.bad).not.toBe("wisp.glow");
    expect(library.sprites.get(art.bad)?.size).toBe(8);
  });

  it("gives a shot only to a genre that has a shot slot", () => {
    expect(
      resolveArtByTags(makeForm({ shot: "fireball" }), genre("catcher"), library).art.shot,
    ).toBeNull();
    const shooter = resolveArtByTags(makeForm({ shot: "fireball" }), genre("shooter"), library);
    expect(shooter.art.shot).toBe("candle.flame");
    expect(shooter.notes).toEqual([{ slot: "shot", noun: "fireball", used: "candle" }]);
  });

  it("is the same on every call", () => {
    const form = makeForm({ hero: "cat", good: "pizza", bad: "rival" });
    expect(resolveArtByTags(form, genre("catcher"), library)).toEqual(
      resolveArtByTags(form, genre("catcher"), library),
    );
  });
});

describe("helpers", () => {
  it("normalizes a noun and names a sprite in words", () => {
    expect(normalizeNoun("  Big   FROG ")).toBe("big frog");
    expect(spriteWord("cat.hero")).toBe("cat");
    expect(spriteWord("hero.pumpkin_kid")).toBe("pumpkin kid");
    expect(spriteWord("pumpkin.rotten")).toBe("pumpkin");
  });

  it("finds the first wish word that the library has a sprite of this size for", () => {
    const library = realLibrary();
    expect(findNounFor(["a", "wild", "bats"], 16, library)).toBe("bats");
    expect(findNounFor(["a", "wild", "bats"], 8, library)).toBeNull();
  });
});
