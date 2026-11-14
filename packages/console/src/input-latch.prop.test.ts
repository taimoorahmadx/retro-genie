// CR-P14: input latch model.
// design.md "Input (R7)", input latch, and the Correctness Properties table.
// Spec: console-runtime, task 5.4. Requirements 7.4, 7.5, 7.6.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BUTTON, BUTTON_ORDER, type ButtonName } from "./input";
import {
  emptyLatch,
  type InputLatch,
  latchDown,
  latchReleaseAll,
  latchSample,
  latchUp,
} from "./input-latch";
import { arbLatchScript, type LatchScriptEvent } from "./testing";

const NUM_RUNS = 1_000;

// Not in the arbitrary's source pool, so it is never already down when a test uses it.
const FRESH_SOURCE = "key:CR-P14-fresh";

const arbButtonName: fc.Arbitrary<ButtonName> = fc.constantFrom(...BUTTON_ORDER);

// Reference model, written independently of the latch. A down counts as a press only when
// it changes what its source holds: a repeated down from the same source on the same button
// changes nothing (R7.5), so it must not latch a press either.
interface Model {
  sources: [string, ButtonName][];
  pressedSinceSample: number;
}

function modelHeld(model: Model): number {
  let mask = 0;
  for (const [, button] of model.sources) mask |= BUTTON[button];
  return mask;
}

// Returns the masks the model expects from each "sample" event, in order.
function modelSamples(script: readonly LatchScriptEvent[]): number[] {
  const model: Model = { sources: [], pressedSinceSample: 0 };
  const samples: number[] = [];
  for (const event of script) {
    switch (event.kind) {
      case "down": {
        const entry = model.sources.find(([id]) => id === event.source);
        if (entry === undefined) {
          model.sources.push([event.source, event.button]);
          model.pressedSinceSample |= BUTTON[event.button];
        } else if (entry[1] !== event.button) {
          entry[1] = event.button;
          model.pressedSinceSample |= BUTTON[event.button];
        }
        break;
      }
      case "up":
        model.sources = model.sources.filter(([id]) => id !== event.source);
        break;
      case "releaseAll":
        model.sources = [];
        break;
      case "sample":
        samples.push(modelHeld(model) | model.pressedSinceSample);
        model.pressedSinceSample = 0;
        break;
    }
  }
  return samples;
}

function step(latch: InputLatch, event: LatchScriptEvent, samples: number[]): InputLatch {
  switch (event.kind) {
    case "down":
      return latchDown(latch, event.source, event.button);
    case "up":
      return latchUp(latch, event.source);
    case "releaseAll":
      return latchReleaseAll(latch);
    case "sample": {
      const [mask, next] = latchSample(latch);
      samples.push(mask);
      return next;
    }
  }
}

function run(script: readonly LatchScriptEvent[]): { latch: InputLatch; samples: number[] } {
  let latch = emptyLatch;
  const samples: number[] = [];
  for (const event of script) latch = step(latch, event, samples);
  return { latch, samples };
}

// Inserts a copy of every down event right after it, as key auto-repeat would.
function withRepeatedDowns(
  script: readonly LatchScriptEvent[],
  repeat: readonly boolean[],
): LatchScriptEvent[] {
  const out: LatchScriptEvent[] = [];
  script.forEach((event, i) => {
    out.push(event);
    if (event.kind === "down" && repeat[i % repeat.length] === true) out.push({ ...event });
  });
  return out;
}

describe("CR-P14 input latch model (R7.4, R7.5, R7.6)", () => {
  it("CR-P14 every sample matches the reference model: held now or pressed since the last sample", () => {
    fc.assert(
      fc.property(arbLatchScript, (script) => {
        const { samples } = run(script);
        expect(samples).toEqual(modelSamples(script));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P14 every sample is an 8-bit mask", () => {
    fc.assert(
      fc.property(arbLatchScript, (script) => {
        for (const mask of run(script).samples) {
          expect(Number.isInteger(mask)).toBe(true);
          expect(mask).toBeGreaterThanOrEqual(0);
          expect(mask).toBeLessThanOrEqual(0xff);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P14 a repeated down from the same source on the same button changes nothing", () => {
    fc.assert(
      fc.property(arbLatchScript, fc.string(), arbButtonName, (script, source, button) => {
        const once = latchDown(run(script).latch, source, button);
        const twice = latchDown(once, source, button);
        expect(twice).toEqual(once);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P14 repeating any down events in a script leaves every sample unchanged", () => {
    fc.assert(
      fc.property(
        arbLatchScript,
        fc.array(fc.boolean(), { minLength: 1, maxLength: 16 }),
        (script, repeat) => {
          const repeated = withRepeatedDowns(script, repeat);
          expect(run(repeated).samples).toEqual(run(script).samples);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P14 a tap between two samples is held in exactly the next sample (R7.4)", () => {
    fc.assert(
      fc.property(arbLatchScript, arbButtonName, (script, button) => {
        const bit = BUTTON[button];
        let latch = run(script).latch;
        latch = latchSample(latch)[1];
        latch = latchDown(latch, FRESH_SOURCE, button);
        latch = latchUp(latch, FRESH_SOURCE);
        const [first, afterFirst] = latchSample(latch);
        expect(first & bit).toBe(bit);
        // The tap is gone from the sample after; only a source still down can hold b.
        const heldByOthers = modelHeldOf(afterFirst) & bit;
        const [second] = latchSample(afterFirst);
        expect(second & bit).toBe(heldByOthers);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P14 a button held by a source shows in every sample until it is released (R7.5)", () => {
    fc.assert(
      fc.property(
        arbLatchScript,
        arbButtonName,
        fc.integer({ min: 1, max: 20 }),
        (script, button, frames) => {
          const bit = BUTTON[button];
          let latch = latchDown(run(script).latch, FRESH_SOURCE, button);
          for (let i = 0; i < frames; i++) {
            const [mask, next] = latchSample(latch);
            expect(mask & bit).toBe(bit);
            latch = latchDown(next, FRESH_SOURCE, button);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P14 after release-all, a sample holds only presses latched since the last sample (R7.6)", () => {
    fc.assert(
      fc.property(arbLatchScript, (script) => {
        const before = run(script).latch;
        const released = latchReleaseAll(before);
        const [mask, next] = latchSample(released);
        expect(mask).toBe(before.latched);
        expect(latchSample(next)[0]).toBe(0);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P14 latch functions never change the latch they are given", () => {
    fc.assert(
      fc.property(arbLatchScript, arbLatchScript, (prefix, rest) => {
        const start = run(prefix).latch;
        const snapshot = structuredClone(start);
        let latch = start;
        const samples: number[] = [];
        for (const event of rest) latch = step(latch, event, samples);
        expect(start).toEqual(snapshot);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

// Buttons held by the latch's sources, computed from its public shape.
function modelHeldOf(latch: InputLatch): number {
  let mask = 0;
  for (const [, button] of latch.sources) mask |= BUTTON[button];
  return mask;
}
