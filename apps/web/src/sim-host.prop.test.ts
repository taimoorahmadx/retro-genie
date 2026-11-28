// DK-P1: the generic host matches an independent run.
// Feature: dev-kit, Property 1: the generic host matches an independent run
// Validates: Requirements 4.3, 4.4
// Spec: dev-kit, task 2.3.
import { runFrames } from "@retrogenie/console";
import { arbInputLog } from "@retrogenie/devkit/testing";
import { createGame, simulation } from "@retrogenie/engines";
import { arbRecipe } from "@retrogenie/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createSimHost, FRAME_MS } from "./sim-host";

const NUM_RUNS = 30;

// Each entry is how many frames one advance call covers, so the accumulator path is used,
// not only one frame per call.
const arbChunking = fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 1, maxLength: 20 });

describe("sim host property", () => {
  it("DK-P1: per-frame hashes of createSimHost equal the checkpoint hashes of an independent runFrames", () => {
    fc.assert(
      fc.property(
        arbRecipe,
        fc.nat(),
        arbInputLog(),
        arbChunking,
        (recipe, seed, log, chunking) => {
          // Reference: the console's own loop, which never touches sim-host.ts or game-host.ts.
          const reference = runFrames(simulation, createGame(recipe, seed), log, {
            checkpointEvery: 1,
          }).checkpoints.map((checkpoint) => checkpoint.hash);
          expect(reference).toHaveLength(log.length + 1);

          const host = createSimHost(simulation, createGame(recipe, seed));
          // sampleInput runs before each step, so the state it sees is the state after all
          // earlier frames: hashes[k] is the hash of frame k.
          const hashes: number[] = [];
          const sampleInput = (): number => {
            const frame = hashes.length;
            hashes.push(simulation.hash(host.state()));
            return log[frame] ?? 0;
          };

          // Float drift in the accumulator may run a frame later than its chunk, so keep
          // calling until the log is consumed. Chunks are cut short near the end to avoid
          // running far past it.
          let call = 0;
          while (hashes.length < log.length && call < 10_000) {
            const remaining = log.length - hashes.length;
            const frames = Math.min(chunking[call % chunking.length] ?? 1, remaining);
            host.advance(FRAME_MS * frames, sampleInput);
            call += 1;
          }
          // Frame N has no sampleInput call unless the host overshot, so read it from the state.
          if (hashes.length === log.length) hashes.push(simulation.hash(host.state()));

          expect(hashes.slice(0, log.length + 1)).toEqual(reference);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
