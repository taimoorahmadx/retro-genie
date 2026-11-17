// Holds the input latch for one console. Pointer and keyboard handlers call press and release;
// the game host calls sample once per frame.
import {
  type ButtonName,
  emptyLatch,
  type InputLatch,
  latchDown,
  latchReleaseAll,
  latchSample,
  latchUp,
} from "@retrogenie/console";

export interface InputSource {
  press(source: string, button: ButtonName): void;
  release(source: string): void;
  releaseAll(): void;
  sample(): number;
}

export function createInputSource(): InputSource {
  let latch: InputLatch = emptyLatch;
  return {
    press: (source, button) => {
      latch = latchDown(latch, source, button);
    },
    release: (source) => {
      latch = latchUp(latch, source);
    },
    releaseAll: () => {
      latch = latchReleaseAll(latch);
    },
    sample: () => {
      const [mask, next] = latchSample(latch);
      latch = next;
      return mask;
    },
  };
}
