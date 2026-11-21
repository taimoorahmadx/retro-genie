// Test-only helper (not exported from index.ts): rebuilds the library the genie tests used before
// the Wave 1 Asset_Library, from the four frozen legacy seed files in templates/*.json.
// Ids are `<templateId>.<assetOrSlotId>` and every Tag list is empty. It builds a test fixture, not
// a second version of the production builder, so those tests keep their assertions unchanged.
// Spec: arcade-shelf, task 5.1 (design C11, "Genie unit tests").
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type AssetLibrary, createAssetLibrary } from "../asset-library";

export const LEGACY_TEMPLATE_IDS = [
  "cat-pizza-race",
  "crypt-crawler",
  "falling-pumpkins",
  "haunted-forest-runner",
] as const;

interface LegacySeed {
  readonly templateId: string;
  readonly assets: readonly { id: string; kind: string; rows: string[] }[];
  readonly artSlots: readonly { id: string; frames: string[][] }[];
  readonly levels: readonly {
    legend: { ch: string; tile: string }[];
    solidTiles: string[];
  }[];
}

const readSeed = (name: string): LegacySeed =>
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL(`../../../../templates/${name}.json`, import.meta.url)),
      "utf8",
    ),
  );

export function legacyLibrary(): AssetLibrary {
  const tiles = new Map<string, string[]>();
  const sprites = new Map<string, { size: 8 | 16; tags: string[]; frames: string[][] }>();
  const levelSolid = new Map<string, boolean>();
  for (const name of LEGACY_TEMPLATE_IDS) {
    const seed = readSeed(name);
    for (const asset of seed.assets) {
      if (asset.kind === "tile") tiles.set(`${seed.templateId}.${asset.id}`, asset.rows);
    }
    for (const slot of seed.artSlots) {
      const frames = slot.frames.map((frame) => frame.map((tile) => `${seed.templateId}.${tile}`));
      const tilesPerFrame = slot.frames[0]?.length ?? 0;
      sprites.set(`${seed.templateId}.${slot.id}`, {
        size: tilesPerFrame === 4 ? 16 : 8,
        tags: [],
        frames,
      });
    }
    for (const level of seed.levels) {
      for (const entry of level.legend) {
        const id = `${seed.templateId}.${entry.tile}`;
        levelSolid.set(id, (levelSolid.get(id) ?? false) || level.solidTiles.includes(entry.tile));
      }
    }
  }
  const sortedIds = (ids: Iterable<string>): string[] => [...ids].sort();
  return createAssetLibrary({
    tiles: Object.fromEntries(sortedIds(tiles.keys()).map((id) => [id, tiles.get(id)])),
    tileOrder: sortedIds(tiles.keys()),
    sprites: Object.fromEntries(sortedIds(sprites.keys()).map((id) => [id, sprites.get(id)])),
    levelTiles: sortedIds(levelSolid.keys()).map((id) => ({
      id,
      solid: levelSolid.get(id) ?? false,
      tags: [],
    })),
  });
}
