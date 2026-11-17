// GS-P6: rule order never changes which rules fire.
// Feature: game-schema-and-template-system, Property 6: Rule order never changes which rules fire
// Validates: Requirements 8.2, 8.3
// Spec: game-schema-and-template-system, task 5.8.
import { arbButtonLog } from "@retrogenie/console/testing";
import type { ValidRecipe } from "@retrogenie/schema";
import { arbRecipe } from "@retrogenie/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createGame, type GameState } from "./state";
import { stepGame } from "./step";

const NUM_RUNS = 50;
// The console generator also makes very long logs; the property is stated for 0 to 600 frames.
const MAX_FRAMES = 600;
const TIMEOUT_MS = 120_000;
type Rule = ValidRecipe["rules"][number];
type Action = Rule["actions"][number];
const arbLog = arbButtonLog.map((log) => log.slice(0, MAX_FRAMES));
// Keeps only actions that commute: add_counter with a non-negative amount, set_flag with value
// true, and play_sound. Any other action becomes add_counter on the first counter, so every rule
// keeps at least one action and the recipe keeps its counters, flags, goals, and references.
// Counters clamp at their maximum, and a saturating sum of non-negative amounts is order-free.
function commutingAction(action: Action, firstCounter: string): Action {
  switch (action.type) {
    case "add_counter":
      return { ...action, amount: Math.abs(action.amount) };
    case "set_flag":
      return { ...action, value: true };
    case "play_sound":
      return action;
    default:
      return { type: "add_counter", counter: firstCounter, amount: 1 };
  }
}
function restrictToCommuting(recipe: ValidRecipe): ValidRecipe {
  const firstCounter = recipe.counters[0]?.id ?? "";
  const rules = recipe.rules.map((rule) => ({
    ...rule,
    actions: rule.actions.map((action) => commutingAction(action, firstCounter)),
  }));
  return { ...recipe, rules } as ValidRecipe;
}
// A recipe whose actions commute, with a permutation of the same rules. A subarray as long as the
// rule list is a permutation, so no rule is dropped and the two recipes hold the same rules.
const arbCase = arbRecipe.map(restrictToCommuting).chain((recipe) =>
  fc.record({
    recipe: fc.constant(recipe),
    shuffled: fc.shuffledSubarray(recipe.rules, {
      minLength: recipe.rules.length,
      maxLength: recipe.rules.length,
    }),
    seed: fc.integer(),
    log: arbLog,
  }),
);
interface Frame {
  // Ids of the rules whose trigger fired in this frame, sorted. ruleFires is indexed by rule
  // position, so the ids are read through the recipe being run.
  readonly fired: readonly string[];
  readonly counters: readonly number[];
  readonly flags: ReadonlyMap<string, number>;
}
function flagsOf(state: GameState): ReadonlyMap<string, number> {
  const flags = new Map<string, number>();
  state.def.flagNames.forEach((name, i) => {
    flags.set(name, state.flags[i] ?? 0);
  });
  return flags;
}
function runFrames(recipe: ValidRecipe, seed: number, log: Uint8Array): Frame[] {
  let state = createGame(recipe, seed);
  const frames: Frame[] = [];
  for (let i = 0; i < log.length; i++) {
    const before = state.ruleFires.slice();
    state = stepGame(state, log[i] ?? 0).state;
    const fired: string[] = [];
    recipe.rules.forEach((rule, index) => {
      if ((state.ruleFires[index] ?? 0) > (before[index] ?? 0)) fired.push(rule.id);
    });
    frames.push({
      fired: fired.sort(),
      counters: Array.from(state.counters),
      flags: flagsOf(state),
    });
  }
  return frames;
}
describe("GS-P6: rule order never changes which rules fire", () => {
  it(
    "GS-P6: a permutation of the rules fires the same rule ids and leaves equal counters and flags after every frame",
    () => {
      fc.assert(
        fc.property(arbCase, ({ recipe, shuffled, seed, log }) => {
          const permuted = { ...recipe, rules: shuffled } as ValidRecipe;
          expect(permuted.rules).toHaveLength(recipe.rules.length);
          const original = runFrames(recipe, seed, log);
          const reordered = runFrames(permuted, seed, log);
          expect(original).toHaveLength(log.length);
          expect(reordered).toHaveLength(log.length);
          for (let i = 0; i < log.length; i++) {
            const a = original[i] as Frame;
            const b = reordered[i] as Frame;
            expect(b.fired, `rule ids fired in frame ${i + 1}`).toEqual(a.fired);
            expect(b.counters, `counters after frame ${i + 1}`).toEqual(a.counters);
            expect(b.flags, `flags after frame ${i + 1}`).toEqual(a.flags);
          }
        }),
        { numRuns: NUM_RUNS },
      );
    },
    TIMEOUT_MS,
  );
});
