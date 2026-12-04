// The Arcade Shelf games (templates/shelf) and the hidden pattern recipes (templates/patterns),
// loaded at build time. Each file goes through validateRecipe, so a broken file is reported or
// left out instead of crashing the console.
// Spec: arcade-shelf, task 4.3 (design C7, C8). Requirements 4.1, 4.2, 4.4, 7.6, 8.4.
import { cartridgeSizeFns } from "@retrogenie/cartridge";
import type { EditContext, TemplateCatalog, ValidRecipe } from "@retrogenie/schema";
import { SCHEMA_LIMITS, validateRecipe } from "@retrogenie/schema";
import playtestsText from "../../../templates/PLAYTESTS.md?raw";
import patternIndexFile from "../../../templates/patterns/_index.json";
import { parsePlaytests, shippedIds } from "./playtests";

export interface Seed {
  id: string;
  title: string;
  recipe: ValidRecipe;
  // Development shows every game, and this flag gives the "Not play-tested" badge (D-102).
  shipped: boolean;
}

export interface SeedCatalog {
  seeds: readonly Seed[];
  // Paths of files that failed validation. Shown to the developer, never to the player.
  rejected: readonly string[];
}

export interface ShelfOptions {
  readonly playtests: string;
  readonly dev: boolean;
}

const shelfFiles = import.meta.glob<unknown>("../../../templates/shelf/*.json", {
  eager: true,
  import: "default",
});

const patternFiles = import.meta.glob<unknown>("../../../templates/patterns/*.json", {
  eager: true,
  import: "default",
});

const defaultOptions: ShelfOptions = {
  playtests: playtestsText,
  dev: import.meta.env.DEV || import.meta.env.VITE_PLAYTEST_BUILD === "1",
};

const VALIDATION_CONTEXT: EditContext = {
  catalog: [],
  limits: SCHEMA_LIMITS,
  sizeFns: cartridgeSizeFns,
};

function fileId(path: string): string {
  const name = path.slice(path.lastIndexOf("/") + 1);
  return name.endsWith(".json") ? name.slice(0, -".json".length) : name;
}

function isIndexFile(path: string): boolean {
  return fileId(path) === "_index";
}

// Sorted by path, so the order never depends on the bundler's key order.
export function loadSeedCatalog(
  modules: Record<string, unknown> = shelfFiles,
  options: ShelfOptions = defaultOptions,
): SeedCatalog {
  const shipped = shippedIds(parsePlaytests(options.playtests));
  const seeds: Seed[] = [];
  const rejected: string[] = [];
  for (const path of Object.keys(modules).sort()) {
    const result = validateRecipe(modules[path], VALIDATION_CONTEXT);
    if (!result.ok) {
      rejected.push(path);
      continue;
    }
    const id = result.value.templateId;
    const isShipped = shipped.has(id);
    if (!options.dev && !isShipped) continue;
    seeds.push({ id, title: result.value.title, recipe: result.value, shipped: isShipped });
  }
  return { seeds, rejected };
}

// The order the rack shows the shelf games, best first. loadSeedCatalog still sorts by path so the
// loader stays independent of this list. A game missing from the list goes after the listed ones,
// in path order, so a new shelf file never disappears.
export const SHELF_ORDER: readonly string[] = [
  "haunted-forest",
  "graveyard-dash",
  "ghost-flap",
  "pumpkin-patch",
  "star-blaster",
  "candy-muncher",
  "crypt-crawler",
];
export function orderSeeds(seeds: readonly Seed[]): readonly Seed[] {
  const rank = (id: string): number => {
    const at = SHELF_ORDER.indexOf(id);
    return at === -1 ? SHELF_ORDER.length : at;
  };
  // Array.prototype.sort is stable, so unlisted games keep their incoming (path) order.
  return [...seeds].sort((x, y) => rank(x.id) - rank(y.id));
}
interface IndexEntry {
  readonly id: string;
}

function indexEntries(index: unknown): readonly IndexEntry[] {
  if (typeof index !== "object" || index === null) return [];
  const patterns = (index as { patterns?: unknown }).patterns;
  if (!Array.isArray(patterns)) return [];
  return patterns.filter(
    (entry): entry is IndexEntry =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as { id?: unknown }).id === "string",
  );
}

// Pattern recipes in index order. The genie reads them; no picker shows them. A pattern whose
// file is missing or invalid is left out, so the genie never sees a broken template.
export function loadPatternCatalog(
  modules: Record<string, unknown> = patternFiles,
  index: unknown = patternIndexFile,
): TemplateCatalog {
  const byId = new Map<string, unknown>();
  for (const path of Object.keys(modules)) {
    if (isIndexFile(path)) continue;
    byId.set(fileId(path), modules[path]);
  }
  const catalog: { id: string; recipe: ValidRecipe }[] = [];
  for (const entry of indexEntries(index)) {
    const file = byId.get(entry.id);
    if (file === undefined) continue;
    const result = validateRecipe(file, VALIDATION_CONTEXT);
    if (!result.ok) continue;
    catalog.push({ id: entry.id, recipe: result.value });
  }
  return catalog;
}

// The shelf games as genie templates (D-109): level 2 switches to one, then rethemes it. Every valid
// shelf file counts, whether or not it has shipped, because the genie reads a copy and never lists
// the game on the rack. A copy is made on every switch, so the files stay as they are.
export function loadShelfTemplates(modules: Record<string, unknown> = shelfFiles): TemplateCatalog {
  const catalog: { id: string; recipe: ValidRecipe }[] = [];
  for (const path of Object.keys(modules).sort()) {
    if (isIndexFile(path)) continue;
    const result = validateRecipe(modules[path], VALIDATION_CONTEXT);
    if (!result.ok) continue;
    catalog.push({ id: result.value.templateId, recipe: result.value });
  }
  return catalog;
}
