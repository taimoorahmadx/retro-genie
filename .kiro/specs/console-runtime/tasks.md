# Implementation Plan: Console Runtime

**Spec:** console-runtime (CR).

## Overview

**Status:** approved, 2026-11-13. Requirements and design are approved, and D-39 to D-42 are recorded in `docs/decisions.md`. Ready to start at task 1.1.

This plan builds `packages/console` (spec CR) in 12 groups, from the workspace scaffold to the public API. The groups cover constants, fixed-point math, PRNG and hashing, input, tiles and palettes, font, the renderer, audio, the step/render runner, and replay files. Each correctness property, CR-P1 to CR-P23 in design.md, has its own property test task.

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

- [ ] 1.3 Add the determinism guard
  - Biome `noRestrictedGlobals` overrides for `packages/{console,engines,link}/src/**`, plus the DOM globals for `packages/console/src/**`.
  - Add the GritQL plugin `biome-plugins/determinism.grit` for the banned `Math` functions and `**` (design section 13). First confirm that the pinned Biome version can scope plugins by path. If it cannot, write `tests/determinism-guard.test.ts` instead, and note the outcome in design open point O-11.
  - Add `packages/console/lint-fixtures/determinism-bad.ts`, which breaks every rule, and a `lint:guard-selftest` script that fails unless every break is reported.
  - Check: `pnpm lint` passes on `src`; `pnpm lint:guard-selftest` passes.
  - _Requirements: 14.1, 14.2, 14.3_

### 2. Constants and test generators

- [ ] 2.1 Add `limits.ts` and `result.ts`
  - Add `LIMITS` and the other constants from design section 2, frozen, plus `Result<T, E>`.
  - Unit test `limits.test.ts` asserts each value against design section 2.
  - Check: test passes.
  - _Requirements: 1.1, 1.2, 1.3_

- [ ] 2.2 Add the base arbitraries
  - In `src/testing/arbitraries.ts`: `arbShade`, `arbInt32` (biased to edges and the 2^26 boundaries), `arbU32`, `arbBytes(n)`, `arbButtons`, and `arbButtonLog`.
  - Check: a smoke test samples each one and checks its range.
  - _Requirements: 7.2, 8.2, 9.1, 12.2_

### 3. Fixed-point math

- [ ] 3.1 Add fixed-point arithmetic in `fx.ts`
  - Add `FX_ONE`, `FX_MAX`, `FX_MIN`, `fxFromInt`, `fxFloor`, `fxAdd`, `fxSub`, `fxMul` (fast path plus exact path), and `fxDiv` (with exact remainder correction and the divide-by-zero rule).
  - Write unit tests first: zero, ±1, the int32 extremes, negative floor rounding (`fxMul(-1, 1)` is -1, not 0), and saturation.
  - Check: `fx.test.ts` passes.
  - _Requirements: 8.1, 8.2, 8.3_

- [ ] 3.2 Write property test CR-P15: fixed-point matches the BigInt reference
  - In `fx.prop.test.ts`, test named `CR-P15 ...`. The reference uses BigInt with floor division and clamping, inside the test only.
  - Check: passes with 1,000 runs.
  - _Requirements: 8.1, 8.2, 8.3_

- [ ] 3.3 Add the sine table and `fxSin` and `fxCos`
  - `scripts/gen-sin-table.ts` builds the first quarter with `Math.round(256 * Math.sin(...))` and mirrors it. Commit its output as the `SIN_TABLE` literal in `fx-trig.ts`.
  - Unit test: the table has 256 entries, equals the script output, and spot values are `sin(0) = 0`, `sin(64) = 256`, `sin(192) = -256`.
  - Check: test passes, and `pnpm lint` shows no banned `Math` call in `src`.
  - _Requirements: 8.4, 8.5_

- [ ] 3.4 Write property test CR-P16: trig identities
  - In `fx-trig.prop.test.ts`.
  - Check: passes.
  - _Requirements: 8.4_

### 4. PRNG and hashing

- [ ] 4.1 Add `rngNext` and `rngInt` in `rng.ts`
  - Unit test with frozen known-answer vectors: the first 5 outputs for seeds 0, 1, and 0xFFFFFFFF, cross-checked against a published mulberry32 reference (cite it in a test comment). Also test that `rngInt` clamps bounds.
  - Check: `rng.test.ts` passes.
  - _Requirements: 9.1, 9.2, 9.3, 9.4_

- [ ] 4.2 Write property test CR-P17: PRNG determinism and range
  - In `rng.prop.test.ts`.
  - Check: passes.
  - _Requirements: 9.1, 9.2, 9.3_

- [ ] 4.3 Add `hashBytes` and `hashWords` (MurmurHash3 x86 32-bit) in `hash.ts`
  - Unit test with published known-answer vectors (cite the source), including the empty input and a non-zero seed. `hashWords` must not allocate.
  - Check: `hash.test.ts` passes.
  - _Requirements: 10.1, 10.4_

- [ ] 4.4 Write property test CR-P18: word hash equals byte hash, and a single-word change changes it
  - In `hash.prop.test.ts`.
  - Check: passes.
  - _Requirements: 10.1, 10.2, 10.3_

### 5. Input

- [ ] 5.1 Add buttons, mask helpers, and the keyboard map in `input.ts`
  - Add `BUTTON`, `BUTTON_ORDER`, `toMask`, `isDown`, `pressedEdges`, `releasedEdges`, `HOST_RESERVED_BUTTONS`, `toSimMask`, `KEY_MAP`, and `buttonForKeyCode`.
  - Unit test: each `KEY_MAP` row matches design section 7, and every button has at least one key.
  - Check: `input.test.ts` passes.
  - _Requirements: 7.1, 7.7, 7.8_

- [ ] 5.2 Write property test CR-P13: mask reduction and edges
  - In `input.prop.test.ts`.
  - Check: passes.
  - _Requirements: 7.2, 7.3, 7.8_

- [ ] 5.3 Add the input latch in `input-latch.ts`
  - Add `emptyLatch`, `latchDown`, `latchUp`, `latchReleaseAll`, and `latchSample`.
  - Unit tests: a tap inside one frame, a hold across frames, two keys for one button, a finger sliding between buttons, and key auto-repeat.
  - Add `arbLatchScript` to the arbitraries.
  - Check: `input-latch.test.ts` passes.
  - _Requirements: 7.4, 7.5, 7.6_

- [ ] 5.4 Write property test CR-P14: latch model
  - In `input-latch.prop.test.ts`.
  - Check: passes.
  - _Requirements: 7.4, 7.5, 7.6_

### 6. Tiles, palettes, framebuffer

- [ ] 6.1 Add the tile format in `tile.ts`
  - Add `packTile`, `unpackTile`, `tilePixel`, `flipPixelsX`, and `flipPixelsY`.
  - Unit test with one hand-written tile whose bytes are spelled out in the test.
  - Add `arbTilePixels`, `arbTileBytes`, and `arbTileBank(n)`.
  - Check: `tile.test.ts` passes.
  - _Requirements: 3.1, 3.3_

- [ ] 6.2 Write property test CR-P4: tile pack round trip
  - In `tile.prop.test.ts`.
  - Check: passes.
  - _Requirements: 3.2_

- [ ] 6.3 Add palettes and the framebuffer in `palette.ts` and `framebuffer.ts`
  - Add `PALETTES` with the colors from `art-style.md`, `DEFAULT_PALETTE_ID`, `createFramebuffer`, and `toRgba`.
  - Unit test: there are 4 palettes, the ids are snake_case, the default is `graveyard_green`, and shade 0 is brighter than shade 3 in every palette.
  - Add `arbFramebuffer` and `arbPalette`.
  - Check: tests pass.
  - _Requirements: 2.5, 2.6, 2.7_

- [ ] 6.4 Write property test CR-P3: palette mapping
  - In `framebuffer.prop.test.ts`.
  - Check: passes.
  - _Requirements: 2.5, 2.7_

### 7. Font and text

- [ ] 7.1 Draw the font and add the text helpers
  - Write `font-data.ts` with 96 8 × 8 glyphs as row strings: convert glyphs U+0020 to U+007E from the public-domain `font8x8_basic` (D-44), retouch any that read poorly, and draw the fallback box. Never use a font from a Nintendo product or other console ROM (L-06). Add the credit to `NOTICE.md`.
  - Add `font.ts` with `GLYPHS`, `FALLBACK_GLYPH`, the packed font bank, `textToGlyphs`, and `isRenderableText`.
  - `scripts/font-preview.ts` prints every glyph as text.
  - Unit test: there are 96 glyphs, each with 8 rows of 8 characters using only `.` and `#`.
  - Check: test passes; the human reviews the `font-preview` output (screenshot needed: font preview).
  - _Requirements: 6.1, 6.2, 6.5_

- [ ] 7.2 Write property test CR-P12: text to glyphs
  - In `font.prop.test.ts`, with `arbGlyphText`.
  - Check: passes.
  - _Requirements: 6.3, 6.4_

### 8. Scene and renderer

- [ ] 8.1 Add scene types and helpers in `scene.ts`
  - Add `Scene`, `Sprite`, `BackgroundMap`, `HUD_EMPTY`, `HUD_TILE_BASE`, `HUD_GLYPH_BASE`, `hudTile`, `hudGlyph`, `withHudText`, `metaSprite`, and `checkScene` with every issue code in design section 5.
  - Unit tests: one per `checkScene` issue code, plus `metaSprite` tile order with each flip.
  - Check: `scene.test.ts` passes.
  - _Requirements: 4.4, 4.7, 5.7, 5.8_

- [ ] 8.2 Add the scene arbitraries
  - Add `arbSpritePos`, `arbOnScreenPos16`, `arbOverlappingPair`, `arbHud`, `arbBackgroundScene`, `arbScroll`, `arbOffset`, `arbCrowdedScene` (often more than 40 sprites and more than 10 on a line), and `arbAnyScene` (includes broken references, non-integers, extreme values, and malformed HUD and background).
  - Check: a smoke test samples each one.
  - _Requirements: 4.4, 4.7, 5.3, 5.6_

- [ ] 8.3 Implement `renderScene` in `render.ts`
  - Scanline renderer per design section 5: backdrop and background, sprite selection per line with both caps, earlier sprites on top, opaque HUD, and the optional target.
  - Unit tests first, with small hand-made scenes: an empty scene, one background tile, one sprite with each flip, two overlapping sprites, 11 sprites on one line, 41 sprites, a HUD glyph over a sprite, and scrolling past the map edge.
  - Freeze golden `hashBytes` values for 5 hand-made scenes.
  - Check: `render.test.ts` passes.
  - _Requirements: 2.1, 4.1, 4.2, 4.3, 4.6, 5.1 to 5.6, 15.2_

- [ ] 8.4 Write property test CR-P1: framebuffer totality
  - In `render.prop.test.ts`.
  - Check: passes with 200 runs.
  - _Requirements: 2.1, 2.2, 4.4, 4.7, 5.6, 5.8_

- [ ] 8.5 Write property test CR-P2: render purity
  - Check: passes.
  - _Requirements: 2.3, 2.4_

- [ ] 8.6 Write property test CR-P5: single sprite placement, flips, transparency
  - Check: passes.
  - _Requirements: 3.3, 5.1, 5.2, 5.6_

- [ ] 8.7 Write property test CR-P6: sprite priority
  - Check: passes.
  - _Requirements: 5.5_

- [ ] 8.8 Write property test CR-P7: per-screen sprite cap
  - Check: passes.
  - _Requirements: 5.3_

- [ ] 8.9 Write property test CR-P8: per-line sprite cap
  - Check: passes.
  - _Requirements: 5.4_

- [ ] 8.10 Write property test CR-P9: metasprite flip
  - Check: passes.
  - _Requirements: 5.7_

- [ ] 8.11 Write property test CR-P10: background scroll translation
  - Check: passes.
  - _Requirements: 4.2, 4.3, 4.5_

- [ ] 8.12 Write property test CR-P11: HUD layering
  - Check: passes.
  - _Requirements: 4.1, 4.6_

- [ ] 8.13 Add the render benchmark and the cross-engine corpus
  - `render.bench.ts` renders the worst-case scene; record the median in the task's commit body. It is not a gate.
  - `scripts/render-corpus.ts` writes `test-fixtures/render-corpus.json`, and `render-corpus.test.ts` checks that Node reproduces every hash.
  - Check: `vitest bench --run` prints a result; the corpus test passes.
  - _Requirements: 15.1_

### 9. Audio

- [ ] 9.1 Add audio types and channel state
  - `audio/types.ts`: `CHANNEL`, `AudioEvent`, sound data types, `CELL_HOLD`, `CELL_REST`, and the limits.
  - `audio/channel-state.ts`: `initialChannelStates` and `applyAudioEvents`.
  - Unit tests: each event type folds as expected.
  - Check: tests pass.
  - _Requirements: 11.1, 11.2, 11.8_

- [ ] 9.2 Implement music playback in `audio/sequencer.ts`
  - Add `AudioState`, `initialAudioState`, and `audioStep` with `play_music`, `stop_music`, and `silence`: rows, hold, rest, loop, envelopes, sweep on pulse 1 only, and minimal event output.
  - Unit tests: a 2-row pattern over 3 loops, envelope decay to 0, sweep, and restarting a playing pattern.
  - Export no read accessors for `AudioState` from `index.ts`.
  - Check: tests pass.
  - _Requirements: 11.3, 11.5, 11.9_

- [ ] 9.3 Add sound effects that borrow a channel
  - Add `play_sfx`: a full channel setup on the first frame, replacement of an effect already on the channel, and a full resync to the music voice (or a note-off) when the effect ends. Unknown indexes are ignored.
  - Unit tests: an effect over music, an effect over silence, two effects on one channel, and an unknown index.
  - Check: tests pass.
  - _Requirements: 11.4, 11.6_

- [ ] 9.4 Add the audio arbitraries
  - Add `arbSoundBank` (valid), `arbAnySoundBank` (with out-of-range values and missing items), `arbAudioCommandLog`, and `arbSfxLog`.
  - Check: a smoke test samples each one.
  - _Requirements: 11.2, 11.7_

- [ ] 9.5 Write property test CR-P19: audio totality and event ranges
  - In `audio/sequencer.prop.test.ts`.
  - Check: passes.
  - _Requirements: 11.3, 11.6, 11.7_

- [ ] 9.6 Write property test CR-P20: borrow and give back
  - Check: passes.
  - _Requirements: 11.3, 11.4, 11.5_

- [ ] 9.7 Add the sound effect presets
  - Add `audio/presets.ts` with `SFX_PRESETS` (D-43): `pickup_coin`, `jump`, `laser`, `explosion`, `hit`, `power_up`, `blip`, written in our `Sfx` format.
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
  - In `sim.prop.test.ts`.
  - Check: passes.
  - _Requirements: 12.2, 12.4_

### 11. Replay files

- [ ] 11.1 Add the replay codec and verifier in `replay.ts`
  - Add an internal base64url codec, `encodeReplay` with fixed key order, `decodeReplay` with every check and error code in design section 12, and `verifyReplay`.
  - Unit tests: one per error code, and a 1-hour log at the frame limit.
  - Add `arbReplayFile` and `arbReplayText`.
  - Check: `replay.test.ts` passes.
  - _Requirements: 13.1, 13.3, 13.5_

- [ ] 11.2 Write property test CR-P22: replay round trip and total decoding
  - In `replay.prop.test.ts`.
  - Check: passes.
  - _Requirements: 13.2, 13.3, 13.5_

- [ ] 11.3 Write property test CR-P23: replay verification finds the first divergence
  - Check: passes.
  - _Requirements: 13.4_

### 12. Wrap-up

- [ ] 12.1 Finish the public API and package README
  - Make every export in design sections "Components and Interfaces" a named export from `src/index.ts`, and remove anything else.
  - Check: `pnpm typecheck`, `pnpm lint`, and `pnpm --filter @retrogenie/console test` all pass, with every test from CR-P1 to CR-P23 present (`vitest run` output lists all 23 IDs).
  - _Requirements: 1.1, 1.3, 1.4_

- [ ] 12.2 Add a sync test between `LIMITS` and `console-spec.md`
  - Write `limits-sync.test.ts`. It reads `.kiro/steering/console-spec.md` and asserts that its screen size, tile size, shade count, sprite limits, and glyph-set line match `LIMITS`, so a limit cannot change in one place only.
  - The test expects the console-spec lines that record D-39 to D-42. `console-spec.md` was updated on 2026-11-13, so the test can check those lines as written.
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

Groups run in order: 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → 11 → 12. Within a group, tasks run in numeric order, and each task follows the one before it. The task text also states these dependencies:

- 1.2 needs 1.1 (the workspace root). 1.3 needs 1.2 (it lints the package source).
- Each property test follows the module task it tests in the same group: 3.2 after 3.1, 3.4 after 3.3, 4.2 after 4.1, 4.4 after 4.3, 5.2 after 5.1, 5.4 after 5.3, 6.2 after 6.1, 6.4 after 6.3, 7.2 after 7.1, 8.4 to 8.12 after 8.3, 9.5 and 9.6 after 9.4, 10.2 after 10.1, 11.2 and 11.3 after 11.1.
- 5.4 uses `arbLatchScript`, which task 5.3 adds.
- 8.13 needs the renderer from 8.3.
- 12.1 checks every property from CR-P1 to CR-P23, so it runs after all other tasks.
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
    {"wave": 30, "tasks": ["8.7"]},
    {"wave": 31, "tasks": ["8.8"]},
    {"wave": 32, "tasks": ["8.9"]},
    {"wave": 33, "tasks": ["8.10"]},
    {"wave": 34, "tasks": ["8.11"]},
    {"wave": 35, "tasks": ["8.12"]},
    {"wave": 36, "tasks": ["8.13"]},
    {"wave": 37, "tasks": ["9.1"]},
    {"wave": 38, "tasks": ["9.2"]},
    {"wave": 39, "tasks": ["9.3"]},
    {"wave": 40, "tasks": ["9.4"]},
    {"wave": 41, "tasks": ["9.5"]},
    {"wave": 42, "tasks": ["9.6"]},
    {"wave": 43, "tasks": ["9.7"]},
    {"wave": 44, "tasks": ["10.1"]},
    {"wave": 45, "tasks": ["10.2"]},
    {"wave": 46, "tasks": ["11.1"]},
    {"wave": 47, "tasks": ["11.2"]},
    {"wave": 48, "tasks": ["11.3"]},
    {"wave": 49, "tasks": ["12.1"]},
    {"wave": 50, "tasks": ["12.2"]}
  ]
}
```
