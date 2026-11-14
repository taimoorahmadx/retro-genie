// CR-P15: fixed-point arithmetic matches an exact BigInt reference.
// The reference lives only in this test: exact integer math, floor toward
// negative infinity, then clamp to int32. design.md "Fixed-point math (R8)".
// Spec: console-runtime, task 3.2. Requirements 8.1, 8.2, 8.3.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FX_MAX, FX_MIN, fxAdd, fxDiv, fxFloor, fxFromInt, fxMul, fxSub } from "./fx";
import { arbInt32 } from "./testing/arbitraries";

const NUM_RUNS = 1_000;
const INT32_MIN_BIG = -2_147_483_648n;
const INT32_MAX_BIG = 2_147_483_647n;
const ONE_BIG = 256n;

// Integers n with n * 256 inside int32, so fxFromInt does not saturate.
const REPRESENTABLE_MIN = -8_388_608;
const REPRESENTABLE_MAX = 8_388_607;

function clampBig(v: bigint): number {
  if (v > INT32_MAX_BIG) return Number(INT32_MAX_BIG);
  if (v < INT32_MIN_BIG) return Number(INT32_MIN_BIG);
  return Number(v);
}

// BigInt `/` truncates toward zero; step down by one when the signs differ and
// there is a remainder, which gives the floor.
function floorDivBig(n: bigint, d: bigint): bigint {
  const q = n / d;
  const r = n % d;
  if (r !== 0n && r < 0n !== d < 0n) return q - 1n;
  return q;
}

function refAdd(a: number, b: number): number {
  return clampBig(BigInt(a) + BigInt(b));
}

function refSub(a: number, b: number): number {
  return clampBig(BigInt(a) - BigInt(b));
}

function refMul(a: number, b: number): number {
  return clampBig(floorDivBig(BigInt(a) * BigInt(b), ONE_BIG));
}

function refDiv(a: number, b: number): number {
  if (b === 0) {
    if (a > 0) return FX_MAX;
    if (a < 0) return FX_MIN;
    return 0;
  }
  return clampBig(floorDivBig(BigInt(a) * ONE_BIG, BigInt(b)));
}

// Object.is instead of toBe-style equality so a stray -0 from the
// implementation fails: results must be plain int32 values.
function expectSame(actual: number, expected: number): void {
  expect(Object.is(actual, expected)).toBe(true);
}

const arbDivisor = fc.oneof(
  { weight: 1, arbitrary: fc.constant(0) },
  { weight: 1, arbitrary: fc.integer({ min: -512, max: 512 }) },
  { weight: 4, arbitrary: arbInt32 },
);

describe("CR-P15 fixed-point matches the BigInt reference", () => {
  it("CR-P15 fxAdd equals the clamped exact sum", () => {
    fc.assert(
      fc.property(arbInt32, arbInt32, (a, b) => {
        expectSame(fxAdd(a, b), refAdd(a, b));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P15 fxSub equals the clamped exact difference", () => {
    fc.assert(
      fc.property(arbInt32, arbInt32, (a, b) => {
        expectSame(fxSub(a, b), refSub(a, b));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P15 fxMul equals floor(a * b / 256), clamped", () => {
    fc.assert(
      fc.property(arbInt32, arbInt32, (a, b) => {
        expectSame(fxMul(a, b), refMul(a, b));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P15 fxDiv equals floor(a * 256 / b), clamped, with the divide-by-zero rule", () => {
    fc.assert(
      fc.property(arbInt32, arbDivisor, (a, b) => {
        expectSame(fxDiv(a, b), refDiv(a, b));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P15 fxFloor(fxFromInt(n)) equals n across the representable range", () => {
    const arbRepresentable = fc.oneof(
      { weight: 1, arbitrary: fc.constantFrom(REPRESENTABLE_MIN, -1, 0, 1, REPRESENTABLE_MAX) },
      { weight: 4, arbitrary: fc.integer({ min: REPRESENTABLE_MIN, max: REPRESENTABLE_MAX }) },
    );
    fc.assert(
      fc.property(arbRepresentable, (n) => {
        expectSame(fxFloor(fxFromInt(n)), n);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
