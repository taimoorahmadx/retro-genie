// CR-P16: trig identities for the Q8 sine table, 256 angle steps per turn.
// design.md "Fixed-point math (R8)", Trig, and the Correctness Properties table.
// Spec: console-runtime, task 3.4. Requirements 8.4.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fxCos, fxSin } from "./fx-trig";

const NUM_RUNS = 1_000;
const FX_ONE_SQUARED = 65_536;
const PYTHAGOREAN_TOLERANCE = 363;

// fc.integer() defaults to the full int32 range. Sums like a + 128 can leave
// int32 as plain numbers, and `& 255` still keeps the right low 8 bits.
const arbAngle = fc.integer();

// `0 - v` instead of `-v`, so negating a zero entry gives +0 and toBe matches.
function neg(v: number): number {
  return 0 - v;
}

describe("CR-P16 trig identities (R8.4)", () => {
  it("CR-P16 fxSin has period 256: fxSin(a) = fxSin(a & 255)", () => {
    fc.assert(
      fc.property(arbAngle, (a) => {
        expect(fxSin(a)).toBe(fxSin(a & 255));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P16 fxCos is a quarter turn ahead: fxCos(a) = fxSin(a + 64)", () => {
    fc.assert(
      fc.property(arbAngle, (a) => {
        expect(fxCos(a)).toBe(fxSin(a + 64));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P16 half-turn antisymmetry: fxSin(a + 128) = -fxSin(a)", () => {
    fc.assert(
      fc.property(arbAngle, (a) => {
        expect(fxSin(a + 128)).toBe(neg(fxSin(a)));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P16 mirror symmetry: fxSin(128 - a) = fxSin(a)", () => {
    fc.assert(
      fc.property(arbAngle, (a) => {
        expect(fxSin(128 - a)).toBe(fxSin(a));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P16 range: fxSin(a) and fxCos(a) are integers with abs <= 256", () => {
    fc.assert(
      fc.property(arbAngle, (a) => {
        const s = fxSin(a);
        const c = fxCos(a);
        expect(Number.isInteger(s)).toBe(true);
        expect(Number.isInteger(c)).toBe(true);
        expect(Math.abs(s)).toBeLessThanOrEqual(256);
        expect(Math.abs(c)).toBeLessThanOrEqual(256);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P16 Pythagorean bound: abs(sin^2 + cos^2 - 65536) <= 363", () => {
    fc.assert(
      fc.property(arbAngle, (a) => {
        const s = fxSin(a);
        const c = fxCos(a);
        expect(Math.abs(s * s + c * c - FX_ONE_SQUARED)).toBeLessThanOrEqual(PYTHAGOREAN_TOLERANCE);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
