// Pins the game state: createGame, the input-only stepGame, the renderGame size, and the hash.
// The hash is opaque, so tests assert equality and inequality only. HASH_VERSION and the engine
// version word are internal and never pinned (clarifications.md).
// Spec: game-schema-and-template-system, task 5.1. Requirements 7.3, 7.4, 7.5, 7.6, 7.7, 7.12, 7.13.
import { BUTTON, createFramebuffer, toSimMask } from "@retrogenie/console";
import { deepFreeze, PALETTE_IDS, type ValidRecipe } from "@retrogenie/schema";
import { arbRecipe } from "@retrogenie/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { renderGame } from "./scene";
import { createGame, type GameState, hashGameState } from "./state";
import { stepGame } from "./step";

// ----- fixture: one hand-written recipe in the valid shape -----
// The engine trusts the ValidRecipe brand, so the fixture is cast. Every field follows the schema.
const tileRows = (shade: string): string[] => Array.from({ length: 8 }, () => shade.repeat(8));
const instrument = (volume: number) => ({
  volume,
  envelope: { dir: 0 as const, period: 0 },
  duty: 0 as const,
  wave: Array.from({ length: 32 }, () => 0),
  noiseMode: 0 as const,
  sweep: { delta: 0, period: 0 },
});
const musicTrack = (cell: number) => ({ instrument: instrument(8), cells: [cell, -1, -2, cell] });
function makeRaw() {
  return {
    schemaVersion: 1,
    engine: "arcade",
    engineVersion: 1,
    templateId: "test-recipe",
    title: "TEST GAME",
    world: { gravity: 32, wrap: false },
    player: {
      control: "platform",
      abilities: ["jump"],
      health: 3,
      size: 8,
      artSlot: "blob_art",
      walkSpeed: 256,
      runSpeed: 384,
      jumpStrength: 768,
      flapStrength: 512,
      dashSpeed: 768,
      dashFrames: 8,
      projectileSpeed: 512,
      projectileDef: null,
    },
    counters: [
      { id: "score", label: "SCORE", start: 0, max: 999 },
      { id: "lives", label: "LIVES", start: 3, max: 9 },
    ],
    entityDefs: [
      {
        id: "ghost_enemy",
        kind: "enemy",
        role: "hazard",
        size: 8,
        artSlot: "blob_art",
        gravity: false,
        health: 1,
        damage: 1,
        reward: null,
        behaviors: [{ type: "patrol", axis: "x", speed: 128, ledgeTurn: false }],
      },
      {
        id: "gem_coin",
        kind: "coin",
        role: "collectible",
        size: 8,
        artSlot: "gem_art",
        gravity: false,
        health: 1,
        damage: 0,
        reward: { counter: "score", amount: 10 },
        behaviors: [],
      },
    ],
    rules: [
      {
        id: "start_flags",
        trigger: { type: "game_start" },
        condition: null,
        actions: [
          { type: "set_flag", flag: "zeta_flag", value: true },
          { type: "set_flag", flag: "a_flag", value: true },
          { type: "set_flag", flag: "flag_10", value: false },
        ],
      },
      {
        id: "grab_flags",
        trigger: {
          type: "touch",
          a: { match: "player" },
          b: { match: "def", def: "gem_coin" },
        },
        condition: { type: "flag_is", flag: "a_flag", value: true },
        actions: [
          { type: "set_flag", flag: "ab_flag", value: true },
          { type: "set_flag", flag: "flag_9", value: true },
          { type: "set_flag", flag: "a_flag", value: false },
        ],
      },
    ],
    winGoals: [{ type: "collect_all", kind: "coin" }],
    loseGoals: [{ type: "health_zero" }],
    levels: [
      {
        id: "level_one",
        width: 8,
        height: 4,
        legend: [{ ch: ".", tile: "floor" }],
        rows: ["........", "........", "........", "........"],
        solidTiles: [],
        start: { x: 1, y: 1 },
        areas: [{ id: "exit_zone", x: 6, y: 1, w: 2, h: 2 }],
        placements: [{ id: "coin_one", def: "gem_coin", x: 3, y: 1 }],
        spawners: [
          {
            id: "spawn_one",
            def: "ghost_enemy",
            startFrames: 0,
            everyFrames: 60,
            x: 6,
            y: 0,
            spreadX: 0,
            maxAlive: 2,
          },
        ],
      },
    ],
    assets: [
      { id: "floor", kind: "tile", rows: tileRows("1") },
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
        id: "blob",
        kind: "tile",
        rows: [
          "01230123",
          "12301230",
          "23012301",
          "30123012",
          "01230123",
          "12301230",
          "23012301",
          "30123012",
        ],
      },
      {
        id: "tune",
        kind: "music",
        rowFrames: 10,
        rows: 4,
        tracks: [musicTrack(60), musicTrack(62), musicTrack(64), musicTrack(65)],
      },
      {
        id: "zap",
        kind: "sfx",
        channel: 1,
        instrument: instrument(5),
        steps: [{ pitch: 880, frames: 3 }],
      },
      {
        id: "gem",
        kind: "tile",
        rows: [
          "33333333",
          "30000003",
          "30222203",
          "30211203",
          "30211203",
          "30222203",
          "30000003",
          "33333333",
        ],
      },
      {
        id: "dirge",
        kind: "music",
        rowFrames: 12,
        rows: 4,
        tracks: [musicTrack(48), musicTrack(50), musicTrack(52), musicTrack(53)],
      },
    ],
    artSlots: [
      { id: "blob_art", frames: [["blob"]] },
      { id: "gem_art", frames: [["gem"], ["blob"]] },
    ],
    audioSlots: [
      { id: "blip_slot", asset: "blip", preset: null },
      { id: "laser_slot", asset: null, preset: "laser" },
      { id: "tune_slot", asset: "tune", preset: null },
      { id: "hit_slot", asset: null, preset: "hit" },
      { id: "laser_again", asset: null, preset: "laser" },
      { id: "zap_slot", asset: "zap", preset: null },
    ],
    skin: { palette: PALETTE_IDS[0], labelStyle: "plain_cart" },
    startingItems: [] as string[],
  };
}
type Raw = ReturnType<typeof makeRaw>;
const asValid = (raw: Raw): ValidRecipe => raw as unknown as ValidRecipe;

const isU32 = (n: number): boolean => Number.isInteger(n) && n >= 0 && n <= 4_294_967_295;
const fresh = (seed = 1): GameState => createGame(asValid(makeRaw()), seed);

// A copy whose rules never fire and whose levels place no entities within the frames these tests
// step, so the input-only contract of the frame loop can be checked without rule or entity effects.
const QUIET_TRIGGER = { type: "timer", frames: 1000, repeat: false } as const;
const quietRaw = (): Raw => {
  const raw = makeRaw();
  return {
    ...raw,
    rules: raw.rules.map((r) => ({ ...r, trigger: QUIET_TRIGGER })),
    levels: raw.levels.map((level) => ({ ...level, placements: [] })),
  } as Raw;
};
const quietFresh = (seed = 1): GameState => createGame(asValid(quietRaw()), seed);

describe("createGame: initial state", () => {
  it("starts every frame field and both button masks at 0", () => {
    const state = fresh();
    expect(state.frame).toBe(0);
    expect(state.levelIndex).toBe(0);
    expect(state.levelFrame).toBe(0);
    expect(state.prevButtons).toBe(0);
    expect(state.buttons).toBe(0);
  });

  it("copies counter starts, player health, and world gravity from the recipe", () => {
    const raw = makeRaw();
    raw.player.health = 5;
    raw.world.gravity = 48;
    const state = createGame(asValid(raw), 1);
    expect(state.counters).toEqual([0, 3]);
    expect(state.playerHealth).toBe(5);
    expect(state.gravity).toBe(48);
  });

  it("starts with every flag off, one byte per flag name", () => {
    const state = fresh();
    expect(state.flags).toBeInstanceOf(Uint8Array);
    expect(state.flags.length).toBe(state.def.flagNames.length);
    expect(state.flags.length).toBeGreaterThan(0);
    expect(state.flags.every((byte) => byte === 0)).toBe(true);
  });

  it("starts with an empty audio queue", () => {
    expect(fresh().audioQueue).toEqual([]);
  });
});

describe("createGame: level placements", () => {
  it("creates one entity per placement of the first level, at its tile position", () => {
    const state = fresh();
    expect(state.entities).toHaveLength(1);
    const coin = state.entities[0];
    expect(coin?.index).toBe(0);
    expect(coin?.x).toBe(3 * 8 * 256);
    expect(coin?.y).toBe(1 * 8 * 256);
    expect(coin?.hp).toBe(state.def.entityDefs[coin?.def ?? 0]?.health);
    expect(state.nextIndex).toBe(1);
  });
});
describe("createGame: seed reduction", () => {
  it.each([
    [0, 0],
    [12345, 12345],
    [-1, 4_294_967_295],
    [4_294_967_295, 4_294_967_295],
    [4_294_967_301, 5],
    [7.9, 7],
    [Number.NaN, 0],
    [Number.POSITIVE_INFINITY, 0],
    [Number.NEGATIVE_INFINITY, 0],
  ])("stores seed %s as rng %s", (seed, rng) => {
    expect(fresh(seed).rng).toBe(rng);
  });

  it("hashes -1 and 4294967295 equal", () => {
    expect(hashGameState(fresh(-1))).toBe(hashGameState(fresh(4_294_967_295)));
  });

  it("hashes NaN and Infinity equal to 0", () => {
    const zero = hashGameState(fresh(0));
    expect(hashGameState(fresh(Number.NaN))).toBe(zero);
    expect(hashGameState(fresh(Number.POSITIVE_INFINITY))).toBe(zero);
  });

  it("hashes different seeds differently", () => {
    expect(hashGameState(fresh(1))).not.toBe(hashGameState(fresh(2)));
  });
});

describe("hashGameState", () => {
  it("is an unsigned 32-bit integer", () => {
    expect(isU32(hashGameState(fresh()))).toBe(true);
  });

  it("is equal for equal states built separately", () => {
    expect(hashGameState(fresh(9))).toBe(hashGameState(fresh(9)));
  });

  it("survives structuredClone, before and after stepping", () => {
    const state = fresh(3);
    expect(hashGameState(structuredClone(state))).toBe(hashGameState(state));
    const stepped = stepGame(stepGame(state, BUTTON.right).state, BUTTON.a).state;
    expect(hashGameState(structuredClone(stepped))).toBe(hashGameState(stepped));
  });

  it("ignores audioQueue", () => {
    const state = fresh();
    const clone = structuredClone(state);
    clone.audioQueue.push({ type: "silence" });
    expect(hashGameState(clone)).toBe(hashGameState(state));
  });

  const mutations: ReadonlyArray<readonly [string, (s: GameState) => void]> = [
    [
      "frame",
      (s) => {
        s.frame += 1;
      },
    ],
    [
      "levelIndex",
      (s) => {
        s.levelIndex += 1;
      },
    ],
    [
      "levelFrame",
      (s) => {
        s.levelFrame += 1;
      },
    ],
    [
      "rng",
      (s) => {
        s.rng = (s.rng + 1) >>> 0;
      },
    ],
    [
      "prevButtons",
      (s) => {
        s.prevButtons ^= BUTTON.a;
      },
    ],
    [
      "a counter",
      (s) => {
        s.counters[0] = (s.counters[0] ?? 0) + 1;
      },
    ],
    [
      "playerHealth",
      (s) => {
        s.playerHealth += 1;
      },
    ],
    [
      "gravity",
      (s) => {
        s.gravity += 1;
      },
    ],
    [
      "a flag",
      (s) => {
        s.flags[0] = 1;
      },
    ],
  ];
  it.each(mutations)("changes when %s changes", (_name, mutate) => {
    const state = fresh();
    const clone = structuredClone(state);
    mutate(clone);
    expect(hashGameState(clone)).not.toBe(hashGameState(state));
  });

  it("changes with the recipe, even at the same seed", () => {
    const raw = makeRaw();
    raw.player.walkSpeed = 300;
    expect(hashGameState(createGame(asValid(raw), 1))).not.toBe(hashGameState(fresh(1)));
  });
});

describe("stepGame: the input phase", () => {
  it("returns the next state and no audio", () => {
    const result = stepGame(fresh(), BUTTON.right);
    expect(result.audio).toEqual([]);
    expect(Object.keys(result).sort()).toEqual(["audio", "state"]);
  });

  it("advances frame and levelFrame, shifts the masks, and leaves the rest equal", () => {
    const before = quietFresh(4);
    const { state } = stepGame(before, BUTTON.left | BUTTON.b);
    expect(state.frame).toBe(1);
    expect(state.levelFrame).toBe(1);
    expect(state.prevButtons).toBe(0);
    expect(state.buttons).toBe(BUTTON.left | BUTTON.b);
    // The player body (x, y, vx, vy, facing, and the movement timers) moves since task 5.3.
    // Every other field must still equal the state before the step.
    const { player: _afterPlayer, ...afterRest } = state;
    const { player: _beforePlayer, ...beforeRest } = before;
    expect(afterRest).toEqual({
      ...beforeRest,
      frame: 1,
      levelFrame: 1,
      prevButtons: 0,
      buttons: BUTTON.left | BUTTON.b,
    });
  });

  it("moves buttons to prevButtons on the next step", () => {
    const first = stepGame(fresh(), BUTTON.a).state;
    const second = stepGame(first, BUTTON.b).state;
    expect(second.prevButtons).toBe(BUTTON.a);
    expect(second.buttons).toBe(BUTTON.b);
    expect(second.frame).toBe(2);
    expect(second.levelFrame).toBe(2);
  });

  it("never lets the host-reserved Start button into the state", () => {
    const { state } = stepGame(fresh(), BUTTON.start | BUTTON.a);
    expect(state.buttons).toBe(BUTTON.a);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, 0x1ff, 3.7, 0xff])(
    "reduces mask %s with toSimMask",
    (mask) => {
      expect(stepGame(fresh(), mask).state.buttons).toBe(toSimMask(mask));
    },
  );

  it("does not change the counters, health, gravity, flags, or rng in this task", () => {
    let state = quietFresh(8);
    for (let i = 0; i < 10; i++) {
      state = stepGame(state, BUTTON.right | BUTTON.a).state;
    }
    const start = quietFresh(8);
    expect(state.counters).toEqual(start.counters);
    expect(state.playerHealth).toBe(start.playerHealth);
    expect(state.gravity).toBe(start.gravity);
    expect(state.flags).toEqual(start.flags);
    expect(state.rng).toBe(start.rng);
    expect(state.frame).toBe(10);
    expect(state.levelFrame).toBe(10);
  });

  it("leaves its input state unchanged", () => {
    const before = fresh();
    const snapshot = structuredClone(before);
    const { state } = stepGame(before, BUTTON.right);
    expect(state).not.toBe(before);
    expect(before).toEqual(snapshot);
    expect(hashGameState(before)).toBe(hashGameState(snapshot));
  });

  it("gives the new state its own copy of the dynamic arrays", () => {
    const before = fresh();
    const { state } = stepGame(before, 0);
    state.counters[0] = 99;
    state.flags[0] = 1;
    expect(before.counters[0]).toBe(0);
    expect(before.flags[0]).toBe(0);
  });

  it("is deterministic: the same seed and inputs give the same hash at every frame", () => {
    const inputs = [0, BUTTON.right, BUTTON.right | BUTTON.a, BUTTON.a, 0, BUTTON.left];
    let a = fresh(21);
    let b = fresh(21);
    for (const mask of inputs) {
      a = stepGame(a, mask).state;
      b = stepGame(b, mask).state;
      expect(hashGameState(a)).toBe(hashGameState(b));
    }
    expect(hashGameState(a)).not.toBe(hashGameState(fresh(21)));
  });
});

describe("renderGame: framebuffer", () => {
  it("returns 23040 pixels", () => {
    const frame = renderGame(fresh());
    expect(frame.length).toBe(23_040);
    expect(frame.length).toBe(createFramebuffer().length);
  });

  it("still returns 23040 pixels after stepping, and does not change the state", () => {
    const state = stepGame(fresh(), BUTTON.right).state;
    const before = hashGameState(state);
    expect(renderGame(state).length).toBe(23_040);
    expect(hashGameState(state)).toBe(before);
  });
});

describe("no function modifies its arguments", () => {
  it("accepts a deeply frozen recipe through create, step, render, and hash", () => {
    const recipe = deepFreeze(asValid(makeRaw()));
    const snapshot = structuredClone(recipe);
    expect(() => {
      const state = createGame(recipe, 5);
      const next = stepGame(state, BUTTON.a).state;
      renderGame(next);
      hashGameState(next);
    }).not.toThrow();
    expect(recipe).toEqual(snapshot);
  });
});

describe("any valid recipe", () => {
  it("starts from its counter starts and steps with frame counters only", () => {
    fc.assert(
      fc.property(
        arbRecipe,
        fc.integer({ min: -2_147_483_648, max: 4_294_967_296 }),
        (generated, seed) => {
          const recipe = {
            ...generated,
            rules: generated.rules.map((r) => ({ ...r, trigger: QUIET_TRIGGER })),
            levels: generated.levels.map((level) => ({ ...level, placements: [] })),
          } as unknown as ValidRecipe;
          const state = createGame(recipe, seed);
          expect(state.counters).toEqual(recipe.counters.map((c) => c.start));
          expect(state.playerHealth).toBe(recipe.player.health);
          expect(state.gravity).toBe(recipe.world.gravity);
          expect(state.rng).toBe(seed >>> 0);
          expect(state.flags.length).toBe(state.def.flagNames.length);
          expect(isU32(hashGameState(state))).toBe(true);
          const next = stepGame(state, BUTTON.a).state;
          expect(next.frame).toBe(1);
          expect(next.counters).toEqual(state.counters);
          expect(hashGameState(structuredClone(next))).toBe(hashGameState(next));
        },
      ),
      { numRuns: 30 },
    );
  });
});
