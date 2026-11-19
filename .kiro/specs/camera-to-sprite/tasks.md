# Implementation Plan: Camera-to-Sprite
**Spec:** camera-to-sprite (CS).
## Overview
**Status:** requirements and design are final. Ready to start at task 1.1.
This plan builds `packages/camera`: `photoToSprite` (photo to four-shade sprite tiles with Atkinson dithering) and `spriteToEditOps` (the `add` and `set` operations that put the sprite into an art slot), covering requirements R1 to R4. It runs in 4 tasks (lean, credit plan D-86): scaffold, pipeline, the one live property, and the recipe helper with the doc updates.
One correctness property is live: **CS-P1** (a photo can never break the pipeline). It has its own task (1.3).
**Scope notes:**
- **Test-first.** Tasks 1.2 to 1.4 are test-first: the tests are written and committed before the code that makes them pass. Task 1.1 is scaffolding with a smoke test.
- **Task ids.** All 4 tasks sit in one group, so ids run 1.1 to 1.4. They are the 4 top-level tasks of the plan.
- **Test files.** CS-P1: `packages/camera/src/photo-to-sprite.prop.test.ts` and the shared helpers in `packages/camera/src/testing/`. Every other test sits next to its module as `*.test.ts`.
- **Model routing.** Task 1.3 names `CS-P1`, so it uses `spec-test-writer`. Every other task uses `spec-test-writer-simple`. Haiku implements, two attempts each.
- **Out of the plan.** Hooking the selfie modal and camera capture into `apps/web` is a later phase. No limit or vocabulary changes, so `console-spec.md`, `ai-edit-rules.md`, and `packages/schema` are not touched.
- **Verification commands** (tests run once, never in watch mode; commands longer than 3 seconds go through background processes):
  - in `packages/camera`: `npx vitest run`, then `../../node_modules/.bin/tsc -p tsconfig.json`
  - from the repo root: `node_modules/.bin/biome check packages/camera`
## Tasks
### 1. Camera-to-sprite package

- [x] 1.1 Scaffold `@retrogenie/camera` with the shared types, error codes, and determinism lint
  - Goal: a typed package that compiles, lints under the determinism rules, and that every later task fills in.
  - Files in `packages/camera`: `package.json` exactly as design "Package setup" (name `@retrogenie/camera`, `"sideEffects": false`, exports `.` and `./testing`, dependency `@retrogenie/console` as `workspace:*`, optional peer dependency `fast-check`, dev dependencies `@retrogenie/schema` as `workspace:*`, `@types/node`, and `fast-check` at the versions in the design), `tsconfig.json` (same as `packages/engines`: extends `../../tsconfig.base.json`, `rootDir "."`, `types ["node"]`, `include ["src/**/*.ts"]`), `src/types.ts`, `src/index.ts`, `src/testing/index.ts` (a minimal placeholder with `export {};`, so the `./testing` export resolves; task 1.3 fills it in), `src/types.test.ts`, and `README.md`.
  - `src/types.ts`: `PixelBuffer`, `PhotoCrop`, `PhotoOptions`, `SpriteSize`, `SpriteTile`, `SpriteTiles`, `CAMERA_ERROR_CODES` (the ten codes), `CameraErrorCode`, `CameraError`, and the `ok` and `err` helpers, as in design C1. `Result` comes from `@retrogenie/console`.
  - `src/index.ts`: export the types, `CAMERA_ERROR_CODES`, and nothing that does not exist yet. Later tasks add `photoToSprite`, `spriteToEditOps`, `PHOTO_PIXELS_MAX`, and the `SpriteRecipeView`, `SpriteEditOp`, and `SpriteOpOptions` types as their modules appear.
  - `README.md`: already exists. Rewrite it to describe the package in 3 to 5 lines (what it does, that it is pure and imports only `console`, the owning spec, and the status).
  - Allowed outside the package (human-approved, design OD-3 and OD-4): the root `biome.json`, where `"packages/camera/src/**"` is added to the `includes` of the FIRST override only (the one that attaches `./biome-plugins/determinism.grit` and the banned-globals rule) and to no other override; `pnpm-lock.yaml`, which `pnpm install` rewrites with workspace links only and no new third-party version; and `pnpm-workspace.yaml` only if it turns out to be needed (`packages/*` is already listed, so it should not be). Any other change outside `packages/camera` stops the task and asks.
  - Run `pnpm install` from the repo root so the workspace links exist. Run it in a background process.
  - Smoke test (`src/types.test.ts`): importing the package entry works, `CAMERA_ERROR_CODES` holds exactly the ten codes of the design (`bad_dimensions`, `too_many_pixels`, `bad_data`, `bad_data_length`, `bad_options`, `bad_crop`, `unknown_slot`, `size_mismatch`, `bad_tiles`, `tile_bank_full`), `ok(1)` equals `{ ok: true, value: 1 }`, and `err("bad_crop")` equals `{ ok: false, error: { code: "bad_crop" } }`.
  - Verification: `pnpm install` succeeds. `npx vitest run` and `tsc -p tsconfig.json` pass in `packages/camera`. `biome check packages/camera` passes from the repo root. The lint-fires check: temporarily add a file under `packages/camera/src/` that calls `Math.random()`, confirm `biome check packages/camera` fails on it, then delete the file and confirm `biome check packages/camera` passes again.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.6, 4.2_

- [x] 1.2 Build the pipeline: `safe-read.ts`, `dither.ts`, and `photo-to-sprite.ts`
  - Goal: `photoToSprite` turns a Pixel_Buffer into Sprite_Tiles, or into an error value, and never throws.
  - Why one task: the orchestrator (input checks, `splitTiles`, `liftShadeZero`) and `safe-read.ts` must exist before the property test of task 1.3 can call anything, so they belong with the steps in `dither.ts`.
  - Files in `packages/camera`: `src/safe-read.ts`, `src/dither.ts`, `src/photo-to-sprite.ts`, `src/index.ts` (adds `photoToSprite` and `PHOTO_PIXELS_MAX`), and the tests `src/dither.test.ts` and `src/photo-to-sprite.test.ts`.
  - Code: design C2 (`UNREADABLE`, `readProp`, `asByteArray`, `isTypedArray`, `intrinsicLength`), C3 (`cropSquare`, `compositeLuma`, `lumaHistogram`, `stretchLevels`, `stretchTable`, `downscaleArea`, `atkinsonDither`; the step functions are not exported from the package index), and C4 (`PHOTO_PIXELS_MAX`, `checkInput` in the ten-step order of the design, `photoToSprite` with its last-resort `catch` returning `bad_data`, `liftShadeZero`, `splitTiles` in Metasprite_Order). Integer arithmetic only, with the rounding rules of R2 and R3.
  - `dither.test.ts` (fixed vectors): the vector table of design "Data Models" (`compositeLuma`, the composite channel cases including alpha 0 giving white, `stretchLevels` and `stretchTable`, the equal-levels identity table, `downscaleArea` on the 3 × 3 source and the 1 × 1 source at size 8, all-255 and all-0 grids, `cropSquare` on 10 × 7, 7 × 10, and 8 × 7), and the 3 × 3 Atkinson oracle: input `[200, 60, 50, 128, 255, 0, 60, 180, 221]` gives shades `[1, 2, 2, 1, 0, 3, 2, 1, 0]`. A test-local variant of the dither that skips the clamp must give a different result on the same input (`[1, 2, 2, 1, 0, 3, 2, 1, 1]`). Also: the input grid is unchanged and the output is a new array (R3.6), and `cropSquare` returns `bad_crop` for each rule of R2.3.
  - `photo-to-sprite.test.ts`: (1) a test-local literal reference pipeline (full-size arrays, stretch the whole crop, then downscale, then dither, written straight from R2 and R3) compared with `photoToSprite` on about 20 fixed buffers: odd and even aspect, explicit crops, partial alpha, a crop smaller than the sprite size; (2) the input-error table, one case per code and a case with several defects to check the order (R1.13); (3) `too_many_pixels` with `width = 1e9`, `height = 1e9`, and a `data` getter that counts reads, where the count stays 0; (4) hostile inputs: throwing getters on each property, `options: null`, a revoked Proxy, a `DataView`, an `ArrayBuffer`, a `Uint16Array`, and a `Uint8Array` subclass with a lying `length`; (5) `visibleShadesOnly` true equals the false output with each 0 replaced by 1; (6) a 4096 × 4096 `Uint8Array` horizontal ramp returns ok with the right shape and no timing assertion.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` pass in `packages/camera`, and `biome check packages/camera` passes from the repo root. Only files in `packages/camera` change.
  - Test writer: `spec-test-writer-simple` (this task names no correctness property; the property test is task 1.3).
  - _Requirements: 1.1, 1.2, 1.3, 1.6, 1.7, 1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 1.14, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9_

- [x] 1.3 Add the shared test helpers and write property test CS-P1
  - Goal: for any photo, `photoToSprite` returns a well-formed sprite, and for any hostile value it returns an error value and never throws.
  - Ownership: the test writer owns everything under `src/testing/` and the property test file. The implementer does not edit any of these files. The implementer changes non-test source only if CS-P1 finds a real bug in the pipeline, and then the shrunk counterexample is kept as a regression unit test and logged in `docs/kiro/pbt-catches.md` (tech-conventions). The run log of the task workflow does that logging.
  - Files in `packages/camera`: `src/testing/index.ts` (replaces the placeholder of task 1.1), `src/testing/pixel-buffer-arb.ts`, `src/testing/photo-contract.ts`, and `src/photo-to-sprite.prop.test.ts`.
  - Content: `arbPixelInput`, `arbHostilePixels`, `arbHostileOptions`, `checkPhotoContract`, and `checkNeverThrows`, as in design "Correctness Properties". The two checks take the function under test as an argument, `(pixels: unknown, options: unknown) => unknown`, so the vibe-coded Bayer half of the spec-vs-vibe experiment can run the same checks on its own function (design EXP). They use `node:assert/strict` and throw on a violation, so they work in any test runner.
  - Property **CS-P1**: for any generated pixel buffer (1 × 1, single row or column, extreme aspect ratios, all 0, all 255, fully transparent, uniform, in either typed array kind) and any valid options (`size` 8 or 16, `visibleShadesOnly` true or false, a valid crop or none), `photoToSprite` does not throw and returns ok. The output has the requested size (16 by default), `size === 8 ? 1 : 4` tiles in Metasprite_Order, and 64 integer shades per tile. Every shade is in 0..3, or in 1..3 when `visibleShadesOnly` is true. Two calls with equal inputs return deeply equal output. The `visibleShadesOnly` true output equals the false output with each 0 replaced by 1. `pixels`, `pixels.data`, and `options` are deeply equal to their snapshots after the call. For any hostile value as `pixels` or `options`, `photoToSprite` does not throw and returns ok or an error whose code is in `CAMERA_ERROR_CODES`.
  - Test file: two `fc.assert` calls, one on well-formed input (`checkPhotoContract`) and one on hostile input (`checkNeverThrows`), each with at least 100 runs (use 200). Every test name starts with `CS-P1`. Add the comment `Feature: camera-to-sprite, Property CS-P1`.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` pass in `packages/camera`, and `biome check packages/camera` passes from the repo root (`src/testing/` is part of `src/`, so it is type-checked and linted).
  - Test writer: `spec-test-writer` (names `CS-P1`).
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.7, 1.8, 1.14, 2.10, 3.6, 3.7_

- [ ] 1.4 Add `spriteToEditOps`, then update the architecture doc and the experiment sheet
  - Goal: the tiles of a sprite become the `add` and `set` operations that `applyOps` accepts, and the docs match what was built.
  - Files in `packages/camera`: `src/sprite-ops.ts`, `src/index.ts` (adds `spriteToEditOps` and the types `SpriteRecipeView`, `SpriteEditOp`, `SpriteOpOptions`), and the tests `src/sprite-ops.test.ts`, `src/sprite-ops-seeds.test.ts`, and `src/source-rules.test.ts`.
  - Code: design C5. The error checks run in the order `bad_tiles`, `unknown_slot`, `size_mismatch`, `tile_bank_full`. New ids are `cam_<n>` with the lowest unused `n`. One `add` per tile in Metasprite_Order, then one `set` on `["artSlots", <target id>, "frames"]` with a single frame. The function never throws and never writes to its inputs. `@retrogenie/schema` is imported only in test files.
  - `sprite-ops.test.ts`: one case per error code and the precedence order (a call with all four defects, then fix them one at a time), id gaps (`cam_0` and `cam_2` present gives `cam_1` and `cam_3`), an asset of a non-tile kind named `cam_0`, an explicit `slotId`, `options` of `undefined` and `null`, a recipe with 254 tile assets (`tile_bank_full` for 4 tiles, ok for 2), hostile recipes (throwing getters, `assets` not an array), and a deep-equal check that `tiles`, `recipe`, and `options` are unchanged.
  - `sprite-ops-seeds.test.ts`: for each of the four `templates/*.json` (read with `readFileSync`, checked with `validateRecipe`), build tiles of the size `player.size` requires with `photoToSprite` from a fixed buffer, call `spriteToEditOps` with the recipe passed to a parameter typed `SpriteRecipeView` (a compile-time check of R4.2), run `applyOps(recipe, ops, { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns })` from `@retrogenie/schema` and `@retrogenie/schema/stand-in`, and assert ok, one frame in the target slot that lists the new ids, and rows that match the tile shades.
  - `source-rules.test.ts`: reads the non-test `src/*.ts` files as text and asserts no import of `@retrogenie/schema` and no string literal of a seed art slot id (`"hero_art"`, `"kid_art"`, `"cat_art"`, `"crawler_art"`).
  - Docs, allowed outside the package (this task is the last of the spec, and `spec-conventions.md` requires the architecture doc to change in the same change set as a design departure):
    - `docs/architecture.md`: in section 12 and in the `camera` row of the package table, apply the one-line update of design OD-1: `photoToSprite` returns `Result<SpriteTiles, CameraError>`, `SpriteTiles` is unpacked 8 × 8 shade grids in metasprite order, `spriteToEditOps` builds the assignment ops, and the package imports only `console`. Also drop "tile packing" from the row's responsibility list and `DitherOptions` from the schema ownership cell. Update any copy of this text or of the camera diagram in `README.md` only if it states something the update changes. The dependency diagram already shows `camera` depending only on `console`, so it should need no edit.
    - `docs/kiro/experiments/spec-vs-vibe.md`: fill the Spec column for the rows the implementation can fill: Feature (Atkinson dithering with `photoToSprite` and `spriteToEditOps`, through the `camera-to-sprite` spec), Lines changed (count from `git diff --stat` over the commits of tasks 1.1 to 1.4 for `packages/camera`), and Bugs caught by the shared property test (from `docs/kiro/pbt-catches.md`, or 0). Leave wall-clock time, prompts sent, bugs found after "done", rework rounds, and how it felt for the human, and leave the whole Vibe column empty.
  - Not in this task: hooking the selfie modal or camera capture into `apps/web`, and any change to `console-spec.md`, `ai-edit-rules.md`, or `packages/schema` (no limit or vocabulary changes).
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` pass in `packages/camera`, and `biome check packages/camera` passes from the repo root. `pnpm --filter @retrogenie/schema test` still passes.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13_

## Notes
How to work these tasks:
- Do them in order. Each task ends with a check you can run.
- Tests run once, headless in Node, never in watch mode: `npx vitest run` in `packages/camera`.
- Commands that take more than 3 seconds go through background processes (`shell-command-usage.md`).
- Commit after each task with Conventional Commits, for example `feat(camera): add photo pipeline`, and put `Spec: camera-to-sprite, task 1.N` in the commit body.
- A task that needs a change outside `packages/camera` stops and asks. The exceptions are named in the task text: the root `biome.json`, `pnpm-lock.yaml`, and `pnpm-workspace.yaml` (only if needed) in task 1.1, and `docs/architecture.md`, `README.md` (only if needed), and `docs/kiro/experiments/spec-vs-vibe.md` in task 1.4.
- The property test task is done when CS-P1 passes. If it finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
- Deferred: nothing new. The 16 × 16 touch editor, other dither modes, portrait sizes, and the palette picker stay in `docs/deferred.md` ("Camera extras").

## Task Dependency Graph

Task 1.1 comes first. Task 1.2 needs the types and the package of 1.1. Task 1.3 needs the pipeline of 1.2. Task 1.4 needs 1.2 (the seed test builds tiles with `photoToSprite`) and runs last, after 1.3, because it edits `src/index.ts` and the shared docs. Tasks 1.3 and 1.4 touch different files, but they run one after another in file order.

```json
{
  "waves": [
    {"id": 0, "tasks": ["1.1"]},
    {"id": 1, "tasks": ["1.2"]},
    {"id": 2, "tasks": ["1.3"]},
    {"id": 3, "tasks": ["1.4"]}
  ]
}
```
