// Tests for the health kit helpers that the shelf health suite (and later the pattern suite) use.
// Pure helpers run on small in-memory recipes, the rest on the frozen legacy fixtures (D-95).
// Spec: arcade-shelf, task 3.1. Requirements 1.1, 1.2, 2.2, 2.4, 2.5; design C1, C10, D-105, D-106.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cartridgeSizeFns } from "@retrogenie/cartridge";
import { BUTTON } from "@retrogenie/console";
import { type Recipe, SCHEMA_LIMITS, type ValidRecipe, validateRecipe } from "@retrogenie/schema";
import { afterAll, describe, expect, it } from "vitest";
import {
  bootRun,
  difficultyKnobs,
  INPUT_LOGS,
  playerArtKey,
  readRecipeDir,
  SHELF_BUDGET,
  startAtLevel,
  storyRuleFor,
} from "./health-kit";

const LEGACY_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "templates");

function legacyJson(name: string): unknown {
  return JSON.parse(readFileSync(join(LEGACY_DIR, `${name}.json`), "utf8"));
}

function validate(input: unknown): ValidRecipe {
  const result = validateRecipe(input, {
    catalog: [],
    limits: SCHEMA_LIMITS,
    sizeFns: cartridgeSizeFns,
  });
  if (!result.ok) {
    throw new Error(`validateRecipe failed: ${JSON.stringify(result.error.slice(0, 3))}`);
  }
  return result.value;
}

// For the pure helpers only: they read a few fields, so a partial object is enough.
function asRecipe(partial: unknown): ValidRecipe {
  return partial as ValidRecipe;
}

// The crypt-crawler fixture with its one level cloned under new ids. Area ids are unique over all
// levels, so each clone renames its areas. The exit goal goes, because the area names changed.
function threeLevelRecipe(): ValidRecipe {
  const base = legacyJson("crypt-crawler") as Recipe;
  const level = base.levels[0];
  if (level === undefined) throw new Error("crypt-crawler has no level");
  const levels = ["level_a", "level_b", "level_c"].map((id) => ({
    ...level,
    id,
    areas: level.areas.map((area) => ({ ...area, id: `${area.id}_${id}` })),
  }));
  return validate({ ...base, levels, winGoals: [{ type: "survive", frames: 600 }] });
}

describe("INPUT_LOGS", () => {
  it("lists the three logs of the old seed suite by name, in order", () => {
    expect(INPUT_LOGS.map((log) => log.name)).toEqual([
      "no input",
      "right held",
      "fixed pseudo-random",
    ]);
  });

  it("no input is 0 and right held is the right button on every frame", () => {
    const [none, right] = INPUT_LOGS;
    for (let frame = 0; frame < 600; frame++) {
      expect(none?.mask(frame)).toBe(0);
      expect(right?.mask(frame)).toBe(BUTTON.right);
    }
  });

  it("the pseudo-random log masks Start, stays in 8 bits, is repeatable, and is not constant", () => {
    const random = INPUT_LOGS[2];
    if (random === undefined) throw new Error("missing third log");
    const seen = new Set<number>();
    for (let frame = 0; frame < 600; frame++) {
      const mask = random.mask(frame);
      expect(mask & BUTTON.start).toBe(0);
      expect(mask).toBeGreaterThanOrEqual(0);
      expect(mask).toBeLessThanOrEqual(0xff);
      expect(random.mask(frame)).toBe(mask);
      seen.add(mask);
    }
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe("SHELF_BUDGET (D-106)", () => {
  it("holds the design values", () => {
    expect(SHELF_BUDGET).toEqual({
      cellsMax: 12_288,
      tileAssetsMax: 64,
      soundEffectsMax: 12,
      musicMin: 1,
      musicMax: 2,
      canonicalBytesMax: 32_768,
      encodedBytesMax: 5_600,
    });
  });
});

describe("readRecipeDir", () => {
  const dir = mkdtempSync(join(tmpdir(), "health-kit-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("returns an empty list for a folder that does not exist", () => {
    expect(readRecipeDir(join(dir, "no-such-folder"))).toEqual([]);
  });

  it("returns the parsed .json files sorted by name, skipping _-files and other extensions", () => {
    writeFileSync(join(dir, "b-game.json"), JSON.stringify({ templateId: "b-game" }));
    writeFileSync(join(dir, "a-game.json"), JSON.stringify({ templateId: "a-game" }));
    writeFileSync(join(dir, "_index.json"), JSON.stringify({ version: 1 }));
    writeFileSync(join(dir, "notes.txt"), "not a recipe");
    expect(readRecipeDir(dir)).toEqual([
      { file: "a-game.json", id: "a-game", json: { templateId: "a-game" } },
      { file: "b-game.json", id: "b-game", json: { templateId: "b-game" } },
    ]);
  });

  it("throws with the file name when a file is not valid JSON", () => {
    writeFileSync(join(dir, "broken.json"), "{ not json");
    expect(() => readRecipeDir(dir)).toThrow(/broken\.json/);
  });

  it("reads the real templates folder: the four legacy fixtures", () => {
    expect(readRecipeDir(LEGACY_DIR).map((entry) => entry.id)).toEqual([
      "cat-pizza-race",
      "crypt-crawler",
      "falling-pumpkins",
      "haunted-forest-runner",
    ]);
  });
});

describe("startAtLevel (D-105)", () => {
  const recipe = threeLevelRecipe();
  const ids = (r: ValidRecipe) => r.levels.map((level) => level.id);

  it("puts level n first and keeps every other level in order", () => {
    expect(ids(startAtLevel(recipe, 0))).toEqual(["level_a", "level_b", "level_c"]);
    expect(ids(startAtLevel(recipe, 1))).toEqual(["level_b", "level_a", "level_c"]);
    expect(ids(startAtLevel(recipe, 2))).toEqual(["level_c", "level_a", "level_b"]);
  });

  it("keeps every level id, so every reference still resolves", () => {
    for (let n = 0; n < recipe.levels.length; n++) {
      expect([...ids(startAtLevel(recipe, n))].sort()).toEqual([...ids(recipe)].sort());
    }
  });

  it("changes nothing but the level order", () => {
    const copy = startAtLevel(recipe, 2);
    expect({ ...copy, levels: [] }).toEqual({ ...recipe, levels: [] });
  });

  it("passes validateRecipe again", () => {
    for (let n = 0; n < recipe.levels.length; n++) {
      expect(() => validate(startAtLevel(recipe, n))).not.toThrow();
    }
  });

  it("does not change the recipe it was given", () => {
    startAtLevel(recipe, 2);
    expect(ids(recipe)).toEqual(["level_a", "level_b", "level_c"]);
  });

  it("throws for a level index that does not exist", () => {
    expect(() => startAtLevel(recipe, -1)).toThrow();
    expect(() => startAtLevel(recipe, 3)).toThrow();
    expect(() => startAtLevel(recipe, 0.5)).toThrow();
  });
});

describe("bootRun", () => {
  const recipe = validate(legacyJson("crypt-crawler"));
  const none = INPUT_LOGS[0];
  if (none === undefined) throw new Error("missing first log");

  it("returns the hash of the new game plus one hash per frame", () => {
    const hashes = bootRun("crypt-crawler.json", recipe, none, 30);
    expect(hashes).toHaveLength(31);
    for (const hash of hashes) expect(Number.isInteger(hash)).toBe(true);
  });

  it("gives equal hashes for the same recipe and log", () => {
    expect(bootRun("crypt-crawler.json", recipe, none, 60)).toEqual(
      bootRun("crypt-crawler.json", recipe, none, 60),
    );
  });

  it("different logs on the same recipe diverge", () => {
    const right = INPUT_LOGS[1];
    if (right === undefined) throw new Error("missing second log");
    expect(bootRun("crypt-crawler.json", recipe, right, 60)).not.toEqual(
      bootRun("crypt-crawler.json", recipe, none, 60),
    );
  });

  it("reports the file, the level, and the frame when a frame throws", () => {
    const exploding = {
      name: "explodes",
      mask: (frame: number): number => {
        if (frame === 7) throw new Error("boom");
        return 0;
      },
    };
    let message = "";
    try {
      bootRun("crypt-crawler.json", recipe, exploding, 30);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain("crypt-crawler.json");
    expect(message).toContain("level_1");
    expect(message).toContain("frame 7");
  });

  it("reports the file when the game cannot be created", () => {
    const broken = asRecipe({});
    expect(() => bootRun("broken-game.json", broken, none, 5)).toThrow(/broken-game\.json/);
  });
});

describe("difficultyKnobs (C10, R2.5)", () => {
  const defs = [
    { id: "spike", role: "hazard", behaviors: [] },
    { id: "bat", role: "hazard", behaviors: [{ type: "drift", vx: -300, vy: 100 }] },
    {
      id: "ghost",
      role: "hazard",
      behaviors: [{ type: "patrol", axis: "x", speed: 128, ledgeTurn: false }],
    },
    {
      id: "coin",
      role: "collectible",
      behaviors: [{ type: "patrol", axis: "x", speed: 999, ledgeTurn: false }],
    },
    { id: "bouncer", role: "hazard", behaviors: [{ type: "bounce", vx: 100, vy: -400 }] },
  ];
  const place = (def: string, i: number) => ({ id: `${def}_${i}`, def, x: 1, y: 1 });
  const spawner = (def: string, everyFrames: number) => ({
    id: `sp_${def}_${everyFrames}`,
    def,
    startFrames: 0,
    everyFrames,
    x: 1,
    y: 0,
    spreadX: 0,
    maxAlive: 2,
  });
  const recipe = asRecipe({
    entityDefs: defs,
    levels: [
      {
        id: "l0",
        placements: [place("spike", 1), place("spike", 2), place("coin", 1)],
        spawners: [],
      },
      {
        id: "l1",
        placements: [place("spike", 1), place("bat", 1), place("ghost", 1)],
        spawners: [spawner("bat", 90), spawner("spike", 60)],
      },
      {
        id: "l2",
        placements: [place("spike", 1)],
        spawners: [spawner("bouncer", 45)],
      },
    ],
  });

  it("counts hazard placements only, and treats no spawner as infinite", () => {
    expect(difficultyKnobs(recipe, 0)).toEqual({
      hazardPlacements: 2,
      hazardSpeed: 0,
      spawnerInterval: Number.POSITIVE_INFINITY,
    });
  });

  it("takes the highest hazard speed and the lowest spawner interval of the level", () => {
    expect(difficultyKnobs(recipe, 1)).toEqual({
      hazardPlacements: 3,
      hazardSpeed: 300,
      spawnerInterval: 60,
    });
  });

  it("counts the speed of a hazard that is only spawned, using the larger of |vx| and |vy|", () => {
    expect(difficultyKnobs(recipe, 2)).toEqual({
      hazardPlacements: 1,
      hazardSpeed: 400,
      spawnerInterval: 45,
    });
  });

  it("ignores the speed of a def that is not a hazard", () => {
    expect(difficultyKnobs(recipe, 0).hazardSpeed).toBe(0);
  });

  it.each([
    ["patrol", { type: "patrol", axis: "x", speed: 111, ledgeTurn: false }, 111],
    ["wander", { type: "wander", speed: 222, everyFrames: 30 }, 222],
    ["seek", { type: "seek", target: { match: "player" }, speed: 333 }, 333],
    ["flee", { type: "flee", target: { match: "player" }, speed: 444 }, 444],
    ["shoot", { type: "shoot", def: "spike", everyFrames: 30, dir: "left", speed: 555 }, 555],
    ["drift", { type: "drift", vx: 10, vy: -20 }, 20],
    ["bounce", { type: "bounce", vx: -70, vy: 5 }, 70],
    ["lifetime", { type: "lifetime", frames: 30 }, 0],
  ])("hazard speed of a %s behavior", (_name, behavior, expected) => {
    const single = asRecipe({
      entityDefs: [{ id: "h", role: "hazard", behaviors: [behavior] }],
      levels: [{ id: "only", placements: [place("h", 1)], spawners: [] }],
    });
    expect(difficultyKnobs(single, 0).hazardSpeed).toBe(expected);
  });

  it("takes the level by its index in the recipe's level list", () => {
    expect(difficultyKnobs(recipe, 1).hazardPlacements).toBe(3);
    expect(difficultyKnobs(recipe, 2).hazardPlacements).toBe(1);
  });
});

describe("storyRuleFor (C1 story flag convention, R2.2)", () => {
  const storyRule = (id: string, flag: string, value: boolean, text = "A line") => ({
    id,
    trigger: { type: "game_start" },
    condition: { type: "flag_is", flag, value },
    actions: [{ type: "show_text", text }],
  });
  const flagStep = (flag: string, value: boolean) => ({ type: "set_flag", flag, value });
  const mover = (id: string, level: string, actions: readonly unknown[]) => ({
    id,
    trigger: { type: "timer", frames: 100, repeat: false },
    condition: null,
    actions: [...actions, { type: "change_level", level }],
  });
  const levels = [{ id: "start" }, { id: "cave" }, { id: "tower" }];
  const goodRules = [
    storyRule("story_0", "story_moved", false),
    storyRule("story_1", "on_cave", true),
    storyRule("story_2", "on_tower", true),
    mover("go_cave", "cave", [flagStep("story_moved", true), flagStep("on_cave", true)]),
    mover("go_tower", "tower", [
      flagStep("story_moved", true),
      flagStep("on_tower", true),
      flagStep("on_cave", false),
    ]),
  ];
  const withRules = (rules: readonly unknown[]) => asRecipe({ levels, rules });
  const ruleIds = (recipe: ValidRecipe, n: number) =>
    storyRuleFor(recipe, n).rules.map((rule) => rule.id);

  it("finds the level 0 rule by flag_is story_moved false", () => {
    expect(ruleIds(withRules(goodRules), 0)).toEqual(["story_0"]);
  });

  it("finds the level i rule by flag_is on_<level id> true", () => {
    expect(ruleIds(withRules(goodRules), 1)).toEqual(["story_1"]);
    expect(ruleIds(withRules(goodRules), 2)).toEqual(["story_2"]);
  });

  it("reports no problem for a recipe that follows the convention", () => {
    for (let n = 0; n < levels.length; n++) {
      expect(storyRuleFor(withRules(goodRules), n).problems).toEqual([]);
    }
  });

  it("returns no rule when the level has none", () => {
    expect(ruleIds(withRules([]), 0)).toEqual([]);
    expect(ruleIds(withRules(goodRules.filter((rule) => rule.id !== "story_1")), 1)).toEqual([]);
  });

  it("does not match a rule with the wrong flag value, the wrong trigger, or no show_text", () => {
    const decoys = [
      storyRule("wrong_value", "on_cave", false),
      {
        ...storyRule("wrong_trigger", "on_cave", true),
        trigger: { type: "timer", frames: 5, repeat: false },
      },
      { ...storyRule("no_text", "on_cave", true), actions: [{ type: "win" }] },
      { ...storyRule("no_condition", "on_cave", true), condition: null },
      storyRule("other_level", "on_tower", true),
    ];
    expect(ruleIds(withRules(decoys), 1)).toEqual([]);
  });

  it("returns every matching rule, so a duplicate story line is visible to the caller", () => {
    const twice = [...goodRules, storyRule("story_1_again", "on_cave", true)];
    expect(ruleIds(withRules(twice), 1)).toEqual(["story_1", "story_1_again"]);
  });

  it("flags a change_level rule that misses story_moved or the on_<level> flag, naming rule and flag", () => {
    const rules = [
      ...goodRules.filter((rule) => rule.id !== "go_cave"),
      mover("skip_cave", "cave", [flagStep("on_cave", true)]),
    ];
    const problems = storyRuleFor(withRules(rules), 1).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("skip_cave");
    expect(problems[0]).toContain("story_moved");
  });

  it("flags a rule for level i >= 2 that does not turn the previous on_ flag off", () => {
    const rules = [
      ...goodRules.filter((rule) => rule.id !== "go_tower"),
      mover("bad_tower", "tower", [flagStep("story_moved", true), flagStep("on_tower", true)]),
    ];
    const problems = storyRuleFor(withRules(rules), 2).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("bad_tower");
    expect(problems[0]).toContain("on_cave");
  });

  it("gives one problem per missing flag", () => {
    const rules = [
      ...goodRules.filter((rule) => rule.id !== "go_tower"),
      mover("bare_tower", "tower", []),
    ];
    const problems = storyRuleFor(withRules(rules), 2).problems;
    expect(problems).toHaveLength(3);
    for (const flag of ["story_moved", "on_tower", "on_cave"]) {
      expect(problems.some((p) => p.includes("bare_tower") && p.includes(flag))).toBe(true);
    }
  });

  it("flags a flag set to the wrong value", () => {
    const rules = [
      ...goodRules.filter((rule) => rule.id !== "go_cave"),
      mover("flip_cave", "cave", [flagStep("story_moved", true), flagStep("on_cave", false)]),
    ];
    const problems = storyRuleFor(withRules(rules), 1).problems;
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("flip_cave");
    expect(problems[0]).toContain("on_cave");
  });

  it("never reports a problem for level 0", () => {
    const rules = [...goodRules, mover("to_start", "start", [])];
    expect(storyRuleFor(withRules(rules), 0).problems).toEqual([]);
  });

  it("ignores change_level rules that go to another level", () => {
    const rules = [...goodRules, mover("to_start", "start", [])];
    expect(storyRuleFor(withRules(rules), 1).problems).toEqual([]);
    expect(storyRuleFor(withRules(rules), 2).problems).toEqual([]);
  });
});

describe("playerArtKey (R2.4)", () => {
  const HERO_A = [
    "00333300",
    "03322330",
    "00333300",
    "00133100",
    "03333330",
    "00322300",
    "00300300",
    "00000000",
  ];
  const HERO_B = [
    "00333300",
    "03322330",
    "00333300",
    "00133100",
    "03333330",
    "00322300",
    "00030030",
    "00000000",
  ];
  const OTHER = [
    "11111111",
    "10000001",
    "10000001",
    "10000001",
    "10000001",
    "10000001",
    "10000001",
    "11111111",
  ];
  const art = (
    slot: string,
    tiles: readonly [string, readonly string[]][],
    extra: unknown[] = [],
  ) =>
    asRecipe({
      player: { artSlot: slot },
      artSlots: [
        { id: slot, frames: tiles.map(([id]) => [id]) },
        { id: "decoy_slot", frames: [["decoy_tile"]] },
        ...extra,
      ],
      assets: [
        ...tiles.map(([id, rows]) => ({ id, kind: "tile", rows })),
        { id: "decoy_tile", kind: "tile", rows: OTHER },
      ],
    });

  it("is a non-empty string", () => {
    const key = playerArtKey(art("hero", [["h1", HERO_A]]));
    expect(typeof key).toBe("string");
    expect(key.length).toBeGreaterThan(0);
  });

  it("is equal for equal art, whatever the slot and asset ids are", () => {
    const one = art("hero", [
      ["h1", HERO_A],
      ["h2", HERO_B],
    ]);
    const two = art("kid_art", [
      ["k_one", HERO_A],
      ["k_two", HERO_B],
    ]);
    expect(playerArtKey(one)).toBe(playerArtKey(two));
  });

  it("differs when one pixel of one frame differs", () => {
    const one = art("hero", [
      ["h1", HERO_A],
      ["h2", HERO_B],
    ]);
    const two = art("hero", [
      ["h1", HERO_A],
      ["h2", HERO_A],
    ]);
    expect(playerArtKey(one)).not.toBe(playerArtKey(two));
  });

  it("differs for different art", () => {
    expect(playerArtKey(art("hero", [["h1", HERO_A]]))).not.toBe(
      playerArtKey(art("hero", [["h1", OTHER]])),
    );
  });

  it("reads only the player's art slot", () => {
    const one = art("hero", [["h1", HERO_A]]);
    const two = asRecipe({
      ...one,
      artSlots: [...one.artSlots, { id: "extra_slot", frames: [["decoy_tile"]] }],
    });
    expect(playerArtKey(two)).toBe(playerArtKey(one));
  });

  it("gives the legacy seeds four different keys", () => {
    const names = ["cat-pizza-race", "crypt-crawler", "falling-pumpkins", "haunted-forest-runner"];
    const keys = names.map((name) => playerArtKey(validate(legacyJson(name))));
    expect(new Set(keys).size).toBe(names.length);
  });
});
