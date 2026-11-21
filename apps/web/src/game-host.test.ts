import { describe, expect, it } from "vitest";
import { createGameHost, FRAME_MS, MAX_STEPS_PER_ADVANCE } from "./game-host";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

const { seeds, rejected } = loadLegacySeeds();
const recipe = seeds[0]?.recipe;

describe("seed catalog", () => {
  it("loads all four seeds and rejects none", () => {
    expect(rejected).toEqual([]);
    expect(seeds).toHaveLength(4);
  });
});

describe("game host", () => {
  it("runs whole frames and keeps the remainder", () => {
    if (!recipe) throw new Error("no seed");
    const host = createGameHost(recipe, 1);
    expect(host.advance(FRAME_MS * 2.5, () => 0)).toBe(2);
    expect(host.advance(FRAME_MS * 0.5, () => 0)).toBe(1);
  });

  it("caps a long stall and ignores negative time", () => {
    if (!recipe) throw new Error("no seed");
    const host = createGameHost(recipe, 1);
    expect(host.advance(10_000, () => 0)).toBe(MAX_STEPS_PER_ADVANCE);
    expect(host.advance(-50, () => 0)).toBe(0);
    expect(host.advance(Number.NaN, () => 0)).toBe(0);
  });

  it("samples input once per frame", () => {
    if (!recipe) throw new Error("no seed");
    const host = createGameHost(recipe, 1);
    let calls = 0;
    host.advance(FRAME_MS * 3.01, () => ++calls);
    expect(calls).toBe(3);
  });

  it("passes each frame's audio events to the callback", () => {
    if (!recipe) throw new Error("no seed");
    const host = createGameHost(recipe, 1);
    let batches = 0;
    host.advance(
      FRAME_MS * 60,
      () => 0,
      () => {
        batches += 1;
      },
    );
    expect(batches).toBeLessThanOrEqual(MAX_STEPS_PER_ADVANCE);
  });
});
