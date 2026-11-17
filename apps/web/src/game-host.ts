// Fixed 60 Hz game loop. Wall-clock time stays here in the host: the simulation only ever sees
// a frame count and an 8-bit button mask, so every device plays the same game.
import {
  type AudioEvent,
  createFramebuffer,
  type Framebuffer,
  toSimMask,
} from "@retrogenie/console";
import { createGame, type GameState, renderGame, stepGame } from "@retrogenie/engines";
import type { ValidRecipe } from "@retrogenie/schema";

export const FRAME_MS = 1000 / 60;
// After a stall (background tab, debugger) we drop time instead of running a burst of frames.
export const MAX_STEPS_PER_ADVANCE = 5;

export interface GameHost {
  readonly framebuffer: Framebuffer;
  readonly state: () => GameState;
  // Adds elapsed wall time, runs the whole frames it covers, and returns how many ran.
  // `sampleInput` is called once per frame, so a tap shorter than a frame is still seen.
  // Audio events of each frame go to `onAudio` as they happen.
  advance(
    elapsedMs: number,
    sampleInput: () => number,
    onAudio?: (events: readonly AudioEvent[]) => void,
  ): number;
  // Draws the current state into `framebuffer`.
  render(): Framebuffer;
}

export function createGameHost(recipe: ValidRecipe, seed: number): GameHost {
  let state = createGame(recipe, seed);
  const framebuffer = createFramebuffer();
  let accumulator = 0;

  return {
    framebuffer,
    state: () => state,
    advance(elapsedMs, sampleInput, onAudio) {
      // Negative or NaN elapsed time (clock jumps) counts as zero.
      if (elapsedMs > 0) accumulator += elapsedMs;
      let steps = 0;
      while (accumulator >= FRAME_MS && steps < MAX_STEPS_PER_ADVANCE) {
        const result = stepGame(state, toSimMask(sampleInput()));
        state = result.state;
        if (onAudio && result.audio.length > 0) onAudio(result.audio);
        accumulator -= FRAME_MS;
        steps += 1;
      }
      if (accumulator >= FRAME_MS) accumulator = 0;
      return steps;
    },
    render() {
      return renderGame(state, framebuffer);
    },
  };
}
