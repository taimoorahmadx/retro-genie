// Pins the shared generators: arbRecipe builds valid recipes that cover the whole vocabulary,
// arbEditOps builds op lists the parser accepts, arbMalformedOps builds lists it rejects (each
// tagged with a free label for the rule it breaks), and arbHostile builds odd values of every shape.
// Spec: game-schema-and-template-system, task 4.3. Requirements 14.1, 14.2, 14.3.
import { readdirSync, readFileSync } from "node:fs";
import fc from "fast-check";
import { describe, expect, expectTypeOf, it } from "vitest";
import { SCHEMA_LIMITS } from "../limits";
import { parseOps } from "../ops";
import { standInSizeFns } from "../stand-in";
import { type ValidRecipe, validateRecipe } from "../validate";
import {
  ABILITIES,
  ACTIONS,
  BEHAVIORS,
  CONDITIONS,
  CONTROL_STYLES,
  ENTITY_KINDS,
  LOSE_GOALS,
  ROLES,
  TRIGGERS,
  WIN_GOALS,
} from "../vocabulary";
import * as testing from "./index";
import { arbEditOps, arbHostile, arbMalformedOps, arbRecipe } from "./index";

const CTX = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns } as const;
// A fixed seed keeps the coverage checks reproducible from run to run.
const SEED = 20260101;
const sample = <T>(arb: fc.Arbitrary<T>, numRuns: number, seed = SEED): T[] =>
  fc.sample(arb, { numRuns, seed });

describe("testing entry exports", () => {
  it("exports exactly the four generators", () => {
    expect(Object.keys(testing).sort()).toEqual([
      "arbEditOps",
      "arbHostile",
      "arbMalformedOps",
      "arbRecipe",
    ]);
  });

  it("has the documented shapes", () => {
    expectTypeOf(arbRecipe).toEqualTypeOf<fc.Arbitrary<ValidRecipe>>();
    expectTypeOf(arbHostile).toEqualTypeOf<fc.Arbitrary<unknown>>();
    expectTypeOf(arbEditOps).toEqualTypeOf<
      (recipe: ValidRecipe) => fc.Arbitrary<readonly unknown[]>
    >();
    expectTypeOf(arbMalformedOps).toEqualTypeOf<
      (recipe: ValidRecipe) => fc.Arbitrary<{ ops: unknown; rule: string }>
    >();
    expect(typeof arbEditOps).toBe("function");
    expect(typeof arbMalformedOps).toBe("function");
    expect(typeof arbRecipe.generate).toBe("function");
    expect(typeof arbHostile.generate).toBe("function");
  });
});

describe("arbRecipe", () => {
  it("100 samples all pass validateRecipe", () => {
    for (const recipe of sample(arbRecipe, 100)) {
      const result = validateRecipe(recipe, CTX);
      expect(result.ok, JSON.stringify(result.ok ? [] : result.error)).toBe(true);
    }
  });

  it("covers every vocabulary id over 500 samples", () => {
    const seen = {
      control: new Set<string>(),
      ability: new Set<string>(),
      kind: new Set<string>(),
      role: new Set<string>(),
      behavior: new Set<string>(),
      trigger: new Set<string>(),
      condition: new Set<string>(),
      action: new Set<string>(),
      winGoal: new Set<string>(),
      loseGoal: new Set<string>(),
    };
    for (const recipe of sample(arbRecipe, 500)) {
      seen.control.add(recipe.player.control);
      for (const ability of recipe.player.abilities) seen.ability.add(ability);
      for (const def of recipe.entityDefs) {
        seen.kind.add(def.kind);
        seen.role.add(def.role);
        for (const behavior of def.behaviors) seen.behavior.add(behavior.type);
      }
      for (const rule of recipe.rules) {
        seen.trigger.add(rule.trigger.type);
        if (rule.condition !== null) seen.condition.add(rule.condition.type);
        for (const action of rule.actions) seen.action.add(action.type);
      }
      for (const goal of recipe.winGoals) seen.winGoal.add(goal.type);
      for (const goal of recipe.loseGoals) seen.loseGoal.add(goal.type);
    }
    const missing = (name: keyof typeof seen, all: readonly string[]) =>
      all.filter((value) => !seen[name].has(value));
    expect(missing("control", CONTROL_STYLES), "control styles").toEqual([]);
    expect(missing("ability", ABILITIES), "abilities").toEqual([]);
    expect(missing("kind", ENTITY_KINDS), "entity kinds").toEqual([]);
    expect(missing("role", ROLES), "roles").toEqual([]);
    expect(missing("behavior", BEHAVIORS), "behaviors").toEqual([]);
    expect(missing("trigger", TRIGGERS), "triggers").toEqual([]);
    expect(missing("condition", CONDITIONS), "conditions").toEqual([]);
    expect(missing("action", ACTIONS), "actions").toEqual([]);
    expect(missing("winGoal", WIN_GOALS), "win goals").toEqual([]);
    expect(missing("loseGoal", LOSE_GOALS), "lose goals").toEqual([]);
  });
});

// Recipes the op generators build from. Fixed, so the op tests do not depend on how fast
// arbRecipe is.
const RECIPES = sample(arbRecipe, 25);

describe("arbEditOps", () => {
  it("every sample is an op list the parser accepts", () => {
    let total = 0;
    for (const [index, recipe] of RECIPES.entries()) {
      for (const ops of sample(arbEditOps(recipe), 20, SEED + index)) {
        total += 1;
        expect(Array.isArray(ops)).toBe(true);
        const parsed = parseOps(ops);
        expect(parsed.ok, JSON.stringify(parsed.ok ? [] : parsed.error)).toBe(true);
      }
    }
    expect(total).toBe(500);
  });
});

describe("arbMalformedOps", () => {
  const samples = RECIPES.flatMap((recipe, index) =>
    sample(arbMalformedOps(recipe), 20, SEED + index),
  );

  it("every sample fails to parse", () => {
    expect(samples).toHaveLength(500);
    for (const { ops } of samples) {
      expect(parseOps(ops).ok).toBe(false);
    }
  });

  it("tags every sample with a non-empty rule label", () => {
    for (const { rule } of samples) {
      expect(typeof rule).toBe("string");
      expect(rule.length).toBeGreaterThan(0);
    }
  });

  it("breaks at least 5 distinct rules over 500 samples", () => {
    expect(new Set(samples.map((s) => s.rule)).size).toBeGreaterThanOrEqual(5);
  });
});

describe("arbHostile", () => {
  const values = sample(arbHostile, 500);
  const isObject = (x: unknown): x is object => typeof x === "object" && x !== null;
  const isSparse = (x: unknown): boolean =>
    Array.isArray(x) && Array.from({ length: x.length }, (_, i) => i).some((i) => !(i in x));

  const KINDS: readonly [string, (x: unknown) => boolean][] = [
    ["undefined", (x) => x === undefined],
    ["function", (x) => typeof x === "function"],
    ["symbol", (x) => typeof x === "symbol"],
    ["bigint", (x) => typeof x === "bigint"],
    ["sparse array", isSparse],
    ["object with a null prototype", (x) => isObject(x) && Object.getPrototypeOf(x) === null],
    ["object with an own __proto__ key", (x) => isObject(x) && Object.hasOwn(x, "__proto__")],
    ["null", (x) => x === null],
    ["boolean", (x) => typeof x === "boolean"],
    ["number", (x) => typeof x === "number"],
    ["string", (x) => typeof x === "string"],
    ["array", (x) => Array.isArray(x)],
    ["plain object", (x) => isObject(x) && Object.getPrototypeOf(x) === Object.prototype],
  ];

  it.each(KINDS)("produces a value of kind: %s", (_name, test) => {
    expect(values.some(test)).toBe(true);
  });
});

describe("generator sources", () => {
  it("do not use Math.random", () => {
    const dir = new URL("./", import.meta.url);
    const files = readdirSync(dir).filter(
      (name) => name.endsWith(".ts") && name !== "generators.test.ts",
    );
    expect(files).toContain("index.ts");
    for (const name of files) {
      const source = readFileSync(new URL(name, dir), "utf8");
      expect(source, name).not.toMatch(/Math\s*\.\s*random/);
    }
  });
});
