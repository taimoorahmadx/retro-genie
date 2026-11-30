// Public entry point of @retrogenie/genie. Named re-exports only, so every export is listed here on purpose.
export {
  type AssembleInput,
  type AssembleResult,
  assemble,
} from "./assemble";
export {
  type AssetLibrary,
  createAssetLibrary,
  isBlankSprite,
  type LibrarySprite,
  libraryMenu,
  spriteMenu,
  type TileRole,
  tilesForRole,
} from "./asset-library";
export { type CheckedReply, checkReply } from "./check-reply";
export {
  ARCHETYPES,
  type Archetype,
  COUNTED_ARCHETYPES,
  type DirectorForm,
  DirectorFormSchema,
  directorJsonSchema,
  EXTRAS,
  EXTRAS_BY_ARCHETYPE,
  type Extra,
  INTENTS,
  type Intent,
  NOUN_BLOCKLIST,
  PACES,
  type Pace,
  parseDirectorReply,
  type SanitizedForm,
  SETTINGS,
  type Setting,
  sanitizeForm,
} from "./director";
export {
  buildDirectorUser,
  DIRECTOR_EXAMPLES,
  DIRECTOR_SYSTEM_PROMPT,
  type DirectorExample,
} from "./director-prompt";
export {
  GENIE_DONE_LINE,
  PIPELINE_REFUSAL_OFFER,
  PIPELINE_REFUSAL_REASON,
  REMIX_REFUSAL_OFFER,
  REMIX_REFUSAL_REASON,
  SEED_FALLBACK_LINE,
  SHELF_PICK_LINE,
} from "./genie-lines";
export {
  GENIE_HTTP_ERROR_CODES,
  GenieHttpResponse,
  GenieMetaSchema,
  GenieRequest,
  GenieResponse,
} from "./genie-response";
export { GENRES, genreFor } from "./genres/index";
export type {
  ArtNote,
  GenreDef,
  GenreInput,
  ResolvedArt,
  SlotName,
  SlotSpec,
  SpriteRole,
} from "./genres/types";
export {
  createPatternCatalog,
  PATTERN_BYTES_MAX,
  type PatternCatalog,
  type PatternEntry,
} from "./pattern-catalog";
export { selectPatterns, wishWords } from "./pattern-select";
export { matchPreset } from "./preset-matcher";
export {
  type ResolveDeps,
  type ResolveResult,
  resolveArt,
  resolveArtByTags,
} from "./resolve-art";
export { runGenie } from "./run-genie";
export {
  type GenieMeta,
  runWish,
  type WishDeps,
  type WishInput,
  type WishResult,
  wishSeed,
} from "./run-wish";
export { buildSay } from "./say-line";
export { SETTING_TABLE, type SettingDef } from "./settings";
export { archetypeFromWish, pickShelfGame, rankShelfGame, SHELF_GAMES } from "./shelf-games";
export {
  ART_MATCH_MIN,
  cosine,
  decodeSpriteIndex,
  encodeVector,
  type SpriteIndex,
  type SpriteIndexEntry,
  spriteEmbedText,
} from "./sprite-index";
export { isTag, TAG_VOCABULARY, type Tag } from "./tags";
export {
  DEFAULT_LIMITS,
  type Embedder,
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
