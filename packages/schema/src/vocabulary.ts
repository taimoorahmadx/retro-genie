// Vocabulary entry point. Constants and types only, no Zod import.
// Spec: game-schema-and-template-system, task 2.1. Requirements 1.1 to 1.6, 1.9, 1.10.
import { PALETTES, SFX_PRESETS } from "@retrogenie/console";

// Lists are frozen so no caller can change the vocabulary at runtime (R1.4).
// Order follows console-spec.md; the tests pin it.

export const ENGINE_IDS = Object.freeze([
  "platformer",
  "top_down",
  "catcher_runner",
  "battle",
] as const);
export type EngineId = (typeof ENGINE_IDS)[number];

export const ABILITIES = Object.freeze([
  "jump",
  "double_jump",
  "walk_4way",
  "flap",
  "auto_run",
] as const);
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

export const TRIGGERS = Object.freeze([
  "game_start",
  "button_pressed",
  "touch",
  "timer",
  "health_zero",
  "score_reached",
  "area_entered",
  "all_collected",
  "entity_destroyed",
  "turn_start",
] as const);
export type Trigger = (typeof TRIGGERS)[number];

export const CONDITIONS = Object.freeze(["flag_is", "has_item"] as const);
export type Condition = (typeof CONDITIONS)[number];

export const ACTIONS = Object.freeze([
  "add_score",
  "set_score",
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
  "reach_score",
] as const);
export type WinGoal = (typeof WIN_GOALS)[number];

export const LOSE_GOALS = Object.freeze(["health_zero", "timer_out"] as const);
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

/** Where each id is accepted, per engine (D-61). */
export interface SupportEntry {
  readonly abilities: readonly Ability[];
  readonly entityKinds: readonly EntityKind[];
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

// Rows follow the design table "Vocabulary and support matrix". Battle accepts no goals and
// no win or lose action: its result is built in (17.11), and a seat-relative win would break
// seat independence (17.7). A timer in battle would make logic depend on waiting time (17.10).
const SUPPORT_TABLE = {
  platformer: {
    abilities: ["jump", "double_jump"],
    entityKinds: ["enemy", "coin", "key", "ghost", "wall", "projectile", "item"],
    triggers: [
      "game_start",
      "button_pressed",
      "touch",
      "timer",
      "health_zero",
      "score_reached",
      "area_entered",
      "all_collected",
      "entity_destroyed",
    ],
    conditions: ["flag_is", "has_item"],
    actions: [...ACTIONS],
    goals: [...WIN_GOALS, ...LOSE_GOALS],
  },
  top_down: {
    abilities: ["walk_4way"],
    entityKinds: [...ENTITY_KINDS],
    triggers: [
      "game_start",
      "button_pressed",
      "touch",
      "timer",
      "health_zero",
      "score_reached",
      "area_entered",
      "all_collected",
      "entity_destroyed",
    ],
    conditions: ["flag_is", "has_item"],
    actions: [
      "add_score",
      "set_score",
      "change_health",
      "spawn",
      "destroy",
      "set_velocity",
      "teleport",
      "play_sound",
      "show_text",
      "set_flag",
      "change_level",
      "toggle_ability",
      "screen_shake",
      "win",
      "lose",
    ],
    goals: [...WIN_GOALS, ...LOSE_GOALS],
  },
  catcher_runner: {
    abilities: ["flap", "auto_run"],
    entityKinds: ["enemy", "coin", "ghost", "wall", "projectile", "item"],
    triggers: [
      "game_start",
      "button_pressed",
      "touch",
      "timer",
      "health_zero",
      "score_reached",
      "area_entered",
      "all_collected",
      "entity_destroyed",
    ],
    conditions: ["flag_is", "has_item"],
    actions: [...ACTIONS],
    goals: ["collect_all", "survive", "reach_score", "health_zero", "timer_out"],
  },
  battle: {
    abilities: [],
    entityKinds: ["key", "item"],
    triggers: ["game_start", "health_zero", "turn_start"],
    conditions: ["flag_is", "has_item"],
    actions: ["change_health", "play_sound", "show_text", "set_flag", "screen_shake"],
    goals: [],
  },
} satisfies Record<EngineId, SupportEntry>;

export const SUPPORT_MATRIX: Readonly<Record<EngineId, SupportEntry>> = deepFreeze(SUPPORT_TABLE);
