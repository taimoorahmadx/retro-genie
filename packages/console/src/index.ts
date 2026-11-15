// Public entry point of @retrogenie/console. Named re-exports only, so every export is listed
// here on purpose. Test helpers live under ./testing, and replay code is deferred (D-48).

export { applyAudioEvents, initialChannelStates } from "./audio/channel-state";
export { SFX_PRESETS } from "./audio/presets";
export {
  type AudioState,
  audioStep,
  initialAudioState,
  type SfxPlay,
  type SfxSlot,
  type Voice,
  type VoiceTimer,
} from "./audio/sequencer";
export {
  type AudioCommand,
  type AudioEvent,
  CELL_HOLD,
  CELL_REST,
  CHANNEL,
  type Channel,
  type ChannelState,
  type Duty,
  type Instrument,
  type MusicPattern,
  type MusicTrack,
  type Sfx,
  type SfxStep,
  type SoundBank,
} from "./audio/types";
export {
  FALLBACK_GLYPH,
  FONT_BANK,
  GLYPHS,
  isRenderableText,
  textToGlyphs,
} from "./font";
export { GLYPH_ROWS } from "./font-data";
export {
  createFramebuffer,
  type Framebuffer,
  type Shade,
  toRgba,
} from "./framebuffer";
export {
  FX_MAX,
  FX_MIN,
  FX_ONE,
  fxAdd,
  fxDiv,
  fxFloor,
  fxFromInt,
  fxMul,
  fxSub,
} from "./fx";
export { fxCos, fxSin, SIN_TABLE } from "./fx-trig";
export { hashBytes, hashWords } from "./hash";
export {
  BUTTON,
  BUTTON_ORDER,
  type ButtonName,
  buttonForKeyCode,
  HOST_RESERVED_BUTTONS,
  isDown,
  KEY_MAP,
  pressedEdges,
  releasedEdges,
  toMask,
  toSimMask,
} from "./input";
export {
  emptyLatch,
  type InputLatch,
  type LatchSource,
  latchDown,
  latchReleaseAll,
  latchSample,
  latchUp,
} from "./input-latch";
export { LIMITS } from "./limits";
export {
  DEFAULT_PALETTE_ID,
  PALETTES,
  type Palette,
  type PaletteDef,
  type Rgb,
} from "./palette";
export { renderScene } from "./render";
export type { Result } from "./result";
export { rngInt, rngNext } from "./rng";
export {
  type BackgroundMap,
  checkScene,
  HUD_EMPTY,
  HUD_GLYPH_BASE,
  HUD_TILE_BASE,
  hudGlyph,
  hudTile,
  metaSprite,
  type Scene,
  type SceneIssue,
  type SceneIssueCode,
  type Sprite,
  withHudText,
} from "./scene";
export {
  type Checkpoint,
  type ContractViolation,
  type ContractViolationCode,
  checkSimulationContract,
  type RunOptions,
  type RunResult,
  runFrames,
  type Simulation,
  type StepResult,
} from "./sim";
export { flipPixelsX, flipPixelsY, packTile, tilePixel, unpackTile } from "./tile";
