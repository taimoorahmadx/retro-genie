import { type Recipe, validateRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { assemble } from "../assemble";
import { tilesForRole } from "../asset-library";
import { sanitizeForm } from "../director";
import { fallbackArt } from "../resolve-art";
import { buildSay } from "../say-line";
import { SETTING_TABLE } from "../settings";
import {
  baseRecipe,
  genreCtx,
  makeForm,
  realLibrary,
  templateJson,
} from "../test-helpers/genre-kit";
import { goalOps, hasSpookyWord, paceOps, reskinTiles, SPOOKY_SETTINGS, scaleBy } from "./common";
import { GENRES } from "./index";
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

describe("the nine genres", () => {
  it("has the nine genres in the table", () => {
    expect(ALL.map((genre) => genre.id).sort()).toEqual(
      [
        "catcher",
        "dodger",
        "flapper",
        "key_hunt",
        "maze_chase",
        "platformer",
        "race",
        "runner",
        "shooter",
      ].sort(),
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
});

describe("maze_chase", () => {
  const maze = GENRES.maze_chase as GenreDef;
  it("keeps the five mazes, the collect-all goal and an 8 px hero that fits the corridors", () => {
    const { recipe } = unwrap(maze, { setting: "candy" });
    const base = baseRecipe("candy-muncher");
    expect(recipe.levels.map((level) => level.rows)).toEqual(
      base.levels.map((level) => level.rows),
    );
    expect(recipe.winGoals).toEqual([{ type: "collect_all", kind: "coin" }]);
    expect(recipe.player.control).toBe("four_way");
    expect(recipe.player.size).toBe(8);
  });
  it("puts the pellet and chaser art in the slots and keeps the power candy art", () => {
    const art = { hero: "cat.hero", good: "pizza.slice", bad: "enemy.slime_blob", shot: null };
    const result = assemble({
      form: makeForm({ archetype: "maze_chase" }),
      art,
      seed: 0,
      ctx: genreCtx(),
      library: realLibrary(),
    });
    if (!result.ok) throw new Error(result.reason);
    const base = baseRecipe("candy-muncher");
    const slotFrames = (recipe: typeof base, id: string) =>
      recipe.artSlots.find((slot) => slot.id === id)?.frames;
    expect(slotFrames(result.recipe, "power_art")).toEqual(slotFrames(base, "power_art"));
    expect(slotFrames(result.recipe, "candy_art")).not.toEqual(slotFrames(base, "candy_art"));
    expect(slotFrames(result.recipe, "ghost_art")?.[0]).toHaveLength(4);
  });
  it("makes the chasers faster when wild and slower when calm", () => {
    const speed = (pace: "calm" | "normal" | "wild"): number => {
      const def = unwrap(maze, { pace }).recipe.entityDefs.find((d) => d.id === "ghost_mid");
      const seek = def?.behaviors[0];
      return seek?.type === "seek" ? seek.speed : 0;
    };
    expect(speed("wild")).toBeGreaterThan(speed("normal"));
    expect(speed("calm")).toBeLessThan(speed("normal"));
  });
  it("fails its invariants when a sweet is walled in", () => {
    const { recipe } = unwrap(maze);
    const broken = structuredClone(recipe);
    const level = broken.levels[0];
    if (level === undefined) throw new Error("no level");
    const pellet = level.placements.find((placement) => placement.def === "candy");
    if (pellet === undefined) throw new Error("no pellet");
    // The corner of the HUD wall.
    pellet.x = 0;
    pellet.y = 0;
    expect(maze.invariants(broken)).toMatch(/cannot be reached/);
  });
});

describe("key_hunt", () => {
  const hunt = GENRES.key_hunt as GenreDef;
  it("keeps the six floors, keys and doors, and says what to do", () => {
    const { recipe } = unwrap(hunt, { setting: "castle" });
    const base = baseRecipe("crypt-crawler");
    expect(recipe.levels.map((level) => level.rows)).toEqual(
      base.levels.map((level) => level.rows),
    );
    expect(recipe.winGoals).toEqual([{ type: "reach_exit", area: "exit_6" }]);
    const texts = recipe.rules.flatMap((rule) =>
      rule.actions.flatMap((action) => (action.type === "show_text" ? [action.text] : [])),
    );
    expect(texts).toContain("Find the key!");
  });
  it("keeps the art of the key and the door, and swaps the treasure and the hunters", () => {
    const art = {
      hero: "hero.frog_prince",
      good: "pizza.slice",
      bad: "enemy.skater_skull",
      shot: null,
    };
    const result = assemble({
      form: makeForm({ archetype: "key_hunt" }),
      art,
      seed: 0,
      ctx: genreCtx(),
      library: realLibrary(),
    });
    if (!result.ok) throw new Error(result.reason);
    const base = baseRecipe("crypt-crawler");
    const frames = (recipe: typeof base, id: string) =>
      recipe.artSlots.find((slot) => slot.id === id)?.frames;
    expect(frames(result.recipe, "key_art")).toEqual(frames(base, "key_art"));
    expect(frames(result.recipe, "door_art")).toEqual(frames(base, "door_art"));
    expect(frames(result.recipe, "candle_art")).not.toEqual(frames(base, "candle_art"));
    expect(frames(result.recipe, "haunt_art")).not.toEqual(frames(base, "haunt_art"));
  });
});

describe("dodger", () => {
  const dodger = GENRES.dodger as GenreDef;
  it("hunts the hero with every bad thing and rewards a pickup", () => {
    const { recipe } = unwrap(dodger);
    expect(recipe.player.control).toBe("four_way");
    expect(recipe.winGoals).toEqual([{ type: "survive", frames: 600 }]);
    for (const def of recipe.entityDefs.filter((candidate) => candidate.role === "hazard")) {
      expect(def.behaviors.some((behavior) => behavior.type === "seek")).toBe(true);
    }
    expect(recipe.entityDefs.some((def) => def.reward?.counter === "score")).toBe(true);
  });
  it("keeps every hunter at the far side of the room from the hero", () => {
    for (let seed = 0; seed < dodger.variants; seed += 1) {
      const level = unwrap(dodger, {}, seed).recipe.levels[0];
      for (const placement of level?.placements ?? []) {
        const dx = placement.x - (level?.start.x ?? 0);
        const dy = placement.y - (level?.start.y ?? 0);
        expect(dx * dx + dy * dy).toBeGreaterThanOrEqual(25);
      }
    }
  });
});

describe("race", () => {
  const race = GENRES.race as GenreDef;
  it("wins at the goal count and loses when the rival reaches it", () => {
    const { recipe } = unwrap(race, { goalCount: 21 });
    expect(recipe.winGoals).toEqual([{ type: "reach_counter", counter: "me", value: 21 }]);
    expect(recipe.loseGoals).toEqual([{ type: "reach_counter", counter: "rival", value: 21 }]);
    expect(
      recipe.rules.some((rule) =>
        rule.actions.some((action) => action.type === "win" || action.type === "lose"),
      ),
    ).toBe(false);
  });
  it("makes the rival chase the nearest pickup, faster when wild", () => {
    const speed = (pace: "calm" | "normal" | "wild"): number => {
      const seek = unwrap(race, { pace }).recipe.entityDefs.find((d) => d.id === "rival_cat")
        ?.behaviors[0];
      return seek?.type === "seek" ? seek.speed : 0;
    };
    expect(speed("calm")).toBeLessThan(speed("normal"));
    expect(speed("wild")).toBeGreaterThan(speed("normal"));
  });
});

describe("reskinTiles", () => {
  const library = realLibrary();
  const base = baseRecipe("pumpkin-patch");
  const roles = (GENRES.catcher as GenreDef).tileRoles;
  const rowsOf = (recipe: Recipe, id: string) =>
    recipe.assets.find((asset) => asset.id === id && asset.kind === "tile");
  it("keeps every asset id and every level, and changes the rows of the roles", () => {
    const lava = reskinTiles(base, SETTING_TABLE.lava, library, roles, 3);
    expect(lava.assets.map((asset) => asset.id)).toEqual(base.assets.map((asset) => asset.id));
    expect(lava.levels).toEqual(base.levels);
    // The sky of both is empty, so only the ground and the wall are told apart.
    for (const id of ["grs", "drt"]) {
      expect(JSON.stringify(rowsOf(lava, id))).not.toBe(JSON.stringify(rowsOf(base, id)));
    }
    // Tiles with no role keep their rows.
    expect(rowsOf(lava, "hil")).toEqual(rowsOf(base, "hil"));
  });
  it("gives each role the rows of the setting's tile of that role", () => {
    const snow = reskinTiles(base, SETTING_TABLE.snow, library, roles, 0);
    const ground = library.tiles.get("snow.ground");
    expect((rowsOf(snow, "grs") as { rows: string[] }).rows).toEqual(ground);
  });
  it("does not change the recipe it is given", () => {
    const before = JSON.stringify(base);
    reskinTiles(base, SETTING_TABLE.ocean, library, roles, 1);
    expect(JSON.stringify(base)).toBe(before);
  });
  it("keeps the old rows for a role the tileset lacks", () => {
    const bare = reskinTiles(
      base,
      { ...SETTING_TABLE.lava, tileset: "no_such_set" },
      library,
      roles,
      0,
    );
    expect(bare.assets).toEqual(base.assets);
  });
  it("has a tile of every role the genres use in each of the nine new tilesets", () => {
    for (const id of [
      "swamp",
      "space",
      "lava",
      "snow",
      "castle",
      "ocean",
      "desert",
      "candy",
      "city",
    ] as const) {
      expect(SETTING_TABLE[id].tileset).toBe(id);
      for (const role of ["sky", "ground", "platform", "wall", "hazard"] as const) {
        expect(tilesForRole(library, id, role), `${id} ${role}`).not.toHaveLength(0);
      }
    }
  });
  it("is used by the assembler: a lava game has the lava ground", () => {
    const { recipe } = unwrap(GENRES.catcher as GenreDef, { setting: "lava" });
    expect((rowsOf(recipe, "grs") as { rows: string[] }).rows).toEqual(
      library.tiles.get("lava.ground"),
    );
  });
});
