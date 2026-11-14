// CR-P13: input mask reduction and edges.
// design.md "Input (R7)" and the Correctness Properties table.
// Spec: console-runtime, task 5.2. Requirements 7.2, 7.3, 7.8.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  BUTTON,
  BUTTON_ORDER,
  HOST_RESERVED_BUTTONS,
  pressedEdges,
  releasedEdges,
  toMask,
  toSimMask,
} from "./input";
import { arbButtons } from "./testing";

const NUM_RUNS = 1_000;

// Host values that are not clean 8-bit masks: NaN, infinities, -0, fractions,
// negatives, and numbers above 2^31 and 2^32 where `| 0` wraps.
const NUMBER_EDGES = [
  Number.NaN,
  Number.POSITIVE_INFINITY,
  Number.NEGATIVE_INFINITY,
  -0,
  0.5,
  -0.5,
  255.9,
  256,
  -1,
  -256,
  2_147_483_647,
  2_147_483_648,
  -2_147_483_648,
  4_294_967_295,
  4_294_967_296,
  Number.MAX_SAFE_INTEGER,
  Number.MIN_SAFE_INTEGER,
  Number.MAX_VALUE,
  Number.MIN_VALUE,
];

const arbAnyNumber: fc.Arbitrary<number> = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom(...NUMBER_EDGES) },
  { weight: 2, arbitrary: fc.double() },
  { weight: 2, arbitrary: fc.integer() },
  {
    weight: 1,
    arbitrary: fc.integer({ min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER }),
  },
  { weight: 2, arbitrary: arbButtons },
);

function isMask(x: number): boolean {
  return Number.isInteger(x) && x >= 0 && x <= 0xff && !Object.is(x, -0);
}

describe("CR-P13 input mask reduction and edges (R7.2, R7.3, R7.8)", () => {
  it("CR-P13 toMask of any number is an integer from 0 to 255", () => {
    fc.assert(
      fc.property(arbAnyNumber, (n) => {
        expect(isMask(toMask(n))).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P13 toMask is idempotent", () => {
    fc.assert(
      fc.property(arbAnyNumber, (n) => {
        const m = toMask(n);
        expect(toMask(m)).toBe(m);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P13 toMask leaves every valid 8-bit mask unchanged", () => {
    fc.assert(
      fc.property(arbButtons, (m) => {
        expect(toMask(m)).toBe(m);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P13 pressedEdges is cur & ~prev and releasedEdges is prev & ~cur for button masks", () => {
    fc.assert(
      fc.property(arbButtons, arbButtons, (prev, cur) => {
        expect(pressedEdges(prev, cur)).toBe(cur & ~prev & 0xff);
        expect(releasedEdges(prev, cur)).toBe(prev & ~cur & 0xff);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P13 edges of any numbers equal the edges of their reduced masks and are 8-bit", () => {
    fc.assert(
      fc.property(arbAnyNumber, arbAnyNumber, (prev, cur) => {
        const p = toMask(prev);
        const c = toMask(cur);
        const pressed = pressedEdges(prev, cur);
        const released = releasedEdges(prev, cur);
        expect(isMask(pressed)).toBe(true);
        expect(isMask(released)).toBe(true);
        expect(pressed).toBe(c & ~p & 0xff);
        expect(released).toBe(p & ~c & 0xff);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P13 pressed and released edges never overlap and account for every change", () => {
    fc.assert(
      fc.property(arbAnyNumber, arbAnyNumber, (prev, cur) => {
        const p = toMask(prev);
        const c = toMask(cur);
        const pressed = pressedEdges(prev, cur);
        const released = releasedEdges(prev, cur);
        expect(pressed & released).toBe(0);
        expect(pressed | released).toBe(p ^ c);
        // Applying the edges to the previous mask gives the current mask.
        expect((p | pressed) & ~released & 0xff).toBe(c);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P13 equal masks have no edges", () => {
    fc.assert(
      fc.property(arbAnyNumber, (n) => {
        expect(pressedEdges(n, n)).toBe(0);
        expect(releasedEdges(n, n)).toBe(0);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P13 toSimMask never contains a host-reserved button", () => {
    fc.assert(
      fc.property(arbAnyNumber, (n) => {
        const sim = toSimMask(n);
        expect(isMask(sim)).toBe(true);
        expect(sim & HOST_RESERVED_BUTTONS).toBe(0);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P13 toSimMask keeps every button that is not host-reserved", () => {
    fc.assert(
      fc.property(arbAnyNumber, (n) => {
        const m = toMask(n);
        expect(toSimMask(n)).toBe(m & ~HOST_RESERVED_BUTTONS & 0xff);
        for (const name of BUTTON_ORDER) {
          const bit = BUTTON[name];
          if ((HOST_RESERVED_BUTTONS & bit) === 0) {
            expect(toSimMask(n) & bit).toBe(m & bit);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P13 toSimMask is idempotent", () => {
    fc.assert(
      fc.property(arbAnyNumber, (n) => {
        const sim = toSimMask(n);
        expect(toSimMask(sim)).toBe(sim);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
