// Tests for the shelf (design C8) with a fake storage. No DOM, no localStorage.
// Spec: cartridge-format, task 1.7. Requirements 4.1 to 4.5, 4.12, 4.13.
import { type Cartridge, encodeCartridge, makeLineage, toShareText } from "@retrogenie/cartridge";
import { describe, expect, it } from "vitest";
import {
  listShelf,
  removeFromShelf,
  SHELF_MAX_ENTRIES,
  type ShelfEntry,
  type ShelfStorage,
  saveToShelf,
} from "./shelf";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

const INDEX_KEY = "rg.shelf.index";
const entryKey = (id: string) => `rg.shelf.${id}`;

const found = loadLegacySeeds().seeds.find((seed) => seed.id === "crypt-crawler");
if (!found) throw new Error("seed crypt-crawler is missing");
// Re-bound so the narrowing reaches the function below.
const baseRecipe = found.recipe;

// Distinct valid cartridges: only the title differs, so every id is different.
function cart(n: number): Cartridge {
  return { recipe: { ...baseRecipe, title: `Cart ${n}` } };
}

function idOf(cartridge: Cartridge): string {
  const encoded = encodeCartridge(cartridge);
  if (!encoded.ok) throw new Error("test cartridge must encode");
  return encoded.value.id;
}

function textOf(cartridge: Cartridge): string {
  const encoded = encodeCartridge(cartridge);
  if (!encoded.ok) throw new Error("test cartridge must encode");
  return toShareText(encoded.value.bytes);
}

interface Faults {
  getItem: boolean;
  getItemKey: string | null;
  setItem: boolean;
  setItemKey: string | null;
  removeItem: boolean;
  keys: boolean;
}

function fakeStorage() {
  const data = new Map<string, string>();
  const faults: Faults = {
    getItem: false,
    getItemKey: null,
    setItem: false,
    setItemKey: null,
    removeItem: false,
    keys: false,
  };
  const storage: ShelfStorage = {
    getItem(key) {
      if (faults.getItem || faults.getItemKey === key) throw new Error("read failed");
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      if (faults.setItem || faults.setItemKey === key) throw new Error("quota");
      data.set(key, value);
    },
    removeItem(key) {
      if (faults.removeItem) throw new Error("remove failed");
      data.delete(key);
    },
    keys() {
      if (faults.keys) throw new Error("keys failed");
      return [...data.keys()];
    },
  };
  const snapshot = () => JSON.stringify([...data.entries()].sort());
  return { storage, data, faults, snapshot };
}

function save(storage: ShelfStorage, cartridge: Cartridge): string {
  const result = saveToShelf(storage, cartridge);
  if (!result.ok) throw new Error(`save failed: ${result.error}`);
  return result.value;
}

const idsOf = (entries: readonly ShelfEntry[]) => entries.map((entry) => entry.id);
const readIndex = (data: Map<string, string>): unknown => JSON.parse(data.get(INDEX_KEY) ?? "null");

describe("shelf constants", () => {
  it("holds at most 24 entries", () => {
    expect(SHELF_MAX_ENTRIES).toBe(24);
  });
});

describe("saveToShelf and listShelf", () => {
  it("returns the cartridge id and lists the saved cartridge with its title", () => {
    const { storage } = fakeStorage();
    const id = save(storage, cart(1));
    expect(id).toBe(idOf(cart(1)));
    const listed = listShelf(storage);
    expect(listed.error).toBeNull();
    expect(listed.entries).toHaveLength(1);
    const entry = listed.entries[0];
    expect(entry?.ok).toBe(true);
    if (entry?.ok) {
      expect(entry.id).toBe(id);
      expect(entry.title).toBe("Cart 1");
      expect(entry.cartridge.recipe.title).toBe("Cart 1");
    }
  });

  it("saving the same game twice leaves exactly one entry", () => {
    const { storage, data } = fakeStorage();
    const first = save(storage, cart(1));
    const second = save(storage, cart(1));
    expect(second).toBe(first);
    expect(listShelf(storage).entries).toHaveLength(1);
    expect(readIndex(data)).toEqual([first]);
  });

  it("keeps the index as a JSON array of ids, newest first", () => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    const b = save(storage, cart(2));
    expect(readIndex(data)).toEqual([b, a]);
    expect(idsOf(listShelf(storage).entries)).toEqual([b, a]);
  });

  it("stores the current game as { recipe } with no lineage (R4.2)", () => {
    const { storage, data } = fakeStorage();
    const id = save(storage, cart(1));
    expect(data.get(entryKey(id))).toBe(textOf({ recipe: cart(1).recipe }));
    const entry = listShelf(storage).entries[0];
    expect(entry?.ok).toBe(true);
    if (entry?.ok) {
      expect(entry.cartridge.lineage).toBeUndefined();
    }
  });

  it("a cartridge from a preview keeps its lineage and its id (R4.12)", () => {
    const { storage, data } = fakeStorage();
    const lineage = makeLineage(cart(1));
    if (!lineage.ok) throw new Error("lineage must build");
    const child: Cartridge = { recipe: cart(2).recipe, lineage: lineage.value };
    const id = save(storage, child);
    expect(id).toBe(idOf(child));
    expect(id).not.toBe(idOf({ recipe: child.recipe }));
    expect(data.get(entryKey(id))).toBe(textOf(child));
    const entry = listShelf(storage).entries[0];
    expect(entry?.ok).toBe(true);
    if (entry?.ok) {
      expect(entry.id).toBe(id);
      expect(entry.cartridge.lineage).toEqual(lineage.value);
    }
  });

  it("saves a bad cartridge as save_failed and stores nothing", () => {
    const { storage, data } = fakeStorage();
    const broken = { recipe: { title: 5 } } as unknown as Cartridge;
    const result = saveToShelf(storage, broken);
    expect(result).toEqual({ ok: false, error: "save_failed" });
    expect(data.size).toBe(0);
  });
});

describe("damaged entries", () => {
  it("lists a garbage entry as damaged beside good ones", () => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    const b = save(storage, cart(2));
    const c = save(storage, cart(3));
    data.set(entryKey(b), "this is not a cartridge");
    const listed = listShelf(storage);
    expect(listed.error).toBeNull();
    expect(idsOf(listed.entries)).toEqual([c, b, a]);
    expect(listed.entries.map((entry) => entry.ok)).toEqual([true, false, true]);
  });

  it("lists an entry whose id differs from its key as damaged", () => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    const b = save(storage, cart(2));
    // Storage is untrusted: A's text under B's key decodes fine but has the wrong id.
    data.set(entryKey(b), textOf(cart(1)));
    const listed = listShelf(storage);
    const byId = new Map(listed.entries.map((entry) => [entry.id, entry.ok]));
    expect(byId.get(a)).toBe(true);
    expect(byId.get(b)).toBe(false);
  });

  it("lists an id that has no stored text as damaged", () => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    data.delete(entryKey(a));
    const listed = listShelf(storage);
    expect(listed.entries).toEqual([{ ok: false, id: a }]);
  });

  it("marks only the entry whose read throws as damaged", () => {
    const { storage, faults } = fakeStorage();
    const a = save(storage, cart(1));
    const b = save(storage, cart(2));
    faults.getItemKey = entryKey(a);
    const listed = listShelf(storage);
    expect(listed.error).toBeNull();
    const byId = new Map(listed.entries.map((entry) => [entry.id, entry.ok]));
    expect(byId.get(a)).toBe(false);
    expect(byId.get(b)).toBe(true);
  });
});

describe("throwing storage", () => {
  it("maps a throwing setItem to save_failed and leaves every stored value alone", () => {
    const { storage, faults, snapshot } = fakeStorage();
    save(storage, cart(1));
    const before = snapshot();
    faults.setItem = true;
    expect(saveToShelf(storage, cart(2))).toEqual({ ok: false, error: "save_failed" });
    expect(snapshot()).toBe(before);
  });

  it("keeps the previous index when only the index write throws", () => {
    const { storage, faults, data } = fakeStorage();
    const a = save(storage, cart(1));
    const indexBefore = data.get(INDEX_KEY);
    faults.setItemKey = INDEX_KEY;
    expect(saveToShelf(storage, cart(2))).toEqual({ ok: false, error: "save_failed" });
    expect(data.get(INDEX_KEY)).toBe(indexBefore);
    faults.setItemKey = null;
    const listed = listShelf(storage);
    const first = listed.entries.find((entry) => entry.id === a);
    expect(first?.ok).toBe(true);
  });

  it("maps a throwing read during a save to save_failed and changes nothing", () => {
    const { storage, faults, snapshot } = fakeStorage();
    save(storage, cart(1));
    const before = snapshot();
    faults.getItem = true;
    expect(saveToShelf(storage, cart(2))).toEqual({ ok: false, error: "save_failed" });
    expect(snapshot()).toBe(before);
  });

  it("maps a throwing getItem on open to an empty list and open_failed", () => {
    const { storage, faults, snapshot } = fakeStorage();
    save(storage, cart(1));
    const before = snapshot();
    faults.getItem = true;
    expect(listShelf(storage)).toEqual({ entries: [], error: "open_failed" });
    expect(snapshot()).toBe(before);
  });

  it("maps a throwing keys() on open to an empty list and open_failed", () => {
    const { storage, faults, snapshot } = fakeStorage();
    save(storage, cart(1));
    const before = snapshot();
    faults.keys = true;
    expect(listShelf(storage)).toEqual({ entries: [], error: "open_failed" });
    expect(snapshot()).toBe(before);
  });

  it("maps a throwing remove to save_failed", () => {
    const { storage, faults } = fakeStorage();
    const a = save(storage, cart(1));
    faults.removeItem = true;
    expect(removeFromShelf(storage, a)).toEqual({ ok: false, error: "save_failed" });
  });

  it("leaves everything alone when the index write of a remove throws", () => {
    const { storage, faults, snapshot } = fakeStorage();
    const a = save(storage, cart(1));
    const before = snapshot();
    faults.setItem = true;
    expect(removeFromShelf(storage, a)).toEqual({ ok: false, error: "save_failed" });
    expect(snapshot()).toBe(before);
  });

  it("never throws, whatever the storage does", () => {
    const { storage, faults } = fakeStorage();
    faults.getItem = true;
    faults.setItem = true;
    faults.removeItem = true;
    faults.keys = true;
    expect(() => saveToShelf(storage, cart(1))).not.toThrow();
    expect(() => listShelf(storage)).not.toThrow();
    expect(() => removeFromShelf(storage, idOf(cart(1)))).not.toThrow();
  });
});

describe("a full shelf (R4.13)", () => {
  function fillShelf(storage: ShelfStorage): string[] {
    const ids: string[] = [];
    for (let n = 1; n <= SHELF_MAX_ENTRIES; n += 1) ids.push(save(storage, cart(n)));
    return ids;
  }

  it("refuses the 25th cartridge with shelf_full and changes nothing", () => {
    const { storage, snapshot } = fakeStorage();
    fillShelf(storage);
    const before = snapshot();
    expect(saveToShelf(storage, cart(SHELF_MAX_ENTRIES + 1))).toEqual({
      ok: false,
      error: "shelf_full",
    });
    expect(snapshot()).toBe(before);
    expect(listShelf(storage).entries).toHaveLength(SHELF_MAX_ENTRIES);
  });

  it("still accepts a cartridge that is already on the full shelf", () => {
    const { storage } = fakeStorage();
    const ids = fillShelf(storage);
    expect(saveToShelf(storage, cart(5))).toEqual({ ok: true, value: ids[4] });
    expect(listShelf(storage).entries).toHaveLength(SHELF_MAX_ENTRIES);
  });

  it("Remove works on a full shelf, deletes only that entry, and frees a slot", () => {
    const { storage, data } = fakeStorage();
    const ids = fillShelf(storage);
    const victim = ids[9] ?? "";
    expect(removeFromShelf(storage, victim)).toEqual({ ok: true, value: null });
    expect(data.has(entryKey(victim))).toBe(false);
    const remaining = idsOf(listShelf(storage).entries);
    expect(remaining).toHaveLength(SHELF_MAX_ENTRIES - 1);
    expect([...remaining].sort()).toEqual(ids.filter((id) => id !== victim).sort());
    expect(saveToShelf(storage, cart(SHELF_MAX_ENTRIES + 1)).ok).toBe(true);
  });
});

describe("removeFromShelf", () => {
  it("deletes only the named entry", () => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    const b = save(storage, cart(2));
    const c = save(storage, cart(3));
    expect(removeFromShelf(storage, b)).toEqual({ ok: true, value: null });
    expect(data.has(entryKey(b))).toBe(false);
    expect(data.has(entryKey(a))).toBe(true);
    expect(data.has(entryKey(c))).toBe(true);
    expect(readIndex(data)).toEqual([c, a]);
  });

  it("removes a damaged entry and keeps the good ones", () => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    const b = save(storage, cart(2));
    data.set(entryKey(b), "garbage");
    expect(removeFromShelf(storage, b)).toEqual({ ok: true, value: null });
    expect(data.has(entryKey(b))).toBe(false);
    const listed = listShelf(storage);
    expect(listed.entries.map((entry) => entry.id)).toEqual([a]);
    expect(listed.entries[0]?.ok).toBe(true);
  });

  it("removes a damaged entry that the index does not list", () => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    const orphan = idOf(cart(2));
    data.set(entryKey(orphan), "garbage");
    expect(removeFromShelf(storage, orphan)).toEqual({ ok: true, value: null });
    expect(data.has(entryKey(orphan))).toBe(false);
    expect(idsOf(listShelf(storage).entries)).toEqual([a]);
  });
});

describe("a damaged index and orphan entries", () => {
  it.each([
    ["text that is not JSON", "not json at all"],
    ["a JSON object", '{"a":1}'],
    ["an array of numbers", "[1,2,3]"],
    ["an array of short strings", '["short"]'],
  ])("treats %s as an empty index and recovers the stored entries", (_name, text) => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    const b = save(storage, cart(2));
    data.set(INDEX_KEY, text);
    const listed = listShelf(storage);
    expect(listed.error).toBeNull();
    expect([...idsOf(listed.entries)].sort()).toEqual([a, b].sort());
    expect(listed.entries.every((entry) => entry.ok)).toBe(true);
  });

  it("recovers an entry that an interrupted save left without an index line", () => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    const orphan = idOf(cart(2));
    data.set(entryKey(orphan), textOf(cart(2)));
    const listed = listShelf(storage);
    expect(idsOf(listed.entries)).toEqual([a, orphan]);
    expect(listed.entries.every((entry) => entry.ok)).toBe(true);
  });

  it("recovers every entry when the index key is missing", () => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    const b = save(storage, cart(2));
    data.delete(INDEX_KEY);
    expect([...idsOf(listShelf(storage).entries)].sort()).toEqual([a, b].sort());
  });

  it("ignores keys that are not shelf entries", () => {
    const { storage, data } = fakeStorage();
    const a = save(storage, cart(1));
    data.set("other.key", "x");
    data.set("rg.shelf.short", "x");
    expect(idsOf(listShelf(storage).entries)).toEqual([a]);
  });

  it("lists an empty shelf as no entries and no error", () => {
    const { storage } = fakeStorage();
    expect(listShelf(storage)).toEqual({ entries: [], error: null });
  });
});
