// Named sound effects in our own Sfx format (D-43). Pitches are in 1/16 semitone units
// (pitch / 16 is a MIDI note), so 1104 is A4. Values are tuned by ear and stay inside the
// sound data limits in LIMITS; the presets test checks the limits, not the sound.
import { CELL_REST, CHANNEL, type Instrument, type Sfx } from "./types";

const TRIANGLE: readonly number[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3,
  2, 1, 0,
];

const NO_SWEEP = { delta: 0, period: 0 } as const;

function instrument(partial: Partial<Instrument> & Pick<Instrument, "volume">): Instrument {
  return {
    envelope: { dir: 0, period: 0 },
    duty: 2,
    wave: TRIANGLE,
    noiseMode: 0,
    sweep: NO_SWEEP,
    ...partial,
  };
}

const PICKUP_COIN: Sfx = {
  channel: CHANNEL.pulse1,
  instrument: instrument({ volume: 12, envelope: { dir: -1, period: 3 }, duty: 2 }),
  steps: [
    { pitch: 1328, frames: 4 },
    { pitch: 1408, frames: 12 },
  ],
};

const JUMP: Sfx = {
  channel: CHANNEL.pulse1,
  instrument: instrument({
    volume: 10,
    envelope: { dir: -1, period: 2 },
    duty: 1,
    sweep: { delta: 24, period: 1 },
  }),
  steps: [{ pitch: 960, frames: 18 }],
};

const LASER: Sfx = {
  channel: CHANNEL.pulse1,
  instrument: instrument({
    volume: 12,
    envelope: { dir: -1, period: 1 },
    duty: 0,
    sweep: { delta: -48, period: 1 },
  }),
  steps: [{ pitch: 2000, frames: 20 }],
};

const EXPLOSION: Sfx = {
  channel: CHANNEL.noise,
  instrument: instrument({ volume: 15, envelope: { dir: -1, period: 2 }, noiseMode: 0 }),
  steps: [
    { pitch: 400, frames: 30 },
    { pitch: CELL_REST, frames: 6 },
  ],
};

const HIT: Sfx = {
  channel: CHANNEL.noise,
  instrument: instrument({ volume: 12, envelope: { dir: -1, period: 1 }, noiseMode: 1 }),
  steps: [
    { pitch: 1200, frames: 6 },
    { pitch: 800, frames: 6 },
  ],
};

const POWER_UP: Sfx = {
  channel: CHANNEL.pulse2,
  instrument: instrument({ volume: 10, duty: 1 }),
  steps: [
    { pitch: 800, frames: 3 },
    { pitch: 1000, frames: 3 },
    { pitch: 1200, frames: 3 },
    { pitch: 1400, frames: 3 },
    { pitch: 1600, frames: 6 },
  ],
};

const BLIP: Sfx = {
  channel: CHANNEL.wave,
  instrument: instrument({ volume: 15 }),
  steps: [
    { pitch: 1152, frames: 5 },
    { pitch: CELL_REST, frames: 2 },
  ],
};

export const SFX_PRESETS: readonly { id: string; sfx: Sfx }[] = [
  { id: "pickup_coin", sfx: PICKUP_COIN },
  { id: "jump", sfx: JUMP },
  { id: "laser", sfx: LASER },
  { id: "explosion", sfx: EXPLOSION },
  { id: "hit", sfx: HIT },
  { id: "power_up", sfx: POWER_UP },
  { id: "blip", sfx: BLIP },
];
