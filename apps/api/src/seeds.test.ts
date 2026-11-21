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
const SEEDS_SOURCE = readFileSync(fromHere("./seeds.ts"), "utf8");

interface IndexFile {
  readonly defaultId: string;
  readonly patterns: readonly { readonly id: string }[];
}
const INDEX: IndexFile = JSON.parse(readFileSync(join(PATTERNS_DIR, "_index.json"), "utf8"));
const INDEX_IDS: readonly string[] = INDEX.patterns.map((entry) => entry.id);

// The Wave 1 Shelf_Ids (design D-95). They are Shelf_Games, never patterns (R5.5).
const WAVE_1_SHELF_IDS: readonly string[] = [
  "haunted-forest",
  "crypt-crawler",
  "pumpkin-patch",
  "ghost-flap",
  "graveyard-dash",
  "candy-muncher",
];
// The four legacy seeds. Their files stay as fixtures, but the app no longer loads them (R8.4).
const LEGACY_SEED_IDS: readonly string[] = [
  "haunted-forest-runner",
  "crypt-crawler",
  "falling-pumpkins",
  "cat-pizza-race",
];

describe("seedEditContext catalog (R8.1)", () => {
  it("holds the pattern ids of _index.json, in index order", () => {
    const ids = seedEditContext().catalog.map((entry) => entry.id);
    expect(ids).toEqual(INDEX_IDS);
  });

  it("holds 11 patterns", () => {
    expect(seedEditContext().catalog).toHaveLength(11);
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

  it("matches the ids of the edit context catalog", () => {
    expect(seedPatternCatalog().entries.map((entry) => entry.id)).toEqual(
      seedEditContext().catalog.map((entry) => entry.id),
    );
  });
});

describe("no Shelf_Game and no legacy seed in the catalog (R5.5, R8.1, R8.4)", () => {
  it.each(WAVE_1_SHELF_IDS)("the Shelf_Id %s is not a catalog id", (shelfId) => {
    expect(seedEditContext().catalog.map((entry) => entry.id)).not.toContain(shelfId);
    expect(seedPatternCatalog().entries.map((entry) => entry.id)).not.toContain(shelfId);
  });

  it.each(LEGACY_SEED_IDS)("the legacy seed id %s is not a catalog id", (legacyId) => {
    expect(seedEditContext().catalog.map((entry) => entry.id)).not.toContain(legacyId);
  });

  it("seeds.ts imports no file from templates/ outside templates/patterns/", () => {
    const imports = [...SEEDS_SOURCE.matchAll(/from\s+["']([^"']*templates\/[^"']*)["']/g)].map(
      (match) => match[1] as string,
    );
    expect(imports.length).toBeGreaterThan(0);
    for (const path of imports) expect(path).toContain("templates/patterns/");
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
