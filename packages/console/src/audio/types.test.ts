// Pins design.md "Audio (R11), Channels and events" and "Sound data": the CHANNEL map,
// the track cell markers, and the shapes of the sound data types. The type
// checks run in tsc; the runtime checks pin the constant values.
// Spec: console-runtime, task 9.1. Requirements 11.1, 11.2.
import { describe, expect, it } from "vitest";
import { LIMITS } from "../limits";
import {
  type AudioCommand,
  type AudioEvent,
  CELL_HOLD,
  CELL_REST,
  CHANNEL,
  type ChannelState,
  type Instrument,
  type MusicPattern,
  type MusicTrack,
  type Sfx,
  type SoundBank,
} from "./types";

describe("CHANNEL", () => {
  it("maps pulse1, pulse2, wave, and noise to 0 to 3", () => {
    expect(CHANNEL.pulse1).toBe(0);
    expect(CHANNEL.pulse2).toBe(1);
    expect(CHANNEL.wave).toBe(2);
    expect(CHANNEL.noise).toBe(3);
  });

  it("has exactly LIMITS.audioChannels entries", () => {
    expect(Object.keys(CHANNEL)).toHaveLength(LIMITS.audioChannels);
  });

  it("has distinct values that cover 0 up to audioChannels - 1", () => {
    const values = Object.values(CHANNEL).sort((a, b) => a - b);
    expect(values).toEqual([0, 1, 2, 3]);
  });
});

describe("track cell markers", () => {
  it("CELL_HOLD is -1", () => {
    expect(CELL_HOLD).toBe(-1);
  });

  it("CELL_REST is -2", () => {
    expect(CELL_REST).toBe(-2);
  });

  it("neither marker is a valid pitch", () => {
    expect(CELL_HOLD).toBeLessThan(0);
    expect(CELL_REST).toBeLessThan(0);
    expect(CELL_HOLD).not.toBe(CELL_REST);
  });
});

describe("sound data types", () => {
  const instrument: Instrument = {
    volume: LIMITS.volumeMax,
    envelope: { dir: -1, period: 2 },
    duty: 2,
    wave: new Array<number>(LIMITS.waveSamples).fill(LIMITS.waveLevels - 1),
    noiseMode: 0,
    sweep: { delta: -LIMITS.sweepDeltaMax, period: LIMITS.sweepPeriodMax },
  };

  it("accepts an Sfx with a channel, an instrument, and pitch/frames steps", () => {
    const sfx: Sfx = {
      channel: CHANNEL.pulse1,
      instrument,
      steps: [
        { pitch: 960, frames: 4 },
        { pitch: CELL_REST, frames: LIMITS.sfxStepFramesMax },
      ],
    };
    expect(sfx.steps).toHaveLength(2);
    expect(sfx.channel).toBe(0);
  });

  it("accepts a MusicPattern with exactly four tracks of pitch, hold, and rest cells", () => {
    const track: MusicTrack = { instrument, cells: [960, CELL_HOLD, CELL_REST, 0] };
    const pattern: MusicPattern = {
      rowFrames: LIMITS.rowFramesMax,
      rows: 4,
      tracks: [track, track, track, track],
    };
    expect(pattern.tracks).toHaveLength(LIMITS.audioChannels);
  });

  it("accepts a SoundBank with sfx and music arrays", () => {
    const bank: SoundBank = { sfx: [], music: [] };
    expect(bank.sfx).toEqual([]);
    expect(bank.music).toEqual([]);
  });

  it("accepts each AudioCommand variant", () => {
    const commands: readonly AudioCommand[] = [
      { type: "play_sfx", sfx: 0 },
      { type: "play_music", music: 1 },
      { type: "stop_music" },
      { type: "silence" },
    ];
    expect(commands.map((c) => c.type)).toEqual([
      "play_sfx",
      "play_music",
      "stop_music",
      "silence",
    ]);
  });

  it("accepts each AudioEvent variant", () => {
    const events: readonly AudioEvent[] = [
      { type: "note_on", channel: CHANNEL.pulse1, pitch: 960, volume: 15 },
      { type: "note_off", channel: CHANNEL.pulse2 },
      { type: "set_pitch", channel: CHANNEL.wave, pitch: 100 },
      { type: "set_volume", channel: CHANNEL.noise, volume: 3 },
      { type: "set_duty", channel: 0, duty: 3 },
      { type: "set_wave", samples: new Array<number>(LIMITS.waveSamples).fill(0) },
      { type: "set_noise_mode", mode: 1 },
    ];
    expect(events).toHaveLength(7);
  });

  it("gives ChannelState the fields on, pitch, volume, duty, wave, and noiseMode", () => {
    const state: ChannelState = {
      on: true,
      pitch: 1,
      volume: 2,
      duty: 3,
      wave: new Array<number>(LIMITS.waveSamples).fill(8),
      noiseMode: 1,
    };
    expect(Object.keys(state).sort()).toEqual(
      ["duty", "noiseMode", "on", "pitch", "volume", "wave"].sort(),
    );
  });
});
