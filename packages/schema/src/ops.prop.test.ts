// Feature: game-schema-and-template-system, Property 3: applyOps is atomic, pure, deterministic,
// and its output is valid.
// For any valid recipe and any value as the op list (a list from arbEditOps, a malformed one, or a
// hostile value), applyOps does not throw and does not change the recipe, the ops, or the context.
// An ok result passes validateRecipe, an error result holds no recipe, and calling twice gives
// deep-equal results. An empty op list gives an equal recipe, and a compose of a valid recipe gives
// that recipe.
// Spec: game-schema-and-template-system, task 4.6. Requirements 5.6, 5.11, 5.12, 5.13, 5.14, 5.16.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { applyOps } from "./apply";
import { ERROR_CODES } from "./errors";
import { SCHEMA_LIMITS } from "./limits";
import type { Recipe } from "./recipe";
import { standInSizeFns } from "./stand-in";
import { arbEditOps, arbHostile, arbMalformedOps, arbRecipe } from "./testing";
import { type EditContext, type ValidRecipe, validateRecipe } from "./validate";

const RUNS = { numRuns: 100 } as const;

// The catalog holds the recipe under its own template id, which is the id arbEditOps uses for its
// start op, so switch_template can succeed and the ok path is reached.
function contextFor(recipe: ValidRecipe): EditContext {
  return {
    catalog: [{ id: recipe.templateId, recipe: structuredClone(recipe) }],
    limits: SCHEMA_LIMITS,
    sizeFns: standInSizeFns,
  };
}

// Freezing makes any write by applyOps throw, and applyOps turns a throw into an error result
// that the "does not throw" and ok-path checks would notice. Equality with a clone catches the rest.
function deepFreeze(value: unknown, seen = new Set<object>()): void {
  if ((typeof value !== "object" && typeof value !== "function") || value === null) {
    return;
  }
  if (seen.has(value)) {
    return;
  }
  seen.add(value);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor !== undefined && "value" in descriptor) {
      deepFreeze(descriptor.value, seen);
    }
  }
  Object.freeze(value);
}

// Not every hostile value can be cloned (functions, symbols); those rely on the freeze alone.
function tryClone(value: unknown): { cloned: true; copy: unknown } | { cloned: false } {
  try {
    return { cloned: true, copy: structuredClone(value) };
  } catch {
    return { cloned: false };
  }
}

function collectObjects(value: unknown, into = new Set<object>()): Set<object> {
  if (typeof value !== "object" || value === null || into.has(value)) {
    return into;
  }
  into.add(value);
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor !== undefined && "value" in descriptor) {
      collectObjects(descriptor.value, into);
    }
  }
  return into;
}

function expectWellFormedErrors(
  errors: readonly { code: string; path: readonly unknown[]; op?: number }[],
) {
  expect(errors.length).toBeGreaterThanOrEqual(1);
  for (const entry of errors) {
    expect(ERROR_CODES as readonly string[]).toContain(entry.code);
    expect(Array.isArray(entry.path)).toBe(true);
    if (entry.op !== undefined) {
      expect(Number.isInteger(entry.op)).toBe(true);
      expect(entry.op).toBeGreaterThanOrEqual(0);
    }
  }
}

// Runs applyOps on frozen inputs and checks everything the property says about one call.
function checkCall(recipe: ValidRecipe, ops: unknown, ctx: EditContext): void {
  const recipeBefore = structuredClone(recipe);
  const opsBefore = tryClone(ops);
  const catalogBefore = structuredClone(ctx.catalog);
  const limitsBefore = structuredClone(ctx.limits);
  const sizeFnsBefore = ctx.sizeFns;
  deepFreeze(recipe);
  deepFreeze(ops);
  deepFreeze(ctx);

  const first = applyOps(recipe, ops, ctx);
  const second = applyOps(recipe, ops, ctx);

  // Deterministic: the same inputs give deep-equal results, errors in the same order.
  expect(second).toEqual(first);

  // Pure: nothing the caller passed in changed.
  expect(recipe).toEqual(recipeBefore);
  expect(ctx.catalog).toEqual(catalogBefore);
  expect(ctx.limits).toEqual(limitsBefore);
  expect(ctx.sizeFns).toBe(sizeFnsBefore);
  if (opsBefore.cloned) {
    expect(ops).toEqual(opsBefore.copy);
  }

  if (first.ok) {
    // Valid output: accepted by validateRecipe with the same context.
    expect(validateRecipe(first.value, ctx).ok).toBe(true);
    // No mutable object is shared with the input recipe or the catalog.
    const shared = collectObjects(first.value);
    const inputs = collectObjects(recipe);
    for (const entry of ctx.catalog) {
      collectObjects(entry.recipe, inputs);
    }
    for (const object of shared) {
      expect(inputs.has(object)).toBe(false);
    }
  } else {
    // Atomic: an error carries no recipe, only well-formed entries.
    expect("value" in first).toBe(false);
    expectWellFormedErrors(first.error);
  }
}

describe("GS-P3: applyOps is atomic, pure, deterministic, and its output is valid", () => {
  it("GS-P3 valid edit ops: pure, deterministic, ok output passes validateRecipe, error has no recipe", () => {
    fc.assert(
      fc.property(
        arbRecipe.chain((recipe) => arbEditOps(recipe).map((ops) => ({ recipe, ops }))),
        ({ recipe, ops }) => {
          checkCall(recipe, ops, contextFor(recipe));
        },
      ),
      RUNS,
    );
  });

  it("GS-P3 malformed op lists: rejected with an error result and no recipe, inputs unchanged", () => {
    fc.assert(
      fc.property(
        arbRecipe.chain((recipe) => arbMalformedOps(recipe).map((sample) => ({ recipe, sample }))),
        ({ recipe, sample }) => {
          const ctx = contextFor(recipe);
          checkCall(recipe, sample.ops, ctx);
          const result = applyOps(recipe, sample.ops, ctx);
          expect(result.ok).toBe(false);
          expect("value" in result).toBe(false);
        },
      ),
      RUNS,
    );
  });

  it("GS-P3 hostile values as the op list: does not throw, pure, deterministic, no recipe on error", () => {
    fc.assert(
      fc.property(arbRecipe, arbHostile, (recipe, hostile) => {
        checkCall(recipe, hostile, contextFor(recipe));
      }),
      RUNS,
    );
  });

  it("GS-P3 failing op after valid ops: the whole edit is rejected and no partial recipe is returned", () => {
    const MISSING_ID = "missing_entry_zz";
    fc.assert(
      fc.property(
        arbRecipe
          .filter((recipe) => !JSON.stringify(recipe).includes(MISSING_ID))
          .chain((recipe) => arbEditOps(recipe).map((ops) => ({ recipe, ops }))),
        ({ recipe, ops }) => {
          const failing = { type: "remove", path: ["entityDefs"], id: MISSING_ID };
          const list = [...ops, failing];
          const ctx = contextFor(recipe);
          checkCall(recipe, list, ctx);
          const result = applyOps(recipe, list, ctx);
          expect(result.ok).toBe(false);
          expect("value" in result).toBe(false);
        },
      ),
      RUNS,
    );
  });

  it("GS-P3 empty op list: a valid recipe gives an ok result deep-equal to the recipe", () => {
    fc.assert(
      fc.property(arbRecipe, (recipe) => {
        const ctx = contextFor(recipe);
        checkCall(recipe, [], ctx);
        const result = applyOps(recipe, [], ctx);
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value).toEqual(recipe);
        }
      }),
      RUNS,
    );
  });

  it("GS-P3 empty op list: a recipe that validateRecipe rejects gives an error result", () => {
    fc.assert(
      fc.property(arbRecipe, arbHostile, (context, hostile) => {
        const ctx = contextFor(context);
        // A hostile value is never a valid recipe (GS-P1), so the empty list cannot make it one.
        expect(validateRecipe(hostile, ctx).ok).toBe(false);
        const result = applyOps(hostile as Recipe, [], ctx);
        expect(result.ok).toBe(false);
        expect("value" in result).toBe(false);
        if (!result.ok) {
          expectWellFormedErrors(result.error);
        }
      }),
      RUNS,
    );
  });

  it("GS-P3 compose of a valid recipe: gives that recipe", () => {
    fc.assert(
      fc.property(arbRecipe, arbRecipe, (current, target) => {
        const ctx = contextFor(current);
        const ops = [{ type: "compose", recipe: structuredClone(target) }];
        checkCall(current, ops, ctx);
        const result = applyOps(current, ops, ctx);
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value).toEqual(target);
        }
      }),
      RUNS,
    );
  });
});
