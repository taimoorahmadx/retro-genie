# Implementation Plan: Console Runtime

**Spec:** console-runtime (CR).

## Overview

**Status:** approved, 2026-11-13. Requirements and design are approved, and D-39 to D-42 are recorded in `docs/decisions.md`. Ready to start at task 1.1.

This plan builds `packages/console` (spec CR) in 12 groups, from the workspace scaffold to the public API. The groups cover constants, fixed-point math, PRNG and hashing, input, tiles and palettes, font, the renderer, audio, the step/render runner, and (deferred) replay files. Correctness properties CR-P1 to CR-P21 are in scope. CR-P22 and CR-P23 are deferred with the replay files (D-48). Properties keep one test name each (`CR-P<n>`), but Group 8 batches them into two test tasks (D-50).

**Scope change, 2026-11-14 (D-48 to D-50):** Group 11 is deferred to post-hackathon, the render benchmark is cut and the cross-engine corpus is kept, and the Group 8 property tests are merged into two tasks. Tasks 8.4 to 8.13 are renumbered 8.4 to 8.6.

## Tasks

### 1. Workspace and package scaffold

- [x] 1.1 Scaffold the pnpm workspace root
  - Add root `package.json` (private, `packageManager` pinned), `pnpm-workspace.yaml` (`apps/*`, `packages/*`, `tools/*`), `.nvmrc` with the current Node LTS, `tsconfig.base.json` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, ES2022 target), `biome.json`, and a root Vitest config. Pin every version.
  - Root scripts: `test`, `lint`, `format`, `typecheck`, all running recursively.
  - Check: `pnpm install`, `pnpm lint`, and `pnpm typecheck` succeed.
  - _Requirements: 1.3, 1.4_

- [x] 1.2 Create the `@retrogenie/console` package
  - `packages/console/package.json`: exports `.` and `./testing`; no runtime dependencies; `fast-check` as a dev dependency and an optional peer dependency.
  - Add `tsconfig.json`, an empty `src/index.ts`, `src/testing/index.ts`, and a placeholder test that passes.
  - Check: `pnpm --filter @retrogenie/console test` and `typecheck` pass.
  - _Requirements: 1.4, 1.5_

- [x] 1.3 Add the determinism guard
  - Biome `noRestrictedGlobals` overrides for `packages/{console,engines,link}/src/**`, plus the DOM globals for `packages/console/src/**`.
  - Add the GritQL plugin `biome-plugins/determinism.grit` for the banned `Math` functions and `**` (design section 13). First confirm that the pinned Biome version can scope plugins by path. If it cannot, write `tests/determinism-guard.test.ts` instead, and note the outcome in design open point O-11.
  - Add `packages/console/lint-fixtures/determinism-bad.ts`, which breaks every rule, and a `lint:guard-selftest` script that fails unless every break is reported.
  - Check: `pnpm lint` passes on `src`; `pnpm lint:guard-selftest` passes.
  - _Requirements: 14.1, 14.2, 14.3_

### 2. Constants and test generators

- [x] 2.1 Add `limits.ts` and `result.ts`
  - Add `LIMITS` and the other constants from design section 2, frozen, plus `Result<T, E>`.
  - Unit test `limits.test.ts` asserts each value against design section 2.
  - Check: test passes.
  - _Requirements: 1.1, 1.2, 1.3_

- [x] 2.2 Add the base arbitraries
  - In `src/testing/arbitraries.ts`: `arbShade`, `arbInt32` (biased to edges and the 2^26 boundaries), `arbU32`, `arbBytes(n)`, `arbButtons`, and `arbButtonLog`.
  - Check: a smoke test samples each one and checks its range.
  - _Requirements: 7.2, 8.2, 9.1, 12.2_

### 3. Fixed-point math

- [x] 3.1 Add fixed-point arithmetic in `fx.ts`
  - Add `FX_ONE`, `FX_MAX`, `FX_MIN`, `fxFromInt`, `fxFloor`, `fxAdd`, `fxSub`, `fxMul` (fast path plus exact path), and `fxDiv` (with exact remainder correction and the divide-by-zero rule).
  - Write unit tests first: zero, ±1, the int32 extremes, negative floor rounding (`fxMul(-1, 1)` is -1, not 0), and saturation.
  - Check: `fx.test.ts` passes.
  - _Requirements: 8.1, 8.2, 8.3_

- [x] 3.2 Write property test CR-P15: fixed-point matches the BigInt reference
  - In `fx.prop.test.ts`, test named `CR-P15 ...`. The reference uses BigInt with floor division and clamping, inside the test only.
  - Check: passes with 1,000 runs.
  - _Requirements: 8.1, 8.2, 8.3_

- [x] 3.3 Add the sine table and `fxSin` and `fxCos`
  - `scripts/gen-sin-table.ts` builds the first quarter with `Math.round(256 * Math.sin(...))` and mirrors it. Commit its output as the `SIN_TABLE` literal in `fx-trig.ts`.
  - Unit test: the table has 256 entries, equals the script output, and spot values are `sin(0) = 0`, `sin(64) = 256`, `sin(192) = -256`.
  - Check: test passes, and `pnpm lint` shows no banned `Math` call in `src`.
  - _Requirements: 8.4, 8.5_

- [x] 3.4 Write property test CR-P16: trig identities
  - In `fx-trig.prop.test.ts`.
  - Check: passes.
  - _Requirements: 8.4_

### 4. PRNG and hashing

- [x] 4.1 Add `rngNext` and `rngInt` in `rng.ts`
  - Unit test with frozen known-answer vectors: the first 5 outputs for seeds 0, 1, and 0xFFFFFFFF, cross-checked against a published mulberry32 reference (cite it in a test comment). Also test that `rngInt` clamps bounds.
  - Check: `rng.test.ts` passes.
  - _Requirements: 9.1, 9.2, 9.3, 9.4_

- [x] 4.2 Write property test CR-P17: PRNG determinism and range
  - In `rng.prop.test.ts`.
  - Check: passes.
  - _Requirements: 9.1, 9.2, 9.3_

- [x] 4.3 Add `hashBytes` and `hashWords` (MurmurHash3 x86 32-bit) in `hash.ts`
  - Unit test with published known-answer vectors (cite the source), including the empty input and a non-zero seed. `hashWords` must not allocate.
  - Check: `hash.test.ts` passes.
  - _Requirements: 10.1, 10.4_

- [x] 4.4 Write property test CR-P18: word hash equals byte hash, and a single-word change changes it
  - In `hash.prop.test.ts`.
  - Check: passes.
  - _Requirements: 10.1, 10.2, 10.3_

### 5. Input

- [x] 5.1 Add buttons, mask helpers, and the keyboard map in `input.ts`
  - Add `BUTTON`, `BUTTON_ORDER`, `toMask`, `isDown`, `pressedEdges`, `releasedEdges`, `HOST_RESERVED_BUTTONS`, `toSimMask`, `KEY_MAP`, and `buttonForKeyCode`.
  - Unit test: each `KEY_MAP` row matches design section 7, and every button has at least one key.
  - Check: `input.test.ts` passes.
  - _Requirements: 7.1, 7.7, 7.8_

- [x] 5.2 Write property test CR-P13: mask reduction and edges
  - In `input.prop.test.ts`.
  - Check: passes.
  - _Requirements: 7.2, 7.3, 7.8_

- [x] 5.3 Add the input latch in `input-latch.ts`
  - Add `emptyLatch`, `latchDown`, `latchUp`, `latchReleaseAll`, and `latchSample`.
  - Unit tests: a tap inside one frame, a hold across frames, two keys for one button, a finger sliding between buttons, and key auto-repeat.
  - Add `arbLatchScript` to the arbitraries.
  - Check: `input-latch.test.ts` passes.
  - _Requirements: 7.4, 7.5, 7.6_

- [x] 5.4 Write property test CR-P14: latch model
  - In `input-latch.prop.test.ts`.
  - Check: passes.
  - _Requirements: 7.4, 7.5, 7.6_

### 6. Tiles, palettes, framebuffer

- [x] 6.1 Add the tile format in `tile.ts`
  - Add `packTile`, `unpackTile`, `tilePixel`, `flipPixelsX`, and `flipPixelsY`.
  - Unit test with one hand-written tile whose bytes are spelled out in the test.
  - Add `arbTilePixels`, `arbTileBytes`, and `arbTileBank(n)`.
  - Check: `tile.test.ts` passes.
  - _Requirements: 3.1, 3.3_

- [x] 6.2 Write property test CR-P4: tile pack round trip
  - In `tile.prop.test.ts`.
  - Check: passes.
  - _Requirements: 3.2_

- [x] 6.3 Add palettes and the framebuffer in `palette.ts` and `framebuffer.ts`
  - Add `PALETTES` with the colors from `art-style.md`, `DEFAULT_PALETTE_ID`, `createFramebuffer`, and `toRgba`.
  - Unit test: there are 4 palettes, the ids are snake_case, the default is `graveyard_green`, and shade 0 is brighter than shade 3 in every palette.
  - Add `arbFramebuffer` and `arbPalette`.
  - Check: tests pass.
  - _Requirements: 2.5, 2.6, 2.7_

- [x] 6.4 Write property test CR-P3: palette mapping
  - In `framebuffer.prop.test.ts`.
  - Check: passes.
  - _Requirements: 2.5, 2.7_

### 7. Font and text

- [x] 7.1 Draw the font and add the text helpers
  - Write `font-data.ts` with 96 8 × 8 glyphs as row strings: convert glyphs U+0020 to U+007E from the public-domain `font8x8_basic` (D-44), retouch any that read poorly, and draw the fallback box. Never use a font from a Nintendo product or other console ROM (L-06). Add the credit to `NOTICE.md`.
  - Add `font.ts` with `GLYPHS`, `FALLBACK_GLYPH`, the packed font bank, `textToGlyphs`, and `isRenderableText`.
  - `scripts/font-preview.ts` prints every glyph as text.
  - Unit test: there are 96 glyphs, each with 8 rows of 8 characters using only `.` and `#`.
  - Check: test passes; the human reviews the `font-preview` output (screenshot needed: font preview).
  - _Requirements: 6.1, 6.2, 6.5_

- [x] 7.2 Write property test CR-P12: text to glyphs
  - In `font.prop.test.ts`, with `arbGlyphText`.
  - Check: passes.
  - _Requirements: 6.3, 6.4_

### 8. Scene and renderer

- [x] 8.1 Add scene types and helpers in `scene.ts`
  - Add `Scene`, `Sprite`, `BackgroundMap`, `HUD_EMPTY`, `HUD_TILE_BASE`, `HUD_GLYPH_BASE`, `hudTile`, `hudGlyph`, `withHudText`, `metaSprite`, and `checkScene` with every issue code in design section 5.
  - Unit tests: one per `checkScene` issue code, plus `metaSprite` tile order with each flip.
  - Check: `scene.test.ts` passes.
  - _Requirements: 4.4, 4.7, 5.7, 5.8_

- [x] 8.2 Add the scene arbitraries
  - Add to `src/testing/arbitraries.ts` and re-export from `src/testing/index.ts`: `arbSpritePos`, `arbOnScreenPos16`, `arbOverlappingPair`, `arbHud`, `arbBackgroundScene`, `arbScroll`, `arbOffset`, `arbCrowdedScene` (often more than 40 sprites and more than 10 on a line), and `arbAnyScene` (includes broken references, non-integers, extreme values, and malformed HUD and background).
  - Also re-export `arbGlyphText` from `src/testing/index.ts`. Task 7.2 added it to `arbitraries.ts` but not to the index.
  - Check: a smoke test in `src/testing/arbitraries.test.ts` samples each one.
  - _Requirements: 4.4, 4.7, 5.3, 5.6_

- [x] 8.3 Implement `renderScene` in `render.ts`
  - Signature: `renderScene(scene: Scene, target?: Framebuffer): Framebuffer`. The optional `target` is a caller-owned buffer that is fully overwritten and returned.
  - Scanline renderer per design section 5: backdrop and background, sprite selection per line with both caps, earlier sprites on top, opaque HUD, and the optional target.
  - Unit tests first, with small hand-made scenes: an empty scene, one background tile, one sprite with each flip, two overlapping sprites, 11 sprites on one line, 41 sprites, a HUD glyph over a sprite, and scrolling past the map edge.
  - Freeze golden `hashBytes` values for 5 hand-made scenes.
  - Check: `render.test.ts` passes.
  - _Requirements: 2.1, 4.1, 4.2, 4.3, 4.6, 5.1 to 5.6, 15.2_

- [x] 8.4 Write property tests CR-P1, CR-P2, CR-P10, CR-P11: framebuffer, purity, scroll, HUD
  - In `src/render-framebuffer.prop.test.ts`. One test per property, and each test name starts with its ID: CR-P1 framebuffer totality, CR-P2 render purity, CR-P10 background scroll translation, CR-P11 HUD layering.
  - Generators, all from `src/testing/arbitraries.ts`: CR-P1 `arbAnyScene`; CR-P2 `arbAnyScene` and `arbBytes(LIMITS.framebufferSize)` for the prior target contents (not `arbFramebuffer`, which only yields shades 0 to 3); CR-P10 `arbBackgroundScene`, `arbScroll`, `arbOffset`; CR-P11 `arbAnyScene`, `arbHud`.
  - Check: all four pass, with 200 runs each.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 5.6, 5.8_
- [x] 8.5 Write property tests CR-P5 to CR-P9: sprites
  - In `src/render-sprites.prop.test.ts`. One test per property, and each test name starts with its ID: CR-P5 single sprite placement, flips, and transparency; CR-P6 sprite priority; CR-P7 per-screen sprite cap; CR-P8 per-line sprite cap; CR-P9 metasprite flip.
  - Generators (as in the design table): CR-P5 `arbTileBytes`, `arbSpritePos`, `fc.boolean()`, `arbShade`; CR-P6 `arbOverlappingPair`; CR-P7 `arbCrowdedScene`; CR-P8 `arbCrowdedScene`, `fc.integer({ min: 0, max: 143 })`; CR-P9 `arbTileBank(4)`, `arbOnScreenPos16`, `fc.boolean()`.
  - Check: all five pass.
  - _Requirements: 3.3, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_
- [x] 8.6 Add the cross-engine corpus
  - `scripts/render-corpus.ts` builds 200 scenes from `arbAnyScene` with the fixed fast-check seed 42 and writes `test-fixtures/render-corpus.json` (package-relative) with the seed, the count, and one `hashBytes(renderScene(scene))` per scene.
  - `src/render-corpus.test.ts` (next to the code, per tech-conventions) checks that Node reproduces every stored hash.
  - The render benchmark (`render.bench.ts`) is cut (D-49). R15.1 is met by a manual or later measurement, and it was never a gate.
  - Check: the corpus test passes.
  - _Requirements: 15.1_
### 9. Audio

- [x] 9.1 Add audio types and channel state
  - `src/audio/types.ts`: `CHANNEL`, `AudioEvent`, `ChannelState`, the sound data types (`Instrument`, `Sfx`, `MusicTrack`, `MusicPattern`, `SoundBank`, `AudioCommand`), `CELL_HOLD`, and `CELL_REST`. Sound limits are read from the audio keys already in `LIMITS` (`sfxPerBankMax` to `audioEventsPerChannelMax`); do not copy their values.
  - `src/audio/channel-state.ts`: `initialChannelStates` and `applyAudioEvents`.
  - Unit tests: each event type folds as expected.
  - Check: tests pass.
  - _Requirements: 11.1, 11.2, 11.8_

- [x] 9.2 Implement music playback in `audio/sequencer.ts`
  - Add `AudioState`, `initialAudioState`, and `audioStep` with `play_music`, `stop_music`, and `silence`: rows, hold, rest, loop, envelopes, sweep on pulse 1 only, and minimal event output.
  - Unit tests: a 2-row pattern over 3 loops, envelope decay to 0, sweep, and restarting a playing pattern.
  - Export no read accessors for `AudioState` from `index.ts`.
  - Check: tests pass.
  - _Requirements: 11.3, 11.5, 11.9_

- [x] 9.3 Add sound effects that borrow a channel
  - Add `play_sfx`, the `AudioCommand` variant `{ type: "play_sfx"; sfx: number }`, handled by `audioStep` in `src/audio/sequencer.ts`: a full channel setup on the first frame, replacement of an effect already on the channel, and a full resync to the music voice (or a note-off) when the effect ends. Unknown indexes are ignored.
  - Unit tests: an effect over music, an effect over silence, two effects on one channel, and an unknown index.
  - Check: tests pass.
  - _Requirements: 11.4, 11.6_

- [x] 9.4 Add the audio arbitraries
  - Add to `src/testing/arbitraries.ts` and re-export from `src/testing/index.ts`: `arbSoundBank` (valid), `arbAnySoundBank` (with out-of-range values and missing items), `arbAudioCommandLog`, and `arbSfxLog`.
  - Check: a smoke test samples each one.
  - _Requirements: 11.2, 11.7_

- [x] 9.5 Write property test CR-P19: audio totality and event ranges
  - In `src/audio/sequencer.prop.test.ts`, with `arbAnySoundBank` and `arbAudioCommandLog`.
  - Check: passes.
  - _Requirements: 11.3, 11.6, 11.7_

- [x] 9.6 Write property test CR-P20: borrow and give back
  - In `src/audio/sequencer.prop.test.ts` (same file as 9.5), with `arbSoundBank` and `arbSfxLog`.
  - Compare audible state: `on` always; `pitch`, `volume`, and the channel's own parameter only while `on` is true. The holding effect is the latest `play_sfx` whose effect uses that channel.
  - Check: passes.
  - _Requirements: 11.3, 11.4, 11.5_

- [ ] 9.7 Add the sound effect presets
  - Add `src/audio/presets.ts` exporting `SFX_PRESETS: readonly { id: string; sfx: Sfx }[]` (D-43), where `Sfx` comes from `audio/types.ts`. Ids: `pickup_coin`, `jump`, `laser`, `explosion`, `hit`, `power_up`, `blip`.
  - Unit test: ids are unique snake_case, and every preset is within the sound data limits.
  - Check: test passes; the human listens to each preset in the web app or a WAV preview (screenshot needed: none).
  - _Requirements: 11.2, 11.10_

### 10. Step/render contract and runner

- [ ] 10.1 Add `sim.ts` and the fixture simulations
  - Add `Simulation`, `StepResult`, `Checkpoint`, `runFrames`, and `checkSimulationContract`, plus `chainSim`, `mutatingSim`, and `flakySim` in `src/testing/`.
  - Unit tests: the checker reports `mutated_input` for `mutatingSim` and `nondeterministic` for `flakySim`, and reports nothing for `chainSim`.
  - Check: `sim.test.ts` passes.
  - _Requirements: 12.1, 12.3, 12.4_

- [ ] 10.2 Write property test CR-P21: runner determinism and checkpoint frames
  - In `src/sim.prop.test.ts`, with `arbU32`, `arbButtonLog`, and `fc.integer({ min: 1, max: 600 })` for the checkpoint interval.
  - Check: passes.
  - _Requirements: 12.2, 12.4_

### 11. Replay files (deferred to post-hackathon, D-48)
No tasks in this group for the hackathon build. The replay codec and verifier (`replay.ts`, `base64url.ts`, `arbReplayFile`, `arbReplayText`) and the properties CR-P22 and CR-P23 stay specified in requirements R13 and design section 12, and are scheduled after the hackathon. Group 10's `runFrames` and `Checkpoint` stay in scope, and spec LC replays its own turn log without this codec.
### 12. Wrap-up

- [ ] 12.1 Finish the public API and package README
  - Make `src/index.ts` a list of named re-exports (no `export *`) of every public export of these modules: `limits`, `result`, `framebuffer`, `palette`, `tile`, `font`, `font-data`, `scene`, `render`, `input`, `input-latch`, `fx`, `fx-trig`, `rng`, `hash`, `audio/types`, `audio/channel-state`, `audio/sequencer`, `audio/presets`, and `sim`. Read the real export lists from those files; do not work from memory.
  - Do not export `testing/` (it has its own `./testing` entry), `scripts/`, or anything from the deferred `replay.ts` and `base64url.ts`. Export no read accessors for `AudioState` (task 9.2).
  - Remove the "exports nothing" placeholder.
  - Check: `pnpm typecheck`, `pnpm lint`, and `pnpm --filter @retrogenie/console test` all pass, with every test from CR-P1 to CR-P21 present (`vitest run` output lists all 21 IDs; CR-P22 and CR-P23 are deferred, D-48).
  - _Requirements: 1.1, 1.3, 1.4_

- [ ] 12.2 Add a sync test between `LIMITS` and `console-spec.md`
  - Write `src/limits-sync.test.ts` (next to `limits.test.ts`; it is a single-package test, so not in a top-level `tests/` folder). It reads `.kiro/steering/console-spec.md` by a path relative to the package and asserts that its screen size, tile size, shade count, sprite limits, and glyph-set line match `LIMITS`, so a limit cannot change in one place only.
  - Compare numbers, not prose. Capture them with regexes and compare to `LIMITS`: `- Screen: (\d+) × (\d+) pixels, which is (\d+) × (\d+) tiles` to `screenWidth`, `screenHeight`, `screenTilesX`, `screenTilesY`; `- Tile: (\d+) × \d+ pixels` to `tileSize`; `- Exactly (\d+) shades` to `shadeCount`; `- Up to (\d+) sprites on screen and up to (\d+) on one horizontal line` to `spritesPerScreen`, `spritesPerLine`; `- Tile bank: up to (\d+) unique tiles` to `tileBankMax`.
  - The test also expects the console-spec lines that record D-39 to D-42, checked as substrings: `Layers, drawn back to front (D-39)`, `(D-40)` on the tile bank line, `Select = Shift (D-41)`, and `Any other character shows as a box (D-42)`. `console-spec.md` was updated on 2026-11-13, so these exist as written.
  - Check: the test passes once `console-spec.md` has those lines.
  - _Requirements: 1.1, 1.3, 6.1_

## Notes

How to work these tasks:
- Do them in order. Each task ends with a check you can run.
- Tests run once, headless in Node: `pnpm --filter @retrogenie/console test` (which runs `vitest run`). Never use watch mode.
- Commands that take more than 3 seconds go through background processes (`shell-command-usage.md`).
- Commit after each task with Conventional Commits, for example `feat(console): add fixed-point arithmetic`, and put `Spec: console-runtime, task N.M` in the commit body.
- A property test task is done when the test passes. If it finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.

## Task Dependency Graph

Groups run in order: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 12 (group 11 is deferred). Within a group, tasks run in numeric order, and each task follows the one before it. The task text also states these dependencies:

- 1.2 needs 1.1 (the workspace root). 1.3 needs 1.2 (it lints the package source).
- Each property test follows the module task it tests in the same group: 3.2 after 3.1, 3.4 after 3.3, 4.2 after 4.1, 4.4 after 4.3, 5.2 after 5.1, 5.4 after 5.3, 6.2 after 6.1, 6.4 after 6.3, 7.2 after 7.1, 8.4 and 8.5 after 8.3, 9.5 and 9.6 after 9.4, 10.2 after 10.1.
- 5.4 uses `arbLatchScript`, which task 5.3 adds.
- 8.6 needs the renderer from 8.3.
- 12.1 checks every property from CR-P1 to CR-P21, so it runs after all other tasks.
- 12.2 reads `LIMITS` from 2.1 and the console-spec lines that already exist.

```json
{
  "waves": [
    {"wave": 1, "tasks": ["1.1"]},
    {"wave": 2, "tasks": ["1.2"]},
    {"wave": 3, "tasks": ["1.3"]},
    {"wave": 4, "tasks": ["2.1"]},
    {"wave": 5, "tasks": ["2.2"]},
    {"wave": 6, "tasks": ["3.1"]},
    {"wave": 7, "tasks": ["3.2"]},
    {"wave": 8, "tasks": ["3.3"]},
    {"wave": 9, "tasks": ["3.4"]},
    {"wave": 10, "tasks": ["4.1"]},
    {"wave": 11, "tasks": ["4.2"]},
    {"wave": 12, "tasks": ["4.3"]},
    {"wave": 13, "tasks": ["4.4"]},
    {"wave": 14, "tasks": ["5.1"]},
    {"wave": 15, "tasks": ["5.2"]},
    {"wave": 16, "tasks": ["5.3"]},
    {"wave": 17, "tasks": ["5.4"]},
    {"wave": 18, "tasks": ["6.1"]},
    {"wave": 19, "tasks": ["6.2"]},
    {"wave": 20, "tasks": ["6.3"]},
    {"wave": 21, "tasks": ["6.4"]},
    {"wave": 22, "tasks": ["7.1"]},
    {"wave": 23, "tasks": ["7.2"]},
    {"wave": 24, "tasks": ["8.1"]},
    {"wave": 25, "tasks": ["8.2"]},
    {"wave": 26, "tasks": ["8.3"]},
    {"wave": 27, "tasks": ["8.4"]},
    {"wave": 28, "tasks": ["8.5"]},
    {"wave": 29, "tasks": ["8.6"]},
    {"wave": 30, "tasks": ["9.1"]},
    {"wave": 31, "tasks": ["9.2"]},
    {"wave": 32, "tasks": ["9.3"]},
    {"wave": 33, "tasks": ["9.4"]},
    {"wave": 34, "tasks": ["9.5"]},
    {"wave": 35, "tasks": ["9.6"]},
    {"wave": 36, "tasks": ["9.7"]},
    {"wave": 37, "tasks": ["10.1"]},
    {"wave": 38, "tasks": ["10.2"]},
    {"wave": 39, "tasks": ["12.1"]},
    {"wave": 40, "tasks": ["12.2"]}
  ]
}
```
