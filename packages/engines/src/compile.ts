// Builds the immutable compiled game that every state shares by reference. Only the tables that
// task 5.1 reads are here; later tasks add their id-resolved tables.
// Spec: game-schema-and-template-system, task 5.1. Requirements 7.1, 7.12, 7.13.
import { hashBytes, type SoundBank } from "@retrogenie/console";
import type { ValidRecipe } from "@retrogenie/schema";
import { convertAssets } from "./assets";

export interface CompiledGame {
  readonly engineVersion: number;
  // Hash of the canonical recipe JSON, so two recipes that differ anywhere never share it.
  readonly defHash: number;
  // Distinct flag names from set_flag actions and flag_is conditions, sorted by code unit.
  readonly flagNames: readonly string[];
  readonly tileBank: Uint8Array;
  readonly soundBank: SoundBank;
}

// Object keys are sorted at every level, so the text does not depend on key insertion order.
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  const members = Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`);
  return `{${members.join(",")}}`;
}

function flagNamesOf(recipe: ValidRecipe): string[] {
  const names = new Set<string>();
  for (const rule of recipe.rules) {
    if (rule.condition !== null && rule.condition.type === "flag_is") {
      names.add(rule.condition.flag);
    }
    for (const action of rule.actions) {
      if (action.type === "set_flag") names.add(action.flag);
    }
  }
  return [...names].sort();
}

export function compileRecipe(recipe: ValidRecipe): CompiledGame {
  const assets = convertAssets(recipe);
  return Object.freeze({
    engineVersion: recipe.engineVersion,
    defHash: hashBytes(new TextEncoder().encode(canonicalJson(recipe))),
    flagNames: Object.freeze(flagNamesOf(recipe)),
    tileBank: assets.tileBank,
    soundBank: assets.soundBank,
  });
}
