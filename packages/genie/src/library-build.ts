import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { z } from "zod";
import { SPRITE_ROLES, TILE_ROLES } from "./asset-library";
import { isTag } from "./tags";

// Pure core of the Library_Builder (ai-edit-pipeline C4, arcade-shelf C4). It reads only the
// sources it is given. scripts/build-generated.ts does the file reads and the write.

export interface LibrarySource {
  // Relative to assets/library, for example "sprites/ghost.json".
  readonly path: string;
  readonly text: string;
}

export type LibraryBuildErrorCode =
  | "bad_json"
  | "bad_entry"
  | "duplicate_id"
  | "bad_tag"
  | "tag_count"
  | "bad_label"
  | "bad_row"
  | "too_many_frames"
  | "bad_frame_size"
  | "tile_order_overflow";

export interface LibraryBuildError {
  readonly path: string;
  readonly entryId: string | null;
  readonly code: LibraryBuildErrorCode;
}

export type LibraryBuildResult =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly error: readonly LibraryBuildError[] };

const SPRITE_ID = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
const SET_ID = /^[a-z][a-z0-9_]*$/;
const TILE_NAME = /^[a-z][a-z0-9_]*$/;
const SHADE_ROW = /^[0-3]{8}$/;
const TAGS_PER_ENTRY_MAX = 8;
const TILE_ROWS = 8;
const LABEL_MAX = 24;
const LABEL = /^[a-z][a-z0-9 ]*$/;
// Compact compose names tiles t0000 to t9999, so the library holds at most 9,999 tiles.
const TILE_ORDER_MAX = 9999;

const spriteEntrySchema = z.strictObject({
  id: z.string(),
  kind: z.literal("sprite"),
  size: z.union([z.literal(8), z.literal(16)]),
  label: z.string().optional(),
  roles: z.array(z.enum(SPRITE_ROLES)).optional(),
  tags: z.array(z.string()),
  frames: z.array(z.array(z.array(z.string()))),
});

const tileSetTileSchema = z.strictObject({
  name: z.string(),
  solid: z.boolean(),
  role: z.enum(TILE_ROLES).optional(),
  tags: z.array(z.string()).optional(),
  rows: z.array(z.string()),
});

const tileSetEntrySchema = z.strictObject({
  id: z.string(),
  kind: z.literal("tileset"),
  tags: z.array(z.string()),
  tiles: z.array(tileSetTileSchema),
});

const spriteFileSchema = z.strictObject({ entries: z.array(z.unknown()) });

type Report = (code: LibraryBuildErrorCode) => void;

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const idOf = (raw: unknown): string | null => {
  if (typeof raw !== "object" || raw === null) return null;
  const id: unknown = Reflect.get(raw, "id");
  return typeof id === "string" ? id : null;
};

// Reports each code once per entry, so one bad entry gives one error per kind of problem.
const reporterFor = (errors: LibraryBuildError[], path: string, entryId: string): Report => {
  const seen = new Set<LibraryBuildErrorCode>();
  return (code) => {
    if (seen.has(code)) return;
    seen.add(code);
    errors.push({ path, entryId, code });
  };
};

const checkTags = (tags: readonly string[], report: Report): string[] => {
  for (const tag of tags) if (!isTag(tag)) report("bad_tag");
  return [...new Set(tags)].sort(compareText);
};

const checkTagCount = (count: number, report: Report): void => {
  if (count < 1 || count > TAGS_PER_ENTRY_MAX) report("tag_count");
};

const rowsAreValid = (rows: readonly string[]): boolean =>
  rows.length === TILE_ROWS && rows.every((row) => SHADE_ROW.test(row));

export function buildAssetLibrary(sources: readonly LibrarySource[]): LibraryBuildResult {
  const errors: LibraryBuildError[] = [];
  // Entry ids and tile ids share one namespace, so no two things get the same id.
  const claimed = new Set<string>();
  const tiles = new Map<string, string[]>();
  const sprites = new Map<
    string,
    {
      size: 8 | 16;
      label: string | undefined;
      roles: string[] | undefined;
      tags: string[];
      frames: string[][];
    }
  >();
  const levelTiles: { id: string; role?: string; solid: boolean; tags: string[] }[] = [];
  let overflowReported = false;

  // Returns false and reports duplicate_id when the id is already taken.
  const claim = (path: string, id: string): boolean => {
    if (claimed.has(id)) {
      errors.push({ path, entryId: id, code: "duplicate_id" });
      return false;
    }
    claimed.add(id);
    return true;
  };

  const insertTile = (path: string, entryId: string, id: string, rows: readonly string[]) => {
    if (tiles.size >= TILE_ORDER_MAX) {
      if (!overflowReported) {
        overflowReported = true;
        errors.push({ path, entryId, code: "tile_order_overflow" });
      }
      return;
    }
    tiles.set(id, [...rows]);
  };

  const addSprite = (path: string, raw: unknown): void => {
    const parsed = spriteEntrySchema.safeParse(raw);
    if (!parsed.success) {
      errors.push({ path, entryId: idOf(raw), code: "bad_entry" });
      return;
    }
    const { id, size, tags, frames, label, roles } = parsed.data;
    const report = reporterFor(errors, path, id);
    if (!SPRITE_ID.test(id)) {
      report("bad_entry");
      return;
    }
    if (!claim(path, id)) return;

    const start = errors.length;
    const spriteTags = checkTags(tags, report);
    checkTagCount(spriteTags.length, report);
    if (label !== undefined && (label.length > LABEL_MAX || !LABEL.test(label))) {
      report("bad_label");
    }
    if (frames.length === 0) report("bad_entry");
    if (frames.length > SCHEMA_LIMITS.artFramesMax) report("too_many_frames");
    const tilesPerFrame = size === 8 ? 1 : 4;
    for (const frame of frames) {
      if (frame.length !== tilesPerFrame) report("bad_frame_size");
      for (const rows of frame) if (!rowsAreValid(rows)) report("bad_row");
    }
    if (errors.length !== start) return;

    const frameIds = frames.map((frame, f) =>
      frame.map((rows, t) => {
        const tileId = `${id}.f${f}t${t}`;
        insertTile(path, id, tileId, rows);
        return tileId;
      }),
    );
    sprites.set(id, {
      size,
      label,
      roles: roles === undefined ? undefined : [...new Set(roles)].sort(compareText),
      tags: spriteTags,
      frames: frameIds,
    });
  };

  const addTileSet = (path: string, raw: unknown): void => {
    const parsed = tileSetEntrySchema.safeParse(raw);
    if (!parsed.success) {
      errors.push({ path, entryId: idOf(raw), code: "bad_entry" });
      return;
    }
    const { id, tags, tiles: tileList } = parsed.data;
    const report = reporterFor(errors, path, id);
    if (!SET_ID.test(id)) {
      report("bad_entry");
      return;
    }
    if (!claim(path, id)) return;

    const start = errors.length;
    const setTags = checkTags(tags, report);
    checkTagCount(setTags.length, report);

    const pending: {
      id: string;
      role: string | undefined;
      solid: boolean;
      tags: string[];
      rows: readonly string[];
    }[] = [];
    for (const tile of tileList) {
      if (!TILE_NAME.test(tile.name)) {
        report("bad_entry");
        continue;
      }
      const tileId = `${id}.${tile.name}`;
      const tileReport = reporterFor(errors, path, tileId);
      const ownTags = checkTags(tile.tags ?? [], tileReport);
      // A tile's Tags are the sorted union of its set's Tags and its own.
      const unionTags = [...new Set([...setTags, ...ownTags])].sort(compareText);
      checkTagCount(unionTags.length, tileReport);
      if (!rowsAreValid(tile.rows)) tileReport("bad_row");
      pending.push({
        id: tileId,
        role: tile.role,
        solid: tile.solid,
        tags: unionTags,
        rows: tile.rows,
      });
    }

    // Claim every tile id, so a duplicate tile name is reported before anything is inserted.
    const allFresh = pending.map((tile) => claim(path, tile.id)).every(Boolean);
    if (!allFresh || errors.length !== start) return;

    for (const tile of pending) {
      insertTile(path, tile.id, tile.id, tile.rows);
      levelTiles.push({
        id: tile.id,
        ...(tile.role === undefined ? {} : { role: tile.role }),
        solid: tile.solid,
        tags: tile.tags,
      });
    }
  };

  // Sorting the sources by path makes the errors and the output independent of input order.
  const ordered = [...sources].sort((a, b) => compareText(a.path, b.path));
  for (const source of ordered) {
    // Sound entries join the build in a later task; their files are not read here yet.
    if (source.path.startsWith("sounds/")) continue;

    let raw: unknown;
    try {
      raw = JSON.parse(source.text);
    } catch {
      errors.push({ path: source.path, entryId: null, code: "bad_json" });
      continue;
    }

    if (source.path.startsWith("sprites/")) {
      const file = spriteFileSchema.safeParse(raw);
      if (!file.success) {
        errors.push({ path: source.path, entryId: null, code: "bad_entry" });
        continue;
      }
      for (const item of file.data.entries) addSprite(source.path, item);
    } else if (source.path.startsWith("tilesets/")) {
      addTileSet(source.path, raw);
    } else {
      errors.push({ path: source.path, entryId: null, code: "bad_entry" });
    }
  }

  if (errors.length > 0) return { ok: false, error: errors };

  // Every object is built with its keys and items in sorted order, so the bytes are stable.
  const tileIds = [...tiles.keys()].sort(compareText);
  const output = {
    levelTiles: [...levelTiles]
      .sort((a, b) => compareText(a.id, b.id))
      .map((entry) => ({
        id: entry.id,
        ...(entry.role === undefined ? {} : { role: entry.role }),
        solid: entry.solid,
        tags: entry.tags,
      })),
    sprites: Object.fromEntries(
      [...sprites.keys()].sort(compareText).map((id) => {
        const sprite = sprites.get(id);
        return [
          id,
          {
            frames: sprite?.frames ?? [],
            ...(sprite?.label === undefined ? {} : { label: sprite.label }),
            ...(sprite?.roles === undefined ? {} : { roles: sprite.roles }),
            size: sprite?.size ?? 8,
            tags: sprite?.tags ?? [],
          },
        ];
      }),
    ),
    tileOrder: tileIds,
    tiles: Object.fromEntries(tileIds.map((id) => [id, tiles.get(id) ?? []])),
  };
  return { ok: true, value: `${JSON.stringify(output, null, 2)}\n` };
}
