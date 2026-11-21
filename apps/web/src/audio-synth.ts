// Web Audio adapter: turns the console's AudioEvents into sound on 4 channels (D-10). Output
// only. The simulation never reads anything from here, so audio timing cannot change a game.
// Pitch is in 1/16 semitone units, so pitch / 16 is a MIDI note number.
import type { AudioEvent } from "@retrogenie/console";

// Events are applied slightly ahead of the audio clock, so a frame's notes never land in the past.
const LATENCY_S = 0.03;
// Pulse and wave voices are quiet on their own; four loud channels together would clip.
const CHANNEL_GAIN = 0.15;
const VOLUME_MAX = 15;
const HARMONICS = 48;
// Pulse duty cycles for duty 0 to 3: 12.5%, 25%, 50%, 75%.
const DUTY_FRACTION: readonly number[] = [0.125, 0.25, 0.5, 0.75];

export function pitchToHz(pitch: number): number {
  return 440 * 2 ** ((pitch / 16 - 69) / 12);
}

export interface WaveCoefficients {
  real: Float32Array;
  imag: Float32Array;
}

// Fourier series of a pulse that is high for the first `fraction` of each cycle.
export function pulseCoefficients(fraction: number): WaveCoefficients {
  const real = new Float32Array(HARMONICS + 1);
  const imag = new Float32Array(HARMONICS + 1);
  for (let n = 1; n <= HARMONICS; n++) {
    real[n] = (2 / (n * Math.PI)) * Math.sin(2 * n * Math.PI * fraction);
    imag[n] = (2 / (n * Math.PI)) * (1 - Math.cos(2 * n * Math.PI * fraction));
  }
  return { real, imag };
}

// DFT of the 32-step wave table (levels 0 to 15), so the browser can loop it as one cycle.
export function wavetableCoefficients(samples: readonly number[]): WaveCoefficients {
  const count = samples.length;
  const half = Math.floor(count / 2);
  const real = new Float32Array(half + 1);
  const imag = new Float32Array(half + 1);
  for (let n = 1; n <= half; n++) {
    let re = 0;
    let im = 0;
    for (let k = 0; k < count; k++) {
      const level = ((samples[k] ?? 0) - 7.5) / 7.5;
      const angle = (2 * Math.PI * n * k) / count;
      re += level * Math.cos(angle);
      im += level * Math.sin(angle);
    }
    real[n] = (2 * re) / count;
    imag[n] = (2 * im) / count;
  }
  return { real, imag };
}

export interface AudioSynth {
  // Must be called from a tap handler. Safe to call again.
  unlock(): Promise<void>;
  play(events: readonly AudioEvent[]): void;
  // Silences every channel, for example when a new game starts.
  silence(): void;
  setMuted(muted: boolean): void;
}

const NOOP_SYNTH: AudioSynth = {
  unlock: () => Promise.resolve(),
  play: () => {},
  silence: () => {},
  setMuted: () => {},
};

type AudioContextCtor = typeof AudioContext;

function audioContextCtor(): AudioContextCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const legacy = (window as unknown as { webkitAudioContext?: AudioContextCtor })
    .webkitAudioContext;
  return window.AudioContext ?? legacy;
}

function noiseBuffer(ctx: AudioContext, length: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

interface Voices {
  ctx: AudioContext;
  master: GainNode;
  pulses: [OscillatorNode, OscillatorNode];
  pulseGains: [GainNode, GainNode];
  pulseWaves: PeriodicWave[];
  wave: OscillatorNode;
  waveGain: GainNode;
  // Index 0 is long white noise, index 1 a short loop that sounds buzzy.
  noises: [AudioBufferSourceNode, AudioBufferSourceNode];
  noiseGains: [GainNode, GainNode];
  noiseMode: 0 | 1;
  noiseVolume: number;
  noiseOn: boolean;
}

function buildVoices(ctx: AudioContext): Voices {
  const master = ctx.createGain();
  master.connect(ctx.destination);

  const pulseWaves = DUTY_FRACTION.map((fraction) => {
    const { real, imag } = pulseCoefficients(fraction);
    return ctx.createPeriodicWave(real, imag);
  });
  const makeGain = (): GainNode => {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(master);
    return gain;
  };
  const makePulse = (gain: GainNode): OscillatorNode => {
    const osc = ctx.createOscillator();
    const wave = pulseWaves[2];
    if (wave) osc.setPeriodicWave(wave);
    osc.connect(gain);
    osc.start();
    return osc;
  };
  const pulseGains: [GainNode, GainNode] = [makeGain(), makeGain()];
  const pulses: [OscillatorNode, OscillatorNode] = [
    makePulse(pulseGains[0]),
    makePulse(pulseGains[1]),
  ];

  const waveGain = makeGain();
  const wave = ctx.createOscillator();
  wave.connect(waveGain);
  wave.start();

  const noiseGains: [GainNode, GainNode] = [makeGain(), makeGain()];
  const makeNoise = (length: number, gain: GainNode): AudioBufferSourceNode => {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(ctx, length);
    source.loop = true;
    source.connect(gain);
    source.start();
    return source;
  };
  const noises: [AudioBufferSourceNode, AudioBufferSourceNode] = [
    makeNoise(ctx.sampleRate, noiseGains[0]),
    makeNoise(93, noiseGains[1]),
  ];

  return {
    ctx,
    master,
    pulses,
    pulseGains,
    pulseWaves,
    wave,
    waveGain,
    noises,
    noiseGains,
    noiseMode: 0,
    noiseVolume: 0,
    noiseOn: false,
  };
}

const level = (volume: number): number =>
  (Math.min(Math.max(volume, 0), VOLUME_MAX) / VOLUME_MAX) * CHANNEL_GAIN;

function setGain(ctx: AudioContext, gain: GainNode, value: number, at: number): void {
  // A short ramp avoids clicks when a note starts or stops.
  gain.gain.setTargetAtTime(value, Math.max(at, ctx.currentTime), 0.004);
}

function applyNoise(v: Voices, at: number): void {
  const volume = v.noiseOn ? level(v.noiseVolume) : 0;
  setGain(v.ctx, v.noiseGains[0], v.noiseMode === 0 ? volume : 0, at);
  setGain(v.ctx, v.noiseGains[1], v.noiseMode === 1 ? volume : 0, at);
}

function applyEvent(v: Voices, event: AudioEvent, at: number): void {
  switch (event.type) {
    case "note_on":
      if (event.channel === 3) {
        v.noiseOn = true;
        v.noiseVolume = event.volume;
        setNoiseRate(v, event.pitch, at);
        applyNoise(v, at);
      } else {
        setPitch(v, event.channel, event.pitch, at);
        setGain(v.ctx, channelGain(v, event.channel), level(event.volume), at);
      }
      break;
    case "note_off":
      if (event.channel === 3) {
        v.noiseOn = false;
        applyNoise(v, at);
      } else {
        setGain(v.ctx, channelGain(v, event.channel), 0, at);
      }
      break;
    case "set_pitch":
      if (event.channel === 3) setNoiseRate(v, event.pitch, at);
      else setPitch(v, event.channel, event.pitch, at);
      break;
    case "set_volume":
      if (event.channel === 3) {
        v.noiseVolume = event.volume;
        applyNoise(v, at);
      } else {
        setGain(v.ctx, channelGain(v, event.channel), level(event.volume), at);
      }
      break;
    case "set_duty": {
      const wave = v.pulseWaves[event.duty];
      if (wave) v.pulses[event.channel].setPeriodicWave(wave);
      break;
    }
    case "set_wave": {
      const { real, imag } = wavetableCoefficients(event.samples);
      v.wave.setPeriodicWave(v.ctx.createPeriodicWave(real, imag));
      break;
    }
    case "set_noise_mode":
      v.noiseMode = event.mode;
      applyNoise(v, at);
      break;
  }
}

function channelGain(v: Voices, channel: 0 | 1 | 2): GainNode {
  if (channel === 2) return v.waveGain;
  return v.pulseGains[channel];
}

function setPitch(v: Voices, channel: 0 | 1 | 2, pitch: number, at: number): void {
  const osc = channel === 2 ? v.wave : v.pulses[channel];
  osc.frequency.setValueAtTime(pitchToHz(pitch), Math.max(at, v.ctx.currentTime));
}

// For noise, pitch sets the clock: a higher pitch plays the buffer faster, so it sounds brighter.
function setNoiseRate(v: Voices, pitch: number, at: number): void {
  const rate = Math.min(Math.max(2 ** ((pitch / 16 - 60) / 12), 0.1), 8);
  const time = Math.max(at, v.ctx.currentTime);
  for (const source of v.noises) source.playbackRate.setValueAtTime(rate, time);
}

export function createAudioSynth(): AudioSynth {
  const Ctor = audioContextCtor();
  if (!Ctor) return NOOP_SYNTH;

  let voices: Voices | null = null;
  let muted = false;

  const applyMute = () => {
    if (voices) voices.master.gain.value = muted ? 0 : 1;
  };

  return {
    async unlock() {
      try {
        if (!voices) {
          voices = buildVoices(new Ctor());
          applyMute();
        }
        if (voices.ctx.state !== "running") await voices.ctx.resume();
      } catch {
        // Audio is optional. A browser that refuses leaves the game silent but playable.
      }
    },
    play(events) {
      const v = voices;
      if (v?.ctx.state !== "running") return;
      const at = v.ctx.currentTime + LATENCY_S;
      for (const event of events) applyEvent(v, event, at);
    },
    silence() {
      if (!voices) return;
      const at = voices.ctx.currentTime;
      for (const gain of [...voices.pulseGains, voices.waveGain, ...voices.noiseGains]) {
        // Play() schedules events slightly ahead, so drop everything still queued before the fade.
        gain.gain.cancelScheduledValues(at);
        setGain(voices.ctx, gain, 0, at);
      }
      voices.noiseOn = false;
      voices.noiseVolume = 0;
    },
    setMuted(next) {
      muted = next;
      applyMute();
    },
  };
}
