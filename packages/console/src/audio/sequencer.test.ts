// Pins design.md "Audio (R11), Sequencer" for music only: initialAudioState(), and audioStep
// with play_music, stop_music, and silence. Sound effects (play_sfx) belong to task 9.3.
//
// Timing model used by every test: the audioStep call that carries `play_music` is frame f0.
// Commands are applied first, then the music advances one frame, so row 0 starts in frame f0
// and row r starts in frame f0 + r * rowFrames. The pattern loops after `rows` rows. An
// envelope or sweep with period n changes the value in frame (note start + n), then every n
// frames after that. A new pitch cell restarts both counters.
//
// AudioState is opaque (R11.9), so tests read only the events audioStep returns, and fold
// them with applyAudioEvents (the same reference the web adapter uses).
//
// Not pinned on purpose: the order of events inside one frame, what pitch and volume a
// channel holds after note_off, pad values of a short wave, whether a rest or hold on a
// channel that never played emits an event, and any behavior for envelope or sweep periods
// of 0 beyond "constant".
// Spec: console-runtime, task 9.2. Requirements 11.3, 11.5, 11.9.
import { describe, expect, it } from "vitest";
import { LIMITS } from "../limits";
import { applyAudioEvents, initialChannelStates } from "./channel-state";
import * as sequencer from "./sequencer";
import { type AudioState, audioStep, initialAudioState } from "./sequencer";
import {
  type AudioCommand,
  type AudioEvent,
  CELL_HOLD,
  CELL_REST,
  CHANNEL,
  type Channel,
  type ChannelState,
  type Instrument,
  type MusicPattern,
  type MusicTrack,
  type SoundBank,
} from "./types";

const P = 960; // MIDI note 60
const Q = 976;
const R = 1000;

const PLAY: AudioCommand = { type: "play_music", music: 0 };
const STOP: AudioCommand = { type: "stop_music" };
const SILENCE: AudioCommand = { type: "silence" };

function flatWave(): number[] {
  return new Array<number>(LIMITS.waveSamples).fill(8);
}

function inst(over: Partial<Instrument> = {}): Instrument {
  return {
    volume: 9,
    envelope: { dir: 0, period: 0 },
    duty: 2,
    wave: flatWave(),
    noiseMode: 0,
    sweep: { delta: 0, period: 0 },
    ...over,
  };
}

function track(cells: readonly number[], instrument: Instrument = inst()): MusicTrack {
  return { instrument, cells };
}

function idle(rows: number): MusicTrack {
  return track(new Array<number>(rows).fill(CELL_HOLD));
}

/** Tracks not given are all-hold, so they never emit anything. */
function pattern(
  rowFrames: number,
  rows: number,
  tracks: readonly MusicTrack[] = [],
): MusicPattern {
  const at = (i: number): MusicTrack => tracks[i] ?? idle(rows);
  return { rowFrames, rows, tracks: [at(0), at(1), at(2), at(3)] };
}

function bankOf(...music: MusicPattern[]): SoundBank {
  return { sfx: [], music };
}

function noteOn(channel: Channel, pitch: number, volume: number): AudioEvent {
  return { type: "note_on", channel, pitch, volume };
}

function noteOff(channel: Channel): AudioEvent {
  return { type: "note_off", channel };
}

function setPitch(channel: Channel, pitch: number): AudioEvent {
  return { type: "set_pitch", channel, pitch };
}

function setVolume(channel: Channel, volume: number): AudioEvent {
  return { type: "set_volume", channel, volume };
}

function channelOf(event: AudioEvent): Channel {
  switch (event.type) {
    case "set_wave":
      return CHANNEL.wave;
    case "set_noise_mode":
      return CHANNEL.noise;
    default:
      return event.channel;
  }
}

function byChannel(events: readonly AudioEvent[]): AudioEvent[] {
  return [...events].sort((a, b) => channelOf(a) - channelOf(b));
}

function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`no item at index ${index}`);
  }
  return item;
}

interface Frame {
  events: readonly AudioEvent[];
  channels: readonly ChannelState[];
}

type Commands = ReadonlyMap<number, readonly AudioCommand[]>;

/** Steps `count` frames from a fresh state and folds the events frame by frame. */
function run(
  bank: SoundBank,
  count: number,
  commands: Commands = new Map(),
  start: AudioState = initialAudioState(),
): Frame[] {
  let state = start;
  let channels: readonly ChannelState[] = initialChannelStates();
  const frames: Frame[] = [];
  for (let f = 0; f < count; f++) {
    const result = audioStep(state, commands.get(f) ?? [], bank);
    state = result.state;
    channels = applyAudioEvents(channels, result.events);
    frames.push({ events: result.events, channels });
  }
  return frames;
}

/** Every frame not listed must have no events at all. */
function expectEvents(frames: readonly Frame[], expected: Record<number, readonly AudioEvent[]>) {
  for (let f = 0; f < frames.length; f++) {
    expect(at(frames, f).events, `events in frame ${f}`).toEqual(expected[f] ?? []);
  }
}

function channelAt(frames: readonly Frame[], f: number, channel: Channel): ChannelState {
  return at(at(frames, f).channels, channel);
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
  }
  return value;
}

const playAt = (...frameNumbers: number[]): Commands =>
  new Map(frameNumbers.map((f): [number, readonly AudioCommand[]] => [f, [PLAY]]));

describe("initialAudioState and idle frames", () => {
  it("emits nothing when no music was ever played", () => {
    const frames = run(bankOf(pattern(4, 2, [track([P, Q])])), 10);
    expectEvents(frames, {});
  });

  it("exports no read accessor for the audio state (R11.9)", () => {
    for (const name of Object.keys(sequencer)) {
      expect(name).not.toMatch(/^(get|read|peek|query|inspect)/i);
    }
  });
});

describe("audioStep: pattern playback", () => {
  it("plays a 2-row pattern over 3 loops, one note-on per row and nothing in between", () => {
    const bank = bankOf(pattern(3, 2, [track([P, Q], inst({ volume: 9 }))]));
    const frames = run(bank, 18, playAt(0));
    const expected: Record<number, AudioEvent[]> = {};
    for (let f = 0; f < 18; f += 3) {
      expected[f] = [noteOn(CHANNEL.pulse1, (f / 3) % 2 === 0 ? P : Q, 9)];
    }
    expectEvents(frames, expected);
    expect(channelAt(frames, 2, CHANNEL.pulse1)).toMatchObject({ on: true, pitch: P, volume: 9 });
    expect(channelAt(frames, 4, CHANNEL.pulse1)).toMatchObject({ on: true, pitch: Q, volume: 9 });
    expect(channelAt(frames, 17, CHANNEL.pulse1)).toMatchObject({ on: true, pitch: Q });
  });

  it("starts a row every frame when rowFrames is 1", () => {
    const frames = run(bankOf(pattern(1, 2, [track([P, Q])])), 6, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, P, 9)],
      1: [noteOn(0, Q, 9)],
      2: [noteOn(0, P, 9)],
      3: [noteOn(0, Q, 9)],
      4: [noteOn(0, P, 9)],
      5: [noteOn(0, Q, 9)],
    });
  });

  it("starts the music in the frame that carries the command, not the next one", () => {
    const frames = run(bankOf(pattern(4, 1, [track([P])])), 6, new Map([[3, [PLAY]]]));
    expectEvents(frames, { 3: [noteOn(0, P, 9)] });
  });

  it("ignores cells beyond `rows` and loops after `rows` rows", () => {
    const frames = run(bankOf(pattern(2, 2, [track([P, Q, R, R])])), 8, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, P, 9)],
      2: [noteOn(0, Q, 9)],
      4: [noteOn(0, P, 9)],
      6: [noteOn(0, Q, 9)],
    });
  });

  it("treats missing cells as CELL_HOLD", () => {
    const frames = run(bankOf(pattern(4, 4, [track([P])])), 20, playAt(0));
    expectEvents(frames, { 0: [noteOn(0, P, 9)], 16: [noteOn(0, P, 9)] });
    expect(channelAt(frames, 15, CHANNEL.pulse1)).toMatchObject({ on: true, pitch: P });
  });

  it("CELL_HOLD continues the note without events", () => {
    const frames = run(bankOf(pattern(2, 3, [track([P, CELL_HOLD, Q])])), 12, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, P, 9)],
      4: [noteOn(0, Q, 9)],
      6: [noteOn(0, P, 9)],
      10: [noteOn(0, Q, 9)],
    });
    expect(channelAt(frames, 3, CHANNEL.pulse1)).toMatchObject({ on: true, pitch: P });
  });

  it("CELL_REST is a note-off", () => {
    const frames = run(bankOf(pattern(2, 3, [track([P, CELL_REST, Q])])), 12, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, P, 9)],
      2: [noteOff(0)],
      4: [noteOn(0, Q, 9)],
      6: [noteOn(0, P, 9)],
      8: [noteOff(0)],
      10: [noteOn(0, Q, 9)],
    });
    expect(channelAt(frames, 1, CHANNEL.pulse1).on).toBe(true);
    expect(channelAt(frames, 2, CHANNEL.pulse1).on).toBe(false);
    expect(channelAt(frames, 3, CHANNEL.pulse1).on).toBe(false);
    expect(channelAt(frames, 4, CHANNEL.pulse1).on).toBe(true);
  });

  it("a hold after a rest stays silent", () => {
    const frames = run(bankOf(pattern(2, 3, [track([P, CELL_REST, CELL_HOLD])])), 8, playAt(0));
    expectEvents(frames, { 0: [noteOn(0, P, 9)], 2: [noteOff(0)], 6: [noteOn(0, P, 9)] });
    expect(channelAt(frames, 5, CHANNEL.pulse1).on).toBe(false);
  });

  it("a channel that starts with a rest is off", () => {
    const frames = run(bankOf(pattern(2, 2, [track([CELL_REST, P])])), 4, playAt(0));
    expect(channelAt(frames, 0, CHANNEL.pulse1).on).toBe(false);
    expect(channelAt(frames, 1, CHANNEL.pulse1).on).toBe(false);
    expect(channelAt(frames, 2, CHANNEL.pulse1)).toMatchObject({ on: true, pitch: P });
  });

  it("repeats the note-on when the same pitch is in two rows (a restart)", () => {
    const frames = run(bankOf(pattern(3, 2, [track([P, P])])), 6, playAt(0));
    expectEvents(frames, { 0: [noteOn(0, P, 9)], 3: [noteOn(0, P, 9)] });
  });

  it("sets up all 4 channels from their own instruments", () => {
    const ramp = Array.from({ length: LIMITS.waveSamples }, (_, i) => i % 16);
    const tracks = [
      track([P], inst({ volume: 8, duty: 1 })),
      track([Q], inst({ volume: 7, duty: 3 })),
      track([R], inst({ volume: 6, duty: 1, wave: ramp })),
      track([300], inst({ volume: 5, duty: 1, noiseMode: 1 })),
    ];
    const frames = run(bankOf(pattern(60, 1, tracks)), 3, playAt(0));
    const flat = flatWave();
    expect(at(frames, 0).channels).toEqual([
      { on: true, pitch: P, volume: 8, duty: 1, wave: flat, noiseMode: 0 },
      { on: true, pitch: Q, volume: 7, duty: 3, wave: flat, noiseMode: 0 },
      { on: true, pitch: R, volume: 6, duty: 2, wave: ramp, noiseMode: 0 },
      { on: true, pitch: 300, volume: 5, duty: 2, wave: flat, noiseMode: 1 },
    ]);
    const events = at(frames, 0).events;
    for (const channel of [0, 1, 2, 3] as const) {
      const count = events.filter((e) => channelOf(e) === channel).length;
      expect(count).toBeLessThanOrEqual(LIMITS.audioEventsPerChannelMax);
    }
    expect(events.filter((e) => e.type === "set_wave")).toHaveLength(1);
    expect(events.filter((e) => e.type === "set_noise_mode")).toHaveLength(1);
    expect(events.filter((e) => e.type === "set_duty")).toHaveLength(2);
    expectEvents(frames.slice(1), {});
  });

  it("emits parameter events only for what differs from the default channel state", () => {
    const frames = run(bankOf(pattern(60, 1, [track([P], inst({ duty: 2 }))])), 1, playAt(0));
    expect(at(frames, 0).events).toEqual([noteOn(0, P, 9)]);
  });

  it("emits set_duty for a pulse channel whose duty differs", () => {
    const frames = run(bankOf(pattern(60, 1, [track([P], inst({ duty: 0 }))])), 1, playAt(0));
    expect(at(frames, 0).events).toContainEqual({ type: "set_duty", channel: 0, duty: 0 });
    expect(channelAt(frames, 0, CHANNEL.pulse1)).toMatchObject({ on: true, pitch: P, duty: 0 });
  });

  it("ignores wave and noise mode on the pulse channels", () => {
    const odd = inst({ wave: Array.from({ length: 32 }, (_, i) => i % 16), noiseMode: 1 });
    const frames = run(bankOf(pattern(60, 1, [track([P], odd), track([Q], odd)])), 1, playAt(0));
    expect(at(frames, 0).events.filter((e) => e.type === "set_wave")).toHaveLength(0);
    expect(at(frames, 0).events.filter((e) => e.type === "set_noise_mode")).toHaveLength(0);
  });
});

describe("audioStep: out-of-range data is clamped, never thrown", () => {
  it("clamps volume to 0..volumeMax and pitch to 0..pitchMax", () => {
    const loud = run(bankOf(pattern(60, 1, [track([P], inst({ volume: 99 }))])), 1, playAt(0));
    expect(at(loud, 0).events).toEqual([noteOn(0, P, LIMITS.volumeMax)]);
    const quiet = run(bankOf(pattern(60, 1, [track([P], inst({ volume: -4 }))])), 1, playAt(0));
    expect(at(quiet, 0).events).toEqual([noteOn(0, P, 0)]);
    const high = run(bankOf(pattern(60, 1, [track([5000])])), 1, playAt(0));
    expect(at(high, 0).events).toEqual([noteOn(0, LIMITS.pitchMax, 9)]);
  });

  it("clamps rowFrames to rowFramesMax", () => {
    const frames = run(bankOf(pattern(100, 1, [track([P])])), 62, playAt(0));
    expectEvents(frames, { 0: [noteOn(0, P, 9)], 60: [noteOn(0, P, 9)] });
  });

  it("clamps rowFrames below 1 up to 1", () => {
    const frames = run(bankOf(pattern(0, 2, [track([P, Q])])), 4, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, P, 9)],
      1: [noteOn(0, Q, 9)],
      2: [noteOn(0, P, 9)],
      3: [noteOn(0, Q, 9)],
    });
  });

  it("pads or cuts a wrong-length wave to 32 samples and clamps samples to 0..15", () => {
    const short = run(
      bankOf(pattern(60, 1, [idle(1), idle(1), track([R], inst({ wave: [99, -3, 7, 4] }))])),
      1,
      playAt(0),
    );
    const shortWave = channelAt(short, 0, CHANNEL.wave).wave;
    expect(shortWave).toHaveLength(LIMITS.waveSamples);
    expect(shortWave.slice(0, 4)).toEqual([15, 0, 7, 4]);
    for (const sample of shortWave) {
      expect(sample).toBeGreaterThanOrEqual(0);
      expect(sample).toBeLessThanOrEqual(LIMITS.waveLevels - 1);
    }

    const ramp = Array.from({ length: 40 }, (_, i) => i % 16);
    const long = run(
      bankOf(pattern(60, 1, [idle(1), idle(1), track([R], inst({ wave: ramp }))])),
      1,
      playAt(0),
    );
    expect(channelAt(long, 0, CHANNEL.wave).wave).toEqual(ramp.slice(0, LIMITS.waveSamples));
  });
});

describe("audioStep: envelopes", () => {
  it("decays the volume by 1 every period frames and stops at 0", () => {
    const instrument = inst({ volume: 3, envelope: { dir: -1, period: 2 } });
    const frames = run(bankOf(pattern(60, 1, [track([P], instrument)])), 12, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, P, 3)],
      2: [setVolume(0, 2)],
      4: [setVolume(0, 1)],
      6: [setVolume(0, 0)],
    });
    const volumes = frames.map((_, f) => channelAt(frames, f, CHANNEL.pulse1).volume);
    expect(volumes).toEqual([3, 3, 2, 2, 1, 1, 0, 0, 0, 0, 0, 0]);
  });

  it("raises the volume by 1 every period frames and stops at the maximum", () => {
    const instrument = inst({ volume: 13, envelope: { dir: 1, period: 3 } });
    const frames = run(bankOf(pattern(60, 1, [track([P], instrument)])), 14, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, P, 13)],
      3: [setVolume(0, 14)],
      6: [setVolume(0, LIMITS.volumeMax)],
    });
  });

  it("keeps the volume constant when dir is 0", () => {
    const instrument = inst({ volume: 6, envelope: { dir: 0, period: 1 } });
    const frames = run(bankOf(pattern(60, 1, [track([P], instrument)])), 10, playAt(0));
    expectEvents(frames, { 0: [noteOn(0, P, 6)] });
  });

  it("runs the envelope on every channel", () => {
    const instrument = inst({ volume: 2, envelope: { dir: -1, period: 1 } });
    const tracks = [
      idle(1),
      track([P], instrument),
      track([P], instrument),
      track([P], instrument),
    ];
    const frames = run(bankOf(pattern(60, 1, tracks)), 4, playAt(0));
    for (const channel of [1, 2, 3] as const) {
      expect(channelAt(frames, 0, channel).volume).toBe(2);
      expect(channelAt(frames, 1, channel).volume).toBe(1);
      expect(channelAt(frames, 2, channel).volume).toBe(0);
      expect(channelAt(frames, 3, channel).volume).toBe(0);
    }
  });

  it("restarts the envelope on each new note", () => {
    const instrument = inst({ volume: 5, envelope: { dir: -1, period: 3 } });
    const frames = run(bankOf(pattern(4, 2, [track([P, Q], instrument)])), 9, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, P, 5)],
      3: [setVolume(0, 4)],
      4: [noteOn(0, Q, 5)],
      7: [setVolume(0, 4)],
      8: [noteOn(0, P, 5)],
    });
  });

  it("keeps the envelope running through held rows and stops it after a rest", () => {
    // Rows start at frames 0 (note), 3 (hold), 6 (rest). The envelope steps at frame 4 only:
    // the step that would fall at frame 8 is after the rest.
    const instrument = inst({ volume: 4, envelope: { dir: -1, period: 4 } });
    const frames = run(
      bankOf(pattern(3, 3, [track([P, CELL_HOLD, CELL_REST], instrument)])),
      9,
      playAt(0),
    );
    expectEvents(frames, {
      0: [noteOn(0, P, 4)],
      4: [setVolume(0, 3)],
      6: [noteOff(0)],
    });
  });
});

describe("audioStep: sweep (pulse 1 only)", () => {
  it("moves the pitch by delta every period frames", () => {
    const instrument = inst({ sweep: { delta: 10, period: 3 } });
    const frames = run(bankOf(pattern(60, 1, [track([100], instrument)])), 10, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, 100, 9)],
      3: [setPitch(0, 110)],
      6: [setPitch(0, 120)],
      9: [setPitch(0, 130)],
    });
  });

  it("sweeps down and stops at pitch 0", () => {
    const instrument = inst({ sweep: { delta: -10, period: 1 } });
    const frames = run(bankOf(pattern(60, 1, [track([25], instrument)])), 6, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, 25, 9)],
      1: [setPitch(0, 15)],
      2: [setPitch(0, 5)],
      3: [setPitch(0, 0)],
    });
  });

  it("sweeps up and stops at pitchMax", () => {
    const instrument = inst({ sweep: { delta: 5, period: 1 } });
    const frames = run(bankOf(pattern(60, 1, [track([2040], instrument)])), 5, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, 2040, 9)],
      1: [setPitch(0, 2045)],
      2: [setPitch(0, LIMITS.pitchMax)],
    });
  });

  it("clamps delta to sweepDeltaMax", () => {
    const instrument = inst({ sweep: { delta: 200, period: 1 } });
    const frames = run(bankOf(pattern(60, 1, [track([100], instrument)])), 2, playAt(0));
    expect(at(frames, 1).events).toEqual([setPitch(0, 100 + LIMITS.sweepDeltaMax)]);
  });

  it("restarts the sweep on each new note", () => {
    const instrument = inst({ sweep: { delta: 10, period: 3 } });
    const frames = run(bankOf(pattern(4, 2, [track([100, 500], instrument)])), 8, playAt(0));
    expectEvents(frames, {
      0: [noteOn(0, 100, 9)],
      3: [setPitch(0, 110)],
      4: [noteOn(0, 500, 9)],
      7: [setPitch(0, 510)],
    });
  });

  it.each([1, 2, 3] as const)("does not sweep channel %i", (channel) => {
    const tracks = [idle(1), idle(1), idle(1), idle(1)];
    tracks[channel] = track([P], inst({ sweep: { delta: 10, period: 1 } }));
    const frames = run(bankOf(pattern(60, 1, tracks)), 8, playAt(0));
    expectEvents(frames, { 0: [noteOn(channel, P, 9)] });
    expect(channelAt(frames, 7, channel).pitch).toBe(P);
  });
});

describe("audioStep: commands", () => {
  it("restarts a playing pattern from row 0", () => {
    const frames = run(bankOf(pattern(4, 2, [track([P, Q])])), 16, playAt(0, 6));
    expectEvents(frames, {
      0: [noteOn(0, P, 9)],
      4: [noteOn(0, Q, 9)],
      6: [noteOn(0, P, 9)],
      10: [noteOn(0, Q, 9)],
      14: [noteOn(0, P, 9)],
    });
  });

  it("restarts a pattern of one row on every play_music", () => {
    const frames = run(bankOf(pattern(60, 1, [track([P])])), 4, playAt(0, 1, 3));
    expectEvents(frames, { 0: [noteOn(0, P, 9)], 1: [noteOn(0, P, 9)], 3: [noteOn(0, P, 9)] });
  });

  it("switches to another pattern and plays it from row 0", () => {
    const bank = bankOf(pattern(4, 1, [track([P])]), pattern(4, 1, [track([R])]));
    const commands: Commands = new Map([
      [0, [{ type: "play_music", music: 0 }]],
      [2, [{ type: "play_music", music: 1 }]],
    ]);
    const frames = run(bank, 8, commands);
    expectEvents(frames, {
      0: [noteOn(0, P, 9)],
      2: [noteOn(0, R, 9)],
      6: [noteOn(0, R, 9)],
    });
  });

  it.each<[string, AudioCommand]>([
    ["stop_music", STOP],
    ["silence", SILENCE],
  ])("%s turns off every playing channel and keeps the music stopped", (_name, stop) => {
    const bank = bankOf(pattern(4, 2, [track([P, Q]), track([P, Q])]));
    const frames = run(
      bank,
      16,
      new Map([
        [0, [PLAY]],
        [5, [stop]],
      ]),
    );
    expect(byChannel(at(frames, 5).events)).toEqual([noteOff(0), noteOff(1)]);
    for (const channel of [0, 1, 2, 3] as const) {
      expect(channelAt(frames, 5, channel).on).toBe(false);
      expect(channelAt(frames, 15, channel).on).toBe(false);
    }
    expectEvents(frames.slice(6), {});
  });

  it("does not start a row in the frame that stops the music", () => {
    const bank = bankOf(pattern(4, 2, [track([P, Q]), track([P, Q])]));
    const frames = run(
      bank,
      6,
      new Map([
        [0, [PLAY]],
        [4, [STOP]],
      ]),
    );
    expect(byChannel(at(frames, 4).events)).toEqual([noteOff(0), noteOff(1)]);
  });

  it("plays again from row 0 after a stop", () => {
    const bank = bankOf(pattern(4, 2, [track([P, Q]), track([P, Q])]));
    const commands: Commands = new Map([
      [4, [STOP]],
      [8, [PLAY]],
    ]);
    const frames = run(bank, 14, commands);
    expect(byChannel(at(frames, 8).events)).toEqual([noteOn(0, P, 9), noteOn(1, P, 9)]);
    expect(byChannel(at(frames, 12).events)).toEqual([noteOn(0, Q, 9), noteOn(1, Q, 9)]);
    expect(at(frames, 9).events).toEqual([]);
  });

  it("stop and silence do nothing when nothing is playing", () => {
    const bank = bankOf(pattern(4, 2, [track([P, Q])]));
    const commands: Commands = new Map([
      [1, [STOP]],
      [2, [SILENCE]],
    ]);
    expectEvents(run(bank, 5, commands), {});
  });

  it("does not emit a note-off for a channel that is already off", () => {
    const bank = bankOf(pattern(4, 2, [track([P, CELL_REST])]));
    const frames = run(
      bank,
      8,
      new Map([
        [0, [PLAY]],
        [5, [STOP]],
      ]),
    );
    expectEvents(frames, { 0: [noteOn(0, P, 9)], 4: [noteOff(0)] });
  });

  it("applies commands in array order within one frame", () => {
    const bank = bankOf(pattern(4, 2, [track([P, Q])]));
    const playThenStop = run(bank, 6, new Map([[0, [PLAY, STOP]]]));
    for (const frame of playThenStop) {
      expect(frame.events.filter((e) => e.type === "note_on")).toHaveLength(0);
      expect(frame.channels.every((c) => !c.on)).toBe(true);
    }
    const stopThenPlay = run(bank, 6, new Map([[0, [STOP, PLAY]]]));
    expectEvents(stopThenPlay, { 0: [noteOn(0, P, 9)], 4: [noteOn(0, Q, 9)] });
  });

  it.each([-1, 1, 2, 99])("ignores play_music with unknown index %i", (index) => {
    const bank = bankOf(pattern(4, 2, [track([P, Q])]));
    const bad: AudioCommand = { type: "play_music", music: index };
    expectEvents(run(bank, 6, new Map([[1, [bad]]])), {});
  });

  it("ignores play_music on an empty bank", () => {
    expectEvents(run(bankOf(), 4, playAt(0, 2)), {});
  });

  it("an unknown play_music does not disturb music that is already playing", () => {
    const bank = bankOf(pattern(4, 2, [track([P, Q])]));
    const bad: AudioCommand = { type: "play_music", music: 7 };
    const commands: Commands = new Map([
      [0, [PLAY]],
      [3, [bad]],
      [5, [bad]],
    ]);
    const withBad = run(bank, 12, commands);
    const without = run(bank, 12, playAt(0));
    expect(withBad.map((f) => f.events)).toEqual(without.map((f) => f.events));
    expectEvents(withBad, { 0: [noteOn(0, P, 9)], 4: [noteOn(0, Q, 9)], 8: [noteOn(0, P, 9)] });
  });
});

describe("audioStep: purity and determinism (R11.3)", () => {
  const bank = bankOf(
    pattern(3, 4, [
      track([P, CELL_HOLD, CELL_REST, Q], inst({ envelope: { dir: -1, period: 2 } })),
      track([Q, P], inst({ duty: 1 })),
    ]),
  );
  const commands: Commands = new Map([
    [0, [PLAY]],
    [7, [PLAY]],
    [20, [STOP]],
    [24, [PLAY]],
  ]);

  it("gives the same events for the same inputs on two runs", () => {
    const a = run(bank, 40, commands);
    const b = run(bank, 40, commands);
    expect(a.map((f) => f.events)).toEqual(b.map((f) => f.events));
  });

  it("gives the same result when the same state is stepped twice", () => {
    const state = audioStep(initialAudioState(), [PLAY], bank).state;
    const first = audioStep(state, [], bank);
    const second = audioStep(state, [], bank);
    expect(second.events).toEqual(first.events);
    expect(audioStep(first.state, [], bank).events).toEqual(
      audioStep(second.state, [], bank).events,
    );
  });

  it("does not change its inputs", () => {
    const frozenBank = deepFreeze(
      bankOf(pattern(3, 4, [track([P, CELL_HOLD, CELL_REST, Q], inst())])),
    );
    const frozenPlay = deepFreeze<readonly AudioCommand[]>([{ type: "play_music", music: 0 }]);
    let state: AudioState = deepFreeze(initialAudioState());
    const first = audioStep(state, frozenPlay, frozenBank);
    state = deepFreeze(first.state);
    for (let f = 0; f < 20; f++) {
      const result = audioStep(state, [], frozenBank);
      state = deepFreeze(result.state);
      deepFreeze(result.events);
    }
    expect(first.events).toEqual([noteOn(0, P, 9)]);
  });
});
