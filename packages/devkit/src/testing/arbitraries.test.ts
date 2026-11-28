import { BUTTON } from "@retrogenie/console";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arbInputLog, lcgLog } from "./index";

describe("arbInputLog", () => {
  it("yields Uint8Array logs of length 0..600 with the Start bit never set", () => {
    fc.assert(
      fc.property(arbInputLog(), (log) => {
        expect(log).toBeInstanceOf(Uint8Array);
        expect(log.length).toBeGreaterThanOrEqual(0);
        expect(log.length).toBeLessThanOrEqual(600);
        for (const mask of log) {
          expect(mask & BUTTON.start).toBe(0);
        }
      }),
      { numRuns: 50 },
    );
  });

  it("shrinks a failing example while preserving the Start-cleared invariant", () => {
    const arb = arbInputLog();
    const res = fc.check(
      fc.property(arb, (log) => log.length < 5),
      { seed: 42 },
    );
    expect(res.failed).toBe(true);
    if (res.failed && res.counterexample) {
      const shrunk = res.counterexample[0];
      expect(shrunk.length).toBe(5);
      for (const mask of shrunk) {
        expect(mask & BUTTON.start).toBe(0);
      }
    }
  });
});

describe("lcgLog", () => {
  it("is deterministic for the same frames and seed and clears Start", () => {
    const a = lcgLog(120, 12345);
    const b = lcgLog(120, 12345);
    const c = lcgLog(120, 999);

    expect(a).toBeInstanceOf(Uint8Array);
    expect(a.length).toBe(120);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
    for (const mask of a) {
      expect(mask & BUTTON.start).toBe(0);
    }
  });
});

