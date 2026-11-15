// CR-P21: runner determinism and checkpoint frames.
// design.md "Step/render contract and runner (R12)" and Property 21.
// The seed is chainSim's initial state. Frame k is the state after k steps, so frame 0
// is the initial state. Checkpoints sit at every k in 0..n with k % every === 0, plus n.
// Spec: console-runtime, task 10.2. Requirements 12.2, 12.4.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { runFrames } from "./sim";
import { arbButtonLog, arbU32, chainSim } from "./testing";

// arbButtonLog sometimes yields logs of up to 216,000 frames, so keep the run count modest.
const NUM_RUNS = 100;
const arbInterval = fc.integer({ min: 1, max: 600 });

function expectedFrames(n: number, every: number): number[] {
  const frames: number[] = [];
  for (let k = 0; k <= n; k += every) frames.push(k);
  if (frames[frames.length - 1] !== n) frames.push(n);
  return frames;
}

describe("CR-P21: runner determinism and checkpoint frames", () => {
  it("CR-P21: two runs of chainSim from the same seed and log give identical results", () => {
    fc.assert(
      fc.property(arbU32, arbButtonLog, arbInterval, (seed, log, every) => {
        const a = runFrames(chainSim, seed, log, { checkpointEvery: every });
        const b = runFrames(chainSim, seed, Uint8Array.from(log), { checkpointEvery: every });
        expect(b.checkpoints).toEqual(a.checkpoints);
        expect(b.final).toBe(a.final);
        expect(b.frames).toBe(a.frames);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P21: checkpoint frames are the multiples of the interval up to n, plus n, and frames equals n", () => {
    fc.assert(
      fc.property(arbU32, arbButtonLog, arbInterval, (seed, log, every) => {
        const run = runFrames(chainSim, seed, log, { checkpointEvery: every });
        expect(run.frames).toBe(log.length);
        expect(run.checkpoints.map((c) => c.frame)).toEqual(expectedFrames(log.length, every));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P21: each checkpoint hash is the hash of the state after that many steps", () => {
    fc.assert(
      fc.property(arbU32, arbButtonLog, arbInterval, (seed, log, every) => {
        const run = runFrames(chainSim, seed, log, { checkpointEvery: every });
        const hashes = new Map<number, number>();
        let state = seed;
        hashes.set(0, chainSim.hash(state));
        for (let i = 0; i < log.length; i++) {
          state = chainSim.step(state, log[i] ?? 0).state;
          hashes.set(i + 1, chainSim.hash(state));
        }
        for (const checkpoint of run.checkpoints) {
          expect(checkpoint.hash).toBe(hashes.get(checkpoint.frame));
        }
        expect(run.final).toBe(state);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P21: the runner does not modify the input log", () => {
    fc.assert(
      fc.property(arbU32, arbButtonLog, arbInterval, (seed, log, every) => {
        const copy = Uint8Array.from(log);
        runFrames(chainSim, seed, log, { checkpointEvery: every });
        expect(log).toEqual(copy);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
