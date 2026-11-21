// Pattern health: every Pattern_Recipe in templates/patterns/ must match the index, be valid,
// fit one screen, boot headless, stay inside the prompt byte budget, and show its one mechanic.
// Spec: arcade-shelf, task 3.2. Requirements 7.1 to 7.5, 8.4, 5.5; design C2, C10 (R7 rows), D-107.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalize, cartridgeSizeFns } from "@retrogenie/cartridge";
import { LIMITS } from "@retrogenie/console";
import { createPatternCatalog, PATTERN_BYTES_MAX } from "@retrogenie/genie";
import {
  ABILITIES,
  type Ability,
  CONTROL_STYLES,
  type ControlStyle,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { bootRun, INPUT_LOGS, readRecipeDir } from "./health-kit";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PATTERN_DIR = join(ROOT, "templates", "patterns");
const SHELF_DIR = join(ROOT, "templates", "shelf");
const FRAMES = 600;

// The 11 ids of the C2 table, in index order.
const PATTERN_IDS = [
  "platform-coins",
  "feather-double-jump",
  "auto-run-spikes",
  "flap-gaps",
  "catch-falling",
  "key-door-maze",
  "dash-escape",
  "phase-potion",
  "shoot-bats",
  "rival-race",
  "power-candy-chase",
] as const;

// The six Wave 1 Shelf_Ids (R3.1). Pattern ids must never collide with them (R5.5).
const WAVE1_IDS = [
  "haunted-forest",
  "crypt-crawler",
  "pumpkin-patch",
  "ghost-flap",
  "graveyard-dash",
  "candy-muncher",
] as const;

// Control style per pattern, from the coverage line of C2 (R7.4).
const CONTROL_BY_PATTERN: Readonly<Record<(typeof PATTERN_IDS)[number], ControlStyle>> = {
  "platform-coins": "platform",
  "feather-double-jump": "platform",
  "auto-run-spikes": "auto_run",
  "flap-gaps": "flap",
  "catch-falling": "platform",
  "key-door-maze": "four_way",
  "dash-escape": "four_way",
  "phase-potion": "four_way",
  "shoot-bats": "platform",
  "rival-race": "four_way",
  "power-candy-chase": "four_way",
};

// Patterns that must hold each ability, counted over the start abilities and over
// `toggle_ability ... on: true` targets (C2 coverage line, R7.4).
const ABILITY_PATTERNS: Readonly<Record<Ability, readonly string[]>> = {
  jump: ["platform-coins", "feather-double-jump", "auto-run-spikes", "shoot-bats"],
  double_jump: ["feather-double-jump"],
  dash: ["dash-escape"],
  phase: ["phase-potion"],
  shoot: ["shoot-bats"],
};

const patternFiles = readRecipeDir(PATTERN_DIR);
const shelfFiles = readRecipeDir(SHELF_DIR);
const indexJson: unknown = JSON.parse(readFileSync(join(PATTERN_DIR, "_index.json"), "utf8"));

const validated = new Map<string, ValidRecipe>();
function recipeOf(file: string, input: unknown): ValidRecipe {
  const cached = validated.get(file);
  if (cached !== undefined) return cached;
  const result = validateRecipe(input, {
    catalog: [],
    limits: SCHEMA_LIMITS,
    sizeFns: cartridgeSizeFns,
  });
  if (!result.ok) {
    const first = result.error.slice(0, 5).map((e) => `${e.code} at ${JSON.stringify(e.path)}`);
    throw new Error(`${file}: validateRecipe failed: ${first.join("; ")}`);
  }
  validated.set(file, result.value);
  return result.value;
}

function patternRecipe(id: string): ValidRecipe {
  const entry = patternFiles.find((candidate) => candidate.id === id);
  if (entry === undefined) throw new Error(`templates/patterns/${id}.json does not exist`);
  return recipeOf(entry.file, entry.json);
}

function allRecipes(): { id: string; recipe: ValidRecipe }[] {
  return patternFiles.map((entry) => ({ id: entry.id, recipe: recipeOf(entry.file, entry.json) }));
}

function abilitiesOf(recipe: ValidRecipe): Set<Ability> {
  const found = new Set<Ability>(recipe.player.abilities);
  for (const rule of recipe.rules) {
    for (const action of rule.actions) {
      if (action.type === "toggle_ability" && action.on) found.add(action.ability);
    }
  }
  return found;
}

function actionsOf(recipe: ValidRecipe) {
  return recipe.rules.flatMap((rule) => rule.actions);
}

function hasLifetimeDef(recipe: ValidRecipe): boolean {
  return recipe.entityDefs.some((def) => def.behaviors.some((b) => b.type === "lifetime"));
}

function hasEntityDestroyedRule(recipe: ValidRecipe): boolean {
  return recipe.rules.some((rule) => rule.trigger.type === "entity_destroyed");
}

// A seek behavior whose target is a collectible, by kind or by def (R7.5).
function seeksCollectible(recipe: ValidRecipe): boolean {
  const collectibles = recipe.entityDefs.filter((def) => def.role === "collectible");
  const kinds = new Set<string>(collectibles.map((def) => def.kind));
  const ids = new Set<string>(collectibles.map((def) => def.id));
  return recipe.entityDefs.some((def) =>
    def.behaviors.some(
      (behavior) =>
        behavior.type === "seek" &&
        ((behavior.target.match === "kind" && kinds.has(behavior.target.kind)) ||
          (behavior.target.match === "def" && ids.has(behavior.target.def))),
    ),
  );
}

describe("pattern health: the file set and the index", () => {
  it("R7.1: the catalog holds 8 to 12 patterns", () => {
    expect(patternFiles.length).toBeGreaterThanOrEqual(8);
    expect(patternFiles.length).toBeLessThanOrEqual(12);
  });

  it("R7.1: createPatternCatalog accepts _index.json and its entry count is 8 to 12", () => {
    const catalog = createPatternCatalog(indexJson);
    expect(catalog.entries.length).toBeGreaterThanOrEqual(8);
    expect(catalog.entries.length).toBeLessThanOrEqual(12);
  });

  it("R7.1: the files in templates/patterns/ (without _index.json) equal the index ids", () => {
    const catalog = createPatternCatalog(indexJson);
    expect(patternFiles.map((entry) => entry.id).sort()).toEqual(
      catalog.entries.map((entry) => entry.id).sort(),
    );
  });

  it("R7.1: the index lists the 11 ids of the C2 table, in order", () => {
    const catalog = createPatternCatalog(indexJson);
    expect(catalog.entries.map((entry) => entry.id)).toEqual([...PATTERN_IDS]);
  });

  it("R5.5: pattern ids and the Wave 1 shelf ids are disjoint", () => {
    const ids = new Set(patternFiles.map((entry) => entry.id));
    for (const shelfId of WAVE1_IDS) {
      expect(ids.has(shelfId), `${shelfId} is a pattern id`).toBe(false);
    }
  });

  it("R5.5: pattern ids and the shelf files present are disjoint", () => {
    const ids = new Set(patternFiles.map((entry) => entry.id));
    for (const shelf of shelfFiles) {
      expect(ids.has(shelf.id), `${shelf.id} is also a pattern id`).toBe(false);
    }
  });

  it("R8.4: no pattern id and no shelf id is cat-pizza-race", () => {
    expect(patternFiles.map((entry) => entry.id)).not.toContain("cat-pizza-race");
    expect(shelfFiles.map((entry) => entry.id)).not.toContain("cat-pizza-race");
    expect(
      patternFiles.some(
        (entry) => recipeOf(entry.file, entry.json).templateId === "cat-pizza-race",
      ),
    ).toBe(false);
  });
});

// An empty folder gives no per-file tests, and the set tests above then fail on their own.
if (patternFiles.length > 0) {
  describe.each(patternFiles)("pattern health: $file", ({ file, id, json }) => {
    it("R7.1: templateId equals the file name", () => {
      expect(`${file}: templateId is ${JSON.stringify(recipeOf(file, json).templateId)}`).toBe(
        `${file}: templateId is ${JSON.stringify(id)}`,
      );
    });

    it("R7.2: validateRecipe accepts it with SCHEMA_LIMITS and the real size functions", () => {
      expect(() => recipeOf(file, json)).not.toThrow();
    });

    it("R7.2: uses the arcade engine and has one level that fits the screen in tiles", () => {
      const recipe = recipeOf(file, json);
      expect(recipe.engine).toBe("arcade");
      expect(recipe.levels).toHaveLength(1);
      const level = recipe.levels[0];
      expect(level?.width).toBeLessThanOrEqual(LIMITS.screenTilesX);
      expect(level?.height).toBeLessThanOrEqual(LIMITS.screenTilesY);
    });

    it("R7.2: has a win and a lose condition", () => {
      const recipe = recipeOf(file, json);
      const types = actionsOf(recipe).map((action) => action.type);
      expect(recipe.winGoals.length > 0 || types.includes("win"), `${file}: win`).toBe(true);
      expect(recipe.loseGoals.length > 0 || types.includes("lose"), `${file}: lose`).toBe(true);
    });

    it("C2: uses preset sounds only (no sfx or music assets, every audio slot is a preset)", () => {
      const recipe = recipeOf(file, json);
      expect(recipe.assets.filter((asset) => asset.kind !== "tile")).toEqual([]);
      for (const slot of recipe.audioSlots) {
        expect(slot.asset, `${file}: audio slot ${slot.id}`).toBeNull();
        expect(slot.preset, `${file}: audio slot ${slot.id}`).not.toBeNull();
      }
    });

    it(`R7.3: canonical JSON is at most PATTERN_BYTES_MAX (${PATTERN_BYTES_MAX}) bytes`, () => {
      const canonical = canonicalize(recipeOf(file, json));
      expect(canonical.ok).toBe(true);
      if (!canonical.ok) return;
      expect(canonical.value.length, `${file}: canonical bytes`).toBeLessThanOrEqual(
        PATTERN_BYTES_MAX,
      );
    });

    for (const log of INPUT_LOGS) {
      it(`R7.2: boots ${FRAMES} frames under "${log.name}" without a throw`, () => {
        const hashes = bootRun(file, recipeOf(file, json), log, FRAMES);
        expect(hashes).toHaveLength(FRAMES + 1);
      });
    }
  });
}

describe("pattern health: control and ability coverage (R7.4)", () => {
  it("each of the four control styles is used by at least one pattern", () => {
    const used = new Set(allRecipes().map(({ recipe }) => recipe.player.control));
    for (const control of CONTROL_STYLES) {
      expect(used.has(control), `no pattern uses ${control}`).toBe(true);
    }
  });

  it("each pattern uses the control style that the C2 table gives it", () => {
    for (const id of PATTERN_IDS) {
      expect(patternRecipe(id).player.control, `${id}: control`).toBe(CONTROL_BY_PATTERN[id]);
    }
  });

  it("each player ability is held or toggled on by at least one pattern", () => {
    const held = new Set<Ability>();
    for (const { recipe } of allRecipes()) {
      for (const ability of abilitiesOf(recipe)) held.add(ability);
    }
    for (const ability of ABILITIES) {
      expect(held.has(ability), `no pattern has ${ability}`).toBe(true);
    }
  });

  it("each ability is held or toggled on by the patterns the C2 coverage line names", () => {
    for (const ability of ABILITIES) {
      for (const id of ABILITY_PATTERNS[ability]) {
        expect(abilitiesOf(patternRecipe(id)).has(ability), `${id} lacks ${ability}`).toBe(true);
      }
    }
  });
});

describe("pattern health: one mechanic each (C2 table)", () => {
  it("platform-coins: gravity, a patrolling hazard, a collectible coin, and a reach_exit win", () => {
    const recipe = patternRecipe("platform-coins");
    expect(recipe.world.gravity).toBeGreaterThan(0);
    expect(
      recipe.entityDefs.some(
        (def) => def.role === "hazard" && def.behaviors.some((b) => b.type === "patrol"),
      ),
    ).toBe(true);
    expect(recipe.entityDefs.some((def) => def.kind === "coin" && def.role === "collectible")).toBe(
      true,
    );
    expect(recipe.winGoals.some((goal) => goal.type === "reach_exit")).toBe(true);
  });

  it("feather-double-jump: a rule toggles double_jump on, and the player does not start with it", () => {
    const recipe = patternRecipe("feather-double-jump");
    expect(
      actionsOf(recipe).some(
        (action) =>
          action.type === "toggle_ability" && action.ability === "double_jump" && action.on,
      ),
    ).toBe(true);
    expect(recipe.player.abilities).not.toContain("double_jump");
  });

  it("auto-run-spikes: a hazard to jump over and a collectible coin", () => {
    const recipe = patternRecipe("auto-run-spikes");
    expect(recipe.entityDefs.some((def) => def.role === "hazard")).toBe(true);
    expect(recipe.entityDefs.some((def) => def.kind === "coin")).toBe(true);
  });

  it("flap-gaps: a drifting bat that hurts", () => {
    const recipe = patternRecipe("flap-gaps");
    expect(
      recipe.entityDefs.some(
        (def) => def.role === "hazard" && def.behaviors.some((b) => b.type === "drift"),
      ),
    ).toBe(true);
  });

  it("catch-falling: no world gravity pull, a spawner, a reach_counter win, a timer_out lose", () => {
    const recipe = patternRecipe("catch-falling");
    expect(recipe.world.gravity).toBe(0);
    expect(recipe.levels.flatMap((level) => level.spawners).length).toBeGreaterThan(0);
    expect(recipe.winGoals.some((goal) => goal.type === "reach_counter")).toBe(true);
    expect(recipe.loseGoals.some((goal) => goal.type === "timer_out")).toBe(true);
  });

  it("key-door-maze: a key, a door, a wandering ghost, and a has_item rule", () => {
    const recipe = patternRecipe("key-door-maze");
    const kinds = new Set<string>(recipe.entityDefs.map((def) => def.kind));
    expect(kinds.has("key")).toBe(true);
    expect(kinds.has("door")).toBe(true);
    expect(
      recipe.entityDefs.some(
        (def) => def.kind === "ghost" && def.behaviors.some((b) => b.type === "wander"),
      ),
    ).toBe(true);
    expect(recipe.rules.some((rule) => rule.condition?.type === "has_item")).toBe(true);
  });

  it("dash-escape: ghosts seek the player and the win is survive", () => {
    const recipe = patternRecipe("dash-escape");
    expect(
      recipe.entityDefs.some((def) =>
        def.behaviors.some((b) => b.type === "seek" && b.target.match === "player"),
      ),
    ).toBe(true);
    expect(recipe.winGoals.some((goal) => goal.type === "survive")).toBe(true);
  });

  it("phase-potion: a rule turns phase on, a clock entity with lifetime ends it (D-107)", () => {
    const recipe = patternRecipe("phase-potion");
    const actions = actionsOf(recipe);
    expect(
      actions.some(
        (action) => action.type === "toggle_ability" && action.ability === "phase" && action.on,
      ),
    ).toBe(true);
    expect(
      actions.some(
        (action) => action.type === "toggle_ability" && action.ability === "phase" && !action.on,
      ),
    ).toBe(true);
    expect(hasLifetimeDef(recipe)).toBe(true);
    expect(hasEntityDestroyedRule(recipe)).toBe(true);
  });

  it("shoot-bats: a projectile def for the player, a bouncing bat, and a score on destroy", () => {
    const recipe = patternRecipe("shoot-bats");
    expect(recipe.player.projectileDef).not.toBeNull();
    expect(
      recipe.entityDefs.some((def) => def.id === recipe.player.projectileDef),
      "projectileDef names an entity def",
    ).toBe(true);
    expect(recipe.entityDefs.some((def) => def.behaviors.some((b) => b.type === "bounce"))).toBe(
      true,
    );
    expect(
      recipe.rules.some(
        (rule) =>
          rule.trigger.type === "entity_destroyed" &&
          rule.actions.some((action) => action.type === "add_counter"),
      ),
    ).toBe(true);
  });

  it("rival-race: a rival seeks a collectible, a second counter, and counter_reached win and lose rules (R7.5)", () => {
    const recipe = patternRecipe("rival-race");
    expect(seeksCollectible(recipe)).toBe(true);
    expect(recipe.counters.length).toBeGreaterThanOrEqual(2);
    const reached = recipe.rules.filter((rule) => rule.trigger.type === "counter_reached");
    expect(
      reached.some((rule) => rule.actions.some((action) => action.type === "win")),
      "a counter_reached rule with win",
    ).toBe(true);
    expect(
      reached.some((rule) => rule.actions.some((action) => action.type === "lose")),
      "a counter_reached rule with lose",
    ).toBe(true);
  });

  it("power-candy-chase: a power flag is set on and off, a clock entity ends it, and a rule reads it (D-107)", () => {
    const recipe = patternRecipe("power-candy-chase");
    const actions = actionsOf(recipe);
    expect(
      actions.some((a) => a.type === "set_flag" && a.flag === "power" && a.value),
      "set_flag power true",
    ).toBe(true);
    expect(
      actions.some((a) => a.type === "set_flag" && a.flag === "power" && !a.value),
      "set_flag power false",
    ).toBe(true);
    expect(hasLifetimeDef(recipe)).toBe(true);
    expect(hasEntityDestroyedRule(recipe)).toBe(true);
    expect(
      recipe.rules.some(
        (rule) => rule.condition?.type === "flag_is" && rule.condition.flag === "power",
      ),
    ).toBe(true);
  });
});
