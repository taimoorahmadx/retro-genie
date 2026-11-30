// Public entry point of @retrogenie/schema. Named re-exports only, so every export is listed here
// on purpose. Later tasks add the JSON Schema export.

export { type ApplyResult, applyOps } from "./apply";
export { type EditError, ERROR_CODES, type ErrorCode } from "./errors";
export { FIXED_RANGES, SCHEMA_LIMITS } from "./limits";
// The API-surface test requires the `export { ... } from` form, so the type-only rule is silenced here.
// biome-ignore lint/style/useExportType: api-surface.test.ts accepts only `export { ... } from`
export { type EditOp } from "./ops";
// biome-ignore lint/style/useExportType: api-surface.test.ts accepts only `export { ... } from`
export { type Recipe } from "./recipe";
export {
  type EditContext,
  type SizeFns,
  type TemplateCatalog,
  type ValidationResult,
  type ValidRecipe,
  validateRecipe,
} from "./validate";
export {
  ABILITIES,
  type Ability,
  ACTIONS,
  type Action,
  AIM_MODES,
  type AimMode,
  BEHAVIORS,
  type Behavior,
  CONDITIONS,
  CONTROL_ABILITIES,
  CONTROL_STYLES,
  type Condition,
  type ControlStyle,
  deepFreeze,
  ENGINE_IDS,
  ENTITY_KINDS,
  type EngineId,
  type EntityKind,
  KIND_BEHAVIORS,
  KIND_ROLES,
  LABEL_STYLE_IDS,
  type LabelStyleId,
  LOSE_GOALS,
  type LoseGoal,
  PALETTE_IDS,
  type PaletteId,
  ROLES,
  type Role,
  SFX_PRESET_IDS,
  type SfxPresetId,
  SUPPORT_MATRIX,
  type SupportEntry,
  TRIGGERS,
  type Trigger,
  WIN_GOALS,
  type WinGoal,
} from "./vocabulary";
