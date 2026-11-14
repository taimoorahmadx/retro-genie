// Smoke test for the base fast-check arbitraries: samples each one with a fixed
// seed and checks every value stays in its documented range. Later property
// tests (CR-P2, CR-P13, CR-P15, CR-P17, CR-P21, CR-P23) rely on these ranges.
// Spec: console-runtime, task 2.2. Requirements 7.2, 8.2, 9.1, 12.2.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LIMITS } from "../limits";
import {
  arbBytes,
  arbButtonLog,
  arbButtons,
  arbInt32,
  arbShade,
  arbU32,
} from "./arbitraries";

const SAMPLES = 2_000;
const INT32_MIN = -(2 ** 31);
const INT32_MAX = 2 ** 31 - 1;
const U32_MAX = 2 ** 32 - 1;
const FX_FAST_PATH_BOUNDARY = 2 ** 26;

// A fixed seed keeps the smoke test deterministic across runs.
function sample<T>(arb: fc.Arbitrary<T>, numRuns = SAMPLES): T[] {
  return fc.sample(arb, { seed: 42, numRuns });
}

describe("arbShade", () => {
  it("yields integer shades 0 to 3 and covers all four", () => {
    const values = sample(arbShade);
    for (const v of values) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(LIMITS.shadeCount - 1);
    }
    expect(new Set(values)).toEqual(new Set([0, 1, 2, 3]));
  });
});

describe("arbInt32", () => {
  it("yields integers in the int32 range", () => {
    for (const v of sample(arbInt32)) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(INT32_MIN);
      expect(v).toBeLessThanOrEqual(INT32_MAX);
    }
  });

  it("is biased to the int32 edges", () => {
    const values = new Set(sample(arbInt32));
    expect(values.has(INT32_MIN)).toBe(true);
    expect(values.has(INT32_MAX)).toBe(true);
    expect(values.has(0)).toBe(true);
  });

  it("is biased to the 2^26 fxMul fast-path boundaries", () => {
    // fxMul switches paths at a magnitude of 2^26 (design, fixed-point section).
    const nearBoundary = sample(arbInt32).filter(
      (v) => Math.abs(Math.abs(v) - FX_FAST_PATH_BOUNDARY) <= 1,
    );
    expect(nearBoundary.some((v) => v > 0)).toBe(true);
    expect(nearBoundary.some((v) => v < 0)).toBe(true);
  });
});

describe("arbU32", () => {
  it("yields integers from 0 to 2^32 - 1", () => {
    for (const v of sample(arbU32)) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(U32_MAX);
    }
  });

  it("reaches values above the int32 range", () => {
    expect(sample(arbU32).some((v) => v > INT32_MAX)).toBe(true);
  });
});

describe("arbBytes(n)", () => {
  it.each([0, 1, 16, LIMITS.framebufferSize])(
    "yields a Uint8Array of exactly %i bytes",
    (n) => {
      for (const bytes of sample(arbBytes(n), 20)) {
        expect(bytes).toBeInstanceOf(Uint8Array);
        expect(bytes.length).toBe(n);
      }
    },
  );

  it("fills bytes across the full 0 to 255 range", () => {
    const seen = new Set<number>();
    for (const bytes of sample(arbBytes(64), 200)) {
      for (const b of bytes) seen.add(b);
    }
    expect(Math.min(...seen)).toBe(0);
    expect(Math.max(...seen)).toBe(255);
  });
});

describe("arbButtons", () => {
  it("yields 8-bit button masks from 0 to 255", () => {
    const values = sample(arbButtons);
    for (const v of values) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(2 ** LIMITS.buttonCount - 1);
    }
    expect(values.some((v) => v === 0)).toBe(true);
    expect(values.some((v) => v > 0)).toBe(true);
  });
});

describe("arbButtonLog", () => {
  it("yields a Uint8Array of one mask per frame within the replay frame limit", () => {
    for (const log of sample(arbButtonLog, 200)) {
      expect(log).toBeInstanceOf(Uint8Array);
      expect(log.length).toBeLessThanOrEqual(LIMITS.replayFramesMax);
    }
  });

  it("produces logs of more than one length, including non-empty ones", () => {
    const lengths = new Set(sample(arbButtonLog, 200).map((log) => log.length));
    expect(lengths.size).toBeGreaterThan(1);
    expect([...lengths].some((n) => n > 0)).toBe(true);
  });
});
