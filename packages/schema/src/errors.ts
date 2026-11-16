// Error codes, edit errors, and Result helpers (design "Error codes (D-69)").
// Spec: game-schema-and-template-system, task 2.4. Requirements 3.6, 3.7.
import type { Result } from "@retrogenie/console";
import { LIMIT_CODES, type LimitCode } from "./limits";

// The design's codes. The limit_* group comes from LIMIT_CODES, not from this list.
const DESIGN_CODES = Object.freeze([
  // Shape
  "wrong_type",
  "unknown_key",
  "missing_key",
  "bad_enum",
  "not_json",
  "too_large",
  // Values
  "bad_id",
  "bad_template_id",
  "bad_text",
  "bad_number",
  "out_of_range",
  // Console bank counts (D-83): the console's own limits, not SCHEMA_LIMITS
  "limit_tile_bank_max",
  "limit_sfx_bank_max",
  "limit_music_bank_max",
  // References
  "unknown_reference",
  "wrong_kind_reference",
  "duplicate_id",
  "reserved_id",
  // Compatibility
  "unsupported_for_engine",
  "incompatible_kind_role",
  "incompatible_control_ability",
  "incompatible_kind_behavior",
  "ability_needs_jump",
  "ability_conflict",
  "shoot_needs_projectile",
  "role_fields_mismatch",
  "selector_not_allowed",
  "start_button_reserved",
  // Art and map
  "art_size_mismatch",
  "bad_tile_row",
  "tile_map_size",
  "tile_map_cell",
  "audio_slot_source",
  // Position
  "position_outside_level",
  "area_outside_level",
  // Ending
  "no_win_path",
  "no_lose_path",
  // Versions
  "newer_schema_version",
  "bad_schema_version",
  "newer_engine_version",
  "bad_engine_version",
  // Size
  "decompressed_too_large",
  "encoded_too_large",
  "size_function_failed",
  // Ops
  "ops_not_array",
  "op_bad_type",
  "op_bad_path",
  "op_not_settable",
  "op_not_addable",
  "op_bad_value",
  "op_start_not_first",
  "op_start_repeated",
  "op_unknown_entry",
  "op_duplicate_entry",
  "op_unknown_template",
  "op_bad_index",
] as const);

type DesignCode = (typeof DESIGN_CODES)[number];

export type ErrorCode = DesignCode | LimitCode;

export const ERROR_CODES: readonly ErrorCode[] = Object.freeze([
  ...DESIGN_CODES,
  ...Object.values(LIMIT_CODES),
]);

export type PathSegment = string | number;

export interface EditError {
  readonly code: ErrorCode;
  readonly path: readonly PathSegment[];
  // Set only for an edit operation's index, so an absent op never appears as undefined.
  readonly op?: number;
}

export function editError(code: ErrorCode, path: readonly PathSegment[], op?: number): EditError {
  const base = { code, path: Object.freeze([...path]) };
  return Object.freeze(op === undefined ? base : { ...base, op });
}

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}
