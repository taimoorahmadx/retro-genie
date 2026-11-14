// Pins design.md "Seeded PRNG and hashing (R9, R10)": mulberry32 with one
// 32-bit state. rngNext(seed) returns [u32 value, u32 next seed];
// rngInt(seed, n) clamps n | 0 to [1, 65536] and returns
// [floor(v * n' / 2^32), next seed].
//
// Known-answer vectors (R9.4) were computed once outside src and frozen here.
// They were cross-checked against two published mulberry32 references, which
// agree on every value below:
// - Tommy Ettinger's original C version:
//   https://gist.github.com/tommyettinger/46a874533244883189143505d203312c
// - bryc's JavaScript port in "PRNGs.md":
//   https://github.com/bryc/code/blob/master/jshash/PRNGs.md#mulberry32
//   (it returns v / 2^32; mulberry32(0) first gives 0.26642920868471265,
//   which is 1144304738 / 2^32).
// Spec: console-runtime, task 4.1. Requirements 9.1, 9.2, 9.3, 9.4.
import { describe, expect, it } from "vitest";
import { rngInt, rngNext } from "./rng";

interface Vector {
  readonly seed: number;
  readonly values: readonly number[];
  readonly seeds: readonly number[];
}

// First 5 outputs, and the seed after each, when chaining rngNext.
const VECTORS: readonly Vector[] = [
  {
    seed: 0,
    values: [1144304738, 1416247, 958946056, 627933444, 2007157716],
    seeds: [1831565813, 3663131626, 1199730143, 3031295956, 567894473],
  },
  {
    seed: 1,
    values: [2693262067, 11749833, 2265367787, 4213581821, 4159151403],
    seeds: [1831565814, 3663131627, 1199730144, 3031295957, 567894474],
  },
  {
    seed: 0xffffffff,
    values: [3850105811, 813802916, 3073704848, 4054706436, 3630262831],
    seeds: [1831565812, 3663131625, 1199730142, 3031295955, 567894472],
  },
];

function isU32(x: number): boolean {
  return Number.isInteger(x) && x >= 0 && x <= 0xffffffff;
}

describe("rngNext known-answer vectors (R9.1, R9.4)", () => {
  for (const vector of VECTORS) {
    it(`gives the frozen first 5 outputs for seed ${vector.seed}`, () => {
      let seed = vector.seed;
      const values: number[] = [];
      const seeds: number[] = [];
      for (let i = 0; i < 5; i++) {
        const [value, next] = rngNext(seed);
        values.push(value);
        seeds.push(next);
        seed = next;
      }
      expect(values).toEqual(vector.values);
      expect(seeds).toEqual(vector.seeds);
    });
  }

  it("returns two u32 numbers", () => {
    for (const vector of VECTORS) {
      const pair = rngNext(vector.seed);
      expect(pair.length).toBe(2);
      expect(isU32(pair[0])).toBe(true);
      expect(isU32(pair[1])).toBe(true);
    }
  });

  it("gives the same pair on repeated calls with the same seed", () => {
    for (const vector of VECTORS) {
      expect(rngNext(vector.seed)).toEqual(rngNext(vector.seed));
    }
  });

  it("returns a next seed that differs from the seed", () => {
    for (const vector of VECTORS) {
      let seed = vector.seed;
      for (let i = 0; i < 5; i++) {
        const [, next] = rngNext(seed);
        expect(next).not.toBe(seed);
        seed = next;
      }
    }
    for (const seed of [2, 0x6d2b79f5, 0x7fffffff, 0x80000000, 0x92d4860a, 0xfffffffe]) {
      expect(rngNext(seed)[1]).not.toBe(seed);
    }
  });
});

describe("rngInt (R9.2, R9.3)", () => {
  it("maps the first rngNext value to floor(v * n / 2^32)", () => {
    // v = 1144304738 for seed 0, 2693262067 for seed 1, 3850105811 for 0xFFFFFFFF.
    const cases: ReadonlyArray<readonly [number, number, number]> = [
      [0, 1, 0],
      [0, 2, 0],
      [0, 6, 1],
      [0, 100, 26],
      [0, 65536, 17460],
      [1, 1, 0],
      [1, 2, 1],
      [1, 6, 3],
      [1, 100, 62],
      [1, 65536, 41095],
      [0xffffffff, 1, 0],
      [0xffffffff, 2, 1],
      [0xffffffff, 6, 5],
      [0xffffffff, 100, 89],
      [0xffffffff, 65536, 58747],
    ];
    for (const [seed, n, expected] of cases) {
      expect(rngInt(seed, n)[0]).toBe(expected);
    }
  });

  it("returns the same next seed as rngNext", () => {
    for (const vector of VECTORS) {
      for (const n of [1, 6, 65536]) {
        const [, next] = rngInt(vector.seed, n);
        expect(next).toBe(rngNext(vector.seed)[1]);
        expect(next).toBe(vector.seeds[0]);
        expect(next).not.toBe(vector.seed);
      }
    }
  });

  it("clamps a bound of 0 or below to 1, so the result is 0", () => {
    for (const vector of VECTORS) {
      for (const n of [0, -1, -6, -65536, -2_147_483_648]) {
        const [value, next] = rngInt(vector.seed, n);
        expect(value).toBe(0);
        expect(next).toBe(vector.seeds[0]);
      }
    }
  });

  it("clamps a bound above 65536 to 65536", () => {
    for (const vector of VECTORS) {
      const capped = rngInt(vector.seed, 65536);
      for (const n of [65537, 100_000, 1 << 20, 2_147_483_647]) {
        expect(rngInt(vector.seed, n)).toEqual(capped);
      }
    }
  });

  it("truncates a fractional bound with n | 0 before clamping", () => {
    expect(rngInt(1, 2.9)).toEqual(rngInt(1, 2));
    expect(rngInt(0xffffffff, 6.5)).toEqual(rngInt(0xffffffff, 6));
    expect(rngInt(1, 0.5)[0]).toBe(0);
  });

  it("does not throw for out-of-range bounds", () => {
    expect(() => rngInt(0, -1)).not.toThrow();
    expect(() => rngInt(0, 0)).not.toThrow();
    expect(() => rngInt(0, 2_147_483_647)).not.toThrow();
    expect(() => rngInt(0, Number.NaN)).not.toThrow();
  });

  it("stays below the clamped bound along the known-answer chains", () => {
    for (const vector of VECTORS) {
      let seed = vector.seed;
      for (let i = 0; i < 5; i++) {
        for (const n of [1, 2, 3, 6, 7, 100, 65535, 65536]) {
          const [value] = rngInt(seed, n);
          expect(Number.isInteger(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThan(n);
        }
        seed = rngNext(seed)[1];
      }
    }
  });
});
