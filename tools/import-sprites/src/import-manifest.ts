import { type PixelBuffer, photoToSprite } from "@retrogenie/camera";
import { z } from "zod";

// Turns the decoded manifest of CC0 pixel art (assets/source/manifest.json) into the asset library
// source format of assets/library (D-111, phase 3). Pure: the CLI does the file reads and writes.
//
// Why this does not call photoToSpriteWith for the default mode: that function composites alpha
// over white, then stretches the contrast of the whole picture. Kenney's 1-bit art is near-white
// ink on a transparent background, so it would turn every pixel into the same shade. The quantizer
// below reads alpha first and maps the ink by its own brightness. Only the "atkinson" option goes
// through camera code (photoToSprite), because error diffusion belongs to photographs.

export interface ImportOptions {
  readonly dither: "none" | "atkinson";
}

export interface ImportOutput {
  // One file per group (the part of the sprite id before the dot).
  readonly sprites: Record<string, unknown>;
  // One file per tileset id.
  readonly tilesets: Record<string, unknown>;
}

// Compact compose names tiles t000 to t999, so the whole library holds at most 999 tiles.
export const TILE_TOTAL_MAX = 999;
const ALPHA_MIN = 128;
const LABEL_MAX = 24;
const TAGS_MAX = 8;
const FRAMES_MAX = 4;
const SHADE_MAX = 3;
// The library's tag vocabulary holds words of at most 12 characters, so a longer synonym such as
// "extraterrestrial" is left out of the output. The sprite keeps its other tags.
const TAG_LENGTH_MAX = 12;

const SPRITE_ID = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
const SET_ID = /^[a-z][a-z0-9_]*$/;
const LABEL = /^[a-z][a-z0-9 ]*$/;
const WORD = /^[a-z][a-z0-9]*$/;

const tagsSchema = z.array(z.string().regex(WORD)).min(1).max(TAGS_MAX);
const frameSchema = z.strictObject({
  width: z.number().int(),
  height: z.number().int(),
  rgba: z.string(),
});
const spriteSchema = z.strictObject({
  id: z.string().regex(SPRITE_ID),
  // "magic_missile" is read as "magic missile".
  label: z
    .string()
    .max(LABEL_MAX)
    .transform((text) => text.replace(/_/g, " ").trim().toLowerCase())
    .pipe(z.string().regex(LABEL)),
  roles: z.array(z.enum(["hero", "enemy", "pickup", "projectile", "prop"])),
  size: z.union([z.literal(8), z.literal(16)]),
  tags: tagsSchema,
  frames: z.array(frameSchema).min(1).max(FRAMES_MAX),
});
const tileSchema = z.strictObject({
  name: z.string().regex(SET_ID),
  role: z.enum(["sky", "ground", "platform", "wall", "deco", "hazard"]),
  solid: z.boolean(),
  tags: z.array(z.string().regex(WORD)).max(TAGS_MAX),
  rgba: z.string(),
});
const tilesetSchema = z.strictObject({
  id: z.string().regex(SET_ID),
  tags: tagsSchema,
  tiles: z.array(tileSchema).min(1),
});
const manifestSchema = z.strictObject({
  sprites: z.array(spriteSchema),
  tilesets: z.array(tilesetSchema),
});

type Manifest = z.infer<typeof manifestSchema>;
type Sprite = Manifest["sprites"][number];

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

// Base64 to bytes, or null when the text is not base64 or has the wrong length.
function decodeRgba(text: string, width: number, height: number): Uint8Array | null {
  if (!BASE64.test(text)) return null;
  const bytes = Uint8Array.from(Buffer.from(text, "base64"));
  return bytes.length === width * height * 4 ? bytes : null;
}

// The brightness of a pixel, 0 to 255, with the weights of Rec. 601.
const lumaAt = (data: Uint8Array, offset: number): number =>
  ((data[offset] ?? 0) * 299 + (data[offset + 1] ?? 0) * 587 + (data[offset + 2] ?? 0) * 114) /
  1000;

// Brighter ink is a higher shade index. The art is light ink on transparent, and the console draws
// shade 3 darkest, so the ink reads on every palette. Shade 0 is the transparent one.
export function inkShade(luma: number): number {
  return Math.round((Math.min(255, Math.max(0, luma)) * SHADE_MAX) / 255);
}

type Shades = number[];

// Alpha below 128 is shade 0. With `visibleOnly` (sprites) an opaque pixel is never 0.
function nearestShades(data: Uint8Array, count: number, visibleOnly: boolean): Shades {
  const shades: Shades = [];
  for (let i = 0; i < count; i += 1) {
    const offset = i * 4;
    if ((data[offset + 3] ?? 0) < ALPHA_MIN) {
      shades.push(0);
      continue;
    }
    const shade = inkShade(lumaAt(data, offset));
    shades.push(visibleOnly ? Math.max(1, shade) : shade);
  }
  return shades;
}

// Error diffusion through camera's Atkinson. The picture is flipped to dark ink on white first,
// because photoToSprite makes dark pixels the high shades.
function atkinsonShades(
  data: Uint8Array,
  size: 8 | 16,
  visibleOnly: boolean,
): Shades | { readonly error: string } {
  const count = size * size;
  const flipped = new Uint8Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    const offset = i * 4;
    const opaque = (data[offset + 3] ?? 0) >= ALPHA_MIN;
    const gray = opaque ? 255 - Math.round(lumaAt(data, offset)) : 255;
    flipped.set([gray, gray, gray, 255], offset);
  }
  const buffer: PixelBuffer = { width: size, height: size, data: flipped };
  const result = photoToSprite(buffer, { size });
  if (!result.ok) return { error: `camera refused the picture (${result.error.code})` };
  // photoToSprite returns tiles in tile order. Put them back in row order for the common split.
  const rowMajor: Shades = new Array<number>(count).fill(0);
  const perRow = size / 8;
  result.value.tiles.forEach((tile, index) => {
    const tx = (index % perRow) * 8;
    const ty = Math.floor(index / perRow) * 8;
    tile.forEach((shade, pixel) => {
      rowMajor[(ty + Math.floor(pixel / 8)) * size + tx + (pixel % 8)] = shade;
    });
  });
  for (let i = 0; i < count; i += 1) {
    const clear = (data[i * 4 + 3] ?? 0) < ALPHA_MIN;
    const shade = rowMajor[i] ?? 0;
    rowMajor[i] = clear ? 0 : visibleOnly ? Math.max(1, shade) : shade;
  }
  return rowMajor;
}

// size x size shades in row order, cut into 8 x 8 tiles of 8 rows of digits. A 16 px frame is
// 4 tiles in the order top left, top right, bottom left, bottom right, like the library's sprites.
function toTiles(shades: Shades, size: 8 | 16): string[][] {
  const perRow = size / 8;
  const tiles: string[][] = [];
  for (let ty = 0; ty < perRow; ty += 1) {
    for (let tx = 0; tx < perRow; tx += 1) {
      const rows: string[] = [];
      for (let y = 0; y < 8; y += 1) {
        let row = "";
        for (let x = 0; x < 8; x += 1) row += String(shades[(ty * 8 + y) * size + tx * 8 + x] ?? 0);
        rows.push(row);
      }
      tiles.push(rows);
    }
  }
  return tiles;
}

type Converted = { readonly tiles: string[][] } | { readonly error: string };

function convertPicture(
  rgba: string,
  size: 8 | 16,
  visibleOnly: boolean,
  options: ImportOptions,
  where: string,
): Converted {
  const data = decodeRgba(rgba, size, size);
  if (data === null) return { error: `${where}: the picture is not ${size}x${size} base64 RGBA` };
  if (options.dither === "atkinson") {
    const shades = atkinsonShades(data, size, visibleOnly);
    return "error" in shades
      ? { error: `${where}: ${shades.error}` }
      : { tiles: toTiles(shades, size) };
  }
  return { tiles: toTiles(nearestShades(data, size * size, visibleOnly), size) };
}

const sortedUnique = (words: readonly string[]): string[] => [...new Set(words)].sort();
const libraryTags = (words: readonly string[]): string[] =>
  sortedUnique(words.filter((word) => word.length <= TAG_LENGTH_MAX));

function importSprite(
  sprite: Sprite,
  options: ImportOptions,
):
  | { readonly entry: Record<string, unknown>; readonly tileCount: number }
  | { readonly error: string } {
  const frames: string[][][] = [];
  for (const [index, frame] of sprite.frames.entries()) {
    const where = `sprite ${sprite.id} frame ${index}`;
    if (frame.width !== sprite.size || frame.height !== sprite.size) {
      return {
        error: `${where}: is ${frame.width}x${frame.height}, the sprite says ${sprite.size}`,
      };
    }
    const converted = convertPicture(frame.rgba, sprite.size, true, options, where);
    if ("error" in converted) return converted;
    frames.push(converted.tiles);
  }
  return {
    entry: {
      id: sprite.id,
      kind: "sprite",
      size: sprite.size,
      label: sprite.label,
      roles: sortedUnique(sprite.roles),
      tags: libraryTags(sprite.tags),
      frames,
    },
    tileCount: frames.reduce((sum, frame) => sum + frame.length, 0),
  };
}

// A 16 px sprite redrawn at 8 px, for the 8 px slots of the genres: a 2 x 2 block is ink when two
// of its four pixels are. A frame that would vanish keeps every block with any ink.
function shrinkFrame(tiles: readonly string[][]): string[] {
  const at = (x: number, y: number): number => {
    const tile = tiles[Math.floor(y / 8) * 2 + Math.floor(x / 8)];
    return Number(tile?.[y % 8]?.[x % 8] ?? 0);
  };
  const build = (need: number): string[] => {
    const rows: string[] = [];
    for (let y = 0; y < 8; y += 1) {
      let row = "";
      for (let x = 0; x < 8; x += 1) {
        const block = [
          at(2 * x, 2 * y),
          at(2 * x + 1, 2 * y),
          at(2 * x, 2 * y + 1),
          at(2 * x + 1, 2 * y + 1),
        ];
        const ink = block.filter((shade) => shade > 0);
        row += String(ink.length >= need ? Math.max(...ink) : 0);
      }
      rows.push(row);
    }
    return rows;
  };
  const strict = build(2);
  return strict.some((row) => /[1-3]/.test(row)) ? strict : build(1);
}

function shrinkSprite(entry: Record<string, unknown>): Record<string, unknown> {
  const frames = entry.frames as string[][][];
  return {
    ...entry,
    id: `${String(entry.id)}_8`,
    size: 8,
    frames: frames.map((frame) => [shrinkFrame(frame)]),
  };
}

type ImportedTileset =
  | { readonly entry: Record<string, unknown>; readonly tileCount: number }
  | { readonly error: string };

// A tile with the same role and the same rows as an earlier one of the set is dropped, so a
// tileset the author padded with copies does not eat the tile budget.
function importTileset(set: Manifest["tilesets"][number], options: ImportOptions): ImportedTileset {
  const seen = new Set<string>();
  const names = new Set<string>();
  const tiles: Record<string, unknown>[] = [];
  for (const tile of set.tiles) {
    const where = `tileset ${set.id} tile ${tile.name}`;
    if (names.has(tile.name)) return { error: `${where}: the name is used twice` };
    names.add(tile.name);
    const converted = convertPicture(tile.rgba, 8, false, options, where);
    if ("error" in converted) return converted;
    const rows = converted.tiles[0] ?? [];
    const key = `${tile.role}/${tile.solid}/${rows.join("")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    tiles.push({
      name: tile.name,
      solid: tile.solid,
      role: tile.role,
      tags: libraryTags(tile.tags),
      rows,
    });
  }
  return {
    entry: { id: set.id, kind: "tileset", tags: libraryTags(set.tags), tiles },
    tileCount: tiles.length,
  };
}

export function importManifest(
  manifest: unknown,
  options: ImportOptions,
): ImportOutput | { readonly error: string } {
  const parsed = manifestSchema.safeParse(manifest);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      error:
        `the manifest is not valid: ${issue?.path.join(".") ?? ""} ${issue?.message ?? ""}`.trim(),
    };
  }
  const groups = new Map<string, Record<string, unknown>[]>();
  const ids = new Set<string>();
  let tileTotal = 0;
  for (const sprite of parsed.data.sprites) {
    if (ids.has(sprite.id)) return { error: `sprite ${sprite.id} is listed twice` };
    ids.add(sprite.id);
    const imported = importSprite(sprite, options);
    if ("error" in imported) return imported;
    tileTotal += imported.tileCount;
    const group = sprite.id.slice(0, sprite.id.indexOf("."));
    groups.set(group, [...(groups.get(group) ?? []), imported.entry]);
  }
  // The same sprite at 8 px, unless the manifest has an 8 px one of that name for the same job.
  for (const sprite of parsed.data.sprites) {
    if (sprite.size !== 16) continue;
    const label = String(sprite.label).replace(/_/g, " ").trim().toLowerCase();
    const twin = parsed.data.sprites.some(
      (other) =>
        other.size === 8 &&
        other.label.replace(/_/g, " ").trim().toLowerCase() === label &&
        other.roles.some((role) => sprite.roles.includes(role)),
    );
    if (twin) continue;
    const group = sprite.id.slice(0, sprite.id.indexOf("."));
    const source = (groups.get(group) ?? []).find((entry) => entry.id === sprite.id);
    if (source === undefined) continue;
    const small = shrinkSprite(source);
    if (ids.has(String(small.id))) continue;
    ids.add(String(small.id));
    tileTotal += (small.frames as unknown[]).length;
    groups.set(group, [...(groups.get(group) ?? []), small]);
  }
  const tilesets: Record<string, unknown> = {};
  for (const set of parsed.data.tilesets) {
    if (set.id in tilesets) return { error: `tileset ${set.id} is listed twice` };
    const imported = importTileset(set, options);
    if ("error" in imported) return imported;
    tileTotal += imported.tileCount;
    tilesets[set.id] = imported.entry;
  }
  if (tileTotal > TILE_TOTAL_MAX) {
    return {
      error: `the library would hold ${tileTotal} tiles, and tile ids stop at ${TILE_TOTAL_MAX} (t000 to t999)`,
    };
  }
  const sprites: Record<string, unknown> = {};
  for (const [group, entries] of groups) sprites[group] = { entries };
  return { sprites, tilesets };
}
