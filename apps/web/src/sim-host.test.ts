// Spec: dev-kit, task 2.3. The four cases of game-host.test.ts, run against createSimHost with
// a toy simulation, plus the R4.7 check that the host never catches an exception from step.
import {
  type AudioEvent,
  BUTTON,
  createFramebuffer,
  type Framebuffer,
  type Simulation,
  toSimMask,
} from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import { createSimHost, FRAME_MS, MAX_STEPS_PER_ADVANCE } from "./sim-host";

interface ToyState {
  readonly frames: number;
  readonly masks: readonly number[];
}

const BEEP: AudioEvent = { type: "note_off", channel: 0 };

// Every frame emits one audio event, so a test can count one batch per frame.
const toy: Simulation<ToyState> = {
  step(state, buttons) {
    return {
      state: { frames: state.frames + 1, masks: [...state.masks, buttons] },
      audio: [BEEP],
    };
  },
  render(state, target?: Framebuffer) {
    const out = target ?? createFramebuffer();
    out[0] = state.frames & 3;
    return out;
  },
  hash(state) {
    return state.frames;
  },
};

const initial: ToyState = { frames: 0, masks: [] };

describe("sim host", () => {
  it("runs whole frames and keeps the remainder", () => {
    const host = createSimHost(toy, initial);
    expect(host.advance(FRAME_MS * 2.5, () => 0)).toBe(2);
    expect(host.advance(FRAME_MS * 0.5, () => 0)).toBe(1);
    expect(host.state().frames).toBe(3);
  });

  it("caps a long stall and ignores negative and NaN time", () => {
    const host = createSimHost(toy, initial);
    expect(host.advance(10_000, () => 0)).toBe(MAX_STEPS_PER_ADVANCE);
    // The rest of the stall is dropped, not carried into the next call.
    expect(host.advance(FRAME_MS * 0.5, () => 0)).toBe(0);
    expect(host.advance(-50, () => 0)).toBe(0);
    expect(host.advance(Number.NaN, () => 0)).toBe(0);
    expect(host.state().frames).toBe(MAX_STEPS_PER_ADVANCE);
  });

  it("samples input once per frame and strips the Start bit with toSimMask", () => {
    const host = createSimHost(toy, initial);
    let calls = 0;
    const held = BUTTON.start | BUTTON.a | BUTTON.left;
    host.advance(FRAME_MS * 3.01, () => {
      calls += 1;
      return held;
    });
    expect(calls).toBe(3);
    expect(host.state().masks).toEqual([toSimMask(held), toSimMask(held), toSimMask(held)]);
    expect(host.state().masks.every((mask) => (mask & BUTTON.start) === 0)).toBe(true);
  });

  it("passes each frame's audio events to the callback", () => {
    const host = createSimHost(toy, initial);
    const batches: (readonly AudioEvent[])[] = [];
    host.advance(
      FRAME_MS * 3.01,
      () => 0,
      (events) => {
        batches.push(events);
      },
    );
    expect(batches).toEqual([[BEEP], [BEEP], [BEEP]]);
  });

  it("renders the current state into the host framebuffer", () => {
    const host = createSimHost(toy, initial);
    host.advance(FRAME_MS * 2.01, () => 0);
    const drawn = host.render();
    expect(drawn).toBe(host.framebuffer);
    expect(drawn[0]).toBe(2);
  });

  it("R4.7: lets an exception from step reach the caller", () => {
    const boom = new Error("step failed");
    const broken: Simulation<ToyState> = {
      ...toy,
      step() {
        throw boom;
      },
    };
    const host = createSimHost(broken, initial);
    expect(() => host.advance(FRAME_MS * 1.5, () => 0)).toThrow(boom);
  });
});
