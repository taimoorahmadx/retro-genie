// Smoke test for the base fast-check arbitraries: samples each one with a fixed
// seed and checks every value stays in its documented range. Later property
// tests (CR-P2, CR-P13, CR-P14, CR-P15, CR-P17, CR-P21, CR-P23) rely on these ranges.
// Spec: console-runtime, tasks 2.2 and 5.3. Requirements 7.2, 7.4, 7.5, 7.6, 8.2, 9.1, 12.2.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BUTTON_ORDER } from "../input";
import { LIMITS } from "../limits";
import {
  arbButtonLog,
  arbButtons,
  arbBytes,
  arbFramebuffer,
  arbInt32,
  arbLatchScript,
  arbPalette,
  arbShade,
  arbTileBank,
  arbTileBytes,
  arbTilePixels,
  arbU32,
} from "./arbitraries";

const SAMPLES = 2_000;
const INT32_MIN = -2_147_483_648;
const INT32_MAX = 2_147_483_647;
const U32_MAX = 4_294_967_295;
const FX_FAST_PATH_BOUNDARY = 67_108_864;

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
  it.each([0, 1, 16, LIMITS.framebufferSize])("yields a Uint8Array of exactly %i bytes", (n) => {
    for (const bytes of sample(arbBytes(n), 20)) {
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBe(n);
    }
  });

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
      expect(v).toBeLessThanOrEqual((1 << LIMITS.buttonCount) - 1);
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

// arbLatchScript (task 5.3) yields an array of events that a property test replays
// against the input latch: { kind: "down", source, button }, { kind: "up", source },
// { kind: "releaseAll" }, and { kind: "sample" }. Sources come from a small pool so
// repeated downs, slides, and ups of live sources are common.
describe("arbLatchScript", () => {
  const scripts = sample(arbLatchScript, 500);
  const events = scripts.flat();

  it("yields arrays of events with valid fields", () => {
    for (const script of scripts) {
      expect(Array.isArray(script)).toBe(true);
      for (const e of script) {
        expect(["down", "up", "releaseAll", "sample"]).toContain(e.kind);
        if (e.kind === "down") {
          expect(typeof e.source).toBe("string");
          expect(e.source.length).toBeGreaterThan(0);
          expect(BUTTON_ORDER).toContain(e.button);
        }
        if (e.kind === "up") {
          expect(typeof e.source).toBe("string");
          expect(e.source.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("produces empty and non-empty scripts of bounded length", () => {
    expect(scripts.some((s) => s.length === 0)).toBe(true);
    expect(scripts.some((s) => s.length > 0)).toBe(true);
    for (const script of scripts) expect(script.length).toBeLessThanOrEqual(200);
  });

  it("uses all four event kinds", () => {
    expect(new Set(events.map((e) => e.kind))).toEqual(
      new Set(["down", "up", "releaseAll", "sample"]),
    );
  });

  it("draws sources from a small pool", () => {
    const sources = new Set<string>();
    for (const e of events) {
      if (e.kind === "down" || e.kind === "up") sources.add(e.source);
    }
    expect(sources.size).toBeGreaterThan(1);
    expect(sources.size).toBeLessThanOrEqual(12);
  });

  it("covers every button in down events", () => {
    const buttons = new Set<string>();
    for (const e of events) {
      if (e.kind === "down") buttons.add(e.button);
    }
    expect(buttons).toEqual(new Set(BUTTON_ORDER));
  });

  it("includes a repeated down from one source on the same button", () => {
    const repeated = scripts.some((script) => {
      const lastButton = new Map<string, string>();
      for (const e of script) {
        if (e.kind === "down") {
          if (lastButton.get(e.source) === e.button) return true;
          lastButton.set(e.source, e.button);
        } else if (e.kind === "up" || e.kind === "releaseAll") {
          if (e.kind === "up") lastButton.delete(e.source);
          else lastButton.clear();
        }
      }
      return false;
    });
    expect(repeated).toBe(true);
  });

  it("includes a down from a source that is already down on another button", () => {
    const slide = scripts.some((script) => {
      const lastButton = new Map<string, string>();
      for (const e of script) {
        if (e.kind === "down") {
          const prev = lastButton.get(e.source);
          if (prev !== undefined && prev !== e.button) return true;
          lastButton.set(e.source, e.button);
        } else if (e.kind === "up") {
          lastButton.delete(e.source);
        } else if (e.kind === "releaseAll") {
          lastButton.clear();
        }
      }
      return false;
    });
    expect(slide).toBe(true);
  });

  it("includes an up that follows a down from the same source", () => {
    const matched = scripts.some((script) => {
      const down = new Set<string>();
      for (const e of script) {
        if (e.kind === "down") down.add(e.source);
        else if (e.kind === "up" && down.has(e.source)) return true;
      }
      return false;
    });
    expect(matched).toBe(true);
  });
});

// Tile arbitraries (task 6.1). Requirements 3.1, 3.3.
describe("arbTilePixels", () => {
  it("yields a Uint8Array of 64 shades from 0 to 3 and covers all four", () => {
    const seen = new Set<number>();
    for (const pixels of sample(arbTilePixels, 200)) {
      expect(pixels).toBeInstanceOf(Uint8Array);
      expect(pixels.length).toBe(LIMITS.tileSize * LIMITS.tileSize);
      for (const p of pixels) {
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThanOrEqual(LIMITS.shadeCount - 1);
        seen.add(p);
      }
    }
    expect(seen).toEqual(new Set([0, 1, 2, 3]));
  });
});

describe("arbTileBytes", () => {
  it("yields a Uint8Array of one tile's bytes across the full 0 to 255 range", () => {
    const seen = new Set<number>();
    for (const bytes of sample(arbTileBytes, 200)) {
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBe(LIMITS.tileBytes);
      for (const b of bytes) seen.add(b);
    }
    expect(Math.min(...seen)).toBe(0);
    expect(Math.max(...seen)).toBe(255);
  });
});

describe("arbTileBank(n)", () => {
  it.each([0, 1, 4, LIMITS.tileBankMax])("yields a Uint8Array of exactly %i tiles", (n) => {
    for (const bank of sample(arbTileBank(n), 10)) {
      expect(bank).toBeInstanceOf(Uint8Array);
      expect(bank.length).toBe(LIMITS.tileBytes * n);
    }
  });
});
// Framebuffer and palette arbitraries (task 6.3). Requirements 2.5, 2.7.
describe("arbFramebuffer", () => {
  it("yields a Uint8Array of 23,040 shades from 0 to 3 and covers all four", () => {
    const seen = new Set<number>();
    for (const fb of sample(arbFramebuffer, 20)) {
      expect(fb).toBeInstanceOf(Uint8Array);
      expect(fb.length).toBe(LIMITS.framebufferSize);
      // One assertion per buffer: per-pixel expect calls over 20 x 23,040 values are too slow.
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < fb.length; i++) {
        const v = fb[i] as number;
        if (v < min) min = v;
        if (v > max) max = v;
        seen.add(v);
      }
      expect(min).toBeGreaterThanOrEqual(0);
      expect(max).toBeLessThanOrEqual(LIMITS.shadeCount - 1);
    }
    expect(seen).toEqual(new Set([0, 1, 2, 3]));
  });
});
describe("arbPalette", () => {
  it("yields 4 integer colors from 0x000000 to 0xFFFFFF", () => {
    for (const palette of sample(arbPalette, 200)) {
      expect(palette.length).toBe(LIMITS.shadeCount);
      for (const c of palette) {
        expect(Number.isInteger(c)).toBe(true);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(0xffffff);
      }
    }
  });
  it("yields more than one distinct palette", () => {
    const keys = new Set(sample(arbPalette, 50).map((p) => p.join(",")));
    expect(keys.size).toBeGreaterThan(1);
  });
});
