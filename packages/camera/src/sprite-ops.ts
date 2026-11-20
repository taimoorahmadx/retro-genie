// spriteToEditOps: validates sprite tiles and the recipe, then returns the add and set ops that put
// the tiles into an art slot. Spec: camera-to-sprite, design C5. Requirements R4.1 to R4.13.
import { LIMITS, type Result } from "@retrogenie/console";
import { isTypedArray, readProp } from "./safe-read";
import { type CameraError, err, ok, type SpriteSize, type SpriteTiles } from "./types";

// The view of a recipe this package reads. A real Recipe is assignable to it (checked by a test),
// so this package never imports the schema.
export interface SpriteRecipeView {
  readonly player: { readonly artSlot: string; readonly size: SpriteSize };
  readonly assets: readonly { readonly id: string; readonly kind: string }[];
  readonly artSlots: readonly {
    readonly id: string;
    readonly frames: readonly (readonly string[])[];
  }[];
}

export interface SpriteOpOptions {
  readonly slotId?: string;
}

export type SpriteEditOp =
  | {
      readonly type: "add";
      readonly path: readonly ["assets"];
      readonly entry: {
        readonly id: string;
        readonly kind: "tile";
        readonly rows: readonly string[];
      };
    }
  | {
      readonly type: "set";
      readonly path: readonly ["artSlots", string, "frames"];
      readonly value: readonly (readonly string[])[];
    };

// The schema's artFramesMax. This package never imports the schema, so the value is copied, and
// sprite-ops-seeds.test.ts proves applyOps accepts the result.
const ART_FRAMES_MAX = 4;
const TILE_CELLS = 64;
const TILE_SIDE = 8;

interface RecipeRead {
  readonly targetId: string;
  readonly required: number;
  readonly assetIds: ReadonlySet<string>;
  readonly tileAssets: number;
}

const isSpriteSize = (value: unknown): value is SpriteSize => value === 8 || value === 16;

// Copies every value into a fresh array. Later steps read only these copies, so a getter that
// returns different values on each read cannot slip past the check.
function readTile(tile: unknown): number[] | null {
  if (!Array.isArray(tile) && !isTypedArray(tile)) return null;
  if (readProp(tile, "length") !== TILE_CELLS) return null;
  const shades: number[] = [];
  for (let i = 0; i < TILE_CELLS; i++) {
    const value = readProp(tile, String(i));
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 3) {
      return null;
    }
    shades.push(value);
  }
  return shades;
}

function readShades(tiles: unknown): number[][] | null {
  try {
    if (typeof tiles !== "object" || tiles === null) return null;
    const size = readProp(tiles, "size");
    if (!isSpriteSize(size)) return null;
    const list = readProp(tiles, "tiles");
    if (!Array.isArray(list)) return null;
    const count = size === 8 ? 1 : 4;
    if (list.length !== count) return null;
    const shades: number[][] = [];
    for (let n = 0; n < count; n++) {
      const tile = readTile(readProp(list, String(n)));
      if (tile === null) return null;
      shades.push(tile);
    }
    return shades;
  } catch {
    return null;
  }
}

// options.slotId: undefined when absent, null when present but not a string.
function readSlotOption(options: unknown): string | undefined | null {
  if (options === undefined || options === null) return undefined;
  const raw = readProp(options, "slotId");
  if (raw === undefined) return undefined;
  return typeof raw === "string" ? raw : null;
}

function readRecipe(recipe: unknown, options: unknown): RecipeRead | null {
  try {
    const player = readProp(recipe, "player");
    const artSlot = readProp(player, "artSlot");
    const playerSize = readProp(player, "size");
    if (typeof artSlot !== "string" || !isSpriteSize(playerSize)) return null;

    const slotId = readSlotOption(options);
    if (slotId === null) return null;
    const targetId = slotId ?? artSlot;

    const slots = readProp(recipe, "artSlots");
    if (!Array.isArray(slots)) return null;
    const slot = slots.find((candidate) => readProp(candidate, "id") === targetId);
    if (slot === undefined) return null;
    const frames = readProp(slot, "frames");
    if (!Array.isArray(frames)) return null;
    const firstFrame = frames[0];
    if (!Array.isArray(firstFrame)) return null;
    const required = slotId === undefined ? (playerSize === 8 ? 1 : 4) : firstFrame.length;

    const assets = readProp(recipe, "assets");
    if (!Array.isArray(assets)) return null;
    const assetIds = new Set<string>();
    let tileAssets = 0;
    for (const asset of assets) {
      const id = readProp(asset, "id");
      if (typeof id === "string") assetIds.add(id);
      if (readProp(asset, "kind") === "tile") tileAssets++;
    }

    return { targetId, required, assetIds, tileAssets };
  } catch {
    return null;
  }
}

// Each tile row is 8 shade digits, read top to bottom, as the schema expects.
function rowsOf(tile: readonly number[]): string[] {
  const rows: string[] = [];
  for (let y = 0; y < TILE_SIDE; y++) {
    rows.push(tile.slice(y * TILE_SIDE, (y + 1) * TILE_SIDE).join(""));
  }
  return rows;
}

// One or more frames of the same size go into one art slot, as an animation. The frames become
// the slot's whole frame list, in order. spriteToEditOps is the one-frame case.
export function framesToEditOps(
  frames: readonly SpriteTiles[],
  recipe: SpriteRecipeView,
  options?: SpriteOpOptions | null,
): Result<readonly SpriteEditOp[], CameraError> {
  try {
    if (!Array.isArray(frames) || frames.length < 1 || frames.length > ART_FRAMES_MAX) {
      return err("bad_tiles");
    }
    const frameShades: number[][][] = [];
    for (let n = 0; n < frames.length; n++) {
      const shades = readShades(frames[n]);
      if (shades === null) return err("bad_tiles");
      frameShades.push(shades);
    }
    const read = readRecipe(recipe, options);
    if (read === null) return err("unknown_slot");
    if (frameShades.some((shades) => shades.length !== read.required)) return err("size_mismatch");
    const total = frameShades.length * read.required;
    if (read.tileAssets + total > LIMITS.tileBankMax) return err("tile_bank_full");
    // Ids are the first cam_<n> not used by any asset, so they are fresh and deterministic.
    let next = 0;
    const freshId = (): string => {
      while (read.assetIds.has(`cam_${next}`)) next++;
      const id = `cam_${next}`;
      next++;
      return id;
    };
    const ops: SpriteEditOp[] = [];
    const frameIds: string[][] = [];
    for (const shades of frameShades) {
      const ids: string[] = [];
      for (const tile of shades) {
        const id = freshId();
        ids.push(id);
        ops.push({
          type: "add",
          path: ["assets"],
          entry: { id, kind: "tile", rows: rowsOf(tile) },
        });
      }
      frameIds.push(ids);
    }
    ops.push({
      type: "set",
      path: ["artSlots", read.targetId, "frames"],
      value: frameIds,
    });
    return ok(ops);
  } catch {
    return err("unknown_slot");
  }
}
export function spriteToEditOps(
  tiles: SpriteTiles,
  recipe: SpriteRecipeView,
  options?: SpriteOpOptions | null,
): Result<readonly SpriteEditOp[], CameraError> {
  return framesToEditOps([tiles], recipe, options);
}
