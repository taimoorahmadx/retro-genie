// Public entry point of @retrogenie/genie. Named re-exports only, so every export is listed here on purpose.
export { type AssetLibrary, createAssetLibrary, libraryMenu, spriteMenu } from "./asset-library";
export { type CheckedReply, checkReply } from "./check-reply";
export {
  GENIE_DONE_LINE,
  PIPELINE_REFUSAL_OFFER,
  PIPELINE_REFUSAL_REASON,
  SEED_FALLBACK_LINE,
  SHELF_PICK_LINE,
} from "./genie-lines";
export {
  GENIE_HTTP_ERROR_CODES,
  GenieHttpResponse,
  GenieRequest,
  GenieResponse,
} from "./genie-response";
export {
  createPatternCatalog,
  PATTERN_BYTES_MAX,
  type PatternCatalog,
  type PatternEntry,
} from "./pattern-catalog";
export { selectPatterns, wishWords } from "./pattern-select";
export { matchPreset } from "./preset-matcher";
export { runGenie } from "./run-genie";
export { pickShelfGame, rankShelfGame, SHELF_GAMES } from "./shelf-games";
export { isTag, TAG_VOCABULARY, type Tag } from "./tags";
export {
  DEFAULT_LIMITS,
  type GenieDeps,
  type GenieError,
  type GenieErrorCode,
  type GenieInput,
  type GenieLevel,
  type GenieLimits,
  type GenieReply,
  type GenieResult,
  type JsonSchema,
  type LlmAdapter,
  type LlmPrompt,
  type PlayVerdict,
  type Result,
  type RunMeta,
} from "./types";
