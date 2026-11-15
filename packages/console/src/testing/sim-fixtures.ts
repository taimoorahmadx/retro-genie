// Simulations that prove checkSimulationContract catches what it claims to catch.
// chainSim obeys the contract; mutatingSim and flakySim break it on purpose.
// Spec: console-runtime, task 10.1 (design "Fixtures").

import { createFramebuffer, type Framebuffer } from "../framebuffer";
import { hashWords } from "../hash";
import { rngNext } from "../rng";
import type { Simulation } from "../sim";

// Each input changes the state through the seeded PRNG, so every later state changes too.
export const chainSim: Simulation<number> = {
  step(state, buttons) {
    const [value] = rngNext(state);
    return { state: hashWords([state, buttons, value]), audio: [] };
  },
  render(state, target?: Framebuffer) {
    const fb = target ?? createFramebuffer();
    fb[0] = state & 3;
    return fb;
  },
  hash: (state) => state >>> 0,
};

// Changes its input state in place, which step must never do.
export const mutatingSim: Simulation<{ value: number }> = {
  step(state, buttons) {
    state.value = (state.value + buttons + 1) | 0;
    return { state, audio: [] };
  },
  render(state, target?: Framebuffer) {
    const fb = target ?? createFramebuffer();
    fb[0] = state.value & 3;
    return fb;
  },
  hash: (state) => state.value >>> 0,
};

// Counts its own steps in module state, so every run gives different states.
let flakyTicks = 0;

export const flakySim: Simulation<number> = {
  step(state, buttons) {
    flakyTicks = (flakyTicks + 1) | 0;
    return { state: (state + buttons + flakyTicks) | 0, audio: [] };
  },
  render(state, target?: Framebuffer) {
    const fb = target ?? createFramebuffer();
    fb[0] = state & 3;
    return fb;
  },
  hash: (state) => state >>> 0,
};
