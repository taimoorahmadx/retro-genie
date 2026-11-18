import type { EditContext, TemplateCatalog, ValidRecipe } from "@retrogenie/schema";
import { SCHEMA_LIMITS, validateRecipe } from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import catPizzaRace from "../../../templates/cat-pizza-race.json";
import cryptCrawler from "../../../templates/crypt-crawler.json";
import fallingPumpkins from "../../../templates/falling-pumpkins.json";
import hauntedForestRunner from "../../../templates/haunted-forest-runner.json";

// Spec: ai-edit-pipeline, task 1.6 (design C8, "Workers Free note"). The four seed games are
// validated once per isolate, on first use. A broken seed is a bug, so it throws.
const SEED_FILES: readonly unknown[] = [
  catPizzaRace,
  cryptCrawler,
  fallingPumpkins,
  hauntedForestRunner,
];

let cached: EditContext | undefined;

export function seedEditContext(): EditContext {
  if (cached !== undefined) return cached;
  const base: EditContext = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };
  const catalog: { id: string; recipe: ValidRecipe }[] = [];
  for (const file of SEED_FILES) {
    const result = validateRecipe(file, base);
    if (!result.ok) throw new Error("a bundled seed template failed validation");
    catalog.push({ id: result.value.templateId, recipe: result.value });
  }
  const sorted: TemplateCatalog = catalog.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  cached = { ...base, catalog: sorted };
  return cached;
}
