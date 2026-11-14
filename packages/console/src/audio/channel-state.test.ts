// Pins design.md "Audio (R11), Channel state": initialChannelStates() returns 4 silent
// channels (off, pitch 0, volume 0, duty 2, flat wave of 8s, noise mode 0), and
// applyAudioEvents(states, events) folds events into channel states in array
// order without changing its inputs. The adapter and the tests share it (R11.8).
//
// Not pinned on purpose: what note_off does to pitch and volume (the design only
// says the channel goes off), and any behavior for out-of-range event fields.
// Spec: console-runtime, task 9.1. Requirements 11.1, 11.2, 11.8.
import { describe, expect, it } from "vitest";
import { LIMITS } from "../limits";
import { applyAudioEvents, initialChannelStates } from "./channel-state";
import type { AudioEvent, ChannelState } from "./types";

const FLAT_WAVE: readonly number[] = new Array<number>(LIMITS.waveSamples).fill(8);

const SILENT: ChannelState = {
  on: false,
  pitch: 0,
  volume: 0,
  duty: 2,
  wave: FLAT_WAVE,
  noiseMode: 0,
};

/** Freezes the states, their wave arrays, and the events so any mutation throws. */
function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
  }
  return value;
}

function fresh(): readonly ChannelState[] {
  return initialChannelStates();
}

describe("initialChannelStates", () => {
  it("returns LIMITS.audioChannels states", () => {
    expect(fresh()).toHaveLength(LIMITS.audioChannels);
    expect(fresh()).toHaveLength(4);
  });

  it("returns 4 silent channels with the documented defaults", () => {
    expect(fresh()).toEqual([SILENT, SILENT, SILENT, SILENT]);
  });

  it("uses a wave of 32 samples, all 8", () => {
    for (const state of fresh()) {
      expect(state.wave).toHaveLength(32);
      expect(state.wave.every((s) => s === 8)).toBe(true);
    }
  });

  it("returns equal but separate values on each call", () => {
    const a = fresh();
    const b = fresh();
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    expect(a[0]).not.toBe(b[0]);
  });
});

describe("applyAudioEvents", () => {
  it("returns states equal to the input for an empty event list", () => {
    expect(applyAudioEvents(fresh(), [])).toEqual(fresh());
  });

  it("note_on turns the channel on and sets its pitch and volume", () => {
    const out = applyAudioEvents(fresh(), [
      { type: "note_on", channel: 1, pitch: 960, volume: 12 },
    ]);
    expect(out[1]).toEqual({ ...SILENT, on: true, pitch: 960, volume: 12 });
  });

  it("note_on leaves the other channels unchanged", () => {
    const out = applyAudioEvents(fresh(), [
      { type: "note_on", channel: 1, pitch: 960, volume: 12 },
    ]);
    expect(out[0]).toEqual(SILENT);
    expect(out[2]).toEqual(SILENT);
    expect(out[3]).toEqual(SILENT);
  });

  it("note_on on a playing channel restarts it with the new pitch and volume", () => {
    const out = applyAudioEvents(fresh(), [
      { type: "note_on", channel: 0, pitch: 100, volume: 15 },
      { type: "note_on", channel: 0, pitch: 200, volume: 7 },
    ]);
    expect(out[0]).toEqual({ ...SILENT, on: true, pitch: 200, volume: 7 });
  });

  it("note_on does not change duty, wave, or noise mode", () => {
    const out = applyAudioEvents(fresh(), [
      { type: "set_duty", channel: 0, duty: 3 },
      { type: "set_noise_mode", mode: 1 },
      { type: "note_on", channel: 0, pitch: 500, volume: 9 },
      { type: "note_on", channel: 3, pitch: 500, volume: 9 },
    ]);
    expect(out[0]?.duty).toBe(3);
    expect(out[3]?.noiseMode).toBe(1);
    expect(out[2]?.wave).toEqual(FLAT_WAVE);
  });

  it("note_off turns a playing channel off", () => {
    const out = applyAudioEvents(fresh(), [
      { type: "note_on", channel: 2, pitch: 640, volume: 10 },
      { type: "note_off", channel: 2 },
    ]);
    expect(out[2]?.on).toBe(false);
  });

  it("note_off leaves duty, wave, and noise mode alone and does not touch other channels", () => {
    const out = applyAudioEvents(fresh(), [
      { type: "set_duty", channel: 1, duty: 0 },
      { type: "note_on", channel: 1, pitch: 640, volume: 10 },
      { type: "note_on", channel: 3, pitch: 640, volume: 10 },
      { type: "note_off", channel: 1 },
    ]);
    expect(out[1]?.duty).toBe(0);
    expect(out[1]?.noiseMode).toBe(0);
    expect(out[1]?.wave).toEqual(FLAT_WAVE);
    expect(out[3]).toEqual({ ...SILENT, on: true, pitch: 640, volume: 10 });
  });

  it("note_off on a silent channel keeps it off", () => {
    const out = applyAudioEvents(fresh(), [{ type: "note_off", channel: 0 }]);
    expect(out[0]?.on).toBe(false);
  });

  it("set_pitch changes the pitch of a playing channel and keeps it on", () => {
    const out = applyAudioEvents(fresh(), [
      { type: "note_on", channel: 0, pitch: 500, volume: 11 },
      { type: "set_pitch", channel: 0, pitch: 520 },
    ]);
    expect(out[0]).toEqual({ ...SILENT, on: true, pitch: 520, volume: 11 });
  });

  it("set_volume changes the volume of a playing channel and keeps it on", () => {
    const out = applyAudioEvents(fresh(), [
      { type: "note_on", channel: 3, pitch: 300, volume: 15 },
      { type: "set_volume", channel: 3, volume: 4 },
    ]);
    expect(out[3]).toEqual({ ...SILENT, on: true, pitch: 300, volume: 4 });
  });

  it("set_volume to 0 does not turn the channel off", () => {
    const out = applyAudioEvents(fresh(), [
      { type: "note_on", channel: 0, pitch: 300, volume: 15 },
      { type: "set_volume", channel: 0, volume: 0 },
    ]);
    expect(out[0]?.on).toBe(true);
    expect(out[0]?.volume).toBe(0);
  });

  it("set_duty sets the duty of pulse channel 0 only", () => {
    const out = applyAudioEvents(fresh(), [{ type: "set_duty", channel: 0, duty: 0 }]);
    expect(out[0]).toEqual({ ...SILENT, duty: 0 });
    expect(out[1]).toEqual(SILENT);
  });

  it("set_duty sets the duty of pulse channel 1 only", () => {
    const out = applyAudioEvents(fresh(), [{ type: "set_duty", channel: 1, duty: 3 }]);
    expect(out[1]).toEqual({ ...SILENT, duty: 3 });
    expect(out[0]).toEqual(SILENT);
  });

  it("set_duty accepts each of the four duty values", () => {
    for (const duty of [0, 1, 2, 3] as const) {
      const out = applyAudioEvents(fresh(), [{ type: "set_duty", channel: 0, duty }]);
      expect(out[0]?.duty).toBe(duty);
    }
  });

  it("set_wave sets the wave of channel 2 and no other channel", () => {
    const samples = Array.from({ length: LIMITS.waveSamples }, (_, i) => i % LIMITS.waveLevels);
    const out = applyAudioEvents(fresh(), [{ type: "set_wave", samples }]);
    expect(out[2]?.wave).toEqual(samples);
    expect(out[0]?.wave).toEqual(FLAT_WAVE);
    expect(out[1]?.wave).toEqual(FLAT_WAVE);
    expect(out[3]?.wave).toEqual(FLAT_WAVE);
  });

  it("set_wave does not change the other fields of channel 2", () => {
    const samples = new Array<number>(LIMITS.waveSamples).fill(15);
    const out = applyAudioEvents(fresh(), [
      { type: "note_on", channel: 2, pitch: 700, volume: 8 },
      { type: "set_wave", samples },
    ]);
    expect(out[2]).toEqual({ ...SILENT, on: true, pitch: 700, volume: 8, wave: samples });
  });

  it("set_noise_mode sets the mode of channel 3 and no other channel", () => {
    const out = applyAudioEvents(fresh(), [{ type: "set_noise_mode", mode: 1 }]);
    expect(out[3]).toEqual({ ...SILENT, noiseMode: 1 });
    expect(out[0]?.noiseMode).toBe(0);
    expect(out[1]?.noiseMode).toBe(0);
    expect(out[2]?.noiseMode).toBe(0);
  });

  it("set_noise_mode can switch back to mode 0", () => {
    const out = applyAudioEvents(fresh(), [
      { type: "set_noise_mode", mode: 1 },
      { type: "set_noise_mode", mode: 0 },
    ]);
    expect(out[3]?.noiseMode).toBe(0);
  });

  it("applies events in array order, so the last write wins", () => {
    const ab: AudioEvent[] = [
      { type: "set_pitch", channel: 0, pitch: 100 },
      { type: "set_pitch", channel: 0, pitch: 200 },
    ];
    const ba: AudioEvent[] = [...ab].reverse();
    expect(applyAudioEvents(fresh(), ab)[0]?.pitch).toBe(200);
    expect(applyAudioEvents(fresh(), ba)[0]?.pitch).toBe(100);
  });

  it("folds a mixed sequence across all four channels", () => {
    const wave = Array.from({ length: LIMITS.waveSamples }, (_, i) => (i * 3) % LIMITS.waveLevels);
    const events: AudioEvent[] = [
      { type: "set_duty", channel: 0, duty: 1 },
      { type: "note_on", channel: 0, pitch: 800, volume: 15 },
      { type: "note_on", channel: 1, pitch: 900, volume: 10 },
      { type: "set_wave", samples: wave },
      { type: "note_on", channel: 2, pitch: 400, volume: 6 },
      { type: "set_noise_mode", mode: 1 },
      { type: "note_on", channel: 3, pitch: 50, volume: 9 },
      { type: "set_volume", channel: 0, volume: 14 },
      { type: "set_pitch", channel: 1, pitch: 910 },
      { type: "note_off", channel: 2 },
    ];
    const out = applyAudioEvents(fresh(), events);
    expect(out).toHaveLength(4);
    expect(out[0]).toEqual({ ...SILENT, on: true, pitch: 800, volume: 14, duty: 1 });
    expect(out[1]).toEqual({ ...SILENT, on: true, pitch: 910, volume: 10 });
    expect(out[2]?.on).toBe(false);
    expect(out[2]?.wave).toEqual(wave);
    expect(out[3]).toEqual({ ...SILENT, on: true, pitch: 50, volume: 9, noiseMode: 1 });
  });

  it("is a fold: applying two lists in turn equals applying them joined", () => {
    const first: AudioEvent[] = [
      { type: "note_on", channel: 0, pitch: 123, volume: 5 },
      { type: "set_duty", channel: 1, duty: 0 },
    ];
    const second: AudioEvent[] = [
      { type: "set_pitch", channel: 0, pitch: 456 },
      { type: "note_off", channel: 0 },
    ];
    const stepwise = applyAudioEvents(applyAudioEvents(fresh(), first), second);
    const joined = applyAudioEvents(fresh(), [...first, ...second]);
    expect(stepwise).toEqual(joined);
  });

  it("is deterministic for the same inputs", () => {
    const events: AudioEvent[] = [
      { type: "note_on", channel: 1, pitch: 77, volume: 3 },
      { type: "set_duty", channel: 1, duty: 3 },
    ];
    expect(applyAudioEvents(fresh(), events)).toEqual(applyAudioEvents(fresh(), events));
  });

  it("does not change its input states or events", () => {
    const states = deepFreeze(fresh());
    const events = deepFreeze<AudioEvent[]>([
      { type: "note_on", channel: 0, pitch: 100, volume: 9 },
      { type: "set_duty", channel: 0, duty: 1 },
      { type: "set_wave", samples: new Array<number>(LIMITS.waveSamples).fill(1) },
      { type: "set_noise_mode", mode: 1 },
      { type: "note_off", channel: 0 },
    ]);
    const out = applyAudioEvents(states, events);
    expect(out).not.toBe(states);
    expect(states).toEqual([SILENT, SILENT, SILENT, SILENT]);
  });

  it("returns states that do not share mutable arrays with the input states", () => {
    const states = fresh();
    const out = applyAudioEvents(states, [{ type: "note_off", channel: 0 }]);
    expect(out).not.toBe(states);
    expect(out[0]).not.toBe(states[0]);
  });
});
