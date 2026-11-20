// The shelf (design C8): saved cartridges in browser storage, reached through an injected port
// so the logic runs in Node. Storage is untrusted: every read is decoded and its id checked.
// Spec: cartridge-format, task 1.7. Requirements 4.1 to 4.5, 4.12, 4.13.
import {
  type Cartridge,
  type CartridgeId,
  decodeCartridge,
  encodeCartridge,
  type Result,
  toShareText,
} from "@retrogenie/cartridge";
import type { ValidRecipe } from "@retrogenie/schema";

export interface ShelfStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  keys(): readonly string[];
}

export type ShelfError = "save_failed" | "open_failed" | "shelf_full";

export const SHELF_MAX_ENTRIES = 24;

export type ShelfEntry =
  | {
      readonly ok: true;
      readonly id: CartridgeId;
      readonly title: string;
      readonly cartridge: Cartridge<ValidRecipe>;
    }
  | { readonly ok: false; readonly id: CartridgeId };

const INDEX_KEY = "rg.shelf.index";
const ENTRY_PREFIX = "rg.shelf.";
const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const ENTRY_KEY_PATTERN = /^rg\.shelf\.[A-Za-z0-9_-]{22}$/;

const entryKey = (id: CartridgeId): string => `${ENTRY_PREFIX}${id}`;

// A missing, damaged, or non-array index reads as empty. Entries are recovered by key later.
function parseIndex(text: string | null): CartridgeId[] {
  if (text === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const ids: CartridgeId[] = [];
  for (const item of parsed) {
    if (typeof item !== "string" || !ID_PATTERN.test(item)) return [];
    if (!ids.includes(item)) ids.push(item);
  }
  return ids;
}

export function saveToShelf(
  storage: ShelfStorage,
  cartridge: Cartridge,
): Result<CartridgeId, ShelfError> {
  try {
    const encoded = encodeCartridge(cartridge);
    if (!encoded.ok) return { ok: false, error: "save_failed" };
    const id = encoded.value.id;
    const text = toShareText(encoded.value.bytes);
    const index = parseIndex(storage.getItem(INDEX_KEY));
    if (index.includes(id)) {
      storage.setItem(entryKey(id), text);
      return { ok: true, value: id };
    }
    // A full shelf refuses the save rather than dropping a kid's game silently (R4.13).
    if (index.length >= SHELF_MAX_ENTRIES) return { ok: false, error: "shelf_full" };
    // The entry goes first, so an index that names it never points at missing text.
    storage.setItem(entryKey(id), text);
    storage.setItem(INDEX_KEY, JSON.stringify([id, ...index]));
    return { ok: true, value: id };
  } catch {
    return { ok: false, error: "save_failed" };
  }
}

function readEntry(storage: ShelfStorage, id: CartridgeId): ShelfEntry {
  try {
    const text = storage.getItem(entryKey(id));
    if (text === null) return { ok: false, id };
    const decoded = decodeCartridge(text);
    if (!decoded.ok || decoded.value.id !== id) return { ok: false, id };
    return {
      ok: true,
      id,
      title: decoded.value.cartridge.recipe.title,
      cartridge: decoded.value.cartridge,
    };
  } catch {
    return { ok: false, id };
  }
}

export function listShelf(storage: ShelfStorage): {
  readonly entries: readonly ShelfEntry[];
  readonly error: ShelfError | null;
} {
  let ids: CartridgeId[];
  try {
    ids = parseIndex(storage.getItem(INDEX_KEY));
    // Entries the index does not list (an interrupted save) are recovered at the end.
    for (const key of storage.keys()) {
      if (!ENTRY_KEY_PATTERN.test(key)) continue;
      const id = key.slice(ENTRY_PREFIX.length);
      if (!ids.includes(id)) ids.push(id);
    }
  } catch {
    return { entries: [], error: "open_failed" };
  }
  return { entries: ids.map((id) => readEntry(storage, id)), error: null };
}

export function removeFromShelf(storage: ShelfStorage, id: CartridgeId): Result<null, ShelfError> {
  try {
    // The index goes first, so a failed removal never leaves an index that points at a deleted entry.
    const index = parseIndex(storage.getItem(INDEX_KEY));
    if (index.includes(id)) {
      storage.setItem(INDEX_KEY, JSON.stringify(index.filter((item) => item !== id)));
    }
    storage.removeItem(entryKey(id));
    return { ok: true, value: null };
  } catch {
    return { ok: false, error: "save_failed" };
  }
}
