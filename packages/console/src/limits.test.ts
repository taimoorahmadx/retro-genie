// Pins every value in design.md "Constants (R1)", including the sound data
// limits (Audio section) and replay limits (Replay files section) it points to.
// Spec: console-runtime, task 2.1. Requirements 1.1, 1.2, 1.3.
import { describe, expect, it } from "vitest";
import { LIMITS } from "./limits";
import type { Result } from "./result";

describe("LIMITS hardware values (R1.1)", () => {
  it.each([
    ["screenWidth", 160],
    ["screenHeight", 144],
    ["framebufferSize", 23_040],
    ["tileSize", 8],
    ["screenTilesX", 20],
    ["screenTilesY", 18],
    ["shadeCount", 4],
    ["tileBytes", 16],
    ["tileBankMax", 256],
    ["spritesPerScreen", 40],
    ["spritesPerLine", 10],
    ["mapMaxTiles", 256],
    ["fps", 60],
    ["buttonCount", 8],
    ["audioChannels", 4],
  ] as const)("%s is %d", (key, value) => {
    expect(LIMITS[key]).toBe(value);
  });

  it("entitySpriteSizes is [8, 16]", () => {
    expect(LIMITS.entitySpriteSizes).toEqual([8, 16]);
  });
});

describe("LIMITS values added by this spec (R1.2)", () => {
  it.each([
    ["glyphCount", 96],
    ["fxFractionBits", 8],
    ["angleSteps", 256],
    // Sound data limits
    ["sfxPerBankMax", 32],
    ["musicPerBankMax", 8],
    ["sfxStepsMax", 32],
    ["sfxStepFramesMax", 255],
    ["musicRowsMax", 64],
    ["rowFramesMax", 60],
    ["pitchMax", 2047],
    ["volumeMax", 15],
    ["envelopePeriodMax", 15],
    ["sweepPeriodMax", 15],
    ["sweepDeltaMax", 64],
    ["waveSamples", 32],
    ["waveLevels", 16],
    ["audioEventsPerChannelMax", 4],
    // Replay limits
    ["replayTextMax", 1_048_576],
    ["replayFramesMax", 216_000],
    ["replayCheckpointsMax", 4_096],
  ] as const)("%s is %d", (key, value) => {
    expect(LIMITS[key]).toBe(value);
  });
});

describe("LIMITS derived values agree with their sources", () => {
  it("framebufferSize is screenWidth * screenHeight", () => {
    expect(LIMITS.framebufferSize).toBe(LIMITS.screenWidth * LIMITS.screenHeight);
  });

  it("screen tile counts are the screen size divided by tileSize", () => {
    expect(LIMITS.screenTilesX * LIMITS.tileSize).toBe(LIMITS.screenWidth);
    expect(LIMITS.screenTilesY * LIMITS.tileSize).toBe(LIMITS.screenHeight);
  });

  it("tileBytes holds 64 pixels at 2 bits each", () => {
    expect(LIMITS.tileBytes * 8).toBe(LIMITS.tileSize * LIMITS.tileSize * 2);
  });
});

describe("LIMITS is read-only (R1.1)", () => {
  it("is frozen, including the entitySpriteSizes array", () => {
    expect(Object.isFrozen(LIMITS)).toBe(true);
    expect(Object.isFrozen(LIMITS.entitySpriteSizes)).toBe(true);
  });

  it("ignores or rejects writes at runtime", () => {
    const writable = LIMITS as unknown as Record<string, unknown>;
    expect(() => {
      writable.screenWidth = 0;
    }).toThrow(TypeError);
    expect(LIMITS.screenWidth).toBe(160);
  });
});

describe("Result<T, E>", () => {
  it("is a tagged union on ok", () => {
    const good: Result<number, string> = { ok: true, value: 1 };
    const bad: Result<number, string> = { ok: false, error: "nope" };
    const read = (r: Result<number, string>): number | string => (r.ok ? r.value : r.error);
    expect(read(good)).toBe(1);
    expect(read(bad)).toBe("nope");
  });
});
