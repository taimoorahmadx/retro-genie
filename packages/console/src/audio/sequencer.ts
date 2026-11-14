// Music playback: the pattern clock, pitch cells, envelopes, and the pulse 1 sweep.
// Pure and deterministic (R11.3): the same state, commands, and bank always give the same
// events. AudioState is opaque (R11.9); callers fold the events with applyAudioEvents.
// Sound effects (play_sfx) arrive in task 9.3 and are ignored here.
import { LIMITS } from "../limits";
import { initialChannelStates } from "./channel-state";
import {
  type AudioCommand,
  type AudioEvent,
  CELL_HOLD,
  CELL_REST,
  CHANNEL,
  type Channel,
  type ChannelState,
  type Duty,
  type Instrument,
  type MusicTrack,
  type SoundBank,
} from "./types";

/** Timing and shape of the note that is playing on one channel. */
export interface VoiceTimer {
  /** Frames since the note started. Zero on the frame the note starts. */
  age: number;
  envDir: -1 | 0 | 1;
  envPeriod: number;
  sweepDelta: number;
  sweepPeriod: number;
}

export interface AudioState {
  readonly playing: boolean;
  readonly music: number;
  readonly row: number;
  readonly rowFrame: number;
  /** The channel states that the emitted events have produced so far. */
  readonly channels: readonly ChannelState[];
  readonly timers: readonly VoiceTimer[];
}

const IDLE_TIMER: VoiceTimer = {
  age: 0,
  envDir: 0,
  envPeriod: 0,
  sweepDelta: 0,
  sweepPeriod: 0,
};

const ALL_CHANNELS: readonly Channel[] = [0, 1, 2, 3];

export function initialAudioState(): AudioState {
  return {
    playing: false,
    music: 0,
    row: 0,
    rowFrame: 0,
    channels: initialChannelStates(),
    timers: ALL_CHANNELS.map(() => IDLE_TIMER),
  };
}

/** Working copy for one frame. The input state is never touched. */
interface Draft {
  events: AudioEvent[];
  channels: ChannelState[];
  timers: VoiceTimer[];
}

export function audioStep(
  state: AudioState,
  commands: readonly AudioCommand[],
  bank: SoundBank,
): { state: AudioState; events: readonly AudioEvent[] } {
  const draft: Draft = {
    events: [],
    channels: [...state.channels],
    timers: [...state.timers],
  };
  let playing = state.playing;
  let music = state.music;
  let row = state.row;
  let rowFrame = state.rowFrame;

  // Commands go first, in array order, so a stop followed by a play in one frame restarts.
  for (const command of commands) {
    switch (command.type) {
      case "play_music": {
        const index = command.music;
        if (Number.isInteger(index) && index >= 0 && index < bank.music.length) {
          playing = true;
          music = index;
          row = 0;
          rowFrame = 0;
        }
        break;
      }
      case "stop_music":
      case "silence":
        playing = false;
        for (const channel of ALL_CHANNELS) {
          stopVoice(draft, channel);
        }
        break;
      case "play_sfx":
        break;
    }
  }

  const pattern = playing ? bank.music[music] : undefined;

  // Every sounding note ages one frame. Notes that start this frame are aged in the row
  // step below, so they stay at age 0 and skip the envelope and sweep this frame.
  for (const channel of ALL_CHANNELS) {
    if (channelAt(draft.channels, channel).on) {
      const timer = slot(draft.timers, channel);
      draft.timers[channel] = { ...timer, age: timer.age + 1 };
    }
  }

  if (pattern !== undefined && rowFrame === 0) {
    for (const channel of ALL_CHANNELS) {
      playCell(draft, channel, pattern.tracks[channel], row);
    }
  }

  for (const channel of ALL_CHANNELS) {
    stepVoice(draft, channel);
  }

  if (pattern !== undefined) {
    const rowFrames = clamp(pattern.rowFrames, 1, LIMITS.rowFramesMax);
    const rows = clamp(pattern.rows, 1, LIMITS.musicRowsMax);
    rowFrame += 1;
    if (rowFrame >= rowFrames) {
      rowFrame = 0;
      row = (row + 1) % rows;
    }
  }

  return {
    state: {
      playing,
      music,
      row,
      rowFrame,
      channels: draft.channels,
      timers: draft.timers,
    },
    events: draft.events,
  };
}

function playCell(draft: Draft, channel: Channel, track: MusicTrack, row: number): void {
  const cell = track.cells[row] ?? CELL_HOLD;
  if (cell === CELL_HOLD) {
    return;
  }
  if (cell === CELL_REST) {
    stopVoice(draft, channel);
    return;
  }
  startNote(draft, channel, clamp(cell, 0, LIMITS.pitchMax), track.instrument);
}

function startNote(draft: Draft, channel: Channel, pitch: number, instrument: Instrument): void {
  emitParameters(draft, channel, instrument);
  const volume = clamp(instrument.volume, 0, LIMITS.volumeMax);
  draft.events.push({ type: "note_on", channel, pitch, volume });
  draft.channels[channel] = { ...slot(draft.channels, channel), on: true, pitch, volume };
  draft.timers[channel] = {
    age: 0,
    envDir: sign(instrument.envelope.dir),
    envPeriod: clamp(instrument.envelope.period, 0, LIMITS.envelopePeriodMax),
    sweepDelta: clamp(instrument.sweep.delta, -LIMITS.sweepDeltaMax, LIMITS.sweepDeltaMax),
    sweepPeriod: clamp(instrument.sweep.period, 0, LIMITS.sweepPeriodMax),
  };
}

function stopVoice(draft: Draft, channel: Channel): void {
  if (slot(draft.channels, channel).on) {
    draft.events.push({ type: "note_off", channel });
    draft.channels[channel] = { ...slot(draft.channels, channel), on: false };
  }
  draft.timers[channel] = IDLE_TIMER;
}

/** Emits only the parameters that differ from what the channel already holds. */
function emitParameters(draft: Draft, channel: Channel, instrument: Instrument): void {
  const current = slot(draft.channels, channel);
  if (channel === CHANNEL.pulse1 || channel === CHANNEL.pulse2) {
    const duty = clamp(instrument.duty, 0, 3) as Duty;
    if (duty !== current.duty) {
      draft.events.push({ type: "set_duty", channel, duty });
      draft.channels[channel] = { ...current, duty };
    }
  } else if (channel === CHANNEL.wave) {
    const samples = normalizeWave(instrument.wave);
    if (!sameSamples(samples, current.wave)) {
      draft.events.push({ type: "set_wave", samples });
      draft.channels[channel] = { ...current, wave: samples };
    }
  } else {
    const mode = clamp(instrument.noiseMode, 0, 1) as 0 | 1;
    if (mode !== current.noiseMode) {
      draft.events.push({ type: "set_noise_mode", mode });
      draft.channels[channel] = { ...current, noiseMode: mode };
    }
  }
}

/** Applies the envelope on every channel and the sweep on pulse 1 only. */
function stepVoice(draft: Draft, channel: Channel): void {
  const state = slot(draft.channels, channel);
  const timer = slot(draft.timers, channel);
  if (!state.on || timer.age === 0) {
    return;
  }

  if (timer.envDir !== 0 && timer.envPeriod > 0 && timer.age % timer.envPeriod === 0) {
    const volume = clamp(state.volume + timer.envDir, 0, LIMITS.volumeMax);
    if (volume !== state.volume) {
      draft.events.push({ type: "set_volume", channel, volume });
      draft.channels[channel] = { ...state, volume };
    }
  }

  if (
    channel === CHANNEL.pulse1 &&
    timer.sweepDelta !== 0 &&
    timer.sweepPeriod > 0 &&
    timer.age % timer.sweepPeriod === 0
  ) {
    const pitch = clamp(state.pitch + timer.sweepDelta, 0, LIMITS.pitchMax);
    if (pitch !== state.pitch) {
      draft.events.push({ type: "set_pitch", channel, pitch });
      draft.channels[channel] = { ...slot(draft.channels, channel), pitch };
    }
  }
}

/** Pads or cuts the wave to 32 samples and clamps each sample to 0..15. */
function normalizeWave(samples: readonly number[]): number[] {
  return Array.from({ length: LIMITS.waveSamples }, (_, i) => {
    const sample = samples[i];
    return sample === undefined ? 0 : clamp(sample, 0, LIMITS.waveLevels - 1);
  });
}

function sameSamples(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

function channelAt(channels: readonly ChannelState[], channel: Channel): ChannelState {
  return slot(channels, channel);
}

function slot<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`no entry at index ${index}`);
  }
  return item;
}

/** Reads a number as an integer (NaN and infinity become 0), then clamps it. */
function clamp(value: number, min: number, max: number): number {
  const whole = Number.isFinite(value) ? Math.trunc(value) : 0;
  return Math.min(max, Math.max(min, whole));
}

function sign(value: number): -1 | 0 | 1 {
  const whole = Number.isFinite(value) ? Math.trunc(value) : 0;
  if (whole > 0) {
    return 1;
  }
  if (whole < 0) {
    return -1;
  }
  return 0;
}
