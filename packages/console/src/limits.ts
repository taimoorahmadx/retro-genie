// Hardware and format limits for the virtual console. Frozen so no caller can
// change a limit at runtime; a change here is a spec change (see console-spec.md).

export const LIMITS = Object.freeze({
  screenWidth: 160,
  screenHeight: 144,
  framebufferSize: 23_040,
  tileSize: 8,
  screenTilesX: 20,
  screenTilesY: 18,
  shadeCount: 4,
  tileBytes: 16,
  tileBankMax: 256,
  spritesPerScreen: 40,
  spritesPerLine: 10,
  entitySpriteSizes: Object.freeze([8, 16] as const),
  mapMaxTiles: 256,
  fps: 60,
  buttonCount: 8,
  audioChannels: 4,

  glyphCount: 96,
  fxFractionBits: 8,
  angleSteps: 256,

  sfxPerBankMax: 32,
  musicPerBankMax: 8,
  sfxStepsMax: 32,
  sfxStepFramesMax: 255,
  musicRowsMax: 64,
  rowFramesMax: 60,
  pitchMax: 2047,
  volumeMax: 15,
  envelopePeriodMax: 15,
  sweepPeriodMax: 15,
  sweepDeltaMax: 64,
  waveSamples: 32,
  waveLevels: 16,
  audioEventsPerChannelMax: 4,

  replayTextMax: 1_048_576,
  replayFramesMax: 216_000,
  replayCheckpointsMax: 4_096,
} as const);
