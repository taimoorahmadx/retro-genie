// Vocabulary entry point. Constants and types only, no Zod import.
// Spec: game-schema-and-template-system, tasks 2.1 and 2.3. Requirements 1.1 to 1.7, 1.9, 1.10.
import { PALETTES, SFX_PRESETS } from "@retrogenie/console";

// Lists are frozen so no caller can change the vocabulary at runtime (R1.4).
// Order follows console-spec.md; the tests pin it.

export const ENGINE_IDS = Object.freeze(["arcade"] as const);
export type EngineId = (typeof ENGINE_IDS)[number];

export const CONTROL_STYLES = Object.freeze(["platform", "four_way", "flap", "auto_run"] as const);
export type ControlStyle = (typeof CONTROL_STYLES)[number];
// Which way a player shot flies: along the way the player faces, or straight up (SB, D-126).
export const AIM_MODES = Object.freeze(["facing", "up"] as const);
export type AimMode = (typeof AIM_MODES)[number];

export const ABILITIES = Object.freeze(["jump", "double_jump", "dash", "phase", "shoot"] as const);
export type Ability = (typeof ABILITIES)[number];

export const ENTITY_KINDS = Object.freeze([
  "enemy",
  "coin",
  "door",
  "key",
  "ghost",
  "wall",
  "projectile",
  "item",
] as const);
export type EntityKind = (typeof ENTITY_KINDS)[number];

export const ROLES = Object.freeze(["hazard", "collectible", "solid", "neutral"] as const);
export type Role = (typeof ROLES)[number];

export const BEHAVIORS = Object.freeze([
  "drift",
  "patrol",
  "wander",
  "seek",
  "flee",
  "bounce",
  "shoot",
  "lifetime",
] as const);
export type Behavior = (typeof BEHAVIORS)[number];

export const TRIGGERS = Object.freeze([
  "game_start",
  "button_pressed",
  "touch",
  "timer",
  "health_zero",
  "counter_reached",
  "area_entered",
  "all_collected",
  "entity_destroyed",
] as const);
export type Trigger = (typeof TRIGGERS)[number];

export const CONDITIONS = Object.freeze(["flag_is", "has_item"] as const);
export type Condition = (typeof CONDITIONS)[number];

export const ACTIONS = Object.freeze([
  "add_counter",
  "set_counter",
  "change_health",
  "spawn",
  "destroy",
  "set_velocity",
  "teleport",
  "play_sound",
  "show_text",
  "set_flag",
  "change_level",
  "set_gravity",
  "toggle_ability",
  "screen_shake",
  "win",
  "lose",
] as const);
export type Action = (typeof ACTIONS)[number];

// Goal ids are not actions: a goal says how a level is won or lost, `win` and `lose` do it.
export const WIN_GOALS = Object.freeze([
  "collect_all",
  "reach_exit",
  "survive",
  "reach_counter",
] as const);
export type WinGoal = (typeof WIN_GOALS)[number];

export const LOSE_GOALS = Object.freeze(["health_zero", "timer_out", "reach_counter"] as const);
export type LoseGoal = (typeof LOSE_GOALS)[number];

export const LABEL_STYLE_IDS = Object.freeze([
  "haunted_manor",
  "pumpkin_patch",
  "crypt_stone",
  "moonlit_forest",
  "candle_glow",
  "plain_cart",
] as const);
export type LabelStyleId = (typeof LABEL_STYLE_IDS)[number];

// Read from the console so the schema never keeps its own copy of the hardware data.
export const PALETTE_IDS: readonly string[] = Object.freeze(PALETTES.map((palette) => palette.id));
export type PaletteId = (typeof PALETTE_IDS)[number];

export const SFX_PRESET_IDS: readonly string[] = Object.freeze(
  SFX_PRESETS.map((preset) => preset.id),
);
export type SfxPresetId = (typeof SFX_PRESET_IDS)[number];

/** The ids one engine accepts, one category per vocabulary list (D-61). */
export interface SupportEntry {
  readonly controlStyles: readonly ControlStyle[];
  readonly abilities: readonly Ability[];
  readonly entityKinds: readonly EntityKind[];
  readonly roles: readonly Role[];
  readonly behaviors: readonly Behavior[];
  readonly triggers: readonly Trigger[];
  readonly conditions: readonly Condition[];
  readonly actions: readonly Action[];
  readonly goals: readonly (WinGoal | LoseGoal)[];
}

/** Freezes a value and everything reachable from it. Pure apart from the freezing itself. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const child of Object.values(value)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

// The one engine accepts every id. Goals are a set, so `reach_counter` (in both goal lists)
// appears once in the row: a matrix category never holds the same id twice (R1.5).
const SUPPORT_TABLE = {
  arcade: {
    controlStyles: [...CONTROL_STYLES],
    abilities: [...ABILITIES],
    entityKinds: [...ENTITY_KINDS],
    roles: [...ROLES],
    behaviors: [...BEHAVIORS],
    triggers: [...TRIGGERS],
    conditions: [...CONDITIONS],
    actions: [...ACTIONS],
    goals: [...new Set<WinGoal | LoseGoal>([...WIN_GOALS, ...LOSE_GOALS])],
  },
} satisfies Record<EngineId, SupportEntry>;

export const SUPPORT_MATRIX: Readonly<Record<EngineId, SupportEntry>> = deepFreeze(SUPPORT_TABLE);

// Compatibility tables: the real constraints of v1. A role outside KIND_ROLES, an ability
// outside CONTROL_ABILITIES, or a behavior outside KIND_BEHAVIORS is rejected by the validator.
const KIND_ROLES_TABLE = {
  enemy: ["hazard", "neutral"],
  coin: ["collectible", "neutral"],
  door: ["solid"],
  key: ["collectible", "neutral"],
  ghost: ["hazard", "neutral"],
  wall: ["solid"],
  projectile: ["hazard", "neutral"],
  item: ["collectible", "neutral"],
} satisfies Record<EntityKind, readonly Role[]>;

export const KIND_ROLES: Readonly<Record<EntityKind, readonly Role[]>> =
  deepFreeze(KIND_ROLES_TABLE);

const CONTROL_ABILITIES_TABLE = {
  platform: ["jump", "double_jump", "dash", "phase", "shoot"],
  auto_run: ["jump", "double_jump", "dash", "phase", "shoot"],
  flap: ["dash", "phase", "shoot"],
  four_way: ["dash", "phase", "shoot"],
} satisfies Record<ControlStyle, readonly Ability[]>;

export const CONTROL_ABILITIES: Readonly<Record<ControlStyle, readonly Ability[]>> =
  deepFreeze(CONTROL_ABILITIES_TABLE);

const KIND_BEHAVIORS_TABLE = {
  enemy: [...BEHAVIORS],
  ghost: [...BEHAVIORS],
  coin: [...BEHAVIORS],
  item: [...BEHAVIORS],
  key: [...BEHAVIORS],
  projectile: ["lifetime"],
  door: [],
  wall: [],
} satisfies Record<EntityKind, readonly Behavior[]>;

export const KIND_BEHAVIORS: Readonly<Record<EntityKind, readonly Behavior[]>> =
  deepFreeze(KIND_BEHAVIORS_TABLE);
