import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  type EditContext,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { type AssetLibrary, createAssetLibrary } from "../asset-library";
import type { DirectorForm } from "../director";

// Real templates and the real asset library, for the genre, assembler and wish tests.

const fromHere = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const readJson = (path: string): unknown => JSON.parse(readFileSync(fromHere(path), "utf8"));

const BASE_CTX = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns } as const;

const TEMPLATE_PATHS: readonly (readonly [string, string])[] = [
  ["pumpkin-patch", "shelf"],
  ["graveyard-dash", "shelf"],
  ["ghost-flap", "shelf"],
  ["haunted-forest", "shelf"],
  ["candy-muncher", "shelf"],
  ["crypt-crawler", "shelf"],
  ["shoot-bats", "patterns"],
  ["dash-escape", "patterns"],
  ["rival-race", "patterns"],
];

export const templateJson = (id: string): unknown => {
  const entry = TEMPLATE_PATHS.find(([name]) => name === id);
  if (entry === undefined) throw new Error(`no template ${id}`);
  return readJson(`../../../../templates/${entry[1]}/${id}.json`);
};

let cachedCtx: EditContext | undefined;
export function genreCtx(): EditContext {
  if (cachedCtx !== undefined) return cachedCtx;
  const catalog: { id: string; recipe: ValidRecipe }[] = [];
  for (const [id] of TEMPLATE_PATHS) {
    const result = validateRecipe(templateJson(id), BASE_CTX);
    if (!result.ok) throw new Error(`template ${id} is not valid`);
    catalog.push({ id, recipe: result.value });
  }
  cachedCtx = { catalog, limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };
  return cachedCtx;
}

let cachedLibrary: AssetLibrary | undefined;
export function realLibrary(): AssetLibrary {
  cachedLibrary ??= createAssetLibrary(readJson("../../generated/asset-library.json"));
  return cachedLibrary;
}

export const baseRecipe = (id: string): ValidRecipe => {
  const entry = genreCtx().catalog.find((candidate) => candidate.id === id);
  if (entry === undefined) throw new Error(`no template ${id}`);
  return entry.recipe;
};

// A sanitized-looking form. Tests change the fields they care about.
export const makeForm = (overrides: Partial<DirectorForm> = {}): DirectorForm => ({
  intent: "new_game",
  archetype: "catcher",
  setting: "swamp",
  title: "Swamp Snacks",
  hero: "",
  good: "",
  bad: "",
  shot: "",
  counterLabel: "flies",
  extras: [],
  pace: "normal",
  goalCount: 15,
  say: "Ribbit! Catch the flies, dodge the wasps.",
  refusalReason: "",
  refusalOffer: "",
  ...overrides,
});
