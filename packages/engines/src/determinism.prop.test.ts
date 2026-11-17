// GS-P4: the same recipe, seed, and inputs always give the same game.
// Feature: game-schema-and-template-system, Property 4: The same recipe, seed, and inputs always give the same game
// Validates: Requirements 7.3, 7.7, 7.9
// Spec: game-schema-and-template-system, task 5.6.
import { arbButtonLog } from "@retrogenie/console/testing";
import type { ValidRecipe } from "@retrogenie/schema";
import { arbRecipe } from "@retrogenie/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createGame, type GameState, hashGameState } from "./state";
import { stepGame } from "./step";

const NUM_RUNS = 50;
// The console generator also makes very long logs; the property is stated for 0 to 600 frames.
const MAX_FRAMES = 600;

// hashes[k] is the hash of the state after k steps, so hashes[0] is the new game.
function hashRun(recipe: ValidRecipe, seed: number, log: Uint8Array): number[] {
  let state = createGame(recipe, seed);
  const hashes = [hashGameState(state)];
  for (let i = 0; i < log.length; i++) {
    state = stepGame(state, log[i] ?? 0).state;
    hashes.push(hashGameState(state));
  }
  return hashes;
}

// Steps a state through log[from..] and returns the hash after each step.
function continueRun(start: GameState, log: Uint8Array, from: number): number[] {
  let state = start;
  const hashes: number[] = [];
  for (let i = from; i < log.length; i++) {
    state = stepGame(state, log[i] ?? 0).state;
    hashes.push(hashGameState(state));
  }
  return hashes;
}

const arbLog = arbButtonLog.map((log) => log.slice(0, MAX_FRAMES));

describe("GS-P4: the same recipe, seed, and inputs always give the same game", () => {
  it("GS-P4: two runs from the same recipe, seed, and input log hash equal on every frame", () => {
    fc.assert(
      fc.property(arbRecipe, fc.integer(), arbLog, (recipe, seed, log) => {
        const a = hashRun(recipe, seed, log);
        const b = hashRun(structuredClone(recipe), seed, Uint8Array.from(log));
        expect(a).toHaveLength(log.length + 1);
        expect(b).toEqual(a);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("GS-P4: a run resumed from a structuredClone snapshot at a random frame continues with equal hashes", () => {
    fc.assert(
      fc.property(arbRecipe, fc.integer(), arbLog, fc.nat(), (recipe, seed, log, pick) => {
        const resumeAt = pick % (log.length + 1);
        let state = createGame(recipe, seed);
        const original = [hashGameState(state)];
        let snapshot: GameState | undefined;
        for (let i = 0; i <= log.length; i++) {
          if (i === resumeAt) snapshot = structuredClone(state);
          if (i === log.length) break;
          state = stepGame(state, log[i] ?? 0).state;
          original.push(hashGameState(state));
        }
        expect(snapshot).toBeDefined();
        if (snapshot === undefined) return;
        // The snapshot hashes like the live state did at that frame.
        expect(hashGameState(snapshot)).toBe(original[resumeAt]);
        const resumed = continueRun(snapshot, log, resumeAt);
        expect(resumed).toEqual(original.slice(resumeAt + 1));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("GS-P4: a seed and its u32 reduction give the same game", () => {
    fc.assert(
      fc.property(arbRecipe, fc.integer(), arbLog, (recipe, seed, log) => {
        const short = log.slice(0, 60);
        expect(hashRun(recipe, seed, short)).toEqual(hashRun(recipe, seed >>> 0, short));
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
