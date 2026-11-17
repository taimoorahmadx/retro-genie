import { z } from "zod";
// Spec: ai-edit-pipeline, task 1.4. Requirements 3.5 to 3.7 (design C4, "Asset_Library").
// The library holds the tiles and sprites of the seed games, so the model can name ids instead of
// writing pixel rows. The raw JSON is built by scripts/build-generated.ts and committed.

export interface LibrarySprite {
  readonly size: 8 | 16;
  // Each frame lists library tile ids, one per 8 x 8 tile of the frame.
  readonly frames: readonly (readonly string[])[];
}

export interface LevelTileEntry {
  readonly id: string;
  readonly solid: boolean;
}

export interface AssetLibrary {
  // Library tile id to 8 rows of shade digits.
  readonly tiles: ReadonlyMap<string, readonly string[]>;
  // Sorted tile ids. Index n becomes the recipe asset id "t" plus the 3-digit n.
  readonly tileOrder: readonly string[];
  readonly sprites: ReadonlyMap<string, LibrarySprite>;
  // Tiles a seed level legend uses, with whether any level of that seed makes them solid.
  readonly levelTiles: readonly LevelTileEntry[];
}

const rawLibrarySchema = z.strictObject({
  tiles: z.record(z.string(), z.array(z.string())),
  tileOrder: z.array(z.string()),
  sprites: z.record(
    z.string(),
    z.strictObject({
      size: z.union([z.literal(8), z.literal(16)]),
      frames: z.array(z.array(z.string())),
    }),
  ),
  levelTiles: z.array(z.strictObject({ id: z.string(), solid: z.boolean() })),
});

// Maps, not plain objects, so a hostile "__proto__" key stays an ordinary entry.
export function createAssetLibrary(raw: unknown): AssetLibrary {
  const parsed = rawLibrarySchema.parse(raw);
  const tiles = new Map<string, readonly string[]>();
  for (const [id, rows] of Object.entries(parsed.tiles)) tiles.set(id, rows);
  const sprites = new Map<string, LibrarySprite>();
  for (const [id, sprite] of Object.entries(parsed.sprites)) {
    sprites.set(id, { size: sprite.size, frames: sprite.frames });
  }
  return {
    tiles,
    tileOrder: [...parsed.tileOrder],
    sprites,
    levelTiles: parsed.levelTiles.map((entry) => ({ id: entry.id, solid: entry.solid })),
  };
}

// One line per entry, so the model can pick ids from the menu. Used only at level 3.
export function libraryMenu(library: AssetLibrary): string {
  const lines: string[] = [];
  for (const [id, sprite] of library.sprites) lines.push(`${id} sprite ${sprite.size}`);
  for (const entry of library.levelTiles) {
    lines.push(`${entry.id} tile${entry.solid ? " solid" : ""}`);
  }
  return lines.join("\n");
}
