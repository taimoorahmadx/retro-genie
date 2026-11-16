# Implementation Plan: Game Schema and Template System

**Spec:** game-schema-and-template-system (GS).

## Overview

**Status:** approved, 2026-11-15. Requirements, design, and decisions D-59 to D-70 are approved. Ready to start at task 1.1.

This plan builds `packages/schema`, `packages/engines`, `templates/`, and the template health suite in `tests/`, covering requirements R1 to R23. The groups run in this order: package scaffolds and the determinism guard; vocabulary, limits, error codes, primitives, and canonical JSON; the Zod recipe schema, versions, and catalog types; the validator; the shared schema generators; the schema property tests; edit ops and `applyOps`; JSON Schema export; the engine core; the four engines; the engine-wide property tests; the template catalog builder; the health suite tooling; the four starter templates; and wrap-up.

All 42 correctness properties GS-P1 to GS-P42 are in scope, and each has its own task named `Write property test GS-P<n>: ...`. The batches B1 to B9 (D-70) only decide which test file a property goes in. Property tasks sit right after the code they cover, so a failing property stops the groups after it. Where a property needs the finished engines (the engine-wide properties in group 11), it comes after group 10.

**Scope notes:**
- **Deferred:** the max-limit size measurement (3.6) waits for spec CF. Task 5.4 adds it as an `it.skip` with a reason. Until CF ships, tests and hosts pass the stand-in size functions (7.16).
- **Deferred (credit plan, 2026-11-16):** 42 tasks are tagged `[DEFERRED]` and marked optional (`- [ ]*`). Nothing is dropped: the full list, the reason, and how to resume each one is in `docs/deferred.md`. Live work: 68 tasks, with 6 showcase property tasks (GS-P1, P2, P15, P16, P24, P38) and all four engines and starter templates. Batches skip `[DEFERRED]` tasks unless the human says "include deferred". Deferred tasks that later live tasks might lean on (5.4 and 5.5 generators, 9.2 asset conversion test) are named in the ledger. If a live task needs one of them, the implementer stops and asks.
- **Human work:** the play tests (21.4, 21.7) are never automated. They are the optional tasks "Human play test: <template>" in group 14. Golden hashes change only when a person runs `pnpm golden:update` (20.8); template tasks tell the agent to run it because the human asked for that task.
- **Last task:** task 15.5 changes `.kiro/steering/console-spec.md` and `.kiro/steering/ai-edit-rules.md` together with the schema vocabulary test (R1.11 and the change control in spec-conventions.md), so it runs last.
- **Property test files:** B1 `packages/schema/src/recipe.prop.test.ts`; B2 `packages/schema/src/validate.prop.test.ts`; B3 `packages/schema/src/ops.prop.test.ts`; B4 `packages/engines/src/engine-core.prop.test.ts` (P18 to P23), `determinism.prop.test.ts` (P24, P25), and `engine-bounds.prop.test.ts` (P29, P30), the file split that the design allows; B5 `packages/engines/src/triggers.prop.test.ts`; B6 `packages/engines/src/movement.prop.test.ts`; B7 `packages/engines/src/battle.prop.test.ts`; B8 `packages/schema/src/catalog.prop.test.ts` and `packages/engines/src/assets-convert.prop.test.ts`; B9 `packages/schema/src/testing/generators.prop.test.ts`.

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

### 2. Schema foundations: vocabulary, limits, errors, primitives, canonical JSON

- [x] 2.1 Add the vocabulary and the support matrix
  - Owns `packages/schema`. In `src/vocabulary.ts` (the `./vocabulary` entry, no Zod import): the frozen lists `ENGINE_IDS`, `ABILITIES`, `ENTITY_KINDS`, `TRIGGERS`, `CONDITIONS`, `ACTIONS`, `WIN_GOALS`, `LOSE_GOALS`, `LABEL_STYLE_IDS` (D-63), `PALETTE_IDS` and `SFX_PRESET_IDS` (read from the console's exported `PALETTES` and `SFX_PRESETS`, constants only), the derived id types, a `deepFreeze` helper, and `SUPPORT_MATRIX` exactly as the table in design "Vocabulary and support matrix". Re-export the vocabulary from `src/index.ts`. 
  - Unit test `vocabulary.test.ts`: list contents and order, no duplicates, writes throw in strict mode on lists and on the matrix two levels deep, one matrix entry per engine, every matrix id is in its list, every vocabulary id appears under at least one engine, and the battle entry accepts no goals and no `win` or `lose` action.
  - Check: test passes.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.9, 1.10_

- [-] 2.2 Add the vocabulary sync test against `console-spec.md`
  - Owns `packages/schema`. Write `src/vocabulary-sync.test.ts` in the style of `packages/console/src/limits-sync.test.ts`. It reads `.kiro/steering/console-spec.md` by a path relative to the package, parses the engine table, the abilities and entity kinds lines, the trigger table, the condition line, and the action table, and compares ids and order with the schema lists. It also compares the number of win and lose goal ids with the number of win and lose conditions in the file. Each failure message names the list or engine and the id.
  - Add a self-check: a copy of the parsed data with one id removed, one added, and two swapped makes the comparison function report an error (test the comparison function, not the file).
  - Check: test passes.
  - _Requirements: 1.7, 1.8_

- [ ] 2.3 Add `SCHEMA_LIMITS`, the fixed-point ranges, and the limit codes
  - Owns `packages/schema`. In `src/limits.ts`: frozen `SCHEMA_LIMITS` with every R3 value (including `goalsMax`, `screenShakeFramesMax`, `cartridgeDecompressedMax`, `cartridgeCompressedMax`), `FX_RANGES` (the Q23.8 named ranges in design "Limits, ranges, and caps"), `CAPS`, and `LIMIT_CODES` generated from the names in `SCHEMA_LIMITS` plus the console limits the schema enforces (one `limit_<snake_name>` code each). Read console limits from `LIMITS`; do not copy them.
  - Unit test `limits.test.ts`: every value against the R3 table, writes throw, `placementsPerLevelMax === liveEntitiesMax`, every limit name has a code, the fixed-point ranges match the design table.
  - Check: test passes.
  - _Requirements: 3.1, 3.7, 4.3_

- [ ] 2.4 Add the error codes and the `EditError` type
  - Owns `packages/schema`. In `src/errors.ts`: `ERROR_CODES` (the closed groups from design "Error codes", including the generated `limit_*` codes), the `ErrorCode` union, `EditError` (`code`, `path`, optional `op`), the result types built on the console `Result`, `capErrors` (cuts a list at 64 entries and appends `more_errors`), and `mapIssue` (Zod issue to code, reading the code from `issue.message`, `unrecognized_keys` to one `unknown_key` per key, `invalid_union` to `wrong_type` or `bad_enum`).
  - Unit tests: every code appears once, `capErrors` at 63, 64, 65 entries, `mapIssue` examples including a path that holds only field names, indices, and ids, and no text copied from the input.
  - Check: test passes. This task also settles design open point O-1: write the mapper test against the pinned Zod version first.
  - _Requirements: 5.12, 6.11, 7.13_

- [ ] 2.5 Add the primitive Zod schemas
  - Owns `packages/schema`. In `src/primitives.ts`: `id()`, `templateId()`, `text(max)`, `intIn(min, max)`, `fx(range)`, `tileRow()`, tile coordinate and span helpers. Each carries an `error` function that returns its error code as the message. `text` checks every character against the console `GLYPHS` constant only (no runtime console function).
  - Unit tests `primitives.test.ts`: the examples in 4.1 to 4.9 (fractions, `NaN`, infinities, negative zero, numeric strings, bounds inclusive; ids with double underscores, trailing underscore, uppercase, over length; template ids with hyphens; text with line break, tab, emoji, accented letter, empty string, over length; tile rows that are not 8 digits of 0 to 3) and that accepted values come back unchanged.
  - Check: test passes.
  - _Requirements: 4.1, 4.2, 4.4, 4.5, 4.6, 4.8, 4.9, 4.10_

- [ ] 2.6 Add canonical JSON
  - Owns `packages/schema`. In `src/canonical-json.ts`: `canonicalJson(value)` with keys sorted by UTF-16 code unit order, no whitespace, integers through `String(n)`, strings JSON-escaped, arrays in order. Pure, JSON values only.
  - Unit tests `canonical-json.test.ts`: key order independence on three hand-made objects, nested arrays, escapes, empty object and array, and a frozen known-answer string.
  - Check: test passes.
  - _Requirements: 18.8, 19.2, 19.4_

### 3. Recipe schema, versions, and catalog types

- [ ] 3.1 Add the player and entity definition schemas
  - Owns `packages/schema`. In `src/entities.ts`: the player block (abilities without duplicates, health, size, art slot, `walkSpeed`, `runSpeed`, `jumpStrength`, `flapStrength`, `gravity`), the `EntityDef` discriminated union on `kind` with the per-kind settings table, the `move` enum, and the `Match` and `Selector` unions from design "Selectors and matches". All objects are `z.strictObject`.
  - Unit tests `entities.test.ts`: accept and reject examples per field and per kind (a setting the kind does not define is rejected at that setting's path), and each `Match` and `Selector` variant.
  - Check: test passes.
  - _Requirements: 2.3, 2.4, 2.19, 4.1_

- [ ] 3.2 Add the rule, trigger, condition, action, and goal schemas
  - Owns `packages/schema`. In `src/rules.ts`: the ten trigger variants, the nullable condition (`flag_is`, `has_item`), the sixteen action variants (including `spawn.spreadX` and `screen_shake.frames`), the win and lose goal variants, and `Rule` with 1 to `actionsPerRuleMax` actions. Durations are frames only.
  - Unit tests `rules.test.ts`: one accept and one reject example per variant, and that a rule without its `condition` key is rejected as `missing_key`.
  - Check: test passes.
  - _Requirements: 2.5, 2.6, 2.19, 5.4_

- [ ] 3.3 Add the asset, art slot, and audio slot schemas
  - Owns `packages/schema`. In `src/assets.ts`: the tile asset (8 digit-string rows), the `sfx` asset and the `music` asset in the console `Sfx` and `MusicPattern` shapes (instrument wave of exactly 32 integers 0 to 15), `ArtSlot` (1 to `artFramesMax` frames of 1 or 4 tile ids, equal across frames), and `AudioSlot` (`{ id, asset, preset }`, both keys present).
  - Unit tests `assets.test.ts`: values at each `LIMITS` bound accepted and one step outside rejected (2.15), a type-level check that parsed sounds are assignable to the console `Sfx` and `MusicPattern` types, mixed frame sizes rejected, and the audio slot both-or-neither case is left to the semantic stage (it parses here).
  - Check: test passes.
  - _Requirements: 2.8, 2.9, 2.10, 2.15_

- [ ] 3.4 Add the level, skin, and battle config schemas
  - Owns `packages/schema`. In `src/levels.ts` and `src/battle.ts`: `Level` (id, width, height, legend, string rows, solid tile ids, start, areas, placements), the skin (`palette` from `PALETTE_IDS`, `labelStyle` from `LABEL_STYLE_IDS`, no default), and `BattleConfig` (two fighters, 1 to `movesPerFighterMax` moves, each with 1 to `actionsPerRuleMax` actions and a `self` or `other` target).
  - Unit tests `levels.test.ts` and `battle.test.ts`: accept and reject examples per field, and a skin without a palette is rejected as `missing_key`.
  - Check: tests pass.
  - _Requirements: 2.7, 2.11, 2.13, 2.19_

- [ ] 3.5 Assemble `recipeSchema(limits)` and the recipe types
  - Owns `packages/schema`. In `src/recipe.ts`: `recipeSchema(limits)` with the top-level fields from design "Recipe shape" (collections with their count limits, `startingItems`, optional `battle`), the `Recipe` type (equal for `z.input` and `z.output`), and the branded `ValidRecipe` type declaration (the brand is a type only; no value that casts to it is exported).
  - Unit tests `recipe.test.ts`: a hand-written minimal valid recipe for each engine parses and comes back deep-equal; every top-level required field, when removed, gives `missing_key` at its path.
  - Check: test passes, `pnpm --filter @retrogenie/schema typecheck` passes.
  - _Requirements: 2.1, 2.2, 2.12, 2.14, 2.16_

- [ ] 3.6 Add versions and migrations
  - Owns `packages/schema`. In `src/versions.ts` and `src/migrations.ts`: `CURRENT_SCHEMA_VERSION` (1), `NEWEST_ENGINE_VERSION` for the four engines (1 each), the `Migration` type, an empty `MIGRATIONS` list, and `runMigrations(recipe, migrations, current)` that applies one migration per version in ascending order on a clone and fails with `migration_failed` on a throw or a bad output.
  - Unit tests `migrations.test.ts`: a fixture list of two migrations (1 to 2, 2 to 3) migrates a version 1 object to version 3 in order, the input is unchanged, and a throwing migration gives `migration_failed`.
  - Check: test passes.
  - _Requirements: 8.1, 8.3, 8.4, 8.5, 8.6, 8.12_

- [ ] 3.7 Add the edit context type and the stand-in size functions
  - Owns `packages/schema`. In `src/context.ts`: `SizeFns`, `EditContext` (all three members required), and `SchemaLimits`. In `src/stand-in-sizes.ts` (the `./stand-in` entry): `decompressedSize` (length of `canonicalJson`) and `encodedSize` (`ceil(decompressedSize / 3)`), with a comment that this is an estimate until spec CF ships.
  - Unit tests: `@ts-expect-error` for an `EditContext` missing each member, and the stand-in functions on two hand-made recipes.
  - Check: test passes, typecheck passes.
  - _Requirements: 7.9, 7.16_

- [ ] 3.8 Add the template and catalog types
  - Owns `packages/schema`. In `src/catalog.ts` (types and the Zod schema for `TemplateFile` only; the builder comes in task 12.1): `TemplateMeta` (id, title, description, engine, author, `created` with a hand-written real-calendar-date check including leap years), `TemplateFile` (strict, exactly `meta` and `recipe`), `Template`, `TemplateCatalog` (`templates`, `canonical`), `CatalogEntry`, `CatalogFileError`.
  - Unit tests `catalog-types.test.ts`: meta accept and reject examples (bad date `2026-02-30`, leap day `2028-02-29` accepted, author `robot`, description over length, extra key).
  - Check: test passes.
  - _Requirements: 19.1_

### 4. Validator

- [ ] 4.1 Add the input gates
  - Owns `packages/schema`. In `src/gates.ts`: the JSON purity walk (own data properties only, prototype `Object.prototype` or `null`, no `undefined`, functions, symbols, `BigInt`, holes, cycles; node budget 200,000 and depth 64) and the length gates driven by a table of path patterns and limit names (about 35). The length gate reads `length` first and reads no element of an over-limit array or character of an over-limit string. Unknown keys are reported without descending.
  - Unit tests `gates.test.ts`: poisoned arrays with throwing getters are never touched when over limit, each non-JSON value kind is reported at its path, a getter on `schemaVersion` counts as missing, `__proto__` as an own key is reported, and a cycle is rejected without recursion overflow.
  - Check: test passes.
  - _Requirements: 5.9, 5.13, 5.14_

- [ ] 4.2 Add validation stages 0 and 2 (root, version, shape)
  - Owns `packages/schema`. In `src/validate.ts`: stage 0 (root must be a non-null non-array object; read `schemaVersion` by property descriptor; newer gives exactly one `newer_schema_version`; missing, non-integer, or below 1 gives `bad_schema_version`; older runs the generic JSON walk and `runMigrations`) and stage 2 (`recipeSchema(limits).safeParse`, issues through `mapIssue`, then the `engineVersion` checks `bad_engine_version` and `newer_engine_version`). Export an internal `runStages` helper; the public function comes in task 4.5.
  - Unit tests `validate-shape.test.ts`: one example per error code of these stages with its exact path, version precedence (newer schema version wins over a newer engine version), and valid recipes pass unchanged.
  - Check: test passes.
  - _Requirements: 5.1, 5.2, 5.4, 8.2, 8.3, 8.7, 8.11, 8.13_

- [ ] 4.3 Add the semantic stage, part 1 (ids, vocabulary, references)
  - Owns `packages/schema`. In `src/semantic.ts`: duplicate ids per array (path of the later entry), the reserved id `player`, the `battle` key present exactly for the `battle` engine, the support matrix on abilities, kinds, triggers, actions, and goals, selector and match rules by engine and context (`fighter` only in battle, `move_target` only in battle moves), the Start button rule, and every reference check with kind checks (art slots, audio slots, assets, definitions, levels, areas, starting items, placements, presets).
  - Unit tests `semantic-refs.test.ts`: one example per error code with its exact path, including a starting item whose kind is not `item` or `key` and an art slot that names a sound asset.
  - Check: test passes.
  - _Requirements: 5.5, 5.6, 5.7, 5.8, 2.14, 2.16_

- [ ] 4.4 Add the semantic stage, part 2 (levels, art, audio, counts, goals)
  - Owns `packages/schema`. Extend `src/semantic.ts` (in a later wave than 4.3): art slot frame size against sprite size, audio slot exactly-one-source, tile maps (row count, row length, legend characters, legend and solid tiles are tile assets), positions and area rectangles inside the level, battle placements empty, whole-recipe counts (distinct flags, tile bank, sound effects counted as assets plus distinct named presets, music patterns, level cells total), and the win and lose path check (not for `battle`).
  - Unit tests `semantic-levels.test.ts`: one example per code with its exact path (`["levels", id, "rows", row, column]` for a bad cell), counts exactly at a limit accepted and one over rejected with the right `limit_*` code, and a battle recipe without goals accepted.
  - Check: test passes.
  - _Requirements: 2.10, 2.17, 3.3, 3.4, 3.5, 5.9, 5.10, 5.11, 5.15_

- [ ] 4.5 Add the size stage and the public `validateRecipe`
  - Owns `packages/schema`. In `src/validate.ts`: stage 4 (call `decompressedSize` then `encodedSize` inside `try`, only when stages 0 to 3 found nothing; a throw or a non-integer or negative result is `size_function_failed`; over a cap is `decompressed_too_large` or `encoded_too_large`; a size exactly at a cap passes), the stage runner that returns the first failing stage's list through `capErrors`, and `validateRecipe(input, ctx)` as the only function that brands a `ValidRecipe`. Export `validateRecipe`, types, `SCHEMA_LIMITS`, the vocabulary, and `canonicalJson` from `src/index.ts`; export no cast helper.
  - Unit tests `validate.test.ts`: a valid recipe returns a deep-equal value that shares no object with the input, the input is not modified or frozen, the size functions are not called when an earlier stage fails, caps at exactly the limit pass, a source test that `src/index.ts` exports no name that casts to `ValidRecipe`, and the same input gives equal error lists twice.
  - Check: test passes, typecheck passes.
  - _Requirements: 5.1, 5.2, 5.12, 5.16, 7.8, 7.15, 10.11_

### 5. Schema test generators

- [ ] 5.1 Add the base generators in `@retrogenie/schema/testing`
  - Owns `packages/schema`. In `src/testing/arb-basic.ts`, exported from `src/testing/index.ts`: `arbJson`, `arbKeyPermutation` (reorders object keys at every level), `arbHostile` (JSON-like values with injected prototype tricks, getters, functions, symbols, `BigInt`, holes, cycles, huge arrays, `__proto__` keys), `arbBadNumber` (fractions, `NaN`, infinities, `-0`, out of range, numeric strings, booleans, `null`, plus exact bounds), `arbBadVersion`, `arbSizeFns` (below cap, exactly at cap, one over, throws, `NaN`, negative, fractional, non-number), and `poisonArray`. Do not redefine `arbButtons` or `arbButtonLog`.
  - Unit tests `arb-basic.test.ts`: each arbitrary is sampled and checked for its shape, and two runs with the same fast-check seed give identical values.
  - Check: test passes.
  - _Requirements: 22.1, 22.8, 22.9_

- [ ] 5.2 Add the recipe part generators
  - Owns `packages/schema`. In `src/testing/arb-parts.ts`: `arbTileAsset`, `arbSfx`, `arbMusic`, and builders for art slots, entity definitions, rules (only matrix-allowed vocabulary for the engine, references resolved by construction), levels (rows drawn from the legend, placements and areas inside the level), goals, and battle configs. Dependent generation uses `fc.letrec`-style builders so shrinking drops entries without breaking references.
  - Unit tests `arb-parts.test.ts`: each builder output parses with its Zod fragment, over 200 samples per builder.
  - Check: test passes.
  - _Requirements: 2.15, 22.2, 22.9_

- [ ] 5.3 Add `arbRecipe`
  - Owns `packages/schema`. In `src/testing/arb-recipe.ts`: `arbRecipe(engine?, { atLimit? })` composes the part generators bottom-up and passes every value through `validateRecipe` with the stand-in size functions before returning it. With `atLimit: true` or a limit name, a counted collection or string is generated exactly at its limit (tiles and sounds at the console bank limits, level cells summing to `levelCellsTotalMax`).
  - Unit tests `arb-recipe.test.ts`: 100 samples per engine are all accepted by `validateRecipe`, the requested engine is honored, and `atLimit` for three named limits (`rulesMax`, `entityDefsMax`, `titleLengthMax`) hits the limit exactly.
  - Check: test passes.
  - _Requirements: 22.1, 22.2, 22.3, 10.11_

- [ ]* 5.4 Add `maxLimitRecipe`, `worstCaseRecipe`, and the max-limit tests [DEFERRED]
  - Owns `packages/schema`. In `src/testing/max-limit.ts`: `maxLimitRecipe(engine)` and `worstCaseRecipe(engine)`, built with a small local xorshift (no console PRNG import at runtime) and no fast-check, so repeated values do not shrink the compressed size. Each reaches every count limit in R3 and 3.3 that the matrix allows for that engine, with strings of exactly their length limit and level cells summing to exactly `levelCellsTotalMax`.
  - Unit tests `max-limit.test.ts`: `validateRecipe` accepts each engine's max-limit recipe under the stand-in size functions; two calls give deep-equal recipes. Add one `it.skip("3.6 max-limit cartridge size, waits for spec CF encodedSize", ...)` that holds the real measurement as a comment.
  - Check: test passes, with the skip reported.
  - _Requirements: 3.2, 3.6, 23.1_

- [ ]* 5.5 Add the mutation generators [DEFERRED]
  - Owns `packages/schema`. In `src/testing/arb-mutation.ts`: `arbObjectPath`, `arbMutation` (unknown key, removed key, wrong type), `NUMERIC_FIELDS` (generated by walking the Zod schema), `arbOverLimit`, `arbSemanticMutation` (a catalogue where each entry returns the mutated recipe, the expected error code, and the expected path, covering every kind listed in 5.5 to 5.8, 5.10, 5.11, 5.15, 2.10, 2.17 and placements in a battle recipe), `arbBrokenRecipe`, and `arbRecipeAtVersion(v)` (with a fixture migration list for the migration runner).
  - Unit tests `arb-mutation.test.ts`: every catalogue entry, applied to a generated recipe, makes `validateRecipe` reject with exactly its code at its path, over 50 samples each.
  - Check: test passes.
  - _Requirements: 5.4, 5.5, 5.6, 5.7, 5.8, 5.10, 5.11, 5.15_

### 6. Schema property tests, validator

- [ ] 6.1 Write property test GS-P2: valid recipes are accepted unchanged and survive JSON
  - File `packages/schema/src/recipe.prop.test.ts` (B1). Test name starts `GS-P2`. Generators: `arbRecipe(engine?, { atLimit })`, `arbKeyPermutation`. 100 runs. Add the comment `Feature: game-schema-and-template-system, Property 2: ...`.
  - Check: passes.
  - _Requirements: 4.10, 5.2, 5.3, 22.2_

- [ ]* 6.2 Write property test GS-P3: numeric fields accept only in-range integers [DEFERRED]
  - File `packages/schema/src/recipe.prop.test.ts` (B1). Test name starts `GS-P3`. Generators: `arbRecipe`, `fc.constantFrom(NUMERIC_FIELDS)`, `arbBadNumber` plus the exact min and max. 100 runs.
  - Check: passes.
  - _Requirements: 4.1, 4.2_

- [ ]* 6.3 Write property test GS-P4: ids, template ids, and text follow their rules exactly [DEFERRED]
  - File `packages/schema/src/recipe.prop.test.ts` (B1). Test name starts `GS-P4`. Generators: `fc.string` over ASCII, the glyph set, and full Unicode (emoji, accents, line breaks, tabs), lengths around each limit; `arbRecipe`. The oracle is an independent predicate written from 4.4, 4.5, and 4.8. 100 runs.
  - Check: passes.
  - _Requirements: 4.4, 4.5, 4.8, 4.9_

- [ ]* 6.4 Write property test GS-P5: objects are strict [DEFERRED]
  - File `packages/schema/src/recipe.prop.test.ts` (B1). Test name starts `GS-P5`. Generators: `arbRecipe`, `arbObjectPath`, `arbMutation`. 100 runs.
  - Check: passes.
  - _Requirements: 5.4, 2.16_

- [ ] 6.5 Write property test GS-P1: validation is total, pure, deterministic, and its errors are well formed
  - File `packages/schema/src/validate.prop.test.ts` (B2). Test name starts `GS-P1`. Generators: `arbHostile`, `arbRecipe` mutated at a random path. 100 runs.
  - Check: passes.
  - _Requirements: 5.1, 5.12, 5.14_

- [ ]* 6.6 Write property test GS-P6: semantic mutations are rejected with the right code and path [DEFERRED]
  - File `packages/schema/src/validate.prop.test.ts` (B2). Test name starts `GS-P6`. Generators: `arbRecipe`, `arbSemanticMutation`. 100 runs.
  - Check: passes.
  - _Requirements: 5.5, 5.6, 5.7, 5.8, 5.10, 5.11, 5.15, 2.10, 2.17_

- [ ]* 6.7 Write property test GS-P7: limits are inclusive and over-limit data is rejected without being read [DEFERRED]
  - File `packages/schema/src/validate.prop.test.ts` (B2). Test name starts `GS-P7`. Generators: `arbRecipe(engine, { atLimit: limitName })`, `arbOverLimit`, `poisonArray`. 100 runs.
  - Check: passes.
  - _Requirements: 3.4, 5.9, 5.13_

- [ ]* 6.8 Write property test GS-P8: size gates [DEFERRED]
  - File `packages/schema/src/validate.prop.test.ts` (B2). Test name starts `GS-P8`. Generators: `arbRecipe`, `arbSizeFns`, `arbBrokenRecipe`. 100 runs.
  - Check: passes.
  - _Requirements: 5.16, 7.8, 7.15_

- [ ]* 6.9 Write property test GS-P9: version checks [DEFERRED]
  - File `packages/schema/src/validate.prop.test.ts` (B2). Test name starts `GS-P9`. Generators: `arbRecipe`, `arbBadVersion`. 100 runs.
  - Check: passes.
  - _Requirements: 8.2, 8.7, 8.11, 8.13_

- [ ]* 6.10 Write property test GS-P10: migrations are pure [DEFERRED]
  - File `packages/schema/src/validate.prop.test.ts` (B2). Test name starts `GS-P10`. Generators: `arbRecipeAtVersion(v)` with the fixture migration list (the registry is empty at version 1, so the test walks `MIGRATIONS` and the fixture list). 100 runs.
  - Check: passes.
  - _Requirements: 8.3, 8.4, 8.5, 8.12_

### 7. Edit operations

- [ ] 7.1 Add the op path tree
  - Owns `packages/schema`. In `src/ops/path-tree.ts`: `PATH_TREE` with node kinds `field`, `collection`, `indexed`, and leaf, the `settable` and `addable` flags, and the entry schema at each node, exactly as the table in design "Edit operations". Not settable: `schemaVersion`, `engine`, `engineVersion`, `templateId`, every `id`, an entity definition `kind`. Export a `resolvePath(path)` helper that returns the node and the schema for a path, or the error code.
  - Unit tests `path-tree.test.ts`: one example per table row (settable and addable), each non-settable field, an id where an index belongs and the reverse, an index at the collection maximum, a path longer than 12 segments.
  - Check: test passes.
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.9_

- [ ] 7.2 Add the op schemas and `parseOps`
  - Owns `packages/schema`. In `src/ops/op-schemas.ts` and `src/ops/parse-ops.ts`: the four strict op shapes, and `parseOps(input)` that checks the list length against `opsPerEditMax` before reading any element, checks each op by the path tree and the node's schema without the recipe or the catalog, enforces `switch_template` first and unique, never throws, and never modifies its input. Errors carry the op position and a safe path.
  - Unit tests `parse-ops.test.ts`: one example per rejection kind in 6.7 and 6.8 (including an unknown type, `__proto__` key, bad path, non-settable path, wrong segment kind, index out of range, value failing its schema, 65 ops, misplaced and repeated `switch_template`), and the empty list is accepted.
  - Check: test passes.
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.10, 6.11_

- [ ] 7.3 Add `applyOps`
  - Owns `packages/schema`. In `src/ops/apply-ops.ts`: a hand-written `deepCloneJson`, then `applyOps(recipe, ops, ctx)`: `parseOps`, clone, apply in list order (`switch_template` replaces the working recipe with a clone of the catalog recipe; `set` and `remove` resolve ids and fail with `op_unknown_entry`; `add` fails with `op_duplicate_entry`), then `validateRecipe` on the final recipe only. Never mutates the recipe, ops, or context, and returns a recipe that shares nothing with them. Export `applyOps` and `EditResult` from `src/index.ts`.
  - Unit tests `apply-ops.test.ts`: the three worked examples from design (double jump, more coins, camera sprite), `switch_template` with a known and an unknown id (`op_unknown_template` with the op position), an `add` then a `remove` of a referenced entry (dangling reference path listed), a later op that repairs the dangling reference is accepted, a size-cap rejection with injected size functions, and the input recipe deep-equals a copy after every call. Catalog objects in these tests are built by hand from generated recipes.
  - Check: test passes.
  - _Requirements: 6.12, 7.1, 7.2, 7.3, 7.6, 7.10, 7.11, 7.12, 7.14_

- [ ] 7.4 Add the edit op generators
  - Owns `packages/schema`. In `src/testing/arb-ops.ts`: `arbEditOps(recipe, ctx)` (a catalogue of valid-by-construction edits: set an ability list, add a placement, add an entity definition with its art, remove an unreferenced entry, switch template; envelope-only mode for parser tests), `arbMalformedOps(recipe, ctx)` (the six kinds in 22.7), `arbNewEntry(collection)`, and `arbTemplateCatalogStub` (a hand-built catalog object from generated recipes, until the builder exists).
  - Unit tests `arb-ops.test.ts`: samples of each arbitrary check their shape; 100 `arbMalformedOps` lists are all rejected by `applyOps`.
  - Check: test passes.
  - _Requirements: 22.1, 22.4, 22.5, 22.7_

- [ ]* 7.5 Write property test GS-P13: the op parser is total and rejects malformed lists whole [DEFERRED]
  - File `packages/schema/src/ops.prop.test.ts` (B3). Test name starts `GS-P13`. Generators: `arbMalformedOps` (kinds in 22.7), `arbHostile`. 100 runs.
  - Check: passes.
  - _Requirements: 6.6, 6.7, 6.8, 6.11_

- [ ]* 7.6 Write property test GS-P14: valid op lists parse back unchanged [DEFERRED]
  - File `packages/schema/src/ops.prop.test.ts` (B3). Test name starts `GS-P14`. Generators: `arbEditOps` in envelope-only mode, `arbKeyPermutation`. 100 runs.
  - Check: passes.
  - _Requirements: 6.12_

- [ ] 7.7 Write property test GS-P15: `applyOps` is atomic, pure, deterministic, and well formed
  - File `packages/schema/src/ops.prop.test.ts` (B3). Test name starts `GS-P15`. Generators: `arbRecipe`, `arbEditOps`, `arbMalformedOps`, `arbHostile`. 100 runs.
  - Check: passes.
  - _Requirements: 7.1, 7.2, 7.3, 7.5, 7.13, 22.4_

- [ ] 7.8 Write property test GS-P16: accepted edits are valid, and empty edits change nothing
  - File `packages/schema/src/ops.prop.test.ts` (B3). Test name starts `GS-P16`. Generators: `arbRecipe`, `arbEditOps`, `arbBrokenRecipe`. 100 runs.
  - Check: passes.
  - _Requirements: 7.4, 7.6, 7.7_

- [ ]* 7.9 Write property test GS-P17: add then remove is the identity [DEFERRED]
  - File `packages/schema/src/ops.prop.test.ts` (B3). Test name starts `GS-P17`. Generators: `arbRecipe`, `arbNewEntry(collection)`. 100 runs.
  - Check: passes.
  - _Requirements: 6.3, 6.4, 7.14_

- [ ]* 7.10 Write property test GS-P42: generators are valid and reproducible [DEFERRED]
  - File `packages/schema/src/testing/generators.prop.test.ts` (B9). Test name starts `GS-P42`. Properties: `arbRecipe` yields values `validateRecipe` accepts with the requested engine; the same fast-check seed gives identical values; `arbMalformedOps` lists are rejected by `applyOps` with an error code; a module that imports only the schema main entry does not load `fast-check` or the testing entry. Add the separate coverage tests (not properties): over 100 `arbRecipe(atLimit)` recipes each limit in R3 and 3.3 is hit exactly at least once and the test reports which ones; over 1,000 `arbEditOps` lists at least 60% are accepted by `applyOps`; over 1,000 `arbMalformedOps` lists each malformed kind appears at least once.
  - Check: passes.
  - _Requirements: 22.2, 22.3, 22.4, 22.5, 22.6, 22.7, 22.9_

### 8. JSON Schema export

- [ ] 8.1 Generate the JSON Schema documents
  - Owns `packages/schema`. In `src/json-schema.ts`: `buildJsonSchemas()` runs `z.toJSONSchema` with `io: "input"`, `target: "draft-2020-12"`, `reused: "ref"`, and an `unrepresentable` function that throws an error naming the schema path. The edit op document is `{ ops: [...] }` with `add`, `remove`, and `switch_template` typed per addable collection and `set` carrying a generic path array and any JSON value (design decision 18). Add `scripts/gen-json-schema.ts` (writes to a temp name and renames on success; exits non-zero and writes nothing on failure; output is `JSON.stringify(sortKeysDeep(doc), null, 2) + "\n"` with LF endings), the root or package script `gen:json-schema`, the generated `src/generated/recipe.schema.json`, `edit-ops.schema.json`, and `src/generated/index.ts` that re-exports them as data (the `./json-schema` entry, no Zod call).
  - Check: `pnpm gen:json-schema` succeeds and a second run changes no byte.
  - _Requirements: 9.1, 9.2, 9.4, 9.7_

- [ ]* 8.2 Test the JSON Schema documents [DEFERRED]
  - Owns `packages/schema`. In `src/json-schema.test.ts`: staleness (regenerate in memory, compare bytes with the files, fail naming the file), vocabulary and strictness (every enum equals its list, the op type enum is the four, every object has `additionalProperties: false`, every `$ref` starts with `#`), determinism (two runs and one run in a child process are byte-identical), failure on an unrepresentable construct (a fixture schema throws with the schema path and leaves the files unchanged), importing `./json-schema` does not import Zod, and the three examples for 9.8 (an op list `parseOps` accepts that `applyOps` rejects with `unknown_reference`, `unsupported_for_engine`, and `encoded_too_large`).
  - Check: test passes.
  - _Requirements: 9.3, 9.5, 9.6, 9.8_

### 9. Engine core

- [ ] 9.1 Add `compileRecipe` and the asset converter
  - Owns `packages/engines`. In `src/compile.ts` and `src/assets-convert.ts`: `convertAssets(recipe)` returns `{ tileBank, tileIndexById, soundBank, sfxIndexById, musicIndexById }` (each tile packed with console `packTile` at byte `16 * t`; sound bank is the `sfx` assets, then the distinct presets named by audio slots in slot order, then the `music` assets); `compileRecipe(recipe)` returns the immutable `CompiledGame` (resolved rule table, definition table, sorted flag names, level tables with a `solid` `Uint8Array` and precomputed background `cells`, audio slot table, art slot tables, `defHash` from `hashBytes` of the canonical recipe, battle tables). Import the vocabulary through `@retrogenie/schema/vocabulary` and recipe types only.
  - Unit tests `assets-convert.test.ts` and `compile.test.ts`: one hand-written tile whose packed bytes are spelled out, sound bank order with presets, flag names sorted, `defHash` equal for two key permutations of one recipe.
  - Check: tests pass.
  - _Requirements: 2.18, 18.8_

- [ ]* 9.2 Write property test GS-P12: asset conversion matches the console [DEFERRED]
  - File `packages/engines/src/assets-convert.prop.test.ts` (B8). Test name starts `GS-P12`. Generators: `arbRecipe`, `arbTileAsset`, `arbSfx`, `arbMusic` from `@retrogenie/schema/testing`. 100 runs.
  - Check: passes.
  - _Requirements: 2.15, 2.18_

- [ ] 9.3 Add the game state and `createGame`
  - Owns `packages/engines`. In `src/state.ts` (`GameState`, `Entity`, `TriggerMemory`, `BattleState` and `TurnAction` types exactly as in design "Game state" and "Battle") and `src/create.ts`: `createGame(recipe: ValidRecipe, seed)` reduces the seed with `seed >>> 0`, fills the inventory from the starting items, runs the level start (placements become entities in list order, spawn indices, player at the start position, memory armed, level frame 0, no events), and for the battle engine delegates to `createBattle` (added in task 10.8). The state holds only plain data and typed arrays.
  - Unit tests `create.test.ts`: seed examples (`-1`, `NaN`, `Infinity`, `1.9`), starting items in order, placements in list order with ascending spawn indices, `structuredClone` deep-equals the state, `// @ts-expect-error` when a plain object literal or a `JSON.parse` result is passed as the recipe.
  - Check: tests pass.
  - _Requirements: 10.1, 10.2, 10.3, 10.4, 11.5, 12.3, 12.8_

- [ ] 9.4 Add collision and swept movement
  - Owns `packages/engines`. In `src/core/collision.ts`: integer boxes from fixed-point positions (half-open), overlap test, solid tile queries (outside the level is solid on left, right, and top, and on all four sides for `top_down` and `catcher_runner`; the platformer bottom is open), blockers (solid tiles, live `wall` entities, live `door` entities in `top_down`, `ghost` ignores all), the swept axis move (X then Y, nearest blocker edge, flush, zero velocity), player-first pair order with pair keys `(low + 1) * 4096 + (high + 1)`, and `pushing` contacts. Use only the console `fx*` helpers.
  - Unit tests `collision.test.ts`: a blocker one tile thick is not skipped at 8 px per frame, flush stops, a 16 px box, pair order, pair key sorting, a ghost passes through a wall.
  - Check: tests pass.
  - _Requirements: 11.5, 11.11, 14.6, 14.7, 15.2, 15.4, 18.5_

- [ ] 9.5 Add events, triggers, and the rule interpreter
  - Owns `packages/engines`. In `src/core/events.ts`, `src/core/triggers.ts`, `src/core/rules.ts`: event detection (`touch` once per overlap with memory, `health_zero` transition, `area_entered` edge, `entity_destroyed`, `turn_start`), the trigger table from design "Trigger evaluation" with its memory, conditions (`flag_is`, `has_item`), and the rules phase that evaluates every rule once in recipe order against the state at the start of the phase and appends actions to the queue in rule order, event order, then action order. A false condition still uses the firing up.
  - Unit tests `rules.test.ts` and `triggers.test.ts`: one example per trigger (including `button_pressed` on a held button, once-only `timer` and repeating `timer`, `score_reached` when the score is already high, `all_collected` after the kind existed, `touch` pair needing a gap before it refires), a false condition spends an armed rule, rule order does not change which rules fire.
  - Check: tests pass.
  - _Requirements: 11.2, 11.3, 11.4, 11.6, 11.7, 11.8, 11.9, 11.10, 11.11, 11.12, 11.13_

- [ ] 9.6 Add the action executor and the inventory
  - Owns `packages/engines`. In `src/core/actions.ts` and `src/core/inventory.ts`: all sixteen actions with the clamps in 12.1 and the edge rules of D-62 (a `spawn` at `liveEntitiesMax` is skipped, `destroy` of the player does nothing, the first `change_level` wins, the first outcome wins and later ones are ignored); selector resolution (`player`, `event_entity`, definition, `fighter`, `move_target`); `spawn.spreadX` draws `rngInt` only when it is above 0; `play_sound` queues console audio commands through the audio slot table and skips unknown slots; `show_text` stores the text exactly; item and key pickup (full inventory leaves the entity live).
  - Unit tests `actions.test.ts` and `inventory.test.ts`: one example per action, each clamp at both bounds, spawn skipped at 64 entities and the rest of the queue still applied, pickup with a free slot and with a full inventory, unknown audio slot skipped without a command, `show_text` with braces, angle brackets, and a leading slash stays literal.
  - Check: tests pass.
  - _Requirements: 4.7, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.9, 12.12, 12.13, 13.6, 13.7_

- [ ] 9.7 Add the frame orchestrator
  - Owns `packages/engines`. In `src/core/phases.ts`, `src/core/level.ts`, `src/step.ts`: `stepGame(state, buttons)` copies the dynamic state (`cloneDynamic`, `def` shared), reduces the mask with `toSimMask`, and runs the phases in the order of R11.1 (input, player movement, entity movement, collisions, rules, spawn and destroy queues, win and lose checks, level change), then `audioStep` once and clears the audio queue. Engine behavior comes from an `ENGINE_BEHAVIORS` table (`movePlayer`, `moveEntities`, `collide`, `sceneLayout` per engine and version); register only a fixture behavior here and the real ones in group 10. Add level change (placements to entities, player to start, timers restart, events dropped, score and flags and inventory and health kept) and the win and lose goal checks in recipe order.
  - Unit tests `step.test.ts` with a fixture behavior and a phase trace: phases run once each in order, an action's change is first seen by the next frame's rules phase, goals checked after `win` and `lose` actions, `change_level` to the current level, two outcomes in one frame keep the first, the input state is not modified.
  - Check: tests pass.
  - _Requirements: 10.6, 10.7, 11.1, 11.2, 11.3, 12.3, 12.4, 12.5, 12.12, 12.13, 13.6_

- [ ] 9.8 Add the HUD, scene builder, and `renderGame`
  - Owns `packages/engines`. In `src/core/hud.ts`, `src/scene-builder.ts`, `src/render.ts`: the HUD layout table for the three real-time engines (score left and health right on row 0 as decimal digits without leading zeros; `show_text` on rows 15 to 17, cut into lines of 20 characters, at most 3 lines) and the battle layout; scroll clamped to the level and centered on the player (`screen_shake` offsets by plus or minus 2 pixels and is clamped again); sprites ordered player first, then entities by spawn index, off-screen entities skipped, the list cut at `LIMITS.spritesPerScreen`; art frame `floor(frame / 8) % frameCount`; `renderGame(state, target?)` calls console `renderScene` and returns `target` when given.
  - Unit tests `scene-builder.test.ts` and `render.test.ts`: HUD digits, text over 20 characters, scroll on a level smaller than the screen is 0, shake stays inside bounds, 70 entities give at most 40 sprites with the player first, `renderGame` with and without `target` gives equal pixels, and `checkScene` reports no issue other than `sprites_over_line_limit` on hand-made states.
  - Check: tests pass.
  - _Requirements: 10.1, 13.1, 13.2, 13.3, 13.4, 13.5, 13.8_

- [ ] 9.9 Add `hashGameState`, `contentHash`, and the public engine API
  - Owns `packages/engines`. In `src/hash-state.ts`, `src/content-hash.ts`, `src/index.ts`: `hashGameState` builds one integer array in the fixed order in design "Game state hash" (header: `HASH_VERSION`, engine index, engine version, `defHash`; then the real-time fields; audio and audio queue are excluded) and calls console `hashWords(words, 0)`; `contentHash(text)` returns 16 lowercase hex digits from `hashBytes(bytes, 0)` and `hashBytes(bytes, 0x9e3779b9)`, and an `invalid` marker for a non-ASCII string; `src/index.ts` exports `createGame`, `stepGame`, `renderGame`, `hashGameState`, `simulation`, `contentHash`, `ENGINE_BEHAVIORS`, and re-exports `rngNext` from the console as the same function. Named exports only.
  - Unit tests `hash-state.test.ts`, `content-hash.test.ts`, `api.test.ts`: two deep-equal states hash equal, a one-field change changes the hash, audio-only differences do not change it, `contentHash` known answers frozen, `rngNext === rngNext` from the console, `simulation.step === stepGame`, and a source scan that no `export *` is used.
  - Check: tests pass.
  - _Requirements: 10.1, 10.8, 10.9, 19.4_

- [ ] 9.10 Add the engine test helpers
  - Owns `packages/engines`. In `src/testing/index.ts` and its files: `stepWithTrace` (returns the state before the rules phase and the list of rules that fired), `movePlayer` and the phase functions as exported helpers, `probeRecipe(trigger)` (a minimal valid recipe for one trigger type built through `validateRecipe`), `arbSeedNumber` (integers, fractions, negatives, `NaN`, infinities, values above 2^32), `arbMaskNumber`, and `buildLog(arbButtons)`. Do not redefine the console's `arbButtons` or `arbButtonLog`.
  - Unit tests `testing.test.ts`: each helper on a hand-made recipe, `probeRecipe` for every trigger type passes `validateRecipe`.
  - Check: tests pass.
  - _Requirements: 22.8_

### 10. The four engines

- [ ] 10.1 Implement the platformer engine
  - Owns `packages/engines`. In `src/engines/platformer.ts`: grounded test (box shifted one pixel down overlaps a blocker), `vx` from exactly one of Left or Right, jump on newly pressed A with `jump` and grounded, air jump with `double_jump` once per airtime (walking off an edge keeps the air jump), gravity added then clamped, swept move X then Y, a player whose top passes the level bottom gets health 0, `set_gravity` first used on the next frame; entity behavior per kind from the platformer column of the behavior table. Register it in `ENGINE_BEHAVIORS` at version 1.
  - Unit tests `platformer.test.ts`: the jump and double jump examples including A held and walking off an edge, landing and ceiling flush, side wall, pit death, `set_gravity` timing, patrolling enemy reversing at a wall.
  - Check: tests pass.
  - _Requirements: 12.10, 14.1, 14.2, 14.3, 14.4, 14.5, 14.6, 14.7, 14.8_

- [ ]* 10.2 Write property test GS-P31: the platformer never ends a movement phase inside a blocker [DEFERRED]
  - File `packages/engines/src/movement.prop.test.ts` (B6). Test name starts `GS-P31`. Generators: `arbRecipe("platformer")`, states from stepping `arbButtonLog` with `player` speed fields at the range edges. 100 runs.
  - Check: passes.
  - _Requirements: 14.6, 14.7_

- [ ]* 10.3 Write property test GS-P32: the platformer never jumps without the right to [DEFERRED]
  - File `packages/engines/src/movement.prop.test.ts` (B6). Test name starts `GS-P32`. Generators: `arbRecipe("platformer")` with random abilities, `arbButtonLog`. 100 runs.
  - Check: passes.
  - _Requirements: 14.2, 14.3, 14.8_

- [ ] 10.4 Implement the top-down engine
  - Owns `packages/engines`. In `src/engines/top-down.ts`: direction priority Up, Down, Left, Right (one axis per frame), movement only with `walk_4way`, swept move by up to `walkSpeed` in whole fixed-point units flush against blockers (solid tile, `wall`, `door`, level edge), `pushing` contact against a `wall` or `door` counted as touching, a destroyed door stops blocking from the next frame, `toggle_ability` effective the next frame; entity behavior per kind from the top-down column. Register at version 1.
  - Unit tests `top-down.test.ts`: priority with two directions held, flush stop, no movement without `walk_4way`, door opened by a `touch` rule with a key, ghost passes walls.
  - Check: tests pass.
  - _Requirements: 12.10, 15.1, 15.2, 15.3, 15.4, 15.5_

- [ ]* 10.5 Write property test GS-P33: the top-down player never overlaps a blocker and stays inside [DEFERRED]
  - File `packages/engines/src/movement.prop.test.ts` (B6). Test name starts `GS-P33`. Generators: `arbRecipe("top_down")`, `arbU32`, `arbButtonLog`. 100 runs.
  - Check: passes.
  - _Requirements: 15.6, 15.2, 15.1_

- [ ] 10.6 Implement the catcher and runner engine
  - Owns `packages/engines`. In `src/engines/catcher-runner.ts`: `auto_run` moves right by `runSpeed` each frame and stops flush at blockers, `flap` on newly pressed A replaces the vertical velocity, gravity added on non-flap frames and clamped, walking mode with Left or Right alone, player kept inside the level on every side, entity movement by mode velocity (default `fall`), entities wholly outside the level removed in the entity movement phase before collisions (this fires `entity_destroyed` and counts for `all_collected`). Register at version 1.
  - Unit tests `catcher-runner.test.ts`: auto-run into a wall, flap then fall, walking mode ignores Up and Down, an entity leaving the bottom fires `entity_destroyed`, player flush with each edge.
  - Check: tests pass.
  - _Requirements: 12.10, 16.1, 16.2, 16.3, 16.4, 16.5, 16.6_

- [ ]* 10.7 Write property test GS-P34: the catcher player stays inside the level [DEFERRED]
  - File `packages/engines/src/movement.prop.test.ts` (B6). Test name starts `GS-P34`. Generators: `arbRecipe("catcher_runner")`, `arbU32`, `arbButtonLog`. 100 runs.
  - Check: passes.
  - _Requirements: 16.6, 16.4_

- [ ] 10.8 Implement the battle state, `createBattle`, `applyTurn`, and `pushTurn`
  - Owns `packages/engines`. In `src/engines/battle.ts`: `createBattle(recipe, seed, { firstSeat, localSeat, ai })` (and `createGame` for a battle recipe calls it with seat 0 first, local seat 0, AI on), `applyTurn(state, action: unknown)` (pure and total; returns an equal state for a malformed action, wrong seat, move out of range, phase not waiting, or after a result; otherwise runs the move's actions in order through the shared action executor with `move_target` resolved, clamps health, records the result, adds 1 to `turn`, and starts the next turn; when both fighters reach zero the seat that did not act wins), and `pushTurn(state, action)` (inbox).
  - Unit tests `battle-turn.test.ts`: one example per ignored action kind, a move that heals self, a move that knocks out both fighters (the non-acting seat wins), turn count increments by 1, the other seat acts next, the inbox action is applied through `applyTurn`.
  - Check: tests pass.
  - _Requirements: 17.1, 17.5, 17.6, 17.8, 17.9, 17.11, 17.12_

- [ ] 10.9 Implement the battle step, menu, and AI
  - Owns `packages/engines`. Extend `src/engines/battle.ts` (later wave than 10.8) and register battle at version 1: turn start queues one `turn_start` event for the seat to act and the next rules phase fires its rules before the phase becomes waiting; while waiting, the local seat selects a move with a newly pressed D-pad direction (Up, Right, Down, Left select moves 0 to 3; a direction without a move changes nothing) and A makes a turn action only with a selection; the AI seat picks `rngInt(rng, moveCount)` after 30 waiting frames; the inbox is applied first; waiting frames change only presentation fields; `outcome` is derived from `result` for the local seat.
  - Unit tests `battle-step.test.ts`: `turn_start` fires once per turn, A without a selection does nothing, direction mapping, AI picks the same move for the same seed, waiting for 600 frames leaves health, turn, PRNG state, flags, and result unchanged.
  - Check: tests pass.
  - _Requirements: 11.12, 17.2, 17.3, 17.4, 17.6, 17.10_

- [ ] 10.10 Add the battle hash and battle HUD
  - Owns `packages/engines`. Extend `src/hash-state.ts` with the battle branch (logical state only: `rng`, `turn`, `toAct`, `result`, both healths, flags, inventory, `ruleFires`, `armed`; excluded: frame counters, masks, HUD text, shake, outcome, phase, menu selection, AI delay, `localSeat`, inbox) and `src/core/hud.ts` and `src/scene-builder.ts` with the battle layout (opponent name and `HP n` on rows 0 and 1, local fighter on rows 12 and 13, text on rows 14 and 15, move menu on rows 16 and 17 with `>` marking the selection).
  - Unit tests `battle-hash.test.ts` and `battle-render.test.ts`: changing the local seat, the idle frame count, or the menu selection does not change the hash, changing a health or the turn count does, and the battle HUD rows render as the table says.
  - Check: tests pass.
  - _Requirements: 10.8, 13.4, 13.8, 17.13_

- [ ] 10.11 Add the battle generators
  - Owns `packages/engines`. In `src/testing/arb-battle.ts`, exported from the testing entry: `arbSeat`, `arbTurnAction` (valid and garbage), `arbLegalTurnLog` (plays random legal moves from a created battle and returns the log), and a helper `runTurnLog(recipe, seed, firstSeat, localSeat, log, idleFramesBetween)`.
  - Unit tests `arb-battle.test.ts`: every `arbLegalTurnLog` entry is accepted by `applyTurn` (the state changes), and `arbTurnAction` yields both valid and ignored actions over 200 samples.
  - Check: tests pass.
  - _Requirements: 17.5, 17.9, 17.13_

- [ ]* 10.12 Write property test GS-P35: `applyTurn` is pure and total [DEFERRED]
  - File `packages/engines/src/battle.prop.test.ts` (B7). Test name starts `GS-P35`. Generators: `arbRecipe("battle")`, `arbU32`, `arbTurnAction`, `arbHostile`. 100 runs.
  - Check: passes.
  - _Requirements: 17.5, 17.6, 17.4_

- [ ]* 10.13 Write property test GS-P36: invalid turns change nothing [DEFERRED]
  - File `packages/engines/src/battle.prop.test.ts` (B7). Test name starts `GS-P36`. Generators: `arbRecipe("battle")`, `arbTurnAction`, `arbHostile`. 100 runs.
  - Check: passes.
  - _Requirements: 17.9_

- [ ]* 10.14 Write property test GS-P37: waiting changes only presentation [DEFERRED]
  - File `packages/engines/src/battle.prop.test.ts` (B7). Test name starts `GS-P37`. Generators: `arbRecipe("battle")`, `arbU32`, button masks restricted to buttons that do not select and confirm a move. 100 runs.
  - Check: passes.
  - _Requirements: 17.10_

- [ ] 10.15 Write property test GS-P38: both phones reach the same battle state
  - File `packages/engines/src/battle.prop.test.ts` (B7). Test name starts `GS-P38`. Generators: `arbRecipe("battle")`, `arbU32`, `arbSeat`, `arbLegalTurnLog`, `fc.nat` idle frames. 100 runs.
  - Check: passes.
  - _Requirements: 17.7, 17.11, 17.12, 17.13_

- [ ]* 10.16 Add the engine version registry test [DEFERRED]
  - Owns `packages/engines`. In `src/versions.test.ts`: `ENGINE_BEHAVIORS[e].length === NEWEST_ENGINE_VERSION[e]` for every engine, `createGame` accepts every version from 1 to the newest, and the state keeps `def.engineVersion` so step picks behavior without a global. Fix any gap in `ENGINE_BEHAVIORS` found.
  - Check: test passes.
  - _Requirements: 8.8, 8.9, 8.10_

### 11. Engine-wide property tests and determinism checks

- [ ]* 11.1 Write property test GS-P18: the seed is reduced to 32 bits [DEFERRED]
  - File `packages/engines/src/engine-core.prop.test.ts` (B4). Test name starts `GS-P18`. Generators: `arbRecipe(engine)`, `arbSeedNumber`. 100 runs.
  - Check: passes.
  - _Requirements: 10.3_

- [ ]* 11.2 Write property test GS-P19: state is plain data and the hash is stable under cloning [DEFERRED]
  - File `packages/engines/src/engine-core.prop.test.ts` (B4). Test name starts `GS-P19`. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`. 50 runs.
  - Check: passes.
  - _Requirements: 10.4, 10.8, 18.4_

- [ ]* 11.3 Write property test GS-P20: the simulation contract holds [DEFERRED]
  - File `packages/engines/src/engine-core.prop.test.ts` (B4). Test name starts `GS-P20`. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`, `fc.integer({ min: 1, max: 600 })`. Uses `checkSimulationContract` from the console. 50 runs.
  - Check: passes.
  - _Requirements: 10.5, 18.3_

- [ ]* 11.4 Write property test GS-P21: engine functions do not mutate their arguments [DEFERRED]
  - File `packages/engines/src/engine-core.prop.test.ts` (B4). Test name starts `GS-P21`. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`. 50 runs.
  - Check: passes.
  - _Requirements: 10.6_

- [ ]* 11.5 Write property test GS-P22: masks are reduced like the host reduces them [DEFERRED]
  - File `packages/engines/src/engine-core.prop.test.ts` (B4). Test name starts `GS-P22`. Generators: `arbRecipe`, `arbButtonLog`, `arbMaskNumber`. 50 runs.
  - Check: passes.
  - _Requirements: 10.7_

- [ ]* 11.6 Write property test GS-P23: audio never affects the game [DEFERRED]
  - File `packages/engines/src/engine-core.prop.test.ts` (B4). Test name starts `GS-P23`. Generators: `arbRecipe`, `arbButtonLog`. 50 runs.
  - Check: passes.
  - _Requirements: 10.10_

- [ ] 11.7 Write property test GS-P24: same recipe, seed, and log give the same game
  - File `packages/engines/src/determinism.prop.test.ts` (B4). Test name starts `GS-P24`. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`, `arbKeyPermutation`. 50 runs.
  - Check: passes.
  - _Requirements: 18.1, 18.7, 18.8_

- [ ]* 11.8 Write property test GS-P25: resuming from a snapshot gives the same game [DEFERRED]
  - File `packages/engines/src/determinism.prop.test.ts` (B4). Test name starts `GS-P25`. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`, `fc.nat`. 50 runs.
  - Check: passes.
  - _Requirements: 18.2_

- [ ]* 11.9 Write property test GS-P29: state stays inside its bounds [DEFERRED]
  - File `packages/engines/src/engine-bounds.prop.test.ts` (B4). Test name starts `GS-P29`. Generators: `arbRecipe(engine, { atLimit })` with rules that spawn and change health, `arbU32`, `arbButtonLog`. 50 runs.
  - Check: passes.
  - _Requirements: 12.11, 12.5_

- [ ]* 11.10 Write property test GS-P30: scenes are clean [DEFERRED]
  - File `packages/engines/src/engine-bounds.prop.test.ts` (B4). Test name starts `GS-P30`. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`. Uses console `checkScene`. 50 runs.
  - Check: passes.
  - _Requirements: 13.3, 13.2, 13.5_

- [ ]* 11.11 Write property test GS-P26: rules are evaluated against the state at the start of the rules phase [DEFERRED]
  - File `packages/engines/src/triggers.prop.test.ts` (B5). Test name starts `GS-P26`. Generators: `arbRecipe` biased to many rules, `arbU32`, `arbButtonLog`; the oracle reads only the `beforeRules` state from `stepWithTrace`. 50 runs.
  - Check: passes.
  - _Requirements: 11.3_

- [ ]* 11.12 Write property test GS-P27: `button_pressed` fires on rising edges only [DEFERRED]
  - File `packages/engines/src/triggers.prop.test.ts` (B5). Test name starts `GS-P27`. Generators: `probeRecipe(trigger)`, `arbButtonLog`, `fc.constantFrom(buttons)` without Start. Counts are read from `ruleFires`. 100 runs.
  - Check: passes.
  - _Requirements: 11.6_

- [ ]* 11.13 Write property test GS-P28: once-per-level triggers fire at most once per level start [DEFERRED]
  - File `packages/engines/src/triggers.prop.test.ts` (B5). Test name starts `GS-P28`. Generators: `probeRecipe(trigger)` for `game_start`, `score_reached`, `all_collected`, and once `timer`; `arbButtonLog`; `arbU32`. 100 runs.
  - Check: passes.
  - _Requirements: 11.7, 11.9_

- [ ] 11.14 Add the engines determinism scan
  - Owns `packages/engines`. Write `src/determinism-scan.test.ts`: read every non-test file under `src/`, and fail naming the file and line for `Date`, `performance`, `Math.random`, `Math.sin`, `Math.cos`, `Math.pow`, `Math.exp`, `**`, timers, and any `for ... in` or `Object.keys` loop in `core/` and `engines/` (arrays only, in a defined order). The scan skips `src/testing/`.
  - Check: test passes, and `pnpm lint` and `pnpm lint:guard-selftest:engines` pass.
  - _Requirements: 18.5, 18.6, 18.9_

### 12. Template catalog

- [ ] 12.1 Implement `buildCatalog`
  - Owns `packages/schema`. Extend `src/catalog.ts` (the types came in task 3.8): `buildCatalog(entries, { limits, sizeFns })` collects an error for every bad file, sorted by file name, never throws, never reads files, validates each recipe with `validateRecipe`, sorts templates by id in code-unit order, and returns `canonical` (the `canonicalJson` of the sorted `{ meta, recipe }` list). Failure codes per design: `catalog_empty`, `catalog_bad_file_name`, `catalog_bad_shape`, `catalog_id_mismatch`, `catalog_duplicate_id` (every file with that id listed), `catalog_recipe_invalid`, `catalog_engine_mismatch`, `catalog_template_id_mismatch`. Export it and `formatCatalogErrors(errors)` from `src/index.ts`.
  - Unit tests `catalog.test.ts`: one example per failure kind, two bad files are both listed, entries in a different order give the same result, the entries are not modified.
  - Check: test passes.
  - _Requirements: 19.1, 19.2, 19.3, 19.6, 19.8_

- [ ]* 12.2 Add the catalog generators [DEFERRED]
  - Owns `packages/schema`. In `src/testing/arb-catalog.ts`: `arbTemplateFile` (valid file shape with a recipe from `arbRecipe` whose `templateId` matches the meta id), `arbCatalogEntries`, and `arbCatalogChange` (one metadata field, one recipe value, a template added, or a template removed).
  - Unit tests `arb-catalog.test.ts`: 50 samples build into a catalog without error and every change differs from the original.
  - Check: test passes.
  - _Requirements: 19.7, 22.1_

- [ ]* 12.3 Write property test GS-P11: canonical JSON ignores key order [DEFERRED]
  - File `packages/schema/src/catalog.prop.test.ts` (B8). Test name starts `GS-P11`. Generators: `arbJson`, `arbKeyPermutation`. 100 runs.
  - Check: passes.
  - _Requirements: 19.4, 18.8_

- [ ]* 12.4 Write property test GS-P39: the catalog does not depend on order or key order [DEFERRED]
  - File `packages/schema/src/catalog.prop.test.ts` (B8). Test name starts `GS-P39`. Generators: `arbTemplateFile`, `fc.shuffledSubarray`, `arbKeyPermutation`. Compares `canonical` strings only; the `contentHash` comparison lives in `tests/template-health/catalog-hash.test.ts` (task 12.7), because the schema package cannot import engines. 100 runs.
  - Check: passes.
  - _Requirements: 19.4, 19.8_

- [ ]* 12.5 Write property test GS-P40: the catalog builder is total [DEFERRED]
  - File `packages/schema/src/catalog.prop.test.ts` (B8). Test name starts `GS-P40`. Generators: `fc.array(fc.record({ fileName: fc.string(), content: arbJson }))` plus corrupted valid files. 100 runs.
  - Check: passes.
  - _Requirements: 19.6, 19.2, 19.3_

- [ ]* 12.6 Write property test GS-P41: any change to a template changes the catalog hash [DEFERRED]
  - File `packages/schema/src/catalog.prop.test.ts` (B8). Test name starts `GS-P41`. Generators: `arbCatalogEntries`, `arbCatalogChange`. The `canonical` string must differ; the `contentHash` comparison lives in `tests/template-health/catalog-hash.test.ts` (the schema package cannot import engines). 100 runs.
  - Check: passes.
  - _Requirements: 19.7_

- [ ] 12.7 Add the catalog host checks
  - Owns `tests/`. Write `tests/template-health/catalog-hash.test.ts`: `contentHash(catalog.canonical)` equal for shuffled entries and different after one change (hand-made catalogs from `arbTemplateFile`, 50 runs of a plain loop with a fixed seed, not a property); a scan that no file under `packages/` imports from `templates/` (a path-pattern check of imports, string imports, and `import.meta.glob`); and `formatCatalogErrors` lists every bad file with its codes.
  - Check: test passes.
  - _Requirements: 19.4, 19.5, 19.7, 19.9_

### 13. Health suite tooling

- [ ] 13.1 Add the health suite constants, loaders, and scripted log
  - Owns `tests/`. In `tests/template-health/`: `constants.ts` (fixed game seed, fixed log seed), `load-templates.ts` (reads `templates/*.json` with `fs`, builds entries, calls `buildCatalog`), `size-fns.ts` (the one line that picks stand-in or real size functions, with a comment pointing at spec CF), `scripted-log.ts` (`scriptedLog(logSeed, frames)` draws one byte per frame from console `rngNext`, masks with `toSimMask`, holds each mask 1 to 8 frames from the same stream), and `run-length.ts` (`encodeRuns` and `decodeRuns` for `[mask, count]` pairs).
  - Unit tests `scripted-log.test.ts` and `run-length.test.ts`: the scripted log is identical on two calls, never sets Start, has the requested length, and run-length encoding round-trips.
  - Check: tests pass.
  - _Requirements: 20.1, 20.2, 21.5, 21.6_

- [ ] 13.2 Add the health check functions
  - Owns `tests/`. In `tests/template-health/checks.ts`: `checkBoot(template, logName)` (two logs: no-input and scripted; 600 frames of `stepGame`, `renderGame`, `hashGameState`; failures name the template, log, and frame), `checkContract` (console `checkSimulationContract` with `checkpointEvery: 60`), `checkGoldens` (compare frame 0 and every 60th frame to 600; failures name the template, engine version, log, frame, expected, actual; fail when the stored `contentHash` differs from the template's even if hashes match; fail when a template lacks entries for both logs at its own `engineVersion`, or an entry names a missing template or unsupported engine version), `checkOutcomeLog` (a win or lose log reaches its outcome within 7,200 frames), and `checkNoStart`.
  - Unit tests `checks.test.ts` on a fixture template built from `maxLimitRecipe("platformer")` wrapped in a catalog: a passing case, a flipped golden hash, a changed content hash, a missing golden entry, a log that sets Start, a log that never wins.
  - Check: tests pass.
  - _Requirements: 20.2, 20.3, 20.4, 20.5, 20.6, 20.9, 21.5, 21.6_

- [ ] 13.3 Add the golden update and log finder scripts
  - Owns `tests/`. Add `tests/scripts/golden-update.ts` (writes `tests/golden/<template-id>.json` in the format in design "Golden hashes, logs, and the health suite", never run by a test; a person runs it with the `golden:update` script, optionally `--template <id>`), `tests/scripts/find-logs.ts` (runs `tests/scripts/bots/<template-id>.ts`, a function of the visible state that returns a mask, and writes `tests/logs/<id>.win.json` and `.lose.json` with run-length masks, at most 7,200 frames, Start never set), the `golden:update` and `find-logs` scripts in `tests/package.json` and the root `package.json` (`pnpm golden:update`), and the golden and log file types with a validator.
  - Unit tests `golden-format.test.ts`: the validator accepts a well-formed file and rejects a missing checkpoint, an unsorted checkpoint list, and a log with a Start bit. The scripts themselves are exercised by the first template task.
  - Check: test passes, and `pnpm --filter tests typecheck` passes.
  - _Requirements: 20.4, 20.8, 21.5, 21.6_

- [ ] 13.4 Add the template render script
  - Owns `tests/`. Add `tests/scripts/render-template.ts` (arguments: template id, frame number; boots the template with the fixed seed and scripted log, prints the 160 × 144 framebuffer as shade characters like `packages/console/scripts/font-preview.ts`) and a `render-template` script. This is the "render" step of the Template Smith approach (validate, boot, render).
  - Unit test `render-template.test.ts`: the print function on the fixture template returns 144 lines of 160 characters, deterministic across two calls.
  - Check: test passes.
  - _Requirements: 20.2, 21.2_

### 14. Starter templates

Each template task owns `templates/<id>.json` plus that template's files in `tests/` (`tests/golden/<id>.json`, `tests/logs/<id>.win.json`, `tests/logs/<id>.lose.json`, `tests/scripts/bots/<id>.ts`). Follow the Template Smith approach: author the recipe against the content table in design "Content of the four starter templates", validate it through the catalog, boot it, render frames with `render-template` and read them, then record logs and goldens with `find-logs` and `pnpm golden:update --template <id>` (the human asked for this task, so running the update command is intended). Art is original, haunted, spooky-cute, and the player stands out from the background by shade contrast (`art-style.md`). Template metadata: `author` is `kiro`, `created` is the real date.

- [ ] 14.1 Author `haunted-forest-runner` and create the health suite
  - Platformer, palette `graveyard_green`, one scrolling 64 × 18 level `forest`. Add the template (8 coins, 3 patrolling bat enemies, 1 charm item that turns on `double_jump`, win by `collect_all` coin, lose by `health_zero`), its bot, win and lose logs, and goldens. Create `tests/template-health/health.test.ts`: it loads the real catalog through `load-templates.ts`, and for every template in the catalog runs the checks from task 13.2 (catalog build with each bad file named, two 600-frame boots, the contract check, goldens, win and lose logs, no Start in any log or trigger). It also asserts the catalog builder returned ok.
  - Check: `pnpm --filter tests test` passes with this one template in the catalog.
  - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.9, 21.1, 21.2, 21.3, 21.5, 21.6_

- [ ] 14.2 Author `crypt-crawler`
  - Top-down, palette `graveyard_green`, one scrolling 40 × 30 level `crypt`. Add the template (1 key, 1 door over the exit corridor, 2 ghosts that pass through walls, a few walls; a `touch` door rule with `has_item` key; win by `reach_exit` on the stairs area, lose by `health_zero`), its bot, logs, and goldens. The health suite from 14.1 must pass with both templates.
  - Check: `pnpm --filter tests test` passes.
  - _Requirements: 21.1, 21.2, 21.3, 21.5, 21.6, 20.4, 20.9_

- [ ] 14.3 Author `falling-pumpkins`
  - Catcher and runner, palette `graveyard_green`, one single-screen 20 × 18 level `field`, 16 × 16 player with no abilities. Add the template (repeating `timer` rules spawning falling pumpkin coins and falling candle enemies with `spreadX`; a `score_reached` rule sets flag `hard` and a second pair of `timer` rules gated by `flag_is` spawns faster; win by `reach_score` 200, lose by `health_zero`), its bot, logs, and goldens.
  - Check: `pnpm --filter tests test` passes.
  - _Requirements: 21.1, 21.2, 21.3, 21.5, 21.6, 20.4, 20.9_

- [ ] 14.4 Author `ghost-duel`
  - Battle, palette `haunted_purple`, arena level `arena` (20 × 18, no placements), fighters "You" and "Gloom" with 20 health, moves `scare` (other -5), `giggle` (self +4), `haunt` (other -7, self -2), `peek` (other -3, sets a flag), `turn_start` and `health_zero` rules that show text; no goals and no `win` or `lose` action. Add the template, its bot (plays against the AI with the fixed seed, including menu inputs), logs, and goldens.
  - Check: `pnpm --filter tests test` passes.
  - _Requirements: 21.1, 21.2, 21.5, 21.6, 17.11, 20.4, 20.9_

- [ ] 14.5 Add the starter set test
  - Owns `tests/`. Write `tests/template-health/starter-templates.test.ts`: the catalog holds exactly the four starter ids from D-58 (`haunted-forest-runner`, `crypt-crawler`, `falling-pumpkins`, `ghost-duel`) with the engines `platformer`, `top_down`, `catcher_runner`, `battle`, metadata engine equal to recipe engine, every non-battle template passes the win and lose path check (5.11), the result never reads `templates/PLAYTESTS.md`, and a deliberately broken in-memory copy of each template (engine changed, one golden removed) makes the check functions fail naming that template id.
  - Check: test passes.
  - _Requirements: 20.1, 21.1, 21.2, 21.3_

- [ ]* 14.6 Human play test: haunted-forest-runner
  - A human plays it on a phone and adds one row to `templates/PLAYTESTS.md` (date, tester name, verdict `ship`, `fix`, or `cut`, each fun checklist item marked pass or fail, content review mark: original names, art, and sound; no Nintendo lookalikes; spooky-cute with no gore; player contrast). The verdict is `ship` only when the content review passes. Not automated.
  - _Requirements: 21.4, 21.7_

- [ ]* 14.7 Human play test: crypt-crawler
  - Same procedure as 14.6 for `crypt-crawler`. Not automated.
  - _Requirements: 21.4, 21.7_

- [ ]* 14.8 Human play test: falling-pumpkins
  - Same procedure as 14.6 for `falling-pumpkins`. Not automated.
  - _Requirements: 21.4, 21.7_

- [ ]* 14.9 Human play test: ghost-duel
  - Same procedure as 14.6 for `ghost-duel`, including one battle against the AI. Not automated.
  - _Requirements: 21.4, 21.7_

### 15. Wrap-up

- [ ] 15.1 Finish the public APIs and package READMEs
  - Owns `packages/schema` and `packages/engines`. Make both `src/index.ts` files lists of named re-exports (no `export *`) of every public export; read the real export lists from the source files. The schema main entry must not export anything from `testing` or `stand-in`. Write the README of each package: entry points, the one edit path, `validateRecipe` and `applyOps`, `createGame` and the battle API, determinism rules, and the test and generator commands. Add a `src/api-surface.test.ts` in each package that lists the exported names.
  - Check: `pnpm typecheck`, `pnpm lint`, and `pnpm --filter @retrogenie/schema test` and `pnpm --filter @retrogenie/engines test` pass, and `vitest run` output lists all 42 property test IDs from the two packages (the count is checked against design.md).
  - _Requirements: 1.3, 10.1, 10.9, 10.11, 22.6_

- [ ]* 15.2 Check `docs/architecture.md` against the design [DEFERRED]
  - Owns `docs/`. Confirm that the edits listed in design "Architecture changes" are in `docs/architecture.md` (section 5 `applyOps` context sketch, section 8 assets belong to the recipe, section 9 asset table and `ctx` description, section 23 rows 1, 2, 5, 17 closed) and that the README copies of section 5 diagrams still match; fix any difference without changing meaning, and report anything that needs a human decision.
  - Check: `grep` shows each of those edits, and a short list of findings is added to the BUILD_LOG entry for this phase.
  - _Requirements: 10.1_

- [ ] 15.3 Update the Kiro usage write-up
  - Owns `docs/kiro/`. Update the feature coverage table in `docs/kiro/WRITEUP.md` for what spec GS used for the first time or in a new way (42 property tests in B1 to B9, the one-edit-path property tests, the template health suite, goldens). Append one entry to `docs/kiro/BUILD_LOG.md` in the format of `kiro-logging.md`; do not renumber old entries.
  - Check: the file diff shows the table row and the new entry.
  - _Requirements: 20.1_

- [ ]* 15.4 Add the manual performance script
  - Owns `tests/`. Add `tests/perf/measure.ts` (run by hand with `tsx`, never by `vitest`): 60 warm-up and 600 measured frames per engine on `worstCaseRecipe(engine)` with a fixed seed and log, median, 95th percentile, and largest per-frame time; `validateRecipe` 20 times on each max-limit recipe with median and largest; prints machine, Node version, date, and package versions. It reads the clock only here, outside simulation code. Add a `perf` script.
  - Check: `pnpm --filter tests perf` prints the report, and `pnpm lint` passes.
  - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.5_

- [ ] 15.5 Update `console-spec.md`, `ai-edit-rules.md`, and the schema together
  - Owns `.kiro/steering/console-spec.md`, `.kiro/steering/ai-edit-rules.md`, and `packages/schema`. This is the last task. List the win and lose goal ids (`collect_all`, `reach_exit`, `survive`, `reach_score`, `health_zero`, `timer_out`), the label style ids from `LABEL_STYLE_IDS`, and the recipe limits from `SCHEMA_LIMITS` in `console-spec.md`, and the matching genie-facing rules (edit ops, which ids exist, per-engine support from the matrix) in `ai-edit-rules.md`, with every value read from the schema, not from memory. Extend `src/vocabulary-sync.test.ts` so it also compares the goal ids, the label style ids, and the limit names and values against `console-spec.md`, so the file and the schema cannot drift. Keep the body prompt-ready (no dev-only notes outside HTML comments).
  - Check: `pnpm --filter @retrogenie/schema test` passes, `pnpm --filter @retrogenie/console test` still passes (the console limits sync test reads the same file), and `pnpm lint` passes.
  - _Requirements: 1.7, 1.8, 1.11_

## Notes

How to work these tasks:
- Do them in order. Each task ends with a check you can run.
- Tests run once, headless in Node, with `vitest run` per package: `pnpm --filter @retrogenie/schema test`, `pnpm --filter @retrogenie/engines test`, `pnpm --filter tests test`. Never use watch mode.
- Commands that take more than 3 seconds go through background processes (`shell-command-usage.md`).
- Commit after each task with Conventional Commits, for example `feat(schema): add the vocabulary`, and put `Spec: game-schema-and-template-system, task N.M` in the commit body.
- A property test task is done when the test passes. If it finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
- Property tests carry the comment `Feature: game-schema-and-template-system, Property <n>: <statement>`, and the test name starts with the `GS-P<n>` ID.
- A task changes only the package or folder it names. If another package needs a change, stop and ask (`model-routing.md`).
- Tasks marked `*` are optional. The human play tests cannot be done by an agent. Tasks also tagged `[DEFERRED]` are optional by credit plan: an agent can do them, they are only postponed. To resume one, remove the tag, make the checkbox `- [ ]`, and drop its row from `docs/deferred.md`.

## Task Dependency Graph

All tasks run one after another in the order of the file, because each task builds on the code and the tests before it. A property task comes right after the code it covers. The checkpoints between groups are the group's last task passing its check.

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
    {"id": 9, "tasks": ["2.5"]},
    {"id": 10, "tasks": ["2.6"]},
    {"id": 11, "tasks": ["3.1"]},
    {"id": 12, "tasks": ["3.2"]},
    {"id": 13, "tasks": ["3.3"]},
    {"id": 14, "tasks": ["3.4"]},
    {"id": 15, "tasks": ["3.5"]},
    {"id": 16, "tasks": ["3.6"]},
    {"id": 17, "tasks": ["3.7"]},
    {"id": 18, "tasks": ["3.8"]},
    {"id": 19, "tasks": ["4.1"]},
    {"id": 20, "tasks": ["4.2"]},
    {"id": 21, "tasks": ["4.3"]},
    {"id": 22, "tasks": ["4.4"]},
    {"id": 23, "tasks": ["4.5"]},
    {"id": 24, "tasks": ["5.1"]},
    {"id": 25, "tasks": ["5.2"]},
    {"id": 26, "tasks": ["5.3"]},
    {"id": 27, "tasks": ["5.4"]},
    {"id": 28, "tasks": ["5.5"]},
    {"id": 29, "tasks": ["6.1"]},
    {"id": 30, "tasks": ["6.2"]},
    {"id": 31, "tasks": ["6.3"]},
    {"id": 32, "tasks": ["6.4"]},
    {"id": 33, "tasks": ["6.5"]},
    {"id": 34, "tasks": ["6.6"]},
    {"id": 35, "tasks": ["6.7"]},
    {"id": 36, "tasks": ["6.8"]},
    {"id": 37, "tasks": ["6.9"]},
    {"id": 38, "tasks": ["6.10"]},
    {"id": 39, "tasks": ["7.1"]},
    {"id": 40, "tasks": ["7.2"]},
    {"id": 41, "tasks": ["7.3"]},
    {"id": 42, "tasks": ["7.4"]},
    {"id": 43, "tasks": ["7.5"]},
    {"id": 44, "tasks": ["7.6"]},
    {"id": 45, "tasks": ["7.7"]},
    {"id": 46, "tasks": ["7.8"]},
    {"id": 47, "tasks": ["7.9"]},
    {"id": 48, "tasks": ["7.10"]},
    {"id": 49, "tasks": ["8.1"]},
    {"id": 50, "tasks": ["8.2"]},
    {"id": 51, "tasks": ["9.1"]},
    {"id": 52, "tasks": ["9.2"]},
    {"id": 53, "tasks": ["9.3"]},
    {"id": 54, "tasks": ["9.4"]},
    {"id": 55, "tasks": ["9.5"]},
    {"id": 56, "tasks": ["9.6"]},
    {"id": 57, "tasks": ["9.7"]},
    {"id": 58, "tasks": ["9.8"]},
    {"id": 59, "tasks": ["9.9"]},
    {"id": 60, "tasks": ["9.10"]},
    {"id": 61, "tasks": ["10.1"]},
    {"id": 62, "tasks": ["10.2"]},
    {"id": 63, "tasks": ["10.3"]},
    {"id": 64, "tasks": ["10.4"]},
    {"id": 65, "tasks": ["10.5"]},
    {"id": 66, "tasks": ["10.6"]},
    {"id": 67, "tasks": ["10.7"]},
    {"id": 68, "tasks": ["10.8"]},
    {"id": 69, "tasks": ["10.9"]},
    {"id": 70, "tasks": ["10.10"]},
    {"id": 71, "tasks": ["10.11"]},
    {"id": 72, "tasks": ["10.12"]},
    {"id": 73, "tasks": ["10.13"]},
    {"id": 74, "tasks": ["10.14"]},
    {"id": 75, "tasks": ["10.15"]},
    {"id": 76, "tasks": ["10.16"]},
    {"id": 77, "tasks": ["11.1"]},
    {"id": 78, "tasks": ["11.2"]},
    {"id": 79, "tasks": ["11.3"]},
    {"id": 80, "tasks": ["11.4"]},
    {"id": 81, "tasks": ["11.5"]},
    {"id": 82, "tasks": ["11.6"]},
    {"id": 83, "tasks": ["11.7"]},
    {"id": 84, "tasks": ["11.8"]},
    {"id": 85, "tasks": ["11.9"]},
    {"id": 86, "tasks": ["11.10"]},
    {"id": 87, "tasks": ["11.11"]},
    {"id": 88, "tasks": ["11.12"]},
    {"id": 89, "tasks": ["11.13"]},
    {"id": 90, "tasks": ["11.14"]},
    {"id": 91, "tasks": ["12.1"]},
    {"id": 92, "tasks": ["12.2"]},
    {"id": 93, "tasks": ["12.3"]},
    {"id": 94, "tasks": ["12.4"]},
    {"id": 95, "tasks": ["12.5"]},
    {"id": 96, "tasks": ["12.6"]},
    {"id": 97, "tasks": ["12.7"]},
    {"id": 98, "tasks": ["13.1"]},
    {"id": 99, "tasks": ["13.2"]},
    {"id": 100, "tasks": ["13.3"]},
    {"id": 101, "tasks": ["13.4"]},
    {"id": 102, "tasks": ["14.1"]},
    {"id": 103, "tasks": ["14.2"]},
    {"id": 104, "tasks": ["14.3"]},
    {"id": 105, "tasks": ["14.4"]},
    {"id": 106, "tasks": ["14.5"]},
    {"id": 107, "tasks": ["14.6"]},
    {"id": 108, "tasks": ["14.7"]},
    {"id": 109, "tasks": ["14.8"]},
    {"id": 110, "tasks": ["14.9"]},
    {"id": 111, "tasks": ["15.1"]},
    {"id": 112, "tasks": ["15.2"]},
    {"id": 113, "tasks": ["15.3"]},
    {"id": 114, "tasks": ["15.4"]},
    {"id": 115, "tasks": ["15.5"]}
  ]
}
```
