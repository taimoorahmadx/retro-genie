// Test-only helper (not exported from index.ts): turns a full seed recipe into the compact form the
// model sends, so tests can run seed -> toCompact -> expandCompose -> validateRecipe.
// Spec: ai-edit-pipeline, task 1.4 (design C4, "Feasibility check").
import type { Recipe } from "@retrogenie/schema";
import type { CompactRecipe } from "../compact-compose";

// Library ids are `<templateId>.<assetOrSlotId>`.
const libraryId = (templateId: string, id: string): string => `${templateId}.${id}`;

export const toCompact = (seed: Recipe): CompactRecipe => {
  const {
    schemaVersion: _schemaVersion,
    engine: _engine,
    engineVersion: _engineVersion,
    templateId,
    assets: _assets,
    artSlots,
    audioSlots,
    levels,
    skin,
    ...rest
  } = seed;
  const compact = {
    ...rest,
    skin: { palette: skin.palette, labelStyle: skin.labelStyle },
    levels: levels.map((level) => ({
      ...level,
      legend: level.legend.map((entry) => ({ ...entry, tile: libraryId(templateId, entry.tile) })),
      solidTiles: level.solidTiles.map((tile) => libraryId(templateId, tile)),
    })),
    art: artSlots.map((slot) => ({ id: slot.id, sprite: libraryId(templateId, slot.id) })),
    sounds: audioSlots.map((slot) => {
      if (slot.preset === null) {
        throw new Error(`audio slot ${slot.id} of ${templateId} has no preset`);
      }
      return { id: slot.id, preset: slot.preset };
    }),
  };
  return structuredClone(compact) as unknown as CompactRecipe;
};
