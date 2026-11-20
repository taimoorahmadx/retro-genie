// Shared generators for the cartridge property tests (design, Property 1 generator).
// Test-only: not exported from index.ts.
// Spec: cartridge-format, task 1.5.
import { SCHEMA_LIMITS, validateRecipe } from "@retrogenie/schema";
import { arbRecipe } from "@retrogenie/schema/testing";
import fc from "fast-check";
import { cartridgeSizeFns } from "../size-fns";
import type { Cartridge, Lineage } from "../types";

const arbId22 = fc.stringMatching(/^[A-Za-z0-9_-]{22}$/);

export const arbLineage: fc.Arbitrary<Lineage> = fc.record({
  parentId: arbId22,
  rootId: arbId22,
  generation: fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }),
});

// Only cartridges whose recipe the real validator accepts with the real size functions, so
// encodeCartridge is expected to succeed on every value.
export const arbCartridge: fc.Arbitrary<Cartridge> = fc
  .record({ recipe: arbRecipe, lineage: arbLineage }, { requiredKeys: ["recipe"] })
  .filter(
    (cartridge) =>
      validateRecipe(cartridge.recipe, {
        catalog: [],
        limits: SCHEMA_LIMITS,
        sizeFns: cartridgeSizeFns,
      }).ok,
  );

// mulberry32: a small seeded PRNG, so a failing permutation replays from its seed.
function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = out[i] as T;
    out[i] = out[j] as T;
    out[j] = a;
  }
  return out;
}

function reorder(value: unknown, random: () => number): unknown {
  if (Array.isArray(value)) {
    // Array order is data, so only the contents are copied.
    return value.map((item) => reorder(item, random));
  }
  if (typeof value === "object" && value !== null) {
    const source = value as Record<string, unknown>;
    const copy: Record<string, unknown> = {};
    for (const key of shuffled(Object.keys(source), random)) {
      // defineProperty so a key such as "__proto__" stays an own data property.
      Object.defineProperty(copy, key, {
        value: reorder(source[key], random),
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return copy;
  }
  return value;
}

// Deep copy with every object's keys inserted in an order drawn from the seed.
export function reorderKeys<T>(value: T, seed: number): T {
  return reorder(value, makeRandom(seed)) as T;
}
