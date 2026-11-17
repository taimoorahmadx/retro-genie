// Pins the asset converter: tiles packed into one bank, sounds in the console format, and the
// index tables. Index values count within each asset kind, in table order (clarifications.md).
// Spec: game-schema-and-template-system, task 5.1. Requirements 7.1, 7.2.
import { packTile, SFX_PRESETS, unpackTile } from "@retrogenie/console";
import { deepFreeze, PALETTE_IDS, type ValidRecipe } from "@retrogenie/schema";
import { arbRecipe } from "@retrogenie/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { convertAssets } from "./assets";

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

type Asset = ValidRecipe["assets"][number];
type TileAsset = Extract<Asset, { kind: "tile" }>;
type SfxAsset = Extract<Asset, { kind: "sfx" }>;
type MusicAsset = Extract<Asset, { kind: "music" }>;

const tilesOf = (r: ValidRecipe): TileAsset[] =>
  r.assets.filter((a): a is TileAsset => a.kind === "tile");
const sfxOf = (r: ValidRecipe): SfxAsset[] =>
  r.assets.filter((a): a is SfxAsset => a.kind === "sfx");
const musicOf = (r: ValidRecipe): MusicAsset[] =>
  r.assets.filter((a): a is MusicAsset => a.kind === "music");
const pixelsOf = (tile: TileAsset): Uint8Array => Uint8Array.from(tile.rows.join(""), Number);
const presetSfx = (presetId: string) => {
  const found = SFX_PRESETS.find((p) => p.id === presetId);
  if (!found) throw new Error(`no preset ${presetId}`);
  return found.sfx;
};
const asSfx = (a: SfxAsset) => ({ channel: a.channel, instrument: a.instrument, steps: a.steps });
const asMusic = (a: MusicAsset) => ({ rowFrames: a.rowFrames, rows: a.rows, tracks: a.tracks });

describe("convertAssets: tiles", () => {
  it("packs every tile asset at byte 16 * index, in asset order", () => {
    const recipe = asValid(makeRaw());
    const out = convertAssets(recipe);
    const tiles = tilesOf(recipe);
    expect(out.tileBank).toBeInstanceOf(Uint8Array);
    expect(out.tileBank.length).toBe(16 * tiles.length);
    tiles.forEach((tile, t) => {
      const pixels = pixelsOf(tile);
      expect(out.tileBank.slice(16 * t, 16 * t + 16)).toEqual(packTile(pixels));
      expect(unpackTile(out.tileBank, 16 * t)).toEqual(pixels);
    });
  });

  it("maps tile ids to their position among the tiles only", () => {
    const out = convertAssets(asValid(makeRaw()));
    expect(out.tileIndexById).toEqual({ floor: 0, blob: 1, gem: 2 });
  });
});

describe("convertAssets: sounds", () => {
  it("lists recipe sfx assets first, then each distinct preset in audio slot order", () => {
    const recipe = asValid(makeRaw());
    const out = convertAssets(recipe);
    const [blip, zap] = sfxOf(recipe);
    if (!blip || !zap) throw new Error("fixture needs two sfx assets");
    expect(out.soundBank.sfx).toStrictEqual([
      asSfx(blip),
      asSfx(zap),
      presetSfx("laser"),
      presetSfx("hit"),
    ]);
  });

  it("holds only the recipe sfx assets when no audio slot names a preset", () => {
    const raw = makeRaw();
    raw.audioSlots = raw.audioSlots.filter((slot) => slot.preset === null);
    const recipe = asValid(raw);
    expect(convertAssets(recipe).soundBank.sfx).toStrictEqual(sfxOf(recipe).map(asSfx));
  });

  it("lists the music assets in order, with only the console fields", () => {
    const recipe = asValid(makeRaw());
    expect(convertAssets(recipe).soundBank.music).toStrictEqual(musicOf(recipe).map(asMusic));
  });

  it("strips id and kind from every sound", () => {
    const { soundBank } = convertAssets(asValid(makeRaw()));
    for (const sfx of soundBank.sfx) {
      expect(Object.keys(sfx).sort()).toEqual(["channel", "instrument", "steps"]);
    }
    for (const music of soundBank.music) {
      expect(Object.keys(music).sort()).toEqual(["rowFrames", "rows", "tracks"]);
    }
  });

  it("indexes sfx and music assets within their own kind, and leaves presets out", () => {
    const out = convertAssets(asValid(makeRaw()));
    expect(out.sfxIndexById).toEqual({ blip: 0, zap: 1 });
    expect(out.musicIndexById).toEqual({ tune: 0, dirge: 1 });
  });
});

describe("convertAssets: purity", () => {
  it("does not modify a deeply frozen recipe", () => {
    const recipe = deepFreeze(asValid(makeRaw()));
    const before = structuredClone(recipe);
    expect(() => convertAssets(recipe)).not.toThrow();
    expect(recipe).toEqual(before);
  });

  it("gives equal output for equal recipes", () => {
    const a = convertAssets(asValid(makeRaw()));
    const b = convertAssets(asValid(makeRaw()));
    expect(a).toEqual(b);
  });
});

describe("convertAssets: any valid recipe", () => {
  it("keeps tile bytes, index tables, and bank sizes consistent with the recipe", () => {
    fc.assert(
      fc.property(arbRecipe, (recipe) => {
        const out = convertAssets(recipe);
        const tiles = tilesOf(recipe);
        const sfx = sfxOf(recipe);
        const music = musicOf(recipe);
        expect(out.tileBank).toBeInstanceOf(Uint8Array);
        expect(out.tileBank.length).toBe(16 * tiles.length);
        tiles.forEach((tile, t) => {
          expect(out.tileIndexById[tile.id]).toBe(t);
          expect(unpackTile(out.tileBank, 16 * t)).toEqual(pixelsOf(tile));
        });
        sfx.forEach((asset, i) => {
          expect(out.sfxIndexById[asset.id]).toBe(i);
          expect(out.soundBank.sfx[i]).toStrictEqual(asSfx(asset));
        });
        music.forEach((asset, i) => {
          expect(out.musicIndexById[asset.id]).toBe(i);
          expect(out.soundBank.music[i]).toStrictEqual(asMusic(asset));
        });
        const presets = new Set<string>();
        for (const slot of recipe.audioSlots) {
          if (slot.preset !== null) presets.add(slot.preset);
        }
        expect(out.soundBank.sfx.length).toBe(sfx.length + presets.size);
        expect(out.soundBank.music.length).toBe(music.length);
      }),
      { numRuns: 50 },
    );
  });
});
