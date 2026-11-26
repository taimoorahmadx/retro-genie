import type { Recipe, TemplateCatalog } from "@retrogenie/schema";
import { type AssetLibrary, isBlankSprite } from "./asset-library";
import type { GenieError } from "./types";

// Retheming a game with library art, and the title of a switched game. The model names a sprite
// with one short `swap_art` op. This file turns each one into plain `set` ops, so the web app
// applies the reply with the same applyOps as every other edit and needs no new op.
// A swap that cannot be done (unknown slot, unknown sprite, a shot slot given a 16 px sprite) is
// dropped, never an error: a missing hero swap should not cost the player a whole wish.
// A sprite of another size than the slot's resizes the slot (D-113): every entity that uses the
// slot takes the sprite's size, and the tiles it stands on, its spawn points and the spawners that
// make it are moved to fit, so a 16 px UFO can take the place of an 8 px cat.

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

type Px = 8 | 16;
interface PlannedSwap {
  readonly slot: string;
  readonly frames: string[][];
  readonly size: Px;
}
// A slot is 8 px when each frame is one tile and 16 px when it is four.
const slotPx = (slot: { readonly frames: readonly (readonly string[])[] }): Px | null => {
  const tiles = slot.frames[0]?.length;
  return tiles === 1 ? 8 : tiles === 4 ? 16 : null;
};
// Slots that cannot change size. Shots stay 8 px: there are many of them and they fly along one
// line. A hero stays 8 px when a 16 px body would not fit the level (see heroFits).
const lockedSlots = (ops: readonly unknown[], base: Recipe): Set<string> => {
  const locked = new Set<string>();
  if (!heroFits(ops, base)) locked.add(base.player.artSlot);
  for (const def of base.entityDefs) if (def.kind === "projectile") locked.add(def.artSlot);
  for (const op of ops) {
    const add = opOf(op, "add");
    if (add === null || !isEntityDefPath(add.path) || !isObj(add.entry)) continue;
    if (add.entry.kind === "projectile" && typeof add.entry.artSlot === "string") {
      locked.add(add.entry.artSlot);
    }
  }
  return locked;
};
const isEntityDefPath = (path: unknown): boolean =>
  Array.isArray(path) && path.length === 1 && path[0] === "entityDefs";
// Whether a 16 px hero can live in every level: its start box clear of walls, and, for a hero that
// steers in four directions, a level with room to turn (a maze of one-tile corridors has none).
// Rows, size and start are read as the ops leave them, because a genre rebuilds its level.
function heroFits(ops: readonly unknown[], base: Recipe): boolean {
  if (base.player.size === 16) return true;
  return base.levels.every((level) => {
    const at = ["levels", level.id];
    const pick = <T>(key: string, fallback: T, ok: (v: unknown) => boolean): T => {
      const value = lastSet(ops, (path) => pathIs(path, ...at, key));
      return ok(value) ? (value as T) : fallback;
    };
    const rows = pick<readonly string[]>("rows", level.rows, Array.isArray);
    const start = pick<{ x: number; y: number }>("start", level.start, isObj);
    const width = pick("width", level.width, (v) => typeof v === "number");
    const height = pick("height", level.height, (v) => typeof v === "number");
    const solidTiles = new Set(level.solidTiles);
    const legend = new Map(level.legend.map((entry) => [entry.ch, entry.tile]));
    const open = (x: number, y: number): boolean => {
      if (x < 0 || y < 0 || x >= width || y >= height) return false;
      const tile = legend.get(rows[y]?.[x] ?? "");
      return tile === undefined || !solidTiles.has(tile);
    };
    // The hero grows upward, so its box is the start tile and the ones above and to the right.
    const sy = Math.max(0, start.y - 1);
    const clear =
      open(start.x, sy) &&
      open(start.x + 1, sy) &&
      open(start.x, sy + 1) &&
      open(start.x + 1, sy + 1);
    if (!clear) return false;
    if (base.player.control !== "four_way") return true;
    let cells = 0;
    let roomy = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!open(x, y)) continue;
        cells += 1;
        if (open(x + 1, y) && open(x, y + 1) && open(x + 1, y + 1)) roomy += 1;
      }
    }
    return roomy * 2 >= cells;
  });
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
  locked: ReadonlySet<string>,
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
    const current = slotPx(slot);
    if (current === null) continue;
    if (current !== sprite.size && locked.has(slot.id)) continue;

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
    planned.set(slot.id, { slot: slot.id, frames, size: sprite.size });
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
  const plan = swaps.length === 0 ? null : planSwaps(swaps, input, lockedSlots(ops, input.base));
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
  const fitted = plan === null ? out : fitToSizes(out, input.base, plan.planned);
  if (options.newTitle !== null && !ops.some(isTitleSet)) {
    fitted.push({ type: "set", path: ["title"], value: options.newTitle });
  }
  return fitted;
}
// ----- resizing -----
// A thing that grows from 8 to 16 px stands one tile higher, so its feet stay on the same floor. A
// thing that shrinks stands one tile lower. Big things also come in smaller numbers: each is two
// sprites on a line, and a line holds ten.
const shiftOf = (from: Px, to: Px): number => (to > from ? -1 : 1);
const pathIs = (path: unknown, ...parts: readonly string[]): path is unknown[] =>
  Array.isArray(path) && path.length === parts.length && parts.every((p, i) => path[i] === p);
// The value a path ends up with: the last op in the list that sets it, else the base's.
const lastSet = (ops: readonly unknown[], match: (path: unknown[]) => boolean): unknown => {
  let found: unknown;
  for (const op of ops) {
    const set = opOf(op, "set");
    if (set !== null && Array.isArray(set.path) && match(set.path)) found = set.value;
  }
  return found;
};
const clampRow = (y: number, height: number): number => Math.min(Math.max(0, y), height - 1);
function fitToSizes(
  ops: readonly unknown[],
  base: Recipe,
  planned: readonly PlannedSwap[],
): unknown[] {
  const change = new Map<string, { readonly from: Px; readonly to: Px }>();
  for (const swap of planned) {
    const slot = base.artSlots.find((candidate) => candidate.id === swap.slot);
    const from = slot === undefined ? null : slotPx(slot);
    if (from !== null && from !== swap.size) change.set(swap.slot, { from, to: swap.size });
  }
  if (change.size === 0) return [...ops];
  const removed = (path: readonly string[], id: string): boolean =>
    ops.some((op) => {
      const remove = opOf(op, "remove");
      return remove !== null && remove.id === id && pathIs(remove.path, ...path);
    });
  const heightOf = (levelId: string, fallback: number): number => {
    const value = lastSet(ops, (path) => pathIs(path, "levels", levelId, "height"));
    return typeof value === "number" ? value : fallback;
  };
  // Which defs changed size, and which way.
  const defShift = new Map<string, { readonly from: Px; readonly to: Px }>();
  const extra: unknown[] = [];
  for (const def of base.entityDefs) {
    const moved = change.get(def.artSlot);
    if (moved === undefined || removed(["entityDefs"], def.id)) continue;
    defShift.set(def.id, moved);
    extra.push({ type: "set", path: ["entityDefs", def.id, "size"], value: moved.to });
  }
  const out = ops.map((op): unknown => {
    const add = opOf(op, "add");
    if (add === null || !isObj(add.entry)) return op;
    const entry = add.entry;
    if (isEntityDefPath(add.path) && typeof entry.artSlot === "string") {
      const moved = change.get(entry.artSlot);
      if (moved === undefined || typeof entry.id !== "string") return op;
      defShift.set(entry.id, moved);
      return { ...add, entry: { ...entry, size: moved.to } };
    }
    return op;
  });
  // Adds of placements and spawners come after the defs they name, in the genre's own order, but
  // a def may be added later than its spawner, so this runs as a second pass.
  const moved = out.map((op): unknown => {
    const add = opOf(op, "add");
    if (add === null || !isObj(add.entry)) return op;
    const entry = add.entry;
    const def = typeof entry.def === "string" ? defShift.get(entry.def) : undefined;
    if (def === undefined || typeof entry.y !== "number") return op;
    const isPlacement =
      Array.isArray(add.path) && add.path[0] === "levels" && add.path[2] === "placements";
    const isSpawner =
      Array.isArray(add.path) && add.path[0] === "levels" && add.path[2] === "spawners";
    if (!isPlacement && !isSpawner) return op;
    const levelId = String((add.path as unknown[])[1]);
    const level = base.levels.find((candidate) => candidate.id === levelId);
    const height = heightOf(levelId, level?.height ?? 64);
    const y = clampRow(entry.y + shiftOf(def.from, def.to), height);
    const maxAlive =
      isSpawner && typeof entry.maxAlive === "number" && def.to > def.from
        ? Math.max(1, Math.ceil(entry.maxAlive / 2))
        : entry.maxAlive;
    return { ...add, entry: { ...entry, y, ...(isSpawner ? { maxAlive } : {}) } };
  });
  // One set per level and list, not one per entry: a reply holds 64 ops, and the forest has five
  // levels of placements. The list is what the ops leave (base, minus removes, plus adds), with
  // the base entries moved. Only a list that holds a base entry of a resized def is written.
  for (const level of base.levels) {
    const height = heightOf(level.id, level.height);
    for (const kind of ["placements", "spawners"] as const) {
      const at = ["levels", level.id, kind];
      let changed = false;
      const list: unknown[] = [];
      for (const entry of level[kind]) {
        if (removed(at, entry.id)) continue;
        const fields: Obj = { ...entry };
        for (const key of Object.keys(entry)) {
          const now = lastSet(moved, (path) => pathIs(path, ...at, entry.id, key));
          if (now !== undefined) fields[key] = now;
        }
        const shift = defShift.get(entry.def);
        if (shift !== undefined) {
          changed = true;
          fields.y = clampRow(Number(fields.y) + shiftOf(shift.from, shift.to), height);
          if (kind === "spawners" && shift.to > shift.from) {
            fields.maxAlive = Math.max(1, Math.ceil(Number(fields.maxAlive) / 2));
          }
        }
        list.push(fields);
      }
      if (!changed) continue;
      for (const op of moved) {
        const add = opOf(op, "add");
        if (add !== null && pathIs(add.path, ...at)) list.push(add.entry);
      }
      extra.push({ type: "set", path: at, value: list });
    }
  }
  // The hero.
  const hero = change.get(base.player.artSlot);
  if (hero !== undefined) {
    extra.push({ type: "set", path: ["player", "size"], value: hero.to });
    for (const level of base.levels) {
      const now = lastSet(moved, (path) => pathIs(path, "levels", level.id, "start"));
      const start = isObj(now) ? now : level.start;
      const y = typeof start.y === "number" ? start.y : level.start.y;
      extra.push({
        type: "set",
        path: ["levels", level.id, "start"],
        value: {
          x: start.x ?? level.start.x,
          y: clampRow(y + shiftOf(hero.from, hero.to), heightOf(level.id, level.height)),
        },
      });
    }
  }
  return [...moved, ...extra];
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
  const px = slotPx(slot);
  if (px !== null && px !== sprite.size && lockedSlots([], base).has(slot.id)) {
    return `slot ${slot.id} holds shots and needs a ${px} px sprite, and ${String(swap.sprite).slice(0, 24)} is ${sprite.size} px`;
  }
  return `the art of ${String(swap.sprite).slice(0, 24)} did not fit slot ${slot.id}`;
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
