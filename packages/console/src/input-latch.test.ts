// Pins design.md "Input (R7)", input latch: held buttons are the OR of all active
// sources, a tap between two samples shows up in exactly one sample, and a repeated
// down from one source changes nothing.
// Spec: console-runtime, task 5.3. Requirements 7.4, 7.5, 7.6.
import { describe, expect, it } from "vitest";
import { BUTTON } from "./input";
import {
  emptyLatch,
  type InputLatch,
  latchDown,
  latchReleaseAll,
  latchSample,
  latchUp,
} from "./input-latch";

// Reads only the mask, for tests that do not need the next latch.
function maskOf(latch: InputLatch): number {
  return latchSample(latch)[0];
}

describe("emptyLatch", () => {
  it("has no sources and nothing latched", () => {
    expect(emptyLatch.sources).toEqual([]);
    expect(emptyLatch.latched).toBe(0);
  });

  it("samples as mask 0 and returns an equal empty latch", () => {
    const [mask, next] = latchSample(emptyLatch);
    expect(mask).toBe(0);
    expect(next).toEqual(emptyLatch);
  });
});

describe("a tap inside one frame (7.4)", () => {
  it("is held in exactly the next sample when down and up arrive between samples", () => {
    let latch = emptyLatch;
    latch = latchDown(latch, "key:KeyX", "a");
    latch = latchUp(latch, "key:KeyX");

    const [first, afterFirst] = latchSample(latch);
    expect(first).toBe(BUTTON.a);

    const [second, afterSecond] = latchSample(afterFirst);
    expect(second).toBe(0);
    expect(afterSecond).toEqual(emptyLatch);
  });

  it("keeps the press latched after the source goes up", () => {
    let latch = latchDown(emptyLatch, "pointer:3", "b");
    latch = latchUp(latch, "pointer:3");
    expect(latch.sources).toEqual([]);
    expect(latch.latched).toBe(BUTTON.b);
  });

  it("reports several taps of different buttons in the same sample", () => {
    let latch = emptyLatch;
    latch = latchDown(latch, "key:KeyX", "a");
    latch = latchUp(latch, "key:KeyX");
    latch = latchDown(latch, "key:KeyZ", "b");
    latch = latchUp(latch, "key:KeyZ");
    expect(maskOf(latch)).toBe(BUTTON.a | BUTTON.b);
  });

  it("reports two quick taps of one button between samples as one held sample", () => {
    let latch = emptyLatch;
    for (let i = 0; i < 2; i++) {
      latch = latchDown(latch, "pointer:1", "a");
      latch = latchUp(latch, "pointer:1");
    }
    const [first, next] = latchSample(latch);
    expect(first).toBe(BUTTON.a);
    expect(maskOf(next)).toBe(0);
  });
});

describe("a hold across frames (7.5)", () => {
  it("reports the button in every sample while the source holds it", () => {
    let latch = latchDown(emptyLatch, "key:ArrowRight", "right");
    for (let frame = 0; frame < 5; frame++) {
      const [mask, next] = latchSample(latch);
      expect(mask).toBe(BUTTON.right);
      latch = next;
    }
  });

  it("stops reporting the button from the sample after the up event", () => {
    let latch = latchDown(emptyLatch, "key:ArrowRight", "right");
    // The first sample consumes the latched press.
    latch = latchSample(latch)[1];
    expect(maskOf(latch)).toBe(BUTTON.right);
    latch = latchUp(latch, "key:ArrowRight");
    const [mask, next] = latchSample(latch);
    expect(mask).toBe(0);
    expect(maskOf(next)).toBe(0);
  });

  it("clears latched on sample but keeps the sources", () => {
    const held = latchDown(emptyLatch, "key:KeyW", "up");
    const [, next] = latchSample(held);
    expect(next.latched).toBe(0);
    expect(next.sources).toEqual(held.sources);
  });

  it("ORs different buttons held by different sources", () => {
    let latch = emptyLatch;
    latch = latchDown(latch, "pointer:1", "left");
    latch = latchDown(latch, "pointer:2", "a");
    latch = latchSample(latch)[1];
    expect(maskOf(latch)).toBe(BUTTON.left | BUTTON.a);
  });

  it("does not strip the start button, which is the host's job", () => {
    const latch = latchDown(emptyLatch, "key:Enter", "start");
    expect(maskOf(latch)).toBe(BUTTON.start);
  });
});

describe("two keys for one button (7.5)", () => {
  it("keeps the button held while either key is still down", () => {
    let latch = emptyLatch;
    latch = latchDown(latch, "key:KeyW", "up");
    latch = latchDown(latch, "key:ArrowUp", "up");
    latch = latchSample(latch)[1];
    expect(maskOf(latch)).toBe(BUTTON.up);

    latch = latchUp(latch, "key:KeyW");
    latch = latchSample(latch)[1];
    expect(maskOf(latch)).toBe(BUTTON.up);

    latch = latchUp(latch, "key:ArrowUp");
    expect(maskOf(latch)).toBe(0);
  });

  it("tracks the two sources separately", () => {
    let latch = latchDown(emptyLatch, "key:KeyW", "up");
    latch = latchDown(latch, "key:ArrowUp", "up");
    expect(latch.sources.length).toBe(2);
  });

  it("releasing one key of two does not latch or drop the button", () => {
    let latch = latchDown(emptyLatch, "key:KeyW", "up");
    latch = latchDown(latch, "key:ArrowUp", "up");
    latch = latchSample(latch)[1];
    latch = latchUp(latch, "key:ArrowUp");
    expect(latch.latched).toBe(0);
    expect(latch.sources).toEqual([["key:KeyW", "up"]]);
  });
});

describe("a finger sliding between buttons", () => {
  it("moves the source to the new button and releases the old one", () => {
    let latch = latchDown(emptyLatch, "pointer:7", "left");
    latch = latchSample(latch)[1];
    expect(maskOf(latch)).toBe(BUTTON.left);

    latch = latchDown(latch, "pointer:7", "right");
    expect(latch.sources).toEqual([["pointer:7", "right"]]);
    const [mask, next] = latchSample(latch);
    expect(mask).toBe(BUTTON.right);
    expect(maskOf(next)).toBe(BUTTON.right);
  });

  it("keeps the old button for the sample when the slide happens between samples", () => {
    let latch = latchDown(emptyLatch, "pointer:7", "left");
    latch = latchDown(latch, "pointer:7", "right");
    const [mask, next] = latchSample(latch);
    expect(mask).toBe(BUTTON.left | BUTTON.right);
    expect(maskOf(next)).toBe(BUTTON.right);
  });

  it("does not release a button that another source still holds", () => {
    let latch = emptyLatch;
    latch = latchDown(latch, "pointer:1", "a");
    latch = latchDown(latch, "pointer:2", "a");
    latch = latchSample(latch)[1];
    latch = latchDown(latch, "pointer:1", "b");
    expect(maskOf(latch)).toBe(BUTTON.a | BUTTON.b);
  });

  it("does not change other sources", () => {
    let latch = latchDown(emptyLatch, "pointer:1", "left");
    latch = latchDown(latch, "pointer:2", "down");
    latch = latchDown(latch, "pointer:1", "up");
    expect(latch.sources.length).toBe(2);
    latch = latchSample(latch)[1];
    expect(maskOf(latch)).toBe(BUTTON.up | BUTTON.down);
  });
});

describe("key auto-repeat (7.5)", () => {
  it("returns an equal latch for a repeated down from the same source and button", () => {
    const first = latchDown(emptyLatch, "key:KeyD", "right");
    expect(latchDown(first, "key:KeyD", "right")).toEqual(first);
  });

  it("does not latch the button again after a sample", () => {
    let latch = latchDown(emptyLatch, "key:KeyD", "right");
    latch = latchSample(latch)[1];
    const repeated = latchDown(latch, "key:KeyD", "right");
    expect(repeated).toEqual(latch);
    expect(repeated.latched).toBe(0);
  });

  it("releases on one up event however many repeats came before", () => {
    let latch = emptyLatch;
    for (let i = 0; i < 10; i++) {
      latch = latchDown(latch, "key:KeyD", "right");
    }
    expect(latch.sources.length).toBe(1);
    latch = latchSample(latch)[1];
    latch = latchUp(latch, "key:KeyD");
    expect(maskOf(latch)).toBe(0);
  });
});

describe("latchUp", () => {
  it("returns an equal latch for a source that is not down", () => {
    const latch = latchDown(emptyLatch, "key:KeyX", "a");
    expect(latchUp(latch, "key:KeyZ")).toEqual(latch);
    expect(latchUp(emptyLatch, "pointer:9")).toEqual(emptyLatch);
  });

  it("removes only the named source", () => {
    let latch = latchDown(emptyLatch, "key:KeyX", "a");
    latch = latchDown(latch, "key:KeyZ", "b");
    latch = latchUp(latch, "key:KeyX");
    expect(latch.sources).toEqual([["key:KeyZ", "b"]]);
  });

  it("treats source ids as exact strings", () => {
    const latch = latchDown(emptyLatch, "key:KeyX", "a");
    expect(latchUp(latch, "pointer:KeyX").sources).toEqual([["key:KeyX", "a"]]);
  });
});

describe("latchReleaseAll (7.6)", () => {
  it("reports no held buttons from the next sample on", () => {
    let latch = emptyLatch;
    latch = latchDown(latch, "key:KeyD", "right");
    latch = latchDown(latch, "pointer:2", "a");
    latch = latchSample(latch)[1];
    latch = latchReleaseAll(latch);
    expect(latch.sources).toEqual([]);
    const [mask, next] = latchSample(latch);
    expect(mask).toBe(0);
    expect(maskOf(next)).toBe(0);
  });

  it("keeps presses latched since the last sample", () => {
    let latch = latchDown(emptyLatch, "pointer:1", "b");
    latch = latchReleaseAll(latch);
    const [first, next] = latchSample(latch);
    expect(first).toBe(BUTTON.b);
    expect(maskOf(next)).toBe(0);
  });

  it("lets a later up event for a released source change nothing", () => {
    let latch = latchDown(emptyLatch, "key:KeyD", "right");
    latch = latchSample(latch)[1];
    latch = latchReleaseAll(latch);
    expect(latchUp(latch, "key:KeyD")).toEqual(latch);
  });

  it("accepts new downs afterwards", () => {
    let latch = latchDown(emptyLatch, "key:KeyD", "right");
    latch = latchReleaseAll(latch);
    latch = latchSample(latch)[1];
    latch = latchDown(latch, "key:KeyD", "right");
    expect(maskOf(latchSample(latch)[1])).toBe(BUTTON.right);
  });

  it("returns an equal empty latch when nothing was down or latched", () => {
    expect(latchReleaseAll(emptyLatch)).toEqual(emptyLatch);
  });
});

describe("purity", () => {
  it("never changes the latch it is given", () => {
    const base = latchDown(latchDown(emptyLatch, "key:KeyW", "up"), "pointer:1", "a");
    const snapshot = structuredClone(base);

    latchDown(base, "key:KeyS", "down");
    latchDown(base, "pointer:1", "b");
    latchUp(base, "key:KeyW");
    latchReleaseAll(base);
    latchSample(base);

    expect(base).toEqual(snapshot);
  });

  it("gives the same result when the same latch is sampled twice", () => {
    const latch = latchDown(emptyLatch, "key:KeyW", "up");
    expect(latchSample(latch)).toEqual(latchSample(latch));
  });

  it("does not change the shared emptyLatch", () => {
    const snapshot = structuredClone(emptyLatch);
    latchDown(emptyLatch, "key:KeyW", "up");
    latchSample(emptyLatch);
    latchReleaseAll(emptyLatch);
    expect(emptyLatch).toEqual(snapshot);
  });

  it("always returns a mask of 0 to 255", () => {
    let latch = emptyLatch;
    for (const [id, button] of [
      ["k1", "right"],
      ["k2", "left"],
      ["k3", "up"],
      ["k4", "down"],
      ["k5", "a"],
      ["k6", "b"],
      ["k7", "select"],
      ["k8", "start"],
    ] as const) {
      latch = latchDown(latch, id, button);
    }
    const mask = maskOf(latch);
    expect(mask).toBe(0xff);
  });
});
