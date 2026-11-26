import type { Recipe, ValidRecipe } from "@retrogenie/schema";
import type { AssetLibrary, SpriteRole, TileRole } from "../asset-library";
import type { Archetype, DirectorForm } from "../director";
import type { SettingDef } from "../settings";

// Genre Functions (D-111): a genre takes the sanitized Director form and the resolved art, and
// builds the edit ops that turn one tuned base template into the player's game.

export type { SpriteRole, TileRole };

export type SlotName = "hero" | "good" | "bad" | "shot";

export interface SlotSpec {
  readonly artSlots: readonly string[]; // art slot ids in the base template that this noun reskins
  // The sprite sizes this slot takes, the base template's own size first. A sprite of another
  // size resizes the slot and every entity that uses it (see retheme.ts), so a 16 px UFO can
  // take an 8 px hero slot. A slot of shots lists only 8: bullets are many and small.
  readonly sizes: readonly (8 | 16)[];
  readonly roles: readonly SpriteRole[]; // used from phase 3; ignored while library sprites have no roles
  readonly fallback: string; // library sprite id that looks right in this base (often its current art)
}

export interface ResolvedArt {
  readonly hero: string;
  readonly good: string;
  readonly bad: string;
  readonly shot: string | null;
}

// `used` is what is shown instead of the noun, in words.
export interface ArtNote {
  readonly slot: SlotName;
  readonly noun: string;
  readonly used: string;
}

export interface GenreInput {
  readonly form: DirectorForm; // sanitized
  readonly art: ResolvedArt;
  readonly setting: SettingDef;
  readonly base: Recipe; // the base template (after `prepare`, if the genre has one), read-only
  readonly library: AssetLibrary;
  readonly variant: number; // 0..variants-1
}

export interface GenreDef {
  readonly id: Archetype;
  readonly baseTemplateId: string;
  readonly slots: {
    readonly hero: SlotSpec;
    readonly good: SlotSpec;
    readonly bad: SlotSpec;
    readonly shot?: SlotSpec;
  };
  // Base template tile asset id to the role of that tile. The assembler swaps the rows of each
  // for the setting's tile of that role, keeping the id, so levels and solidTiles stay as they are.
  readonly tileRoles: Readonly<Record<string, TileRole>>;
  readonly variants: number; // >= 1; a variant may change spawner timing or start position, never level geometry
  readonly controlsHint: string; // at most 20 chars, e.g. "B to shoot!"
  // A copy of the catalog template with whatever the genre needs before art is swapped in, for
  // example an art slot the template lacks. Absent: the template as it is.
  prepare?(base: Recipe): Recipe;
  build(input: GenreInput): readonly unknown[]; // edit ops on base; may include swap_art ops
  invariants(recipe: ValidRecipe): string | null; // null = ok, else a reason
}
