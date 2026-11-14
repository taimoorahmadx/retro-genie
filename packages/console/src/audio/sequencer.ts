// Music playback and sound effects: the pattern clock, pitch cells, envelopes, the pulse 1
// sweep, and effects that borrow a channel. Pure and deterministic (R11.3): the same state,
// commands, and bank always give the same events. AudioState is opaque (R11.9); callers fold
// the events with applyAudioEvents.
//
// Each channel has a music voice, which always advances (R11.5), and at most one effect
// voice. While an effect holds a channel, only the effect emits events for it. The music voice
// keeps its state underneath, so when the effect ends a resync moves the channel to the music
// voice's current state. The resync compares against what the channel holds, so it emits only
// the differences.
import { LIMITS } from "../limits";
import { applyAudioEvents, initialChannelStates } from "./channel-state";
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

/** The state one source (music or an effect) would give a channel, and its timing. */
export interface Voice {
  readonly state: ChannelState;
  readonly timer: VoiceTimer;
}

interface PlayStep {
  /** A clamped pitch, or CELL_REST. */
  readonly pitch: number;
  /** At least 1, at most sfxStepFramesMax. */
  readonly frames: number;
}

/** A sound effect with its limits applied, so its length is known up front. */
export interface SfxPlay {
  readonly channel: Channel;
  readonly instrument: Instrument;
  readonly steps: readonly PlayStep[];
  readonly length: number;
}

export interface SfxSlot {
  readonly play: SfxPlay;
  /** Frames since the effect started. It holds its channel while elapsed is below length. */
  readonly elapsed: number;
  readonly voice: Voice;
}

export interface AudioState {
  readonly playing: boolean;
  readonly music: number;
  readonly row: number;
  readonly rowFrame: number;
  /** What the channels hold: the fold of every event emitted so far. */
  readonly channels: readonly ChannelState[];
  readonly musicVoices: readonly Voice[];
  readonly sfxSlots: readonly (SfxSlot | null)[];
}

const IDLE_TIMER: VoiceTimer = {
  age: 0,
  envDir: 0,
  envPeriod: 0,
  sweepDelta: 0,
  sweepPeriod: 0,
};

const ALL_CHANNELS: readonly Channel[] = [0, 1, 2, 3];

function offVoice(state: ChannelState): Voice {
  return { state: { ...state, on: false }, timer: IDLE_TIMER };
}

export function initialAudioState(): AudioState {
  const channels = initialChannelStates();
  return {
    playing: false,
    music: 0,
    row: 0,
    rowFrame: 0,
    channels,
    musicVoices: channels.map((state) => offVoice(state)),
    sfxSlots: ALL_CHANNELS.map(() => null),
  };
}

/** Working copy for one frame. The input state is never touched. */
interface Draft {
  events: AudioEvent[];
  channels: readonly ChannelState[];
}

interface Params {
  duty: Duty;
  wave: readonly number[];
  noiseMode: 0 | 1;
}

export function audioStep(
  state: AudioState,
  commands: readonly AudioCommand[],
  bank: SoundBank,
): { state: AudioState; events: readonly AudioEvent[] } {
  const draft: Draft = { events: [], channels: state.channels };
  const voices: Voice[] = [...state.musicVoices];
  const slots: (SfxSlot | null)[] = [...state.sfxSlots];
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
        playing = false;
        for (const channel of ALL_CHANNELS) {
          voices[channel] = offVoice(at(voices, channel).state);
          if (!holds(slots, channel)) {
            resync(draft, channel, at(voices, channel));
          }
        }
        break;
      case "silence":
        playing = false;
        for (const channel of ALL_CHANNELS) {
          slots[channel] = null;
          voices[channel] = offVoice(at(voices, channel).state);
          resync(draft, channel, at(voices, channel));
        }
        break;
      case "play_sfx": {
        const play = prepareSfx(bank, command.sfx);
        if (play !== undefined) {
          slots[play.channel] = {
            play,
            elapsed: 0,
            voice: offVoice(at(voices, play.channel).state),
          };
        }
        break;
      }
    }
  }

  // Music advances whether or not an effect holds its channel (R11.5). Only a channel with
  // no effect on it emits these events.
  const pattern = playing ? bank.music[music] : undefined;

  for (const channel of ALL_CHANNELS) {
    voices[channel] = ageVoice(at(voices, channel));
  }

  if (pattern !== undefined && rowFrame === 0) {
    for (const channel of ALL_CHANNELS) {
      voices[channel] = playCell(
        draft,
        !holds(slots, channel),
        channel,
        at(pattern.tracks, channel),
        row,
        at(voices, channel),
      );
    }
  }

  for (const channel of ALL_CHANNELS) {
    voices[channel] = stepVoice(draft, !holds(slots, channel), channel, at(voices, channel));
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

  // Effects run after the music step. An effect that ends this frame still held its channel
  // during the music step, so the resync below carries the music state from this frame.
  for (const channel of ALL_CHANNELS) {
    const slot = at(slots, channel);
    if (slot === null) {
      continue;
    }
    if (slot.elapsed >= slot.play.length) {
      slots[channel] = null;
      resync(draft, channel, at(voices, channel));
      continue;
    }
    let voice = ageVoice(slot.voice);
    const step = stepStartingAt(slot.play, slot.elapsed);
    if (step !== undefined) {
      voice =
        step.pitch === CELL_REST
          ? stopVoice(draft, true, channel, voice)
          : startNote(draft, true, channel, voice, step.pitch, slot.play.instrument);
    }
    voice = stepVoice(draft, true, channel, voice);
    slots[channel] = { play: slot.play, elapsed: slot.elapsed + 1, voice };
  }

  return {
    state: {
      playing,
      music,
      row,
      rowFrame,
      channels: draft.channels,
      musicVoices: voices,
      sfxSlots: slots,
    },
    events: draft.events,
  };
}

/** Validates an effect index and applies the limits. Unknown or empty effects return undefined. */
function prepareSfx(bank: SoundBank, index: number): SfxPlay | undefined {
  if (!Number.isInteger(index) || index < 0 || index >= bank.sfx.length) {
    return undefined;
  }
  const sfx = bank.sfx[index];
  if (sfx === undefined || !ALL_CHANNELS.includes(sfx.channel)) {
    return undefined;
  }
  const steps: PlayStep[] = sfx.steps.slice(0, LIMITS.sfxStepsMax).map((step) => ({
    pitch: step.pitch === CELL_REST ? CELL_REST : clamp(step.pitch, 0, LIMITS.pitchMax),
    frames: clamp(step.frames, 1, LIMITS.sfxStepFramesMax),
  }));
  if (steps.length === 0) {
    return undefined;
  }
  const length = steps.reduce((sum, step) => sum + step.frames, 0);
  return { channel: sfx.channel, instrument: sfx.instrument, steps, length };
}

/** The step that begins at this frame of the effect, if one begins. */
function stepStartingAt(play: SfxPlay, elapsed: number): PlayStep | undefined {
  let start = 0;
  for (const step of play.steps) {
    if (start === elapsed) {
      return step;
    }
    start += step.frames;
  }
  return undefined;
}

function holds(slots: readonly (SfxSlot | null)[], channel: Channel): boolean {
  return at(slots, channel) !== null;
}

function playCell(
  draft: Draft,
  owns: boolean,
  channel: Channel,
  track: MusicTrack,
  row: number,
  voice: Voice,
): Voice {
  const cell = track.cells[row] ?? CELL_HOLD;
  if (cell === CELL_HOLD) {
    return voice;
  }
  if (cell === CELL_REST) {
    return stopVoice(draft, owns, channel, voice);
  }
  return startNote(draft, owns, channel, voice, clamp(cell, 0, LIMITS.pitchMax), track.instrument);
}

function startNote(
  draft: Draft,
  owns: boolean,
  channel: Channel,
  voice: Voice,
  pitch: number,
  instrument: Instrument,
): Voice {
  const params = instrumentParams(instrument);
  emitParams(draft, owns, channel, params);
  const volume = clamp(instrument.volume, 0, LIMITS.volumeMax);
  emit(draft, owns, { type: "note_on", channel, pitch, volume });
  return {
    state: { ...voice.state, ...params, on: true, pitch, volume },
    timer: {
      age: 0,
      envDir: sign(instrument.envelope.dir),
      envPeriod: clamp(instrument.envelope.period, 0, LIMITS.envelopePeriodMax),
      sweepDelta: clamp(instrument.sweep.delta, -LIMITS.sweepDeltaMax, LIMITS.sweepDeltaMax),
      sweepPeriod: clamp(instrument.sweep.period, 0, LIMITS.sweepPeriodMax),
    },
  };
}

/** Turns the note off if the channel is sounding. An effect's rest step relies on this. */
function stopVoice(draft: Draft, owns: boolean, channel: Channel, voice: Voice): Voice {
  if (owns && at(draft.channels, channel).on) {
    emit(draft, true, { type: "note_off", channel });
  }
  return { state: { ...voice.state, on: false }, timer: IDLE_TIMER };
}

/**
 * Moves a channel to the state of its voice, emitting only what differs. Called when the
 * channel's owner changes: an effect ends, or music stops or goes silent.
 */
function resync(draft: Draft, channel: Channel, voice: Voice): void {
  emitParams(draft, true, channel, {
    duty: voice.state.duty,
    wave: voice.state.wave,
    noiseMode: voice.state.noiseMode,
  });
  if (!voice.state.on) {
    if (at(draft.channels, channel).on) {
      emit(draft, true, { type: "note_off", channel });
    }
    return;
  }
  if (!at(draft.channels, channel).on) {
    emit(draft, true, {
      type: "note_on",
      channel,
      pitch: voice.state.pitch,
      volume: voice.state.volume,
    });
    return;
  }
  if (at(draft.channels, channel).pitch !== voice.state.pitch) {
    emit(draft, true, { type: "set_pitch", channel, pitch: voice.state.pitch });
  }
  if (at(draft.channels, channel).volume !== voice.state.volume) {
    emit(draft, true, { type: "set_volume", channel, volume: voice.state.volume });
  }
}

/** Emits only the parameters that differ from what the channel holds. */
function emitParams(draft: Draft, owns: boolean, channel: Channel, params: Params): void {
  if (!owns) {
    return;
  }
  if (channel === CHANNEL.pulse1 || channel === CHANNEL.pulse2) {
    if (at(draft.channels, channel).duty !== params.duty) {
      emit(draft, true, { type: "set_duty", channel, duty: params.duty });
    }
  } else if (channel === CHANNEL.wave) {
    if (!sameSamples(params.wave, at(draft.channels, channel).wave)) {
      emit(draft, true, { type: "set_wave", samples: params.wave });
    }
  } else if (at(draft.channels, channel).noiseMode !== params.noiseMode) {
    emit(draft, true, { type: "set_noise_mode", mode: params.noiseMode });
  }
}

function instrumentParams(instrument: Instrument): Params {
  return {
    duty: clamp(instrument.duty, 0, 3) as Duty,
    wave: normalizeWave(instrument.wave),
    noiseMode: clamp(instrument.noiseMode, 0, 1) as 0 | 1,
  };
}

/** Records an event and folds it into the channels only when the caller owns the channel. */
function emit(draft: Draft, owns: boolean, event: AudioEvent): void {
  if (!owns) {
    return;
  }
  draft.events.push(event);
  draft.channels = applyAudioEvents(draft.channels, [event]);
}

function ageVoice(voice: Voice): Voice {
  if (!voice.state.on) {
    return voice;
  }
  return { state: voice.state, timer: { ...voice.timer, age: voice.timer.age + 1 } };
}

/** Applies the envelope on every channel and the sweep on pulse 1 only. */
function stepVoice(draft: Draft, owns: boolean, channel: Channel, voice: Voice): Voice {
  const { timer } = voice;
  if (!voice.state.on || timer.age === 0) {
    return voice;
  }
  let state = voice.state;

  if (timer.envDir !== 0 && timer.envPeriod > 0 && timer.age % timer.envPeriod === 0) {
    const volume = clamp(state.volume + timer.envDir, 0, LIMITS.volumeMax);
    if (volume !== state.volume) {
      emit(draft, owns, { type: "set_volume", channel, volume });
      state = { ...state, volume };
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
      emit(draft, owns, { type: "set_pitch", channel, pitch });
      state = { ...state, pitch };
    }
  }

  return { state, timer };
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

function at<T>(items: readonly T[], index: number): T {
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
