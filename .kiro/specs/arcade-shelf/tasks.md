# Implementation Plan: Arcade Shelf
**Spec:** arcade-shelf (AS).
## Overview
**Status:** requirements and design are written. Decisions D-94 to D-107 are proposed. Task 1.1 records them, and the human confirms or changes them before task 2.1 starts.
This plan replaces the four-seed model with three layers of data (Arcade Shelf, Pattern Recipes, Asset Library), covering requirements R1 to R10 and design components C1 to C11. It runs in 20 tasks: records first, then the genie data layer, the Health_Suite and the patterns, the hosts and links, the Wave 1 content, and a human play test last.
One correctness property is live: **AS-P1** (pattern selection is total, bounded, and deterministic). It has its own task (2.3), which also builds `selectPatterns`, so the property test is written before the code.
**Scope notes:**
- **Checkbox convention.** `- [ ]` is not started, `- [~]` is in progress, `- [x]` is done. The workflow ticks a task on `PASSED`. No task is `[DEFERRED]`. Task 6.1 is tagged `[HUMAN]`: agents never run it. `task-workflow-trigger.md` does not know the `[HUMAN]` tag, so 6.1 carries the optional checkbox `- [ ]*` to keep "Run all tasks" and "Run all required tasks" from picking it up. "Run all required and optional tasks" would still reach it; the task text tells any runner or test writer that reaches it to stop.
- **Order departs from a plain "infrastructure, then content" split in two places, because of file dependencies:**
  - The 11 Pattern_Recipes (task 3.2) come before the `apps/api` switch (task 4.1) and the web catalog (task 4.3), because `apps/api/src/seeds.ts` imports the pattern files statically and `loadPatternCatalog` reads them.
  - The library builder's pure core (task 2.1) is built and tested on in-memory sources. The switch of `scripts/build-generated.ts` to `assets/library/` and the regenerated `generated/asset-library.json` wait for the authored art slice (task 5.1), so the committed library never goes empty between tasks.
- **Growing lists in the Health_Suite.** Task 3.1 writes `tests/shelf-health.test.ts` with an `EXPECTED_SHELF` list that starts empty, and asserts that the files in `templates/shelf/` equal that list. Each shelf-game task (5.2 to 5.7) has its test writer add one id and one `WAVE1` expectation row, so the test fails until the recipe exists. After task 5.7 the list holds exactly the six Wave 1 ids (R3.1).
- **Web test fixtures.** Existing `apps/web` tests that look up `crypt-crawler` or `haunted-forest-runner` through `loadSeedCatalog()` switch, in task 4.3, to reading the frozen legacy files in `templates/*.json` through a small test helper, as the design's "Changed tests" list says. The shelf games do not exist yet at that point, and the legacy files are frozen fixtures for exactly this use (D-95). Assertions do not change.
- **Docs before code.** Task 1.1 writes the steering and architecture text for the target model. `ai-edit-rules.md` is part of the genie system prompt, so the next prompt build (`packages/genie/scripts/build-generated.ts`) picks up the new wording right away. Until tasks 2.4 and 4.1 land, the live prompt mentions a `PATTERNS` block that is not sent yet and calls the `TEMPLATES` entries "pattern games" while they are still the four seeds. That is harmless, because the model only reads blocks that are present. The prompt compiler test needs every `BLOCK_LABELS` value to appear in the file, so the `PATTERNS` text must land before the label does (task 2.4).
- **Model routing** (`model-routing.md`, D-97):
  - Task 2.3 names `AS-P1`, so it uses `spec-test-writer`. Every other agent task uses `spec-test-writer-simple`. Both run on Sonnet 5.5.
  - Haiku 5.5 implements tasks 1.1, 2.1 to 2.4, 3.1, 4.1 to 4.4, two attempts each.
  - Target (D-97, proposed): Sonnet 5.5 implements task 4.5 (React app wiring) and authors the content tasks 3.2 and 5.1 to 5.7, spending no Haiku attempts; after two Sonnet failures on the same task, Opus 5.5 takes it (2-strike rule).
  - **Pipeline gap (human decision before task 3.2):** today `task-workflow-trigger.md` always hands step 4 to `spec-implementer`, which is pinned to Haiku 5.5, and it has no Sonnet implementer path. Until the human adds one (for example a Sonnet variant of `spec-implementer` and a routing line in `task-workflow-trigger.md`), tasks 3.2, 4.5, and 5.1 to 5.7 run with Haiku first and go to Sonnet 5.5 only through the normal 2-failure escalation of `model-routing.md`.
- **Human decisions (2026-11-21, approved with the defaults).** (1) Implementer: Haiku 5.5 first, Sonnet 5.5 only after 2 failed attempts; no new Sonnet implementer agent. (2) `task-workflow-trigger.md` now skips `[HUMAN]` tasks in every batch. (3) D-107 (clock entity for timed abilities) accepted; confirm its row after task 1.1 writes it. (4) Remixed shelf games share with Copy link and Web Share only when over the QR cap; no smaller budget.
- **Human steps.** (1) After task 1.1: confirm or change D-94 to D-107 in `docs/decisions.md`. (2) In task 3.1: run `pnpm install` once `tests/package.json` gains its two workspace dependencies. Agents never install packages. (3) Task 6.1: play-test and write `templates/PLAYTESTS.md` rows. No third-party package is added anywhere.
- **Never edited by agents:** `templates/PLAYTESTS.md` (R4.3), the four legacy files `templates/{haunted-forest-runner,crypt-crawler,falling-pumpkins,cat-pizza-race}.json` (D-95), `packages/schema`, `packages/engines`, `packages/console`, and the golden fixture of `packages/cartridge`.
- **No vocabulary or limit change.** The spec adds no engine, trigger, condition, action, entity kind, ability, behavior, role, or limit, so there is no closing `console-spec.md` sync task. `PATTERN_BYTES_MAX` and the D-106 budgets are a prompt budget and test constants, not recipe limits. If a content task finds it needs a new block, it stops (R3.8).
- **Verification commands** (tests run once, never in watch mode; commands longer than 3 seconds go through background processes, `shell-command-usage.md`):
  - in the package folder: `npx vitest run`, then `../../node_modules/.bin/tsc -p tsconfig.json` (in `tests/`: `../node_modules/.bin/tsc -p tsconfig.json`);
  - from the repo root: `node_modules/.bin/biome check <path>` on the source folder the task changed. Biome also checks the JSON under `templates/` and `assets/`; it skips `*.md` and `docs/`.

## Tasks

### 1. Records

- [x] 1.1 Record the decisions, spec map row, deferrals, and the three-layer model in steering and docs
  - Goal: the repo documents the three-layer model before any code changes, and every proposed choice is visible to the human.
  - Package: documents only, plus one check file in `tests/`.
  - Files:
    - `docs/decisions.md`: rows D-94 to D-107 exactly as the design table "Proposed decisions", each with status `proposed`. On the D-58 and D-72 rows, append "seed wording to be superseded by D-94 once confirmed". Do not mark anything decided.
    - `.kiro/steering/spec-conventions.md`: one spec map row: code `AS`, folder `arcade-shelf`, owns `templates/shelf`, `templates/patterns`, `assets/library`, and pattern selection in `packages/genie`, depends on GS, CF, AI (R10.8).
    - `docs/deferred.md`: rows with a reason and a resume step for: the six Wave 2 games (Bat Blaster, Trick-or-Treat Rush, Witch Tower, Graveyard Crossing, Last Lantern, Mansion Mystery); the Asset_Library beyond the Wave 1 slice, and sound lines in `libraryMenu`; compact-form pattern examples in `PATTERNS`; plural folding in the selector. Mark the old "other six seeds" row as partly superseded (`ghost-flap` and `graveyard-dash` became Shelf_Games) (R10.8).
    - `.kiro/steering/ai-edit-rules.md`: the wording of design C6 (level 2 "Start from the closest pattern", level 3 with `PATTERNS`, the `TEMPLATES` and new `PATTERNS` data-block entries, the sprite and tile menu lines with `tags=`, the `switch_template` op line "start from a pattern recipe", "When a pattern fits the wish"). Add no `(proposed)` marker, because the release prompt build rejects them.
    - `.kiro/steering/template-authoring-guide.md`: the three layers, the Wave 1 table of C1, the story flag convention, clock entities (D-107), the D-106 budgets, library-first art, frozen legacy files, and the R3.8 stop rule.
    - `.kiro/steering/product-overview.md`: "4 seed recipes" becomes the Arcade Shelf of six Wave 1 games plus hidden pattern recipes, in the pillars table and the "Must work flawlessly" tier.
    - `templates/README.md`: the folder layout (`shelf/`, `patterns/`, `_index.json`), the legacy files as frozen fixtures that must not be edited, and that humans own `PLAYTESTS.md`.
    - `assets/README.md`: the `assets/library/` layout of C4.
    - `README.md`: the `templates/` row of the folder table.
    - `docs/architecture.md`: sections 5, 8, 10, 11, and 14 as design "Architecture document changes" lists. The README diagram copies stay unchanged.
  - Tests: `tests/arcade-shelf-records.test.ts` reads the files as text and asserts: D-94 to D-107 each appear as exactly one table row (any status, so the test keeps passing after the human confirms or changes a row); the spec map has a row with `arcade-shelf` and `AS`; `docs/deferred.md` names Wave 2 and the Asset_Library rest; `ai-edit-rules.md` contains `PATTERNS` and "closest pattern" and no `(proposed)`. The existing `packages/genie/src/prompt-compiler.test.ts` must still pass, because the compiled prompt now includes the new wording.
  - Verification: `npx vitest run` in `tests/`, and `npx vitest run` in `packages/genie`. No source file changes.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 10.7, 10.8, 10.9; design "Decisions", C6 wording, "Consumer files changed: Documents", "Architecture document changes"_

### 2. Genie data layer (`packages/genie`)

- [x] 2.1 Add the Tag_Vocabulary, the library entry format, `buildAssetLibrary`, and Tags in `libraryMenu`
  - Goal: one closed tag list, a pure builder that turns library sources into the generated file or a list of named errors, and menu lines that carry Tags.
  - Precondition: no row from D-94 to D-107 in `docs/decisions.md` still has status `proposed`. If one does, stop with a question for the human (decision rows always go to the human, `task-workflow-trigger.md`).
  - Package: `packages/genie`.
  - Files (source): `src/tags.ts` (`TAG_VOCABULARY`, `Tag`, `isTag`, design C3), `src/library-build.ts` (`LibrarySource`, `LibraryBuildErrorCode`, `LibraryBuildError`, `buildAssetLibrary`, the entry types of C4), `src/asset-library.ts` (`tags` on `LibrarySprite` and `LevelTileEntry` with a default of `[]` in the strict raw schema; the new `libraryMenu` line format and order), `src/index.ts` (exports `TAG_VOCABULARY`, `Tag`, `isTag`).
  - Not in this task: `scripts/build-generated.ts` and `generated/asset-library.json` stay as they are (task 5.1 switches them).
  - Tests: `src/tags.test.ts` (every Tag matches `/^[a-z][a-z0-9]*$/` and has at most 12 characters, no duplicates, `isTag`); `src/library-build.test.ts` on in-memory sources (one case per error code, each naming the path and entry id, and `ok: false` with no text on any error; tile Tags are the sorted union of set and own Tags; sprite tiles are named `<spriteId>.f<frame>t<tile>`; two builds are byte-equal and a shuffled source order gives the same bytes; Tags appear on every sprite and level tile); `src/asset-library.test.ts` rewritten (Tags accepted, missing Tags default to `[]`, the lines `ghost.float sprite 16 tags=ghost,ghosts` and `crypt.wall tile solid tags=crypt,stone,wall`, sprites first, each group sorted by id, a line with no Tags ends in `tags=`, a hostile `__proto__` key stays an entry). The existing genie tests still pass with the current generated file.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `packages/genie`; `biome check packages/genie/src` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 10.1, 10.3, 10.4, 10.5, 10.6; design C3, C4_

- [x] 2.2 Add the Pattern_Catalog parser, `PATTERN_BYTES_MAX`, and the pattern index
  - Goal: the ids, Tags, and default of the patterns live in one validated sidecar file.
  - Package: `packages/genie`, plus the data file `templates/patterns/_index.json`.
  - Files: `src/pattern-catalog.ts` (`PATTERN_BYTES_MAX = 3_000`, `PatternEntry`, `PatternCatalog`, `createPatternCatalog` as a Zod strict parse, design C5), `src/index.ts` exports, and `templates/patterns/_index.json` with `version: 1`, `defaultId: "platform-coins"`, and the 11 entries of the C2 table, in that order, with exactly the Tags listed there.
  - Tests: `src/pattern-catalog.test.ts`: rejects a wrong version, no entries, a non-kebab id, an id longer than `idLengthMax`, a duplicate id, 0 or 9 Tags, a duplicate Tag, a Tag outside `TAG_VOCABULARY`, and a `defaultId` that is not an entry id; accepts the committed `_index.json` and keeps its order. The 8-to-12 count is not checked here (it is a Health_Suite check in task 3.2).
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `packages/genie`; `biome check packages/genie/src templates/patterns` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 7.1, 7.3, 9.1; design C2 (index), C5 (catalog)_

- [x] 2.3 Build `selectPatterns` and write property test AS-P1
  - Goal: a pure, total function maps any wish to one or two pattern ids, using whole-word Tag matches.
  - Package: `packages/genie`.
  - Files (source): `src/pattern-select.ts` (`wishWords`, `selectPatterns`, design C5: lowercase with `toLowerCase`, words are maximal runs of `a-z` and `0-9` found by a character loop, each Tag counts once, one pass with no sort, ties by catalog order), `src/index.ts` exports.
  - Files (test): `src/test-helpers/pattern-arb.ts` (`arbWish`, `arbPatternCatalog` exactly as design "Property 1" lists them, with catalogs built through `createPatternCatalog`; not exported from `index.ts`), `src/pattern-select.prop.test.ts`, `src/pattern-select.test.ts`.
  - Property **AS-P1**: for any wish string w and any valid Pattern_Catalog C, `selectPatterns(w, C)` does not throw and returns 1 or 2 distinct ids that are all entry ids of C; a second call with the same arguments returns an equal array; when no word of `wishWords(w)` is a Tag of any entry, the result is exactly `[C.defaultId]`. At least 100 runs (use 200). Every test name starts with `AS-P1`. Add the comment `Feature: arcade-shelf, Property AS-P1`.
  - Example tests (`pattern-select.test.ts`): `batman` does not match `bat`; `BATS` matches `bats`; punctuation, `é`, `<<<`, and newlines separate words; tie-break by catalog order; the highest score comes first; the second id only when its score is above 0; the default never appears as a second id; the four example wishes of design C5 against the committed index; a source scan of `pattern-select.ts` for `Math.random`, `Date`, `performance`, and `fetch`.
  - If AS-P1 finds a bug: keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `packages/genie`; `biome check packages/genie/src` from the root. `AS-P1` is among the passing tests.
  - Test writer: `spec-test-writer` (names `AS-P1`).
  - _Requirements: 9.1, 9.2, 9.3, 9.4; design C5, "Correctness Properties" Property 1_

- [x] 2.4 Put Tags in `TEMPLATES` and add the level 3 `PATTERNS` block
  - Goal: the genie sees each pattern's Tags, and at level 3 it gets the one or two selected patterns as full JSON data.
  - Package: `packages/genie`.
  - Files: `src/types.ts` (optional `GenieDeps.patterns`), `src/user-prompt.ts` (`BLOCK_LABELS.patterns = "PATTERNS"`, optional `UserPromptInput.patterns` and `examples`, `tags` right after `id` in each summary, the block order of C6), `src/run-genie.ts` (`selectPatterns` once per run before the call loop; ids missing from `ctx.catalog` are skipped; the block only on calls where `askedMax === 3`, so it disappears after the level 3 to level 2 fallback; content is compact `JSON.stringify` passed through `delimit`), `src/index.ts`.
  - Tests: `src/user-prompt.test.ts` extended (summaries carry Tags, or `[]` without `patterns`; `PATTERNS` only with examples, in the given order, compact, with a closing line inside the content defused; block order `RECIPE`, `TEMPLATES`, `PATTERNS`, `WISH`, `PREVIOUS_ERRORS`; no `PATTERNS` and no Tags when both new fields are absent). `src/run-genie.test.ts` extended (level 3 prompt holds `PATTERNS` with the selected ids; none after the fallback to level 2; none without `deps.patterns`). `src/prompt-compiler.test.ts` already checks that `PATTERNS` appears in `ai-edit-rules.md` (written in task 1.1). Existing assertions do not change.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `packages/genie`; `biome check packages/genie/src` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 8.2, 8.3, 5.5; design C6_

### 3. Health_Suite and Pattern_Recipes

- [x] 3.1 Build the health kit and the shelf health suite, and retire `tests/seeds.test.ts`
  - Goal: one headless suite that can judge any shelf game against R1, R2, and the D-106 budgets, ready before the first game exists.
  - Package: `tests/`.
  - Files (source): `tests/health-kit.ts` (no vitest import): `readRecipeDir`, the three input logs of today's `tests/seeds.test.ts` (no input, right held, fixed LCG with Start masked), `bootRun(file, recipe, log, frames)` that throws with file, level, and frame, `startAtLevel(recipe, n)` (D-105: the level n first, every other level kept, so every reference still resolves), `difficultyKnobs(recipe, n)` (the three knobs of C10 R2.5), `storyRuleFor(recipe, n)` (the story flag convention of C1), `playerArtKey(recipe)`, and `SHELF_BUDGET` (the D-106 values). `tests/package.json` adds `@retrogenie/cartridge` and `@retrogenie/genie` as `workspace:*`. Delete `tests/seeds.test.ts`.
  - Human step: after `tests/package.json` changes, stop and ask the human to run `pnpm install` at the repo root. Do not run the tests before that.
  - Files (test): `tests/health-kit.test.ts` on small in-memory recipes and the legacy fixtures: `startAtLevel` keeps every level id and the copy passes `validateRecipe`; `difficultyKnobs` counts hazard placements, takes hazard speed from `speed` or the larger of `|vx|`, `|vy|`, and treats no spawner as infinite; `storyRuleFor` finds the level 0 rule (`flag_is story_moved false`) and level i rules (`flag_is on_<id> true`) and flags a `change_level` rule that misses a flag; `playerArtKey` gives equal keys for equal art and different keys for different art; `bootRun` reports file, level, and frame on a throw. `tests/shelf-health.test.ts` with `EXPECTED_SHELF = []` and an empty `WAVE1` table: the files of `templates/shelf/` equal `EXPECTED_SHELF`, and for each file the checks of C10 for R1.1 (`validateRecipe` with `SCHEMA_LIMITS` and `cartridgeSizeFns`), R1.2 (each level, each input log, 600 frames, level 0 replayed twice to equal hashes), R1.3, R1.4, R2.1 to R2.5, the `WAVE1` row of the file, and every `SHELF_BUDGET` row. The player art keys of the games present are pairwise different (all six once task 5.7 lands, R2.4). The per-file block must not fail on an empty list (use a guard, since an empty `describe.each` gives no tests).
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `tests/`; `biome check tests` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 10.9; design C1 (story flags, music, budgets), C10_

- [x] 3.2 Author the 11 Pattern_Recipes and the pattern health suite
  - Goal: 11 small, single-screen recipes, one mechanic each, that the genie can switch to and copy from.
  - Package: `templates/patterns/` (data) and `tests/`.
  - Authored by Sonnet 5.5 (D-97); Opus 5.5 only after two Sonnet failures on this task. See the pipeline gap in the scope notes. The test writer writes the tests first.
  - Files (data): `templates/patterns/{platform-coins,feather-double-jump,auto-run-spikes,flap-gaps,catch-falling,key-door-maze,dash-escape,phase-potion,shoot-bats,rival-race,power-candy-chase}.json`, the control, abilities, and mechanic of each row of the C2 table. One level of at most 20 × 18 tiles, few tile assets, preset sounds only. `phase-potion` and `power-candy-chase` use the clock entity of D-107. `rival-race` keeps the Cat Pizza Race mechanic (R7.5). Each `templateId` equals its file name. `_index.json` does not change.
  - Files (test): `tests/pattern-health.test.ts`: 8 to 12 patterns; the file set (without `_index.json`) equals the index ids; `createPatternCatalog` accepts the index; each file passes `validateRecipe`, has one level that fits 20 × 18, and boots 600 frames under each input log of the kit; `canonicalize(recipe).value.length` is at most `PATTERN_BYTES_MAX`; the R7.4 control and ability coverage sets of C2; the R7.5 rival probe (an entity with `seek` toward a collectible, a second counter, `counter_reached` rules with `win` and `lose`); pattern ids and the `WAVE1` ids are disjoint, and no id is `cat-pizza-race` (R8.4, R5.5).
  - Stop rule: if a pattern needs a block that `console-spec.md` does not list, or cannot fit `PATTERN_BYTES_MAX`, stop and ask. If the human rejected D-107, stop and ask before writing the two timed patterns.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `tests/`; `biome check tests templates/patterns` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 8.4; design C2, C10 (R7 rows)_

### 4. Hosts and links

- [x] 4.1 Switch `apps/api` to the Pattern_Catalog
  - Goal: the genie route's catalog holds exactly the patterns, so `switch_template` accepts only pattern ids, and the route sends Tags and patterns.
  - Package: `apps/api`.
  - Files: `src/seeds.ts` (static JSON imports of `templates/patterns/_index.json` and the 11 pattern files; `seedEditContext()` keeps its name and cache and validates in index order with the stand-in size functions; throws on first use if a file fails or the ids differ from the index; new `seedPatternCatalog()` returns `createPatternCatalog(index)`), `src/genie-route.ts` (passes `deps.patterns`).
  - Tests: `src/seeds.test.ts` (new): catalog ids equal the index ids in order; the import list in `seeds.ts` equals the files in `templates/patterns/` (read with `readdirSync`); no Shelf_Id from the design's Wave 1 list appears. `src/genie-route.test.ts` extended: `switch_template` to `haunted-forest` gives `op_unknown_template`; production deps pass `patterns`. Fixture reads of legacy files stay unchanged.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `apps/api`; `biome check apps/api/src` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 8.1, 8.4, 5.5, 10.9; design C7 (`apps/api`)_

- [x] 4.2 Add `parseLinkFragment` and `buildSeedLink` to `@retrogenie/cartridge`
  - Goal: one parser that recognizes `#c=` and `#seed=`, and a builder for seed links, with `parseFragmentHash` unchanged.
  - Package: `packages/cartridge`.
  - Files: `src/share-link.ts` (`LinkFragment`, `parseLinkFragment`, `buildSeedLink`, design C9, D-104), `src/index.ts` exports.
  - Tests: `src/share-link.test.ts` extended: `parseLinkFragment` for `#c=x`, `#seed=x`, `#seed=`, `#c=`, `#cx`, `#seedx`, and `""`; `buildSeedLink` with and without an existing fragment. No existing CF test changes.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `packages/cartridge`; `biome check packages/cartridge/src` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 6.1; design C9 (share-link additions)_

- [x] 4.3 Add the play-test gate and the shelf and pattern catalogs in `apps/web`
  - Goal: the web build lists only shipped shelf games in production, every shelf game with a badge flag in development, and loads the patterns only for the genie.
  - Package: `apps/web`.
  - Files (source): `src/playtests.ts` (`PlaytestRow`, `parsePlaytests`, `shippedIds`, design C8), `src/seed-catalog.ts` (`Seed` gains `shipped`; `ShelfOptions`; `loadSeedCatalog` reads `templates/shelf/*.json` sorted by path, keeps only shipped games in production and every valid game in development; `loadPatternCatalog` reads `templates/patterns/*.json` without `_index.json`, validated, in index order; defaults from `import.meta.glob`, `templates/PLAYTESTS.md?raw`, and `import.meta.env.DEV || import.meta.env.VITE_PLAYTEST_BUILD === "1"`, D-102), `README.md` (one line on `VITE_PLAYTEST_BUILD=1`).
  - Files (test): `src/playtests.test.ts` (the last row of an id wins; only `ship` with `pass` ships; `fix`, `cut`, `pending`, and `fail` do not; escaped pipes; short rows ignored; header and separator rows skipped; case and whitespace; the real `PLAYTESTS.md` has at least 6 cells per row and only the verdicts `ship`, `fix`, `cut`, `pending`). `src/seed-catalog.test.ts` (new, with injected modules and options: production lists only shipped games; development lists all with `shipped` set; no pattern id among seeds; `loadPatternCatalog` follows the index order; a broken file goes to `rejected`). A test helper `src/test-helpers/legacy-seed.ts` that reads a frozen `templates/<id>.json` and validates it, and the lookups in `src/{shelf,game-host,genie-chips,camera-ops,open-link,genie-client,share-view}.test.ts` switch from `loadSeedCatalog()` to that helper. Change lookups only, no assertions.
  - Not in this task: `app.tsx` and `cartridge-rack.tsx` (task 4.5). The app keeps compiling, because the exported names stay.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `apps/web`; `biome check apps/web/src` from the root. All existing web tests still pass.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 4.1, 4.2, 4.4, 7.6, 8.4, 10.9; design C7 (`seed-catalog.ts`), C8_

- [x] 4.4 Add the `#seed=` open-link branch, the seed share view, and the new lines
  - Goal: a seed link opens a preview of a shipped game or fails kindly, and an unmodified shipped game shares as a short seed link.  
  - Package: `apps/web` (pure modules only).
  - Files (source): `src/open-link.ts` (`openLink` uses `parseLinkFragment`; optional `OpenLinkDeps.findSeed`, absent means every seed link fails; the seed branch of the C9 state diagram: empty or longer than `idLengthMax` fails, a miss fails, a hit gives a preview of `{ recipe }` with no lineage and the id from `cartridgeId`; `replaceUrl` runs for both prefixes), `src/share-view.ts` (`createSeedMatcher` on canonical bytes from `canonicalize`; `buildShareView` with an optional `seedId` that gives `buildSeedLink` and a QR, still behind the same `QR_MAX_LINK_CHARS` and printable-ASCII check as D-90), `src/cartridge-lines.ts` (`ARCADE_ASLEEP`, `SEED_NOT_FOUND`, `NOT_PLAYTESTED`, worded as `haunted-voice.md` says).
  - Tests: `src/open-link.test.ts` extended (a shipped id gives a preview and `play()` hands it over once; `""`, `Haunted`, 25 letters, a pattern id, an unshipped id, `__proto__`, `constructor`, `%20`, and `<script>` each give `failed` with `SEED_NOT_FOUND`, and the line never contains the fragment text; a list of hostile strings, none throwing; `replaceUrl` runs for seed links; the current game and the CF Shelf are untouched on failure). `src/share-view.test.ts` extended (an unmodified shipped game gives a seed link with a QR; a one-field change, even the title, gives the `#c=` path with the D-90 rules; an unshipped game gives `#c=`). `src/cartridge-lines.test.ts` extended (the three lines are at most `textLengthMax` and hold no forbidden word).
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `apps/web`; `biome check apps/web/src` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 5.3, 5.4, 6.2, 6.3, 6.4, 6.5; design C9_

- [x] 4.5 Wire the Arcade_Shelf, the empty-shelf home, seed links, and seed sharing into the app
  - Goal: the player sees the Arcade_Shelf (or the empty-shelf line), picks a game, edits it with the genie, opens seed links, and shares unmodified games as seed links.
  - Package: `apps/web`.
  - Target implementer: Sonnet 5.5, not Haiku (D-97, proposed). See the pipeline gap in the scope notes.
  - Files: `src/app.tsx` (`editCtx.catalog` is `loadPatternCatalog()`; the rack gets only `catalog.seeds`; no picker gets patterns; home renders without a booted game, and the "asleep" early return applies only to the play view; `GenieDrawer` gets `activeRecipe ?? defaultPatternRecipe`, D-103; `findSeed` and `seedIdFor` built once from shipped seeds and passed to `openLink` and `ShareModal`), `src/cartridge-rack.tsx` (the `NOT_PLAYTESTED` badge on `shipped: false`, which only happens in development; `ARCADE_ASLEEP` with the Create with Genie button and the CF Shelf when `seeds` is empty), `src/share-modal.tsx` (optional `seedIdFor` prop), `src/styles.css` if the badge needs a style.
  - Tests: extend `src/size-fns-wiring.test.ts` (the source scan) so that no production file passes the pattern catalog to the rack or a picker, and `app.tsx` passes `findSeed` to `openLink`. The rest is the manual checklist of task 6.1.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `apps/web`; `biome check apps/web/src` from the root; `pnpm --filter @retrogenie/web build` succeeds (the `?raw` import and both globs resolve).
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 4.1, 4.2, 5.1, 5.2, 5.3, 5.4, 6.2, 6.5, 7.6; design C7 (`app.tsx`, `cartridge-rack.tsx`), C8 (empty shelf), C9 (share modal)_

### 5. Wave 1 content

Every task in this group is authored by Sonnet 5.5 (D-97), with Opus 5.5 only after two Sonnet failures on the same task (see the pipeline gap in the scope notes). The test writer writes the tests first. Shared rules for tasks 5.2 to 5.7:
- Art and sound are copied from `assets/library/` into the recipe, so the cartridge stays self-contained. The player sprite is unique to the game (R2.4).
- Every level has one story line under the story flag convention of C1, at most `textLengthMax` characters, in the `haunted-voice.md` tone. A `game_start` rule with a null condition plays the music (R2.3).
- Every level after the first is harder on at least one knob of C10 (R2.5).
- Names, art, and sound are original, spooky-cute, and free of Nintendo names, characters, and lookalikes (R2.6).
- If the game needs a block that `console-spec.md` does not list, stop with a question for the human and propose a spec change (R3.8). If it cannot fit a D-106 budget, stop and ask.
- Files changed: only `templates/shelf/<id>.json` (data) and, by the test writer, `tests/shelf-health.test.ts`. Never `templates/PLAYTESTS.md`.
- Verification: `npx vitest run` and `tsc -p tsconfig.json` in `tests/`; `npx vitest run` in `apps/web` (the catalog picks the file up); `biome check tests templates/shelf` from the root.

- [x] 5.1 Author the Wave 1 Asset_Library slice and switch the builder to it
  - Goal: the tagged art and sound the six games need, and a generated library built only from it.  
  - Package: `assets/library/` (data), `packages/genie`, and one constant in `apps/web/vite-api-proxy.ts`.
  - Files (data): `assets/library/sprites/*.json` (24 to 36 sprites: one unique hero per Shelf_Game, ghosts, bats, pumpkins of three kinds, candles, coins, keys, doors, potion, feather, spikes, tombstones, candy, power candy, wisp, cat, rival cat, pizza, one blank clock sprite), `assets/library/tilesets/{forest,crypt,graveyard,night_sky}.json`, `assets/library/sounds/{sfx,music}.json` with the sfx and the music patterns the six games use. Art follows `art-style.md`; ids are `<group>.<name>` in snake_case; every entry has 1 to 8 Tags from `TAG_VOCABULARY`.
  - Files (code): `packages/genie/scripts/build-generated.ts` (the library half reads only `assets/library/**.json`, calls `buildAssetLibrary`, prints `build-generated: <path>: <entryId>: <code>` and exits 1 on errors without opening the output; writes only on success), `packages/genie/generated/asset-library.json` (regenerated), `apps/web/vite-api-proxy.ts` (`FORMAT_REMINDER` example ids become `ghost.float` and `crypt.wall`, and "group prefix").
  - Files (test): `packages/genie/src/test-helpers/legacy-library.ts` (rebuilds the old library shape from the four legacy files with `tags: []`), and the `LIBRARY` fixture in `src/{compact-compose,carry-over,run-genie,run-genie.prop}.test.ts` switches to `legacyLibrary()` with no assertion change. `src/library-build.test.ts` extended: the committed `generated/asset-library.json` equals a fresh build from `assets/library/` (R10.5); 24 to 36 sprites and exactly 4 tile sets (R10.2); no generated id starts with a legacy template id (R8.4).
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `packages/genie`; `npx vitest run` in `apps/web`; `biome check packages/genie assets/library apps/web/vite-api-proxy.ts` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.9, 8.4; design C4, C11 (legacy library helper)_

- [x] 5.2 Author the `haunted-forest` shelf game
  - Goal: a 6-level platformer through a haunted forest, where a feather unlocks the double jump.
  - Content: `platform` controls with `jump`; 6 levels of 96 × 18 (design C1); patrolling enemies, coins, an exit area; a feather item whose `touch` rule runs `toggle_ability double_jump on`. Expands the legacy `haunted-forest-runner` without editing it.
  - Tests (test writer): add `haunted-forest` to `EXPECTED_SHELF` and its `WAVE1` row: control `platform`, 6 levels, the feather probe.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.1 to 1.4, 2.1 to 2.6, 3.2, 3.8; design C1_

- [x] 5.3 Author the `crypt-crawler` shelf game
  - Goal: a 6-floor crypt crawl with keys, doors, chasing ghosts, and a phase potion.
  - Content: `four_way` controls with `dash`; 6 floors of 20 × 18; keys and doors through `has_item`; ghosts with `wander` and `seek`; a phase potion that runs `toggle_ability phase on` and spawns a clock entity with `lifetime` 300, whose `entity_destroyed` rule turns `phase` off (D-107). Same id as the legacy file, but a new file under `templates/shelf/`; the legacy file stays unchanged.
  - Precondition: if the human rejected D-107, stop and ask before writing the potion.
  - Tests (test writer): add `crypt-crawler` to `EXPECTED_SHELF` and its `WAVE1` row: control `four_way`, ability `dash`, 6 levels, the door and `has_item` probe, the ghost behavior probe, the potion and clock probe.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.1 to 1.4, 2.1 to 2.6, 3.3, 3.8; design C1, D-107_

- [x] 5.4 Author the `pumpkin-patch` shelf game
  - Goal: a 5-night pumpkin catcher where the pumpkins fall faster each night.
  - Content: `platform` controls with world gravity 0 (catcher); 5 nights of 20 × 18; good (+1 score), rotten (−1 health), and golden (+5 score) pumpkins from spawners; the lowest spawner `everyFrames` strictly shorter each night. Expands the legacy `falling-pumpkins` without editing it.
  - Tests (test writer): add `pumpkin-patch` to `EXPECTED_SHELF` and its `WAVE1` row: no gravity, 5 levels, three pumpkin defs with different counter or health effects, strictly decreasing spawner intervals.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.1 to 1.4, 2.1 to 2.6, 3.4, 3.8; design C1_

- [x] 5.4a Polish the `pumpkin-patch` visuals (follow-up to 5.4)
  - Goal: the rotten pumpkin reads as danger at a glance, and the stage looks like a farm with a clean running track.
  - Content, only in `templates/shelf/pumpkin-patch.json`: (1) tile `rotten_0` becomes `00300000`, `03323330`, `32222223`, `32322323`, `33222233`, `32333323`, `03232320`, `00333300` (crooked stem, cracked top, shade 3 eyes and brow, jagged grimace). `good_0`, `golden_0`, `golden_1` stay unchanged. (2) In all five nights: rows 0 to 13 are sky only, row 14 holds `hil` hills (sky between them), row 15 is a continuous `fnc` fence, row 16 is `grs` grass, row 17 stays `drt`. The spires `spt` and `spb` and the decoys `pmk`, `tmc`, `tms`, and `tmr` (the `o` glyph) disappear from every level. (3) Delete the tiles `spt`, `spb`, `pmk`, `tmc`, `tms`, `tmr` from `assets`, and every legend entry no row uses. Spawners, defs, rules, counters, story lines, audio, and the kid art do not change.
  - Tests (test writer): in `tests/shelf-health.test.ts` or a new `tests/pumpkin-patch-art.test.ts`: `rotten_0` equals the rows above and differs from `good_0` and `golden_0`; resolved through each level's legend, rows 0 to 13 are all `sky`, row 14 uses only `sky` and `hil` (at least one `hil`), row 15 is all `fnc`, row 16 is all `grs`; no asset tile is named `spt`, `spb`, `pmk`, `tmc`, `tms`, or `tmr`; every legend glyph of every level appears in at least one row of that level; the 32,768-byte size budget is already checked by `shelf-health.test.ts`.
  - Test writer: `spec-test-writer-simple`. Implementer: `spec-implementer`, then the usual checks.
  - _Requirements: 2.1 to 2.6, 3.4, 3.8; design C1_

- [x] 5.4b Make `pumpkin-patch` flow like an endless arcade, and fix the win banner (follow-up to 5.4)
  - Goal: the nights feel like speed gears of one continuous run, and the win banner fits every game.
  - Content, `templates/shelf/pumpkin-patch.json`: (1) remove the `play_sound` `win_snd` action from `go_night_2` to `go_night_5`; the level changes stay, but are silent. (2) `win_patch` stays the only rule with `win_snd`, and its `counter_reached` value on `score` rises from 78 to 300, so night 5 plays on until the player runs out of health in practice (R1.4 still needs a `win`). The score counter max already allows 300. (3) Story lines, each at most 20 characters, in order: "Catch the pumpkins!", "Rotten ones hurt!", "Golden ones are +5!", "Speeding up!", "Max speed! Survive!". Spawners, defs, tiles, and the other rules stay.
  - Content, `apps/web/src/display.tsx` (one string, approved by the human as an exception to the package rule): the win banner title `You escaped!` becomes `Victory!`.
  - Tests (test writer): in `tests/pumpkin-patch-art.test.ts` or a new `tests/pumpkin-patch-flow.test.ts`: no `go_night_*` rule has a `play_sound` action; exactly one rule uses `win_snd`, and it is the rule with the `win` action; its `score` value is at least 200; the five story texts (one `show_text` per night rule, as above) are each at most 20 characters; the existing difficulty ramp (strictly decreasing spawner intervals) still holds. No test for the banner string (`apps/web` has no display test); the implementer checks it with a search.
  - Test writer: `spec-test-writer-simple`. Implementer: `spec-implementer`.
  - Verification: `npx vitest run` and `tsc -p tsconfig.json` in `tests/` and `apps/web/`; `biome check` on the changed files.
  - _Requirements: 2.2, 2.3, 3.4, 3.8; design C1_

- [x] 5.5 Author the `ghost-flap` shelf game
  - Goal: a 5-level flapping game where a ghost flies through tombstone gaps.
  - Content: `flap` controls; 5 levels of 80 × 18; tombstone walls with gaps, candles to collect, bats as hazards.
  - Tests (test writer): add `ghost-flap` to `EXPECTED_SHELF` and its `WAVE1` row: control `flap`, 5 levels, a collectible candle def, a hazard bat def, and solid tombstones with at least one gap per level.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.1 to 1.4, 2.1 to 2.6, 3.5, 3.8; design C1_

- [x] 5.6 Author the `graveyard-dash` shelf game
  - Goal: an endless graveyard runner in the Chrome Dino style: the player runs on by itself, jumps spikes and gaps, grabs coins, and plays on until the score reaches the goal or health runs out. Follows the endless pattern of D-108, like `ghost-flap` and `pumpkin-patch`.
  - Content: `auto_run` controls with the `jump` ability (A jumps). Exactly 1 level of 112 × 18 with `world.wrap: true`, so the run loops forever and the camera wraps too (the level is at least 176 px wide). Gravity stays on, so the bottom is a pit: falling into a floor gap costs health or ends the run, per the existing hazard rules. The level has several floor gaps (columns where the ground row is empty) and ground spikes: an entity def of kind `enemy` with role `hazard` and **no behaviors** (they stand still; the auto-run scroll is the motion). Coins are kind `coin`, role `collectible`, each adds to the first counter (`score`). Spikes and gaps are spaced so every one can be cleared with one jump (no unavoidable hit). Win: one `counter_reached` rule on `score` at 500 with a `win` action and the only `win_snd`; lose: health reaches zero. A graveyard look (tombstones as background decoration only, never solid blockers on the run line), one music pattern, and a few short story lines of at most 20 characters each. Stay inside the D-106 budgets (the 5.4a visual style applies: sky, hills, fence, ground). Spawners are optional; if used, they must not make the level unwinnable. No `go_stage_*` rules and no `change_level`: this game has one level only.
  - Tests (test writer): add `graveyard-dash` to `EXPECTED_SHELF` and its `WAVE1` row: control `auto_run`, ability `jump`, exactly 1 level of 112 × 18, `world.wrap` is true, a spike def with kind `enemy`, role `hazard`, and an empty `behaviors` list, a coin def with kind `coin`, at least one floor gap in the level (a column where the ground row has no solid tile), exactly one rule with a `win` action, whose `counter_reached` value on `score` is at least 300 and at most 999, the only rule using `win_snd`, no `change_level` action anywhere, and every story text at most 20 characters. The size budgets are already checked by `shelf-health.test.ts`.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.1 to 1.4, 2.1 to 2.6, 3.6, 3.8; design C1, D-108_

- [x] 5.7 Author the `candy-muncher` shelf game
  - Goal: a 5-level candy maze where a power candy makes the chasing ghosts edible for a short time.
  - Content: `four_way` controls; 5 maze levels of 20 × 18; candy is kind `coin`; win `collect_all coin`; ghosts with role `neutral` `seek` the player; two `touch` rules on player and ghost (with `flag_is power false` the player loses health, with `flag_is power true` the ghost is destroyed and the score rises); the power candy sets `power` on and spawns a clock entity whose `entity_destroyed` rule sets `power` off (D-107).
  - Precondition: if the human rejected D-107, stop and ask before writing the power candy.
  - Tests (test writer): add `candy-muncher` to `EXPECTED_SHELF` and its `WAVE1` row: control `four_way`, win `collect_all` on `coin`, the ghost `seek` probe, both `touch` rules with their flag conditions, the power candy and clock probe. After this task, `EXPECTED_SHELF` holds exactly the six Wave 1 ids (R3.1).
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.1 to 1.4, 2.1 to 2.6, 3.1, 3.7, 3.8; design C1, D-107_

- [x] 5.8 Fix sprite culling and the invisible ghost in `candy-muncher`
  - Goal: every candy and the ghosts show on screen. Root cause: `candy` and `power_candy` are 16 px (4 hardware sprites each), so 27 candies and the power candies pass the per-screen sprite limit in `console-spec.md` and the console culls the rest, including the ghost.
  - Content (all in `templates/shelf/candy-muncher.json`): (1) `candy` def `size` 8 and `candy_art` one 8 × 8 frame, tile `candy_pellet` with rows `00000000`, `00300300`, `03133130`, `31133113`, `31133113`, `03133130`, `00300300`, `00000000`. (2) `power_candy` def `size` 8 and `power_art` as 8 × 8 frames taken from `candy.power` in `assets/library/sprites/pickups.json`. (3) Exactly 18 `candy` and 2 `power_candy` placements per level, spaced in the middle of the 2-tile corridors so no scanline holds more than the per-line sprite limit; ghost `g1` at x 16, y 15; `sweet_jar` at x 0, y 17 in levels 1 to 4. (4) The `clear_1` to `clear_4` rules use the `candy` counter value 18 instead of 27. (5) `ghost_art` tiles use shade 1 for the body and shade 3 for the eyes, so ghosts show on cream floors and dark walls. Every maze stays fully reachable, and the D-107 power candy and clock rules stay as they are.
  - Open points for the implementer: the 18 count must match how the `candy` counter is bumped (power candies must not add to it, or the threshold must say otherwise), and `collect_all coin` on maze 5 must still be reachable by eating all coins. If these conflict, stop and ask.
  - Tests (test writer): update the `candy-muncher` row of `WAVE1` and any maze check that asserted 27 candies or 16 px candy defs; add checks for 8 px `candy` and `power_candy` defs, 18 `candy` and 2 `power_candy` placements per level, the four `clear_*` thresholds at 18, and `g1` at x 16, y 15. Add one `candy-muncher` check that boots each level and, on every frame of an idle 600-frame run, the console reports at most the per-screen sprite limit and at most the per-line sprite limit, and that the ghost sprite is among the drawn ones. The sprite check applies to `candy-muncher` only; a check for all shelf games is left to a later task.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.1 to 1.4, 2.1 to 2.6, 3.1, 3.7, 3.8; design C1, D-107_

### 6. Human play test

- [ ]* 6.1 [HUMAN] Play-test the Wave 1 games on real phones and record the verdicts
  - **Human task. Agents do not run it, write tests for it, or edit `templates/PLAYTESTS.md`.** A task runner or test writer that reaches this task stops before invoking any agent and reports that the rest is human work (R4.3). The optional checkbox only keeps default batches away from it; the task is required for the demo.
  - Build: one `VITE_PLAYTEST_BUILD=1` build and one production build, on Android Chrome and iPhone Safari.
  - Check, one item at a time: (1) the development rack lists all six games with the "Not play-tested" badge, and the production rack shows the empty-shelf line, Create with Genie, and the CF Shelf (D-103); (2) each game boots from the rack, every level is reachable, the story lines read well, the music plays after a tap, and the difficulty climbs (R2, R3, R5.1); (3) a genie edit on a loaded shelf game applies, and the game reboots once (R5.2); (4) Share on an unmodified shipped game shows a `#seed=` link and a QR that scans from a second phone and opens the preview; Share after one edit shows a `#c=` link (R5.3, R5.4, R6.2); (5) a bad `#seed=` link shows the one kind line and Close, and the address bar loses the fragment (R6.3, R6.5); (6) content review for the kids' audience: spooky-cute, no gore, no Nintendo names or lookalikes (R2.6).
  - Record: add one row per Shelf_Id to `templates/PLAYTESTS.md` with the verdict (`ship`, `fix`, `cut`, or `pending`) and the content review (`pass` or `fail`). Ship at least one game before the demo, or the production shelf stays empty (C8).
  - Evidence: screenshots `docs/kiro/screenshots/<date>-as-rack-dev.png`, `<date>-as-rack-empty.png`, `<date>-as-seed-qr.png`, and a BUILD_LOG entry for the play test.
  - _Requirements: 2.6, 4.2, 4.3, 5.1, 5.2, 5.3, 6.2, 6.3, 6.5; design C8, "Manual checks"_

## Notes
How to work these tasks:
- Do them in order. Each task ends with a check you can run. No separate checkpoint tasks: every task's verification line is its checkpoint, and the batch pipeline stops on the first failure.
- Tests run once, headless in Node, never in watch mode.
- Commit after each task with Conventional Commits, for example `feat(genie): add pattern selector` or `feat(templates): add ghost-flap shelf game`, with `Spec: arcade-shelf, task N.M` in the commit body.
- A task that needs a change outside the files it names stops and asks.
- The property task is done when AS-P1 passes. If it finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
- Deferred: the Wave 2 games, the rest of the Asset_Library, sound lines in `libraryMenu`, compact pattern examples, and plural folding get their `docs/deferred.md` rows in task 1.1. No task in this plan is deferred.

## Task Dependency Graph

All tasks run one after another in file order, because most of them depend on the one before and several share files (`packages/genie/src/index.ts`, `tests/shelf-health.test.ts`, `apps/web/src/*.test.ts`). Key edges: 2.2 needs the Tags of 2.1; 2.3 needs the parser and index of 2.2; 2.4 needs 2.3 and the `ai-edit-rules.md` text of 1.1; 3.2 needs the kit of 3.1 and the index of 2.2; 4.1 and 4.3 need the pattern files of 3.2; 4.4 needs 4.2 and 4.3; 4.5 needs 4.3 and 4.4; 5.2 to 5.7 need the library of 5.1 and the suite of 3.1; 6.1 needs everything.

```json
{
  "waves": [
    {"id": 0, "tasks": ["1.1"]},
    {"id": 1, "tasks": ["2.1"]},
    {"id": 2, "tasks": ["2.2"]},
    {"id": 3, "tasks": ["2.3"]},
    {"id": 4, "tasks": ["2.4"]},
    {"id": 5, "tasks": ["3.1"]},
    {"id": 6, "tasks": ["3.2"]},
    {"id": 7, "tasks": ["4.1"]},
    {"id": 8, "tasks": ["4.2"]},
    {"id": 9, "tasks": ["4.3"]},
    {"id": 10, "tasks": ["4.4"]},
    {"id": 11, "tasks": ["4.5"]},
    {"id": 12, "tasks": ["5.1"]},
    {"id": 13, "tasks": ["5.2"]},
    {"id": 14, "tasks": ["5.3"]},
    {"id": 15, "tasks": ["5.4"]},
    {"id": 16, "tasks": ["5.5"]},
    {"id": 17, "tasks": ["5.6"]},
    {"id": 18, "tasks": ["5.7"]},
    {"id": 19, "tasks": ["6.1"]}
  ]
}
```
