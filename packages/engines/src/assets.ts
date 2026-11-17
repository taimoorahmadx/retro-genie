// Converts a recipe's asset table to console data: packed tile bytes and a sound bank.
// Index values count within each asset kind, in table order (clarifications.md, task 5.1).
// Spec: game-schema-and-template-system, task 5.1. Requirements 7.12.
import {
  LIMITS,
  type MusicPattern,
  packTile,
  SFX_PRESETS,
  type Sfx,
  type SoundBank,
} from "@retrogenie/console";
import type { ValidRecipe } from "@retrogenie/schema";

export interface ConvertedAssets {
  readonly tileBank: Uint8Array;
  readonly tileIndexById: Record<string, number>;
  readonly soundBank: SoundBank;
  readonly sfxIndexById: Record<string, number>;
  readonly musicIndexById: Record<string, number>;
  // A preset's index in soundBank.sfx, after the recipe's own sfx assets.
  readonly presetIndexById: Record<string, number>;
}

type Asset = ValidRecipe["assets"][number];
type Kind = Asset["kind"];
type AssetOf<K extends Kind> = Extract<Asset, { kind: K }>;

function assetsOfKind<K extends Kind>(recipe: ValidRecipe, kind: K): AssetOf<K>[] {
  return recipe.assets.filter((asset): asset is AssetOf<K> => asset.kind === kind);
}

// Each row is eight characters "0" to "3", one per pixel, left to right.
function pixelsOf(rows: readonly string[]): Uint8Array {
  const size = LIMITS.tileSize;
  const pixels = new Uint8Array(size * size);
  rows.forEach((row, y) => {
    for (let x = 0; x < size; x++) {
      pixels[y * size + x] = row.charCodeAt(x) - 48;
    }
  });
  return pixels;
}

// Copies the console fields only, so the bank holds plain data and never shares arrays with the
// recipe.
function copySfx(asset: AssetOf<"sfx">): Sfx {
  return structuredClone({
    channel: asset.channel,
    instrument: asset.instrument,
    steps: asset.steps,
  }) as Sfx;
}

function copyMusic(asset: AssetOf<"music">): MusicPattern {
  return structuredClone({
    rowFrames: asset.rowFrames,
    rows: asset.rows,
    tracks: asset.tracks,
  }) as MusicPattern;
}

// Distinct preset names in audio slot order. A preset is stored once, however many slots use it.
function distinctPresetIds(recipe: ValidRecipe): string[] {
  const ids: string[] = [];
  for (const slot of recipe.audioSlots) {
    if (slot.preset !== null && !ids.includes(slot.preset)) ids.push(slot.preset);
  }
  return ids;
}

function presetSfx(id: string): Sfx {
  const preset = SFX_PRESETS.find((entry) => entry.id === id);
  // The validator only accepts known preset ids, so a miss means the recipe was not validated.
  if (!preset) throw new Error(`unknown sfx preset "${id}" in a validated recipe`);
  return structuredClone(preset.sfx);
}

export function convertAssets(recipe: ValidRecipe): ConvertedAssets {
  const tiles = assetsOfKind(recipe, "tile");
  const sfxAssets = assetsOfKind(recipe, "sfx");
  const musicAssets = assetsOfKind(recipe, "music");

  const tileBank = new Uint8Array(LIMITS.tileBytes * tiles.length);
  const tileIndexById: Record<string, number> = {};
  tiles.forEach((tile, t) => {
    tileBank.set(packTile(pixelsOf(tile.rows)), LIMITS.tileBytes * t);
    tileIndexById[tile.id] = t;
  });

  const sfxIndexById: Record<string, number> = {};
  sfxAssets.forEach((asset, i) => {
    sfxIndexById[asset.id] = i;
  });
  const musicIndexById: Record<string, number> = {};
  musicAssets.forEach((asset, i) => {
    musicIndexById[asset.id] = i;
  });

  const presetIds = distinctPresetIds(recipe);
  const presetIndexById: Record<string, number> = {};
  presetIds.forEach((id, i) => {
    presetIndexById[id] = sfxAssets.length + i;
  });
  const sfx = [...sfxAssets.map(copySfx), ...presetIds.map(presetSfx)];

  return {
    tileBank,
    tileIndexById,
    soundBank: { sfx, music: musicAssets.map(copyMusic) },
    sfxIndexById,
    musicIndexById,
    presetIndexById,
  };
}
