// Pins design.md "Audio (R11), Presets": SFX_PRESETS is an ordered array of { id, sfx }
// with the seven snake_case ids from the task, every preset inside the sound data limits
// (the limits table in design.md "Sound data"), and every preset playable by audioStep.
//
// Not pinned on purpose: the actual pitches, durations, and instrument values (they are tuned
// by ear), and the order of events inside one frame.
// Spec: console-runtime, task 9.7. Requirements 11.2, 11.10.
import { describe, expect, it } from "vitest";
import { LIMITS } from "../limits";
import { applyAudioEvents, initialChannelStates } from "./channel-state";
import { SFX_PRESETS } from "./presets";
import { type AudioState, audioStep, initialAudioState } from "./sequencer";
import { CELL_REST, type ChannelState, type SoundBank } from "./types";

const EXPECTED_IDS = [
  "pickup_coin",
  "jump",
  "laser",
  "explosion",
  "hit",
  "power_up",
  "blip",
] as const;

const SNAKE_CASE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

function isIntIn(value: unknown, min: number, max: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function totalFrames(steps: readonly { frames: number }[]): number {
  return steps.reduce((sum, step) => sum + step.frames, 0);
}

describe("SFX_PRESETS list", () => {
  it("is an array with one entry per task id, in the task's order", () => {
    expect(Array.isArray(SFX_PRESETS)).toBe(true);
    expect(SFX_PRESETS.map((p) => p.id)).toEqual([...EXPECTED_IDS]);
  });

  it("has unique ids", () => {
    const ids = SFX_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has only snake_case ids", () => {
    for (const preset of SFX_PRESETS) {
      expect(preset.id, preset.id).toMatch(SNAKE_CASE);
    }
  });

  it("gives every entry exactly the keys id and sfx", () => {
    for (const preset of SFX_PRESETS) {
      expect(Object.keys(preset).sort(), preset.id).toEqual(["id", "sfx"]);
    }
  });

  it("fits in one sound bank", () => {
    expect(SFX_PRESETS.length).toBeLessThanOrEqual(LIMITS.sfxPerBankMax);
  });
});

describe("SFX_PRESETS data limits", () => {
  it("uses a channel from 0 to 3", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      expect(isIntIn(sfx.channel, 0, LIMITS.audioChannels - 1), id).toBe(true);
    }
  });

  it("has 1 to sfxStepsMax steps", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      expect(sfx.steps.length, id).toBeGreaterThanOrEqual(1);
      expect(sfx.steps.length, id).toBeLessThanOrEqual(LIMITS.sfxStepsMax);
    }
  });

  it("gives every step 1 to sfxStepFramesMax whole frames", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      for (const step of sfx.steps) {
        expect(
          isIntIn(step.frames, 1, LIMITS.sfxStepFramesMax),
          `${id} frames ${step.frames}`,
        ).toBe(true);
      }
    }
  });

  it("gives every step a whole pitch from 0 to pitchMax, or CELL_REST", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      for (const step of sfx.steps) {
        const ok = step.pitch === CELL_REST || isIntIn(step.pitch, 0, LIMITS.pitchMax);
        expect(ok, `${id} pitch ${step.pitch}`).toBe(true);
      }
    }
  });

  it("keeps the start volume from 0 to volumeMax", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      expect(isIntIn(sfx.instrument.volume, 0, LIMITS.volumeMax), id).toBe(true);
    }
  });

  it("keeps the envelope dir in -1, 0, 1 and its period from 0 to envelopePeriodMax", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      const { dir, period } = sfx.instrument.envelope;
      expect([-1, 0, 1], id).toContain(dir);
      expect(isIntIn(period, 0, LIMITS.envelopePeriodMax), id).toBe(true);
    }
  });

  it("keeps the duty from 0 to 3 and the noise mode at 0 or 1", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      expect([0, 1, 2, 3], id).toContain(sfx.instrument.duty);
      expect([0, 1], id).toContain(sfx.instrument.noiseMode);
    }
  });

  it("keeps the sweep delta within +/- sweepDeltaMax and its period from 0 to sweepPeriodMax", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      const { delta, period } = sfx.instrument.sweep;
      expect(isIntIn(delta, -LIMITS.sweepDeltaMax, LIMITS.sweepDeltaMax), id).toBe(true);
      expect(isIntIn(period, 0, LIMITS.sweepPeriodMax), id).toBe(true);
    }
  });

  it("has a wave of exactly waveSamples whole samples from 0 to waveLevels - 1", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      const { wave } = sfx.instrument;
      expect(wave.length, id).toBe(LIMITS.waveSamples);
      for (const sample of wave) {
        expect(isIntIn(sample, 0, LIMITS.waveLevels - 1), `${id} sample ${sample}`).toBe(true);
      }
    }
  });
});

describe("SFX_PRESETS are audible effects", () => {
  it("has at least one pitch step and a start volume of at least 1", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      expect(
        sfx.steps.some((s) => s.pitch !== CELL_REST),
        id,
      ).toBe(true);
      expect(sfx.instrument.volume, id).toBeGreaterThanOrEqual(1);
    }
  });

  it("turns its channel on while playing and off again after its total length", () => {
    for (const { id, sfx } of SFX_PRESETS) {
      const bank: SoundBank = { sfx: [sfx], music: [] };
      const length = totalFrames(sfx.steps);
      let audio: AudioState = initialAudioState();
      let channels: ChannelState[] = initialChannelStates();
      let wasAudible = false;
      for (let frame = 0; frame < length; frame++) {
        const result = audioStep(audio, frame === 0 ? [{ type: "play_sfx", sfx: 0 }] : [], bank);
        audio = result.state;
        channels = applyAudioEvents(channels, result.events);
        const held = channels[sfx.channel];
        const audibleVolume = held?.on ? held.volume : 0;
        if (audibleVolume > 0) {
          wasAudible = true;
        }
      }
      expect(wasAudible, `${id} audible`).toBe(true);
      const after = audioStep(audio, [], bank);
      channels = applyAudioEvents(channels, after.events);
      expect(channels[sfx.channel]?.on, `${id} off after ${length} frames`).toBe(false);
    }
  });
});
