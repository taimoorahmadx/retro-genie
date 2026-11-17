// Pins the audio output of the frame loop: `play_sound` queues a console command through the audio
// slot table, `stepGame` returns the console's events, and audio never changes anything else.
// Timing is compared through the console's own `audioStep`, so the tests hold whichever frame of
// the step plays the first event.
// Spec: game-schema-and-template-system, task 5.5. Requirements 7.1, 7.7, 12.5.
import {
  type AudioCommand,
  type AudioEvent,
  audioStep,
  initialAudioState,
  SFX_PRESETS,
  type SoundBank,
} from "@retrogenie/console";
import type { ValidRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { build, gameStart, rule } from "./entity-test-kit";
import { renderGame } from "./scene";
import { cloneState, createGame, type GameState, hashGameState } from "./state";
import { stepGame } from "./step";

// ----- fixture -----
// The engine trusts the ValidRecipe brand, so the fixture is cast. Every field follows the schema.
const instrument = (volume: number) => ({
  volume,
  envelope: { dir: 0 as const, period: 0 },
  duty: 0 as const,
  wave: Array.from({ length: 32 }, () => 0),
  noiseMode: 0 as const,
  sweep: { delta: 0, period: 0 },
});
const musicTrack = (cell: number) => ({ instrument: instrument(8), cells: [cell, -1, -2, cell] });

const sounds = [
  {
    id: "blip",
    kind: "sfx",
    channel: 0,
    instrument: instrument(9),
    steps: [
      { pitch: 440, frames: 4 },
      { pitch: -2, frames: 2 },
    ],
  },
  {
    id: "zap",
    kind: "sfx",
    channel: 1,
    instrument: instrument(7),
    steps: [
      { pitch: 330, frames: 3 },
      { pitch: -2, frames: 1 },
    ],
  },
  {
    id: "tune",
    kind: "music",
    rowFrames: 10,
    rows: 4,
    tracks: [musicTrack(60), musicTrack(62), musicTrack(64), musicTrack(65)],
  },
];

const preset = SFX_PRESETS[0];
if (!preset) throw new Error("the console has no sfx presets");

// Audio slots: two sfx assets, a music asset, a preset, and a slot whose asset does not exist.
const audioSlots = [
  { id: "s_blip", asset: "blip", preset: null },
  { id: "s_zap", asset: "zap", preset: null },
  { id: "s_tune", asset: "tune", preset: null },
  { id: "s_preset", asset: null, preset: preset.id },
  { id: "s_missing", asset: "nope", preset: null },
];

const playSound = (slot: string) => ({ type: "play_sound", slot });

function recipeWith(rules: unknown[]): ValidRecipe {
  const base = build({ rules }) as unknown as { assets: unknown[] } & Record<string, unknown>;
  return { ...base, assets: [...base.assets, ...sounds], audioSlots } as unknown as ValidRecipe;
}
const stateWith = (rules: unknown[]): GameState => createGame(recipeWith(rules), 1);
const onStart = (...slots: string[]) => [rule("sound", gameStart, slots.map(playSound))];

// ----- running and expecting -----
function run(
  start: GameState,
  frames: number,
): { states: GameState[]; audio: (readonly AudioEvent[])[] } {
  const states: GameState[] = [];
  const audio: (readonly AudioEvent[])[] = [];
  let state = start;
  for (let i = 0; i < frames; i++) {
    const result = stepGame(state, 0);
    state = result.state;
    states.push(state);
    audio.push(result.audio);
  }
  return { states, audio };
}

// What the console plays for `commands` given on the first frame, frame by frame.
function expectedAudio(
  bank: SoundBank,
  commands: AudioCommand[],
  frames: number,
): (readonly AudioEvent[])[] {
  let audio = initialAudioState();
  const out: (readonly AudioEvent[])[] = [];
  for (let i = 0; i < frames; i++) {
    const result = audioStep(audio, i === 0 ? commands : [], bank);
    audio = result.state;
    out.push(result.events);
  }
  return out;
}

const firstSound = (frames: readonly (readonly AudioEvent[])[]): readonly AudioEvent[] =>
  frames.find((events) => events.length > 0) ?? [];

// Everything but the audio output, for comparing states.
function withoutAudio(state: GameState): Omit<GameState, "def" | "audio" | "audioQueue"> {
  const { def: _def, audio: _audio, audioQueue: _queue, ...rest } = state;
  return rest;
}

// ----- play_sound -----
describe("play_sound and the audio events of stepGame", () => {
  it("plays a recipe sfx through its audio slot", () => {
    const state = stateWith(onStart("s_blip"));
    const actual = run(state, 12).audio;
    const expected = expectedAudio(state.def.soundBank, [{ type: "play_sfx", sfx: 0 }], 12);
    expect(firstSound(actual).length).toBeGreaterThan(0);
    expect(firstSound(actual)).toEqual(firstSound(expected));
    expect(actual.flat()).toEqual(expected.flat());
  });

  it("plays the second sfx asset by its own index", () => {
    const state = stateWith(onStart("s_zap"));
    const actual = run(state, 12).audio;
    const expected = expectedAudio(state.def.soundBank, [{ type: "play_sfx", sfx: 1 }], 12);
    expect(firstSound(actual).length).toBeGreaterThan(0);
    expect(actual.flat()).toEqual(expected.flat());
  });

  it("plays a preset sfx after the recipe's sfx assets", () => {
    const state = stateWith(onStart("s_preset"));
    expect(state.def.soundBank.sfx.length).toBe(3);
    const actual = run(state, 20).audio;
    const expected = expectedAudio(state.def.soundBank, [{ type: "play_sfx", sfx: 2 }], 20);
    expect(firstSound(actual).length).toBeGreaterThan(0);
    expect(actual.flat()).toEqual(expected.flat());
  });

  it("starts a music pattern from a music slot", () => {
    const state = stateWith(onStart("s_tune"));
    const actual = run(state, 30).audio;
    const expected = expectedAudio(state.def.soundBank, [{ type: "play_music", music: 0 }], 30);
    expect(firstSound(actual).length).toBeGreaterThan(0);
    expect(firstSound(actual)).toEqual(firstSound(expected));
  });

  it("returns the events of several sounds in the order the actions ran", () => {
    const oneRule = stateWith(onStart("s_zap", "s_blip"));
    const expected = expectedAudio(
      oneRule.def.soundBank,
      [
        { type: "play_sfx", sfx: 1 },
        { type: "play_sfx", sfx: 0 },
      ],
      12,
    );
    expect(firstSound(run(oneRule, 12).audio).length).toBeGreaterThan(0);
    expect(run(oneRule, 12).audio.flat()).toEqual(expected.flat());

    const twoRules = stateWith([
      rule("first", gameStart, [playSound("s_zap")]),
      rule("second", gameStart, [playSound("s_blip")]),
    ]);
    expect(run(twoRules, 12).audio.flat()).toEqual(expected.flat());
  });

  it("returns no event when the slot is not in the audio slot table", () => {
    const state = stateWith(onStart("ghost_slot"));
    const { audio } = run(state, 12);
    expect(audio.flat()).toEqual([]);
  });

  it("returns no event when the slot names an asset that is not in the bank", () => {
    const state = stateWith(onStart("s_missing"));
    const { audio } = run(state, 12);
    expect(audio.flat()).toEqual([]);
  });

  it("skips a missing sound and still plays the others in the same frame", () => {
    const state = stateWith(onStart("s_missing", "s_blip", "ghost_slot"));
    const expected = expectedAudio(state.def.soundBank, [{ type: "play_sfx", sfx: 0 }], 12);
    expect(run(state, 12).audio.flat()).toEqual(expected.flat());
  });

  it("returns nothing in frames where no sound plays", () => {
    const state = stateWith([]);
    expect(run(state, 5).audio.flat()).toEqual([]);
  });
});

// ----- audio never changes anything else -----
describe("audio does not change the game", () => {
  it("leaves every non-audio field equal whether the sound plays or is missing", () => {
    const playing = run(stateWith(onStart("s_blip")), 10);
    const silent = run(stateWith(onStart("s_missing")), 10);
    playing.states.forEach((state, i) => {
      expect(withoutAudio(state)).toEqual(withoutAudio(silent.states[i] as GameState));
      expect(Array.from(renderGame(state))).toEqual(
        Array.from(renderGame(silent.states[i] as GameState)),
      );
    });
  });

  it("renders equal pictures and steps to equal non-audio fields for two states that differ only in audio", () => {
    const a = stateWith(onStart("s_blip"));
    const b = cloneState(a);
    b.audio = audioStep(
      initialAudioState(),
      [
        { type: "play_sfx", sfx: 1 },
        { type: "play_music", music: 0 },
      ],
      b.def.soundBank,
    ).state;
    b.audioQueue = [{ type: "play_sfx", sfx: 2 }];

    expect(hashGameState(b)).toBe(hashGameState(a));
    expect(Array.from(renderGame(b))).toEqual(Array.from(renderGame(a)));

    let left = a;
    let right = b;
    for (let i = 0; i < 12; i++) {
      left = stepGame(left, i & 0xff).state;
      right = stepGame(right, i & 0xff).state;
      expect(withoutAudio(right)).toEqual(withoutAudio(left));
      expect(hashGameState(right)).toBe(hashGameState(left));
      expect(Array.from(renderGame(right))).toEqual(Array.from(renderGame(left)));
    }
  });

  it("does not change the state it was given when it returns the events", () => {
    const state = stateWith(onStart("s_blip"));
    const before = structuredClone(state);
    stepGame(state, 0);
    expect(state).toEqual(before);
  });
});
