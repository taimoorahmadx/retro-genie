// Channel state is the reference the web adapter and the tests share, so both
// hear the same channel model. Pure: inputs are never changed.
import { LIMITS } from "../limits";
import type { AudioEvent, ChannelState } from "./types";

export function initialChannelStates(): ChannelState[] {
  return Array.from({ length: LIMITS.audioChannels }, () => ({
    on: false,
    pitch: 0,
    volume: 0,
    duty: 2 as const,
    wave: new Array<number>(LIMITS.waveSamples).fill(8),
    noiseMode: 0 as const,
  }));
}

/**
 * Folds events into a new array of channel states, in array order. The copy
 * is made up front so states and events are never mutated, even when frozen.
 */
export function applyAudioEvents(
  states: readonly ChannelState[],
  events: readonly AudioEvent[],
): ChannelState[] {
  const out = states.map((state) => ({ ...state, wave: [...state.wave] }));
  for (const event of events) {
    switch (event.type) {
      case "note_on": {
        const state = out[event.channel];
        if (state) {
          state.on = true;
          state.pitch = event.pitch;
          state.volume = event.volume;
        }
        break;
      }
      case "note_off": {
        const state = out[event.channel];
        if (state) {
          state.on = false;
        }
        break;
      }
      case "set_pitch": {
        const state = out[event.channel];
        if (state) {
          state.pitch = event.pitch;
        }
        break;
      }
      case "set_volume": {
        const state = out[event.channel];
        if (state) {
          state.volume = event.volume;
        }
        break;
      }
      case "set_duty": {
        const state = out[event.channel];
        if (state) {
          state.duty = event.duty;
        }
        break;
      }
      case "set_wave": {
        const state = out[2];
        if (state) {
          state.wave = [...event.samples];
        }
        break;
      }
      case "set_noise_mode": {
        const state = out[3];
        if (state) {
          state.noiseMode = event.mode;
        }
        break;
      }
    }
  }
  return out;
}
