// Input latch: turns host key and pointer events into button masks. Spec: console-runtime,
// task 5.3 (design "Input (R7)"). Requirements 7.4, 7.5, 7.6.
// Pure functions: each call returns a new latch and never changes its input. Sources stay
// in an array, not a map, so their order is deterministic.
import { BUTTON, type ButtonName } from "./input";

export type LatchSource = readonly [source: string, button: ButtonName];

export interface InputLatch {
  // Sources currently down, in arrival order.
  readonly sources: readonly LatchSource[];
  // Button bits pressed since the last sample. latchSample clears them, so a tap between
  // two samples appears in exactly one sample.
  readonly latched: number;
}

export const emptyLatch: InputLatch = Object.freeze({
  sources: Object.freeze([]),
  latched: 0,
});

function heldBy(sources: readonly LatchSource[]): number {
  let mask = 0;
  for (const [, button] of sources) mask |= BUTTON[button];
  return mask & 0xff;
}

// A repeated down from the same source on the same button returns the same latch, so key
// auto-repeat has no effect. A source that moves to another button replaces its entry.
export function latchDown(latch: InputLatch, source: string, button: ButtonName): InputLatch {
  const index = latch.sources.findIndex(([id]) => id === source);
  if (index === -1) {
    return {
      sources: [...latch.sources, [source, button]],
      latched: (latch.latched | BUTTON[button]) & 0xff,
    };
  }
  const [, current] = latch.sources[index] as LatchSource;
  if (current === button) return latch;
  return {
    sources: latch.sources.map((entry, i) => (i === index ? [source, button] : entry)),
    latched: (latch.latched | BUTTON[button]) & 0xff,
  };
}

export function latchUp(latch: InputLatch, source: string): InputLatch {
  if (!latch.sources.some(([id]) => id === source)) return latch;
  return {
    sources: latch.sources.filter(([id]) => id !== source),
    latched: latch.latched,
  };
}

// Drops every source. Presses already latched stay until the next sample.
export function latchReleaseAll(latch: InputLatch): InputLatch {
  if (latch.sources.length === 0) return latch;
  return { sources: [], latched: latch.latched };
}

// The mask is the buttons held by sources now, plus presses since the last sample.
export function latchSample(latch: InputLatch): readonly [mask: number, next: InputLatch] {
  const mask = (latch.latched | heldBy(latch.sources)) & 0xff;
  return [mask, { sources: latch.sources, latched: 0 }];
}
