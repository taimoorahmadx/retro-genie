// CR-P17: PRNG determinism and range for mulberry32.
// design.md "Seeded PRNG and hashing (R9, R10)" and the Correctness Properties table.
// Spec: console-runtime, task 4.2. Requirements 9.1, 9.2, 9.3.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { rngInt, rngNext } from "./rng";
import { arbU32 } from "./testing";

const NUM_RUNS = 1_000;
const INT_BOUND_MAX = 65_536;

// Uniform u32 sampling almost never hits these, and they sit where the
// `| 0` and `>>> 0` conversions in the generator change sign or wrap.
const SEED_EDGES = [0, 1, 0x6d2b79f5, 0x7fffffff, 0x80000000, 0x92d4860a, 0xfffffffe, 0xffffffff];
const arbSeed = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom(...SEED_EDGES) },
  { weight: 4, arbitrary: arbU32 },
);

// fc.integer() covers the full int32 range. Edges around the clamp limits are
// listed explicitly so both sides of 1 and 65536 are always exercised.
const BOUND_EDGES = [
  -2_147_483_648,
  -1,
  0,
  1,
  2,
  INT_BOUND_MAX - 1,
  INT_BOUND_MAX,
  INT_BOUND_MAX + 1,
  2_147_483_647,
];
const arbBound = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom(...BOUND_EDGES) },
  { weight: 2, arbitrary: fc.integer({ min: -8, max: INT_BOUND_MAX + 8 }) },
  { weight: 2, arbitrary: fc.integer() },
);

function clampBound(n: number): number {
  return Math.min(Math.max(n, 1), INT_BOUND_MAX);
}

function isU32(x: number): boolean {
  return Number.isInteger(x) && x >= 0 && x <= 0xffffffff;
}

describe("CR-P17 PRNG determinism and range (R9.1, R9.2, R9.3)", () => {
  it("CR-P17 rngNext gives the same pair on repeated calls with the same seed", () => {
    fc.assert(
      fc.property(arbSeed, (s) => {
        expect(rngNext(s)).toEqual(rngNext(s));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P17 rngNext returns two u32 numbers", () => {
    fc.assert(
      fc.property(arbSeed, (s) => {
        const pair = rngNext(s);
        expect(pair.length).toBe(2);
        expect(isU32(pair[0])).toBe(true);
        expect(isU32(pair[1])).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P17 rngNext returns a next seed that differs from the seed", () => {
    fc.assert(
      fc.property(arbSeed, (s) => {
        expect(rngNext(s)[1]).not.toBe(s);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P17 rngInt(s, n) is an integer from 0 up to, but not including, clamp(n, 1, 65536)", () => {
    fc.assert(
      fc.property(arbSeed, arbBound, (s, n) => {
        const [value] = rngInt(s, n);
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(clampBound(n));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P17 rngInt gives the same pair on repeated calls with the same seed and bound", () => {
    fc.assert(
      fc.property(arbSeed, arbBound, (s, n) => {
        expect(rngInt(s, n)).toEqual(rngInt(s, n));
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
