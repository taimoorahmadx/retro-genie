// The four seed games, loaded from templates/*.json at build time. Each file goes through
// validateRecipe, so a broken seed is reported instead of crashing the console.
import type { ValidRecipe } from "@retrogenie/schema";
import { SCHEMA_LIMITS, validateRecipe } from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";

export interface Seed {
  id: string;
  title: string;
  recipe: ValidRecipe;
}

export interface SeedCatalog {
  seeds: readonly Seed[];
  // Paths of files that failed validation. Shown to the developer, never to the player.
  rejected: readonly string[];
}

const files = import.meta.glob<unknown>("../../../templates/*.json", {
  eager: true,
  import: "default",
});

export function loadSeedCatalog(modules: Record<string, unknown> = files): SeedCatalog {
  const seeds: Seed[] = [];
  const rejected: string[] = [];
  // Sorted by path so the picker order never depends on bundler key order.
  for (const path of Object.keys(modules).sort()) {
    const result = validateRecipe(modules[path], {
      catalog: [],
      limits: SCHEMA_LIMITS,
      sizeFns: standInSizeFns,
    });
    if (result.ok) {
      seeds.push({ id: result.value.templateId, title: result.value.title, recipe: result.value });
    } else {
      rejected.push(path);
    }
  }
  return { seeds, rejected };
}
