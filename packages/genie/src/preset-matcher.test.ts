import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  applyOps,
  deepFreeze,
  type EditOp,
  PALETTE_IDS,
  type Recipe,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it } from "vitest";
import { matchPreset } from "./preset-matcher";

// Spec: ai-edit-pipeline, task 1.3. Requirements 2.1 to 2.6 (design C2).
const TEMPLATE_IDS = [
  "haunted-forest-runner",
  "crypt-crawler",
  "falling-pumpkins",
  "cat-pizza-race",
] as const;
type TemplateId = (typeof TEMPLATE_IDS)[number];
const CTX = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns } as const;
const loadTemplate = (id: string): ValidRecipe => {
  const url = new URL(`../../../templates/${id}.json`, import.meta.url);
  const raw: unknown = JSON.parse(readFileSync(fileURLToPath(url), "utf8"));
  const result = validateRecipe(raw, CTX);
  if (!result.ok) {
    throw new Error(`template ${id} is not valid: ${JSON.stringify(result.error)}`);
  }
  return result.value;
};
const SEEDS: Record<TemplateId, ValidRecipe> = {
  "haunted-forest-runner": loadTemplate("haunted-forest-runner"),
  "crypt-crawler": loadTemplate("crypt-crawler"),
  "falling-pumpkins": loadTemplate("falling-pumpkins"),
  "cat-pizza-race": loadTemplate("cat-pizza-race"),
};
const FOREST = SEEDS["haunted-forest-runner"];
const CRYPT = SEEDS["crypt-crawler"];
const PUMPKINS = SEEDS["falling-pumpkins"];
const CATS = SEEDS["cat-pizza-race"];

// Builds a changed copy of a seed through the one edit path. A variant that does not validate is a
// mistake in the test, so it throws.
const variant = (base: Recipe, ops: readonly EditOp[]): ValidRecipe => {
  const result = applyOps(base, ops, CTX);
  if (!result.ok) {
    throw new Error(`variant is not valid: ${JSON.stringify(result.error)}`);
  }
  return result.value;
};
const set = (path: readonly (string | number)[], value: unknown): EditOp => ({
  type: "set",
  path,
  value,
});
const opsOf = (wish: string, recipe: Recipe): readonly EditOp[] => {
  const ops = matchPreset(wish, recipe);
  if (ops === null) {
    throw new Error(`expected ops for "${wish}"`);
  }
  return ops;
};
// The two checks of R2.6: the device accepts the ops and the result is a valid recipe.
const expectAppliesCleanly = (recipe: Recipe, ops: readonly EditOp[]): void => {
  const applied = applyOps(recipe, ops, CTX);
  expect(applied.ok).toBe(true);
  if (applied.ok) {
    expect(validateRecipe(applied.value, CTX).ok).toBe(true);
  }
};

const PRESETS = [
  "haunted forest",
  "double jump",
  "low gravity",
  "faster enemies",
  "more coins",
  "spooky palette",
] as const;
type PresetName = (typeof PRESETS)[number];

// The design C2 table. `true` means ops, `false` means null.
const EXPECTED: Record<TemplateId, Record<PresetName, boolean>> = {
  "haunted-forest-runner": {
    "haunted forest": true,
    "double jump": false,
    "low gravity": true,
    "faster enemies": true,
    "more coins": true,
    "spooky palette": true,
  },
  "crypt-crawler": {
    "haunted forest": true,
    "double jump": false,
    "low gravity": false,
    "faster enemies": true,
    "more coins": false,
    "spooky palette": true,
  },
  "falling-pumpkins": {
    "haunted forest": true,
    "double jump": false,
    "low gravity": false,
    "faster enemies": true,
    "more coins": true,
    "spooky palette": true,
  },
  "cat-pizza-race": {
    "haunted forest": true,
    "double jump": false,
    "low gravity": false,
    "faster enemies": true,
    "more coins": true,
    "spooky palette": true,
  },
};

describe("preset table on the four seeds (R2.1, R2.3, R2.6)", () => {
  for (const id of TEMPLATE_IDS) {
    for (const preset of PRESETS) {
      const wantOps = EXPECTED[id][preset];
      it(`${id} + "${preset}" gives ${wantOps ? "ops" : "null"}`, () => {
        const recipe = SEEDS[id];
        const ops = matchPreset(preset, recipe);
        if (!wantOps) {
          expect(ops).toBeNull();
          return;
        }
        expect(ops).not.toBeNull();
        const list = ops ?? [];
        expect(list.length).toBeGreaterThanOrEqual(1);
        expect(list.length).toBeLessThanOrEqual(SCHEMA_LIMITS.opsPerEditMax);
        expectAppliesCleanly(recipe, list);
      });
    }
  }
});

describe("exact ops of the table (R2.2)", () => {
  it("haunted forest sets the palette and the label style", () => {
    expect(opsOf("haunted forest", CRYPT)).toEqual([
      set(["skin", "palette"], "haunted_purple"),
      set(["skin", "labelStyle"], "moonlit_forest"),
    ]);
  });

  it("haunted forest drops the label op when the label style is already moonlit_forest", () => {
    expect(FOREST.skin.labelStyle).toBe("moonlit_forest");
    expect(opsOf("haunted forest", FOREST)).toEqual([set(["skin", "palette"], "haunted_purple")]);
  });

  it("spooky palette sets only the palette", () => {
    expect(opsOf("spooky palette", CATS)).toEqual([set(["skin", "palette"], "haunted_purple")]);
  });

  it("haunted_purple is a palette id of the vocabulary", () => {
    expect(PALETTE_IDS).toContain("haunted_purple");
  });

  it("low gravity halves the gravity", () => {
    expect(FOREST.world.gravity).toBe(48);
    expect(opsOf("low gravity", FOREST)).toEqual([set(["world", "gravity"], 24)]);
  });

  it("low gravity rounds down and never goes below 1", () => {
    const odd = variant(FOREST, [set(["world", "gravity"], 49)]);
    expect(opsOf("low gravity", odd)).toEqual([set(["world", "gravity"], 24)]);
    const three = variant(FOREST, [set(["world", "gravity"], 3)]);
    expect(opsOf("low gravity", three)).toEqual([set(["world", "gravity"], 1)]);
    const two = variant(FOREST, [set(["world", "gravity"], 2)]);
    expect(opsOf("low gravity", two)).toEqual([set(["world", "gravity"], 1)]);
  });

  it("low gravity gives null when the gravity is 1 (the value would not change)", () => {
    const one = variant(FOREST, [set(["world", "gravity"], 1)]);
    expect(matchPreset("low gravity", one)).toBeNull();
  });

  it("faster enemies scales a patrol speed by 3/2 and keeps the other fields", () => {
    expect(opsOf("faster enemies", FOREST)).toEqual([
      set(
        ["entityDefs", "goblin", "behaviors"],
        [{ type: "patrol", axis: "x", speed: 288, ledgeTurn: true }],
      ),
    ]);
  });

  it("faster enemies scales a ghost's wander speed", () => {
    expect(opsOf("faster enemies", CRYPT)).toEqual([
      set(["entityDefs", "ghost", "behaviors"], [{ type: "wander", speed: 192, everyFrames: 60 }]),
    ]);
  });

  it("faster enemies scales drift vx and vy and leaves coin defs alone", () => {
    expect(opsOf("faster enemies", PUMPKINS)).toEqual([
      set(["entityDefs", "pumpkin_bad", "behaviors"], [{ type: "drift", vx: 0, vy: 144 }]),
    ]);
  });

  it("faster enemies scales a seek speed and keeps its target", () => {
    expect(opsOf("faster enemies", CATS)).toEqual([
      set(
        ["entityDefs", "rival_cat", "behaviors"],
        [{ type: "seek", target: { match: "kind", kind: "coin" }, speed: 144 }],
      ),
    ]);
  });

  it("faster enemies truncates toward zero and clamps to the field range", () => {
    const slow = variant(CRYPT, [
      set(["entityDefs", "ghost", "behaviors"], [{ type: "wander", speed: 5, everyFrames: 60 }]),
    ]);
    expect(opsOf("faster enemies", slow)).toEqual([
      set(["entityDefs", "ghost", "behaviors"], [{ type: "wander", speed: 7, everyFrames: 60 }]),
    ]);
    const fast = variant(FOREST, [
      set(
        ["entityDefs", "goblin", "behaviors"],
        [{ type: "patrol", axis: "x", speed: 900, ledgeTurn: true }],
      ),
    ]);
    expect(opsOf("faster enemies", fast)).toEqual([
      set(
        ["entityDefs", "goblin", "behaviors"],
        [{ type: "patrol", axis: "x", speed: 1024, ledgeTurn: true }],
      ),
    ]);
    const negative = variant(PUMPKINS, [
      set(["entityDefs", "pumpkin_bad", "behaviors"], [{ type: "drift", vx: -97, vy: 96 }]),
    ]);
    expect(opsOf("faster enemies", negative)).toEqual([
      set(["entityDefs", "pumpkin_bad", "behaviors"], [{ type: "drift", vx: -145, vy: 144 }]),
    ]);
  });

  it("faster enemies gives null when no value would change", () => {
    const maxed = variant(FOREST, [
      set(
        ["entityDefs", "goblin", "behaviors"],
        [{ type: "patrol", axis: "x", speed: 1024, ledgeTurn: true }],
      ),
    ]);
    expect(matchPreset("faster enemies", maxed)).toBeNull();
    const still = variant(CRYPT, [
      set(["entityDefs", "ghost", "behaviors"], [{ type: "wander", speed: 0, everyFrames: 60 }]),
    ]);
    expect(matchPreset("faster enemies", still)).toBeNull();
  });
});

describe("double jump (R2.2, R2.3)", () => {
  const noAbilities = variant(FOREST, [set(["player", "abilities"], [])]);

  it("adds both abilities when the player has none", () => {
    expect(opsOf("double jump", noAbilities)).toEqual([
      set(["player", "abilities"], ["jump", "double_jump"]),
    ]);
  });

  it("adds a missing jump strength when jump was missing and the strength is 0", () => {
    const weak = variant(noAbilities, [set(["player", "jumpStrength"], 0)]);
    const ops = opsOf("double jump", weak);
    expect(ops).toEqual([
      set(["player", "abilities"], ["jump", "double_jump"]),
      set(["player", "jumpStrength"], 1024),
    ]);
    expectAppliesCleanly(weak, ops);
  });

  it("keeps the jump strength when jump was missing and the strength is above 0", () => {
    expect(noAbilities.player.jumpStrength).toBeGreaterThan(0);
    const ops = opsOf("double jump", noAbilities);
    expect(ops.some((op) => op.type === "set" && op.path.includes("jumpStrength"))).toBe(false);
    expectAppliesCleanly(noAbilities, ops);
  });

  it("adds only double_jump when the player already has jump", () => {
    const jumpOnly = variant(FOREST, [set(["player", "abilities"], ["jump"])]);
    const ops = opsOf("double jump", jumpOnly);
    expect(ops).toEqual([set(["player", "abilities"], ["jump", "double_jump"])]);
    expectAppliesCleanly(jumpOnly, ops);
  });

  it("gives null when both abilities are present", () => {
    expect(FOREST.player.abilities).toEqual(["jump", "double_jump"]);
    expect(matchPreset("double jump", FOREST)).toBeNull();
  });

  it("gives null when the world has no gravity", () => {
    const floating = variant(noAbilities, [set(["world", "gravity"], 0)]);
    expect(matchPreset("double jump", floating)).toBeNull();
  });

  it("gives null when the control style cannot jump", () => {
    expect(CRYPT.player.control).toBe("four_way");
    expect(matchPreset("double jump", CRYPT)).toBeNull();
  });
});

describe("more coins (R2.2, R2.3)", () => {
  const cellTile = (recipe: Recipe, x: number, y: number): string | undefined => {
    const level = recipe.levels[0];
    const ch = level?.rows[y]?.[x];
    return level?.legend.find((entry) => entry.ch === ch)?.tile;
  };

  it("speeds up a coin spawner and raises its cap (falling-pumpkins)", () => {
    expect(opsOf("more coins", PUMPKINS)).toEqual([
      set(["levels", "level_1", "spawners", "good_pumpkins", "everyFrames"], 74),
      set(["levels", "level_1", "spawners", "good_pumpkins", "maxAlive"], 6),
    ]);
  });

  it("speeds up a coin spawner and raises its cap (cat-pizza-race)", () => {
    expect(opsOf("more coins", CATS)).toEqual([
      set(["levels", "level_1", "spawners", "pizza_spawner", "everyFrames"], 80),
      set(["levels", "level_1", "spawners", "pizza_spawner", "maxAlive"], 6),
    ]);
  });

  it("uses the spawner branch only, even when the level also has placements", () => {
    expect(CATS.levels[0]?.placements.length).toBeGreaterThan(0);
    for (const op of opsOf("more coins", CATS)) {
      expect(op.type).toBe("set");
    }
  });

  it("caps maxAlive at liveEntitiesMax and drops an op whose value would not change", () => {
    const nearCap = variant(CATS, [
      set(["levels", "level_1", "spawners", "pizza_spawner", "everyFrames"], 1),
      set(
        ["levels", "level_1", "spawners", "pizza_spawner", "maxAlive"],
        SCHEMA_LIMITS.liveEntitiesMax - 1,
      ),
    ]);
    expect(opsOf("more coins", nearCap)).toEqual([
      set(
        ["levels", "level_1", "spawners", "pizza_spawner", "maxAlive"],
        SCHEMA_LIMITS.liveEntitiesMax,
      ),
    ]);
  });

  it("gives null when the spawner can not get faster or bigger", () => {
    const capped = variant(CATS, [
      set(["levels", "level_1", "spawners", "pizza_spawner", "everyFrames"], 1),
      set(
        ["levels", "level_1", "spawners", "pizza_spawner", "maxAlive"],
        SCHEMA_LIMITS.liveEntitiesMax,
      ),
    ]);
    expect(matchPreset("more coins", capped)).toBeNull();
  });

  it("gives null when the recipe has no coin def", () => {
    expect(CRYPT.entityDefs.some((def) => def.kind === "coin")).toBe(false);
    expect(matchPreset("more coins", CRYPT)).toBeNull();
  });

  it("adds up to 5 coin placements on free standing cells (haunted-forest-runner)", () => {
    const ops = opsOf("more coins", FOREST);
    const level = FOREST.levels[0];
    if (level === undefined) {
      throw new Error("seed has no level");
    }
    expect(ops).toHaveLength(5);
    const seen = new Set<string>();
    for (const [index, op] of ops.entries()) {
      expect(op.type).toBe("add");
      if (op.type !== "add") continue;
      expect(op.path).toEqual(["levels", level.id, "placements"]);
      const entry = op.entry as { id: string; def: string; x: number; y: number };
      expect(entry.id).toBe(`genie_coin_${index + 1}`);
      expect(entry.def).toBe("coin");
      const solid = (x: number, y: number): boolean => {
        const tile = cellTile(FOREST, x, y);
        return tile !== undefined && level.solidTiles.includes(tile);
      };
      expect(solid(entry.x, entry.y)).toBe(false);
      // Gravity is above 0, so a coin stands on something solid.
      expect(solid(entry.x, entry.y + 1)).toBe(true);
      expect(level.placements.some((p) => p.x === entry.x && p.y === entry.y)).toBe(false);
      expect(entry.x === level.start.x && entry.y === level.start.y).toBe(false);
      seen.add(`${entry.x},${entry.y}`);
    }
    expect(seen.size).toBe(5);
    expectAppliesCleanly(FOREST, ops);
  });

  it("skips coin ids that are already used", () => {
    // The first coin of a first wish takes the id genie_coin_1 on a free cell.
    const firstOp = opsOf("more coins", FOREST)[0];
    if (firstOp === undefined) {
      throw new Error("expected a first op");
    }
    const taken = variant(FOREST, [firstOp]);
    const ops = opsOf("more coins", taken);
    const ids = ops.map((op) => (op.type === "add" ? (op.entry as { id: string }).id : ""));
    expect(ids).toEqual([
      "genie_coin_2",
      "genie_coin_3",
      "genie_coin_4",
      "genie_coin_5",
      "genie_coin_6",
    ]);
    expectAppliesCleanly(taken, ops);
  });
});

describe("matching (R2.1, R2.4)", () => {
  // A recipe where every preset has something to change.
  const OPEN = variant(FOREST, [set(["player", "abilities"], [])]);
  const SYNONYMS: Record<PresetName, readonly string[]> = {
    "haunted forest": ["haunted forest", "spooky forest"],
    "double jump": ["double jump", "jump twice", "double jumping"],
    "low gravity": ["low gravity", "lower gravity", "floaty"],
    "faster enemies": ["faster enemies", "fast enemies", "speed up enemies"],
    "more coins": ["more coins", "extra coins", "add coins"],
    "spooky palette": ["spooky palette", "spooky colors", "spooky colours"],
  };

  for (const preset of PRESETS) {
    for (const name of SYNONYMS[preset]) {
      it(`"${name}" matches the ${preset} preset`, () => {
        const ops = matchPreset(name, OPEN);
        expect(ops).not.toBeNull();
        expect(ops).toEqual(matchPreset(preset, OPEN));
      });
    }
  }

  it("ignores case, outer whitespace, and runs of whitespace", () => {
    const plain = opsOf("haunted forest", CRYPT);
    expect(matchPreset("HAUNTED FOREST", CRYPT)).toEqual(plain);
    expect(matchPreset("  haunted forest  ", CRYPT)).toEqual(plain);
    expect(matchPreset("haunted    forest", CRYPT)).toEqual(plain);
    expect(matchPreset("\t Haunted \n  Forest \r\n", CRYPT)).toEqual(plain);
    expect(matchPreset("Speed   UP\tEnemies", OPEN)).toEqual(opsOf("faster enemies", OPEN));
  });

  it("needs an exact match after normalization", () => {
    for (const wish of [
      "haunted forests",
      "please make it a haunted forest",
      "haunted",
      "more coin",
      "doublejump",
      "make a dragon",
      "low gravity!",
    ]) {
      expect(matchPreset(wish, OPEN)).toBeNull();
    }
  });

  it("gives null for empty and whitespace-only text", () => {
    expect(matchPreset("", OPEN)).toBeNull();
    expect(matchPreset("   ", OPEN)).toBeNull();
    expect(matchPreset("\t\n \r\n", OPEN)).toBeNull();
  });

  it("gives null for a second wish of the same preset once the ops are applied", () => {
    const first = opsOf("haunted forest", CRYPT);
    const applied = applyOps(CRYPT, first, CTX);
    expect(applied.ok).toBe(true);
    if (applied.ok) {
      expect(matchPreset("haunted forest", applied.value)).toBeNull();
      expect(matchPreset("spooky palette", applied.value)).toBeNull();
    }
  });
});

describe("purity (R2.2, R2.5)", () => {
  it("leaves the input recipe unmodified and returns no applied recipe", () => {
    for (const id of TEMPLATE_IDS) {
      const recipe = SEEDS[id];
      const before = structuredClone(recipe);
      const frozen = deepFreeze(structuredClone(recipe)) as Recipe;
      for (const preset of PRESETS) {
        // A frozen input throws in strict mode if the matcher writes to it.
        expect(() => matchPreset(preset, frozen)).not.toThrow();
        matchPreset(preset, recipe);
      }
      expect(recipe).toEqual(before);
      expect(frozen).toEqual(before);
    }
  });

  it("returns an op list, not a recipe", () => {
    const ops = opsOf("low gravity", FOREST);
    expect(Array.isArray(ops)).toBe(true);
    for (const op of ops) {
      expect(["set", "add", "remove"]).toContain(op.type);
    }
  });

  it("returns an equal list in the same order on every call", () => {
    for (const id of TEMPLATE_IDS) {
      for (const preset of PRESETS) {
        const first = matchPreset(preset, SEEDS[id]);
        const second = matchPreset(preset, SEEDS[id]);
        expect(second).toEqual(first);
      }
    }
  });
});
