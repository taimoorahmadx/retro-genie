// Pins the stand-in size functions: both return the UTF-8 byte length of JSON.stringify(recipe),
// until the real cartridge size functions (spec CF) replace them.
// Spec: game-schema-and-template-system, task 3.2. Requirements 4.16.
import { describe, expect, expectTypeOf, it } from "vitest";
import type { Recipe } from "./recipe";
import * as standIn from "./stand-in";
import { standInSizeFns } from "./stand-in";
import type { SizeFns } from "./validate";

const utf8Length = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).length;
const asRecipe = (value: unknown): Recipe => value as Recipe;

const SAMPLES: readonly [string, unknown][] = [
  ["an empty object", {}],
  ["a small recipe-like object", { title: "TEST GAME", counters: [{ id: "score", max: 9 }] }],
  ["text with two-byte characters", { title: "caf\u00e9" }],
  ["text with three-byte characters", { title: "\u20ac\u20ac" }],
  ["text with four-byte characters", { title: "\u{1F47B}" }],
  ["a long list", { rows: Array.from({ length: 500 }, (_, i) => `row_${i}`) }],
];

describe("standInSizeFns", () => {
  it("is typed as SizeFns", () => {
    expectTypeOf(standInSizeFns).toEqualTypeOf<SizeFns>();
    expect(typeof standInSizeFns.decompressed).toBe("function");
    expect(typeof standInSizeFns.encoded).toBe("function");
  });
  it("is the only export of the stand-in module", () => {
    expect(Object.keys(standIn)).toEqual(["standInSizeFns"]);
  });
  it.each(SAMPLES)(
    "decompressed is the UTF-8 byte length of the JSON text for %s",
    (_name, value) => {
      expect(standInSizeFns.decompressed(asRecipe(value))).toBe(utf8Length(value));
    },
  );
  it.each(SAMPLES)("encoded is the same length for %s", (_name, value) => {
    expect(standInSizeFns.encoded(asRecipe(value))).toBe(utf8Length(value));
  });
  it("counts bytes, not characters", () => {
    const ghost = asRecipe({ title: "\u{1F47B}" });
    const text = JSON.stringify(ghost);
    expect(standInSizeFns.decompressed(ghost)).toBe(text.length + 2);
  });
  it("returns a non-negative integer", () => {
    for (const [, value] of SAMPLES) {
      for (const fn of [standInSizeFns.decompressed, standInSizeFns.encoded]) {
        const n = fn(asRecipe(value));
        expect(Number.isInteger(n)).toBe(true);
        expect(n).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it("gives the same answer for the same input, and does not modify it", () => {
    const value = { title: "SAME", list: [1, 2, 3] };
    const before = JSON.stringify(value);
    const first = standInSizeFns.decompressed(asRecipe(value));
    expect(standInSizeFns.decompressed(asRecipe(value))).toBe(first);
    expect(standInSizeFns.encoded(asRecipe(value))).toBe(first);
    expect(JSON.stringify(value)).toBe(before);
  });
  it("grows when the recipe grows", () => {
    const small = asRecipe({ title: "A" });
    const large = asRecipe({ title: "A", more: "B".repeat(100) });
    expect(standInSizeFns.decompressed(large)).toBeGreaterThan(standInSizeFns.decompressed(small));
    expect(standInSizeFns.encoded(large)).toBeGreaterThan(standInSizeFns.encoded(small));
  });
});
