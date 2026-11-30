# Implementation Plan: Star Blaster
**Spec:** star-blaster (SB).
## Overview
**Status:** requirements and design are written. D-126 is decided (the field and the game); its open-point resolutions (a) to (e) are in the design and in the decision row. One open question for the human is at the top of `design.md` (Q1, the `pending` row in `templates/PLAYTESTS.md`).
The plan adds the optional player field `aim` (schema, then steering and the vocabulary check, then the engine) and then the game `star-blaster` (level 1 with the shared kit, catalog wiring, levels 2 and 3), then the doc sync, then the human play test. It has 12 tasks: 10 automated, 1 `[DEFERRED]`, 1 `[HUMAN]`.
Five properties are live: **SB-P1** and **SB-P5** (task 1.1), **SB-P2** and **SB-P3** (task 2.1), **SB-P4** (task 3.1). **SB-P6** is deferred (task 6.2, row in `docs/deferred.md`).
**Scope notes:**
- **Checkbox convention.** `- [ ]` is not started, `- [~]` is in progress, `- [x]` is done. Task 6.2 is `[DEFERRED]` and task 7.1 is `[HUMAN]`. Both carry the optional checkbox `- [ ]*`, and `task-workflow-trigger.md` skips both in every batch kind (the human task has no override).
- **Two tasks name two properties.** SB-P1 and SB-P5 change the same schema code, and SB-P2 and SB-P3 change the same function. Their tests are red before the code and green after, so each pair is one task, and the property test writer (`spec-test-writer`) writes both. This departs from "one task per property" in `spec-conventions.md` on purpose, to stay under the task limit. SB-P3 is a regression pin. The test writer must **capture its pinned hashes from the unchanged engine, before any source edit** (the test writer runs first in the same task, so this holds).
- **Order departs from "docs last" in one place.** The `console-spec.md` bullet (task 1.2) comes before the vocabulary-sync test that reads it (task 1.3), because the test would fail without the bullet. The schema vocabulary sync lists are read by line prefix, so the new bullet is a line of its own that starts with `- **Aim:**` and leaves the `- **Player:**` line untouched.
- **A short red stretch across packages.** When the file `templates/shelf/star-blaster.json` first lands (task 3.1), the pinned tests in `apps/api` and `apps/web` (six games) go red until tasks 4.1 and 4.2 update them. Each task checks only its own package, so 3.1 does not run them. Run 4.1 and 4.2 directly after 3.1, before any other work. The batch order does this.
- **The recipe is built in three tasks (3.1, 5.1, 5.2)** so each task stays one pass and each end state is a valid, bootable game. Task 3.1 builds the shared kit (art, music, sounds, all entity defs, the `boss_down` and `ship_down` rules) and level 1. Task 5.1 adds level 2 and the first progress rule. Task 5.2 adds level 3 and the second progress rule. In each of those tasks, the test writer sets the `WAVE1` level count in `tests/shelf-health.test.ts` to the count the file will hold when the task ends.
- **Model routing** (`model-routing.md`, D-114). Tasks 1.1 and 2.1 and 3.1 name a property, so they use `spec-test-writer`. Every other agent task uses `spec-test-writer-simple`. Both are Sonnet 5.5. Haiku 5.5 implements tasks 1.1, 1.2, 1.3, 2.1, 4.1, 4.2, 6.1. Tasks 3.1, 5.1, and 5.2 are content tasks and carry the literal text `Implementer: Sonnet 5.5`, so the Sonnet implementer workflow variant runs them. Two failed Sonnet attempts go to Opus 5.5.
- **Never edited by agents:** `packages/console`, `packages/cartridge` (and its golden fixtures), `packages/genie` source, the six existing shelf files, the pattern files, the four legacy template files, `README.md`, `docs/architecture.md`, and `docs/pitch.md`. Only task 6.1 touches `templates/PLAYTESTS.md`, and only to add the one `pending` row (Q1).
- **Verification commands** (tests run once, never in watch mode; commands longer than 3 seconds go through background processes, `shell-command-usage.md`):
  - in the package folder: `npx vitest run`, then `../../node_modules/.bin/tsc -p tsconfig.json` (in `tests/`: `../node_modules/.bin/tsc -p tsconfig.json`);
  - from the repo root: `node_modules/.bin/biome check <path>` on the folders the task changed. Biome checks the JSON under `templates/` and skips `*.md`.
## Tasks
### 1. The `aim` field in the schema and the steering
- [ ] 1.1 Add `AIM_MODES` and the optional `player.aim`, regenerate the JSON Schema, and write SB-P1 and SB-P5
  - Goal: the schema accepts `aim` of `facing` or `up`, keeps it absent when the recipe omits it, rejects anything else, and the edit path `["player","aim"]` works when the key exists.
  - Package: `packages/schema`.
  - Properties: **SB-P1** (default, round trip, rejection, JSON Schema entry) and **SB-P5** (`set` round trip, `op_bad_value`, `op_bad_path`, `compose`). Every test name starts with its ID. Add the comment `Feature: star-blaster, Property SB-P1` (and SB-P5).
  - Files (source): `src/vocabulary.ts` (`AIM_MODES`, `AimMode`), `src/recipe.ts` (`aim: z.enum(AIM_MODES).optional()` as the last `PlayerSchema` key, never `.default`), `src/index.ts` (exports), `src/testing/recipe-arb.ts` (`aim` absent, `facing`, `up`), `src/generated/json-schema.json` (regenerate with `node --experimental-strip-types scripts/build-json-schema.ts` from `packages/schema`, run as a background process, then `biome format --write` on the file if the existing file is formatted).
  - Files (test): `src/aim.prop.test.ts` (SB-P1 and SB-P5 as design "Correctness properties" lists them, at least 100 runs, 200 preferred), `src/api-surface.test.ts` (the two new exports), `src/vocabulary.test.ts` (`AIM_MODES` is frozen and in the order `facing`, `up`).
  - If a property finds a bug: keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
  - Tests that must stay green unchanged: the whole `packages/schema` suite, including `json-schema-build.test.ts` and `vocabulary-sync.test.ts`.
  - Check: `npx vitest run` and `../../node_modules/.bin/tsc -p tsconfig.json` in `packages/schema`; `node_modules/.bin/biome check packages/schema/src` from the root. Then run `npx vitest run` in `packages/cartridge` and `packages/genie` as read-only dependents (no edits there).
  - Test writer: `spec-test-writer` (names SB-P1 and SB-P5).
  - _Requirements: 1.1 to 1.7, 4.1 to 4.4; design C1, SB-P1, SB-P5_
- [ ] 1.2 Describe `aim` in `console-spec.md` and `ai-edit-rules.md`, with a records check
  - Goal: the steering that is also the genie prompt names the field once, in a line of its own, so nothing about the vocabulary parsers changes.
  - Package: documents only (`.kiro/steering/`), plus one new check file in `tests/`.
  - Files: `.kiro/steering/console-spec.md`: add one bullet right after the `- **Player:**` line, starting with `- **Aim:**`, text: how the player's shot flies, pick one: `facing` (the shot flies the way the player faces, the default) or `up` (the shot leaves the top of the ship and flies up, for vertical shooters); the field is optional. Leave every other line unchanged, and add no `(proposed)`. `.kiro/steering/ai-edit-rules.md`: add one bullet at the end of the "Composing a whole game" list: a shooter that fires up the screen sets `player.aim` to `up` in the compose recipe; leave it out for every other game; a `set` op can change `aim` only when the game already has it. No limit, table, or id list changes.
  - Tests: new `tests/star-blaster-records.test.ts` reads the files as text and asserts: `console-spec.md` has a line starting with `- **Aim:**` that names `facing` and `up`; the `- **Player:**` line still lists exactly the five abilities and does not mention `aim`; neither steering file contains `(proposed)`; `ai-edit-rules.md` mentions `player.aim` and `compose`; `compileSystemPrompt` of `@retrogenie/genie` accepts the two real files in release mode with no notes. (If `tests/package.json` already depends on `@retrogenie/genie`, import it; if not, read the files and assert the text only, and say so.)
  - Check: `npx vitest run` and `../node_modules/.bin/tsc -p tsconfig.json` in `tests/`; `node_modules/.bin/biome check tests` from the root; `npx vitest run` in `packages/genie` (read-only, the prompt compiler test reads the real files) and in `packages/schema` (the vocabulary sync test). `packages/genie/generated/system-prompt.ts` is gitignored and built from these files, so nothing generated is committed.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 4.5, 8.1, 8.2; design C1, resolution (c)_
- [ ] 1.3 Compare the Aim_Modes with `console-spec.md` in the vocabulary-sync test
  - Goal: a drift between the schema list and the steering bullet fails by name.
  - Package: `packages/schema`.
  - Files (test): `src/vocabulary-sync.test.ts`: add `aimModes` to `VocabularyData`, `LIST_KEYS`, `LIST_NAMES` (`aim modes`), `parseSpec` (`backtickIds(lineStartingWith("- **Aim:**"))`) and `schemaData` (`[...AIM_MODES]`), so the existing parameterized tests (parser finds ids, same ids and order, removed, added, renamed) cover it. The test file is the source change; no `src` file besides the test changes.
  - Files (source): none expected. If a vocabulary export is missing, add it to `src/vocabulary.ts` only.
  - Check: `npx vitest run` and `../../node_modules/.bin/tsc -p tsconfig.json` in `packages/schema`; `node_modules/.bin/biome check packages/schema/src` from the root.
  - Test writer: `spec-test-writer-simple`. The tests pass on arrival if tasks 1.1 and 1.2 are done; the test writer confirms that they fail when the `- **Aim:**` line is removed (a local check, not committed).
  - _Requirements: 8.3; design C1_
### 2. The engine
- [ ] 2.1 Fire up with `aim: "up"` in `applyShoot`, and write SB-P2 and SB-P3
  - Goal: with `up` the shot spawns above the ship, centered, with `vx` 0 and `vy` minus the speed on the frame B is pressed; with `facing` or no `aim` everything is as before.
  - Package: `packages/engines`.
  - Precondition: task 1.1 is done (the schema type has `aim`). If `ValidRecipe["player"]` has no `aim`, stop and report.
  - Properties: **SB-P2** (the first-frame shot of `up`) and **SB-P3** (`facing` unchanged: equivalence of absent and `facing`, plus pinned hashes). Names start with the ID.
  - Order inside the task (the test writer's job): first capture the SB-P3 pinned hashes from the unchanged engine into `fixtures/aim-facing-golden.json` (the `shoot-bats` pattern and the six Wave 1 shelf files by name, three scripted logs, 300 frames, final hash and every 50th frame; the logs are written in the test file, not imported from `tests/`), then write the tests, then commit. The pinned test must pass before the source changes.
  - Files (source): `src/compile.ts` (`CompiledPlayer.aim`, `aim: p.aim ?? "facing"`), `src/player.ts` (`applyShoot` as design C2: the `up` branch with `x: body.x + (playerSize - shotSize) * 128`, `y: body.y - PROJECTILE_OFFSET_PX * 256`, `vx: 0`, `vy: 0 - p.projectileSpeed`, `dir: body.facing`; the `facing` branch is today's code; the cooldown line is shared). No other file changes, and `SHOOT_COOLDOWN_FRAMES`, `PROJECTILE_OFFSET_PX`, and `hashGameState` stay as they are.
  - Files (test): `src/aim.prop.test.ts` (SB-P2), `src/aim-facing.test.ts` (SB-P3), `fixtures/aim-facing-golden.json`, and the example tests of design "Testing strategy" for the engine (8 and 16 px ship, 16 px shot, `facing` -1, cooldown, spawn above the top, full live list, a 6-health hazard takes exactly 6 `up` shots). At least 100 runs per property.
  - If a property finds a bug: keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
  - Check: `npx vitest run` and `../../node_modules/.bin/tsc -p tsconfig.json` in `packages/engines`; `node_modules/.bin/biome check packages/engines/src` from the root. Then run `npx vitest run` in `packages/schema` and `packages/cartridge` as read-only dependents. SB-P2 and SB-P3 are among the passing tests, and every pre-existing engine test passes unchanged.
  - Test writer: `spec-test-writer` (names SB-P2 and SB-P3).
  - _Requirements: 2.1 to 2.6, 3.1 to 3.5; design C2, SB-P2, SB-P3_
### 3. Star Blaster, level 1
- [ ] 3.1 Author the shared kit and level 1, add the shelf row, and write SB-P4
  - Goal: `templates/shelf/star-blaster.json` exists as a valid one-level game: the ship fires up, asteroids drift, and the Mothership, the aliens, the bolts, the music, the sounds, and the win and lose rules are defined, ready for levels 2 and 3.
  - Package: `templates/shelf` (data), with the tests in `tests/`. Implementer: Sonnet 5.5 (D-114). Two Sonnet failures on this task go to Opus 5.5.
  - Property: **SB-P4** (boots every level for 600 frames under any input log, never exceeds the live entity limit, replays to equal hashes). It is generic over `recipe.levels.length`, so it also covers tasks 5.1 and 5.2.
  - Precondition: tasks 1.1 and 2.1 are done. If `validateRecipe` rejects `aim` or the engine ignores it, stop and report.
  - Files (data): `templates/shelf/star-blaster.json`, built as design C3 says, with `levels: 1` at the end of this task. It holds all entity defs (`laser`, `asteroid`, `alien`, `mothership`, `alien_bolt`, `boss_bolt`), all art slots and assets, the music asset and audio slots, `player` (`platform`, `aim: "up"`, `abilities ["shoot"]`, `size 16`, `health 5`, `projectileDef "laser"`), `world {gravity 0, wrap false}`, the rules `music_start`, `story_1`, `hit_score`, `hurt_enemy`, `hurt_bolt`, a B-press `laser_snd` rule, `boss_down` (`entity_destroyed` of `mothership` then `win`), `ship_down`, and `loseGoals [health_zero]`, plus level `space_1` (20 by 18, 5 asteroids and the asteroid spawner). The rules `story_2`, `story_3`, `to_level_2`, and `to_level_3` wait for tasks 5.1 and 5.2, because they name levels that do not exist yet. The unused defs (`alien`, `mothership`, bolts) stay defined and valid. Use the library art and sounds named in the design; stay inside the D-106 budgets; original art only.
  - Files (test): `tests/shelf-health.test.ts` (`EXPECTED_SHELF` gains `star-blaster`; "no more than the six Wave 1 games" becomes "no more than seven"; one `WAVE1` row: control `platform`, levels 1, and a probe for R6.4: `aim` `up`, abilities `["shoot"]` only, `world.gravity` 0, a `shoot`-behavior def with `dir` `down` (checked for the alien and the Mothership), a drifting hazard, the Mothership def with `health` 6 and role `hazard`, an `entity_destroyed` rule on it with a `win` action); `tests/star-blaster.test.ts` (scripted examples: the first B press creates a shot above the ship with `vy` below 0; the shot kills a placed 1-health target above the ship; `hit_score` adds 1 per hit; an idle ship does not lose within 60 frames and the game is not won in 600 frames; the `touch` of a laser against an enemy fires in this engine (if it does not, stop and report: the progress design depends on it)); `tests/star-blaster.prop.test.ts` (SB-P4). Update `tests/health-kit.test.ts` only if a kit constant changes (it should not).
  - Check: `npx vitest run` and `../node_modules/.bin/tsc -p tsconfig.json` in `tests/`; `node_modules/.bin/biome check tests templates/shelf` from the root. Do not run `apps/api` or `apps/web` here: their pinned tests are updated in 4.1 and 4.2.
  - Stop rule: if a block that `console-spec.md` does not list is needed, or the encoded size cannot meet the D-106 budget with library art, stop and ask.
  - Test writer: `spec-test-writer` (names SB-P4).
  - _Requirements: 5.1 to 5.3, 5.6 to 5.10, 6.1 to 6.4; design C3, C5, SB-P4_
### 4. Catalog wiring
- [ ] 4.1 Add `star-blaster` to the `apps/api` catalog and update its pinned tests
  - Goal: the genie route holds 11 patterns and 7 shelf games, accepts a switch to `star-blaster`, and the Play_Check accepts the game.
  - Package: `apps/api`.
  - Precondition: task 3.1 is done.
  - Files (source): `src/seeds.ts` (the import `starBlaster` from `../../../templates/shelf/star-blaster.json`, the `SHELF_FILES` entry after `candy-muncher`, the comment says seven).
  - Files (test): `src/seeds.test.ts` (`WAVE_1_SHELF_IDS` plus `star-blaster` in a list named for the shelf, 18 catalog entries, "11 patterns and then the 7 shelf games", the import list test stays), `src/genie-route.test.ts` (`SHELF_IDS` gains `star-blaster`, the switch test for it passes with its 4 ops, the `TEMPLATES` test lists all seven ids and expects 6 `"about":` entries, because `star-blaster` has no blurb yet, with a comment saying why), `src/play-check.test.ts` (`SHELF` gains `star-blaster`, expecting `{ ok: true }`). No assertion about the six Wave 1 games gets weaker.
  - Stop rule: if `checkPlayable` rejects `star-blaster`, stop and report the reason. The fix is a recipe change in `templates/shelf`, which this task may not make.
  - Check: `npx vitest run` and `../../node_modules/.bin/tsc -p tsconfig.json` in `apps/api`; `node_modules/.bin/biome check apps/api/src` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 6.3, 7.1, 7.3, 7.4, 7.5; design C4_
- [ ] 4.2 Update the pinned shelf list in `apps/web`
  - Goal: the web shelf catalog test describes seven real shelf games and checks that the production list still hides a game without a `ship` row.
  - Package: `apps/web`.
  - Precondition: task 3.1 is done.
  - Files (test): `src/seed-catalog.test.ts`: "loads the six real shelf games" becomes seven with `star-blaster` in the sorted list; add one test: with the real `PLAYTESTS.md` text (the raw import) and `dev: false`, `loadSeedCatalog()` does not list `star-blaster`. Other tests in the file keep their assertions.
  - Files (source): none expected, because `loadSeedCatalog` globs `templates/shelf`. The test writer's edit makes the suite green; the implementer confirms that and reports `PASSED` with no source change. If a source change turns out to be needed, stop and ask.
  - Check: `npx vitest run` and `../../node_modules/.bin/tsc -p tsconfig.json` in `apps/web`; `node_modules/.bin/biome check apps/web/src` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 7.2, 7.5; design C4_
### 5. Levels 2 and 3
- [ ] 5.1 Add level 2 (the alien swarm) and the first progress rule
  - Goal: scoring 10 hits in level 1 moves the ship to level 2, where aliens shoot down at it, and each level shows its story line once.
  - Package: `templates/shelf` (data), with the tests in `tests/`. Implementer: Sonnet 5.5 (D-114). Two Sonnet failures go to Opus 5.5.
  - Files (data): `templates/shelf/star-blaster.json`: level `space_2` as the design table says (6 placed aliens in two rows, 3 placed asteroids, an asteroid spawner every 120 frames), the rules `story_2` and `to_level_2` as the design's rule table says (`counter_reached` of `score` 10, the condition `flag_is story_moved false`, the actions `set_flag story_moved true`, `set_flag on_space_2 true`, a sound, `change_level space_2`). The file now has 2 levels. Do not touch `win`/`lose` rules or level 1 except to keep the ramp true.
  - Files (test): `tests/shelf-health.test.ts` (the `WAVE1` row of `star-blaster`: levels 2; the probe may now require the alien with `shoot` `down` to be placed in a level), `tests/star-blaster.test.ts` (scripted: a ship that fires at a column of targets reaches score 10 and `levelIndex` becomes 1; the flags are `story_moved` true and `on_space_2` true after the change; the level 2 story text shows once; level 2 is harder than level 1 by the R2.5 knobs; the player is not sent to level 2 twice).
  - Check: `npx vitest run` and `../node_modules/.bin/tsc -p tsconfig.json` in `tests/`; `node_modules/.bin/biome check tests templates/shelf` from the root. Then `npx vitest run` in `apps/api` (read-only): the Play_Check test of 4.1 must still pass.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 5.4, 5.5; design C3 (rules, levels)_
- [ ] 5.2 Add level 3 (the Mothership), the second progress rule, and the boss test
  - Goal: scoring 30 moves the ship to level 3; six hits destroy the Mothership; its destruction wins the game.
  - Package: `templates/shelf` (data), with the tests in `tests/`. Implementer: Sonnet 5.5 (D-114). Two Sonnet failures go to Opus 5.5.
  - Files (data): `templates/shelf/star-blaster.json`: level `space_3` (the Mothership at column 8, row 2, two placed aliens, an asteroid spawner every 180 frames), the rules `story_3` and `to_level_3` (`counter_reached` of `score` 30, the condition `flag_is on_space_2 true`, the actions `set_flag on_space_2 false`, `set_flag on_space_3 true`, a sound, `change_level space_3`). The file now has 3 levels. The `mothership` def keeps `health` 6 and role `hazard`. Re-check the D-106 budgets and the Play_Check after the edit.
  - Files (test): `tests/shelf-health.test.ts` (`WAVE1` row: levels 3), `tests/star-blaster.test.ts` (scripted: from `startAtLevel(recipe, 2)`, a ship under the Mothership taps B; after exactly 5 hits the Mothership is alive with 1 health; the sixth hit destroys it; the outcome is win within 2 frames after the destroy; the Mothership with no hits never leaves the level over 3000 idle frames; the story flags for level 3 are set by `to_level_3`; level 3 is harder than level 2 by the R2.5 knobs).
  - Check: `npx vitest run` and `../node_modules/.bin/tsc -p tsconfig.json` in `tests/`; `node_modules/.bin/biome check tests templates/shelf` from the root. Then `npx vitest run` in `apps/api` and in `apps/web` (read-only): both must pass.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 5.4 to 5.7, 6.4, 6.5; design C3_
### 6. Docs and the deferred property
- [ ] 6.1 Sync `product-overview.md`, `templates/README.md`, and `templates/PLAYTESTS.md`
  - Goal: the product docs say that the shelf has seven games and that the seventh waits for its play test, and the records name every deferred item.
  - Package: documents only, plus the check file `tests/star-blaster-records.test.ts` (created in task 1.2).
  - Files: `.kiro/steering/product-overview.md`: in the pillars table row "Genie", "the Arcade Shelf (six games)" becomes "the Arcade Shelf (seven games, the seventh, Star Blaster, waiting for its play test)"; keep the words "Arcade Shelf". `templates/README.md`: the `shelf/` bullet and the "Status" bullet say seven games (the Wave 1 six plus `star-blaster`), name Star Blaster, and say it ships only after a `ship` verdict. `templates/PLAYTESTS.md`: add one row at the end of the table: `| star-blaster |  |  | pending |  NOT YET PLAYED |  |` (id, empty date, empty tester, verdict `pending`, the note, empty content review). Change no other row and no other line (Q1 in `design.md`; skip this one file if the human refused). `docs/deferred.md` and `docs/decisions.md` already hold the rows (written with the spec); this task only checks them.
  - Tests: extend `tests/star-blaster-records.test.ts`: `product-overview.md` still contains "Arcade Shelf" and "seven games" and does not contain "four seed recipes"; `templates/README.md` mentions `star-blaster`; `PLAYTESTS.md` has exactly one `star-blaster` row, with the verdict `pending` and no `ship`; the legacy four rows and their text are unchanged (compare with the text of the first four rows); `docs/deferred.md` has a row for each of SB-P6, the genie blurb, the `set` of a missing key, the public docs saying six, and the ideas out of scope; `docs/decisions.md` has exactly one `D-126` row; `spec-conventions.md` has one row with `star-blaster` and `SB`; `README.md`, `docs/architecture.md`, and `docs/pitch.md` still say six (a guard for D-123, so the human `ship` task is the one that changes them). The existing `tests/arcade-shelf-records.test.ts` must still pass.
  - Check: `npx vitest run` and `../node_modules/.bin/tsc -p tsconfig.json` in `tests/`; `node_modules/.bin/biome check tests` from the root.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 8.4, 8.5, 8.6; design "Consumer files changed"_
- [ ]* 6.2 [DEFERRED] Write SB-P6 (the boss gates the win)
  - Goal: for any input log, a win comes only after the Mothership is destroyed, and the Mothership loses exactly 1 health per player shot that hits it.
  - Package: `tests/`.
  - Property: **SB-P6**, design "Correctness properties". Logged in `docs/deferred.md`.
  - Files (test): `tests/star-blaster-boss.prop.test.ts`. No source change expected. If the property finds a bug in the recipe, stop and report.
  - Check: `npx vitest run` and `../node_modules/.bin/tsc -p tsconfig.json` in `tests/`; `node_modules/.bin/biome check tests` from the root.
  - Test writer: `spec-test-writer` (names SB-P6).
  - _Requirements: 5.6, 6.5; design SB-P6_
### 7. Human play test
- [ ]* 7.1 [HUMAN] Play Star Blaster on a phone and a desktop browser and record the verdict
  - Goal: a person decides whether Star Blaster ships. Agents never run this task, and the batch kinds skip it with no override. Any runner or test writer that reaches it must stop and say so.
  - Package: none (a human task).
  - Steps for the human: (1) run `pnpm --filter @retrogenie/web dev` (or the playtest build) and open the game from the rack on an Android Chrome and an iPhone Safari phone, and once on a desktop browser; (2) go through the fun checklist and the content review of `.kiro/steering/template-authoring-guide.md` (the goal is clear within 5 seconds, the first shot within 3 seconds, a run lasts 30 seconds to 2 minutes, the ramp feels fair, B taps are comfortable on touch, the boss is memorable, the art is original and spooky-cute with no gore); (3) replace the `pending` row of `star-blaster` in `templates/PLAYTESTS.md` with the date, your name, the verdict (`ship`, `fix`, or `cut`), the checklist notes, and the content review (`pass` or `fail`); (4) after a `ship` and `pass` verdict, update the lines that say six games: `README.md` (the Arcade Shelf line), `docs/architecture.md` (the shelf bullet and the home rack row), `docs/pitch.md` (the rack line), and change the matching row of `docs/deferred.md` to done; (5) optionally add the blurb and keywords for `star-blaster` in `packages/genie/src/shelf-games.ts` (deferred row).
  - Verification: the human sees Star Blaster on the production rack only after a `ship` and `pass` row.
  - _Requirements: 9.1 to 9.3_
