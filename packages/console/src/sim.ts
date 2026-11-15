// Step, render, and hash contract for a simulation, plus the runner and the contract
// checker. Spec: console-runtime, task 10.1 (design "Step/render contract and runner").
// Frame k is the state after k steps, so frame 0 is the initial state.

import type { AudioEvent } from "./audio/types";
import type { Framebuffer } from "./framebuffer";

export interface StepResult<S> {
  readonly state: S;
  readonly audio: readonly AudioEvent[];
}

export interface Simulation<S> {
  // Pure: must not modify `state`, so the host can keep snapshots.
  step(state: S, buttons: number): StepResult<S>;
  // Depends only on the state.
  render(state: S, target?: Framebuffer): Framebuffer;
  // u32, from a fixed-order serialization.
  hash(state: S): number;
}

export interface Checkpoint {
  readonly frame: number;
  readonly hash: number;
}

export interface RunOptions {
  readonly checkpointEvery: number;
}

export interface RunResult<S> {
  readonly final: S;
  readonly frames: number;
  readonly checkpoints: readonly Checkpoint[];
}

export type ContractViolationCode = "nondeterministic" | "mutated_input" | "render_unstable";

export interface ContractViolation {
  readonly code: ContractViolationCode;
  readonly detail: string;
}

// The interval is clamped to 1..65535. NaN falls back to 1, the smallest interval.
function clampInterval(value: number): number {
  const whole = Math.trunc(value);
  if (Number.isNaN(whole)) return 1;
  return Math.min(65535, Math.max(1, whole));
}

// Frame k is a checkpoint when k is a multiple of the interval, or when k is the last frame.
function isCheckpointFrame(frame: number, frames: number, every: number): boolean {
  return frame % every === 0 || frame === frames;
}

export function runFrames<S>(
  sim: Simulation<S>,
  initial: S,
  inputs: Uint8Array,
  opts: RunOptions,
): RunResult<S> {
  const every = clampInterval(opts.checkpointEvery);
  const frames = inputs.length;
  const checkpoints: Checkpoint[] = [];
  let state = initial;
  if (isCheckpointFrame(0, frames, every)) {
    checkpoints.push({ frame: 0, hash: sim.hash(state) });
  }
  for (let i = 0; i < frames; i++) {
    state = sim.step(state, inputs[i] ?? 0).state;
    const frame = i + 1;
    if (isCheckpointFrame(frame, frames, every)) {
      checkpoints.push({ frame, hash: sim.hash(state) });
    }
  }
  return { final: state, frames, checkpoints };
}

// Runs the log twice from fresh states, then checks that the checkpoint hashes match
// (nondeterministic), that step leaves its input unchanged (mutated_input), and that
// rendering the same checkpoint state twice gives the same pixels (render_unstable).
export function checkSimulationContract<S>(
  sim: Simulation<S>,
  makeInitial: () => S,
  inputs: Uint8Array,
  opts: RunOptions,
): readonly ContractViolation[] {
  const every = clampInterval(opts.checkpointEvery);
  const frames = inputs.length;
  const violations: ContractViolation[] = [];

  // First run: checks mutation on every step and rendering at every checkpoint.
  const firstHashes: Checkpoint[] = [];
  let mutated = false;
  let renderBroken = false;
  let state = makeInitial();
  const checkRender = (frame: number, at: S): void => {
    if (renderBroken) return;
    const first = Uint8Array.from(sim.render(at));
    const second = sim.render(at);
    if (!bytesEqual(first, second)) {
      renderBroken = true;
      violations.push({
        code: "render_unstable",
        detail: `rendering frame ${frame} twice gave different framebuffers`,
      });
    }
  };
  if (isCheckpointFrame(0, frames, every)) {
    firstHashes.push({ frame: 0, hash: sim.hash(state) });
    checkRender(0, state);
  }
  for (let i = 0; i < frames; i++) {
    const before = sim.hash(state);
    const next = sim.step(state, inputs[i] ?? 0).state;
    if (!mutated && sim.hash(state) !== before) {
      mutated = true;
      violations.push({
        code: "mutated_input",
        detail: `step changed its input state at frame ${i}`,
      });
    }
    state = next;
    const frame = i + 1;
    if (isCheckpointFrame(frame, frames, every)) {
      firstHashes.push({ frame, hash: sim.hash(state) });
      checkRender(frame, state);
    }
  }

  // Second run: a fresh start must give the same checkpoint hashes.
  const second = runFrames(sim, makeInitial(), inputs, { checkpointEvery: every });
  const mismatch = findHashMismatch(firstHashes, second.checkpoints);
  if (mismatch !== undefined) {
    violations.push({
      code: "nondeterministic",
      detail: `checkpoint at frame ${mismatch} differs between two runs of the same log`,
    });
  }
  return violations;
}

function findHashMismatch(a: readonly Checkpoint[], b: readonly Checkpoint[]): number | undefined {
  if (a.length !== b.length) return a[0]?.frame ?? 0;
  for (let k = 0; k < a.length; k++) {
    const x = a[k] as Checkpoint;
    const y = b[k] as Checkpoint;
    if (x.frame !== y.frame || x.hash !== y.hash) return x.frame;
  }
  return undefined;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
