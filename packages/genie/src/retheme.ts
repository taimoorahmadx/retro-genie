import type { Recipe, TemplateCatalog } from "@retrogenie/schema";
import { type AssetLibrary, isBlankSprite } from "./asset-library";
import type { GenieError } from "./types";

// Retheming a game with library art, and the title of a switched game. The model names a sprite
// with one short `swap_art` op. This file turns each one into plain `set` ops, so the web app
// applies the reply with the same applyOps as every other edit and needs no new op.
// A swap that cannot be done (unknown slot, unknown sprite, a different size) is dropped, never an
// error: a missing hero swap should not cost the player a whole wish.

type Obj = Record<string, unknown>;

// More swaps than this in one reply are ignored. A game has few art slots a player would name.
const SWAPS_MAX = 6;
const ART_FRAMES_MAX = 4;

const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const opOf = (op: unknown, type: string): Obj | null => (isObj(op) && op.type === type ? op : null);

const isTitleSet = (op: unknown): boolean => {
  const set = opOf(op, "set");
  return (
    set !== null && Array.isArray(set.path) && set.path.length === 1 && set.path[0] === "title"
  );
};

export interface ReThemeInput {
  // The game the ops start from: the current recipe, or the one a switch_template op names.
  readonly base: Recipe;
  readonly library: AssetLibrary;
}

interface PlannedSwap {
  readonly slot: string;
  readonly frames: string[][];
}

// The asset id a library tile gets inside a recipe. The same library tile always gets the same
// id, so two swaps that share a tile share the asset.
const assetIdFor = (
  library: AssetLibrary,
  libraryId: string,
  taken: ReadonlyMap<string, readonly string[]>,
): string | null => {
  const rows = library.tiles.get(libraryId);
  const index = library.tileOrder.indexOf(libraryId);
  if (rows === undefined || index < 0) return null;
  for (const suffix of ["", "_b", "_c"]) {
    const id = `lib_${index}${suffix}`;
    const existing = taken.get(id);
    if (existing === undefined || existing.join("") === rows.join("")) return id;
  }
  return null;
};

// Plans the swaps against `base`. Returns the new asset list and the new frames per slot.
const planSwaps = (
  swaps: readonly Obj[],
  { base, library }: ReThemeInput,
): { assets: unknown[]; planned: PlannedSwap[] } | null => {
  const assets: unknown[] = structuredClone(base.assets);
  const rowsById = new Map<string, readonly string[]>();
  for (const asset of assets) {
    if (isObj(asset) && asset.kind === "tile" && typeof asset.id === "string") {
      rowsById.set(asset.id, asset.rows as string[]);
    }
  }
  const planned = new Map<string, PlannedSwap>();
  for (const swap of swaps.slice(0, SWAPS_MAX)) {
    const slot = base.artSlots.find((candidate) => candidate.id === swap.slot);
    const sprite = typeof swap.sprite === "string" ? library.sprites.get(swap.sprite) : undefined;
    if (slot === undefined || sprite === undefined) continue;
    if (typeof swap.sprite === "string" && isBlankSprite(library, swap.sprite)) continue;
    const tilesPerFrame = slot.frames[0]?.length ?? 0;
    if (tilesPerFrame !== (sprite.size === 8 ? 1 : 4)) continue;

    const additions: { id: string; rows: readonly string[] }[] = [];
    const frames: string[][] = [];
    let complete = true;
    for (const frame of sprite.frames.slice(0, ART_FRAMES_MAX)) {
      const ids: string[] = [];
      for (const libraryId of frame) {
        const taken = new Map(rowsById);
        for (const added of additions) taken.set(added.id, added.rows);
        const id = assetIdFor(library, libraryId, taken);
        if (id === null) {
          complete = false;
          break;
        }
        if (!taken.has(id)) additions.push({ id, rows: library.tiles.get(libraryId) ?? [] });
        ids.push(id);
      }
      if (!complete) break;
      frames.push(ids);
    }
    if (!complete || frames.length === 0) continue;
    for (const added of additions) {
      assets.push({ id: added.id, kind: "tile", rows: [...added.rows] });
      rowsById.set(added.id, added.rows);
    }
    planned.set(slot.id, { slot: slot.id, frames });
  }
  if (planned.size === 0) return null;
  return { assets, planned: [...planned.values()] };
};

// Drops the tiles a swap left behind, unless something else still uses them. The share link has a
// size cap, so a retheme should not grow the cartridge by unused art.
const withoutOrphans = (
  assets: unknown[],
  planned: readonly PlannedSwap[],
  base: Recipe,
): unknown[] => {
  const replaced = new Set(planned.map((swap) => swap.slot));
  const used = new Set<string>();
  for (const swap of planned) for (const frame of swap.frames) for (const id of frame) used.add(id);
  for (const slot of base.artSlots) {
    if (replaced.has(slot.id)) continue;
    for (const frame of slot.frames) for (const id of frame) used.add(id);
  }
  for (const level of base.levels) {
    for (const entry of level.legend) used.add(entry.tile);
    for (const tile of level.solidTiles) used.add(tile);
  }
  const old = new Set<string>();
  for (const slot of base.artSlots) {
    if (!replaced.has(slot.id)) continue;
    for (const frame of slot.frames) for (const id of frame) old.add(id);
  }
  return assets.filter(
    (asset) =>
      !(isObj(asset) && typeof asset.id === "string" && old.has(asset.id) && !used.has(asset.id)),
  );
};

// Replaces every swap_art op by `set` ops. The first swap's position is kept, so op order stays
// the one the model wrote. With a switched game and no title of its own, the game's title is set,
// so a candy maze is not still called "Haunted Forest".
export function reTheme(
  ops: readonly unknown[],
  input: ReThemeInput,
  options: { readonly newTitle: string | null },
): unknown[] {
  const swaps = ops.filter((op): op is Obj => opOf(op, "swap_art") !== null);
  const plan = swaps.length === 0 ? null : planSwaps(swaps, input);
  const out: unknown[] = [];
  let placed = false;
  for (const op of ops) {
    if (opOf(op, "swap_art") === null) {
      out.push(op);
      continue;
    }
    if (placed || plan === null) continue;
    placed = true;
    out.push({
      type: "set",
      path: ["assets"],
      value: withoutOrphans(plan.assets, plan.planned, input.base),
    });
    for (const swap of plan.planned) {
      out.push({ type: "set", path: ["artSlots", swap.slot, "frames"], value: swap.frames });
    }
  }
  if (options.newTitle !== null && !ops.some(isTitleSet)) {
    out.push({ type: "set", path: ["title"], value: options.newTitle });
  }
  return out;
}

// Why a swap_art op was dropped, in words the model can act on. Used when every op of a reply was
// a dropped swap, so the retry knows what to change.
export function explainDroppedSwap(swap: unknown, { base, library }: ReThemeInput): string {
  if (!isObj(swap)) return "swap_art needs a slot and a sprite";
  const slot = base.artSlots.find((candidate) => candidate.id === swap.slot);
  if (slot === undefined) {
    return `no art slot named ${String(swap.slot).slice(0, 24)}; use one of swapSlots`;
  }
  const sprite = typeof swap.sprite === "string" ? library.sprites.get(swap.sprite) : undefined;
  if (
    sprite === undefined ||
    (typeof swap.sprite === "string" && isBlankSprite(library, swap.sprite))
  ) {
    return "the sprite is not in the menu";
  }
  const px = (slot.frames[0]?.length ?? 0) === 1 ? 8 : 16;
  return `slot ${slot.id} needs a ${px} px sprite, and ${String(swap.sprite).slice(0, 24)} is ${sprite.size} px`;
}

export type StartCheck =
  | { readonly ok: true; readonly base: Recipe; readonly newTitle: string | null }
  | { readonly ok: false; readonly errors: readonly GenieError[] };

// The game the reply's ops start from. A switch_template must name a game the genie may offer;
// the pattern recipes are examples for compose and never a game a player lands in.
export function startBase(
  ops: readonly unknown[],
  current: Recipe,
  catalog: TemplateCatalog,
  switchable: ReadonlySet<string> | null,
): StartCheck {
  const start = opOf(ops[0], "switch_template");
  if (start === null) return { ok: true, base: current, newTitle: null };
  const templateId = typeof start.templateId === "string" ? start.templateId : "";
  const entry = catalog.find((candidate) => candidate.id === templateId);
  if (entry === undefined || (switchable !== null && !switchable.has(templateId))) {
    return { ok: false, errors: [{ code: "op_unknown_template", path: [] }] };
  }
  return { ok: true, base: entry.recipe, newTitle: entry.recipe.title };
}
