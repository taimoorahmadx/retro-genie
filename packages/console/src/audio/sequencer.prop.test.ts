// CR-P19: audio totality and event ranges.
// design.md, Correctness Properties, "Property 19" (ID CR-P19): for any sound bank,
// including out-of-range values and missing items, and any per-frame command log,
// audioStep never throws, every event field is in range, and each channel gets at most
// audioEventsPerChannelMax events per frame.
//
// Ranges come from design.md "Audio (R11)": channel 0 to 3 (set_duty only 0 or 1), pitch
// 0 to pitchMax, volume 0 to volumeMax, duty 0 to 3, a wave of exactly waveSamples values
// from 0 to waveLevels - 1, and noise mode 0 or 1. set_wave belongs to the wave channel and
// set_noise_mode to the noise channel, so they count against those channels.
//
// R11.3 (same inputs, same result) is checked by running each log twice. R11.6 (unknown
// indexes are ignored) is checked by dropping commands whose index is a whole number outside
// the bank and expecting identical events. Fractional indexes stay in both runs, because the
// design does not say how they are read.
// Spec: console-runtime, task 9.5. Requirements 11.3, 11.6, 11.7.
//
// CR-P20: borrow and give back (design.md "Property 20"). Compared as audible state, per the
// spec clarifier's binding answer for task 9.6: `on` must always match the reference run;
// while `on` is true in both, pitch, volume, and the channel's own parameter (duty on 0 and 1,
// wave on 2, noiseMode on 3) must match too. While `on` is false nothing else is compared.
// The reference is the music-only run on frames no effect holds the channel, and the
// effect played alone (from the initial state, frame 0 = its start frame) on frames it holds.
// Spec: console-runtime, task 9.6. Requirements 11.3, 11.4, 11.5.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LIMITS } from "../limits";
import { arbAnySoundBank, arbAudioCommandLog, arbSfxLog, arbSoundBank } from "../testing";
import { applyAudioEvents, initialChannelStates } from "./channel-state";
import { audioStep, initialAudioState } from "./sequencer";
import type { AudioCommand, AudioEvent, Channel, ChannelState, SoundBank } from "./types";

const NUM_RUNS = 300;

function isIntIn(value: unknown, min: number, max: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

// Returns the channel an event counts against, or a message naming the bad field.
function checkEvent(event: AudioEvent): { channel: number } | { error: string } {
  const e = event as AudioEvent & Record<string, unknown>;
  const channelOk = isIntIn(e.channel, 0, LIMITS.audioChannels - 1);
  switch (event.type) {
    case "note_on":
      if (!channelOk) return { error: "note_on channel" };
      if (!isIntIn(event.pitch, 0, LIMITS.pitchMax)) return { error: "note_on pitch" };
      if (!isIntIn(event.volume, 0, LIMITS.volumeMax)) return { error: "note_on volume" };
      return { channel: event.channel };
    case "note_off":
      if (!channelOk) return { error: "note_off channel" };
      return { channel: event.channel };
    case "set_pitch":
      if (!channelOk) return { error: "set_pitch channel" };
      if (!isIntIn(event.pitch, 0, LIMITS.pitchMax)) return { error: "set_pitch pitch" };
      return { channel: event.channel };
    case "set_volume":
      if (!channelOk) return { error: "set_volume channel" };
      if (!isIntIn(event.volume, 0, LIMITS.volumeMax)) return { error: "set_volume volume" };
      return { channel: event.channel };
    case "set_duty":
      if (!isIntIn(event.channel, 0, 1)) return { error: "set_duty channel" };
      if (!isIntIn(event.duty, 0, 3)) return { error: "set_duty duty" };
      return { channel: event.channel };
    case "set_wave":
      if (!Array.isArray(event.samples) || event.samples.length !== LIMITS.waveSamples) {
        return { error: "set_wave length" };
      }
      for (const sample of event.samples) {
        if (!isIntIn(sample, 0, LIMITS.waveLevels - 1)) return { error: "set_wave sample" };
      }
      return { channel: 2 };
    case "set_noise_mode":
      if (event.mode !== 0 && event.mode !== 1) return { error: "set_noise_mode mode" };
      return { channel: 3 };
    default:
      return { error: `unknown event type ${String((event as { type: unknown }).type)}` };
  }
}

function runLog(
  bank: SoundBank,
  log: readonly (readonly AudioCommand[])[],
): (readonly AudioEvent[])[] {
  let state = initialAudioState();
  const frames: (readonly AudioEvent[])[] = [];
  for (const commands of log) {
    const result = audioStep(state, commands, bank);
    state = result.state;
    frames.push(result.events);
  }
  return frames;
}

// A whole-number index outside the bank names nothing, so the sequencer must ignore it.
function isUnknownCommand(bank: SoundBank, command: AudioCommand): boolean {
  const outside = (index: number, length: number): boolean =>
    Number.isInteger(index) && (index < 0 || index >= length);
  if (command.type === "play_sfx") return outside(command.sfx, bank.sfx.length);
  if (command.type === "play_music") return outside(command.music, bank.music.length);
  return false;
}

describe("audioStep properties", () => {
  it("CR-P19: audio totality and event ranges", () => {
    fc.assert(
      fc.property(arbAnySoundBank, arbAudioCommandLog, (bank, log) => {
        const frames = runLog(bank, log);
        expect(frames.length).toBe(log.length);
        for (let f = 0; f < frames.length; f++) {
          const events = frames[f] as readonly AudioEvent[];
          expect(Array.isArray(events)).toBe(true);
          const perChannel = [0, 0, 0, 0];
          for (const event of events) {
            const checked = checkEvent(event);
            if ("error" in checked) {
              expect.fail(`frame ${f}: ${checked.error} out of range in ${JSON.stringify(event)}`);
            }
            perChannel[checked.channel] = (perChannel[checked.channel] as number) + 1;
          }
          for (let c = 0; c < perChannel.length; c++) {
            if ((perChannel[c] as number) > LIMITS.audioEventsPerChannelMax) {
              expect.fail(
                `frame ${f}: channel ${c} got ${perChannel[c]} events, max ${LIMITS.audioEventsPerChannelMax}`,
              );
            }
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P19: the same bank and log always give the same events (R11.3)", () => {
    fc.assert(
      fc.property(arbAnySoundBank, arbAudioCommandLog, (bank, log) => {
        expect(runLog(bank, log)).toEqual(runLog(bank, log));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P19: commands naming items not in the bank are ignored (R11.6)", () => {
    fc.assert(
      fc.property(arbAnySoundBank, arbAudioCommandLog, (bank, log) => {
        const known = log.map((commands) => commands.filter((c) => !isUnknownCommand(bank, c)));
        expect(runLog(bank, log)).toEqual(runLog(bank, known));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P20: borrow and give back", () => {
    fc.assert(
      fc.property(arbSoundBank, fc.nat(), arbSfxLog, (bank, musicPick, log) => {
        const music = musicPick % bank.music.length;
        const frames = log.length;

        // Combined run: music starts at frame 0, before that frame's effect commands.
        const combinedLog = log.map((commands, f) =>
          f === 0
            ? [{ type: "play_music", music } as AudioCommand, ...commands]
            : (commands as readonly AudioCommand[]),
        );
        const combined = foldedStates(bank, combinedLog);

        // Music-only run: the same music start, no effects.
        const musicLog = log.map((_, f): readonly AudioCommand[] =>
          f === 0 ? [{ type: "play_music", music }] : [],
        );
        const musicOnly = foldedStates(bank, musicLog);

        // Effect-alone runs, from the initial state, cached per effect index.
        const alone = new Map<number, readonly (readonly ChannelState[])[]>();
        const aloneRun = (index: number): readonly (readonly ChannelState[])[] => {
          const cached = alone.get(index);
          if (cached !== undefined) return cached;
          const length = sfxLength(bank, index);
          const aloneLog = Array.from({ length }, (_, f): readonly AudioCommand[] =>
            f === 0 ? [{ type: "play_sfx", sfx: index }] : [],
          );
          const run = foldedStates(bank, aloneLog);
          alone.set(index, run);
          return run;
        };

        // The latest effect started at or before each frame, per channel. Within a frame the
        // last play_sfx in array order wins; out-of-bank indexes are ignored (R11.6).
        const latest: ({ index: number; start: number } | null)[] = [null, null, null, null];

        for (let f = 0; f < frames; f++) {
          for (const command of log[f] as readonly AudioCommand[]) {
            if (command.type !== "play_sfx") continue;
            const sfx = bank.sfx[command.sfx];
            if (!Number.isInteger(command.sfx) || sfx === undefined) continue;
            latest[sfx.channel] = { index: command.sfx, start: f };
          }

          for (const channel of CHANNELS) {
            const actual = (combined[f] as readonly ChannelState[])[channel] as ChannelState;
            const holder = latest[channel] ?? null;
            const held =
              holder !== null && f - holder.start < sfxLength(bank, holder.index) ? holder : null;
            let expected: ChannelState;
            let source: string;
            if (held === null) {
              expected = (musicOnly[f] as readonly ChannelState[])[channel] as ChannelState;
              source = "music-only run";
            } else {
              const run = aloneRun(held.index);
              expected = (run[f - held.start] as readonly ChannelState[])[channel] as ChannelState;
              source = `effect ${held.index} alone from frame ${held.start}`;
            }
            const mismatch = audibleMismatch(channel, actual, expected);
            if (mismatch !== null) {
              expect.fail(
                `frame ${f}, channel ${channel}: ${mismatch} differs from the ${source}: ` +
                  `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`,
              );
            }
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

const CHANNELS: readonly Channel[] = [0, 1, 2, 3];

// The folded channel states after each frame of a run from the initial state.
function foldedStates(
  bank: SoundBank,
  log: readonly (readonly AudioCommand[])[],
): (readonly ChannelState[])[] {
  let state = initialAudioState();
  let channels: readonly ChannelState[] = initialChannelStates();
  const out: (readonly ChannelState[])[] = [];
  for (const commands of log) {
    const result = audioStep(state, commands, bank);
    state = result.state;
    channels = applyAudioEvents(channels, result.events);
    out.push(channels);
  }
  return out;
}

// L: the sum of the effect's step frames. It holds frames start to start + L - 1.
function sfxLength(bank: SoundBank, index: number): number {
  const sfx = bank.sfx[index];
  if (sfx === undefined) return 0;
  return sfx.steps.reduce((sum, step) => sum + step.frames, 0);
}

// Audible-state equality: `on` always; while on in both runs, also pitch, volume, and the
// channel's own parameter. Returns the name of the first field that differs, or null.
function audibleMismatch(
  channel: Channel,
  actual: ChannelState,
  expected: ChannelState,
): string | null {
  if (actual.on !== expected.on) return "on";
  if (!actual.on) return null;
  if (actual.pitch !== expected.pitch) return "pitch";
  if (actual.volume !== expected.volume) return "volume";
  if (channel === 0 || channel === 1) {
    if (actual.duty !== expected.duty) return "duty";
  } else if (channel === 2) {
    const same =
      actual.wave.length === expected.wave.length &&
      actual.wave.every((value, i) => value === expected.wave[i]);
    if (!same) return "wave";
  } else if (actual.noiseMode !== expected.noiseMode) {
    return "noiseMode";
  }
  return null;
}
