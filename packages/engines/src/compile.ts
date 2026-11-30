// Builds the immutable compiled game that every state shares by reference. Task 5.1 added the asset
// tables; task 5.2 adds the id-resolved tables the rule interpreter reads (counters, entity ids,
// rules, goals, levels); task 5.5 adds the art slot and audio slot tables the scene and rules read.
// Spec: game-schema-and-template-system, tasks 5.1, 5.2, and 5.5. Requirements 7.1, 7.12, 7.13,
// 8.2, 12.1, 12.5.
import { type AudioCommand, hashBytes, type SoundBank } from "@retrogenie/console";
import type { ValidRecipe } from "@retrogenie/schema";
import { type ConvertedAssets, convertAssets } from "./assets";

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

// A spawner from the recipe, with its definition as an index. x and y are tile coordinates.
export interface CompiledSpawner {
  readonly def: number;
  readonly startFrames: number;
  readonly everyFrames: number;
  readonly x: number;
  readonly y: number;
  readonly spreadX: number;
  readonly maxAlive: number;
}

// A recipe match with its id resolved. `kind` is set for "kind" and `def` for "def"; `index` is
// the definition index for "def" and -1 otherwise.
export interface CompiledMatch {
  readonly match: "player" | "kind" | "def";
  readonly kind: string;
  readonly def: string;
  readonly index: number;
}

export type CompiledBehavior =
  | { readonly type: "drift"; readonly vx: number; readonly vy: number }
  | {
      readonly type: "patrol";
      readonly axis: "x" | "y";
      readonly speed: number;
      readonly ledgeTurn: boolean;
    }
  | { readonly type: "wander"; readonly speed: number; readonly everyFrames: number }
  | { readonly type: "seek"; readonly target: CompiledMatch; readonly speed: number }
  | { readonly type: "flee"; readonly target: CompiledMatch; readonly speed: number }
  | { readonly type: "bounce"; readonly vx: number; readonly vy: number }
  | {
      readonly type: "shoot";
      // Index of the projectile definition, or -1 when the recipe does not name one.
      readonly def: number;
      readonly everyFrames: number;
      readonly dir: "left" | "right" | "up" | "down" | "toward_player";
      readonly speed: number;
    }
  | { readonly type: "lifetime"; readonly frames: number };

export interface CompiledEntityDef {
  readonly id: string;
  readonly kind: string;
  readonly role: string;
  // Size in pixels.
  readonly size: number;
  // Index into CompiledGame.artSlots.
  readonly artSlot: number;
  readonly gravity: boolean;
  readonly health: number;
  readonly damage: number;
  // Counter index and amount, or null when the definition pays no reward.
  readonly reward: { readonly counter: number; readonly amount: number } | null;
  readonly behaviors: readonly CompiledBehavior[];
}

// An entity placed in a level, with its position in fixed-point units.
export interface CompiledPlacement {
  // Index into entityDefIds.
  readonly def: number;
  readonly x: number;
  readonly y: number;
}
export interface CompiledLevel {
  // Start position in fixed-point units.
  readonly startX: number;
  readonly startY: number;
  readonly areas: readonly CompiledArea[];
  readonly spawners: readonly CompiledSpawner[];
  // In recipe order, so spawn indices are the same on every device.
  readonly placements: readonly CompiledPlacement[];
  // Size in tiles.
  readonly width: number;
  readonly height: number;
  // One byte per tile, row-major: 1 when the tile's asset id is in solidTiles.
  readonly solid: Uint8Array;
  // One byte per tile, row-major: the tile bank index of the tile's asset.
  readonly tiles: Uint8Array;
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
  readonly aim: "facing" | "up";
  // Index into entityDefIds, or -1 when the recipe has no projectile.
  readonly projectileDef: number;
  // Index into CompiledGame.artSlots.
  readonly artSlot: number;
}

// An art slot with its frames resolved to tile bank indices. Each frame is one tile (8 pixels) or
// four tiles in the order top left, top right, bottom left, bottom right (16 pixels).
export interface CompiledArtSlot {
  readonly id: string;
  readonly frames: readonly (readonly number[])[];
}

// An audio slot resolved to the console command it plays. `command` is null when the slot's asset
// is not in the bank, so playing it does nothing.
export interface CompiledAudioSlot {
  readonly id: string;
  readonly command: AudioCommand | null;
}

export interface CompiledGame {
  readonly engineVersion: number;
  // Hash of the canonical recipe JSON, so two recipes that differ anywhere never share it.
  readonly defHash: number;
  // Distinct flag names from set_flag actions and flag_is conditions, sorted by code unit.
  readonly flagNames: readonly string[];
  readonly tileBank: Uint8Array;
  readonly soundBank: SoundBank;
  readonly artSlots: readonly CompiledArtSlot[];
  readonly audioSlots: readonly CompiledAudioSlot[];
  // Player box size in pixels.
  readonly playerSize: number;
  // Counter ids, labels, and maxima in recipe order. The first counter is the score.
  readonly counterIds: readonly string[];
  readonly counterLabels: readonly string[];
  readonly counterMax: readonly number[];
  // Entity definition ids in recipe order. An entity's `def` and an inventory slot are these indices.
  readonly entityDefIds: readonly string[];
  readonly entityKinds: readonly string[];
  // Role and size in pixels, per entity definition, in recipe order.
  readonly entityRoles: readonly string[];
  readonly entitySizes: readonly number[];
  readonly entityDefs: readonly CompiledEntityDef[];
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

// The legend maps each map character to a tile asset. Tile ids are checked by the validator, so
// every legend entry resolves to a bank index.
function tileGridOf(
  level: ValidRecipe["levels"][number],
  tileIndexById: Record<string, number>,
): { solid: Uint8Array; tiles: Uint8Array } {
  const solidIds = new Set(level.solidTiles);
  const tileOf = new Map(level.legend.map((entry) => [entry.ch, entry.tile]));
  const solid = new Uint8Array(level.width * level.height);
  const tiles = new Uint8Array(level.width * level.height);
  level.rows.forEach((row, ty) => {
    for (let tx = 0; tx < level.width; tx++) {
      const tile = tileOf.get(row[tx] ?? "");
      const at = ty * level.width + tx;
      solid[at] = tile !== undefined && solidIds.has(tile) ? 1 : 0;
      tiles[at] = tile !== undefined ? (tileIndexById[tile] ?? 0) : 0;
    }
  });
  return { solid, tiles };
}

function compileMatch(
  match: { match: "player" } | { match: "kind"; kind: string } | { match: "def"; def: string },
  defIds: readonly string[],
): CompiledMatch {
  if (match.match === "kind") {
    return Object.freeze({ match: "kind", kind: match.kind, def: "", index: -1 });
  }
  if (match.match === "def") {
    return Object.freeze({
      match: "def",
      kind: "",
      def: match.def,
      index: defIds.indexOf(match.def),
    });
  }
  return Object.freeze({ match: "player", kind: "", def: "", index: -1 });
}

function compileBehavior(
  behavior: ValidRecipe["entityDefs"][number]["behaviors"][number],
  defIds: readonly string[],
): CompiledBehavior {
  switch (behavior.type) {
    case "seek":
    case "flee":
      return Object.freeze({
        type: behavior.type,
        target: compileMatch(behavior.target, defIds),
        speed: behavior.speed,
      });
    case "shoot":
      return Object.freeze({
        type: "shoot",
        def: defIds.indexOf(behavior.def),
        everyFrames: behavior.everyFrames,
        dir: behavior.dir,
        speed: behavior.speed,
      });
    default:
      return Object.freeze({ ...behavior });
  }
}

// Art slot ids are checked by the validator, so an entity's or the player's slot always resolves.
function artSlotIndex(recipe: ValidRecipe, id: string): number {
  return recipe.artSlots.findIndex((slot) => slot.id === id);
}

function compileEntityDefs(recipe: ValidRecipe): CompiledEntityDef[] {
  const defIds = recipe.entityDefs.map((def) => def.id);
  return recipe.entityDefs.map((def) =>
    Object.freeze({
      id: def.id,
      kind: def.kind,
      role: def.role,
      size: def.size,
      artSlot: artSlotIndex(recipe, def.artSlot),
      gravity: def.gravity,
      health: def.health,
      damage: def.damage,
      reward:
        def.reward === null
          ? null
          : Object.freeze({
              counter: recipe.counters.findIndex((counter) => counter.id === def.reward?.counter),
              amount: def.reward.amount,
            }),
      behaviors: Object.freeze(def.behaviors.map((behavior) => compileBehavior(behavior, defIds))),
    }),
  );
}

function compileLevels(
  recipe: ValidRecipe,
  tileIndexById: Record<string, number>,
): CompiledLevel[] {
  const defIds = recipe.entityDefs.map((def) => def.id);
  return recipe.levels.map((level) => {
    const grids = tileGridOf(level, tileIndexById);
    return Object.freeze({
      startX: level.start.x * PIXELS_PER_TILE * UNITS_PER_PIXEL,
      startY: level.start.y * PIXELS_PER_TILE * UNITS_PER_PIXEL,
      areas: Object.freeze(
        level.areas.map((area) =>
          Object.freeze({ id: area.id, x: area.x, y: area.y, w: area.w, h: area.h }),
        ),
      ),
      spawners: Object.freeze(
        level.spawners.map((spawner) =>
          Object.freeze({
            def: defIds.indexOf(spawner.def),
            startFrames: spawner.startFrames,
            everyFrames: spawner.everyFrames,
            x: spawner.x,
            y: spawner.y,
            spreadX: spawner.spreadX,
            maxAlive: spawner.maxAlive,
          }),
        ),
      ),
      placements: Object.freeze(
        level.placements.map((placement) =>
          Object.freeze({
            def: defIds.indexOf(placement.def),
            x: placement.x * PIXELS_PER_TILE * UNITS_PER_PIXEL,
            y: placement.y * PIXELS_PER_TILE * UNITS_PER_PIXEL,
          }),
        ),
      ),
      width: level.width,
      height: level.height,
      solid: grids.solid,
      tiles: grids.tiles,
    });
  });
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
    aim: p.aim ?? "facing",
    projectileDef,
    artSlot: artSlotIndex(recipe, p.artSlot),
  });
}

function compileArtSlots(recipe: ValidRecipe, tileIndexById: Record<string, number>) {
  return Object.freeze(
    recipe.artSlots.map((slot) =>
      Object.freeze({
        id: slot.id,
        frames: Object.freeze(
          slot.frames.map((frame) => Object.freeze(frame.map((tile) => tileIndexById[tile] ?? 0))),
        ),
      }),
    ),
  );
}

// A slot names either a recipe sound asset or a built-in preset. Sound assets are looked up first,
// then music, then presets. A slot whose asset is missing from the bank gets no command.
function compileAudioSlots(recipe: ValidRecipe, assets: ConvertedAssets) {
  return Object.freeze(
    recipe.audioSlots.map((slot) => {
      let command: AudioCommand | null = null;
      if (slot.asset !== null) {
        const sfx = assets.sfxIndexById[slot.asset];
        const music = assets.musicIndexById[slot.asset];
        if (sfx !== undefined) command = { type: "play_sfx", sfx };
        else if (music !== undefined) command = { type: "play_music", music };
      } else if (slot.preset !== null) {
        const sfx = assets.presetIndexById[slot.preset];
        if (sfx !== undefined) command = { type: "play_sfx", sfx };
      }
      return Object.freeze({ id: slot.id, command: command && Object.freeze(command) });
    }),
  );
}

export function compileRecipe(recipe: ValidRecipe): CompiledGame {
  const assets = convertAssets(recipe);
  return Object.freeze({
    engineVersion: recipe.engineVersion,
    defHash: hashBytes(new TextEncoder().encode(canonicalJson(recipe))),
    flagNames: Object.freeze(flagNamesOf(recipe)),
    tileBank: assets.tileBank,
    soundBank: assets.soundBank,
    artSlots: compileArtSlots(recipe, assets.tileIndexById),
    audioSlots: compileAudioSlots(recipe, assets),
    playerSize: recipe.player.size,
    counterIds: Object.freeze(recipe.counters.map((counter) => counter.id)),
    counterLabels: Object.freeze(recipe.counters.map((counter) => counter.label)),
    counterMax: Object.freeze(recipe.counters.map((counter) => counter.max)),
    entityDefIds: Object.freeze(recipe.entityDefs.map((def) => def.id)),
    entityKinds: Object.freeze(recipe.entityDefs.map((def) => def.kind)),
    entityRoles: Object.freeze(recipe.entityDefs.map((def) => def.role)),
    entitySizes: Object.freeze(recipe.entityDefs.map((def) => def.size)),
    entityDefs: Object.freeze(compileEntityDefs(recipe)),
    startingItems: Object.freeze([...recipe.startingItems]),
    wrap: recipe.world.wrap,
    player: compilePlayer(recipe),
    rules: Object.freeze(structuredClone(recipe.rules)),
    winGoals: Object.freeze(structuredClone(recipe.winGoals)),
    loseGoals: Object.freeze(structuredClone(recipe.loseGoals)),
    levelIds: Object.freeze(recipe.levels.map((level) => level.id)),
    levels: Object.freeze(compileLevels(recipe, assets.tileIndexById)),
  });
}
