// Edit-op generators. Valid lists use ids from the given recipe, so `set` and `remove` name
// real entries. Malformed lists each break one rule from R5.7, and carry a free label for it.
// Spec: game-schema-and-template-system, task 4.3. Requirements 14.1, 14.3.
import fc from "fast-check";
import type { ValidRecipe } from "../validate";

interface Malformed {
  ops: unknown;
  rule: string;
}

const TITLES = ["Haunted Hall", "Crypt Dash"] as const;

export function arbEditOps(recipe: ValidRecipe): fc.Arbitrary<readonly unknown[]> {
  const choices: fc.Arbitrary<unknown>[] = [
    fc
      .integer({ min: 0, max: 128 })
      .map((value) => ({ type: "set", path: ["world", "gravity"], value })),
    fc.boolean().map((value) => ({ type: "set", path: ["world", "wrap"], value })),
    fc.constantFrom(...TITLES).map((value) => ({ type: "set", path: ["title"], value })),
    fc.constant({
      type: "add",
      path: ["counters"],
      entry: { id: "hits_counter", label: "HITS", start: 0, max: 99 },
    }),
  ];
  const defIds = recipe.entityDefs.map((d) => d.id);
  if (defIds.length > 0) {
    choices.push(
      fc
        .tuple(fc.constantFrom(...defIds), fc.integer({ min: 1, max: 99 }))
        .map(([id, value]) => ({ type: "set", path: ["entityDefs", id, "health"], value })),
    );
  }
  const ruleIds = recipe.rules.map((r) => r.id);
  if (ruleIds.length > 0) {
    choices.push(
      fc.constantFrom(...ruleIds).map((id) => ({ type: "remove", path: ["rules"], id })),
    );
  }
  const op = fc.oneof(...choices);
  const body = fc.array(op, { minLength: 0, maxLength: 5 });
  // A switch_template op must come first, so it is either absent or placed at index 0.
  return fc
    .tuple(fc.boolean(), body)
    .map(([withStart, ops]) =>
      withStart ? [{ type: "switch_template", templateId: recipe.templateId }, ...ops] : ops,
    );
}

export function arbMalformedOps(recipe: ValidRecipe): fc.Arbitrary<Malformed> {
  const levelId = recipe.levels[0]?.id ?? "level_0";
  const ruleId = recipe.rules[0]?.id ?? "rule_0";
  const validSet = (): unknown => ({ type: "set", path: ["title"], value: "Boo" });
  const startOp = (): unknown => ({ type: "switch_template", templateId: recipe.templateId });

  const cases: fc.Arbitrary<Malformed>[] = [
    fc
      .oneof(fc.constant(null), fc.integer(), fc.string(), fc.constant({}))
      .map((ops) => ({ ops, rule: "not_array" })),
    fc
      .integer({ min: 65, max: 80 })
      .map((n) => ({ ops: Array.from({ length: n }, () => validSet()), rule: "too_many_ops" })),
    fc.constant({ ops: [validSet(), startOp()], rule: "start_not_first" }),
    fc.constant({ ops: [startOp(), startOp()], rule: "start_repeated" }),
    fc
      .oneof(fc.constant(null), fc.integer(), fc.string())
      .map((value) => ({ ops: [value], rule: "not_object" })),
    fc.constant({ ops: [{ type: "explode" }], rule: "unknown_type" }),
    fc.constant({ ops: [{ type: "set", path: ["title"] }], rule: "missing_key" }),
    fc.constant({
      ops: [{ type: "remove", path: ["rules"], id: ruleId, extra: true }],
      rule: "extra_key",
    }),
    fc.constant({ ops: [{ type: "set", path: ["nope"], value: 1 }], rule: "bad_path" }),
    fc.constant({ ops: [{ type: "set", path: ["world", 3], value: 1 }], rule: "bad_segment" }),
    fc.constant({
      ops: [{ type: "set", path: ["levels", levelId, "rows", 99], value: "x" }],
      rule: "bad_index",
    }),
    fc.integer({ min: 129, max: 5000 }).map((value) => ({
      ops: [{ type: "set", path: ["world", "gravity"], value }],
      rule: "bad_value",
    })),
  ];
  return fc.oneof(...cases);
}
