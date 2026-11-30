import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { seedEditContext, seedPatternCatalog } from "./seeds";

// Spec: arcade-shelf, task 4.1. Requirements 8.1, 8.4, 5.5, 10.9 (design C7, `apps/api`).
// The genie catalog holds exactly the Pattern_Recipes, in `_index.json` order, and the static
// import list in seeds.ts cannot drift from the files in templates/patterns/.

const fromHere = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const REPO_ROOT = fromHere("../../../");
const PATTERNS_DIR = join(REPO_ROOT, "templates/patterns");
const SHELF_DIR = join(REPO_ROOT, "templates/shelf");
const SEEDS_SOURCE = readFileSync(fromHere("./seeds.ts"), "utf8");

interface IndexFile {
  readonly defaultId: string;
  readonly patterns: readonly { readonly id: string }[];
}
const INDEX: IndexFile = JSON.parse(readFileSync(join(PATTERNS_DIR, "_index.json"), "utf8"));
const INDEX_IDS: readonly string[] = INDEX.patterns.map((entry) => entry.id);

// The Wave 1 Shelf_Ids (design D-95). Since D-109 they are in the genie catalog after the patterns,
// so level 2 can switch to them. They are still not patterns: the pattern catalog never lists them.
const WAVE_1_SHELF_IDS: readonly string[] = [
  "haunted-forest",
  "crypt-crawler",
  "pumpkin-patch",
  "ghost-flap",
  "graveyard-dash",
  "candy-muncher",
  "star-blaster",
];
// The four legacy seeds. Their files stay as fixtures, but the app no longer loads them (R8.4).
const LEGACY_SEED_IDS: readonly string[] = [
  "haunted-forest-runner",
  "crypt-crawler",
  "falling-pumpkins",
  "cat-pizza-race",
];

describe("seedEditContext catalog (R8.1, D-109)", () => {
  it("starts with the pattern ids of _index.json, in index order", () => {
    const ids = seedEditContext().catalog.map((entry) => entry.id);
    expect(ids.slice(0, INDEX_IDS.length)).toEqual(INDEX_IDS);
  });
  it("holds the 11 patterns and then the 7 shelf games", () => {
    const ids = seedEditContext().catalog.map((entry) => entry.id);
    expect(ids).toHaveLength(18);
    expect(ids.slice(INDEX_IDS.length)).toEqual(WAVE_1_SHELF_IDS);
  });

  it("each catalog recipe carries its own id as templateId", () => {
    for (const entry of seedEditContext().catalog) {
      expect(entry.recipe.templateId).toBe(entry.id);
    }
  });

  it("keeps its cache: a second call returns the same context", () => {
    expect(seedEditContext()).toBe(seedEditContext());
  });
});

describe("seedPatternCatalog (R8.1)", () => {
  it("lists the index ids in order and keeps the index default id", () => {
    const patterns = seedPatternCatalog();
    expect(patterns.entries.map((entry) => entry.id)).toEqual(INDEX_IDS);
    expect(patterns.defaultId).toBe(INDEX.defaultId);
  });

  it("matches the pattern ids at the start of the edit context catalog", () => {
    expect(seedPatternCatalog().entries.map((entry) => entry.id)).toEqual(
      seedEditContext()
        .catalog.slice(0, INDEX_IDS.length)
        .map((entry) => entry.id),
    );
  });
});

describe("shelf games in the catalog, no legacy seed (D-109, R8.4)", () => {
  it.each(WAVE_1_SHELF_IDS)("the Shelf_Id %s is a catalog id but not a pattern", (shelfId) => {
    expect(seedEditContext().catalog.map((entry) => entry.id)).toContain(shelfId);
    expect(seedPatternCatalog().entries.map((entry) => entry.id)).not.toContain(shelfId);
  });
  it.each(LEGACY_SEED_IDS.filter((id) => !WAVE_1_SHELF_IDS.includes(id)))(
    "the legacy seed id %s is not a catalog id",
    (legacyId) => {
      expect(seedEditContext().catalog.map((entry) => entry.id)).not.toContain(legacyId);
    },
  );
  it("seeds.ts imports files only from templates/patterns/ and templates/shelf/", () => {
    const imports = [...SEEDS_SOURCE.matchAll(/from\s+["']([^"']*templates\/[^"']*)["']/g)].map(
      (match) => match[1] as string,
    );
    expect(imports.length).toBeGreaterThan(0);
    for (const path of imports) {
      expect(path.includes("templates/patterns/") || path.includes("templates/shelf/")).toBe(true);
    }
  });
});
describe("the shelf games are served unchanged (D-109)", () => {
  it.each(WAVE_1_SHELF_IDS)("the catalog recipe of %s is its shelf file", (shelfId) => {
    const file = JSON.parse(readFileSync(join(SHELF_DIR, `${shelfId}.json`), "utf8"));
    const entry = seedEditContext().catalog.find((candidate) => candidate.id === shelfId);
    expect(JSON.parse(JSON.stringify(entry?.recipe))).toEqual(file);
  });
  it("the static import list equals the files in templates/shelf/", () => {
    const imported = [
      ...SEEDS_SOURCE.matchAll(/from\s+["'][^"']*templates\/shelf\/([^"'/]+\.json)["']/g),
    ]
      .map((match) => match[1] as string)
      .sort();
    const onDisk = readdirSync(SHELF_DIR)
      .filter((name) => name.endsWith(".json"))
      .sort();
    expect(imported).toEqual(onDisk);
  });
});
describe("the static import list equals the files in templates/patterns/ (R8.1, R10.9)", () => {
  const importedFiles = (): string[] =>
    [...SEEDS_SOURCE.matchAll(/from\s+["'][^"']*templates\/patterns\/([^"'/]+\.json)["']/g)]
      .map((match) => match[1] as string)
      .sort();

  it("lists every pattern file and the index, and nothing else", () => {
    const onDisk = readdirSync(PATTERNS_DIR)
      .filter((name) => name.endsWith(".json") && name !== "_index.json")
      .sort();
    const imported = importedFiles().filter((name) => name !== "_index.json");
    expect(imported).toEqual(onDisk);
  });

  it("imports _index.json exactly once", () => {
    expect(importedFiles().filter((name) => name === "_index.json")).toHaveLength(1);
  });

  it("the files on disk are exactly the index ids plus _index.json", () => {
    const onDisk = readdirSync(PATTERNS_DIR)
      .filter((name) => name.endsWith(".json") && name !== "_index.json")
      .map((name) => name.slice(0, -".json".length))
      .sort();
    expect(onDisk).toEqual([...INDEX_IDS].sort());
  });
});
