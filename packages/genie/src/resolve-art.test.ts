import { describe, expect, it } from "vitest";
import { createAssetLibrary } from "./asset-library";
import { GENRES } from "./genres/index";
import type { GenreDef } from "./genres/types";
import {
  findNounFor,
  normalizeNoun,
  resolveArt,
  resolveArtByTags,
  spriteWord,
} from "./resolve-art";
import { makeForm, realLibrary } from "./test-helpers/genre-kit";
import type { Embedder } from "./types";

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

  it('gives "frog" its own sprite and "zebra" the fallback with an honest note', () => {
    const frog = resolveArtByTags(makeForm({ hero: "frog" }), genre("catcher"), library);
    expect(frog.art.hero).toBe("hero.frog_prince");
    expect(frog.notes).toEqual([]);
    const { art, notes } = resolveArtByTags(makeForm({ hero: "zebra" }), genre("catcher"), library);
    expect(art.hero).toBe("hero.pumpkin_kid");
    expect(notes).toEqual([{ slot: "hero", noun: "zebra", used: "pumpkin kid" }]);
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

  it("takes a sprite of either size for a hero, an enemy or a pickup, and the name decides", () => {
    // The shooter's hero slot is 8 px. A 16 px UFO is the noun that was asked for, so it wins.
    const { art, notes } = resolveArtByTags(
      makeForm({ archetype: "shooter", hero: "ufo", bad: "alien" }),
      genre("shooter"),
      library,
    );
    expect(art.hero).toBe("hero.retro_ufo");
    expect(library.sprites.get(art.bad)?.size).toBe(16);
    expect(notes).toEqual([]);
  });

  it("never gives a shot slot a 16 px sprite", () => {
    // bat.flap is 16 px. The shooter's shot slot takes 8 px only, so the bat is not offered.
    const { art } = resolveArtByTags(
      makeForm({ archetype: "shooter", shot: "bat" }),
      genre("shooter"),
      library,
    );
    expect(art.shot === null ? 8 : library.sprites.get(art.shot)?.size).toBe(8);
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
      resolveArtByTags(makeForm({ shot: "candle" }), genre("catcher"), library).art.shot,
    ).toBeNull();
    const shooter = resolveArtByTags(makeForm({ shot: "candle" }), genre("shooter"), library);
    expect(shooter.art.shot).toBe("candle.flame");
    expect(shooter.notes).toEqual([]);
    const missing = resolveArtByTags(makeForm({ shot: "zzz" }), genre("shooter"), library);
    expect(missing.art.shot).toBe("candle.flame");
    expect(missing.notes).toEqual([{ slot: "shot", noun: "zzz", used: "candle" }]);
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
    expect(findNounFor(["a", "zzz", "bats"], [16], library)).toBe("bats");
    expect(findNounFor(["a", "zzz", "qqq"], [8], library)).toBeNull();
  });
});

describe("resolveArt: by meaning (phase 3)", () => {
  const tile = Array.from({ length: 8 }, () => "33333333");
  const fake = createAssetLibrary({
    tiles: { t: tile },
    tileOrder: ["t"],
    sprites: {
      "a.sparrow": { size: 8, label: "sparrow", roles: ["enemy"], tags: ["bird"], frames: [["t"]] },
      "a.owl": { size: 8, label: "owl", roles: ["enemy"], tags: ["night"], frames: [["t"]] },
      "a.acorn": { size: 8, label: "acorn", roles: ["pickup"], tags: ["nut"], frames: [["t"]] },
      "a.kid": {
        size: 16,
        label: "kid",
        roles: ["hero"],
        tags: ["child"],
        frames: [["t", "t", "t", "t"]],
      },
    },
    levelTiles: [],
  } as unknown as Record<string, unknown>);
  const unit = (v: number[]): Float32Array => {
    const length = Math.hypot(...v);
    return Float32Array.from(v.map((x) => x / length));
  };
  const index = new Map<string, Float32Array>([
    ["a.sparrow", unit([1, 0, 0])],
    ["a.owl", unit([0.6, 0.8, 0])],
    ["a.acorn", unit([0, 0, 1])],
    ["a.kid", unit([0, 1, 0])],
  ]);
  const catcher = genre("catcher");
  const embedding = (vectors: Record<string, number[]>) => {
    const calls: string[][] = [];
    const embed = async (texts: readonly string[]) => {
      calls.push([...texts]);
      return texts.map((text) => vectors[text] ?? [0, 0, 0]);
    };
    return { embed, calls };
  };
  const deps = (embed: Embedder, withIndex = true) => ({
    embed,
    ...(withIndex ? { index } : {}),
    timeoutMs: 200,
  });

  it("takes the best match at or above the threshold and says so", async () => {
    const { embed, calls } = embedding({ bat: [1, 0.1, 0] });
    const { art, notes } = await resolveArt(makeForm({ bad: "bat" }), catcher, fake, deps(embed));
    expect(art.bad).toBe("a.sparrow");
    expect(notes).toEqual([{ slot: "bad", noun: "bat", used: "sparrow" }]);
    expect(calls).toEqual([["bat"]]);
  });
  it("sends one batched call for every noun without a name match", async () => {
    const { embed, calls } = embedding({ bat: [1, 0, 0], squirrel: [0, 0.1, 1] });
    const { art } = await resolveArt(
      makeForm({ bad: "bat", good: "squirrel" }),
      catcher,
      fake,
      deps(embed),
    );
    expect(calls).toHaveLength(1);
    expect(art.good).toBe("a.acorn");
    expect(art.bad).toBe("a.sparrow");
  });
  it("falls back, with a note, when every score is below the threshold", async () => {
    const { embed } = embedding({ spaceship: [0, 0, 1] });
    const { art, notes } = await resolveArt(
      makeForm({ bad: "spaceship" }),
      catcher,
      fake,
      deps(embed),
    );
    expect(art.bad).toBe(catcher.slots.bad.fallback);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ slot: "bad", noun: "spaceship" });
  });
  it("never lets a pickup slot take an enemy sprite, however close it is", async () => {
    const { embed } = embedding({ bird: [1, 0, 0] });
    const { art } = await resolveArt(makeForm({ good: "bird" }), catcher, fake, deps(embed));
    expect(art.good).not.toBe("a.sparrow");
    expect(art.good).toBe(catcher.slots.good.fallback);
  });
  it("matches by name without calling the embedder", async () => {
    const { embed, calls } = embedding({});
    const { art, notes } = await resolveArt(makeForm({ bad: "owl" }), catcher, fake, deps(embed));
    expect(art.bad).toBe("a.owl");
    expect(notes).toEqual([]);
    expect(calls).toEqual([]);
  });
  it("gives an empty noun the fallback with no note and no call", async () => {
    const { embed, calls } = embedding({});
    const { art, notes } = await resolveArt(makeForm(), catcher, fake, deps(embed));
    expect(art.bad).toBe(catcher.slots.bad.fallback);
    expect(notes).toEqual([]);
    expect(calls).toEqual([]);
  });
  it("uses the tag path when the embedder throws, and never throws itself", async () => {
    const embed = async (): Promise<never> => {
      throw new Error("down");
    };
    // "sparrow" is an enemy, so only the unfiltered tag path gives it to the pickup slot.
    const result = await resolveArt(makeForm({ good: "sparrow" }), catcher, fake, deps(embed));
    expect(result.art.good).toBe("a.sparrow");
  });
  it("falls back to tags when the embedder is too slow", async () => {
    const slow = () => new Promise<never>(() => {});
    const result = await resolveArt(makeForm({ bad: "zzz" }), catcher, fake, {
      embed: slow,
      index,
      timeoutMs: 20,
    });
    expect(result.art.bad).toBe(catcher.slots.bad.fallback);
  });
  it("does not embed without an index", async () => {
    const { embed, calls } = embedding({ bat: [1, 0, 0] });
    const { art } = await resolveArt(makeForm({ bad: "bat" }), catcher, fake, deps(embed, false));
    expect(calls).toEqual([]);
    expect(art.bad).toBe(catcher.slots.bad.fallback);
  });
  it("uses no sprite twice", async () => {
    const { embed } = embedding({ crow: [1, 0, 0] });
    const form = makeForm({ bad: "crow", hero: "owl" });
    const { art } = await resolveArt(form, catcher, fake, deps(embed));
    const ids = [art.hero, art.good, art.bad];
    expect(new Set(ids).size).toBe(ids.length);
  });
});
