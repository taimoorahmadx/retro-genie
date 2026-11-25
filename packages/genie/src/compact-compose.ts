import { type EditOp, type Recipe, SCHEMA_LIMITS, SFX_PRESET_IDS } from "@retrogenie/schema";
import { recipeJsonSchema } from "@retrogenie/schema/json-schema";
import { z } from "zod";
import { type AssetLibrary, isBlankSprite } from "./asset-library";
import { closestId, type IdCandidate, repairCompose, type SlotSizes } from "./repair-compose";
import type { GenieError, Result } from "./types";
// Spec: ai-edit-pipeline, task 1.4. Requirements 3.5 to 3.7, 3.10, 4.3 (design C4).
// The model sends a compact recipe: art, sounds, and level tiles are library ids. expandCompose
// fills in the schema fields. Pure and total: hostile input returns errors, never throws.

export type ComposeOp = Extract<EditOp, { type: "compose" }>;

export interface CompactLegendEntry {
  readonly ch: string;
  readonly tile: string;
}

export type CompactLevel = Omit<Recipe["levels"][number], "legend" | "solidTiles"> & {
  readonly legend: readonly CompactLegendEntry[];
  readonly solidTiles: readonly string[];
};

export type CompactRecipe = Omit<
  Recipe,
  | "schemaVersion"
  | "engine"
  | "engineVersion"
  | "templateId"
  | "title"
  | "assets"
  | "artSlots"
  | "audioSlots"
  | "levels"
  | "skin"
> & {
  readonly title?: string;
  readonly skin: {
    readonly palette: Recipe["skin"]["palette"];
    readonly labelStyle?: Recipe["skin"]["labelStyle"];
  };
  readonly levels: readonly CompactLevel[];
  readonly art: readonly { readonly id: string; readonly sprite: string }[];
  readonly sounds: readonly { readonly id: string; readonly preset: string }[];
};

// Fields the model must send. Presence is checked with Object.hasOwn, because a z.unknown field
// accepts a missing key.
const REQUIRED_KEYS = [
  "world",
  "player",
  "counters",
  "entityDefs",
  "rules",
  "winGoals",
  "loseGoals",
  "levels",
  "art",
  "sounds",
  "skin",
  "startingItems",
] as const;

// Every compact key is named here. Unknown keys fail, so a full recipe with `assets` is rejected.
// Values the expander does not look at stay z.unknown and are checked by applyOps.
const shellSchema = z.strictObject({
  title: z.string().optional(),
  world: z.unknown(),
  player: z.unknown(),
  counters: z.unknown(),
  entityDefs: z.unknown(),
  rules: z.unknown(),
  winGoals: z.unknown(),
  loseGoals: z.unknown(),
  levels: z.array(
    z.looseObject({
      legend: z.array(z.strictObject({ ch: z.string(), tile: z.string() })),
      solidTiles: z.array(z.string()),
    }),
  ),
  art: z.array(z.strictObject({ id: z.string(), sprite: z.string() })),
  sounds: z.array(z.strictObject({ id: z.string(), preset: z.string() })),
  skin: z.strictObject({ palette: z.string(), labelStyle: z.string().optional() }),
  startingItems: z.unknown(),
});

const RESERVED_ART_ID = /^t[0-9]{3,4}$/;
const CLIP_DETAIL = 40;

const clip = (text: string): string => text.slice(0, CLIP_DETAIL);

const fail = (errors: readonly GenieError[]): Result<ComposeOp, readonly GenieError[]> => ({
  ok: false,
  error: errors,
});

const badCompose = (): Result<ComposeOp, readonly GenieError[]> =>
  fail([{ code: "bad_compose", path: [] }]);

export function expandCompose(
  compact: unknown,
  library: AssetLibrary,
): Result<ComposeOp, readonly GenieError[]> {
  try {
    return expandUnchecked(compact, library);
  } catch {
    return badCompose();
  }
}

function expandUnchecked(
  compact: unknown,
  library: AssetLibrary,
): Result<ComposeOp, readonly GenieError[]> {
  if (typeof compact !== "object" || compact === null || Array.isArray(compact)) {
    return badCompose();
  }
  for (const key of REQUIRED_KEYS) {
    if (!Object.hasOwn(compact, key)) return badCompose();
  }
  // Clone first: the result never shares an object with the caller's input (requirement 3.10).
  const shell = shellSchema.safeParse(structuredClone(compact));
  if (!shell.success) return badCompose();
  const data = shell.data;

  // Snap invented ids to the closest real one, so a near miss costs nothing.
  const spriteCandidates: IdCandidate[] = [...library.sprites]
    .filter(([id]) => !isBlankSprite(library, id))
    .map(([id, sprite]) => ({ id, tags: sprite.tags }));
  const tileCandidates: IdCandidate[] = library.levelTiles.map((entry) => ({
    id: entry.id,
    tags: entry.tags,
  }));
  const solidCandidates: IdCandidate[] = library.levelTiles
    .filter((entry) => entry.solid)
    .map((entry) => ({ id: entry.id, tags: entry.tags }));
  for (const slot of data.art) {
    if (!library.sprites.has(slot.sprite))
      slot.sprite = closestId(slot.sprite, spriteCandidates) ?? slot.sprite;
  }
  for (const level of data.levels) {
    for (const entry of level.legend) {
      if (!library.tiles.has(entry.tile))
        entry.tile = closestId(entry.tile, tileCandidates) ?? entry.tile;
    }
    level.solidTiles = level.solidTiles.map((tile) =>
      library.tiles.has(tile) ? tile : (closestId(tile, solidCandidates) ?? tile),
    );
  }

  // Fix what code can fix before the checks below: sprite sizes, role fields, row lengths, ids.
  const sizes = new Map<string, 8 | 16>();
  for (const slot of data.art) {
    const sprite = library.sprites.get(slot.sprite);
    if (sprite !== undefined) sizes.set(slot.id, sprite.size);
  }
  repairCompose(
    {
      player: data.player,
      counters: data.counters,
      entityDefs: data.entityDefs,
      rules: data.rules,
      levels: data.levels as Record<string, unknown>[],
    },
    sizes as SlotSizes,
  );
  const title =
    data.title === undefined
      ? undefined
      : [...data.title].slice(0, SCHEMA_LIMITS.titleLengthMax).join("");

  const errors: GenieError[] = [];
  const order = new Map(library.tileOrder.map((id, index) => [id, index]));
  const recipeTileId = (libraryId: string): string => {
    const index = order.get(libraryId);
    if (index === undefined) throw new Error(`tile ${libraryId} is not in tileOrder`);
    return `t${String(index).padStart(4, "0")}`;
  };
  const unknownId = (path: (string | number)[], id: string): void => {
    errors.push({ code: "unknown_asset_id", path, detail: clip(id) });
  };
  const referenced = new Set<string>();

  const art = data.art.map((slot, i) => {
    if (RESERVED_ART_ID.test(slot.id)) {
      errors.push({ code: "reserved_id", path: ["art", i, "id"] });
    }
    const sprite = library.sprites.get(slot.sprite);
    // A blank sprite counts as unknown: the retry names it and the model picks one that shows.
    if (sprite === undefined || isBlankSprite(library, slot.sprite)) {
      unknownId(["art", i, "sprite"], slot.sprite);
      return { id: slot.id, frames: [] };
    }
    const frames = sprite.frames.map((frame) =>
      frame.map((libraryId) => {
        referenced.add(libraryId);
        return recipeTileId(libraryId);
      }),
    );
    return { id: slot.id, frames };
  });

  const audioSlots: { id: string; asset: null; preset: string }[] = [];
  for (const [i, sound] of data.sounds.entries()) {
    if (!SFX_PRESET_IDS.includes(sound.preset)) {
      unknownId(["sounds", i, "preset"], sound.preset);
      continue;
    }
    audioSlots.push({ id: sound.id, asset: null, preset: sound.preset });
  }

  const levels = data.levels.map((level, l) => {
    const legend = level.legend.map((entry, e) => {
      if (!library.tiles.has(entry.tile)) {
        unknownId(["levels", l, "legend", e, "tile"], entry.tile);
        return { ch: entry.ch, tile: entry.tile };
      }
      referenced.add(entry.tile);
      return { ch: entry.ch, tile: recipeTileId(entry.tile) };
    });
    const solidTiles = level.solidTiles.map((tile, s) => {
      if (!library.tiles.has(tile)) {
        unknownId(["levels", l, "solidTiles", s], tile);
        return tile;
      }
      referenced.add(tile);
      return recipeTileId(tile);
    });
    return { ...level, legend, solidTiles };
  });

  if (errors.length > 0) return fail(errors);

  const assets = [...referenced]
    .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
    .map((libraryId) => ({
      id: recipeTileId(libraryId),
      kind: "tile",
      rows: [...(library.tiles.get(libraryId) ?? [])],
    }));

  const recipe: Record<string, unknown> = {
    schemaVersion: 1,
    engine: "arcade",
    engineVersion: 1,
    templateId: "composed",
    ...(title === undefined ? {} : { title }),
    world: data.world,
    player: data.player,
    counters: data.counters,
    entityDefs: data.entityDefs,
    rules: data.rules,
    winGoals: data.winGoals,
    loseGoals: data.loseGoals,
    levels,
    assets,
    artSlots: art,
    audioSlots,
    skin: {
      palette: data.skin.palette,
      ...(data.skin.labelStyle === undefined ? {} : { labelStyle: data.skin.labelStyle }),
    },
    startingItems: data.startingItems,
  };
  return { ok: true, value: { type: "compose", recipe } };
}

// Fields the expander fills in or the model must not send. Their removal from the recipe schema
// is what makes the compact form smaller for the model.
const FILLED_BY_EXPANDER = [
  "schemaVersion",
  "engine",
  "engineVersion",
  "templateId",
  "assets",
  "artSlots",
  "audioSlots",
] as const;
const OPTIONAL_IN_COMPACT = ["title"] as const;

type Json = Record<string, unknown>;

const asObject = (value: unknown, where: string): Json => {
  if (typeof value !== "object" || value === null) {
    throw new Error(`compactJsonSchema: ${where} is missing from the recipe schema`);
  }
  return value as Json;
};

const child = (node: unknown, key: string): Json => asObject(asObject(node, key)[key], key);

// The compose variant of the reply schema (design C4). Built from the real recipe schema, so a
// schema change shows up here as a thrown error or a red test, never at runtime.
export function compactJsonSchema(library: AssetLibrary): Json {
  const recipe = structuredClone(recipeJsonSchema) as Json;
  delete recipe.$schema;
  const props = asObject(recipe.properties, "properties");
  const dropped = new Set<string>([...FILLED_BY_EXPANDER, ...OPTIONAL_IN_COMPACT]);
  for (const key of FILLED_BY_EXPANDER) delete props[key];

  const skinProps = child(props, "skin");
  const skinRequired = skinProps.required;
  // levels.items is one level; its legend entries and solid tiles get the library tile ids.
  const levelProps = child(child(child(props, "levels"), "items"), "properties");
  const tileIds = library.levelTiles.map((entry) => entry.id);
  const legendEntry = child(child(levelProps, "legend"), "items");
  child(legendEntry, "properties").tile = { type: "string", enum: tileIds };
  levelProps.solidTiles = { type: "array", items: { type: "string", enum: tileIds } };

  const spriteIds = [...library.sprites.keys()];
  props.art = {
    type: "array",
    maxItems: SCHEMA_LIMITS.artSlotsMax,
    items: {
      type: "object",
      additionalProperties: false,
      required: ["id", "sprite"],
      properties: {
        id: { type: "string", minLength: 1, maxLength: SCHEMA_LIMITS.idLengthMax },
        sprite: { type: "string", enum: spriteIds },
      },
    },
  };
  props.sounds = {
    type: "array",
    maxItems: SCHEMA_LIMITS.audioSlotsMax,
    items: {
      type: "object",
      additionalProperties: false,
      required: ["id", "preset"],
      properties: {
        id: { type: "string", minLength: 1, maxLength: SCHEMA_LIMITS.idLengthMax },
        preset: { type: "string", enum: [...SFX_PRESET_IDS] },
      },
    },
  };

  const requiredNow = Array.isArray(recipe.required) ? (recipe.required as string[]) : [];
  recipe.required = [...requiredNow.filter((key) => !dropped.has(key)), "art", "sounds"];
  if (Array.isArray(skinRequired)) {
    skinProps.required = (skinRequired as string[]).filter((key) => key !== "labelStyle");
  }

  return {
    type: "object",
    additionalProperties: false,
    required: ["type", "recipe"],
    properties: {
      type: { const: "compose" },
      recipe,
    },
  };
}
