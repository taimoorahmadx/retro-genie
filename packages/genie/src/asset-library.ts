import { z } from "zod";
// Spec: ai-edit-pipeline, task 1.4. Requirements 3.5 to 3.7 (design C4, "Asset_Library").
// Spec: arcade-shelf, task 2.1. Requirement 10.6 (design C4, runtime side): Tags on sprites and
// level tiles, and the menu line format that carries them.
// The library holds the tiles and sprites of the seed games, so the model can name ids instead of
// writing pixel rows. The raw JSON is built by scripts/build-generated.ts and committed.
// What a sprite is good for. An empty list means "any role" (the sprites drawn before roles existed).
export const SPRITE_ROLES = ["hero", "enemy", "pickup", "projectile", "prop"] as const;
export type SpriteRole = (typeof SPRITE_ROLES)[number];
// What a tile of a tileset does in a level (D-111, phase 3). A genre finds a setting's tile for a
// role to reskin its base level.
export const TILE_ROLES = ["sky", "ground", "platform", "wall", "deco", "hazard"] as const;
export type TileRole = (typeof TILE_ROLES)[number];
export interface LibrarySprite {
  readonly size: 8 | 16;
  // What the sprite shows, for the genie's lines: "frog". Defaults to the id after the dot.
  readonly label: string;
  readonly roles: readonly SpriteRole[];
  readonly tags: readonly string[];
  // Each frame lists library tile ids, one per 8 x 8 tile of the frame.
  readonly frames: readonly (readonly string[])[];
}
export interface LevelTileEntry {
  readonly id: string;
  readonly role?: TileRole;
  readonly solid: boolean;
  readonly tags: readonly string[];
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
// Tags default to an empty list, so libraries written before Tags existed still parse.
const rawTags = z.array(z.string()).default([]);
// Zod's record parsing drops a "__proto__" key, so the two keyed maps are read as entry lists.
const entriesOf = (value: unknown): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.entries(value)
    : value;
const rawLibrarySchema = z.strictObject({
  tiles: z.preprocess(entriesOf, z.array(z.tuple([z.string(), z.array(z.string())]))),
  tileOrder: z.array(z.string()),
  sprites: z.preprocess(
    entriesOf,
    z.array(
      z.tuple([
        z.string(),
        z.strictObject({
          size: z.union([z.literal(8), z.literal(16)]),
          label: z.string().optional(),
          roles: z.array(z.enum(SPRITE_ROLES)).default([]),
          tags: rawTags,
          frames: z.array(z.array(z.string())),
        }),
      ]),
    ),
  ),
  levelTiles: z.array(
    z.strictObject({
      id: z.string(),
      role: z.enum(TILE_ROLES).optional(),
      solid: z.boolean(),
      tags: rawTags,
    }),
  ),
});
// "hero.pumpkin_kid" is "pumpkin kid".
export function defaultLabel(id: string): string {
  const dot = id.indexOf(".");
  return (dot < 0 ? id : id.slice(dot + 1)).replace(/_/g, " ");
}
// The ids of a tileset's tiles that have the role, sorted. A tileset is the part of a tile id
// before the dot ("lava.ground" is in "lava").
export function tilesForRole(
  library: AssetLibrary,
  tilesetId: string,
  role: TileRole,
): readonly string[] {
  const prefix = `${tilesetId}.`;
  return library.levelTiles
    .filter((entry) => entry.role === role && entry.id.startsWith(prefix))
    .map((entry) => entry.id)
    .sort(compareText);
}
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
// Maps, not plain objects, so a hostile "__proto__" key stays an ordinary entry.
export function createAssetLibrary(raw: unknown): AssetLibrary {
  const parsed = rawLibrarySchema.parse(raw);
  const tiles = new Map<string, readonly string[]>();
  for (const [id, rows] of parsed.tiles) tiles.set(id, rows);
  const sprites = new Map<string, LibrarySprite>();
  for (const [id, sprite] of parsed.sprites) {
    sprites.set(id, {
      size: sprite.size,
      label: sprite.label ?? defaultLabel(id),
      roles: sprite.roles,
      tags: sprite.tags,
      frames: sprite.frames,
    });
  }
  return {
    tiles,
    tileOrder: [...parsed.tileOrder],
    sprites,
    levelTiles: parsed.levelTiles.map((entry) => ({
      id: entry.id,
      ...(entry.role === undefined ? {} : { role: entry.role }),
      solid: entry.solid,
      tags: entry.tags,
    })),
  };
}
// A sprite with no visible pixel (shade 0 is transparent) draws nothing. The library holds one on
// purpose, the blank clock that shelf games use as an invisible timer. A hero or enemy made from it
// would be invisible, so swap_art and compose never accept one.
export function isBlankSprite(library: AssetLibrary, id: string): boolean {
  const sprite = library.sprites.get(id);
  if (sprite === undefined) return false;
  return sprite.frames.every((frame) =>
    frame.every((tile) => (library.tiles.get(tile) ?? []).every((row) => /^0*$/.test(row))),
  );
}

// The sprite lines only, for levels 1 and 2. A swap_art op names a sprite, and nothing else in the
// menu matters to it, so the level tiles stay out of the prompt there.
export function spriteMenu(library: AssetLibrary): string {
  return promptMenu(library, false);
}

// The menu the model reads: the full one, or sprites only, without the sprites that draw nothing.
export function promptMenu(library: AssetLibrary, withTiles: boolean): string {
  return libraryMenu(library)
    .split("\n")
    .filter((line) => withTiles || line.includes(" sprite "))
    .filter(
      (line) => !(line.includes(" sprite ") && isBlankSprite(library, line.split(" ")[0] ?? "")),
    )
    .join("\n");
}

// One line per sprite and per level tile, sprites first, each group sorted by id. Used only at
// level 3. A line with no Tags ends in "tags=".
export function libraryMenu(library: AssetLibrary): string {
  const lines: string[] = [];
  const sprites = [...library.sprites].sort(([a], [b]) => compareText(a, b));
  for (const [id, sprite] of sprites) {
    lines.push(`${id} sprite ${sprite.size} tags=${sprite.tags.join(",")}`);
  }
  const tileEntries = [...library.levelTiles].sort((a, b) => compareText(a.id, b.id));
  for (const entry of tileEntries) {
    lines.push(`${entry.id} tile${entry.solid ? " solid" : ""} tags=${entry.tags.join(",")}`);
  }
  return lines.join("\n");
}
