# Design: game-schema-and-template-system (GS)

**Status:** approved, 2026-11-15.
**Requirements:** [requirements.md](requirements.md) (23 requirements, about 240 criteria).
**Follows:** `docs/architecture.md` sections 5 (packages, D-23, D-24), 7 (frame loop), 8 (game model), 9 (one edit path), 17 (testing), 19 (versioning), 20 (budgets). Where this design changes the architecture doc, the same change edits it (see "Architecture changes").
**Owns:** `packages/schema`, `packages/engines`, `templates/`, and the template health suite in `tests/`.
**Depends on:** console-runtime (CR), approved. Console exports used are named where they appear.
**Decisions used:** L-02, L-04, D-03, D-08, D-09, D-11, D-13, D-15, D-16, D-23, D-24, D-26, D-36, D-41, D-42, D-43, D-48, D-49, D-55 to D-63, D-64 to D-70 (all decided). D-59 to D-63 fix the limits, support matrix, edge rules, and label styles that requirements R3 and the tables below state; "Open decisions" says what flips if the human changes them later.

## Overview
A RetroGenie game is a recipe: plain JSON. `packages/schema` defines that JSON once in Zod 4 and derives everything else from it: the TypeScript types, the validator, the edit operations, the JSON Schema for the genie and the MCP server, and the shared test generators. `packages/engines` turns a validated recipe into a running game: one shared engine core (rule interpreter, collision, frame order, scene builder) and four engines. `templates/` holds four starter recipes, and `tests/` holds the health suite that validates and boots every one of them.

Four ideas carry the design:
1. **One edit path.** `applyOps` is the only way a recipe changes. It copies the recipe, applies ops, validates the whole result, and returns a recipe or errors. Nothing in between is ever visible.
2. **One validated type.** `validateRecipe` is the only function that returns a `ValidRecipe` (a branded type). `createGame` accepts only that type, so an unchecked recipe cannot reach an engine (R10.2, R10.11).
3. **Pure, flat game state.** `GameState` is plain data (objects, arrays, typed arrays). `stepGame` copies the dynamic part, mutates the copy, and returns it, so snapshots, hashes, and replays are trivial.
4. **Everything is a number or a short id.** Positions and speeds are fixed-point integers (console `fx*`), ids are snake_case strings, tile maps are strings, and nothing depends on object key order.

### What each package contributes
| Package | Contents | Imports from console |
|---|---|---|
| `schema` | Vocabulary, support matrix, limits, Zod recipe schema, validator, edit ops, `applyOps`, versions and migrations, canonical JSON, catalog builder, JSON Schema data, generators | Constants and types only: `LIMITS`, `GLYPHS`, `PALETTES`, `SFX_PRESETS`, `CELL_HOLD`, `CELL_REST`, `Result`, sound types |
| `engines` | `compileRecipe`, asset converter, `createGame`, `stepGame`, `renderGame`, `hashGameState`, `contentHash`, four engines, battle turn API, `simulation` object | Runtime: `fxAdd`, `fxSub`, `fxMul`, `fxDiv`, `fxFloor`, `fxFromInt`, `rngNext`, `rngInt`, `hashWords`, `hashBytes`, `toSimMask`, `pressedEdges`, `BUTTON`, `renderScene`, `metaSprite`, `withHudText`, `hudGlyph`, `audioStep`, `initialAudioState`, `packTile`, `FONT_BANK` is not needed (the renderer owns it) |
| `templates/` | `haunted-forest-runner.json`, `crypt-crawler.json`, `falling-pumpkins.json`, `ghost-duel.json`, `PLAYTESTS.md` | none (data) |
| `tests/` | Template health suite, golden hashes, win and lose logs, update script | all packages |

## Architecture

### Package and module diagram
`schema` splits into three entry points so that `engines` can import vocabulary and limits without loading Zod or the validator (a phone bundle pays for Zod only in the studio).

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph gsConsole["packages/console"]
        gcConst["LIMITS, GLYPHS, PALETTES, SFX_PRESETS, sound types"]
        gcRuntime["fx, rng, hash, input, renderScene, audioStep, packTile"]
    end
    subgraph gsSchema["packages/schema"]
        gsVocab["vocabulary entry: lists, matrix, limits, fx ranges"]
        gsZod["recipe.ts: Zod schemas and Recipe type"]
        gsGate["gates.ts: JSON and length gates"]
        gsValidate["validate.ts and semantic.ts"]
        gsOps["ops: path tree, parseOps, applyOps"]
        gsCanon["canonical-json.ts"]
        gsCatalog["catalog.ts: buildCatalog"]
        gsJson["generated JSON Schema data"]
        gsTesting["testing entry: generators, maxLimitRecipe"]
        gsStandIn["stand-in size functions"]
    end
    subgraph gsEngines["packages/engines"]
        geCompile["compile.ts and assets-convert.ts"]
        geCore["core: phases, rules, actions, collision, level, hud"]
        geEngines["platformer, top-down, catcher-runner, battle"]
        geScene["scene-builder.ts"]
        geHash["hash-state.ts and content-hash.ts"]
        geApi["create, step, render, simulation"]
    end
    gsTpl[("templates/ JSON")]
    gsTests["tests/ health suite"]

    gsVocab -->|"constants only"| gcConst
    gsZod --> gsVocab
    gsGate --> gsVocab
    gsValidate --> gsZod
    gsValidate --> gsGate
    gsOps --> gsValidate
    gsCatalog --> gsValidate
    gsCatalog --> gsCanon
    gsJson --> gsZod
    gsTesting --> gsOps
    geCompile --> gsVocab
    geCompile -->|"type only"| gsZod
    geCompile --> gcRuntime
    geCore --> geCompile
    geEngines --> geCore
    geScene --> geCore
    geHash --> geCore
    geApi --> geEngines
    geApi --> geScene
    geApi --> geHash
    gsTests -.-> gsCatalog
    gsTests -.-> geApi
    gsTpl -.->|"read by tests, not imported by packages"| gsTests
```

Rules the diagram encodes: `schema` reaches console only through constants and types (`gsVocab` to `gcConst`); `engines` reaches the recipe only through the vocabulary entry and the `Recipe` types; `templates/` is read by hosts and tests, never by a package.

### One edit path
<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    epIn["applyOps with recipe, any value as ops, EditContext"]
    epParse["Stage 1: parseOps, input only, no recipe"]
    epClone["Stage 2: deep clone of recipe, then apply ops in order"]
    epSwitch["switch_template: replace clone with a copy of the catalog recipe"]
    epGate["Stage 3: validateRecipe gates: JSON purity, length gates"]
    epZod["Stage 4: Zod shape, numbers, ids, text"]
    epSem["Stage 5: references, matrix, tile maps, positions, goals"]
    epSize["Stage 6: size functions, last"]
    epOk["ok: new ValidRecipe, shares nothing with input"]
    epErr["error: list of code, path, op position. Input unchanged"]

    epIn --> epParse
    epParse -->|"ok"| epClone
    epParse -.->|"any bad op"| epErr
    epClone --> epSwitch
    epSwitch --> epGate
    epClone -.->|"op fails to apply"| epErr
    epGate -->|"clean"| epZod
    epGate -.->|"errors"| epErr
    epZod -->|"clean"| epSem
    epZod -.->|"errors"| epErr
    epSem -->|"clean"| epSize
    epSem -.->|"errors"| epErr
    epSize -->|"within caps"| epOk
    epSize -.->|"too big or throws"| epErr
```

### Frame phases
<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    fpIn["stepGame with state and button mask"]
    fpCopy["Copy dynamic state, share compiled def"]
    fpInput["1 input: toSimMask, pressed edges, level frame plus 1"]
    fpPlayer["2 player movement: engine specific"]
    fpEntity["3 entity movement: engine specific"]
    fpColl["4 collisions: touch pairs, pickups, areas, pushes"]
    fpRules["5 rules: evaluate all against start state, then apply queue"]
    fpQueue["6 spawn and destroy queues, entity destroyed events"]
    fpGoals["7 win and lose checks"]
    fpLevel["8 change level, level start"]
    fpAudio["audioStep with queued commands"]
    fpOut["StepResult: new state and audio events"]

    fpIn --> fpCopy --> fpInput --> fpPlayer --> fpEntity --> fpColl --> fpRules --> fpQueue --> fpGoals --> fpLevel --> fpAudio --> fpOut
```

### Battle turn flow
<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    btStart["Turn starts: phase start, turn_start event queued"]
    btRules["Next rules phase fires turn_start rules, phase becomes wait"]
    btWait["Wait: frames animate, logic fields frozen"]
    btLocal["Local seat: D-pad picks move, A makes a TurnAction"]
    btAi["AI seat: rngInt picks a move after a short delay"]
    btLink["Link seat: pushTurn puts a TurnAction in the inbox"]
    btApply["applyTurn: validate, run move actions, check result"]
    btResult["Result recorded: seat wins. Game over"]
    btNext["Other seat acts, turn plus 1, back to Turn starts"]

    btStart --> btRules --> btWait
    btWait --> btLocal --> btApply
    btWait --> btAi --> btApply
    btWait --> btLink --> btApply
    btApply -->|"a fighter at zero health"| btResult
    btApply -->|"no result"| btNext --> btStart
```

### Decision summary
Each decision below is detailed in the section named. Alternatives rejected are listed there.

| # | Decision | Section |
|---|---|---|
| 1 | Tiles are 8 row strings of digits 0 to 3; the converter lives in `engines` | Data Models |
| 2 | Catalog carries a canonical JSON string; `engines.contentHash` hashes it | Template catalog |
| 3 | Audio state is not part of `hashGameState` | Game state and hash |
| 4 | `EditContext` holds catalog, limits, and `sizeFns`; stand-in size functions until CF | Edit context |
| 5 | Fixed error code list, `EditError` is code, path, optional op position | Error codes |
| 6 | Tile maps are string rows plus a character legend | Data Models |
| 7 | Support matrix as one table; `flap` and `auto_run` only in `catcher_runner` | Support matrix |
| 8 | Fixed-point ranges capped at 8 px per frame; swept movement removes tunneling | Fixed-point ranges |
| 9 | Op paths are arrays of field names, ids, and indices; settable and addable tables | Edit operations |
| 14 | Battle: seats 0 and 1, `applyTurn`, `pushTurn`, hash covers logical state only | Battle |

## Components and Interfaces

### Package layout
```
packages/schema/
  package.json            name @retrogenie/schema; "sideEffects": false
                          exports: "." (validator, ops, catalog, types), "./vocabulary" (lists, matrix, limits,
                          fx ranges; no Zod), "./testing" (fast-check generators, maxLimitRecipe),
                          "./stand-in" (stand-in size functions), "./json-schema" (generated data)
                          dependencies: zod (pin at scaffold); peer + dev: fast-check (testing entry only)
  src/
    vocabulary.ts         ENGINE_IDS, ABILITIES, ENTITY_KINDS, TRIGGERS, CONDITIONS, ACTIONS, WIN_GOALS,
                          LOSE_GOALS, SUPPORT_MATRIX, LABEL_STYLE_IDS, PALETTE_IDS, SFX_PRESET_IDS
    limits.ts             SCHEMA_LIMITS (R3), FX_RANGES, CAPS, LIMIT_CODES
    primitives.ts         id(), templateId(), text(n), intIn(a, b), fx(range), tileRow()
    recipe.ts             Zod fragments and recipeSchema(limits); Recipe, ValidRecipe types
    entities.ts rules.ts levels.ts assets.ts battle.ts   fragments of recipe.ts
    errors.ts             ERROR_CODES, EditError, mapIssue
    gates.ts              JSON purity and length gates
    validate.ts           validateRecipe stages
    semantic.ts           references, matrix, tile maps, positions, goals
    versions.ts           CURRENT_SCHEMA_VERSION, NEWEST_ENGINE_VERSION
    migrations.ts         MIGRATIONS chain
    canonical-json.ts     canonicalJson(value)
    ops/path-tree.ts      PATH_TREE: settable and addable tables
    ops/op-schemas.ts     Zod schemas for the op envelope
    ops/parse-ops.ts      parseOps
    ops/apply-ops.ts      applyOps
    catalog.ts            template file shape, buildCatalog, TemplateCatalog
    json-schema.ts        buildJsonSchemas() used by the script and the staleness test
    generated/recipe.schema.json, generated/edit-ops.schema.json, generated/index.ts
    stand-in-sizes.ts
    testing/index.ts      arbRecipe, arbEditOps, arbMalformedOps, maxLimitRecipe, worstCaseRecipe
    testing/arb-*.ts
    *.test.ts, *.prop.test.ts next to code
  scripts/gen-json-schema.ts

packages/engines/
  package.json            name @retrogenie/engines; exports "." and "./testing"
  src/
    index.ts              createGame, stepGame, renderGame, hashGameState, simulation, contentHash,
                          rngNext (re-export), battle API, ENGINE_BEHAVIORS
    compile.ts            compileRecipe(recipe) -> CompiledGame
    assets-convert.ts     convertAssets(recipe) -> { tileBank, soundBank, ... }
    state.ts              GameState and sub-types
    create.ts step.ts render.ts scene-builder.ts hash-state.ts content-hash.ts versions.ts
    core/phases.ts rules.ts triggers.ts actions.ts collision.ts level.ts events.ts inventory.ts hud.ts
    engines/platformer.ts top-down.ts catcher-runner.ts battle.ts
    testing/index.ts      stepWithTrace, movePlayer, phase functions, helpers for property tests
    *.test.ts, *.prop.test.ts next to code
  Biome: determinism override scoped to packages/engines/src/** (console task 1.3 pattern)

templates/                haunted-forest-runner.json, crypt-crawler.json, falling-pumpkins.json,
                          ghost-duel.json, PLAYTESTS.md
tests/
  template-health/health.test.ts          R20, R21 (catalog, boots, contract, goldens, win and lose logs)
  template-health/size-fns.ts             the one line that picks stand-in or real size functions
  template-health/load-templates.ts       reads templates/*.json from disk
  golden/<template-id>.json               golden hashes
  logs/<template-id>.win.json, .lose.json run-length input logs
  scripts/golden-update.ts, find-logs.ts, bots/<template-id>.ts
  perf/measure.ts                         manual measurement (R23), not run by vitest
```

### Vocabulary and support matrix (R1, D-61)
The seven lists are `Object.freeze`d arrays, in console-spec.md order. Ids not already in console-spec.md (goal ids) are added to console-spec.md by the last task (R1.11).

| List | Ids |
|---|---|
| `ENGINE_IDS` | `platformer`, `top_down`, `catcher_runner`, `battle` |
| `ABILITIES` | `jump`, `double_jump`, `walk_4way`, `flap`, `auto_run` |
| `ENTITY_KINDS` | `enemy`, `coin`, `door`, `key`, `ghost`, `wall`, `projectile`, `item` |
| `TRIGGERS` | `game_start`, `button_pressed`, `touch`, `timer`, `health_zero`, `score_reached`, `area_entered`, `all_collected`, `entity_destroyed`, `turn_start` |
| `CONDITIONS` | `flag_is`, `has_item` |
| `ACTIONS` | `add_score`, `set_score`, `change_health`, `spawn`, `destroy`, `set_velocity`, `teleport`, `play_sound`, `show_text`, `set_flag`, `change_level`, `set_gravity`, `toggle_ability`, `screen_shake`, `win`, `lose` |
| `WIN_GOALS` | `collect_all`, `reach_exit`, `survive`, `reach_score` |
| `LOSE_GOALS` | `health_zero`, `timer_out` |
| `LABEL_STYLE_IDS` (D-63) | `haunted_manor`, `pumpkin_patch`, `crypt_stone`, `moonlit_forest`, `candle_glow`, `plain_cart` |

`Object.freeze` throws in strict mode on write (R1.4); the matrix is frozen two levels deep by a `deepFreeze` helper (pure, no state).

**Support matrix.** One row per engine, `P` platformer, `T` top_down, `C` catcher_runner, `B` battle. A cell lists where an id is accepted.

| Category | Id | Engines | Why |
|---|---|---|---|
| Ability | `jump`, `double_jump` | P | Gravity worlds only. `double_jump` alone does not allow a ground jump (14.2 needs `jump`). |
| | `walk_4way` | T | R15.5. |
| | `flap`, `auto_run` | C | D-61 text. The planned `ghost-flap` template becomes a `catcher_runner` template; the template guide table is updated when that template is added. |
| Entity kind | `enemy`, `coin`, `ghost`, `wall`, `projectile`, `item`, `key` | P, T, C (`key` not in C; `wall` yes) | `key` is an inventory pickup that needs a `door` to matter, so it is allowed in P and T only. |
| | `door` | T | Blocker in R15.2; no door rules in the other engines. |
| | `item`, `key` | also B | Inventory-only definitions so a Link trade can add them (D-57). Battle placements must be empty (semantic check). |
| Trigger | `game_start`, `health_zero` | P, T, C, B | |
| | `button_pressed`, `touch`, `timer`, `score_reached`, `area_entered`, `all_collected`, `entity_destroyed` | P, T, C | Battle has no free movement, entities, or frame-based logic. A `timer` in battle would make logic depend on waiting time, which breaks Link determinism (17.10). |
| | `turn_start` | B | R11.12. |
| Condition | `flag_is` | P, T, C, B | |
| | `has_item` | P, T, C, B | The inventory exists in every engine (D-57). |
| Action | `add_score`, `set_score`, `spawn`, `destroy`, `set_velocity`, `teleport`, `change_level`, `toggle_ability`, `win`, `lose` | P, T, C | Entities, score, levels, and outcomes belong to the real-time engines. In battle the duel result is built in (17.11), and a seat-relative `win` or `lose` would break seat independence (17.7). |
| | `change_health`, `play_sound`, `show_text`, `set_flag`, `screen_shake` | P, T, C, B | |
| | `set_gravity` | P, C | Gravity exists in the platformer, and in the catcher with `flap` (16.5). |
| Goal | `collect_all`, `survive`, `reach_score`, `health_zero`, `timer_out` | P, T, C | |
| | `reach_exit` | P, T | Needs an area to walk into; the catcher has no exploration. |

Every vocabulary id appears in at least one row (R1.6). Battle accepts no goals; its win and lose come from the built-in result.

### Limits, ranges, and caps (R3, R4.3)
`SCHEMA_LIMITS` is `Object.freeze` of the R3 table (values as in R3.1, D-59, D-60). Names added by this design (flagged under "Requirement change requests"):

| Name | Value | Why |
|---|---|---|
| `goalsMax` | 4 per list (win goals, lose goals) | R3 has no goal count limit. |
| `screenShakeFramesMax` | 30 | Shake length parameter of `screen_shake`. |
| `cartridgeDecompressedMax` | 524,288 | Architecture section 20; CF imports it from schema. |
| `cartridgeCompressedMax` | 65,536 | D-12. |

Console limits are read from `LIMITS` (`tileBankMax`, `sfxPerBankMax`, `musicPerBankMax`, `sfxStepsMax`, `musicRowsMax`, `waveSamples`, ...). The sound-effect count limit counts the recipe's sfx assets plus the distinct presets named by audio slots, because the runtime bank holds both (the 3.3 check, clarified).

**Limit codes.** Every limit has one error code `limit_<snake_name>`, for example `limit_levels_max`, `limit_rules_max`, `limit_score_max`, `limit_tile_bank_max`. The set is generated from the names in `SCHEMA_LIMITS` and the console limits that the schema enforces, so a new limit cannot be added without a code.

**Fixed-point named ranges (D-60).** Q23.8: 256 units is 1 pixel. Per frame values.

| Name | Range (units) | Pixels per frame | Used by |
|---|---|---|---|
| `walkSpeed`, `runSpeed` | 0 to 1024 | 0 to 4 | player (P, T, C) |
| `entitySpeed` | 0 to 1024 | 0 to 4 | entity settings `speed` |
| `velocity` | -2048 to 2048 | -8 to 8 | `set_velocity`, projectile `vx`, `vy`, vertical clamp |
| `gravity` | 0 to 128 | 0 to 0.5 per frame per frame | `player.gravity`, `set_gravity` |
| `jumpStrength`, `flapStrength` | 0 to 1536 | 0 to 6 | upward impulse, stored positive |

Reference feel: gravity 32, jump 768 gives an apex of 36 px (4.5 tiles) after 24 frames.

**Why no tunneling (R14.6, R15.6).** Every speed and every velocity after clamping is at most 2048 units (8 px) per frame, and every position stays inside the level (at most 1,024 px = 262,144 units, far below `FX_MAX`), so no fixed-point operation saturates. Movement is swept per axis: the engine builds the box covering the start and end positions along the axis and finds the nearest blocker edge inside it. A blocker one tile thick cannot be skipped at any speed, because the swept box covers every pixel the entity passes through. The 8 px cap only bounds the number of tiles the swept query reads (at most 3 columns or rows for a 8 px box, 4 for 16 px).

### Recipe shape (R2)
All Zod objects are `z.strictObject`. All numbers are `intIn(min, max)`: integer, finite, not negative zero, inside the named range. JSON keys are camelCase, enumerated ids snake_case. `Recipe` is `z.input` equal to `z.output` (no transforms, no defaults), so `io: "input"` and the parse output are the same shape.

**Primitives**
| Name | Rule | Error code |
|---|---|---|
| `id()` | 1 to `idLengthMax`, starts `[a-z]`, then `[a-z0-9]` with single `_`, no trailing `_` (4.4) | `bad_id`, `limit_id_length_max` |
| `templateId()` | the same with `-` instead of `_` (4.8) | `bad_template_id` |
| `text(max)` | 1 to `max` characters, each character in `GLYPHS` (4.5) | `bad_text`, `limit_*_length_max` |
| `intIn(a, b)` | integer in range (4.1, 4.2) | `bad_number`, `out_of_range`, or `limit_*` for named limits |
| `tileCoord`, `tileSpan` | tile units: `0` to `levelWidthMax - 1` (x), `0` to `levelHeightMax - 1` (y), spans `1` to level max | `out_of_range` |

**Top level**
| Field | Type | Notes |
|---|---|---|
| `schemaVersion` | int >= 1 | 8.1 |
| `engine` | engine id | |
| `engineVersion` | int >= 1 | 8.6 |
| `templateId` | `templateId()` | The template this game started from. Not checked against the catalog (a remix of a retired template must still open). |
| `title` | `text(titleLengthMax)` | |
| `player` | Player | |
| `entityDefs` | EntityDef[], max `entityDefsMax` | |
| `rules` | Rule[], max `rulesMax` | |
| `winGoals`, `loseGoals` | Goal[], max `goalsMax` each | |
| `levels` | Level[], 1 to `levelsMax` | |
| `assets` | Asset[] | Tile, sfx, and music assets (D-56). |
| `artSlots` | ArtSlot[], max `artSlotsMax` | |
| `audioSlots` | AudioSlot[], max `audioSlotsMax` | |
| `skin` | `{ palette, labelStyle }` | Palette is one of `PALETTES` ids, required (2.11). |
| `startingItems` | id[], max `inventorySlots` | Entity definition ids of kind `item` or `key`. |
| `battle` | BattleConfig, key present only for `battle` | Optional in Zod; the semantic stage reports `missing_key` or `unknown_key` at `["battle"]` (5.4, 2.16). |

**Player**
| Field | Type | Notes |
|---|---|---|
| `abilities` | ability[], no duplicates | `duplicate_id`-style check in semantic stage |
| `health` | int 1 to `healthMax` | |
| `size` | 8 or 16 | from `LIMITS.entitySpriteSizes` |
| `artSlot` | id | frames must match `size` (2.17) |
| `walkSpeed`, `runSpeed` | fx ranges | `runSpeed` is used by `auto_run` |
| `jumpStrength`, `flapStrength` | fx ranges | stored positive, applied upward |
| `gravity` | fx range | World gravity lives with the movement settings (2.3). |

Every movement field is required in every engine (unused ones hold a harmless value) so that `toggle_ability` and genie edits never create a missing field. The `battle` engine requires the player block too and must give it `abilities: []`; the block is otherwise unused (see Open points, O-3).

**EntityDef** is a discriminated union on `kind`, each variant `{ id, kind, size, artSlot, settings }` (R2.4):
| Kind | `settings` fields |
|---|---|
| `enemy` | `health` 1 to `healthMax`, `move`, `speed` |
| `ghost` | `health`, `move`, `speed` |
| `coin` | `move`, `speed` |
| `item` | `move`, `speed` |
| `key`, `door`, `wall` | none (empty strict object) |
| `projectile` | `vx`, `vy` (velocity range), `lifeFrames` 1 to `timerFramesMax` |

`move` is one of `still`, `patrol`, `chase`, `fall`. Behavior per engine is in the behavior tables below. The id `player` is reserved: no entity definition, rule, or other id may equal a selector word (`player`), enforced in the semantic stage as `bad_id`.

**Selectors and matches** (the shared parameter types of triggers and actions):
| Type | Variants | Meaning |
|---|---|---|
| `Match` | `{ match: "player" }`, `{ match: "kind", kind }`, `{ match: "def", def }`, `{ match: "fighter", seat: 0 or 1 }` | Used by `touch`, `health_zero`, `entity_destroyed`. `fighter` is accepted only in battle. |
| `Selector` | `{ ref: "player" }`, `{ ref: "event_entity" }`, `{ ref: "def", def }`, `{ ref: "fighter", seat }`, `{ ref: "move_target" }` | Used by actions. `event_entity` is the non-player entity of the firing event (for `touch`: the non-player side; if neither is the player, the entity matching side `b`). `move_target` is accepted only inside battle moves. `fighter` only in battle. A selector with nothing to act on does nothing. |

**Triggers** (discriminated on `type`):
| Type | Parameters |
|---|---|
| `game_start` | none |
| `button_pressed` | `button`: one of the 8 buttons (Start is rejected by the semantic stage, 5.8) |
| `touch` | `a`, `b`: Match (both `player` is rejected as `selector_not_allowed`) |
| `timer` | `frames` 1 to `timerFramesMax`, `repeat` boolean |
| `health_zero` | `who`: Match |
| `score_reached` | `score` 1 to `scoreMax` |
| `area_entered` | `area`: id of an area in some level |
| `all_collected` | `kind`: entity kind |
| `entity_destroyed` | `who`: Match (not `player`) |
| `turn_start` | `seat`: `"any"`, `0`, or `1` |

**Condition** is `null` (no condition) or `{ type: "flag_is", flag, value }` or `{ type: "has_item", item }` (an entity definition id of kind `item` or `key`). The key is always present, so a rule missing it is a `missing_key` error and the rule is edited with `set .../condition`.

**Actions** (discriminated on `type`; every list is 1 to `actionsPerRuleMax`):
| Type | Parameters |
|---|---|
| `add_score` | `amount` -`scoreMax` to `scoreMax` |
| `set_score` | `score` 0 to `scoreMax` |
| `change_health` | `target`: Selector, `amount` -`healthMax` to `healthMax` |
| `spawn` | `def`, `x`, `y` (tile coordinates), `spreadX` 0 to `levelWidthMax - 1` tiles |
| `destroy` | `target`: Selector |
| `set_velocity` | `target`: Selector, `vx`, `vy`: velocity range |
| `teleport` | `target`: Selector, `x`, `y` (tile coordinates) |
| `play_sound` | `slot`: audio slot id (a music slot restarts the music) |
| `show_text` | `text`: `text(textLengthMax)` |
| `set_flag` | `flag`: id, `value`: boolean |
| `change_level` | `level`: level id |
| `set_gravity` | `gravity`: gravity range |
| `toggle_ability` | `ability`, `on`: boolean |
| `screen_shake` | `frames` 1 to `screenShakeFramesMax` |
| `win`, `lose` | none |

`spawn.spreadX` adds a random whole-tile offset from `rngInt` so a falling-object game does not repeat; with `spreadX` 0 no random number is drawn. It is a parameter of the existing `spawn` action, not new vocabulary.

**Goals** (win list and lose list):
| Id | List | Parameters |
|---|---|---|
| `collect_all` | win | `kind` |
| `reach_exit` | win | `area` |
| `survive` | win | `frames` 1 to `timerFramesMax` |
| `reach_score` | win | `score` 1 to `scoreMax` |
| `health_zero` | lose | none |
| `timer_out` | lose | `frames` 1 to `timerFramesMax` |

**Level**
| Field | Type | Notes |
|---|---|---|
| `id` | id | |
| `width`, `height` | 1 to `levelWidthMax`, 1 to `levelHeightMax` | tiles |
| `legend` | `{ ch, tile }[]` | `ch` one `GLYPHS` character other than space, unique in the legend; `tile` an asset id of kind `tile` |
| `rows` | string[] | exactly `height` strings of exactly `width` characters, each in the legend |
| `solidTiles` | id[] | asset tile ids that block movement |
| `start` | `{ x, y }` | player start, tile coordinates |
| `areas` | `{ id, x, y, w, h }[]` | max `areasPerLevelMax`, tile units |
| `placements` | `{ id, def, x, y }[]` | max `placementsPerLevelMax`, tile coordinates of the top-left tile |

**Tile map encoding (decision 6).** String rows with a legend. Alternatives rejected: a flat array of asset ids (16,384 strings of 5 to 20 characters, about 200 KB of JSON before compression and impossible to read in a diff or an op), and a numeric grid (opaque to the genie and to a person). Rows are `height` strings, so a 128 × 64 level is 64 strings of 128 characters (8 KB), compresses well, and the genie can read and edit "row 12" as text. Legend characters come from `GLYPHS` so a row is always drawable and printable. A `set` of one row replaces one string; replacing one cell is a `set` of the whole row (rows are short).

**Assets** (discriminated on `kind`, each with `id`):
| Kind | Fields | Notes |
|---|---|---|
| `tile` | `rows`: exactly 8 strings matching `^[0-3]{8}$` | Decision 1. Shade digits, row-major, 0 transparent for sprites (D-09). |
| `sfx` | the console `Sfx` shape | `channel` 0 to 3, `instrument`, `steps` 1 to `sfxStepsMax`; pitch -2 (`CELL_REST`) or 0 to `pitchMax`; frames 1 to `sfxStepFramesMax` |
| `music` | the console `MusicPattern` shape | `rowFrames` 1 to `rowFramesMax`, `rows` 1 to `musicRowsMax`, `tracks` a 4-tuple, each `cells` of exactly `rows` entries (pitch, -1 `CELL_HOLD`, or -2 `CELL_REST`) |

The console sound types hold only numbers, arrays, and plain objects, so they already survive JSON and 2.8 needs no special form for sounds. `Instrument.wave` is exactly 32 integers 0 to 15. The tile bank is the recipe's `tile` assets in asset-table order; at most `LIMITS.tileBankMax`.

**Tile JSON form (decision 1).** Eight strings of eight digits, for example `["00033000", ...]`. Chosen because it matches the font data style in `font-data.ts` (a reviewer reads the art in a diff and the genie can draw a sprite), it is plain JSON, and the converter is a short pure function. Rejected: 16 integers 0 to 255 (the packed bytes: unreadable), one 64-character string (compact but not readable as an image), and `Uint8Array` (forbidden by 2.8).

**Converter** (in `engines/assets-convert.ts`, pure): `convertAssets(recipe)` returns `{ tileBank: Uint8Array, tileIndexById, soundBank: SoundBank, sfxIndexById, musicIndexById }`. For each tile asset in order it builds the 64 shades row-major and calls console `packTile`; the bank is the concatenation, so tile `t` is at byte `16 * t`. The sound bank is `sfx` assets in order followed by the distinct presets named by audio slots (in slot order), and `music` assets in order. The test (GS-P12) checks `packTile` equality, `unpackTile` round trip, and sound deep-equality.

**ArtSlot** `{ id, frames }`: `frames` is 1 to `artFramesMax` arrays of asset tile ids; every frame has 1 id (8 × 8) or exactly 4 ids in order top-left, top-right, bottom-left, bottom-right (16 × 16, the `metaSprite` order).
**AudioSlot** `{ id, asset, preset }`: both keys always present, each an id or `null`; exactly one is non-null (`audio_slot_source`, 2.10). `preset` is one of `SFX_PRESETS` ids (D-43).
**BattleConfig** `{ fighters, arenaLevel }`: `fighters` is a 2-tuple of `{ name, health, artSlot, moves }`, `moves` 1 to `movesPerFighterMax` of `{ id, name, target, actions }` with `target` `"self"` or `"other"` and 1 to `actionsPerRuleMax` actions. `arenaLevel` is the id of the level drawn as the arena background. Fighter sprite size is taken from the art slot (1 tile is 8 × 8, 4 tiles is 16 × 16).

### Error codes (decision 5)
`ErrorCode` is a closed string union. `EditError` is `{ code: ErrorCode; path: readonly (string | number)[]; op?: number }`. `path` holds only schema field names, array indices, and ids that passed the id rule. The result types reuse console `Result`:

```ts
type ValidateResult = Result<ValidRecipe, readonly EditError[]>;
type ParseOpsResult = Result<readonly EditOp[], readonly EditError[]>;
type EditResult = Result<ValidRecipe, readonly EditError[]>;
```

| Group | Codes |
|---|---|
| Input | `not_object`, `not_json`, `too_large` (node budget), `unknown_key`, `missing_key`, `wrong_type`, `bad_enum` |
| Values | `bad_number`, `out_of_range`, `bad_id`, `bad_text`, `bad_template_id`, `bad_tile_row`, `limit_<name>` (one per limit, generated) |
| Version | `bad_schema_version`, `newer_schema_version`, `bad_engine_version`, `newer_engine_version`, `migration_failed` |
| Semantic | `duplicate_id`, `unknown_reference`, `wrong_kind_reference`, `unsupported_for_engine`, `start_button_reserved`, `selector_not_allowed`, `tile_map_size`, `tile_map_cell`, `position_outside_level`, `area_outside_level`, `art_size_mismatch`, `audio_slot_source`, `no_win_path`, `no_lose_path`, `placements_not_allowed` |
| Size | `decompressed_too_large`, `encoded_too_large`, `size_function_failed` |
| Ops | `ops_not_array`, `op_not_object`, `op_unknown_type`, `op_bad_path`, `op_bad_index`, `op_bad_value`, `switch_template_position`, `op_unknown_entry`, `op_duplicate_entry`, `op_unknown_template` |
| Catalog | `catalog_empty`, `catalog_bad_file_name`, `catalog_bad_shape`, `catalog_id_mismatch`, `catalog_duplicate_id`, `catalog_recipe_invalid`, `catalog_engine_mismatch`, `catalog_template_id_mismatch` |
| Overflow | `more_errors` (appended when the list is cut at 64 entries) |

**Path rules.** For errors inside a recipe: the path of the offending field, for example `["levels", "forest", "rows", 3]`. For an unknown key, the path of the key itself. For a duplicate id, the path of the later entry. For a tile map cell, `["levels", id, "rows", row, column]` (the column is a virtual index into the string). For an `op_bad_value`, the op path followed by the path inside the value. Ops errors carry `op` (the zero-based position); list-level errors have `path: []` and no `op`.

**Mapping Zod to codes.** Each primitive carries its own `error` function (Zod 4 customizes messages per schema), and the function returns the code as the message: `missing_key` when `input === undefined`, `bad_number` for a non-integer or non-finite number, `wrong_type` for another type, and so on. The validator reads `issue.message` as the code, and maps the two Zod issue kinds it does not control (`unrecognized_keys` becomes one `unknown_key` per key, `invalid_union` becomes `wrong_type` at the union path, or `bad_enum` for discriminator values). No error entry ever holds text copied from the input.

**Player-facing mapping.** See Error Handling.

### Edit context and size functions (decision 4, R7.9, R7.16)
```ts
interface SizeFns {
  readonly decompressedSize: (recipe: Recipe) => number;  // canonical JSON bytes of the whole cartridge
  readonly encodedSize: (recipe: Recipe) => number;       // compressed bytes of the whole cartridge
}
interface EditContext {
  readonly catalog: TemplateCatalog;
  readonly limits: SchemaLimits;   // SCHEMA_LIMITS or a tighter copy (tests hit boundaries cheaply)
  readonly sizeFns: SizeFns;
}
validateRecipe(input: unknown, ctx: EditContext): ValidateResult
applyOps(recipe: Recipe, ops: unknown, ctx: EditContext): EditResult
```
All three members are required properties, so a missing one fails typecheck (R7.9). `validateRecipe` does not use the catalog; it takes the same context so hosts pass one object everywhere. The size functions receive the candidate `Recipe` (checked in every earlier stage, not yet branded). The real versions are closures built by the host over `cartridge.encodedSize` and the canonical size, wrapping the recipe in the current label and lineage.

**Stand-in size functions** (`@retrogenie/schema/stand-in`, deleted when CF ships):
- `decompressedSize(r)` is the length of `canonicalJson(r)` (every recipe character is ASCII after validation, so characters equal bytes).
- `encodedSize(r)` is `ceil(decompressedSize(r) / 3)`. **This is an estimate, not a measurement.** It exists so tests and hosts run before CF; it is never used to claim a cartridge fits (3.6 waits for the real function). Tests of the size gate inject their own functions (GS-P8), so they do not depend on the estimate.
- The health suite imports its functions from one file, `tests/template-health/size-fns.ts`. When CF ships, that file changes to build the real functions from `@retrogenie/cartridge`, and the 3.6 max-limit measurement test (written now as `it.skip` with a reason) is enabled.

### Validation algorithm (decision 10)
`validateRecipe` runs these stages in order. A stage that reports errors stops the run, so the list is always from one stage and the same input always gives the same list (R5.12). Each list is cut at 64 entries with a final `more_errors` entry.

| Stage | What it does | Errors |
|---|---|---|
| 0 Root and version | The input must be a non-null non-array object (`not_object`). Read `schemaVersion` with `Object.getOwnPropertyDescriptor` (a getter counts as missing, so no user code runs). Not an integer or below 1: one `bad_schema_version`. Above `CURRENT_SCHEMA_VERSION`: exactly one `newer_schema_version`, nothing else (8.2, 8.13). Below current: run the generic JSON walk (node budget 200,000, depth 64, else `too_large`) and the migration chain (`MIGRATIONS`, one version at a time, each pure), failure is `migration_failed` (8.12). | version codes |
| 1 Gates | A schema-directed walk driven by a table of `{ path pattern, limit name }` for every array and string with a limit (about 35 patterns). It reads `length` first and does not read any element of an over-limit array (5.13). Down the visited part it checks JSON representability (5.14): own data properties only, prototype `Object.prototype` or `null`, no `undefined`, functions, symbols, `BigInt`, or holes. Unknown keys are reported without descending. Cost: at most the sum of the limits (the size of a max-limit recipe). | `not_json`, `limit_*`, `unknown_key` |
| 2 Shape | `recipeSchema(limits).safeParse(input)` with strict objects, discriminated unions, ranges, id, text, and tile row rules. Issues become codes (see Error codes). Reading `engineVersion` against `NEWEST_ENGINE_VERSION[engine]` happens here as a refinement: `bad_engine_version` or `newer_engine_version` (8.7). | shape and value codes |
| 3 Semantic | Hand-written checks in this fixed order: duplicate ids per array; reserved id `player`; `battle` key present exactly for `battle` (`missing_key`, `unknown_key`); support matrix; selectors and matches by engine and context; references (art slots, audio slots, assets, defs, levels, areas, flags unused is allowed, starting items, placements, presets) with kind checks; art slot frame size against sprite size; audio slot source; Start button; tile maps (row count, row length, legend characters, legend tiles are tile assets, solid tiles are tile assets); placements, start, and areas inside the level; battle placements empty; counts that need the whole recipe (distinct flags, tile bank, sfx plus presets, music, total level cells); win and lose path (5.11, not for `battle`). | semantic codes |
| 4 Size | Only when stages 0 to 3 found nothing: call `decompressedSize` then `encodedSize` inside `try`. A throw, or a result that is not a non-negative integer, is `size_function_failed`. Over a cap is `decompressed_too_large` or `encoded_too_large`. A size exactly at a cap passes (7.8). | size codes |

On success it returns `{ ok: true, value }` where `value` is the Zod output (a new object graph) branded as `ValidRecipe`. Only `validate.ts` can brand, and the main entry exports no cast helper (10.11). The same input never mutates (Zod does not mutate input; gates only read).

**Cost bound.** Stages 0 and 1 read at most the limit table's worth of nodes. Stage 2 and 3 are linear in the recipe size, which stage 1 has bounded by the limits (a max-limit recipe is a few hundred KB of JSON at most). Stage 4 is the host's cost.

### Versions and migrations (R8, decision 16)
```ts
export const CURRENT_SCHEMA_VERSION = 1;
export const NEWEST_ENGINE_VERSION: Readonly<Record<EngineId, number>> = { platformer: 1, top_down: 1, catcher_runner: 1, battle: 1 };
type Migration = { readonly from: number; readonly run: (recipe: JsonObject) => JsonObject };
export const MIGRATIONS: readonly Migration[] = [];   // entry for version v moves v to v + 1
```
Rules: a bump of `CURRENT_SCHEMA_VERSION` adds the migration from the previous version and a test that migrates a stored recipe of that version (8.4). Migrations are pure and never mutate input (they clone first). In `engines`, `ENGINE_BEHAVIORS: Readonly<Record<EngineId, readonly BehaviorSet[]>>` holds one frozen behavior table per version, index `version - 1`; `BehaviorSet` is `{ movePlayer, moveEntities, collide, sceneLayout }` functions, and a new version may reuse unchanged functions from the old table. The test for 8.10 asserts `ENGINE_BEHAVIORS[e].length === NEWEST_ENGINE_VERSION[e]` for every engine, and that `createGame` accepts every version from 1 to newest. The state keeps `def.engineVersion`, so step chooses behavior without any global.

### Edit operations (R6, decision 9)
**Op shapes** (strict objects, JSON):
```json
{ "op": "set", "path": ["player", "abilities"], "value": ["jump", "double_jump"] }
{ "op": "add", "path": ["entityDefs"], "value": { "id": "bat", "kind": "enemy", "size": 8, "artSlot": "bat_art", "settings": { "health": 1, "move": "patrol", "speed": 128 } } }
{ "op": "remove", "path": ["entityDefs"], "id": "bat" }
{ "op": "switch_template", "template": "crypt-crawler" }
```
`path` is an array of at most 12 segments. A segment is a field name (`^[a-z][A-Za-z0-9]*$`), an id (the snake_case id rule), or a non-negative integer index. Arrays instead of a slash string means no escaping and no ambiguity.

**Path tree.** `PATH_TREE` is a hand-written table next to the Zod fragments. Each node is one of: `field` (named children), `collection` (an array whose entries have an id field, children are reached by entry id), `indexed` (an array whose entries have no id, reached by index up to the collection's maximum count), or a leaf with its Zod schema. A node carries `settable` and `addable` flags and the entry schema. Because the tree names the schema at each path, the parser checks a `set` value or an `add` entry with exactly the same Zod schema the validator uses (R6.2, R6.3), without the recipe (6.10).

| Path pattern | Settable | Addable (entry, id field) |
|---|---|---|
| `title` | yes | |
| `skin`, `skin/palette`, `skin/labelStyle` | yes | |
| `player`, `player/<field>` for each player field | yes | |
| `entityDefs` | | EntityDef, `id` |
| `entityDefs/<id>/size`, `artSlot`, `settings`, `settings/<field>` | yes | |
| `rules` | | Rule, `id` |
| `rules/<id>/trigger`, `trigger/<param>`, `condition`, `actions` | yes | |
| `winGoals`, `loseGoals` | yes (whole list) | |
| `levels` | | Level, `id` |
| `levels/<id>/width`, `height`, `legend`, `rows`, `rows/<index>`, `solidTiles`, `start`, `start/x`, `start/y` | yes | |
| `levels/<id>/areas` | | Area, `id` |
| `levels/<id>/areas/<id>/x`, `y`, `w`, `h` | yes | |
| `levels/<id>/placements` | | Placement, `id` |
| `levels/<id>/placements/<id>/def`, `x`, `y` | yes | |
| `assets` | | Asset, `id` |
| `assets/<id>/rows`, `rows/<index>` (tile assets) | yes | |
| `artSlots` | | ArtSlot, `id` |
| `artSlots/<id>/frames`, `frames/<index>` | yes | |
| `audioSlots` | | AudioSlot, `id` |
| `audioSlots/<id>/asset`, `preset` | yes | |
| `startingItems` | yes (whole list) | id string, no id field (the entry is its own id; `remove` takes the first match) |
| `battle/arenaLevel` | yes | |
| `battle/fighters/<0 or 1>/name`, `health`, `artSlot` | yes | |
| `battle/fighters/<0 or 1>/moves` | | Move, `id` |
| `battle/fighters/<0 or 1>/moves/<id>/name`, `target`, `actions` | yes | |

Not settable: `schemaVersion`, `engine`, `engineVersion`, `templateId`, every `id`, an entity definition `kind`. The engine changes only through `switch_template`. Actions are not individually addable (they have no id): a rule's actions are replaced as a whole list (at most `actionsPerRuleMax` entries), which keeps every op path stable (6.9).

**Parser** (`parseOps(input)`): (1) not an array: `ops_not_array`; longer than `opsPerEditMax`: `limit_ops_per_edit_max`, checked before any element is read (6.8). (2) per op: plain object with an own data `op` key, strict keys per type. (3) walk `path` through `PATH_TREE`: an unknown segment, a non-settable or non-addable node, a segment of the wrong kind (id where an index belongs, or the reverse), or an index at or above the collection maximum gives `op_bad_path` or `op_bad_index`. (4) parse the value or entry with the node's schema; failures are the schema's own codes under `op_bad_value` paths. (5) `switch_template` must be first and unique, else `switch_template_position`. The parser never reads the recipe or the catalog (6.10) and never throws.

**Apply** (`applyOps`): `parseOps`, then `working = deepCloneJson(recipe)` (a hand-written recursive clone of plain JSON, so nothing is shared with the input or the catalog, 7.2). For each op in order: `switch_template` replaces `working` with a clone of the catalog recipe (`op_unknown_template` if the id is absent); `set` walks by id and index in `working` (`op_unknown_entry` if an id is missing) and writes the value; `add` appends the entry to the collection (`op_duplicate_entry` if the id exists, and `limit_*` is left to the final validation); `remove` deletes the entry by id (`op_unknown_entry` if missing). The final `working` goes through `validateRecipe` (7.6: only the final recipe is validated). Because a `remove` can leave dangling references, the final reference check reports every one with its path (7.11), and a later op in the same list can repair them. No intermediate state is returned.

Immutability: the input recipe, the op list, and the catalog are never written. The returned recipe is the Zod output, a fresh object graph.

**Worked examples** (genie wishes, applied to the `haunted-forest-runner` template):

*1. "Let the ghost double jump"*
```json
[ { "op": "set", "path": ["player", "abilities"], "value": ["jump", "double_jump"] } ]
```

*2. "More coins" (three coins on the first level; ids are new)*
```json
[
  { "op": "add", "path": ["levels", "forest", "placements"], "value": { "id": "coin_x1", "def": "coin", "x": 20, "y": 9 } },
  { "op": "add", "path": ["levels", "forest", "placements"], "value": { "id": "coin_x2", "def": "coin", "x": 24, "y": 9 } },
  { "op": "add", "path": ["levels", "forest", "placements"], "value": { "id": "coin_x3", "def": "coin", "x": 28, "y": 7 } }
]
```

*3. Camera sprite assignment (an 8 × 8 photo sprite replaces the player art)*
```json
[
  { "op": "add", "path": ["assets"], "value": { "id": "photo_1", "kind": "tile", "rows": ["00111100","01222210","12333321","12303321","12333321","01222210","00111100","00011000"] } },
  { "op": "set", "path": ["artSlots", "player_art", "frames"], "value": [["photo_1"]] }
]
```
The camera package outputs console tile bytes; the host turns them into the row strings before building the op (the schema never sees bytes).

### Canonical JSON (decision 2 support)
`canonicalJson(value)` in `schema`: object keys sorted by UTF-16 code unit order, no whitespace, arrays in order, integers printed with `String(n)`, strings JSON-escaped. It accepts only JSON values (the gates have already run), is pure, and does not depend on key insertion order, so two recipes that differ only in key order give the same string (18.8). It is not RFC 8785 JCS and is not the cartridge id input: CF's ids (D-25) use CF's own JCS and SHA-256. The two meet only in the sense that all recipe numbers are integers and all strings are ASCII, so the two canonical forms coincide on recipes; a CF test may assert that.

### Template catalog (R19, decision 2 and 17)
```ts
interface TemplateMeta { id: string; title: string; description: string; engine: EngineId; author: "human" | "kiro"; created: string /* YYYY-MM-DD, real date */ }
interface TemplateFile { meta: TemplateMeta; recipe: unknown }          // exactly these two keys
interface Template { meta: TemplateMeta; recipe: ValidRecipe }
interface TemplateCatalog { readonly templates: readonly Template[]; readonly canonical: string }
interface CatalogEntry { fileName: string; content: unknown }
buildCatalog(entries: readonly CatalogEntry[], ctx: { limits: SchemaLimits; sizeFns: SizeFns }): Result<TemplateCatalog, readonly CatalogFileError[]>
interface CatalogFileError { fileName: string; errors: readonly EditError[] }
```
`buildCatalog` collects an error for every bad file (not the first), sorted by file name, never throws, and never reads files. Failure kinds and codes are in the Error codes table (19.3). `templates` are sorted by id (code-unit order), so the result does not depend on entry order (19.8). The date check is hand-written (month lengths, leap years).

**Content hash (decision 2).** `catalog.canonical` is `canonicalJson` of the sorted list of `{ meta, recipe }`. It is computed inside `schema` (pure string work, no console runtime). The hash is a separate pure function, `contentHash(text: string): string`, exported by `engines` (`content-hash.ts`): it turns the text into bytes (every character is ASCII, a guard throws nothing and returns an `invalid` marker if not) and returns 16 lowercase hex digits made of console `hashBytes(bytes, 0)` and `hashBytes(bytes, 0x9e3779b9)`. Hosts compute `contentHash(catalog.canonical)`; the API and the client compare it (architecture section 19). Equality tests (19.4, 19.7) compare `canonical` strings, which is exact, and also the hash. Rejected: hashing inside `schema` (needs the console runtime, which the dependency rule forbids, or a second hash implementation); a host-supplied hash function in `buildCatalog` (the caller could pass different functions on different hosts, so hashes would disagree); CF's SHA-256 (CF is not built yet, SHA-256 in browsers is asynchronous, and a catalog hash is not a cartridge id).

**Host snippets** (sketches; architecture section 5 shows the same idea):
```ts
// apps/web (Vite): templates bundled at build time
const files = import.meta.glob("../../templates/*.json", { eager: true });
const result = buildCatalog(Object.entries(files).map(([path, mod]) => ({ fileName: basename(path), content: mod.default })), { limits: SCHEMA_LIMITS, sizeFns });
if (!result.ok) throw new Error(formatCatalogErrors(result.error));   // build fails (19.9)
// tools/retrogenie-mcp and tests/: the same, reading with fs.readdir and JSON.parse
```
The health suite and hosts import `templates/` only through these glue lines, never from a package (19.5).

### JSON Schema export (R9, decision 18)
**API checked.** Zod 4 ships `z.toJSONSchema(schema, params)`. From the Zod documentation (v4.6.7): `io: "input"` extracts the input type, `target` defaults to `draft-2020-12`, `unrepresentable` defaults to `"throw"` and may be a function that receives the schema path and message, `reused: "ref"` moves repeated schemas to `$defs`, a schema with a metadata `id` becomes a named `$def`, and `z.strictObject` produces `additionalProperties: false`. Source: [Zod JSON Schema docs](https://github.com/colinhacks/zod/blob/v4.6.7/packages/docs/content/json-schema.mdx). Content was rephrased for compliance with licensing restrictions. Pin the exact Zod version at scaffold; a different Zod version can change the output, which is what the staleness test catches.

- `scripts/gen-json-schema.ts` calls `buildJsonSchemas()` which runs `z.toJSONSchema(recipeSchema(SCHEMA_LIMITS), { io: "input", target: "draft-2020-12", reused: "ref", unrepresentable: fn })` and the same for the op list. `fn` throws an `Error` naming the schema path (9.7); the script exits non-zero and writes nothing on failure, so the old files stay (write to a temp name, rename on success).
- Output: `packages/schema/src/generated/recipe.schema.json` and `edit-ops.schema.json`. Each is `JSON.stringify(sortKeysDeep(doc), null, 2) + "\n"` with LF line endings, so the bytes depend only on content (9.4). `generated/index.ts` imports the two JSON files and re-exports them as data (`./json-schema` entry), so importing it calls no Zod (9.2).
- The edit op schema is `{ ops: array of EditOpSchema }` where `add`, `remove`, and `switch_template` are fully typed per addable collection (a `const` path plus the entry schema), and `set` carries a generic `path` array and a `value` of any JSON. Reason: a typed variant per settable path is a large union that is hard for a structured-output model and adds no safety, because `applyOps` is the authority (9.5). A fuller `set` union is a stretch.
- Refinements that JSON Schema cannot express (cross-field checks, references, support matrix, size) are not in the documents. `audioSlot` exactly-one-source and `battle` presence are semantic checks; the JSON Schema shows both as optional-looking `null` fields.
- Tests: **staleness** (regenerate in memory, compare bytes with the file, fail naming the file, 9.3); **vocabulary and strictness** (every enum equals its list, op type enum is the four, every object has `additionalProperties: false`, every `$ref` starts with `#`, 9.6); **determinism** (two runs, and one run in a child process, byte-identical, 9.4); **examples** for 9.8 (op lists the parser accepts that `applyOps` rejects with `unknown_reference`, `unsupported_for_engine`, and `encoded_too_large`).
- **How the genie may use it (hint).** The genie route can pass the op list document as the structured-output schema of the model call (Workers AI JSON mode takes a JSON Schema; spec AI verifies the exact parameter and whether the `$defs` form is accepted, D-07), and always passes the reply through `parseOps` and `applyOps` before use. This design does not depend on that.
- **ajv.** Not added. JSON Schema validation by a library would duplicate Zod and add a dependency (a new dependency needs the human, tech-conventions Security). Listed as Open point O-4.

### Engine API (R10)
```ts
createGame(recipe: ValidRecipe, seed: number): GameState
stepGame(state: GameState, buttons: number): StepResult<GameState>   // console StepResult
renderGame(state: GameState, target?: Framebuffer): Framebuffer
hashGameState(state: GameState): number                              // u32
export const simulation: Simulation<GameState> = { step: stepGame, render: renderGame, hash: hashGameState };
contentHash(text: string): string
export { rngNext } from "@retrogenie/console";                       // same function (10.9)
```
`createGame` reduces the seed with `seed >>> 0` (ToUint32: NaN and infinities give 0, fractions truncate, -1 gives 4294967295; 10.3). `stepGame` reduces the mask with `toSimMask` first (10.7). The recipe parameter type is `ValidRecipe`, so an object literal or `JSON.parse` result fails typecheck (10.2).

**Compiled definition.** `compileRecipe(recipe)` builds `CompiledGame`, an immutable plain-data structure shared by reference between states: engine id and version, behavior table index, rule table (trigger and action records with ids resolved to numbers), entity definition table, flag names sorted (flag index is the position), level tables, `tileBank`, `soundBank`, audio slot table, art slot tables (bank indices), palette is not included (the host picks it, R2.7), `defHash` (a u32 from `hashBytes` of the canonical recipe), and for battle the fighter and move tables. Steps never write to it.

**Copy then mutate.** `stepGame` makes `next = cloneDynamic(state)` (copies the dynamic arrays and small objects, shares `def`), runs the phases on `next`, and returns it. The input state is never touched (10.6). An entity list of at most 64 plus a few small arrays makes this cheap.

### Game state (decision 11)
```ts
interface GameState {
  readonly def: CompiledGame;            // shared, immutable, excluded from hash (defHash stands for it)
  frame: number;                         // frames stepped
  levelIndex: number; levelFrame: number;   // levelFrame is 1 in a level's first frame
  rng: number;                           // u32 PRNG state
  prevButtons: number; buttons: number;  // masks after toSimMask
  score: number; playerHealth: number;
  abilityMask: number;                   // bit i = ABILITIES[i]
  gravity: number;                       // fixed-point
  player: Body;                          // { x, y, vx, vy, airJumpUsed, facing, pushing }
  entities: Entity[];                    // live entities in ascending spawn index
  nextIndex: number;                     // next spawn index in this level
  inventory: number[];                   // entity definition indices, at most inventorySlots
  flags: Uint8Array;                     // one byte per sorted flag name
  outcome: 0 | 1 | 2;                    // 0 none, 1 win, 2 lose
  ruleFires: number[];                   // times each rule has fired (tests and tools)
  memory: TriggerMemory;
  events: GameEvent[];                   // events found this frame, consumed by the rules phase
  hudText: string;                       // current show_text text, or ""
  shake: number;                         // frames of screen shake left
  audio: AudioState;                     // console type; output only
  audioQueue: AudioCommand[];            // commands queued this frame
  battle: BattleState | null;            // non-null only for the battle engine
}
interface Entity { index: number; def: number; x: number; y: number; vx: number; vy: number; hp: number /* -1 none */; dir: 1 | -1; age: number }
interface TriggerMemory {
  armed: Uint8Array;                     // per rule: 1 while a once-per-level rule can still fire
  touchPrev: number[];                   // sorted pair keys overlapping last frame
  areaPrev: Uint8Array;                  // per area of the current level
  hpPositive: Uint8Array;                // per live entity slot order is rebuilt each frame; player at 0
  seenKind: Uint8Array;                  // per entity kind: had one since level start
}
```
Everything is a plain object, array, string, finite number, boolean, or typed array, so `structuredClone` round-trips it (10.4, 18.4). Flags use a byte array indexed by the sorted flag name table, so no object key order exists (18.6). `ruleFires` is a diagnostic counter included in the hash; the property tests and the MCP server read it.

### Frame phases (R11)
1. **Input.** `buttons = toSimMask(m)`; `pressed = pressedEdges(prevButtons, buttons)`; `levelFrame += 1`; `frame += 1`.
2. **Player movement.** Engine behavior (`movePlayer`). Battle: turn resolution (see Battle).
3. **Entity movement.** Engine behavior (`moveEntities`), in spawn order. Entities leaving the level in the catcher are removed here.
4. **Collisions.** Pair overlaps find `touch` events, item and key pickups (12.6, 12.7), area entries and `pushing` contacts, in the pair order of the collision section.
5. **Rules.** (a) Detect `health_zero` transitions by comparing health with `hpPositive`. (b) Evaluate every rule once, in recipe order, against the state as it is now: each rule matches the events and states below, checks its condition, and appends its actions to the action queue in list order. (c) Apply the queue in order. Actions never change what (b) saw, so rule order cannot change which rules fire (11.3).
6. **Spawn and destroy queues.** `spawn` and `destroy` and pickup removals apply in queue order. Each removal records an `entity_destroyed` event for the next frame's rules phase (11.12). A `spawn` at `liveEntitiesMax` live entities is skipped (12.2).
7. **Win and lose checks.** Only while `outcome` is 0: `win`/`lose` actions from (c) already set it; then goals are checked in recipe order, win goals first, and the first met sets `outcome` (12.12).
8. **Level change.** The first queued `change_level` starts that level (12.13): placements become entities in list order, player to `start`, `levelFrame = 0`, timers and memory reset, pending events dropped (11.13). Score, flags, inventory, health, abilities, and gravity persist (12.3).
Then `audioStep(state.audio, state.audioQueue, def.soundBank)` runs once, and the queue is cleared.

**Trigger evaluation** (inside 5b), with the memory it uses:
| Trigger | Fires when | Memory |
|---|---|---|
| `game_start` | `levelFrame === 1` and armed | `armed` |
| `button_pressed` | the button bit is in `pressed` (11.6; `prevButtons` is 0 before the first frame and carries across level starts) | `prevButtons` |
| `touch` | a touch event for a pair matching `a` and `b` in either order, once per overlap | `touchPrev` |
| `timer` | `levelFrame === frames` (once) or `levelFrame % frames === 0` (repeat) | none (derived) |
| `health_zero` | an event for a health that went from above zero to zero | `hpPositive` |
| `score_reached` | `score >= value` and armed | `armed` |
| `area_entered` | an event for an area newly overlapped | `areaPrev` |
| `all_collected` | `seenKind[kind]` and no live entity of that kind, and armed | `seenKind`, `armed` |
| `entity_destroyed` | an event for a removed entity matching `who` | none |
| `turn_start` | the battle `turn_start` event for a matching seat | none |

A false condition still counts the firing as used (11.9): an armed rule is disarmed and an edge trigger waits for its next edge. Events of one rule are ordered as 11.13 says. `change_health` on an entity or the player clamps to 0 to `healthMax`; every numeric action clamps to its range and never throws (12.1).

### Collision (decision 12)
- **Positions** are fixed-point top-left coordinates. The integer box of an entity is `[fxFloor(x), fxFloor(x) + size)` on each axis (half-open). Two boxes overlap when both axes intersect in at least one pixel (11.11). The collision box equals the sprite box (8 or 16 px). Tile positions in recipes are multiplied by 8 and `fxFromInt`.
- **Solid queries.** `def.levels[i].solid` is a `Uint8Array` of width × height, 1 where the cell's tile is in `solidTiles`. Outside the level counts as solid on the left, right, and top, and in `top_down` and `catcher_runner` on all four sides. The platformer's bottom edge is open: a player whose top passes the level bottom is set to health 0 (a pit).
- **Blockers.** Solid tiles, live `wall` entities (all engines that accept them), and live `door` entities in `top_down`. `ghost` entities ignore all blockers.
- **Swept axis move.** For one axis, take the box that covers the start and the end position along that axis, with the entity's extent on the other axis; collect the blocker edges inside it; move to the nearest edge in the direction of travel, flush, and zero the velocity on that axis if blocked. All arithmetic is `fxAdd`, `fxSub`, `fxFloor`, and integer comparisons. Move X first, then Y.
- **Pair order (11.5).** The player against each entity by ascending spawn index first, then entity pairs ordered by the lower index, then the higher. Only pairs that matter are tested: the player against every entity (pickups, touch rules), entity pairs only if some `touch` rule involves two non-player matches. A pair key is `(lowIndex + 1) * 4096 + (highIndex + 1)` with the player as 0, so `touchPrev` stays a sorted integer array.
- **Contact with a blocking entity** (15.4): the top-down movement records the blocking `wall` or `door` entity in `player.pushing`; the collisions phase treats the player and that entity as touching for `touch` events, even though the boxes are flush.

### Behavior tables
**Entity kind by engine (R12.10).** `move` modes: `still` no motion; `patrol` horizontal at `speed`, reversing when blocked; `chase` toward the player along the axis of larger distance (platformer: x only); `fall` downward at `speed`, ignoring blockers.
| Kind | platformer | top_down | catcher_runner | battle |
|---|---|---|---|---|
| `enemy` | Gravity applies unless `fall`. Blocked by solids and walls. Modes as above. | No gravity. Blocked by solids, walls, doors. All modes except `fall` blocked normally. | No gravity. Moves by its mode velocity (default `fall`). Removed when its box leaves the level (fires `entity_destroyed`, counts for `all_collected`). | none |
| `ghost` | Floats, ignores blockers, no gravity. | Same. | Same as `enemy` without blockers. | none |
| `coin`, `item` | Float in place; modes apply with no gravity. `item` is picked up on touch. | Same. | Same as `enemy`. | `item` inventory-only |
| `key` | Picked up on touch. | Same. | not accepted | inventory-only |
| `door` | not accepted | Blocks the player and entities until destroyed. | not accepted | none |
| `wall` | Static blocker. | Static blocker. | Static blocker. | none |
| `projectile` | Moves at its `vx`, `vy` each frame, ignores gravity, destroyed when blocked or after `lifeFrames`. | Same. | Same. | none |
Picking up an `item` or `key` appends its definition id to the inventory (12.6) and removes the entity; `coin` is collected only through rules (`touch` plus `destroy`). `set_velocity` on the player sets `player.vx` and `vy` for the next frame in the platformer and catcher (platformer overrides `vx` by input each frame); it has no effect in `top_down` and `battle`. `destroy` of the player does nothing.

**Platformer (R14).** Phase 2, in this order: (a) `grounded` is true when the box shifted one pixel down overlaps a blocker; if grounded, `airJumpUsed = false`. (b) `vx` is `walkSpeed` for exactly one of Left or Right held, else 0 (14.4). (c) If A is newly pressed: with `jump` and grounded, `vy = -jumpStrength`; else with `double_jump`, not grounded, and not `airJumpUsed`, `vy = -jumpStrength` and `airJumpUsed = true` (14.2, 14.3); otherwise nothing (14.8). (d) `vy = clamp(vy + gravity)` to the velocity range. (e) Swept move X then Y (14.6, 14.7). A player whose top passes the level bottom gets health 0. `set_gravity` takes effect from the next frame (the value is written in phase 5, used in phase 2 of the next frame, 14.5).

**Top-down (R15).** Direction priority when several D-pad buttons are held: Up, then Down, then Left, then Right (the first held in that order). Only with `walk_4way`: move along that one axis by up to `walkSpeed` (a swept move with the largest distance in whole fixed-point units that does not overlap a blocker, 15.2). No velocity is kept. The collision box is the 8 or 16 px sprite box. Destroying a door removes it from the blocker set from the next frame's movement (15.3). `toggle_ability` changes take effect the next frame (15.5).

**Catcher and runner (R16).** With `auto_run`: `x += runSpeed` every frame, stopped flush by a solid tile or wall (16.1). With `flap`: A newly pressed sets `vy = -flapStrength`, otherwise `vy += gravity`, then clamp and add to `y` (16.2, 16.5). Without `auto_run` and `flap`: Left or Right alone moves by `walkSpeed`, y fixed at the start row (16.3). The player is kept inside the level on every side, zeroing the velocity into an edge (16.6). Entities move by `vx`, `vy` set by their mode, no gravity (16.4); an entity whose whole box is outside the level is removed in phase 3, before collisions, and **does** fire `entity_destroyed` and count as removed for `all_collected` (consistent with 11.7 and 11.12, "by any means"). Templates avoid depending on that.

### Scene builder and HUD (decision 11, R13)
- **Tile bank.** `scene.tiles = def.tileBank` (the recipe's tile assets in table order). The renderer owns the font; HUD text uses `withHudText` and glyph cells. The palette is chosen by the host from `recipe.skin.palette` and never passed to `renderScene`.
- **Background.** The current level's precomputed `cells` (`Uint8Array` of bank indices) with `widthTiles`, `heightTiles`, `scrollX`, `scrollY`; `backdrop` is shade 0.
- **Scroll (13.5).** `scrollX = clamp(playerCenterX - 80, 0, levelPixelWidth - 160)` and the same for Y with 72 and 144; when the level is not larger than the screen on an axis, 0. `screen_shake` offsets the scroll by plus or minus 2 pixels on alternating frames and then clamps again, so the 13.5 bounds hold; a shake is visible only where the level has room to scroll (see Requirement change requests, RC-3).
- **Sprites (13.2).** Player sprites first (1 or 4 via `metaSprite`), then entities by spawn index, skipping entities whose box is wholly off screen, and stopping before the first entity that would not fit in `LIMITS.spritesPerScreen` sprites. The art frame is `floor(frame / 8) % frameCount`; `flipX` follows `facing` or `dir`. Entities beyond the per-line limit are dropped by the renderer; the player is first in the list, so it is never the dropped sprite.
- **HUD layout** (20 columns, 18 rows, text only):
| Engine | Score and health | `show_text` | Other |
|---|---|---|---|
| platformer, top_down, catcher_runner | Row 0: `SC` then score left (column 0), `HP` then health right-aligned to column 19 | Rows 15 to 17, bottom-anchored | none |
| battle | Rows 0 and 1: opponent name and `HP n`; rows 12 and 13: local fighter name and `HP n` | Rows 14 and 15 | Move menu rows 16 and 17: up to 4 names, `>` marks the selection |
Numbers are decimal without leading zeros (`score` at most 6 digits, `health` at most 2). **Line break rule (13.8):** text is cut into lines of 20 characters, no word wrapping, using at most 3 lines (`textLengthMax` is 60); each character becomes one glyph (`withHudText`), so any character outside the font (impossible after validation) would show as the fallback box. Text is only drawn, never parsed (4.7).

### Audio (R13.6, decision 3)
`play_sound` queues `{ type: "play_sfx", sfx: index }` or `{ type: "play_music", music: index }` through the audio slot table (`def.audioSlots[slot]`); an index that is not in the bank is skipped without a command (13.7). `audioStep` runs once per frame and its events are returned unchanged. **The audio state is not part of `hashGameState` (decision 3).** Reasons: audio is output only (R10.10), the Link Cable compares hashes across phones that may mute or lag audio, and the audio state is a deep nested structure that would dominate the hash cost. Determinism of audio is tested instead by comparing the audio event lists of two runs (R18.7). R10.10 is satisfied because `stepGame` never reads `state.audio` outside `audioStep`.

### Game state hash (decision 15)
`hashGameState` builds an `Int32Array`-style number array in a fixed order and calls console `hashWords(words, 0)`. Rules: every entry is an integer; booleans are 0 or 1; strings are not hashed except as glyph codes of `hudText`; typed arrays are appended in index order with their length first; no float and no object key order enters. Header (all engines): `HASH_VERSION` (1), engine index, engine version, `defHash`.

| Engine | Fields in order |
|---|---|
| platformer, top_down, catcher_runner | `frame`, `levelIndex`, `levelFrame`, `rng`, `prevButtons`, `score`, `playerHealth`, `abilityMask`, `gravity`, `outcome`, `shake`, `hudText` length and glyph codes, player (`x`, `y`, `vx`, `vy`, `airJumpUsed`, `facing`, `pushing`), entity count then each entity (`index`, `def`, `x`, `y`, `vx`, `vy`, `hp`, `dir`, `age`), `nextIndex`, inventory length and items, flags length and bytes, `ruleFires` length and values, `armed` length and bytes, `touchPrev` length and keys, `areaPrev`, `hpPositive`, `seenKind`, `events` length then each (`type`, `a`, `b`) |
| battle | the **logical state only**: `rng`, `turn`, `toAct`, `result`, both fighter healths, flags, inventory, `ruleFires`, `armed` |
Excluded everywhere: `audio`, `audioQueue`, `def` (replaced by `defHash`). Excluded for battle: `frame`, `levelFrame`, `buttons`, `prevButtons`, `hudText`, `shake`, `outcome`, `phase`, menu selection, AI delay, `localSeat`, and the inbox. Reason: the Link Cable compares hashes at turn boundaries on two phones that have stepped different numbers of frames and sit in different seats (17.7, 17.13). These presentation and control fields never feed back into the logical fields (tested by GS-P37 and GS-P38). This narrows 10.8 for battle (RC-2).

### Battle (decision 14, R17)
```ts
interface BattleState {
  fighters: [Fighter, Fighter];     // { health, maxHealth }
  toAct: 0 | 1; turn: number;       // turn counts applied turns, 0 at start
  result: 0 | 1 | 2;                // 0 none, 1 seat 0 won, 2 seat 1 won
  phase: 0 | 1;                     // 0 turn starting, 1 waiting for a turn action
  inbox: TurnAction[];              // actions pushed from outside, applied in phase 2
  // control and view, excluded from the hash:
  localSeat: 0 | 1; aiSeat: -1 | 0 | 1; selected: number; aiDelay: number;
}
interface TurnAction { seat: 0 | 1; move: number }     // move indexes that seat's move list
createBattle(recipe: ValidRecipe, seed: number, opts: { firstSeat: 0 | 1; localSeat: 0 | 1; ai: boolean }): GameState
// createGame(recipe, seed) = createBattle(recipe, seed, { firstSeat: 0, localSeat: 0, ai: true }) for the battle engine
applyTurn(state: GameState, action: unknown): GameState     // pure, total, the one place a turn is applied
pushTurn(state: GameState, action: unknown): GameState      // puts an action in the inbox (Link Cable)
```
**Turn start (17.2).** A new turn sets `phase = 0` and queues one `turn_start` event for `toAct`. The next rules phase fires `turn_start` rules for that seat (matching `seat` or `"any"`), then sets `phase = 1`. Turn actions are accepted only in phase 1.
**Turn sources (17.3, 17.4, 17.6).** Phase 2 of `stepGame` for battle: if phase is 1 and no result: (1) the inbox, first entry; else (2) the local seat's menu: D-pad Up, Right, Down, Left newly pressed selects move 0, 1, 2, 3 (a direction without a move changes nothing), A with a selection makes `{ seat: localSeat, move: selected }`; else (3) the AI seat after `aiDelay` reaches 30 frames waiting: `[v, rng] = rngInt(rng, moveCount)` picks the move. Each is passed to `applyTurn`. The health suite uses the `simulation` object, so its turns come from the AI and the scripted button log.
**`applyTurn` (17.5, 17.8, 17.9).** Returns an equal state (no change, no throw) if: the action is not a plain object with integer `seat` 0 or 1 and integer `move`, the seat is not `toAct`, the move index is out of range, the phase is not 1, or `result` is set. Otherwise: copy the state, run the move's actions in order through the shared action executor with `move_target` resolved to the acting fighter (`target: "self"`) or the other fighter, clamp healths to 0 to `healthMax`, then check the result, `turn += 1`, and start the next turn (17.12).
**Result (17.11).** One fighter at zero or below: the other seat wins. Both at zero or below: **the seat that did not act wins** (a recoil move that knocks out both loses for the actor). Deterministic on every device.
**Waiting (17.10).** While `phase` is 1 and no turn applies, steps change only presentation fields (`frame`, `levelFrame`, `aiDelay`, menu, `hudText` timers).
**Outcome.** `outcome` is derived at the end of a step: `result` of the local seat means win, the other seat lose; it is a view field, not hashed.
**What spec LC calls.** `replayTurns(recipe, seed, log)` creates the state with `createBattle`, and for each `{ seat, move }` in the log steps with zero buttons until `phase` is 1 (at most 2 frames), then calls `applyTurn`. It compares `hashGameState` after each turn. Both phones therefore reach the same hash for the same log whichever seat they control.

### Content of the four starter templates (R21, decision 17)
All use palette `graveyard_green` except `ghost-duel` (`haunted_purple`), engine version 1, and stay far below every limit. Art is original 8 × 8 and 16 × 16 tiles drawn by us (L-06).
| Template | Engine | Level and player | Entities and rules | Win and lose | First 5 seconds |
|---|---|---|---|---|---|
| `haunted-forest-runner` | platformer | One level `forest`, 64 × 18 tiles, scrolls. Player 8 × 8 lantern ghost, 3 health, `jump`. | 8 `coin`s, 3 patrolling `enemy` bats, 1 `item` charm. Rules: touch coin gives score and destroys it; touch bat costs 1 health, shakes the screen; touch charm turns on `double_jump` and shows "Double jump!". `game_start` plays music. | Win: `collect_all` coin. Lose: `health_zero`. | Run right and grab coins right away; the first bat is far enough to learn the jump. |
| `crypt-crawler` | top_down | One level `crypt`, 40 × 30, scrolls. Player 8 × 8, 3 health, `walk_4way`. | 1 `key`, 1 `door` over the exit corridor, 2 `ghost`s that pass through walls and patrol, a few `wall`s. Rules: touch door with `has_item` key destroys the door and shows "Unlocked!"; touch ghost costs 1 health. | Win: `reach_exit` (stairs area). Lose: `health_zero`. | Walk, see the key, see the locked door; ghosts drift in the open. |
| `falling-pumpkins` | catcher_runner | One level `field`, 20 × 18, single screen. Player 16 × 16 walks along the bottom, 3 health, no abilities. | Repeating `timer` rules spawn falling `coin` pumpkins and falling `enemy` candles with `spreadX`; a `score_reached` rule sets flag `hard`, and a second pair of `timer` rules gated by `flag_is hard` spawns faster. Touch pumpkin: score 10, destroy. Touch candle: 1 health. | Win: `reach_score` 200. Lose: `health_zero`. | Pumpkins start falling in the first second; move left and right. |
| `ghost-duel` | battle | Arena `arena`, 20 × 18. Fighters "You" and "Gloom", 20 health. | Moves: `scare` (other -5), `giggle` (self +4), `haunt` (other -7, self -2), `peek` (other -3, sets a flag). Rules: `turn_start` shows whose turn it is; `health_zero` rules show text. | Built-in result (17.11); the recipe has no goals and no `win` or `lose` (matrix). | Four moves on the screen, one button each direction. |
Each is authored by hand and checked by the health suite; a human play test (R21.4, 21.7) gates shipping.

### Golden hashes, logs, and the health suite (decision 17)
- **Scripted input log.** `scriptedLog(logSeed, frames)`: a pure function in `tests/` that draws one byte per frame from console `rngNext` (state starts at the fixed log seed), masks it with `toSimMask`, and holds each drawn mask for 1 to 8 frames (the hold length from the same stream). The fixed game seed and log seed are constants in `tests/template-health/constants.ts`.
- **Golden file** `tests/golden/<template-id>.json`:
```json
{ "templateId": "falling-pumpkins", "contentHash": "<contentHash of canonical {meta,recipe}>", "seed": 20261115,
  "entries": [ { "engineVersion": 1, "log": "none", "checkpoints": [ { "frame": 0, "hash": 123456 } ] },
               { "engineVersion": 1, "log": "scripted", "checkpoints": [ ... ] } ] }
```
Checkpoints are frame 0 and every 60th frame to 600 (the console runner's `runFrames` with `checkpointEvery: 60`). The health suite recomputes, compares, and fails with template, version, log, frame, expected and actual (20.4). If the template's `contentHash` differs from the file, it fails naming the template even when hashes match (20.5). The suite never writes goldens (20.8); `pnpm golden:update` (a script that runs `tests/scripts/golden-update.ts`) is run by a person. An entry for an engine version that no longer exists, or a template without both logs at its own version, fails (20.9).
- **Win and lose logs** `tests/logs/<template-id>.win.json` and `.lose.json`: `{ "templateId", "seed", "expect": "win"|"lose", "runs": [[mask, count], ...] }`, run-length encoded masks (Start never set, 21.6), at most 7,200 frames. They are authored by a bot per template (`tests/scripts/bots/<id>.ts`, a function of the visible state that returns a mask) run by `tests/scripts/find-logs.ts`, which writes the log; the committed log is what the suite replays, so a bot never runs in CI. Lose logs come from an idle or reckless bot. For `ghost-duel` the logs include the menu inputs and play against the AI with the fixed seed.
- **Boots.** Each template boots twice for 600 frames (no input, scripted), calling step, render, and hash each frame (20.2), and `checkSimulationContract(simulation, makeInitial, log, { checkpointEvery: 60 })` must return no violation (20.3).

### Performance (R23)
No gate (D-49). `tests/perf/measure.ts` (run by hand with `tsx`) builds `worstCaseRecipe(engine)` from `@retrogenie/schema/testing`, runs 60 warm-up and 600 measured frames in Node with a fixed seed and log, reports median, p95, and max per engine, and times `validateRecipe` over 20 runs on each max-limit recipe; it prints machine, Node version, date, and package versions, and the result goes into `docs/kiro/BUILD_LOG.md`. Budgets come from architecture section 20 (4 ms per frame, Worker CPU on the Free plan). Phones and Workers are measured by the PWA shell, spec UI, and spec CF.

## Data Models
The recipe and its parts are defined in "Recipe shape" above; engine state in "Game state"; ops, errors, catalog, and context types in their sections. The relationships:

| Type | Defined in | Persisted? | Notes |
|---|---|---|---|
| `Recipe`, `ValidRecipe` | `packages/schema` | In cartridges and templates | Plain JSON. `ValidRecipe` is branded and produced only by `validateRecipe`. |
| `EditOp`, `EditError`, `EditContext`, `SizeFns` | `packages/schema` | No | |
| `TemplateFile`, `Template`, `TemplateCatalog` | `packages/schema` | Template files only | The catalog is built at start or build time. |
| `CompiledGame` | `packages/engines` | No | Derived from the recipe; shared by reference by every state. |
| `GameState`, `BattleState`, `TurnAction` | `packages/engines` | No (snapshots are in memory) | Plain data, `structuredClone`-safe. |
| Golden file, win and lose log | `tests/` | Committed | JSON, formats above. |

The architecture section 8 diagram is changed so assets belong to the recipe (D-56); see "Architecture changes".

## Error Handling
Rejection happens only at trust boundaries; inside the engines every numeric operation is clamped and nothing throws.

| Case | What is rejected | What the host sees | What stays unchanged |
|---|---|---|---|
| Recipe from a share link or storage fails validation | The whole recipe (first failing stage's list) | `Result` error list; the host shows the "cursed cartridge" screen by code group | Shelf and current game |
| Newer schema or engine version | The recipe, with one version code | `newer_schema_version` or `newer_engine_version`: "update the app" | Everything |
| Edit op list invalid | The whole list | `parseOps` or `applyOps` error list with op positions | The recipe (input never written) |
| Edit makes the cartridge too big | The edit | `decompressed_too_large` or `encoded_too_large` | The recipe |
| Edit leaves a dangling reference | The edit | `unknown_reference` with each path | The recipe |
| Size function throws or returns garbage | The edit or recipe | `size_function_failed` | The recipe |
| Bad template file at build or start | The whole catalog | `CatalogFileError` per bad file; build fails, MCP server stops (19.9) | The released app |
| Engine given odd inputs at runtime (masks outside 8 bits, a `spawn` over the limit, a full inventory, an unknown audio slot) | nothing is thrown; the action is clamped or skipped as D-62 says | Nothing visible, or the item stays in the level | Game continues |
| Battle turn action malformed, wrong seat, wrong phase, after the result | The action | Ignored; state returned equal | State |

**Hosts must not show raw codes.** They map a code to a message key; spec UI and spec AI own the wording (haunted-voice.md). Several codes share a key:

| Message key | Codes |
|---|---|
| `edit.too_big` | `decompressed_too_large`, `encoded_too_large` |
| `edit.over_limit` | every `limit_*` code |
| `edit.missing_piece` | `unknown_reference`, `wrong_kind_reference`, `op_unknown_entry`, `op_unknown_template` |
| `edit.cant_do_that` | `unsupported_for_engine`, `selector_not_allowed`, `start_button_reserved`, `placements_not_allowed` |
| `edit.bad_art` | `art_size_mismatch`, `bad_tile_row`, `tile_map_size`, `tile_map_cell` |
| `edit.bad_name` | `bad_id`, `bad_text`, `duplicate_id`, `op_duplicate_entry` |
| `edit.no_ending` | `no_win_path`, `no_lose_path` |
| `edit.out_of_place` | `position_outside_level`, `area_outside_level` |
| `edit.bad_number` | `bad_number`, `out_of_range` |
| `edit.garbled` | every other shape and op code (`wrong_type`, `unknown_key`, `missing_key`, `bad_enum`, `not_json`, `op_*`, `ops_not_array`, `audio_slot_source`, `too_large`) |
| `cartridge.future` | `newer_schema_version`, `newer_engine_version` |
| `cartridge.cursed` | `bad_schema_version`, `bad_engine_version`, `migration_failed`, `size_function_failed` and every recipe-validation code when a share link fails |

## Correctness Properties
*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

All are `*.prop.test.ts` files with fast-check and Vitest, run once headless in Node. Test names start with the property ID. **Run counts:** 100 for properties over recipes and ops (each run is milliseconds). For properties that step an engine for up to 600 frames, 50 runs (each run is up to about 0.1 s for stepping and hashing, 5 s per property); the movement and battle properties that step fewer frames use 100. All properties are Opus-tier (they have `GS-P` IDs, model-routing.md). Generators come from `@retrogenie/schema/testing` (`arbRecipe`, `arbEditOps`, `arbMalformedOps`, `arbHostile`) and `@retrogenie/console/testing` (`arbButtons`, `arbButtonLog`). Batch groups (for tasks, in the manner of D-50) are marked **B1 to B9**.

The architecture section 17 candidates map as: identical hash on every frame is GS-P24; replay from a snapshot is GS-P25; `applyOps` returns a valid recipe or a rejection with the input unchanged is GS-P15; a valid recipe boots 600 frames without throwing is GS-P20; every template validates and boots is the health suite (an example test, not a property).

### Schema properties
### Property 1: Validation is total, pure, deterministic, and its errors are well formed (B2)
ID: GS-P1. *For any* JavaScript value, including hostile ones (prototype tricks, getters, functions, symbols, BigInt, holes, cycles, huge arrays, `__proto__` keys), `validateRecipe` does not throw, leaves the input deep-equal to a copy taken before (and unfrozen inputs unchanged), returns equal results on a second call, and on rejection returns one or more entries whose codes are in `ERROR_CODES` and whose paths hold only field names, indices, and ids that pass the id rule, with no text copied from the input.
**Validates: Requirements 5.1, 5.12, 5.14**. Generators: `arbHostile` (JSON-like values with injected non-JSON nodes), `arbRecipe` mutated at a random path.

### Property 2: Valid recipes are accepted unchanged and survive JSON (B1)
ID: GS-P2. *For any* generated valid recipe `r` (any engine, with and without the at-limit setting), `validateRecipe(r)` is ok with a value deep-equal to `r` (every number, id, and text exact), `validateRecipe(JSON.parse(JSON.stringify(r)))` is ok and deep-equal, and the same holds when the object keys of `r` are permuted at every level.
**Validates: Requirements 4.10, 5.2, 5.3, 22.2**. Generators: `arbRecipe(engine?, { atLimit })`, `arbKeyPermutation`.

### Property 3: Numeric fields accept only in-range integers (B1)
ID: GS-P3. *For any* valid recipe, numeric field (taken from the table `NUMERIC_FIELDS`, generated by walking the Zod schema), and replacement value, the recipe is accepted exactly when the value is an integer inside the field's range (the bounds themselves accepted), and otherwise rejected with an error at that path, with no clamping, rounding, or coercion.
**Validates: Requirements 4.1, 4.2**. Generators: `arbRecipe`, `fc.constantFrom(NUMERIC_FIELDS)`, `arbBadNumber` (fractions, NaN, infinities, -0, below min, above max, numeric strings, booleans, null) plus the exact min and max.

### Property 4: Ids, template ids, and text follow their rules exactly (B1)
ID: GS-P4. *For any* string `s` placed in an id field, a template id field, or a text field, the recipe is accepted exactly when an independent oracle predicate (written from rules 4.4, 4.5, 4.8) accepts `s`, and an accepted recipe returns `s` unchanged (no trimming, truncation, case change, or replacement).
**Validates: Requirements 4.4, 4.5, 4.8, 4.9**. Generators: `fc.string` over ASCII, glyph-set, and full Unicode (emoji, accents, line breaks, tabs), lengths around each limit, `arbRecipe`.

### Property 5: Objects are strict (B1)
ID: GS-P5. *For any* valid recipe and any object inside it, adding an unknown key (including `__proto__`, `constructor`, `prototype`), removing a required key, or giving a key a wrong type is rejected with `unknown_key`, `missing_key`, or `wrong_type` at the path of that key; a battle config on a non-battle recipe, or none on a battle recipe, is rejected at `["battle"]`.
**Validates: Requirements 5.4, 2.16**. Generators: `arbRecipe`, `arbObjectPath` (walks the recipe), `arbMutation`.

### Property 6: Semantic mutations are rejected with the right code and path (B2)
ID: GS-P6. *For any* valid recipe and any mutation from the catalogue (dangling art, audio, asset, definition, level, area, or starting item reference; wrong-kind reference; duplicate id; id equal to `player`; ability, kind, trigger, action, or goal outside the support matrix; `button_pressed` on Start; tile map with a wrong row count, row length, or unknown legend character; position or area outside its level; art slot frames that do not match the sprite size; audio slot with both or neither source; no win path or no lose path on a non-battle recipe; placements in a battle recipe), `validateRecipe` rejects with the catalogue's code at the catalogue's path.
**Validates: Requirements 5.5, 5.6, 5.7, 5.8, 5.10, 5.11, 5.15, 2.10, 2.17**. Generators: `arbRecipe`, `arbSemanticMutation` (each returns the mutated recipe, code, and path).

### Property 7: Limits are inclusive and over-limit data is rejected without being read (B2)
ID: GS-P7. *For any* engine and any limit in R3 or any console limit named in 3.3, a recipe with exactly that many entries or characters is accepted, and one more is rejected with that limit's `limit_*` code at the collection or field path; an array longer than its limit is rejected by the gate without any element being read (poisoned elements with throwing getters are never touched).
**Validates: Requirements 3.4, 5.9, 5.13**. Generators: `arbRecipe(engine, { atLimit: limitName })`, `arbOverLimit`, `poisonArray`.

### Property 8: Size gates (B2)
ID: GS-P8. *For any* valid recipe and any fake size functions drawn from {below cap, exactly at cap, one over cap, throws, NaN, negative, fractional, non-number}, the result is ok exactly when both sizes are non-negative integers at or under their caps, rejection carries `decompressed_too_large`, `encoded_too_large`, or `size_function_failed`, and the size functions are called only when no earlier stage reported an error.
**Validates: Requirements 5.16, 7.8, 7.15**. Generators: `arbRecipe`, `arbSizeFns`, `arbBrokenRecipe`.

### Property 9: Version checks (B2)
ID: GS-P9. *For any* valid recipe, a `schemaVersion` that is an integer above the current one gives exactly one `newer_schema_version` error at `["schemaVersion"]` whatever else is wrong; one that is missing, not an integer, or below 1 gives `bad_schema_version`; an `engineVersion` above the newest supported gives `newer_engine_version`, and a non-integer or below 1 gives `bad_engine_version`; when both versions are too new only `newer_schema_version` is reported.
**Validates: Requirements 8.2, 8.7, 8.11, 8.13**. Generators: `arbRecipe`, `arbBadVersion`.

### Property 10: Migrations are pure (B2)
ID: GS-P10. *For any* registered migration and any recipe of its source version, running it twice gives deep-equal outputs, the input is unchanged, and the chained result validates and holds the current `schemaVersion` with the same `engine` and `engineVersion`.
**Validates: Requirements 8.3, 8.4, 8.5, 8.12**. Generators: `arbRecipeAtVersion(v)`. The registry is empty at schema version 1, so the test walks `MIGRATIONS` and is vacuous until the first bump; a fixture migration list exercises the runner now.

### Property 11: Canonical JSON ignores key order (B8)
ID: GS-P11. *For any* JSON value, `canonicalJson` is the same for every key permutation, contains no whitespace outside strings, and `canonicalJson(JSON.parse(canonicalJson(v)))` equals `canonicalJson(v)`.
**Validates: Requirements 19.4, 18.8** (supports). Generators: `arbJson`, `arbKeyPermutation`.

### Property 12: Asset conversion matches the console (B8)
ID: GS-P12. *For any* valid recipe, every tile asset converts to the bytes `packTile` gives for its shades in row-major order, `unpackTile` of those bytes gives the shades back, the tile bank is the tiles in table order, and the converted sounds deep-equal the recipe's sounds and type-check as console `Sfx` and `MusicPattern` (preset slots append the named preset).
**Validates: Requirements 2.15, 2.18**. Generators: `arbRecipe`, `arbTileAsset`, `arbSfx`, `arbMusic`.

### Edit operation properties
### Property 13: The op parser is total and rejects malformed lists whole (B3)
ID: GS-P13. *For any* JavaScript value, `parseOps` does not throw, leaves its input deep-equal to a copy, returns equal results twice, rejects a non-array, an over-long list (without reading elements), an unknown op type, a missing or extra key, a path that is undefined, not settable, not addable, of the wrong segment kind, or an index out of range, a value that fails the schema at its path, and a misplaced or repeated `switch_template`, each by rejecting the whole list; every error holds a code from the list, a safe path, an op position when it concerns one op, and no input text.
**Validates: Requirements 6.6, 6.7, 6.8, 6.11**. Generators: `arbMalformedOps` (kinds in 22.7), `arbHostile`.

### Property 14: Valid op lists parse back unchanged (B3)
ID: GS-P14. *For any* op list of at most `opsPerEditMax` ops that meets the op rules (including the empty list), `parseOps` is ok and deep-equal to the input, also after `JSON.stringify` and `JSON.parse`.
**Validates: Requirements 6.12**. Generators: `arbEditOps` envelope-only mode, `arbKeyPermutation`.

### Property 15: `applyOps` is atomic, pure, deterministic, and well formed (B3)
ID: GS-P15. *For any* valid recipe, any value as the op list, and any edit context, `applyOps` does not throw; the recipe, the ops, and the context (including the catalog's recipes) are deep-equal to copies taken before; an ok result shares no mutable object with the recipe or the catalog (mutating the result changes neither); a rejection returns no recipe; two calls give equal results; and every error entry holds a code, and a path or an op position, with no input text. For `arbMalformedOps` lists the result is always a rejection.
**Validates: Requirements 7.1, 7.2, 7.3, 7.5, 7.13, 22.4**. Generators: `arbRecipe`, `arbEditOps`, `arbMalformedOps`, `arbHostile`. (Architecture 17: valid recipe or rejection with the input unchanged.)

### Property 16: Accepted edits are valid, and empty edits change nothing (B3)
ID: GS-P16. *For any* valid recipe and op list, an ok result is accepted by `validateRecipe` under the same context; `applyOps(r, [])` returns a recipe deep-equal to `r`, and for a recipe that validation rejects it returns an error; the ops apply in list order, so reordering two ops that touch the same path can change the result, and an op may refer to an entry that a later op adds only when the later op comes first.
**Validates: Requirements 7.4, 7.6, 7.7**. Generators: `arbRecipe`, `arbEditOps`, `arbBrokenRecipe`.

### Property 17: Add then remove is the identity (B3)
ID: GS-P17. *For any* valid recipe, addable collection, and new entry whose id is not present and which keeps the recipe valid, applying `add` then `remove` of that id gives a recipe deep-equal to the original; `add` of an existing id and `set` or `remove` of a missing id are rejected with `op_duplicate_entry` or `op_unknown_entry` at that op's position.
**Validates: Requirements 6.3, 6.4, 7.14**. Generators: `arbRecipe`, `arbNewEntry(collection)`.

### Engine contract properties
### Property 18: The seed is reduced to 32 bits (B4)
ID: GS-P18. *For any* valid recipe and any number `s` (integers, fractions, negatives, NaN, infinities, values above 2^32), `hashGameState(createGame(r, s))` equals `hashGameState(createGame(r, s >>> 0))`.
**Validates: Requirements 10.3**. Generators: `arbRecipe(engine)`, `arbSeedNumber`. 100 runs (no stepping).

### Property 19: State is plain data and the hash is stable under cloning (B4)
ID: GS-P19. *For any* valid recipe, seed, and input log of 0 to 600 masks, at every sampled frame the state contains only plain objects, arrays, strings, finite numbers, booleans, and typed arrays (no functions, symbols, class instances, `Map`, `Set`, `Date`, `undefined`, cycles), `structuredClone(state)` deep-equals the state (typed arrays included) and has the same `hashGameState`, and the hash is a u32 and equal for deep-equal states.
**Validates: Requirements 10.4, 10.8, 18.4**. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`. 50 runs.

### Property 20: The simulation contract holds (B4)
ID: GS-P20. *For any* valid recipe, seed, input log of 0 to 600 masks (any byte values), and checkpoint interval, `checkSimulationContract(simulation, () => createGame(r, s), log, { checkpointEvery })` returns no violation, and `createGame`, `stepGame`, `renderGame`, and `hashGameState` never throw on any of the frames.
**Validates: Requirements 10.5, 18.3**. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`, `fc.integer(1..600)`. 50 runs. (Architecture 17: a valid recipe boots 600 frames.)

### Property 21: Engine functions do not mutate their arguments (B4)
ID: GS-P21. *For any* valid recipe, seed, and masks, a `structuredClone` of the recipe or state taken before `createGame`, `stepGame`, `renderGame`, or `hashGameState` deep-equals the argument after the call (typed arrays included), and the argument's hash is unchanged.
**Validates: Requirements 10.6**. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`. 50 runs.

### Property 22: Masks are reduced like the host reduces them (B4)
ID: GS-P22. *For any* game state and any number `m` (negative, fractional, NaN, above 255, with the Start bit), `stepGame(s, m)` and `stepGame(s, toSimMask(m))` give states with equal `hashGameState` and equal `renderGame` output and deep-equal audio event lists.
**Validates: Requirements 10.7**. Generators: `arbRecipe`, `arbButtonLog`, `arbMaskNumber`. 50 runs.

### Property 23: Audio never affects the game (B4)
ID: GS-P23. *For any* game state and any replacement of its `audio` field by another reachable audio state, `stepGame` with the same mask gives next states whose non-audio fields deep-equal each other and framebuffers that are equal.
**Validates: Requirements 10.10**. Generators: `arbRecipe`, `arbButtonLog`. 50 runs.

### Determinism properties
### Property 24: Same recipe, seed, and log give the same game (B4)
ID: GS-P24. *For any* valid recipe, seed, and input log of 0 to 600 masks, two games stepped on the same log have equal `hashGameState` at every frame from 0 to the end, byte-identical framebuffers from `renderGame`, and equal audio event lists; and a copy of the recipe with every object's keys permuted gives the same hashes.
**Validates: Requirements 18.1, 18.7, 18.8**. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`, `arbKeyPermutation`. 50 runs. (Architecture 17: identical hash on every frame.)

### Property 25: Resuming from a snapshot gives the same game (B4)
ID: GS-P25. *For any* valid recipe, seed, input log, and frame `k` from 0 to the end, a `structuredClone` of the state at frame `k`, stepped with the rest of the log, matches the uninterrupted run on `hashGameState` at every later frame, and its audio events match.
**Validates: Requirements 18.2**. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`, `fc.nat`. 50 runs. (Architecture 17: replay from a snapshot.)

### Rule and trigger properties
### Property 26: Rules are evaluated against the state at the start of the rules phase (B5)
ID: GS-P26. *For any* valid recipe, seed, and log, in every frame the set of rules that fire equals the set that an independent oracle (written from the trigger table, reading only the state returned by `stepWithTrace` as `beforeRules`) computes, and no action that applies in the same phase changes that set; the score, health, flags, inventory, and entity changes of a frame are first visible to the next frame's rules phase.
**Validates: Requirements 11.3**. Generators: `arbRecipe` biased to many rules, `arbU32`, `arbButtonLog`. 50 runs.

### Property 27: `button_pressed` fires on rising edges only (B5)
ID: GS-P27. *For any* log of masks and any button except Start, a rule `button_pressed` on that button fires in frame `f` exactly when the bit is set in frame `f` and clear in frame `f - 1` (all clear before the first frame, and the previous mask carries across level starts); holding does not refire.
**Validates: Requirements 11.6**. Generators: probe recipe builder `probeRecipe(trigger)`, `arbButtonLog`, `fc.constantFrom(buttons)`. Counts are read from `ruleFires`. 100 runs.

### Property 28: Once-per-level triggers fire at most once per level start (B5)
ID: GS-P28. *For any* probe recipe with a `game_start`, `score_reached`, `all_collected`, or once `timer` trigger, any seed, and log, the rule fires at most once between level starts, `game_start` fires in the level's first frame, `score_reached` fires in the first frame whose start-of-phase score is at or above the value (including the first frame), `all_collected` fires in the first frame with none of that kind after one existed, and a false condition still uses the firing up.
**Validates: Requirements 11.7, 11.9**. Generators: `probeRecipe(trigger)`, `arbButtonLog`, `arbU32`. 100 runs.

### Property 29: State stays inside its bounds (B4)
ID: GS-P29. *For any* valid recipe, seed, and log, at every frame the score is from 0 to `scoreMax`, every health is from 0 to `healthMax`, the live entity count is at most `liveEntitiesMax`, the inventory length is at most `inventorySlots`, every position is a safe fixed-point integer, and once `outcome` is win or lose it never changes.
**Validates: Requirements 12.11, 12.5**. Generators: `arbRecipe(engine, { atLimit })` with rules that spawn and change health, `arbU32`, `arbButtonLog`. 50 runs.

### Property 30: Scenes are clean (B4)
ID: GS-P30. *For any* valid recipe, seed, and log, the scene built from every frame passes `checkScene` with no issue other than `sprites_over_line_limit`, holds at most `LIMITS.spritesPerScreen` sprites with the player first, and has scroll values inside the level bounds (0 on an axis where the level fits).
**Validates: Requirements 13.3, 13.2, 13.5**. Generators: `arbRecipe`, `arbU32`, `arbButtonLog`. 50 runs.

### Movement properties
### Property 31: The platformer never ends a movement phase inside a blocker (B6)
ID: GS-P31. *For any* valid platformer recipe and any state whose player box overlaps no solid tile and no `wall`, the player movement phase (`movePlayer`) ends with the box overlapping none, at any speed in the named range; a stopped axis ends flush with the blocker edge and zero velocity on that axis.
**Validates: Requirements 14.6, 14.7**. Generators: `arbRecipe("platformer")`, states from stepping `arbButtonLog` with random `player` speed fields at the range edges. 100 runs.

### Property 32: The platformer never jumps without the right to (B6)
ID: GS-P32. *For any* valid platformer recipe and log, in any run of frames between two frames where the player is grounded, the number of upward impulses given in the air is at most 1 and 0 without `double_jump`; no impulse is given in a frame where A is not newly pressed; leaving the ground by walking off an edge leaves the air jump available.
**Validates: Requirements 14.2, 14.3, 14.8**. Generators: `arbRecipe("platformer")` with random abilities, `arbButtonLog`. 100 runs.

### Property 33: The top-down player never overlaps a blocker and stays inside (B6)
ID: GS-P33. *For any* valid top-down recipe, seed, and log, the movement phase never moves the player's box from a position overlapping no blocker (solid tile, live `wall`, live `door`, level edge) to one that overlaps, keeps the position an integer fixed-point value inside the level, moves along at most one axis per frame by at most `walkSpeed`, and when blocked ends exactly flush.
**Validates: Requirements 15.6, 15.2, 15.1**. Generators: `arbRecipe("top_down")`, `arbU32`, `arbButtonLog`. 100 runs.

### Property 34: The catcher player stays inside the level (B6)
ID: GS-P34. *For any* valid catcher recipe, seed, and log, after the player movement phase of every frame the player's whole box is inside the level rectangle, a velocity component pointing into an edge is zero, and an entity whose whole box lies outside the level is gone before the collisions phase.
**Validates: Requirements 16.6, 16.4**. Generators: `arbRecipe("catcher_runner")`, `arbU32`, `arbButtonLog`. 100 runs.

### Battle properties
### Property 35: `applyTurn` is pure and total (B7)
ID: GS-P35. *For any* battle state and any value as the action, `applyTurn` does not throw, does not modify the state or the action, returns equal states on repeated calls, and is the function the local menu, the AI, and `pushTurn` all use.
**Validates: Requirements 17.5, 17.6, 17.4**. Generators: `arbRecipe("battle")`, `arbU32`, `arbTurnAction` (valid and garbage), `arbHostile`. 100 runs.

### Property 36: Invalid turns change nothing (B7)
ID: GS-P36. *For any* battle state and any action that is malformed, names a seat whose turn it is not, names a move the fighter does not have, arrives before the turn has started, or arrives after a result, `applyTurn` returns a state deep-equal to the one it received.
**Validates: Requirements 17.9**. Generators: `arbRecipe("battle")`, `arbTurnAction`, `arbHostile`. 100 runs.

### Property 37: Waiting changes only presentation (B7)
ID: GS-P37. *For any* battle recipe, seed, and any number of frames with any button masks that produce no turn action, the health of both fighters, the seat to act, the turn count, the PRNG state, the flags, and the result are unchanged, and `hashGameState` is unchanged.
**Validates: Requirements 17.10**. Generators: `arbRecipe("battle")`, `arbU32`, masks restricted to buttons that do not select and confirm a move. 100 runs.

### Property 38: Both phones reach the same battle state (B7)
ID: GS-P38. *For any* battle recipe, seed, first seat, and turn log of legal turns (generated by playing random legal moves), a game created with `localSeat` 0 and one with `localSeat` 1, each fed the log through `pushTurn` and stepped with different numbers of idle frames between turns, have equal `hashGameState` after every turn; the turn count equals the number of valid turns applied; exactly one result is recorded when a fighter reaches zero, and it is the same for both; replaying the log on two fresh instances gives equal hashes; and repeating a run gives the same hashes.
**Validates: Requirements 17.7, 17.11, 17.12, 17.13**. Generators: `arbRecipe("battle")`, `arbU32`, `arbSeat`, `arbLegalTurnLog`, `fc.nat` idle frames. 100 runs.

### Catalog properties
### Property 39: The catalog does not depend on order or key order (B8)
ID: GS-P39. *For any* valid templates and any permutation of the entry list and key order inside every file, `buildCatalog` returns deep-equal catalogs (templates sorted by id, equal `canonical`, equal `contentHash`), and leaves the entries unmodified.
**Validates: Requirements 19.4, 19.8**. Generators: `arbTemplateFile`, `fc.shuffledSubarray`, `arbKeyPermutation`.

### Property 40: The catalog builder is total (B8)
ID: GS-P40. *For any* list of entries whose file names are any strings and contents any JSON values, `buildCatalog` returns ok or an error result listing every bad file, never throws, and gives equal results twice.
**Validates: Requirements 19.6, 19.2, 19.3**. Generators: `fc.array(fc.record({ fileName: fc.string(), content: arbJson }))`, plus corrupted valid files.

### Property 41: Any change to a template changes the catalog hash (B8)
ID: GS-P41. *For any* valid catalog and any single change (one metadata field, one recipe value, a template added or removed), the catalog's `canonical` string differs from the original's, and so does `contentHash` of it.
**Validates: Requirements 19.7**. Generators: `arbCatalogChange`. (Equality of `canonical` is exact; the hash check can fail only by a 2^-64 collision, which the test treats as a failure to investigate.)

### Generator properties
### Property 42: Generators are valid and reproducible (B9)
ID: GS-P42. *For any* fast-check seed and arguments, `arbRecipe` yields values `validateRecipe` accepts with the requested engine, running a generator twice with the same seed gives identical values, `arbMalformedOps` yields lists that `applyOps` rejects with an error code, and a module that imports only the schema main entry does not load fast-check or the testing entry. Separate coverage tests (not properties) count: over 100 `arbRecipe(atLimit)` recipes each limit in R3 and 3.3 is hit exactly once or more (22.3); over 1,000 `arbEditOps` lists at least **60%** are accepted by `applyOps` (22.5; the generator aims for about 80%, the floor leaves room for ops that fail on a reached limit); over 1,000 `arbMalformedOps` lists each malformed kind in 22.7 appears at least once.
**Validates: Requirements 22.2, 22.4, 22.6, 22.9** (and 22.3, 22.5, 22.7 by the coverage tests). Generators: the generators themselves.

### Traceability: every (all inputs) criterion
| Criterion | Property | Criterion | Property |
|---|---|---|---|
| 2.18 | GS-P12 | 11.3 | GS-P26 |
| 3.4 | GS-P7 | 11.6 | GS-P27 |
| 4.1, 4.2 | GS-P3 | 11.7 | GS-P28 |
| 4.4, 4.5, 4.8, 4.9 | GS-P4 | 12.11 | GS-P29 |
| 4.10, 5.2, 5.3 | GS-P2 | 13.3 | GS-P30 |
| 5.1, 5.12, 5.14 | GS-P1 | 14.6 | GS-P31 |
| 5.4 | GS-P5 | 15.6 | GS-P33 |
| 6.6, 6.7, 6.11 | GS-P13 | 16.6 | GS-P34 |
| 6.12 | GS-P14 | 17.5 | GS-P35 |
| 7.1, 7.2, 7.3, 7.5, 7.13 | GS-P15 | 17.7, 17.13 | GS-P38 |
| 7.4 | GS-P16 | 17.9 | GS-P36 |
| 8.2, 8.7, 8.11 | GS-P9 | 17.10 | GS-P37 |
| 10.3 | GS-P18 | 18.1, 18.7, 18.8 | GS-P24 |
| 10.4 | GS-P19 | 18.2 | GS-P25 |
| 10.5 | GS-P20 | 18.3 | GS-P20 |
| 10.6 | GS-P21 | 18.4 | GS-P19 |
| 10.7 | GS-P22 | 19.4, 19.8 | GS-P39 |
| 10.10 | GS-P23 | 19.6 | GS-P40 |
| 22.2 | GS-P2, GS-P42 | 22.4 | GS-P15, GS-P42 |

### Not properties: example, unit, and integration tests
| Requirement | Test |
|---|---|
| R1 (1.1 to 1.9) | Vocabulary test: lists and matrix against console-spec.md (parsed from the file), duplicate and missing ids, frozen arrays throw on write, `Object.isFrozen` deep; matrix well-formedness (1.5, 1.6) |
| 1.10, 1.11 | Example: battle moves use existing action ids only; last task checks the console-spec and ai-edit-rules lists |
| 2.1, 2.4 to 2.17 | Unit tests per field table row (accept and reject examples), per-kind settings table, `maxLimitRecipe` accepted for every engine (3.2) |
| 3.1, 3.7 | Constants test: values, frozen, `placementsPerLevelMax === liveEntitiesMax` |
| 3.6 | Max-limit size measurement, `it.skip` until CF ships |
| 4.3, 4.6, 4.7 | Range constants test; `GLYPHS` import check; `show_text` with brace, angle, dollar, slash text draws literally |
| 7.9, 7.10, 7.11, 7.12, 7.16 | Typecheck test (`@ts-expect-error` for a missing context member); `switch_template` examples; dangling `remove` examples and the repair case; purity by construction; stand-in functions pass the examples |
| 8.1, 8.4, 8.6, 8.8 to 8.10 | Registry test: `ENGINE_BEHAVIORS[e].length === NEWEST_ENGINE_VERSION[e]`, old golden hashes still match |
| 9.1 to 9.8 | JSON Schema staleness, enums, strictness, determinism, failure on an unrepresentable construct, and the three "parser accepts, `applyOps` rejects" examples |
| 10.1, 10.2, 10.8, 10.9, 10.11 | API shape tests; `// @ts-expect-error` for an unchecked recipe; `rngNext === rngNext` from console; main entry exports no cast helper |
| 11.1, 11.2, 11.4, 11.5, 11.8 to 11.13 | Frame-phase order test with a trace; one example per trigger and edge rule; spawn index order |
| 12.1 to 12.4, 12.6 to 12.10, 12.12, 12.13 | One example per action and edge case (D-62), the entity behavior table |
| 13.1, 13.4 to 13.8 | Render examples, HUD digit and wrap examples, audio command examples, unknown audio slot skipped |
| 14.1 to 14.5, 14.8; 15.1 to 15.5; 16.1 to 16.5; 17.1 to 17.4, 17.6, 17.8, 17.11, 17.12 | Examples per rule |
| 18.5, 18.6, 18.9 | Determinism lint plus the guard self-test; array iteration review |
| 19.1, 19.2, 19.3, 19.5, 19.9 | One example per failure kind; no `templates/` import in `packages/` (a test scans imports); build fails on a bad file |
| 20, 21 | Health suite (integration), golden hashes, logs, template content review (manual) |
| 22.1, 22.3, 22.5 to 22.8 | Coverage tests and entry-point tests in GS-P42 |
| 23 | Manual measurement script |

## Testing Strategy
**Dual approach.** Unit tests cover the field tables, each rule, and each edge case; property tests cover the universal statements above. Both are needed: examples pin exact codes and paths, properties find the cases no one thought of.

| Layer | Where | What |
|---|---|---|
| Unit | `*.test.ts` next to code | Field tables, error codes, behavior tables, API shapes, one example per trigger and action |
| Property | `*.prop.test.ts` next to code | GS-P1 to GS-P42, fast-check, 100 runs (50 where a run steps up to 600 frames), tag format below |
| Vocabulary test | `packages/schema/src/vocabulary.test.ts` | Lists and matrix against console-spec.md |
| JSON Schema | `packages/schema/src/json-schema.test.ts` | Staleness, enums, strictness, determinism |
| Health suite | `tests/template-health/health.test.ts` | Catalog build, two 600-frame boots per template, contract check, goldens, win and lose logs, Start-free logs |
| Golden hashes | `tests/golden/*.json` | Per template, engine version, and log |
| Determinism lint | Biome override on `packages/engines/src/**` plus the guard self-test | Banned clock, `Math.random`, `Math.sin` and the rest, `**` (18.9) |
| Contract check | inside GS-P20 and the health suite | `checkSimulationContract` |
| Manual | `templates/PLAYTESTS.md`, `tests/perf/measure.ts` | Play tests and content review (human, never automated); performance on a laptop; phone and Worker numbers belong to other specs |

**Property test configuration.** Minimum 100 iterations per property, except where a single run steps up to 600 frames (50 iterations, so a property finishes in seconds, and the seeded logs still cover long runs). Each test carries a comment: `Feature: game-schema-and-template-system, Property <n>: <statement>`, and its name starts with `GS-P<n>`. Each property is one test. Library: fast-check (already chosen in tech-conventions).

**Commands.** `pnpm vitest run` once per package, never watch mode: `pnpm --filter @retrogenie/schema test`, `pnpm --filter @retrogenie/engines test`, `pnpm --filter tests test` (or the root script). `pnpm gen:json-schema` regenerates the JSON Schema files; `pnpm golden:update` regenerates golden hashes (a person runs it). Because these exceed 3 seconds, agents run them with `control_bash_process` (shell-command-usage.md).

**Regression policy.** When a property finds a bug, the shrunk counterexample is kept as a unit test named after the property, and logged in `docs/kiro/pbt-catches.md`.

**Test grouping for tasks** (D-70):
| Batch | Properties | File |
|---|---|---|
| B1 | GS-P2, P3, P4, P5 | `recipe.prop.test.ts` |
| B2 | GS-P1, P6, P7, P8, P9, P10 | `validate.prop.test.ts` |
| B3 | GS-P13 to P17 | `ops.prop.test.ts` |
| B4 | GS-P18 to P25, P29, P30 | `engine-core.prop.test.ts` (split into two files if it exceeds a review sitting) |
| B5 | GS-P26, P27, P28 | `triggers.prop.test.ts` |
| B6 | GS-P31 to P34 | `movement.prop.test.ts` |
| B7 | GS-P35 to P38 | `battle.prop.test.ts` |
| B8 | GS-P11, P12, P39, P40, P41 | `catalog.prop.test.ts`, `assets-convert.prop.test.ts` |
| B9 | GS-P42 | `testing/generators.prop.test.ts` |

**Deferred.** GS-P8 does not depend on CF (it injects fake size functions). The only CF-dependent test is the 3.6 max-limit measurement (`it.skip`). GS-P10 is vacuous until the first schema bump.

**Generators.** `arbRecipe(engine?, { atLimit?: boolean | LimitName })` builds recipes bottom-up: pick ids, then tile assets, art slots, entity definitions that point at existing art, rules whose parameters point at existing ids and use only matrix-allowed vocabulary for the engine, levels whose rows use the legend, placements inside the level, and goals; every recipe is passed through `validateRecipe` before it is returned, so the type is honest (10.11). With `atLimit`, a counted collection is generated at exactly its limit (tiles and sounds at the console bank limits, level cells summing to `levelCellsTotalMax`, strings at their length limit). `maxLimitRecipe(engine)` is the same builder with a fixed seed and no randomness library (a small local xorshift, because `schema` may not import the console PRNG at runtime). `arbEditOps(recipe, ctx)` picks from a catalogue of valid-by-construction edits (set an ability list, add a placement, add an entity definition with its art, remove an unreferenced entry, switch template) so that most lists are accepted. `arbMalformedOps` produces the kinds in 22.7. Shrinking: recipes shrink by dropping entries from collections (the builder keeps references valid by construction through `fc.letrec`-style dependent generation), which keeps counterexamples small. The module split `@retrogenie/schema/testing` keeps fast-check out of app bundles (22.6).

## Versioning
| What | Rule in this design |
|---|---|
| `schemaVersion` | `CURRENT_SCHEMA_VERSION = 1`. A recipe shape change bumps it, adds `MIGRATIONS` entry, and a test for the previous version (8.4). Newer is rejected with `newer_schema_version`. |
| `engineVersion` | Every engine starts at 1. A behavior change adds a behavior table entry, new golden hashes for the new version, and leaves old goldens passing (8.9, 20.7). |
| `defHash` and golden `contentHash` | A golden file records the template's content hash, so editing a template without updating its goldens fails (20.5). |
| Console freeze | The console's frozen behavior (renderer, fixed-point, PRNG, hash) is used as is; a console change that alters output is a new console behavior selected by `engineVersion` (console design, Versioning). |
| Catalog | `contentHash(catalog.canonical)` is the catalog version that hosts compare (architecture 19). |

## Performance
Measured by hand, not gated (R23, D-49). Per-frame `stepGame` plus `renderGame` budget: 4 ms on a mid-range phone, from architecture section 20. Design points that serve it: `cloneDynamic` copies at most 64 small entities and a few arrays; `def` is shared; solid lookup is a `Uint8Array` read; pair tests run only where a rule or pickup needs them (at most 64 × 64 / 2 pairs); the scene builder reuses the per-level `cells`; `hashGameState` builds one number array of a few hundred entries and runs only when asked. Validation: the gates bound reads to the limit table, Zod runs once per recipe, and the schema objects are built once at module load (their construction cost is part of the Worker startup measurement, which belongs to CF or the API shell, section 23 row 10).

## Open decisions and what the design assumes
| ID | Status | Assumed | What flips if the human changes it |
|---|---|---|---|
| D-03 Zod 4 | decided | `z.strictObject`, `z.toJSONSchema`, per-schema `error` functions | A different library changes the schema fragments and the generator script only |
| D-11 minimal `if` | decided | one optional condition per rule | none |
| D-13 fixed-point | decided | Q23.8 with console `fx*` | none |
| D-15 restricted ops | decided | `set`, `add`, `remove`, `switch_template` | none |
| D-23 catalog passed in | decided | `buildCatalog` and `TemplateCatalog` | none |
| D-24 shared services in console | decided | `rngNext`, `hashWords` from console | none |
| D-36 `engineVersion` | decided | behavior tables per version | none |
| D-41, D-42, D-43 | decided | Start stripped by the host; glyph set; presets by id | none |
| D-55 battle data | decided | two fighters, moves as action lists, turn loop in engine | none |
| D-56 assets in recipe | decided | `assets` array in the recipe | none |
| D-57 inventory | decided | definition ids in a fixed array | none |
| D-58 four templates | decided | the four in "Content of the four starter templates" | more templates are data only |
| D-59 level size | decided | 8 levels, 128 × 64, 16,384 cells total | Only the numbers in `SCHEMA_LIMITS`; rows and tests read them by name. The max-limit recipe changes size. |
| D-60 counts, texts, ranges | decided | R3 table plus `goalsMax`, `screenShakeFramesMax` and the fixed-point ranges above | The numbers only. Walk and jump feel in the templates is retuned. |
| D-61 support matrix | decided | the matrix above | Changing a cell changes the matrix table, the vocabulary test, the JSON Schema enums by engine, and the templates that use it. `flap` in the platformer would need a platformer rule set (R14 extension). |
| D-62 edge rules | decided | skip a `spawn` at the limit, first outcome wins, full inventory leaves the item, first `change_level` wins | The engine action code and its example tests |
| D-63 label styles | decided | six ids in "Vocabulary" | One list and the skin enum |

**Design proposals now decided** (2026-11-15, recorded in `docs/decisions.md`): D-64 tile JSON form is 8 digit strings; D-65 catalog `canonical` string in `schema` plus `engines.contentHash`; D-66 audio state excluded from `hashGameState`; D-67 string-row tile maps with a legend; D-68 per-engine hash field lists (battle logical state only); D-69 `applyOps` errors and the `limit_*` code family; D-70 test batches B1 to B9.

## Open points
| # | Point | Next step |
|---|---|---|
| O-1 | Zod 4 per-parse and per-schema `error` functions and `issue.input` are used to map issues to codes. Confirm on the pinned version at scaffold. | Scaffold task: write the mapper test first |
| O-2 | The recipe Zod schema is built at module load. Measure the Worker startup cost. | Spec CF or the API shell, with architecture section 23 row 10 |
| O-3 | The battle recipe carries a player block it does not use for movement. **Decided:** `player` stays required for every engine (R2.3), with `abilities: []` in battle. Making it optional was rejected. | Closed |
| O-4 | JSON Schema validation by a library (for example ajv) would add a dependency. Not added. | Human, only if a host needs to validate without Zod |
| O-5 | Workers AI structured output with a large `$defs` document is unverified. | Spec AI, with D-07's go/no-go test |
| O-6 | `ghost-flap` was planned as a platformer template, but `flap` is catcher-only in the matrix. | Update `template-authoring-guide.md` when that template is added |
| O-7 | The stand-in `encodedSize` is an estimate. Starter templates are far below the caps, so it does not decide anything for them. | Replace when CF ships (one file in `tests/`) |
| O-8 | `screen_shake` is invisible on levels that do not scroll (RC-3). **Accepted:** the scroll clamp wins (R13.5 says so). | Closed |

## Requirement change requests
All ten were applied to `requirements.md` on 2026-11-16 (the orchestrator's decisions are noted). No criterion number moved: new text was added inside existing criteria, and the new criterion is 2.19.
| # | Requirement | Request | Status |
|---|---|---|---|
| RC-1 | 5.11, 21.3, 2.3 | `battle` is exempt from the win and lose path check (5.11) and from 21.3: the built-in result (17.11) is the ending, and `win` and `lose` actions are not in the battle matrix because they are seat-relative (breaks 17.7). `player` stays required for every engine (the optional-player idea was rejected, O-3). | Applied |
| RC-2 | 10.8 | Audio is in no hash. The battle hash covers only the logical state listed in this design. Presentation and control fields are the only other exceptions to "every field `stepGame` or `renderGame` reads". 10.10 and 17.13 unchanged and consistent. | Applied |
| RC-3 | 13.5 | The design clamps: `screen_shake` is limited by the scroll clamp. A note was added to 13.5. | Applied (accepted, O-8 closed) |
| RC-4 | R3, 3.3, 3.5 | Added `goalsMax` (4), `screenShakeFramesMax` (30), `cartridgeDecompressedMax` (524,288, architecture section 20) and `cartridgeCompressedMax` (65,536, D-12) to the R3 table and the 3.5 rules. 3.3 now says the sound effect count is the sfx assets plus the distinct presets named by audio slots, as this design states. D-60 in `docs/decisions.md` lists the new names (still proposed). | Applied |
| RC-5 | 6.3, 2.14 | "Actions of a rule" removed from the addable collections. Rule and move action lists are replaced whole through `set` on `actions`. | Applied |
| RC-6 | 2.3 | Player movement fields named: `walkSpeed`, `runSpeed`, `jumpStrength`, `flapStrength`, `gravity`. | Applied |
| RC-7 | 2.8 | The sentence about a JSON form for sound values dropped. | Applied |
| RC-8 | 2.10, 2.19 | Audio slot shape `{ id, asset, preset }` in 2.10. New 2.19 names tile-unit positions, `spawn.spreadX`, and the match and selector types. | Applied |
| RC-9 | 17.6 | Battle API named: `createBattle`, `applyTurn`, `pushTurn`. | Applied |
| RC-10 | 19.2 | The catalog result holds `canonical`; `contentHash` is `engines.contentHash(catalog.canonical)`. | Applied |

## Architecture changes
`docs/architecture.md` is edited in the same change as this design: section 8 (assets belong to the recipe, ER diagram and Asset row), section 9 (the asset-table paragraph and the `ctx` description), section 5 (the `applyOps` context sketch in the D-23 paragraph), and section 23 rows 1, 2, 5, and 17 (closed). The README holds copies of sections 4, 5, 10, 11, 13, and 18 only; the section 5 edit is prose, not the diagram, so no README copy changes.
