// Pins design.md "Step/render contract and runner (R12)": runFrames steps once per
// input byte and records checkpoints; checkSimulationContract reports
// nondeterministic, mutated_input and render_unstable simulations.
// Frame k is the state after k steps, so frame 0 is the initial state, and a byte at
// index i first affects frame i + 1.
// Fixtures (chainSim, mutatingSim, flakySim) come from ./testing. Tests assert
// behaviour only, never exact hash values, and never the violation detail text.
// Spec: console-runtime, task 10.1. Requirements 12.1, 12.3, 12.4.
import { describe, expect, it } from "vitest";
import { createFramebuffer, type Framebuffer } from "./framebuffer";
import {
  type Checkpoint,
  type ContractViolation,
  checkSimulationContract,
  runFrames,
  type Simulation,
  type StepResult,
} from "./sim";
import { chainSim, flakySim, mutatingSim } from "./testing";

function makeLog(length: number): Uint8Array {
  const log = new Uint8Array(length);
  for (let i = 0; i < length; i++) log[i] = (i * 37 + 11) & 0xff;
  return log;
}

function codesOf(violations: readonly ContractViolation[]): string[] {
  return violations.map((v) => v.code);
}

// Steps chainSim by hand, one frame at a time, to give the runner something
// independent to compare with.
function manualStates(inputs: Uint8Array): number[] {
  const states = [0];
  let state = 0;
  for (let i = 0; i < inputs.length; i++) {
    state = chainSim.step(state, inputs[i] ?? 0).state;
    states.push(state);
  }
  return states;
}

function frameList(checkpoints: readonly Checkpoint[]): number[] {
  return checkpoints.map((c) => c.frame);
}

describe("runFrames", () => {
  it("steps once per input byte and returns the final state and frame count", () => {
    const inputs = makeLog(13);
    const result = runFrames(chainSim, 0, inputs, { checkpointEvery: 4 });
    const states = manualStates(inputs);
    expect(result.frames).toBe(13);
    expect(result.final).toBe(states[13]);
  });

  it("feeds the input bytes to step in order, as the mask for each frame", () => {
    const seen: number[] = [];
    const recorder: Simulation<number> = {
      step(state, buttons): StepResult<number> {
        seen.push(buttons);
        return { state: state + 1, audio: [] };
      },
      render: () => createFramebuffer(),
      hash: (state) => state >>> 0,
    };
    const inputs = Uint8Array.from([5, 0, 255, 17, 128, 1]);
    const result = runFrames(recorder, 0, inputs, { checkpointEvery: 2 });
    expect(seen).toEqual([5, 0, 255, 17, 128, 1]);
    expect(result.final).toBe(6);
    expect(result.frames).toBe(6);
  });

  it("starts from the given initial state", () => {
    const inputs = makeLog(5);
    let state = 12345;
    for (const byte of inputs) state = chainSim.step(state, byte).state;
    const result = runFrames(chainSim, 12345, inputs, { checkpointEvery: 1 });
    expect(result.final).toBe(state);
    expect(result.checkpoints[0]).toEqual({ frame: 0, hash: chainSim.hash(12345) });
  });

  it("takes checkpoints at multiples of the interval and at the last frame", () => {
    const result = runFrames(chainSim, 0, makeLog(10), { checkpointEvery: 4 });
    expect(frameList(result.checkpoints)).toEqual([0, 4, 8, 10]);
  });

  it("does not repeat the last frame when it is already a multiple of the interval", () => {
    const result = runFrames(chainSim, 0, makeLog(8), { checkpointEvery: 4 });
    expect(frameList(result.checkpoints)).toEqual([0, 4, 8]);
  });

  it("checkpoints every frame when the interval is 1", () => {
    const result = runFrames(chainSim, 0, makeLog(3), { checkpointEvery: 1 });
    expect(frameList(result.checkpoints)).toEqual([0, 1, 2, 3]);
  });

  it("records the hash of the state after k steps at checkpoint frame k", () => {
    const inputs = makeLog(21);
    const states = manualStates(inputs);
    const result = runFrames(chainSim, 0, inputs, { checkpointEvery: 5 });
    expect(frameList(result.checkpoints)).toEqual([0, 5, 10, 15, 20, 21]);
    for (const checkpoint of result.checkpoints) {
      expect(checkpoint.hash).toBe(chainSim.hash(states[checkpoint.frame] as number));
    }
  });

  it("gives only the initial-state checkpoint for an empty log", () => {
    const result = runFrames(chainSim, 0, new Uint8Array(0), { checkpointEvery: 7 });
    expect(result.frames).toBe(0);
    expect(result.final).toBe(0);
    expect(result.checkpoints).toEqual([{ frame: 0, hash: chainSim.hash(0) }]);
  });

  it("clamps an interval below 1 up to 1", () => {
    for (const checkpointEvery of [0, -5]) {
      const result = runFrames(chainSim, 0, makeLog(4), { checkpointEvery });
      expect(frameList(result.checkpoints)).toEqual([0, 1, 2, 3, 4]);
    }
  });

  it("clamps an interval above 65535 down to 65535", () => {
    const result = runFrames(chainSim, 0, makeLog(10), { checkpointEvery: 1_000_000 });
    expect(frameList(result.checkpoints)).toEqual([0, 10]);
  });

  it("gives equal checkpoints and final state for two runs of the same log", () => {
    const inputs = makeLog(50);
    const a = runFrames(chainSim, 0, inputs, { checkpointEvery: 6 });
    const b = runFrames(chainSim, 0, inputs, { checkpointEvery: 6 });
    expect(b.checkpoints).toEqual(a.checkpoints);
    expect(b.final).toBe(a.final);
    expect(b.frames).toBe(a.frames);
  });

  it("does not modify the input log", () => {
    const inputs = makeLog(30);
    const copy = Uint8Array.from(inputs);
    runFrames(chainSim, 0, inputs, { checkpointEvery: 4 });
    expect(inputs).toEqual(copy);
  });

  it("changing one input byte changes the checkpoint hashes from the next frame on", () => {
    const inputs = makeLog(40);
    const index = 17;
    const changed = Uint8Array.from(inputs);
    changed[index] = (changed[index] as number) ^ 1;
    const base = runFrames(chainSim, 0, inputs, { checkpointEvery: 1 });
    const other = runFrames(chainSim, 0, changed, { checkpointEvery: 1 });
    expect(other.checkpoints).toHaveLength(base.checkpoints.length);
    for (const [k, checkpoint] of base.checkpoints.entries()) {
      const twin = other.checkpoints[k] as Checkpoint;
      expect(twin.frame).toBe(checkpoint.frame);
      if (checkpoint.frame <= index) expect(twin.hash).toBe(checkpoint.hash);
      else expect(twin.hash).not.toBe(checkpoint.hash);
    }
    expect(other.final).not.toBe(base.final);
  });

  it("a changed byte shows in the last checkpoint even with a sparse interval", () => {
    const inputs = makeLog(40);
    const changed = Uint8Array.from(inputs);
    changed[3] = (changed[3] as number) ^ 0x80;
    const base = runFrames(chainSim, 0, inputs, { checkpointEvery: 16 });
    const other = runFrames(chainSim, 0, changed, { checkpointEvery: 16 });
    expect(frameList(other.checkpoints)).toEqual(frameList(base.checkpoints));
    expect(other.checkpoints[0]).toEqual(base.checkpoints[0]);
    expect(other.checkpoints.at(-1)?.hash).not.toBe(base.checkpoints.at(-1)?.hash);
  });
});

describe("checkSimulationContract", () => {
  const options = { checkpointEvery: 5 };

  it("reports nothing for chainSim", () => {
    expect(checkSimulationContract(chainSim, () => 0, makeLog(60), options)).toEqual([]);
  });

  it("reports nothing for chainSim with an empty log", () => {
    expect(checkSimulationContract(chainSim, () => 0, new Uint8Array(0), options)).toEqual([]);
  });

  it("reports nothing for chainSim at every frame", () => {
    expect(checkSimulationContract(chainSim, () => 0, makeLog(25), { checkpointEvery: 1 })).toEqual(
      [],
    );
  });

  it("reports mutated_input for mutatingSim", () => {
    const violations = checkSimulationContract(
      mutatingSim,
      () => ({ value: 0 }),
      makeLog(20),
      options,
    );
    expect(codesOf(violations)).toContain("mutated_input");
  });

  it("reports mutated_input for mutatingSim at every frame", () => {
    const violations = checkSimulationContract(mutatingSim, () => ({ value: 0 }), makeLog(8), {
      checkpointEvery: 1,
    });
    expect(codesOf(violations)).toContain("mutated_input");
  });

  it("reports nondeterministic for flakySim", () => {
    const violations = checkSimulationContract(flakySim, () => 0, makeLog(30), options);
    expect(codesOf(violations)).toContain("nondeterministic");
  });

  it("reports nondeterministic for flakySim on every call", () => {
    for (let round = 0; round < 3; round++) {
      const violations = checkSimulationContract(flakySim, () => 0, makeLog(30), options);
      expect(codesOf(violations)).toContain("nondeterministic");
    }
  });

  it("reports only known violation codes, each with a text detail", () => {
    const known = ["nondeterministic", "mutated_input", "render_unstable"];
    const violations = [
      ...checkSimulationContract(mutatingSim, () => ({ value: 0 }), makeLog(20), options),
      ...checkSimulationContract(flakySim, () => 0, makeLog(20), options),
    ];
    expect(violations.length).toBeGreaterThan(0);
    for (const violation of violations) {
      expect(known).toContain(violation.code);
      expect(typeof violation.detail).toBe("string");
    }
  });

  it("reports render_unstable when rendering the same state twice differs", () => {
    let renders = 0;
    const unstableRender: Simulation<number> = {
      step: (state, buttons) => ({ state: (state + buttons + 1) | 0, audio: [] }),
      render(_state, target?: Framebuffer) {
        const fb = target ?? createFramebuffer();
        renders += 1;
        fb[0] = renders & 3;
        return fb;
      },
      hash: (state) => state >>> 0,
    };
    const violations = checkSimulationContract(unstableRender, () => 0, makeLog(12), options);
    expect(codesOf(violations)).toContain("render_unstable");
    expect(codesOf(violations)).not.toContain("nondeterministic");
    expect(codesOf(violations)).not.toContain("mutated_input");
  });

  it("reports nothing for a simulation whose render depends only on the state", () => {
    const stable: Simulation<number> = {
      step: (state, buttons) => ({ state: (state + buttons + 1) | 0, audio: [] }),
      render(state, target?: Framebuffer) {
        const fb = target ?? createFramebuffer();
        fb[0] = state & 3;
        return fb;
      },
      hash: (state) => state >>> 0,
    };
    expect(checkSimulationContract(stable, () => 0, makeLog(12), options)).toEqual([]);
  });

  it("does not modify the input log", () => {
    const inputs = makeLog(20);
    const copy = Uint8Array.from(inputs);
    checkSimulationContract(chainSim, () => 0, inputs, options);
    expect(inputs).toEqual(copy);
  });
});
