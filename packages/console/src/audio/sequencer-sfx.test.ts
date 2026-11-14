// Pins design.md "Audio (R11), Sequencer" for sound effects: audioStep with play_sfx.
//
// Timing model used by every test: the audioStep call that carries `play_sfx` is frame f.
// An effect of total length L (the sum of its step frames) holds its channel in frames f to
// f + L - 1. Its steps run back to back: a pitch step is a note-on in its first frame (it
// restarts the envelope and sweep, so a value with period n changes in frame step start + n),
// and CELL_REST is a note-off. In frame f + L the channel returns to the music voice that
// would be there if the effect had never played, or goes off when no music is playing.
// Commands are applied first, in array order. The music advances every frame whether or not
// an effect holds one of its channels (R11.5).
//
// AudioState is opaque (R11.9), so tests read only the events audioStep returns and fold them
// with applyAudioEvents (the same reference the web adapter uses).
//
// Not pinned on purpose: the order of events inside one frame, how many parameter events an
// effect emits on its first frame (only the folded state is checked), pitch and volume of a
// channel after note_off, and any behavior for an effect with no steps.
// Spec: console-runtime, task 9.3. Requirements 11.4, 11.6.
import { describe, expect, it } from "vitest";
import { LIMITS } from "../limits";
import { applyAudioEvents, initialChannelStates } from "./channel-state";
import { type AudioState, audioStep, initialAudioState } from "./sequencer";
import {
  type AudioCommand,
  type AudioEvent,
  CELL_REST,
  CHANNEL,
  type Channel,
  type ChannelState,
  type Instrument,
  type MusicPattern,
  type MusicTrack,
  type Sfx,
  type SoundBank,
} from "./types";

const P = 960;
const Q = 976;
const R = 1000;

const ALL: readonly Channel[] = [0, 1, 2, 3];
const PLAY: AudioCommand = { type: "play_music", music: 0 };
const STOP: AudioCommand = { type: "stop_music" };
const SILENCE: AudioCommand = { type: "silence" };

const playSfx = (sfx: number): AudioCommand => ({ type: "play_sfx", sfx });

function flatWave(): number[] {
  return new Array<number>(LIMITS.waveSamples).fill(8);
}

function rampWave(): number[] {
  return Array.from({ length: LIMITS.waveSamples }, (_, i) => i % 16);
}

function reverseRampWave(): number[] {
  return Array.from({ length: LIMITS.waveSamples }, (_, i) => 15 - (i % 16));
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
  return track(new Array<number>(rows).fill(-1));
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

/** Steps are [pitch, frames] pairs. */
function sfxOf(
  channel: Channel,
  steps: readonly (readonly [number, number])[],
  instrument: Instrument = inst(),
): Sfx {
  return { channel, instrument, steps: steps.map(([pitch, frames]) => ({ pitch, frames })) };
}

function bankOf(sfx: readonly Sfx[], music: readonly MusicPattern[] = []): SoundBank {
  return { sfx, music };
}

function noteOn(channel: Channel, pitch: number, volume: number): AudioEvent {
  return { type: "note_on", channel, pitch, volume };
}

function noteOff(channel: Channel): AudioEvent {
  return { type: "note_off", channel };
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

function cmds(...entries: [number, readonly AudioCommand[]][]): Commands {
  return new Map(entries);
}

/** Steps `count` frames from a fresh state and folds the events frame by frame. */
function run(bank: SoundBank, count: number, commands: Commands = new Map()): Frame[] {
  let state = initialAudioState();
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

function eventsOn(frame: Frame, channel: Channel): AudioEvent[] {
  return frame.events.filter((e) => channelOf(e) === channel);
}

function expectEventCap(frames: readonly Frame[]) {
  frames.forEach((frame, f) => {
    for (const channel of ALL) {
      expect(
        eventsOn(frame, channel).length,
        `events on channel ${channel} in frame ${f}`,
      ).toBeLessThanOrEqual(LIMITS.audioEventsPerChannelMax);
    }
  });
}

/** The instrument parameter that belongs to the channel. */
function paramOf(state: ChannelState, channel: Channel): unknown {
  if (channel === CHANNEL.pulse1 || channel === CHANNEL.pulse2) {
    return state.duty;
  }
  return channel === CHANNEL.wave ? state.wave : state.noiseMode;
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

describe("play_sfx over silence", () => {
  it("sets up the channel in the first frame and turns it off when the effect ends", () => {
    const bank = bankOf([sfxOf(1, [[P, 3]])]);
    const frames = run(bank, 6, cmds([0, [playSfx(0)]]));
    expect(at(frames, 0).events).toContainEqual(noteOn(1, P, 9));
    expect(at(frames, 0).events.every((e) => channelOf(e) === 1)).toBe(true);
    expect(at(frames, 3).events).toContainEqual(noteOff(1));
    for (const f of [1, 2, 4, 5]) {
      expect(at(frames, f).events, `events in frame ${f}`).toEqual([]);
    }
    expect(frames.map((_, f) => channelAt(frames, f, 1).on)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
    for (const f of [0, 1, 2]) {
      expect(channelAt(frames, f, 1)).toMatchObject({ pitch: P, volume: 9, duty: 2 });
    }
    for (const channel of [0, 2, 3] as const) {
      expect(channelAt(frames, 2, channel).on).toBe(false);
    }
  });

  it("starts an effect in the frame that carries the command, not the next one", () => {
    const frames = run(bankOf([sfxOf(1, [[P, 2]])]), 6, cmds([3, [playSfx(0)]]));
    expect(channelAt(frames, 2, 1).on).toBe(false);
    expect(at(frames, 3).events).toContainEqual(noteOn(1, P, 9));
    expect(channelAt(frames, 4, 1).on).toBe(true);
    expect(channelAt(frames, 5, 1).on).toBe(false);
  });

  it("plays the steps back to back and turns the channel off on a rest step", () => {
    const bank = bankOf([
      sfxOf(1, [
        [P, 2],
        [CELL_REST, 2],
        [Q, 2],
      ]),
    ]);
    const frames = run(bank, 9, cmds([0, [playSfx(0)]]));
    expect(frames.map((_, f) => channelAt(frames, f, 1).on)).toEqual([
      true,
      true,
      false,
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(channelAt(frames, 1, 1).pitch).toBe(P);
    expect(channelAt(frames, 4, 1)).toMatchObject({ pitch: Q, volume: 9 });
    expect(at(frames, 2).events).toContainEqual(noteOff(1));
    expect(at(frames, 4).events).toContainEqual(noteOn(1, Q, 9));
    expect(at(frames, 6).events.filter((e) => e.type === "note_on")).toEqual([]);
  });

  it.each(ALL)("sets up its own parameters on channel %i", (channel) => {
    const instrument = inst({ volume: 7, duty: 1, wave: rampWave(), noiseMode: 1 });
    const frames = run(
      bankOf([sfxOf(channel, [[500, 2]], instrument)]),
      4,
      cmds([0, [playSfx(0)]]),
    );
    const expectedParam = channel === CHANNEL.wave ? rampWave() : 1;
    for (const f of [0, 1]) {
      const state = channelAt(frames, f, channel);
      expect(state, `frame ${f}`).toMatchObject({ on: true, pitch: 500, volume: 7 });
      expect(paramOf(state, channel)).toEqual(expectedParam);
    }
    expect(channelAt(frames, 2, channel).on).toBe(false);
    expect(at(frames, 0).events.every((e) => channelOf(e) === channel)).toBe(true);
    expectEventCap(frames);
  });

  it.each(ALL)(
    "does not depend on what played before: a second effect on channel %i resets the parameters",
    (channel) => {
      const first = inst({ duty: 3, wave: rampWave(), noiseMode: 1 });
      const second = inst({ duty: 0, wave: flatWave(), noiseMode: 0 });
      const bank = bankOf([sfxOf(channel, [[P, 2]], first), sfxOf(channel, [[Q, 2]], second)]);
      const frames = run(bank, 9, cmds([0, [playSfx(0)]], [5, [playSfx(1)]]));
      const expectedFirst = channel === CHANNEL.wave ? rampWave() : channel === 3 ? 1 : 3;
      const expectedSecond = channel === CHANNEL.wave ? flatWave() : 0;
      expect(paramOf(channelAt(frames, 0, channel), channel)).toEqual(expectedFirst);
      expect(channelAt(frames, 5, channel)).toMatchObject({ on: true, pitch: Q });
      expect(paramOf(channelAt(frames, 5, channel), channel)).toEqual(expectedSecond);
      expect(channelAt(frames, 7, channel).on).toBe(false);
    },
  );
});

describe("play_sfx: envelopes and sweeps", () => {
  it("decays the volume inside an effect step and stops at 0", () => {
    const instrument = inst({ volume: 3, envelope: { dir: -1, period: 2 } });
    const frames = run(bankOf([sfxOf(1, [[P, 8]], instrument)]), 10, cmds([0, [playSfx(0)]]));
    const volumes = frames.slice(0, 8).map((_, f) => channelAt(frames, f, 1).volume);
    expect(volumes).toEqual([3, 3, 2, 2, 1, 1, 0, 0]);
    for (let f = 0; f < 8; f++) {
      expect(channelAt(frames, f, 1).on, `on in frame ${f}`).toBe(true);
    }
    expect(channelAt(frames, 8, 1).on).toBe(false);
    expect(channelAt(frames, 9, 1).on).toBe(false);
  });

  it("restarts the envelope on every pitch step", () => {
    const instrument = inst({ volume: 5, envelope: { dir: -1, period: 1 } });
    const bank = bankOf([
      sfxOf(
        1,
        [
          [P, 2],
          [Q, 2],
        ],
        instrument,
      ),
    ]);
    const frames = run(bank, 6, cmds([0, [playSfx(0)]]));
    expect(frames.slice(0, 4).map((_, f) => channelAt(frames, f, 1).volume)).toEqual([5, 4, 5, 4]);
    expect(frames.slice(0, 4).map((_, f) => channelAt(frames, f, 1).pitch)).toEqual([P, P, Q, Q]);
    expect(channelAt(frames, 4, 1).on).toBe(false);
  });

  it("sweeps the pitch of an effect on pulse 1", () => {
    const instrument = inst({ sweep: { delta: 10, period: 3 } });
    const frames = run(bankOf([sfxOf(0, [[100, 7]], instrument)]), 9, cmds([0, [playSfx(0)]]));
    expect(frames.slice(0, 7).map((_, f) => channelAt(frames, f, 0).pitch)).toEqual([
      100, 100, 100, 110, 110, 110, 120,
    ]);
    expect(channelAt(frames, 7, 0).on).toBe(false);
  });

  it("restarts the sweep on each pitch step", () => {
    const instrument = inst({ sweep: { delta: 10, period: 2 } });
    const bank = bankOf([
      sfxOf(
        0,
        [
          [100, 3],
          [500, 3],
        ],
        instrument,
      ),
    ]);
    const frames = run(bank, 7, cmds([0, [playSfx(0)]]));
    expect(frames.slice(0, 6).map((_, f) => channelAt(frames, f, 0).pitch)).toEqual([
      100, 100, 110, 500, 500, 510,
    ]);
  });

  it.each([1, 2, 3] as const)("does not sweep an effect on channel %i", (channel) => {
    const instrument = inst({ sweep: { delta: 10, period: 1 } });
    const frames = run(bankOf([sfxOf(channel, [[P, 6]], instrument)]), 8, cmds([0, [playSfx(0)]]));
    for (let f = 0; f < 6; f++) {
      expect(channelAt(frames, f, channel).pitch, `pitch in frame ${f}`).toBe(P);
    }
  });
});

describe("play_sfx over music: borrow and give back", () => {
  it("returns the channel to the music voice with its envelope still running", () => {
    const music = pattern(60, 1, [
      track([P], inst({ volume: 5, envelope: { dir: -1, period: 3 }, duty: 1 })),
    ]);
    const bank = bankOf([sfxOf(0, [[Q, 4]], inst({ volume: 12, duty: 3 }))], [music]);
    const frames = run(bank, 16, cmds([0, [PLAY]], [2, [playSfx(0)]]));
    const base = run(bank, 16, playAt(0));

    for (const f of [0, 1]) {
      expect(at(frames, f).channels).toEqual(at(base, f).channels);
    }
    for (const f of [2, 3, 4, 5]) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toMatchObject({
        on: true,
        pitch: Q,
        volume: 12,
        duty: 3,
      });
    }
    expect(channelAt(frames, 6, 0)).toMatchObject({ on: true, pitch: P, volume: 3, duty: 1 });
    for (let f = 6; f < 16; f++) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toEqual(channelAt(base, f, 0));
    }
    for (const channel of [1, 2, 3] as const) {
      for (let f = 0; f < 16; f++) {
        expect(channelAt(frames, f, channel)).toEqual(channelAt(base, f, channel));
      }
    }
    expectEventCap(frames);
  });

  it("returns the channel with the music pitch sweep still running", () => {
    const music = pattern(60, 1, [track([100], inst({ sweep: { delta: 10, period: 3 } }))]);
    const bank = bankOf([sfxOf(0, [[500, 4]])], [music]);
    const frames = run(bank, 12, cmds([0, [PLAY]], [1, [playSfx(0)]]));
    const base = run(bank, 12, playAt(0));
    for (const f of [1, 2, 3, 4]) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toMatchObject({ on: true, pitch: 500 });
    }
    expect(channelAt(frames, 5, 0)).toMatchObject({ on: true, pitch: 110 });
    expect(channelAt(frames, 6, 0)).toMatchObject({ on: true, pitch: 120 });
    for (let f = 5; f < 12; f++) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toEqual(channelAt(base, f, 0));
    }
  });

  it("leaves the other channels exactly as the music alone makes them", () => {
    const envelope = inst({ volume: 6, envelope: { dir: -1, period: 2 } });
    const music = pattern(60, 1, [
      track([P], envelope),
      track([Q], envelope),
      track([R], envelope),
      track([300], envelope),
    ]);
    const bank = bankOf([sfxOf(1, [[400, 5]])], [music]);
    const frames = run(bank, 14, cmds([0, [PLAY]], [3, [playSfx(0)]]));
    const base = run(bank, 14, playAt(0));
    for (const channel of [0, 2, 3] as const) {
      for (let f = 0; f < 14; f++) {
        expect(eventsOn(at(frames, f), channel), `events ${channel}/${f}`).toEqual(
          eventsOn(at(base, f), channel),
        );
        expect(channelAt(frames, f, channel)).toEqual(channelAt(base, f, channel));
      }
    }
    for (const f of [3, 4, 5, 6, 7]) {
      expect(channelAt(frames, f, 1), `frame ${f}`).toMatchObject({ on: true, pitch: 400 });
    }
    for (let f = 8; f < 14; f++) {
      expect(channelAt(frames, f, 1), `frame ${f}`).toEqual(channelAt(base, f, 1));
    }
    expectEventCap(frames);
  });

  it.each(ALL)(
    "resyncs the parameters of the music voice when an effect on channel %i ends",
    (channel) => {
      const musicInstrument = inst({ volume: 6, duty: 1, wave: rampWave(), noiseMode: 1 });
      const music = pattern(
        60,
        1,
        ALL.map(() => track([P], musicInstrument)),
      );
      const sfxInstrument = inst({
        volume: 12,
        duty: 3,
        wave: reverseRampWave(),
        noiseMode: 0,
      });
      const bank = bankOf([sfxOf(channel, [[300, 2]], sfxInstrument)], [music]);
      const frames = run(bank, 8, cmds([0, [PLAY]], [1, [playSfx(0)]]));
      const base = run(bank, 8, playAt(0));
      const sfxParam = channel === CHANNEL.wave ? reverseRampWave() : channel === 3 ? 0 : 3;
      for (const f of [1, 2]) {
        const state = channelAt(frames, f, channel);
        expect(state, `frame ${f}`).toMatchObject({ on: true, pitch: 300, volume: 12 });
        expect(paramOf(state, channel)).toEqual(sfxParam);
      }
      for (let f = 3; f < 8; f++) {
        expect(channelAt(frames, f, channel), `frame ${f}`).toEqual(channelAt(base, f, channel));
      }
      expect(channelAt(frames, 3, channel)).toMatchObject({ on: true, pitch: P, volume: 6 });
      for (const other of ALL.filter((c) => c !== channel)) {
        for (let f = 0; f < 8; f++) {
          expect(channelAt(frames, f, other)).toEqual(channelAt(base, f, other));
        }
      }
      expectEventCap(frames);
    },
  );

  it("returns to a music voice that went off during the effect", () => {
    const music = pattern(4, 2, [track([P, CELL_REST])]);
    const bank = bankOf([sfxOf(0, [[Q, 5]])], [music]);
    const frames = run(bank, 12, cmds([0, [PLAY]], [1, [playSfx(0)]]));
    expect(channelAt(frames, 0, 0)).toMatchObject({ on: true, pitch: P });
    for (const f of [1, 2, 3, 4, 5]) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toMatchObject({ on: true, pitch: Q });
    }
    expect(channelAt(frames, 6, 0).on).toBe(false);
    expect(channelAt(frames, 7, 0).on).toBe(false);
    expect(channelAt(frames, 8, 0)).toMatchObject({ on: true, pitch: P });
  });

  it("returns to the note that a music row started during the effect", () => {
    const music = pattern(3, 2, [track([P, Q])]);
    const bank = bankOf([sfxOf(0, [[R, 4]])], [music]);
    const frames = run(bank, 9, cmds([0, [PLAY]], [1, [playSfx(0)]]));
    const base = run(bank, 9, playAt(0));
    for (const f of [1, 2, 3, 4]) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toMatchObject({ on: true, pitch: R });
    }
    expect(channelAt(frames, 5, 0)).toMatchObject({ on: true, pitch: Q, volume: 9 });
    for (let f = 5; f < 9; f++) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toEqual(channelAt(base, f, 0));
    }
    expect(channelAt(frames, 6, 0).pitch).toBe(P);
  });

  it("returns to music that started while the effect held the channel", () => {
    const bank = bankOf([sfxOf(0, [[R, 5]])], [pattern(60, 1, [track([P])])]);
    const frames = run(bank, 8, cmds([0, [playSfx(0)]], [2, [PLAY]]));
    const base = run(bank, 8, playAt(2));
    for (const f of [0, 1, 2, 3, 4]) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toMatchObject({ on: true, pitch: R });
    }
    for (let f = 5; f < 8; f++) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toEqual(channelAt(base, f, 0));
    }
    expect(channelAt(frames, 5, 0)).toMatchObject({ on: true, pitch: P, volume: 9 });
  });

  it.each([
    ["play_music then play_sfx", [PLAY, playSfx(0)]],
    ["play_sfx then play_music", [playSfx(0), PLAY]],
  ] as const)(
    "the effect wins the channel when music starts in the same frame (%s)",
    (_n, list) => {
      const bank = bankOf([sfxOf(0, [[R, 2]])], [pattern(60, 1, [track([P])])]);
      const frames = run(bank, 5, cmds([0, list]));
      expect(channelAt(frames, 0, 0)).toMatchObject({ on: true, pitch: R });
      expect(channelAt(frames, 1, 0)).toMatchObject({ on: true, pitch: R });
      expect(channelAt(frames, 2, 0)).toMatchObject({ on: true, pitch: P, volume: 9 });
      expect(channelAt(frames, 4, 0)).toMatchObject({ on: true, pitch: P });
    },
  );

  it("stop_music during an effect stops the music but not the effect", () => {
    const music = pattern(60, 1, [track([P]), track([Q])]);
    const bank = bankOf([sfxOf(0, [[R, 6]])], [music]);
    const frames = run(bank, 10, cmds([0, [PLAY]], [1, [playSfx(0)]], [3, [STOP]]));
    expect(at(frames, 3).events).toContainEqual(noteOff(1));
    for (const f of [3, 4, 5, 6, 7, 8, 9]) {
      expect(channelAt(frames, f, 1).on, `channel 1 in frame ${f}`).toBe(false);
    }
    for (const f of [1, 2, 3, 4, 5, 6]) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toMatchObject({ on: true, pitch: R });
    }
    for (const f of [7, 8, 9]) {
      expect(channelAt(frames, f, 0).on, `frame ${f}`).toBe(false);
    }
  });

  it("silence during an effect stops the music and the effect", () => {
    const music = pattern(60, 1, [track([P]), track([Q])]);
    const bank = bankOf([sfxOf(0, [[R, 6]])], [music]);
    const frames = run(bank, 10, cmds([0, [PLAY]], [1, [playSfx(0)]], [3, [SILENCE]]));
    expect(at(frames, 3).events).toContainEqual(noteOff(0));
    expect(at(frames, 3).events).toContainEqual(noteOff(1));
    for (let f = 3; f < 10; f++) {
      for (const channel of ALL) {
        expect(channelAt(frames, f, channel).on, `channel ${channel} in frame ${f}`).toBe(false);
      }
    }
    for (let f = 4; f < 10; f++) {
      expect(at(frames, f).events, `events in frame ${f}`).toEqual([]);
    }
  });
});

describe("play_sfx: replacing and combining effects", () => {
  it("a later effect on the same channel replaces the earlier one for good", () => {
    const bank = bankOf([sfxOf(1, [[P, 10]]), sfxOf(1, [[Q, 3]])]);
    const frames = run(bank, 14, cmds([0, [playSfx(0)]], [4, [playSfx(1)]]));
    for (const f of [0, 1, 2, 3]) {
      expect(channelAt(frames, f, 1), `frame ${f}`).toMatchObject({ on: true, pitch: P });
    }
    for (const f of [4, 5, 6]) {
      expect(channelAt(frames, f, 1), `frame ${f}`).toMatchObject({ on: true, pitch: Q });
    }
    expect(at(frames, 7).events).toContainEqual(noteOff(1));
    for (let f = 7; f < 14; f++) {
      expect(channelAt(frames, f, 1).on, `frame ${f}`).toBe(false);
    }
    for (let f = 8; f < 14; f++) {
      expect(at(frames, f).events, `events in frame ${f}`).toEqual([]);
    }
  });

  it("the end of a replaced effect does not release the channel from the effect that replaced it", () => {
    const bank = bankOf([sfxOf(1, [[P, 4]]), sfxOf(1, [[Q, 10]])]);
    const frames = run(bank, 14, cmds([0, [playSfx(0)]], [2, [playSfx(1)]]));
    for (const f of [0, 1]) {
      expect(channelAt(frames, f, 1), `frame ${f}`).toMatchObject({ on: true, pitch: P });
    }
    for (let f = 2; f < 12; f++) {
      expect(channelAt(frames, f, 1), `frame ${f}`).toMatchObject({ on: true, pitch: Q });
    }
    expect(at(frames, 3).events).toEqual([]);
    expect(at(frames, 4).events).toEqual([]);
    expect(channelAt(frames, 12, 1).on).toBe(false);
    expect(channelAt(frames, 13, 1).on).toBe(false);
  });

  it("with two effects for one channel in one frame, the later command wins", () => {
    const bank = bankOf([sfxOf(1, [[P, 5]]), sfxOf(1, [[Q, 2]])]);
    const frames = run(bank, 9, cmds([0, [playSfx(0), playSfx(1)]]));
    expect(channelAt(frames, 0, 1)).toMatchObject({ on: true, pitch: Q });
    expect(channelAt(frames, 1, 1)).toMatchObject({ on: true, pitch: Q });
    for (let f = 2; f < 9; f++) {
      expect(channelAt(frames, f, 1).on, `frame ${f}`).toBe(false);
    }
    for (let f = 3; f < 9; f++) {
      expect(at(frames, f).events, `events in frame ${f}`).toEqual([]);
    }
  });

  it("replaying the same effect restarts it from its first step", () => {
    const bank = bankOf([
      sfxOf(1, [
        [P, 2],
        [Q, 2],
      ]),
    ]);
    const frames = run(bank, 10, cmds([0, [playSfx(0)]], [3, [playSfx(0)]]));
    expect(frames.slice(0, 7).map((_, f) => channelAt(frames, f, 1).pitch)).toEqual([
      P,
      P,
      Q,
      P,
      P,
      Q,
      Q,
    ]);
    expect(at(frames, 3).events).toContainEqual(noteOn(1, P, 9));
    for (let f = 0; f < 7; f++) {
      expect(channelAt(frames, f, 1).on, `frame ${f}`).toBe(true);
    }
    expect(channelAt(frames, 7, 1).on).toBe(false);
  });

  it("effects on different channels hold their channels independently", () => {
    const bank = bankOf([sfxOf(0, [[P, 3]]), sfxOf(1, [[Q, 5]])]);
    const frames = run(bank, 8, cmds([0, [playSfx(0)]], [1, [playSfx(1)]]));
    expect(frames.map((_, f) => channelAt(frames, f, 0).on)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(frames.map((_, f) => channelAt(frames, f, 1).on)).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(channelAt(frames, 2, 0).pitch).toBe(P);
    expect(channelAt(frames, 2, 1).pitch).toBe(Q);
  });

  it("an effect that replaces another over music still gives the channel back to the music", () => {
    const music = pattern(60, 1, [
      track([P], inst({ volume: 5, envelope: { dir: -1, period: 3 } })),
    ]);
    const bank = bankOf([sfxOf(0, [[R, 6]]), sfxOf(0, [[Q, 2]])], [music]);
    const frames = run(bank, 14, cmds([0, [PLAY]], [1, [playSfx(0)]], [3, [playSfx(1)]]));
    const base = run(bank, 14, playAt(0));
    for (const f of [1, 2]) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toMatchObject({ on: true, pitch: R });
    }
    for (const f of [3, 4]) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toMatchObject({ on: true, pitch: Q });
    }
    expect(channelAt(frames, 5, 0)).toMatchObject({ on: true, pitch: P, volume: 4 });
    for (let f = 5; f < 14; f++) {
      expect(channelAt(frames, f, 0), `frame ${f}`).toEqual(channelAt(base, f, 0));
    }
  });
});

describe("play_sfx: unknown indexes and data limits", () => {
  const bank = bankOf([sfxOf(1, [[P, 3]])], [pattern(4, 2, [track([P, Q])])]);

  it.each([-1, 1, 99])("ignores play_sfx with unknown index %i", (index) => {
    const bad: AudioCommand = { type: "play_sfx", sfx: index };
    expectEvents(run(bank, 6, cmds([1, [bad]])), {});
  });

  it("ignores play_sfx on a bank with no sound effects", () => {
    expectEvents(run(bankOf([]), 4, cmds([0, [playSfx(0)]], [2, [playSfx(3)]])), {});
  });

  it("an unknown index does not disturb music that is playing", () => {
    const bad: AudioCommand = { type: "play_sfx", sfx: 5 };
    const withBad = run(bank, 12, cmds([0, [PLAY]], [3, [bad]], [5, [bad]]));
    const without = run(bank, 12, playAt(0));
    expect(withBad.map((f) => f.events)).toEqual(without.map((f) => f.events));
  });

  it("an unknown index does not disturb an effect that is playing", () => {
    const bad: AudioCommand = { type: "play_sfx", sfx: -3 };
    const long = bankOf([sfxOf(1, [[P, 6]])]);
    const withBad = run(long, 9, cmds([0, [playSfx(0)]], [2, [bad]], [4, [bad]]));
    const without = run(long, 9, cmds([0, [playSfx(0)]]));
    expect(withBad.map((f) => f.events)).toEqual(without.map((f) => f.events));
  });

  it("a valid effect still plays when an unknown one comes first in the same frame", () => {
    const bad: AudioCommand = { type: "play_sfx", sfx: 8 };
    const frames = run(bank, 5, cmds([0, [bad, playSfx(0)]]));
    expect(channelAt(frames, 0, 1)).toMatchObject({ on: true, pitch: P });
    expect(channelAt(frames, 3, 1).on).toBe(false);
  });

  it("clamps step frames to 1 at the low end and to sfxStepFramesMax at the high end", () => {
    const zero = run(bankOf([sfxOf(1, [[P, 0]])]), 3, cmds([0, [playSfx(0)]]));
    expect(channelAt(zero, 0, 1).on).toBe(true);
    expect(channelAt(zero, 1, 1).on).toBe(false);

    const count = LIMITS.sfxStepFramesMax + 3;
    const long = run(bankOf([sfxOf(1, [[P, 10_000]])]), count, cmds([0, [playSfx(0)]]));
    expect(channelAt(long, LIMITS.sfxStepFramesMax - 1, 1).on).toBe(true);
    expect(channelAt(long, LIMITS.sfxStepFramesMax, 1).on).toBe(false);
  });
});

describe("play_sfx: purity and determinism (R11.3)", () => {
  const music = pattern(3, 2, [
    track([P, Q], inst({ envelope: { dir: -1, period: 2 } })),
    track([Q, P]),
  ]);
  const bank = bankOf(
    [
      sfxOf(
        0,
        [
          [R, 3],
          [CELL_REST, 1],
          [Q, 2],
        ],
        inst({ sweep: { delta: 5, period: 2 }, duty: 0 }),
      ),
      sfxOf(1, [[P, 4]]),
    ],
    [music],
  );
  const commands = cmds(
    [0, [PLAY]],
    [2, [playSfx(0)]],
    [4, [playSfx(1)]],
    [9, [playSfx(0), playSfx(7)]],
    [15, [STOP]],
  );

  it("gives the same events for the same inputs on two runs", () => {
    const a = run(bank, 30, commands);
    const b = run(bank, 30, commands);
    expect(a.map((f) => f.events)).toEqual(b.map((f) => f.events));
    expectEventCap(a);
  });

  it("gives the same result when the same state is stepped twice", () => {
    const state = audioStep(initialAudioState(), [PLAY, playSfx(0)], bank).state;
    const first = audioStep(state, [], bank);
    const second = audioStep(state, [], bank);
    expect(second.events).toEqual(first.events);
    expect(audioStep(first.state, [], bank).events).toEqual(
      audioStep(second.state, [], bank).events,
    );
  });

  it("does not change its inputs", () => {
    const frozenBank = deepFreeze(bank);
    const frozenCommands = deepFreeze<readonly AudioCommand[]>([PLAY, playSfx(0), playSfx(1)]);
    let state: AudioState = deepFreeze(initialAudioState());
    const first = audioStep(state, frozenCommands, frozenBank);
    state = deepFreeze(first.state);
    deepFreeze(first.events);
    for (let f = 0; f < 20; f++) {
      const result = audioStep(state, [], frozenBank);
      state = deepFreeze(result.state);
      deepFreeze(result.events);
    }
    expect(first.events.length).toBeGreaterThan(0);
  });
});
