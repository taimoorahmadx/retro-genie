// Example tests for cartridgeSizeFns (design C5, decisions 7 and 8).
// Spec: cartridge-format, task 1.3. Requirement 2.7.
import { readFileSync } from "node:fs";
import { SCHEMA_LIMITS, type SizeFns, validateRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { canonicalize } from "./canonicalize";
import { encodeCartridge } from "./encode";
import { cartridgeSizeFns } from "./size-fns";
import { SIZE_UNKNOWN } from "./types";

const SEED_NAMES = [
  "cat-pizza-race",
  "crypt-crawler",
  "falling-pumpkins",
  "haunted-forest-runner",
] as const;

function loadSeed(name: string): Record<string, unknown> {
  const url = new URL(`../../../templates/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Record<string, unknown>;
}

// The size functions take a Recipe; hostile values are cast on purpose.
function asRecipe(value: unknown): Parameters<SizeFns["encoded"]>[0] {
  return value as Parameters<SizeFns["encoded"]>[0];
}

function canonicalLength(value: unknown): number {
  const result = canonicalize(value);
  if (!result.ok) {
    throw new Error("test value must be canonical");
  }
  return result.value.length;
}

describe("cartridgeSizeFns for the seeds", () => {
  it.each(SEED_NAMES)("encoded(%s) equals the length encodeCartridge produces", (name) => {
    const recipe = loadSeed(name);
    const encoded = encodeCartridge({ recipe });
    expect(encoded.ok).toBe(true);
    if (encoded.ok) {
      expect(cartridgeSizeFns.encoded(asRecipe(recipe))).toBe(encoded.value.bytes.length);
    }
  });

  it.each(SEED_NAMES)("decompressed(%s) equals the canonical length of { recipe }", (name) => {
    const recipe = loadSeed(name);
    expect(cartridgeSizeFns.decompressed(asRecipe(recipe))).toBe(canonicalLength({ recipe }));
  });

  it("returns positive safe integers below SIZE_UNKNOWN, and encoded is smaller than decompressed", () => {
    for (const name of SEED_NAMES) {
      const recipe = asRecipe(loadSeed(name));
      const encoded = cartridgeSizeFns.encoded(recipe);
      const decompressed = cartridgeSizeFns.decompressed(recipe);
      for (const size of [encoded, decompressed]) {
        expect(Number.isSafeInteger(size)).toBe(true);
        expect(size).toBeGreaterThan(0);
        expect(size).toBeLessThan(SIZE_UNKNOWN);
      }
      expect(encoded).toBeLessThan(decompressed);
    }
  });

  it("does not depend on the key order of the recipe", () => {
    const recipe = loadSeed("crypt-crawler");
    const reversed = Object.fromEntries(Object.entries(recipe).reverse());
    expect(cartridgeSizeFns.encoded(asRecipe(reversed))).toBe(
      cartridgeSizeFns.encoded(asRecipe(recipe)),
    );
    expect(cartridgeSizeFns.decompressed(asRecipe(reversed))).toBe(
      cartridgeSizeFns.decompressed(asRecipe(recipe)),
    );
  });
});

describe("cartridgeSizeFns keeps no memo", () => {
  it("gives the same value for repeated calls", () => {
    const recipe = asRecipe(loadSeed("falling-pumpkins"));
    expect(cartridgeSizeFns.encoded(recipe)).toBe(cartridgeSizeFns.encoded(recipe));
    expect(cartridgeSizeFns.decompressed(recipe)).toBe(cartridgeSizeFns.decompressed(recipe));
  });

  it("follows a change made to the same object between two calls", () => {
    const recipe = loadSeed("crypt-crawler");
    const before = cartridgeSizeFns.decompressed(asRecipe(recipe));
    const beforeEncoded = cartridgeSizeFns.encoded(asRecipe(recipe));
    recipe.title = "A much longer title";
    expect(cartridgeSizeFns.decompressed(asRecipe(recipe))).toBe(
      before + "A much longer title".length - "Crypt Crawler".length,
    );
    expect(cartridgeSizeFns.encoded(asRecipe(recipe))).not.toBe(beforeEncoded);
  });

  it("leaves the recipe deep-equal to a copy made before the call", () => {
    const recipe = loadSeed("cat-pizza-race");
    const before = structuredClone(recipe);
    cartridgeSizeFns.encoded(asRecipe(recipe));
    cartridgeSizeFns.decompressed(asRecipe(recipe));
    expect(recipe).toEqual(before);
  });
});

describe("cartridgeSizeFns on values that cannot be measured", () => {
  const seed = loadSeed("crypt-crawler");
  const cyclic: Record<string, unknown> = { ...seed };
  cyclic.self = cyclic;
  const throwingProxy = new Proxy(
    {},
    {
      get() {
        throw new Error("boom");
      },
      ownKeys() {
        throw new Error("boom");
      },
      getOwnPropertyDescriptor() {
        throw new Error("boom");
      },
      getPrototypeOf() {
        throw new Error("boom");
      },
    },
  );
  const throwingGetter = {};
  Object.defineProperty(throwingGetter, "title", {
    enumerable: true,
    get() {
      throw new Error("boom");
    },
  });

  const cases: [string, unknown][] = [
    ["a cyclic recipe", cyclic],
    ["a lone high surrogate", { ...seed, title: "Bad \ud800" }],
    ["a lone low surrogate", { ...seed, title: "\udc00 Bad" }],
    ["an undefined member", { ...seed, extra: undefined }],
    ["NaN", { ...seed, extra: Number.NaN }],
    ["Infinity", { ...seed, extra: Number.POSITIVE_INFINITY }],
    ["a Date", { ...seed, extra: new Date(0) }],
    ["a function", { ...seed, extra: () => 1 }],
    ["a bigint", { ...seed, extra: 1n }],
    ["a throwing getter", throwingGetter],
    ["a throwing proxy", throwingProxy],
  ];

  it.each(cases)(
    "returns SIZE_UNKNOWN for %s from both functions, without throwing",
    (_name, recipe) => {
      expect(() => cartridgeSizeFns.encoded(asRecipe(recipe))).not.toThrow();
      expect(() => cartridgeSizeFns.decompressed(asRecipe(recipe))).not.toThrow();
      expect(cartridgeSizeFns.encoded(asRecipe(recipe))).toBe(SIZE_UNKNOWN);
      expect(cartridgeSizeFns.decompressed(asRecipe(recipe))).toBe(SIZE_UNKNOWN);
    },
  );

  it("returns SIZE_UNKNOWN for a recipe nested deeper than the canonical limit", () => {
    const deep: Record<string, unknown> = {};
    let cursor = deep;
    for (let i = 0; i < 100; i += 1) {
      const next: Record<string, unknown> = {};
      cursor.next = next;
      cursor = next;
    }
    expect(cartridgeSizeFns.encoded(asRecipe(deep))).toBe(SIZE_UNKNOWN);
    expect(cartridgeSizeFns.decompressed(asRecipe(deep))).toBe(SIZE_UNKNOWN);
  });

  it("measures decompressed but gives SIZE_UNKNOWN for encoded when the canonical bytes pass the cap", () => {
    const recipe = { ...seed, filler: "x".repeat(SCHEMA_LIMITS.cartridgeDecompressedMax + 1) };
    const length = canonicalLength({ recipe });
    expect(length).toBeGreaterThan(SCHEMA_LIMITS.cartridgeDecompressedMax);
    expect(cartridgeSizeFns.decompressed(asRecipe(recipe))).toBe(length);
    expect(cartridgeSizeFns.encoded(asRecipe(recipe))).toBe(SIZE_UNKNOWN);
  });
});

describe("cartridgeSizeFns as the size functions of validateRecipe", () => {
  it("lets every seed pass the size stage", () => {
    for (const name of SEED_NAMES) {
      const result = validateRecipe(loadSeed(name), {
        catalog: [],
        limits: SCHEMA_LIMITS,
        sizeFns: cartridgeSizeFns,
      });
      expect(result.ok).toBe(true);
    }
  });

  it("gives validateRecipe a size above the caps, so it reports a size error and not size_function_failed", () => {
    // SIZE_UNKNOWN is a safe integer, so validateRecipe's readSize accepts it and compares it to the caps.
    const sizes = [
      cartridgeSizeFns.encoded(asRecipe(Number.NaN)),
      cartridgeSizeFns.decompressed(asRecipe({ title: "\ud800" })),
    ];
    for (const size of sizes) {
      expect(Number.isSafeInteger(size)).toBe(true);
      expect(size).toBeGreaterThan(SCHEMA_LIMITS.cartridgeDecompressedMax);
      expect(size).toBeGreaterThan(SCHEMA_LIMITS.cartridgeCompressedMax);
    }
  });
});
