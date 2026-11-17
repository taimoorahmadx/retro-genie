// Pins OpListSchema, the Zod schema that feeds only the op list JSON Schema document. It is not
// exported from the package entry, and parseOps stays hand-written.
// Spec: game-schema-and-template-system, task 4.7. Requirements 6.1.
import { readFileSync } from "node:fs";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SCHEMA_LIMITS } from "./limits";
import { OpListSchema } from "./ops";
import { arbRecipe } from "./testing";

const accepts = (value: unknown): boolean => OpListSchema.safeParse(value).success;

const validRecipe = (): unknown => fc.sample(arbRecipe, { numRuns: 1, seed: 7 })[0];

describe("OpListSchema (R6.1)", () => {
  it("accepts the empty list", () => {
    expect(accepts([])).toBe(true);
  });

  it("accepts one op of each of the five types", () => {
    expect(accepts([{ type: "set", path: ["title"], value: "Ghost Run" }])).toBe(true);
    expect(accepts([{ type: "add", path: ["rules"], entry: { id: "r1" } }])).toBe(true);
    expect(accepts([{ type: "remove", path: ["rules"], id: "r1" }])).toBe(true);
    expect(accepts([{ type: "switch_template", templateId: "haunted-maze" }])).toBe(true);
    expect(accepts([{ type: "compose", recipe: validRecipe() }])).toBe(true);
  });

  it("accepts any value in set.value and any entry in add.entry", () => {
    for (const value of [null, 0, "x", true, [1, 2], { a: { b: 1 } }]) {
      expect(accepts([{ type: "set", path: ["a"], value }])).toBe(true);
      expect(accepts([{ type: "add", path: ["a"], entry: value }])).toBe(true);
    }
  });

  it("accepts paths made of non-empty strings and non-negative integers", () => {
    expect(accepts([{ type: "set", path: ["levels", 0, "rows", 12], value: "." }])).toBe(true);
    expect(accepts([{ type: "set", path: [], value: 1 }])).toBe(true);
  });

  it("rejects an empty string, a negative number, or a fraction in a path", () => {
    expect(accepts([{ type: "set", path: [""], value: 1 }])).toBe(false);
    expect(accepts([{ type: "set", path: [-1], value: 1 }])).toBe(false);
    expect(accepts([{ type: "set", path: [0.5], value: 1 }])).toBe(false);
    expect(accepts([{ type: "set", path: [null], value: 1 }])).toBe(false);
  });

  it("rejects an extra key on every op type", () => {
    expect(accepts([{ type: "set", path: ["a"], value: 1, extra: 1 }])).toBe(false);
    expect(accepts([{ type: "add", path: ["a"], entry: 1, extra: 1 }])).toBe(false);
    expect(accepts([{ type: "remove", path: ["a"], id: "x", extra: 1 }])).toBe(false);
    expect(accepts([{ type: "switch_template", templateId: "x", extra: 1 }])).toBe(false);
    expect(accepts([{ type: "compose", recipe: validRecipe(), extra: 1 }])).toBe(false);
  });

  it("rejects a missing key and an unknown type", () => {
    expect(accepts([{ type: "remove", path: ["a"] }])).toBe(false);
    expect(accepts([{ type: "switch_template" }])).toBe(false);
    expect(accepts([{ type: "set", value: 1 }])).toBe(false);
    expect(accepts([{ type: "delete", path: ["a"] }])).toBe(false);
    expect(accepts([{ path: ["a"], value: 1 }])).toBe(false);
  });

  it("rejects a compose op whose recipe is not a valid recipe shape", () => {
    expect(accepts([{ type: "compose", recipe: {} }])).toBe(false);
    expect(accepts([{ type: "compose", recipe: null }])).toBe(false);
  });

  it("rejects a non-list", () => {
    expect(accepts({ type: "set", path: ["a"], value: 1 })).toBe(false);
    expect(accepts(null)).toBe(false);
  });

  it("holds at most opsPerEditMax ops: the limit passes and one more fails", () => {
    const op = { type: "set", path: ["a"], value: 1 };
    const atLimit = Array.from({ length: SCHEMA_LIMITS.opsPerEditMax }, () => op);
    expect(accepts(atLimit)).toBe(true);
    expect(accepts([...atLimit, op])).toBe(false);
  });

  it("is not exported from the package entry", () => {
    const indexSource = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
    expect(indexSource).not.toContain("OpListSchema");
  });
});
