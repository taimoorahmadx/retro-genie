import { validateRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { assemble } from "../assemble";
import { sanitizeForm } from "../director";
import { fallbackArt } from "../resolve-art";
import { buildSay } from "../say-line";
import {
  baseRecipe,
  genreCtx,
  makeForm,
  realLibrary,
  templateJson,
} from "../test-helpers/genre-kit";
import { goalOps, hasSpookyWord, paceOps, SPOOKY_SETTINGS, scaleBy } from "./common";
import { GENRES, genreFor } from "./index";
import type { GenreDef } from "./types";

const ALL: readonly GenreDef[] = Object.values(GENRES).filter(
  (genre): genre is GenreDef => genre !== undefined,
);

const build = (genre: GenreDef, overrides: Parameters<typeof makeForm>[0] = {}, seed = 0) =>
  assemble({
    form: makeForm({ archetype: genre.id, ...overrides }),
    art: fallbackArt(genre),
    seed,
    ctx: genreCtx(),
    library: realLibrary(),
  });

const unwrap = (genre: GenreDef, overrides: Parameters<typeof makeForm>[0] = {}, seed = 0) => {
  const result = build(genre, overrides, seed);
  if (!result.ok) throw new Error(`${genre.id}: ${result.reason}`);
  return result;
};

describe("the five genres", () => {
  it("has the five genres in the table", () => {
    expect(ALL.map((genre) => genre.id).sort()).toEqual(
      ["catcher", "flapper", "platformer", "runner", "shooter"].sort(),
    );
  });

  for (const genre of ALL) {
    it(`${genre.id}: fallback art passes its invariants and validates, without the fallback path`, () => {
      for (let seed = 0; seed < genre.variants; seed += 1) {
        const result = unwrap(genre, {}, seed);
        expect(result.usedFallback).toBe(false);
        expect(genre.invariants(result.recipe)).toBeNull();
        expect(validateRecipe(result.recipe, genreCtx()).ok).toBe(true);
      }
    });

    it(`${genre.id}: the hint fits the screen and the title and skin are applied`, () => {
      expect(genre.controlsHint.length).toBeLessThanOrEqual(20);
      const result = unwrap(genre, { setting: "ocean", title: "Wave Rider" });
      expect(result.recipe.title).toBe("Wave Rider");
      expect(result.recipe.skin.palette).toBe("ocean_blue");
      const first = result.recipe.counters[0];
      expect(first?.label).toBe("flies");
    });

    it(`${genre.id}: every text is short ASCII, and none is spooky outside spooky settings`, () => {
      const result = unwrap(genre, { setting: "ocean" });
      const texts = result.recipe.rules.flatMap((rule) =>
        rule.actions.flatMap((action) => (action.type === "show_text" ? [action.text] : [])),
      );
      expect(texts.length).toBeGreaterThan(0);
      expect(SPOOKY_SETTINGS).toContain("castle");
      for (const text of texts) {
        expect(text.length).toBeLessThanOrEqual(20);
        expect(/^[\x20-\x7e]+$/.test(text)).toBe(true);
        expect(hasSpookyWord(text)).toBe(false);
      }
      // The game start text is how to play.
      expect(texts).toContain(genre.controlsHint);
    });
  }

  it("a base template is never changed by building from it", () => {
    const before = JSON.stringify(baseRecipe("pumpkin-patch"));
    unwrap(GENRES.catcher as GenreDef, { pace: "wild", extras: ["timer"] });
    expect(JSON.stringify(baseRecipe("pumpkin-patch"))).toBe(before);
  });
});

describe("shooter", () => {
  const shooter = GENRES.shooter as GenreDef;

  it("has shoot on, a valid shot and the rule that scores a hit", () => {
    const { recipe } = unwrap(shooter);
    expect(recipe.player.abilities).toContain("shoot");
    expect(recipe.player.control).toBe("platform");
    const shot = recipe.entityDefs.find((def) => def.id === recipe.player.projectileDef);
    expect(shot?.kind).toBe("projectile");
    expect(shot?.size).toBe(8);
    const hit = recipe.rules.find(
      (rule) =>
        rule.trigger.type === "touch" &&
        rule.actions.some((action) => action.type === "add_counter") &&
        rule.actions.some((action) => action.type === "destroy") &&
        rule.actions.some((action) => action.type === "play_sound"),
    );
    expect(hit).toBeDefined();
  });

  it("brings bad things in from the right edge, late and few", () => {
    const { recipe } = unwrap(shooter);
    const level = recipe.levels[0];
    const bad = level?.spawners.filter(
      (spawner) => recipe.entityDefs.find((def) => def.id === spawner.def)?.kind === "enemy",
    );
    expect(bad?.length).toBeGreaterThan(0);
    for (const spawner of bad ?? []) {
      expect(spawner.x).toBe((level?.width ?? 0) - 1);
      expect(spawner.startFrames).toBeGreaterThanOrEqual(90);
      expect(spawner.maxAlive).toBeLessThanOrEqual(6);
    }
    for (const def of recipe.entityDefs.filter((candidate) => candidate.kind === "enemy")) {
      const move = def.behaviors[0];
      expect(move?.type === "drift" && move.vx < 0).toBe(true);
    }
  });

  it("keeps health between 3 and 5 at every pace and never has dash with shoot", () => {
    for (const pace of ["calm", "normal", "wild"] as const) {
      const { recipe } = unwrap(shooter, { pace });
      expect(recipe.player.health).toBeGreaterThanOrEqual(3);
      expect(recipe.player.health).toBeLessThanOrEqual(5);
      expect(recipe.player.abilities.includes("dash")).toBe(false);
    }
    // A dash that reaches the genre anyway is ignored, because B is the shoot button.
    const { recipe } = unwrap(shooter, { extras: ["dash"] });
    expect(recipe.player.abilities).toContain("shoot");
    expect(recipe.player.abilities).not.toContain("dash");
  });

  it("scores the goal the form asks for", () => {
    const { recipe } = unwrap(shooter, { goalCount: 23 });
    expect(recipe.winGoals).toEqual([{ type: "reach_counter", counter: "score", value: 23 }]);
  });
});

describe("pace", () => {
  const catcher = GENRES.catcher as GenreDef;
  const fallSpeed = (pace: "calm" | "normal" | "wild"): number => {
    const { recipe } = unwrap(catcher, { pace });
    const drift = recipe.entityDefs.find((def) => def.id === "good_1")?.behaviors[0];
    return drift?.type === "drift" ? drift.vy : 0;
  };
  const gap = (pace: "calm" | "normal" | "wild"): number => {
    const { recipe } = unwrap(catcher, { pace });
    return recipe.levels[0]?.spawners.find((spawner) => spawner.id === "rotten")?.everyFrames ?? 0;
  };

  it("wild raises speeds and calm lowers them, with whole numbers", () => {
    expect(fallSpeed("wild")).toBeGreaterThan(fallSpeed("normal"));
    expect(fallSpeed("calm")).toBeLessThan(fallSpeed("normal"));
    expect(fallSpeed("normal")).toBe(130);
    expect(fallSpeed("wild")).toBe(169);
    expect(fallSpeed("calm")).toBe(98);
  });

  it("wild spawns more often and calm less often", () => {
    expect(gap("wild")).toBeLessThan(gap("normal"));
    expect(gap("calm")).toBeGreaterThan(gap("normal"));
  });

  it("paceOps leaves a normal game alone and only touches hazards and collectibles", () => {
    const base = baseRecipe("graveyard-dash");
    expect(paceOps(base, "normal")).toEqual([]);
    const ops = paceOps(base, "wild") as { path: string[] }[];
    const touched = ops.filter((op) => op.path[0] === "entityDefs").map((op) => op.path[1]);
    expect(touched).toEqual(["bat", "bat_late"]);
  });

  it("never turns a speed that was not zero into zero", () => {
    expect(scaleBy(1, "calm")).toBe(1);
    expect(scaleBy(-1, "calm")).toBe(-1);
    expect(scaleBy(0, "wild")).toBe(0);
  });
});

describe("extras", () => {
  it("double_jump and dash add the ability, low_gravity lowers every gravity, timer adds a limit", () => {
    const platformer = GENRES.platformer as GenreDef;
    const { recipe } = unwrap(platformer, { extras: ["double_jump", "dash"] });
    expect(recipe.player.abilities).toEqual(
      expect.arrayContaining(["jump", "double_jump", "dash"]),
    );
    expect(recipe.player.dashSpeed).toBeGreaterThan(0);

    const flapper = GENRES.flapper as GenreDef;
    const low = unwrap(flapper, { extras: ["low_gravity"] }).recipe;
    expect(low.world.gravity).toBeLessThan(32);
    // The rule that sets the gravity back must not undo it.
    const back = low.rules.find((rule) => rule.id === "hover_end_tap")?.actions[0];
    expect(back?.type === "set_gravity" && back.gravity).toBe(low.world.gravity);

    const catcher = GENRES.catcher as GenreDef;
    const timed = unwrap(catcher, { extras: ["timer"] }).recipe;
    expect(timed.loseGoals).toEqual([{ type: "timer_out", frames: 5400 }]);
  });

  it("reports a dropped extra by name when there is room", () => {
    const sanitized = sanitizeForm(
      makeForm({ archetype: "flapper", extras: ["dash", "low_gravity"] }),
    );
    expect(sanitized.droppedExtras).toEqual(["dash"]);
    expect(sanitized.form.extras).toEqual(["low_gravity"]);
    expect(buildSay(sanitized.form, [], sanitized.droppedExtras)).toContain("dash");
  });
});

describe("goalOps", () => {
  it("sets a counted goal for the counted archetypes only", () => {
    const base = baseRecipe("pumpkin-patch");
    expect(goalOps(base, makeForm({ archetype: "catcher", goalCount: 9 }))).toHaveLength(1);
    expect(goalOps(base, makeForm({ archetype: "runner", goalCount: 9 }))).toEqual([]);
  });
});

describe("the reskinned genres keep their base", () => {
  const rowsOf = (id: string): string[][] =>
    (templateJson(id) as { levels: { rows: string[] }[] }).levels.map((level) => level.rows);

  const cases: readonly [GenreDef, string][] = [
    [GENRES.platformer as GenreDef, "haunted-forest"],
    [GENRES.runner as GenreDef, "graveyard-dash"],
    [GENRES.flapper as GenreDef, "ghost-flap"],
  ];
  for (const [genre, template] of cases) {
    it(`${genre.id}: levels, controls and placements are the template's`, () => {
      for (let seed = 0; seed < genre.variants; seed += 1) {
        const { recipe } = unwrap(genre, { pace: "wild", extras: [] }, seed);
        expect(recipe.levels.map((level) => level.rows)).toEqual(rowsOf(template));
        const base = baseRecipe(template);
        expect(recipe.player.control).toBe(base.player.control);
        expect(recipe.levels.map((level) => level.placements)).toEqual(
          base.levels.map((level) => level.placements),
        );
      }
    });
  }

  it("maps the archetypes without a genre of their own to a stand-in", () => {
    expect(genreFor("maze_chase").id).toBe("platformer");
    expect(genreFor("key_hunt").id).toBe("platformer");
    expect(genreFor("dodger").id).toBe("flapper");
    expect(genreFor("race").id).toBe("runner");
  });
});
