// Pins compileRecipe: an immutable CompiledGame whose readable fields are the tile bank, the
// sound bank, the sorted flag table, the definition hash, and the engine version. Every other
// table is internal and not read here (clarifications.md).
// Spec: game-schema-and-template-system, task 5.1. Requirements 7.1, 7.2, 7.3.
import { deepFreeze, PALETTE_IDS, type ValidRecipe } from "@retrogenie/schema";
import { arbRecipe } from "@retrogenie/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { convertAssets } from "./assets";
import { compileRecipe } from "./compile";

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
function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

describe("compileRecipe: the compiled game", () => {
  it("is frozen, and so is its flag table", () => {
    const def = compileRecipe(asValid(makeRaw()));
    expect(Object.isFrozen(def)).toBe(true);
    expect(Object.isFrozen(def.flagNames)).toBe(true);
  });

  it("takes its tile bank and sound bank from convertAssets", () => {
    const recipe = asValid(makeRaw());
    const def = compileRecipe(recipe);
    const assets = convertAssets(recipe);
    expect(def.tileBank).toEqual(assets.tileBank);
    expect(def.soundBank).toEqual(assets.soundBank);
  });

  it("carries the recipe's engine version", () => {
    expect(compileRecipe(asValid(makeRaw())).engineVersion).toBe(1);
  });
});

describe("compileRecipe: flag table", () => {
  it("lists each flag name once, sorted by code unit", () => {
    const def = compileRecipe(asValid(makeRaw()));
    expect(def.flagNames).toEqual(["a_flag", "ab_flag", "flag_10", "flag_9", "zeta_flag"]);
  });

  it("is empty for a recipe that sets no flag", () => {
    const raw = makeRaw();
    raw.rules = [];
    const def = compileRecipe(asValid(raw));
    expect(def.flagNames).toEqual([]);
    expect(Object.isFrozen(def.flagNames)).toBe(true);
  });
});

describe("compileRecipe: definition hash", () => {
  it("is an unsigned 32-bit integer", () => {
    expect(isU32(compileRecipe(asValid(makeRaw())).defHash)).toBe(true);
  });

  it("is equal for equal recipes compiled separately", () => {
    const a = compileRecipe(asValid(makeRaw()));
    const b = compileRecipe(asValid(makeRaw()));
    expect(a.defHash).toBe(b.defHash);
  });

  it("changes when a player value changes", () => {
    const raw = makeRaw();
    raw.player.walkSpeed = 300;
    expect(compileRecipe(asValid(raw)).defHash).not.toBe(compileRecipe(asValid(makeRaw())).defHash);
  });

  it("changes when a tile changes", () => {
    const raw = makeRaw();
    raw.assets[0] = { id: "floor", kind: "tile", rows: tileRows("2") };
    expect(compileRecipe(asValid(raw)).defHash).not.toBe(compileRecipe(asValid(makeRaw())).defHash);
  });

  it("changes when a rule changes", () => {
    const raw = makeRaw();
    const first = raw.rules[0];
    if (!first) throw new Error("fixture: first rule");
    first.actions = first.actions.slice(0, 2);
    expect(compileRecipe(asValid(raw)).defHash).not.toBe(compileRecipe(asValid(makeRaw())).defHash);
  });
});

describe("compileRecipe: purity", () => {
  it("does not modify a deeply frozen recipe", () => {
    const recipe = deepFreeze(asValid(makeRaw()));
    const before = structuredClone(recipe);
    expect(() => compileRecipe(recipe)).not.toThrow();
    expect(recipe).toEqual(before);
  });
});

describe("compileRecipe: any valid recipe", () => {
  it("returns a frozen game with a u32 hash and a sorted, distinct flag table", () => {
    fc.assert(
      fc.property(arbRecipe, (recipe) => {
        const def = compileRecipe(recipe);
        expect(Object.isFrozen(def)).toBe(true);
        expect(Object.isFrozen(def.flagNames)).toBe(true);
        expect(isU32(def.defHash)).toBe(true);
        expect(def.engineVersion).toBe(recipe.engineVersion);
        expect([...def.flagNames]).toEqual([...new Set(def.flagNames)].sort(byCodeUnit));
        expect(compileRecipe(recipe).defHash).toBe(def.defHash);
      }),
      { numRuns: 50 },
    );
  });
});
