// Feature: game-schema-and-template-system, Property 1: The validator is total and faithful.
// For any value, validateRecipe returns without throwing, leaves the input unchanged, gives the
// same entries in the same order twice, and every error entry holds a code from the fixed list and
// a path of schema names, indices, or ids. For any valid recipe the result is ok and deep-equal to
// the input, also after a JSON round trip.
// Spec: game-schema-and-template-system, task 4.4. Requirements 3.8, 4.1, 4.2, 4.3, 4.13, 4.15.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "./errors";
import { SCHEMA_LIMITS } from "./limits";
import { standInSizeFns } from "./stand-in";
import { arbHostile, arbRecipe } from "./testing";
import { type EditContext, validateRecipe } from "./validate";

const CTX: EditContext = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };
const RUNS = { numRuns: 100 } as const;

// Field names and ids start with a lowercase letter and use letters, digits, and underscores.
const NAME_SEGMENT = /^[a-z][A-Za-z0-9_-]*$/;
// Prototype-related keys are never schema fields or ids, so they must not reach a path (R4.13).
const FORBIDDEN_SEGMENTS = new Set(["__proto__", "constructor", "prototype"]);

// Freezing makes any write by the validator throw, which fails the "does not throw" check.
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

function expectWellFormedErrors(errors: readonly { code: string; path: readonly unknown[] }[]) {
  expect(errors.length).toBeGreaterThanOrEqual(1);
  for (const entry of errors) {
    expect(ERROR_CODES as readonly string[]).toContain(entry.code);
    expect(Array.isArray(entry.path)).toBe(true);
    for (const segment of entry.path) {
      if (typeof segment === "number") {
        expect(Number.isInteger(segment)).toBe(true);
        expect(segment).toBeGreaterThanOrEqual(0);
      } else {
        expect(typeof segment).toBe("string");
        expect(segment as string).toMatch(NAME_SEGMENT);
        expect(FORBIDDEN_SEGMENTS.has(segment as string)).toBe(false);
      }
    }
  }
}

describe("GS-P1: the validator is total and faithful", () => {
  it("GS-P1 any value: does not throw, does not modify its input, returns ok or error", () => {
    fc.assert(
      fc.property(fc.oneof(arbHostile, arbRecipe), (input) => {
        const clone = tryClone(input);
        deepFreeze(input);
        const result = validateRecipe(input, CTX);
        expect(typeof result.ok).toBe("boolean");
        if (result.ok) {
          expect(result.value).toBeDefined();
        } else {
          expectWellFormedErrors(result.error);
        }
        if (clone.cloned) {
          expect(input).toEqual(clone.copy);
        }
      }),
      RUNS,
    );
  });

  it("GS-P1 hostile values: error entries hold fixed-list codes and well-formed paths", () => {
    fc.assert(
      fc.property(arbHostile, (input) => {
        const result = validateRecipe(input, CTX);
        // A hostile value is never a valid recipe, so it must be rejected with entries.
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expectWellFormedErrors(result.error);
        }
      }),
      RUNS,
    );
  });

  it("GS-P1 any value: the same input gives the same entries in the same order", () => {
    fc.assert(
      fc.property(fc.oneof(arbHostile, arbRecipe), (input) => {
        const first = validateRecipe(input, CTX);
        const second = validateRecipe(input, CTX);
        expect(second.ok).toBe(first.ok);
        if (!first.ok && !second.ok) {
          expect(second.error).toEqual(first.error);
        }
        if (first.ok && second.ok) {
          expect(second.value).toEqual(first.value);
        }
      }),
      RUNS,
    );
  });

  it("GS-P1 valid recipe: the ok result is deep-equal to the input and the input is unchanged", () => {
    fc.assert(
      fc.property(arbRecipe, (recipe) => {
        const before = structuredClone(recipe);
        const result = validateRecipe(recipe, CTX);
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value).toEqual(recipe);
        }
        expect(recipe).toEqual(before);
      }),
      RUNS,
    );
  });

  it("GS-P1 valid recipe: still ok and deep-equal after a JSON round trip", () => {
    fc.assert(
      fc.property(arbRecipe, (recipe) => {
        const revived: unknown = JSON.parse(JSON.stringify(recipe));
        const result = validateRecipe(revived, CTX);
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value).toEqual(recipe);
          expect(result.value).toEqual(revived);
        }
      }),
      RUNS,
    );
  });
});
