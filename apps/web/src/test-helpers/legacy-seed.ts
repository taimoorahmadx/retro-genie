// Test helper: the four frozen legacy recipes in templates/*.json (D-95), validated like the app
// validates a recipe. The app no longer loads them; web tests use them as stable fixtures.
// Spec: arcade-shelf, task 4.3. Requirements 4.1, 10.9.
import { cartridgeSizeFns } from "@retrogenie/cartridge";
import type { ValidRecipe } from "@retrogenie/schema";
import { SCHEMA_LIMITS, validateRecipe } from "@retrogenie/schema";

export interface LegacySeed {
  id: string;
  title: string;
  recipe: ValidRecipe;
}

export interface LegacySeeds {
  seeds: readonly LegacySeed[];
  rejected: readonly string[];
}

// Only the files directly in templates/, so shelf/ and patterns/ never match.
const files = import.meta.glob<unknown>("../../../../templates/*.json", {
  eager: true,
  import: "default",
});

export function loadLegacySeeds(modules: Record<string, unknown> = files): LegacySeeds {
  const seeds: LegacySeed[] = [];
  const rejected: string[] = [];
  // Sorted by path, the order the old catalog used.
  for (const path of Object.keys(modules).sort()) {
    const result = validateRecipe(modules[path], {
      catalog: [],
      limits: SCHEMA_LIMITS,
      sizeFns: cartridgeSizeFns,
    });
    if (result.ok) {
      seeds.push({ id: result.value.templateId, title: result.value.title, recipe: result.value });
    } else {
      rejected.push(path);
    }
  }
  return { seeds, rejected };
}
