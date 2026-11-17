# Implementation Plan: Game Schema and Template System (Arcade revision)
**Spec:** game-schema-and-template-system (GS), revision 2.
## Overview
**Status:** revised 2026-11-16 after the product pivot (D-72 to D-77). Requirements and design are rewritten for one Arcade Behavior Engine. The four-engine plan (115 tasks, 42 properties) is archived in `docs/archive/gs-v1-four-engines/tasks.md`; nothing was deleted. Tasks 1.1 to 1.4, 2.1, and 2.2 stay done. 21 tasks are open.
This plan builds `packages/schema`, `packages/engines`, `templates/` (four seed recipes), and the seed health test in `tests/`, covering requirements R1 to R14. The groups run in this order: scaffolds and guards (done); vocabulary, limits, errors, and primitives; the Zod recipe schema and the validator; edit operations, `applyOps`, generators, the schema properties, and JSON Schema export; the Arcade engine and its properties; and the seeds plus wrap-up.
Six correctness properties are live: GS-P1 to GS-P6. Each has its own task named `Write property test GS-P<n>: ...`. They are the showcase claims: the validator is total (a share link cannot crash the app), broken recipes are rejected with the right code, edits are atomic, the engine is deterministic, the engine never breaks, and rule order does not matter. The 36 other properties of the first revision are listed as deferred in `docs/deferred.md` and in group 7 below.
**Scope notes:**
- **Pivot fallout:** console-spec.md and ai-edit-rules.md were updated first (2026-11-16). `packages/schema/src/vocabulary-sync.test.ts` and `vocabulary.test.ts` fail until task 2.3 rewrites the vocabulary. This is expected, not a regression.
- **D-77:** the new limit values (counters, behaviors, spawners, wander, dash) are proposed. Task 2.4 starts only after the human confirms them. A task that finds a limit it needs but D-77 does not list stops and asks.
- **Deferred (credit plan and pivot):** group 7 holds the optional `[DEFERRED]` tasks. Batches skip them unless the human says "include deferred". Nothing is dropped: `docs/deferred.md` names each one and how to resume it.
- **Human work:** the play tests of the seeds are never automated (`templates/PLAYTESTS.md`).
- **Last task:** task 6.2 changes `console-spec.md` and `ai-edit-rules.md` together with the schema (R1.10, spec-conventions change control), so it runs last.
- **Property test files:** GS-P1 `packages/schema/src/validate.prop.test.ts`; GS-P2 `packages/schema/src/validate-mutations.prop.test.ts`; GS-P3 `packages/schema/src/ops.prop.test.ts`; GS-P4 `packages/engines/src/determinism.prop.test.ts`; GS-P5 `packages/engines/src/bounds.prop.test.ts`; GS-P6 `packages/engines/src/rules.prop.test.ts`.
- **Model routing:** tasks that name a `GS-P<n>` property use the Sonnet test writer. All others use the Sonnet test writer. Haiku implements. Two failed attempts escalate.
## Tasks
### 1. Scaffolds and guards

- [x] 1.1 Scaffold the `@retrogenie/schema` package
  - Owns `packages/schema`. Add `package.json` (name `@retrogenie/schema`, `"sideEffects": false`, no `main`). Exports: `.`, `./vocabulary`, `./testing`, `./stand-in`, `./json-schema`, each pointing at its `src/` file as in `packages/console/package.json`. Dependencies: `@retrogenie/console` (`workspace:*`) and `zod` pinned to one exact 4.x version. Dev and optional peer dependency: `fast-check` at the same version the console uses.
  - Add `tsconfig.json` (as the console's), empty entry files `src/index.ts`, `src/vocabulary.ts`, `src/testing/index.ts`, `src/stand-in.ts`, `src/generated/index.ts`, and a placeholder test that passes. Scripts: `test` (`vitest run`) and `typecheck`.
  - Update `packages/schema/README.md` with the entry points. Run `pnpm install` to refresh the lockfile.
  - Check: `pnpm --filter @retrogenie/schema test` and `typecheck` pass, and the Zod version in `package.json` has no range prefix.
  - _Requirements: 1.3, 2.1, 22.1, 22.6_

- [x] 1.2 Scaffold the `@retrogenie/engines` package
  - Owns `packages/engines`. Add `package.json` (name `@retrogenie/engines`, exports `.` and `./testing`; dependencies `@retrogenie/console` and `@retrogenie/schema` as `workspace:*`; dev and optional peer dependency `fast-check`), `tsconfig.json`, empty `src/index.ts` and `src/testing/index.ts`, a placeholder test, scripts `test` and `typecheck`. Update `packages/engines/README.md`.
  - Check: `pnpm --filter @retrogenie/engines test` and `typecheck` pass.
  - _Requirements: 10.1, 10.9, 18.9_

- [x] 1.3 Extend the determinism guard self-test to `packages/engines`
  - Owns `packages/engines/lint-fixtures/` and the root `biome.json`, `package.json` scripts. The Biome override and the GritQL plugin from console task 1.3 already include `packages/engines/src/**`. Add `packages/engines/lint-fixtures/determinism-bad.ts` (one `// expect:` marker per banned item: `Date`, `performance`, `setTimeout`, `crypto`, `Math.random`, `Math.sin`, `Math.cos`, `Math.pow`, `Math.exp`, and `**`), `biome.selftest.json`, and `guard-selftest.mjs` modeled on the console's. Add `packages/engines/lint-fixtures/**` to the override `includes` in `biome.json`, and add the script `lint:guard-selftest:engines` to the root `package.json`.
  - Do not edit files in `packages/console`. If the console self-test needs a change, stop and ask.
  - Check: `pnpm lint` passes and `pnpm lint:guard-selftest:engines` passes (it fails if any marker goes unreported).
  - _Requirements: 18.5, 18.9_

- [x] 1.4 Scaffold the top-level `tests/` workspace and `templates/PLAYTESTS.md`
  - Owns `tests/` and `templates/`. Add `tests` to `pnpm-workspace.yaml`. Add `tests/package.json` (name `tests`, private, scripts `test` and `typecheck`, dependencies `@retrogenie/console`, `@retrogenie/schema`, `@retrogenie/engines` as `workspace:*`, dev dependency `fast-check`, `tsx` pinned exactly for later scripts), `tests/tsconfig.json`, and a placeholder test. Add `templates/PLAYTESTS.md` with the table header from 21.7: template id, date, tester, verdict (`ship`, `fix`, `cut`), fun checklist notes, content review pass or fail. Update `templates/README.md` status.
  - Check: `pnpm install` succeeds and `pnpm --filter tests test` and `typecheck` pass.
  - _Requirements: 20.6, 21.7_

### 2. Schema foundations: vocabulary, limits, errors, primitives

- [x] 2.1 Add the vocabulary and the support matrix
  - Owns `packages/schema`. In `src/vocabulary.ts` (the `./vocabulary` entry, no Zod import): the frozen lists `ENGINE_IDS`, `ABILITIES`, `ENTITY_KINDS`, `TRIGGERS`, `CONDITIONS`, `ACTIONS`, `WIN_GOALS`, `LOSE_GOALS`, `LABEL_STYLE_IDS` (D-63), `PALETTE_IDS` and `SFX_PRESET_IDS` (read from the console's exported `PALETTES` and `SFX_PRESETS`, constants only), the derived id types, a `deepFreeze` helper, and `SUPPORT_MATRIX` exactly as the table in design "Vocabulary and support matrix". Re-export the vocabulary from `src/index.ts`. 
  - Unit test `vocabulary.test.ts`: list contents and order, no duplicates, writes throw in strict mode on lists and on the matrix two levels deep, one matrix entry per engine, every matrix id is in its list, every vocabulary id appears under at least one engine, and the battle entry accepts no goals and no `win` or `lose` action.
  - Check: test passes.
  - Revision note (2026-11-16): done under the four-engine plan. The Arcade pivot (D-72) changes the lists, so task 2.3 rewrites this work. Nothing is undone: the scaffold, the freeze helper, and the test style stay.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.9, 1.10_

- [x] 2.2 Add the vocabulary sync test against `console-spec.md`
  - Owns `packages/schema`. Write `src/vocabulary-sync.test.ts` in the style of `packages/console/src/limits-sync.test.ts`. It reads `.kiro/steering/console-spec.md` by a path relative to the package, parses the engine table, the abilities and entity kinds lines, the trigger table, the condition line, and the action table, and compares ids and order with the schema lists. It also compares the number of win and lose goal ids with the number of win and lose conditions in the file. Each failure message names the list or engine and the id.
  - Add a self-check: a copy of the parsed data with one id removed, one added, and two swapped makes the comparison function report an error (test the comparison function, not the file).
  - Check: test passes.
  - Revision note (2026-11-16): done under the four-engine plan. The parser and the self-check stay; task 2.3 extends them to the new console-spec.md anchors. Until 2.3 runs, this test fails on purpose, because console-spec.md changed first (D-72).
  - _Requirements: 1.7, 1.8_


- [x] 2.3 Rework the vocabulary, compatibility tables, and sync test for the Arcade engine
  - Owns `packages/schema`. In `src/vocabulary.ts` replace the lists with those in design "Vocabulary and compatibility tables": `ENGINE_IDS` (`arcade`), `CONTROL_STYLES`, `ABILITIES`, `ENTITY_KINDS`, `ROLES`, `BEHAVIORS`, `TRIGGERS`, `CONDITIONS`, `ACTIONS`, `WIN_GOALS`, `LOSE_GOALS`; keep `LABEL_STYLE_IDS`, `PALETTE_IDS`, `SFX_PRESET_IDS`, and `deepFreeze`. `SUPPORT_MATRIX` becomes one row, `arcade`, listing every id of every list. Add the frozen tables `KIND_ROLES`, `CONTROL_ABILITIES`, and `KIND_BEHAVIORS` with the contents in the design.
  - Rewrite `vocabulary.test.ts`: list contents and order, no duplicates, writes throw in strict mode two levels deep (lists, matrix, tables), one matrix row per engine id, every id of every list in the matrix, every table id in its list, every kind has a `KIND_ROLES` entry and a `KIND_BEHAVIORS` entry, every control style has a `CONTROL_ABILITIES` entry.
  - Rewrite `vocabulary-sync.test.ts` for the new `console-spec.md` anchors: the `## Engines (v1)` table, the `- **Controls:**`, `- **Player:**` (abilities only), `- **Entities:**`, `- **Roles:**`, and `- **Behaviors:**` lines, the `Triggers:` and `Actions:` tables, the `Conditions` line, and the win and lose lines (4 win goals and 3 lose goals). Keep the self-check of the comparison function.
  - Do not edit `.kiro/steering/console-spec.md`: it is already updated. If the test cannot parse it, stop and ask.
  - Check: `pnpm --filter @retrogenie/schema test` and `typecheck` pass, `pnpm --filter @retrogenie/console test` still passes, and `pnpm lint` passes.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9_
- [x] 2.4 Add `SCHEMA_LIMITS`, the fixed-point ranges, the error codes, and the primitives
  - Owns `packages/schema`. Start only after the human has confirmed D-77. In `src/limits.ts`: frozen `SCHEMA_LIMITS` with every value in design "Limits" (including the D-77 values), the fixed-point named ranges (`speed`, `velocity`, `gravity`, `strength`), and one `limit_<name>` code per limit generated from the names. In `src/errors.ts`: the `ErrorCode` union from design "Error codes (D-69)", `EditError`, and small helpers. In `src/primitives.ts`: `id()`, `templateId()`, `text(max)`, and `intIn(min, max)` with the codes in the design table.
  - Unit tests: limits are frozen and writes throw in strict mode; every limit has a code; `placementsPerLevelMax` equals `liveEntitiesMax`; `id()` accepts the boundaries (1 character, `idLengthMax` characters) and rejects uppercase, a leading digit, a trailing or double underscore, and one character over; `templateId()` likewise with hyphens; `text()` rejects an empty string, a character outside `GLYPHS`, and one over the limit, and never changes its input; `intIn()` accepts both bounds and rejects a fraction, `NaN`, an infinity, negative zero, one outside either bound, a numeric string, and a boolean.
  - Check: `pnpm --filter @retrogenie/schema test` and `typecheck` pass.
  - _Requirements: 3.1, 3.2, 3.4, 3.5, 3.6, 3.7, 3.9_

### 3. Recipe schema and validator
- [x] 3.1 Write the Zod recipe schema
  - Owns `packages/schema`. In `src/recipe.ts` write the strict Zod objects from design "Recipe shape": top level, world, player, counters, entity definitions with behaviors, role fields, and reward, rules with triggers, conditions, actions, Match and Selector, goals, levels with legend, rows, areas, placements, and spawners, assets (tile, sfx, music, with the console format ranges), art and audio slots, skin, and starting items. Derive `Recipe` from the schema. Export the schema objects for the op parser and the JSON Schema build. No hand-written recipe type.
  - Unit tests with one hand-written minimal valid recipe: it parses; for each object, an extra key, a missing key, and a wrong type are rejected; each numeric limit is accepted at its bound and rejected one above; the console data formats accept their min and max and reject one outside (R2.18); an art slot with a frame of the wrong tile count is detected in 3.2, not here.
  - Check: `pnpm --filter @retrogenie/schema test` and `typecheck` pass.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 2.13, 2.14, 2.15, 2.16, 2.17, 2.18_
- [x] 3.2 Write the validator
  - Owns `packages/schema`. In `src/validate.ts`: `validateRecipe(x, ctx)` with the five stages in design "Validation algorithm", the `ValidRecipe` brand, `EditContext` and `SizeFns` types, and every semantic check of R4 (references, duplicates and the reserved id `player`, support matrix and compatibility tables, role field rules, ability cross-checks, Start button, art sizes, tile maps, positions, endings, bank counts, versions, size gate). In `src/stand-in.ts` write the stand-in size functions. Export `validateRecipe`, the types, and the Result types from `src/index.ts`; the main entry exports no cast to `ValidRecipe`.
  - Unit tests: one accept test and one reject test for every error code in the groups References, Compatibility, Art and map, Position, Ending, Versions, and Size, each naming the exact code and path; hostile values (`undefined`, function, symbol, `BigInt`, holes, bad prototype, `__proto__` key) reject without throwing; an over-long array is rejected without being read (use a Proxy that fails on index reads); the size functions are not called when an earlier stage failed; the same input twice gives the same entries in the same order; the returned recipe is the input object, branded.
  - Check: `pnpm --filter @retrogenie/schema test` and `typecheck` pass.
  - _Requirements: 3.3, 3.8, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13, 4.14, 4.15, 4.16, 4.17, 4.18, 5.20_

### 4. Edit operations, generators, schema properties, and JSON Schema
- [x] 4.1 Write the edit op parser
  - Owns `packages/schema`. In `src/ops.ts`: the op schemas for `set`, `add`, `remove`, `switch_template`, and `compose`; the settable and addable path tables derived from the recipe schema (design "Edit operations"); and `parseOps(value)`, which checks the list length before reading any op, rejects the whole list on any bad op, enforces the start-op rules, and returns errors with codes, op positions, and paths (R5.9).
  - Unit tests: each op type accepts a valid example; for each rule in R5.7 a rejecting example; the empty array parses; a 65-op list is rejected without reading an op (Proxy); a valid list round-trips through JSON unchanged (R5.10); errors never copy free text from the input.
  - Check: `pnpm --filter @retrogenie/schema test` and `typecheck` pass.
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10_
- [x] 4.2 Write `applyOps`
  - Owns `packages/schema`. In `src/apply.ts`: `applyOps(recipe, ops, ctx)` that parses, copies the recipe with `structuredClone`, applies a start op first (catalog lookup for `switch_template`, a copy of the value for `compose`), applies the other ops in order by resolving ids in paths against the working copy, runs `validateRecipe` on the final copy only, and returns an ok recipe or errors with op positions. Export it from `src/index.ts`.
  - Unit tests: each op type applies; `compose` of a valid recipe returns an equal recipe; `compose` of an invalid recipe is rejected; an unknown template id gives `op_unknown_template` with its position; `set` and `remove` on a missing entry and `add` of a duplicate id give `op_unknown_entry` and `op_duplicate_entry`; a `remove` that leaves a dangling reference is rejected, and is accepted when a later op in the same list fixes every reference (R5.19); an intermediate invalid state is allowed (R5.15); an edit over the size cap is rejected; the input recipe, ops, and catalog are unchanged after ok and after error; an ok recipe shares no mutable object with the catalog.
  - Check: `pnpm --filter @retrogenie/schema test` and `typecheck` pass.
  - _Requirements: 5.11, 5.12, 5.13, 5.14, 5.15, 5.16, 5.17, 5.18, 5.19, 5.20, 5.21_
- [x] 4.3 Add the shared generators
  - Owns `packages/schema`. In `src/testing/`: `arbRecipe` (valid recipes, built from the vocabulary with ranges from `SCHEMA_LIMITS`, covering every control style, ability, kind, role, behavior, trigger, condition, action, and goal over a run), `arbHostile` (any JSON-like and non-JSON value), `arbEditOps` (op lists the parser accepts, built from a valid recipe's real ids), and `arbMalformedOps` (lists the parser must reject, each tagged with the rule it breaks). Export them from `src/testing/index.ts` (the `./testing` entry). The main entry must not export anything from `testing` or `stand-in`.
  - Build `arbRecipe` by construction, not by filtering: choose each part from the compatible lists in `vocabulary.ts` (`SUPPORT_MATRIX`, `CONTROL_ABILITIES`, `KIND_ROLES`, `KIND_BEHAVIORS`), generate ids and references from the parts already chosen, and size the tile map from the level size. Do not use `fc.pre` or `.filter` to throw away invalid recipes: `validateRecipe` runs several semantic checks (references, tile map bounds, win and lose paths, ability and role compatibility, art sizes, bank counts), and rejection sampling would be slow and would starve the coverage check. For coverage over 500 samples, pick each vocabulary id with an even choice (`fc.constantFrom` over the full list for the field being varied), so no id is rare.
  - Unit tests (`src/testing/generators.test.ts`): 100 samples of `arbRecipe` all pass `validateRecipe`; over 500 samples every vocabulary id of the lists above appears at least once; `arbEditOps` samples all parse; `arbMalformedOps` samples all fail to parse; no generator file uses `Math.random`.
  - Iterate with `npx vitest run src/testing/generators.test.ts --bail 1` in `packages/schema` (one file, stop at first failure). Run the full suite once at the end only.
  - Check: `pnpm --filter @retrogenie/schema test`, `typecheck`, and `biome check packages/schema/src` pass.
  - _Requirements: 14.1, 14.2, 14.3_
- [x] 4.4 Write property test GS-P1: the validator is total and faithful
  - File `packages/schema/src/validate.prop.test.ts`. Test name starts `GS-P1`. Generators: `arbRecipe`, `arbHostile`. 100 runs. Add the comment `Feature: game-schema-and-template-system, Property 1: ...`.
  - Check: passes.
  - _Requirements: 3.8, 4.1, 4.2, 4.3, 4.13, 4.15_
- [x] 4.5 Write property test GS-P2: broken recipes are rejected with the right code and path
  - File `packages/schema/src/validate-mutations.prop.test.ts`. Test name starts `GS-P2`. Generators: `arbRecipe` and an `arbMutation` defined in the test file (dangle a reference, duplicate an id, break each compatibility table, break a role field rule, Start button in a trigger, break a tile map row, move a position outside its level, remove every win path, exceed a limit by one). Each mutation names its expected code and path. 100 runs.
  - Check: passes.
  - _Requirements: 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12_
- [x] 4.6 Write property test GS-P3: `applyOps` is atomic, pure, deterministic, and its output is valid
  - File `packages/schema/src/ops.prop.test.ts`. Test name starts `GS-P3`. Generators: `arbRecipe`, `arbEditOps`, `arbMalformedOps`, `arbHostile`. 100 runs. Include the empty-list and `compose`-of-valid-recipe cases.
  - Check: passes. If it finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
  - _Requirements: 5.6, 5.11, 5.12, 5.13, 5.14, 5.16_
- [x] 4.7 Add the JSON Schema export
  - Owns `packages/schema`. Add a build script that writes `src/generated/json-schema.json` (the recipe and the op list, from the Zod schemas with `io: "input"`, sorted keys, 2-space indent, LF, one trailing newline, `$schema` named). `src/json-schema.ts` exports the data read from that file and never calls Zod's export. Add the `build:json-schema` script. If the script needs a new dependency, stop and ask.
  - Unit tests: the in-memory output equals the file byte for byte, and a missing or different file fails with a message naming it; two generations are byte-identical; a Zod schema with a construct the export cannot represent makes the script fail naming its path and leaves the file unchanged (test with a throwaway schema); every object in both documents disallows extra properties.
  - Check: `pnpm --filter @retrogenie/schema test` passes and the generated file is committed.
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

### 5. The Arcade engine
- [x] 5.1 Build the engine foundation: asset converter, `compileRecipe`, game state, `createGame`, and the hash
  - Owns `packages/engines`. Add `src/assets.ts` (`convertAssets`), `src/compile.ts` (`compileRecipe` into an immutable `CompiledGame`), `src/state.ts` (`GameState`, `createGame`, `hashGameState`), and in `src/index.ts` the named exports, `simulation`, and the `rngNext` re-export. `stepGame` is the input phase only (reduce the mask, advance counters and frames) and `renderGame` returns a blank framebuffer; later tasks complete them.
  - Unit tests: tile conversion equals `packTile` and `unpackTile` gives back the shades; sounds deep-equal the recipe's; seed reduction (`createGame(r, -1)` hashes equal `createGame(r, 4294967295)`, NaN and Infinity equal 0); state survives `structuredClone` with equal hash; no function modifies its arguments; the flag table is sorted by name; hash ignores `audio` and `audioQueue`; `rngNext` is strictly equal to the console's; the typecheck rejects a plain object passed to `createGame` (use `// @ts-expect-error`).
  - Check: `pnpm --filter @retrogenie/engines test` and `typecheck` pass, and `pnpm lint:guard-selftest:engines` passes.
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.12, 7.13_
- [x] 5.2 Build the frame loop, the rule interpreter, counters, flags, and outcomes
  - Owns `packages/engines`. In `src/step.ts` the nine phases in order; in `src/rules.ts` triggers (`game_start`, `button_pressed`, `timer`, `counter_reached`, `all_collected`, `health_zero`; `touch`, `area_entered`, and `entity_destroyed` get their events in 5.4), conditions, the action queue, and every action except those that need entities (`spawn`, `destroy`, `set_velocity`, `teleport` apply in 5.4); counters and flags; win and lose goals and actions; `change_level`; the inventory and `has_item`; the frozen state after an outcome.
  - Unit tests with small hand-built recipes: phase order; rules see the frame-start state (an action's effect appears next frame); rising edges only; once-per-level triggers fire once and rearm on level change; a false condition uses the firing; counters clamp to 0 and `max`; goals in order and the first wins; a `win` action beats goals; every later step after an outcome returns an equal state; `change_level` keeps counters, flags, inventory, health, abilities, and gravity; only the first `change_level` applies.
  - Check: `pnpm --filter @retrogenie/engines test` and `typecheck` pass.
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.6, 8.7, 8.8, 8.11, 8.12, 11.1, 11.3, 11.4, 11.5, 11.6, 11.7_
- [x] 5.3 Build player control and abilities
  - Owns `packages/engines`. In `src/player.ts` and the shared part of `src/collide.ts` (solid grids, swept axis moves, level edges, wrap, pit): `platform`, `auto_run`, `flap`, and `four_way`; `jump`, `double_jump`, `dash`, `phase`, `shoot` (spawns through the spawn queue); `toggle_ability` and `set_gravity` from the next frame; facing; the engine constants from the design.
  - Unit tests per control style and ability with hand-built recipes: the exact positions after N frames for each control; grounded, jump, and double jump once; dash lasts `dashFrames` and then cools down; `phase` passes a solid tile and a wall entity but not the level edge; `shoot` spawns a projectile ahead of the player at `projectileSpeed`; a one-tile wall is never skipped at the largest speed; the pit sets health to 0 with gravity above 0 and no wrap; wrap moves the player across the edge.
  - Check: `pnpm --filter @retrogenie/engines test` and `typecheck` pass.
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10_
- [x] 5.4 Build entity behaviors, roles, collision, and spawners
  - Owns `packages/engines`. In `src/entities.ts`: the eight behaviors, entity gravity, blockers and `ghost`, removal outside the level and wrap. In `src/collide.ts`: overlap, pair order, and the events for `touch`, `area_entered`, `entity_destroyed`, and contact with a flush solid entity. In `src/rules.ts`: the built-in role reactions before the recipe rules, the entity actions (`spawn`, `destroy`, `set_velocity`, `teleport`), the `touch`, `area_entered`, and `entity_destroyed` triggers, and the spawner tick.
  - Unit tests: each behavior with exact positions (drift, patrol with and without `ledgeTurn`, wander with a fixed seed, seek and flee choosing the nearest target and the lowest index on a tie, bounce, shoot, lifetime); gravity flag limits seek to x; hazard damage once per hurt window; a coin adds its reward to its counter; item and key go to the inventory and a full inventory leaves them; a player projectile lowers a hazard's health and removes it at 0; an entity projectile hurts the player; spawner timing with `startFrames`, `everyFrames`, `maxAlive`, and `spreadX` (no PRNG draw when 0); spawn past `liveEntitiesMax` is skipped; spawn indices only increase.
  - Check: `pnpm --filter @retrogenie/engines test` and `typecheck` pass.
  - _Requirements: 8.5, 8.9, 8.10, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 11.2_
- [x] 5.5 Build the scene, the HUD, and the audio output
  - Owns `packages/engines`. In `src/scene.ts`: `renderGame(state, target?)` building the console scene (background from the level, the player then entities by spawn index with the sprite limits, art frame animation, flip, hurt blink), scroll and screen shake, the HUD rows and `show_text`, and the audio commands through `audioStep` in `stepGame`. Complete `stepGame` and `renderGame` for the `simulation` object.
  - Unit tests: the first frame of a hand-built recipe renders the expected shades at known pixels; the scroll follows the player and stays inside the level; a level that fits the screen does not scroll; the HUD shows the first counter and health on row 0 and the second counter on row 1; `show_text` fills the bottom rows and cuts at 20 characters; text with braces or a leading slash draws literally; `renderGame(state, target)` equals `renderGame(state)` and returns `target`; a `play_sound` for a slot not in the bank returns no audio event; two states that differ only in audio render equally and step to equal non-audio fields.
  - Check: `pnpm --filter @retrogenie/engines test` and `typecheck` pass.
  - _Requirements: 3.10, 7.1, 7.7, 12.1, 12.2, 12.3, 12.4, 12.5_
- [x] 5.6 Write property test GS-P4: the same recipe, seed, and inputs always give the same game
  - File `packages/engines/src/determinism.prop.test.ts`. Test name starts `GS-P4`. Generators: `arbRecipe`, `fc.integer`, `arbButtonLog` (0 to 600 frames). 50 runs. Two runs hash equal on every frame; a run resumed from a `structuredClone` snapshot at a random frame continues with equal hashes.
  - Check: passes.
  - _Requirements: 7.3, 7.7, 7.9_
- [ ] 5.7 Write property test GS-P5: the engine never breaks
  - File `packages/engines/src/bounds.prop.test.ts`. Test name starts `GS-P5`. Generators: `arbRecipe`, `arbButtonLog`. 50 runs. Every frame finishes without a throw and the state stays inside the bounds of R7.10; `checkSimulationContract` reports no violation.
  - Check: passes. If it finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
  - _Requirements: 7.10, 7.11, 8.12, 11.4_
- [ ] 5.8 Write property test GS-P6: rule order never changes which rules fire
  - File `packages/engines/src/rules.prop.test.ts`. Test name starts `GS-P6`. Generators: `arbRecipe` restricted to commuting actions (`add_counter` with non-negative amounts, `set_flag` with value true, `play_sound`), `fc.shuffledSubarray` of the rules, `arbButtonLog`. 50 runs. The set of rule ids that fire is equal every frame, and counters and flags are equal after every frame.
  - Check: passes.
  - _Requirements: 8.2, 8.3_

### 6. Seeds and wrap-up
- [ ] 6.1 Author the four seed recipes and the health test
  - Owns `templates/` and `tests/`. Write `templates/haunted-forest-runner.json`, `crypt-crawler.json`, `falling-pumpkins.json`, and `cat-pizza-race.json` as in design "Seed recipes", each with a `templateId` equal to its file name, the default palette, and no more than 16 tile assets. Write `tests/seeds.test.ts`: for every `templates/*.json` check valid JSON, `validateRecipe` ok with the stand-in size functions, `templateId` equals the file name, `createGame` boots, 600 frames under three input logs (none, Right held, a fixed pseudo-random log) without a throw, equal hashes on every frame over two runs, and more than one shade in the first rendered frame; a failure names the file. Add one row per seed to `templates/PLAYTESTS.md` with the verdict `pending` and update `templates/README.md`.
  - Check: `pnpm --filter tests test` passes and `pnpm lint` passes. Human play tests stay open.
  - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6_
- [ ] 6.2 Finish the public APIs, the READMEs, and sync `console-spec.md` and `ai-edit-rules.md` with the schema
  - Owns `packages/schema`, `packages/engines`, `.kiro/steering/console-spec.md`, `.kiro/steering/ai-edit-rules.md`, and `docs/kiro/`. This is the last task. Make both `src/index.ts` files lists of named re-exports (no `export *`); add `src/api-surface.test.ts` to each; write both package READMEs (entry points, the one edit path, `validateRecipe` and `applyOps`, `createGame`, determinism rules, test and generator commands). List the goal ids, label style ids, and recipe limits in `console-spec.md` and the matching genie-facing rules in `ai-edit-rules.md`, with every value read from the schema, and extend `vocabulary-sync.test.ts` to compare goal ids, label style ids, and limit names and values. Update the feature coverage table in `docs/kiro/WRITEUP.md` and append one `BUILD_LOG.md` entry for the spec (do not renumber old entries).
  - Check: `pnpm --filter @retrogenie/schema test`, `pnpm --filter @retrogenie/engines test`, `pnpm --filter @retrogenie/console test`, and `pnpm --filter tests test` pass; `pnpm typecheck` and `pnpm lint` pass; `vitest run` output lists GS-P1 to GS-P6.
  - _Requirements: 1.10, 4.18, 14.1_

### 7. Deferred (optional, nothing removed)
Each task below is tagged `[DEFERRED]` and optional. The full text of the first revision's version is in `docs/archive/gs-v1-four-engines/`. To resume one, remove the tag, change `- [ ]*` to `- [ ]`, and drop its row from `docs/deferred.md`.
- [ ]* 7.1 Write the retired schema properties: numbers, ids and text, strict objects, limits inclusive, size gates [DEFERRED]
  - Revision 1 GS-P3, P4, P5, P7, P8. Needs the max-limit recipe builder (7.5).
  - _Requirements: 3.2, 3.4, 3.6, 3.7, 4.3_
- [ ]* 7.2 Write the retired op properties: parser totality, valid lists round trip, add then remove is the identity [DEFERRED]
  - Revision 1 GS-P13, P14, P17. GS-P3 stays live.
  - _Requirements: 5.6, 5.7, 5.10_
- [ ]* 7.3 Write the JSON Schema document tests: vocabulary equality, strictness, local `$ref`s [DEFERRED]
  - Revision 1 task 8.2. Do this before the genie sends the schema to the LLM in structured mode.
  - _Requirements: 6.1_
- [ ]* 7.4 Write the engine-wide retired properties: seed reduction, clone stability, mask reduction, audio independence, once-per-level triggers [DEFERRED]
  - Revision 1 GS-P18 to P23, P27, P28, P29, P30. GS-P4 and GS-P5 stay live.
  - _Requirements: 7.3, 7.4, 7.5, 7.7, 8.6, 8.7_
- [ ]* 7.5 Add the max-limit and worst-case recipe builders and the size measurement [DEFERRED]
  - Revision 1 tasks 5.4, 5.5 and requirement 3.6. Waits for spec CF's size functions.
  - _Requirements: 4.16_
- [ ]* 7.6 Add golden hashes, win and lose logs, and the update script [DEFERRED]
  - Revision 1 requirement R20 and tasks 13.x. Needs a stable engine; resume after the seeds are play-tested.
  - _Requirements: 13.3_
- [ ]* 7.7 Add schema migrations and engine version pinning [DEFERRED]
  - Revision 1 requirement R8.3 to R8.13 and decision D-36. Needed the first time `SCHEMA_VERSION` or an engine behavior changes after a cartridge has been shared.
  - _Requirements: 4.17_
- [ ]* 7.8 Add the template catalog builder, canonical string, and content hash [DEFERRED]
  - Revision 1 requirement R19 and decision D-65. Needed when the API must detect a client with a different seed set.
  - _Requirements: 13.1_
- [ ]* 7.9 Author the other six seed recipes and run the human play tests [DEFERRED]
  - Revision 1 decision D-58 (ten templates). Human play tests are human tasks.
  - _Requirements: 13.1, 13.6_
- [ ]* 7.10 Build the battle engine, its turn API, and the battle properties [DEFERRED]
  - Revision 1 requirement R17, decisions D-55 and D-68, and properties GS-P35 to P38. Resume together with spec LC (`docs/deferred.md`, "Link Cable"). Adds an engine row to `SUPPORT_MATRIX`, `turn_start` to the triggers, and the battle config to the recipe.
  - _Requirements: 1.5_
- [ ]* 7.11 Build separate platformer, top-down, and catcher-runner engines [DEFERRED]
  - Revision 1 requirements R14 to R16 and properties GS-P31 to P34. Only if a play pattern cannot be composed from Arcade behaviors. Each is an extra engine row.
  - _Requirements: 1.5_
- [ ]* 7.12 Add the manual performance script [DEFERRED]
  - Revision 1 requirement R23 and task 15.4.
  - _Requirements: 7.10_

## Notes

How to work these tasks:
- Do them in order. Each task ends with a check you can run.
- Tests run once, headless in Node, with `vitest run` per package: `pnpm --filter @retrogenie/schema test`, `pnpm --filter @retrogenie/engines test`, `pnpm --filter tests test`. Never use watch mode.
- Commands that take more than 3 seconds go through background processes (`shell-command-usage.md`).
- Commit after each task with Conventional Commits, for example `feat(schema): add the recipe schema`, and put `Spec: game-schema-and-template-system, task N.M` in the commit body.
- A property test task is done when the test passes. If it finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
- Property tests carry the comment `Feature: game-schema-and-template-system, Property <n>: <statement>`, and the test name starts with the `GS-P<n>` ID.
- A task changes only the package or folder it names. If another package needs a change, stop and ask (`model-routing.md`).
- Tasks marked `*` are optional. Tasks tagged `[DEFERRED]` are postponed by the credit plan or the pivot; an agent can do them.
- A new engine, trigger, action, condition, entity kind, ability, behavior, role, or limit starts as a change to this spec (spec-conventions.md change control). If a wish evaluation (spec AI) shows the vocabulary is too small, change requirements, design, `console-spec.md`, `ai-edit-rules.md`, and the schema together.

## Task Dependency Graph

All tasks run one after another in the order of the file, because each task builds on the code and tests before it. A property task comes right after the code it covers.

```json
{
  "waves": [
    {"id": 1, "tasks": ["1.1"]},
    {"id": 2, "tasks": ["1.2"]},
    {"id": 3, "tasks": ["1.3"]},
    {"id": 4, "tasks": ["1.4"]},
    {"id": 5, "tasks": ["2.1"]},
    {"id": 6, "tasks": ["2.2"]},
    {"id": 7, "tasks": ["2.3"]},
    {"id": 8, "tasks": ["2.4"]},
    {"id": 9, "tasks": ["3.1"]},
    {"id": 10, "tasks": ["3.2"]},
    {"id": 11, "tasks": ["4.1"]},
    {"id": 12, "tasks": ["4.2"]},
    {"id": 13, "tasks": ["4.3"]},
    {"id": 14, "tasks": ["4.4"]},
    {"id": 15, "tasks": ["4.5"]},
    {"id": 16, "tasks": ["4.6"]},
    {"id": 17, "tasks": ["4.7"]},
    {"id": 18, "tasks": ["5.1"]},
    {"id": 19, "tasks": ["5.2"]},
    {"id": 20, "tasks": ["5.3"]},
    {"id": 21, "tasks": ["5.4"]},
    {"id": 22, "tasks": ["5.5"]},
    {"id": 23, "tasks": ["5.6"]},
    {"id": 24, "tasks": ["5.7"]},
    {"id": 25, "tasks": ["5.8"]},
    {"id": 26, "tasks": ["6.1"]},
    {"id": 27, "tasks": ["6.2"]}
  ]
}
```
