// Audio data shapes and events shared by the sequencer, the channel fold, the
// web adapter, and the schema. Limits (sound bank sizes, pitch and volume ranges)
// live in LIMITS and are enforced by the schema and the sequencer, not here.
// Track cells use negative markers so they can never collide with a pitch.

/** Channel index: 0 pulse 1, 1 pulse 2, 2 wave, 3 noise (D-10). */
export const CHANNEL = {
  pulse1: 0,
  pulse2: 1,
  wave: 2,
  noise: 3,
} as const;

export type Channel = (typeof CHANNEL)[keyof typeof CHANNEL];

/** Track cell that continues the note already playing. */
export const CELL_HOLD = -1;

/** Track cell (and sfx step) that stops the note. */
export const CELL_REST = -2;

export type Duty = 0 | 1 | 2 | 3;

export type AudioEvent =
  | { type: "note_on"; channel: Channel; pitch: number; volume: number }
  | { type: "note_off"; channel: Channel }
  | { type: "set_pitch"; channel: Channel; pitch: number }
  | { type: "set_volume"; channel: Channel; volume: number }
  | { type: "set_duty"; channel: 0 | 1; duty: Duty }
  | { type: "set_wave"; samples: readonly number[] }
  | { type: "set_noise_mode"; mode: 0 | 1 };

export interface ChannelState {
  on: boolean;
  pitch: number;
  volume: number;
  duty: Duty;
  wave: readonly number[];
  noiseMode: 0 | 1;
}

export interface Instrument {
  /** Start volume of a note, 0 to 15. */
  volume: number;
  /** Volume moves by `dir` every `period` frames; dir 0 keeps it constant. */
  envelope: { dir: -1 | 0 | 1; period: number };
  duty: Duty;
  /** Wave channel samples, 32 values from 0 to 15. */
  wave: readonly number[];
  noiseMode: 0 | 1;
  /** Pulse 1 only: pitch changes by `delta` every `period` frames. */
  sweep: { delta: number; period: number };
}

export interface SfxStep {
  /** A pitch, or CELL_REST. */
  pitch: number;
  frames: number;
}

export interface Sfx {
  channel: Channel;
  instrument: Instrument;
  steps: readonly SfxStep[];
}

export interface MusicTrack {
  instrument: Instrument;
  /** One cell per row: a pitch, CELL_HOLD, or CELL_REST. */
  cells: readonly number[];
}

export interface MusicPattern {
  rowFrames: number;
  rows: number;
  tracks: readonly [MusicTrack, MusicTrack, MusicTrack, MusicTrack];
}

export interface SoundBank {
  sfx: readonly Sfx[];
  music: readonly MusicPattern[];
}

export type AudioCommand =
  | { type: "play_sfx"; sfx: number }
  | { type: "play_music"; music: number }
  | { type: "stop_music" }
  | { type: "silence" };
