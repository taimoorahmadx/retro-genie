// Builds the immutable compiled game that every state shares by reference. Task 5.1 added the asset
// tables; task 5.2 adds the id-resolved tables the rule interpreter reads (counters, entity ids,
// rules, goals, levels). Later tasks add their own tables.
// Spec: game-schema-and-template-system, tasks 5.1 and 5.2. Requirements 7.1, 7.12, 7.13, 8.2.
import { hashBytes, type SoundBank } from "@retrogenie/console";
import type { ValidRecipe } from "@retrogenie/schema";
import { convertAssets } from "./assets";

// Fixed-point positions: 8 pixels per tile, 256 units per pixel (design "Fixed point").
const PIXELS_PER_TILE = 8;
const UNITS_PER_PIXEL = 256;

export interface CompiledArea {
  readonly id: string;
  // Tile coordinates, as in the recipe.
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface CompiledLevel {
  // Start position in fixed-point units.
  readonly startX: number;
  readonly startY: number;
  readonly areas: readonly CompiledArea[];
  // Size in tiles.
  readonly width: number;
  readonly height: number;
  // One byte per tile, row-major: 1 when the tile's asset id is in solidTiles.
  readonly solid: Uint8Array;
}

// Player settings the movement phase reads. Speeds and strengths are fixed-point units per frame.
export interface CompiledPlayer {
  readonly control: ValidRecipe["player"]["control"];
  readonly walkSpeed: number;
  readonly runSpeed: number;
  readonly jumpStrength: number;
  readonly flapStrength: number;
  readonly dashSpeed: number;
  readonly dashFrames: number;
  readonly projectileSpeed: number;
  // Index into entityDefIds, or -1 when the recipe has no projectile.
  readonly projectileDef: number;
}

export interface CompiledGame {
  readonly engineVersion: number;
  // Hash of the canonical recipe JSON, so two recipes that differ anywhere never share it.
  readonly defHash: number;
  // Distinct flag names from set_flag actions and flag_is conditions, sorted by code unit.
  readonly flagNames: readonly string[];
  readonly tileBank: Uint8Array;
  readonly soundBank: SoundBank;
  // Player box size in pixels.
  readonly playerSize: number;
  // Counter ids and maxima in recipe order. The first counter is the score.
  readonly counterIds: readonly string[];
  readonly counterMax: readonly number[];
  // Entity definition ids in recipe order. An entity's `def` and an inventory slot are these indices.
  readonly entityDefIds: readonly string[];
  readonly entityKinds: readonly string[];
  // Role and size in pixels, per entity definition, in recipe order.
  readonly entityRoles: readonly string[];
  readonly entitySizes: readonly number[];
  readonly startingItems: readonly string[];
  // World wrap: no level edge is solid and positions wrap.
  readonly wrap: boolean;
  readonly player: CompiledPlayer;
  readonly rules: readonly ValidRecipe["rules"][number][];
  readonly winGoals: readonly ValidRecipe["winGoals"][number][];
  readonly loseGoals: readonly ValidRecipe["loseGoals"][number][];
  // Level ids in recipe order. A level's index is its position here.
  readonly levelIds: readonly string[];
  readonly levels: readonly CompiledLevel[];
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

function solidGridOf(level: ValidRecipe["levels"][number]): Uint8Array {
  const solidIds = new Set(level.solidTiles);
  const tileOf = new Map(level.legend.map((entry) => [entry.ch, entry.tile]));
  const grid = new Uint8Array(level.width * level.height);
  level.rows.forEach((row, ty) => {
    for (let tx = 0; tx < level.width; tx++) {
      const tile = tileOf.get(row[tx] ?? "");
      grid[ty * level.width + tx] = tile !== undefined && solidIds.has(tile) ? 1 : 0;
    }
  });
  return grid;
}

function compileLevels(recipe: ValidRecipe): CompiledLevel[] {
  return recipe.levels.map((level) =>
    Object.freeze({
      startX: level.start.x * PIXELS_PER_TILE * UNITS_PER_PIXEL,
      startY: level.start.y * PIXELS_PER_TILE * UNITS_PER_PIXEL,
      areas: Object.freeze(
        level.areas.map((area) =>
          Object.freeze({ id: area.id, x: area.x, y: area.y, w: area.w, h: area.h }),
        ),
      ),
      width: level.width,
      height: level.height,
      solid: solidGridOf(level),
    }),
  );
}

function compilePlayer(recipe: ValidRecipe): CompiledPlayer {
  const p = recipe.player;
  const projectileDef =
    p.projectileDef === null
      ? -1
      : recipe.entityDefs.findIndex((def) => def.id === p.projectileDef);
  return Object.freeze({
    control: p.control,
    walkSpeed: p.walkSpeed,
    runSpeed: p.runSpeed,
    jumpStrength: p.jumpStrength,
    flapStrength: p.flapStrength,
    dashSpeed: p.dashSpeed,
    dashFrames: p.dashFrames,
    projectileSpeed: p.projectileSpeed,
    projectileDef,
  });
}

export function compileRecipe(recipe: ValidRecipe): CompiledGame {
  const assets = convertAssets(recipe);
  return Object.freeze({
    engineVersion: recipe.engineVersion,
    defHash: hashBytes(new TextEncoder().encode(canonicalJson(recipe))),
    flagNames: Object.freeze(flagNamesOf(recipe)),
    tileBank: assets.tileBank,
    soundBank: assets.soundBank,
    playerSize: recipe.player.size,
    counterIds: Object.freeze(recipe.counters.map((counter) => counter.id)),
    counterMax: Object.freeze(recipe.counters.map((counter) => counter.max)),
    entityDefIds: Object.freeze(recipe.entityDefs.map((def) => def.id)),
    entityKinds: Object.freeze(recipe.entityDefs.map((def) => def.kind)),
    entityRoles: Object.freeze(recipe.entityDefs.map((def) => def.role)),
    entitySizes: Object.freeze(recipe.entityDefs.map((def) => def.size)),
    startingItems: Object.freeze([...recipe.startingItems]),
    wrap: recipe.world.wrap,
    player: compilePlayer(recipe),
    rules: Object.freeze(structuredClone(recipe.rules)),
    winGoals: Object.freeze(structuredClone(recipe.winGoals)),
    loseGoals: Object.freeze(structuredClone(recipe.loseGoals)),
    levelIds: Object.freeze(recipe.levels.map((level) => level.id)),
    levels: Object.freeze(compileLevels(recipe)),
  });
}
