# Design: game-schema-and-template-system (GS), revision 2 (Arcade)

**Status:** revised 2026-11-16 (pivot, D-72 to D-77). The four-engine design is archived in `docs/archive/gs-v1-four-engines/design.md`.
**Requirements:** [requirements.md](requirements.md) (14 requirements).
**Follows:** `docs/architecture.md` sections 5 (packages), 6 (components), 7 (frame loop), 8 (game model), 9 (one edit path), 17 (testing), 22 (spec map).
**Owns:** `packages/schema`, `packages/engines`, `templates/` (seed recipes), and the seed health test in `tests/`.
**Depends on:** console-runtime (CR), done.
**Decisions used:** L-02, L-04, D-03, D-08, D-09, D-11, D-13, D-15, D-16, D-23, D-24, D-41, D-42, D-43, D-56, D-57, D-62, D-63, D-64, D-67, D-69, D-72 to D-77. D-77 (new limit values) is proposed.

## Overview
A RetroGenie game is a recipe: plain JSON. `packages/schema` defines that JSON once in Zod 4 and derives the types, the validator, the edit operations, the JSON Schema for the genie and the MCP server, and the shared test generators. `packages/engines` holds one engine, the **Arcade Behavior Engine**, that turns a validated recipe into a running game. `templates/` holds four seed recipes, and `tests/` holds the health test that validates and boots each one.

**Why one engine.** The first revision had four genre engines (platformer, top-down, catcher-runner, battle). Their play patterns differ in a few settings: whether gravity pulls, how the player is steered, and how things move. The Arcade engine makes those settings recipe data: a control style, a world gravity, and per-entity behaviors. A genre then comes from a combination, so the genie can compose a game that no template covers ("two cats racing for pizza", "a flappy ghost that dashes through walls") without a new engine. The shelved engines are in `docs/deferred.md`.

Four ideas carry the design:
1. **One edit path.** `applyOps` is the only way a recipe changes. It copies the recipe, applies the ops, validates the whole result, and returns a recipe or errors. A whole new game is one `compose` op, so a composed game takes the same path as a one-field edit.
2. **One validated type.** `validateRecipe` is the only function that returns a `ValidRecipe` (a branded type). `createGame` accepts only that type.
3. **Pure, flat game state.** `GameState` is plain data. `stepGame` copies the dynamic part, mutates the copy, and returns it, so snapshots, hashes, and replays are simple.
4. **Everything is a number or a short id.** Positions and speeds are fixed-point integers, ids are snake_case strings, tile maps are strings, and nothing depends on object key order.

### What each package contributes
| Package | Contents | Imports from console |
|---|---|---|
| `schema` | Vocabulary, support matrix, compatibility tables, limits, Zod recipe schema, validator, edit ops, `applyOps`, JSON Schema data, stand-in size functions, generators | Constants and types only: `LIMITS`, `GLYPHS`, `PALETTES`, `SFX_PRESETS`, `CELL_HOLD`, `CELL_REST`, `Result`, sound types |
| `engines` | Asset converter, `compileRecipe`, `createGame`, `stepGame`, `renderGame`, `hashGameState`, the `simulation` object | Runtime: `fx*` helpers, `rngNext`, `rngInt`, `hashWords`, `toSimMask`, `pressedEdges`, `BUTTON`, `renderScene`, `metaSprite`, `withHudText`, `audioStep`, `packTile` |
| `templates/` | `haunted-forest-runner.json`, `crypt-crawler.json`, `falling-pumpkins.json`, `cat-pizza-race.json`, `PLAYTESTS.md` | none (data) |
| `tests/` | Seed health test | all packages |

## Architecture

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph gsSchema["packages/schema"]
        sVocab["vocabulary and tables"]
        sZod["Zod recipe schema"]
        sValidate["validateRecipe"]
        sOps["op parser and applyOps"]
        sJson["JSON Schema data"]
    end
    subgraph gsEngines["packages/engines"]
        eCompile["compileRecipe and assets"]
        eStep["stepGame phases"]
        eRender["renderGame scene"]
        eHash["hashGameState"]
    end
    gsConsole["packages/console"]
    gsSeeds[("templates/ seed JSON")]
    gsTests["tests/ health test"]

    sVocab --> sZod
    sZod --> sValidate
    sZod --> sJson
    sValidate --> sOps
    sValidate -->|"ValidRecipe"| eCompile
    eCompile --> eStep
    eStep --> eRender
    eStep --> eHash
    eRender -->|"scene"| gsConsole
    eStep -->|"rng, hash, fixed-point"| gsConsole
    gsSeeds -->|"validate and boot"| gsTests
    gsTests --> sValidate
    gsTests --> eStep
```

### One edit path
```
op list (any source)  ->  parseOps (shape, paths, limits)  ->  applyOps:
    copy recipe -> start op replaces copy -> apply ops in order -> validateRecipe (final copy only)
    -> `{ ok: true, value }` | `{ ok: false, error }` (D-82)
```
`compose` and `switch_template` are start ops: they may only be first, and at most one per list. After a start op, ordinary ops may refine the result. A host never writes the recipe except with the `value` from an ok result.

### Frame phases
`stepGame` runs these phases once each, in order (R8.1):

| # | Phase | What happens |
|---|---|---|
| 1 | Input | Reduce the mask, find newly pressed buttons, advance the frame counters. |
| 2 | Player movement | Control style, abilities (jump, dash, phase, shoot), world gravity, swept move. |
| 3 | Entity movement | Behaviors in spawn order, entity gravity, swept moves, removal outside the level. |
| 4 | Spawners | Spawner timers create entities into the spawn queue. |
| 5 | Collisions | Overlaps become events (touch, area, pickups, hurt). |
| 6 | Rules | Built-in role reactions first, then each recipe rule once in recipe order, all against the state at the start of the phase. Actions go to a queue. The queue is applied in order. |
| 7 | Spawn and destroy queues | `spawn`, `destroy`, pickups, and spawner creations apply. Removals record `entity_destroyed` events for the next frame. |
| 8 | Win and lose | `win` and `lose` actions have set the outcome already; then goals are checked in recipe order. |
| 9 | Level change | The first queued `change_level` starts that level. |
Then the audio step runs once.

### Decision summary
| Question | Choice | Why |
|---|---|---|
| Engines | One, `engine: "arcade"` (D-72) | Genre comes from settings and behaviors, so the genie can compose new games. |
| Entity reactions | A `role` per entity plus rules | Coins, hazards, and walls need no rule; rules handle everything else. Recipes stay short. |
| Score | Counters, the first is the score | A race needs two numbers (`me`, `rival`). One generic block covers score, races, and waves. |
| Waves | Per-level spawners | "Pumpkins fall from the sky" is the commonest arcade wish; a block is safer than a hand-written timer rule. |
| New game from a wish | `compose` op (D-76) | One path, one validator, atomic. |
| Versions | `schemaVersion` and `engineVersion` fields only | Migrations and old-engine behavior are deferred; the fields keep the door open. |
| Seeds | Four JSON files, no catalog hash | The genie needs few-shot examples; a content hash and golden hashes are deferred. |
| Frame-start snapshot for rules | Kept from revision 1 | Rule order never changes which rules fire, so the genie can add rules in any order. |

## Components and Interfaces

### Package layout
```
packages/schema/src/
  vocabulary.ts            lists, SUPPORT_MATRIX, KIND_ROLES, CONTROL_ABILITIES, KIND_BEHAVIORS (no Zod)
  limits.ts                SCHEMA_LIMITS, fixed-point ranges, limit codes
  errors.ts                ErrorCode union, EditError, Result helpers
  primitives.ts            id(), templateId(), text(), intIn()
  recipe.ts                the Zod recipe schema and Recipe type
  validate.ts              validateRecipe, ValidRecipe brand, semantic checks
  ops.ts                   op schemas, parseOps
  apply.ts                 applyOps, EditContext, SizeFns
  stand-in.ts              stand-in size functions (own entry)
  json-schema.ts           reads generated/json-schema.json (data only)
  generated/               build output (committed)
  testing/                 arbRecipe, arbHostile, arbEditOps, arbMalformedOps (own entry)
packages/engines/src/
  assets.ts                convertAssets: JSON tiles and sounds to console data
  compile.ts               compileRecipe: ids resolved to numbers, immutable
  state.ts                 GameState, createGame, hashGameState
  step.ts                  stepGame and the phase functions
  player.ts                control styles and abilities
  entities.ts              behaviors, gravity, blockers, roles
  collide.ts               boxes, swept moves, pair order, events
  rules.ts                 triggers, conditions, actions, queue
  scene.ts                 renderGame, HUD, scroll
  index.ts                 named exports and `simulation`
templates/                 four seed recipes and PLAYTESTS.md
tests/seeds.test.ts        the health test
```

### Vocabulary and compatibility tables (R1)
Lists are `Object.freeze`d arrays in console-spec.md order. Writes throw in strict mode (R1.4); tables are frozen two levels deep by `deepFreeze`.

| List | Ids |
|---|---|
| `ENGINE_IDS` | `arcade` |
| `CONTROL_STYLES` | `platform`, `four_way`, `flap`, `auto_run` |
| `ABILITIES` | `jump`, `double_jump`, `dash`, `phase`, `shoot` |
| `ENTITY_KINDS` | `enemy`, `coin`, `door`, `key`, `ghost`, `wall`, `projectile`, `item` |
| `ROLES` | `hazard`, `collectible`, `solid`, `neutral` |
| `BEHAVIORS` | `drift`, `patrol`, `wander`, `seek`, `flee`, `bounce`, `shoot`, `lifetime` |
| `TRIGGERS` | `game_start`, `button_pressed`, `touch`, `timer`, `health_zero`, `counter_reached`, `area_entered`, `all_collected`, `entity_destroyed` |
| `CONDITIONS` | `flag_is`, `has_item` |
| `ACTIONS` | `add_counter`, `set_counter`, `change_health`, `spawn`, `destroy`, `set_velocity`, `teleport`, `play_sound`, `show_text`, `set_flag`, `change_level`, `set_gravity`, `toggle_ability`, `screen_shake`, `win`, `lose` |
| `WIN_GOALS` | `collect_all`, `reach_exit`, `survive`, `reach_counter` |
| `LOSE_GOALS` | `health_zero`, `timer_out`, `reach_counter` |
| `LABEL_STYLE_IDS` (D-63) | `haunted_manor`, `pumpkin_patch`, `crypt_stone`, `moonlit_forest`, `candle_glow`, `plain_cart` |

**Support matrix.** `SUPPORT_MATRIX` has one row, `arcade`, listing every id of every list. It keeps the shape of revision 1 so a deferred engine returns as another row with a narrower list.

**Compatibility tables** (the real constraints in v1):
| Table | Contents |
|---|---|
| `KIND_ROLES` | `enemy`: `hazard`, `neutral`. `ghost`: `hazard`, `neutral`. `projectile`: `hazard`, `neutral`. `coin`: `collectible`, `neutral`. `item`: `collectible`, `neutral`. `key`: `collectible`, `neutral`. `door`: `solid`. `wall`: `solid`. |
| `CONTROL_ABILITIES` | `platform`: `jump`, `double_jump`, `dash`, `phase`, `shoot`. `auto_run`: `jump`, `double_jump`, `dash`, `phase`, `shoot`. `flap`: `dash`, `phase`, `shoot`. `four_way`: `dash`, `phase`, `shoot`. |
| `KIND_BEHAVIORS` | `enemy`, `ghost`, `coin`, `item`, `key`: all eight behaviors. `projectile`: `lifetime` only. `door`, `wall`: none. |

**Cross-checks in the validator** (R4.8): `double_jump` needs `jump`; `dash` and `shoot` are never both in `abilities`; a `shoot` ability, or a rule that turns `shoot` on, needs `projectileDef` to name a definition of kind `projectile`.

### Limits (R3, D-59, D-60, D-77)
`SCHEMA_LIMITS` is `Object.freeze` of this table. Revision 1 values keep their decisions; new values are D-77 (proposed).

| Name | Value | Source |
|---|---|---|
| `levelsMax` | 8 | D-59 |
| `levelWidthMax` | 128 tiles | D-59 |
| `levelHeightMax` | 64 tiles | D-59 |
| `levelCellsTotalMax` | 16,384 cells over all levels | D-59 |
| `entityDefsMax` | 32 | D-60 |
| `placementsPerLevelMax` | 64 (equals `liveEntitiesMax`) | D-60 |
| `areasPerLevelMax` | 16 | D-60 |
| `rulesMax` | 64 | D-60 |
| `actionsPerRuleMax` | 8 | D-60 |
| `artSlotsMax` | 48 | D-60 |
| `artFramesMax` | 4 | D-60 |
| `audioSlotsMax` | 40 | D-60 |
| `flagsMax` | 32 | D-60 |
| `inventorySlots` | 8 | D-60 |
| `liveEntitiesMax` | 64 | D-60 |
| `opsPerEditMax` | 64 | D-60 |
| `titleLengthMax` | 20 characters | D-60 |
| `textLengthMax` | 60 characters | D-60 |
| `idLengthMax` | 24 characters | D-60 |
| `scoreMax` | 999,999 | D-60 |
| `healthMax` | 99 | D-60 |
| `timerFramesMax` | 36,000 frames | D-60 |
| `goalsMax` | 4 per list | D-60 |
| `screenShakeFramesMax` | 30 frames | D-60 |
| `cartridgeDecompressedMax` | 524,288 bytes | architecture section 20 |
| `cartridgeCompressedMax` | 65,536 bytes | D-12 |
| `countersMax` | 4 | D-77 |
| `counterLabelMax` | 6 characters | D-77 |
| `behaviorsPerEntityMax` | 3 | D-77 |
| `spawnersPerLevelMax` | 4 | D-77 |
| `wanderFramesMax` | 120 frames | D-77 |
| `dashFramesMax` | 30 frames | D-77 |

Limit codes are `limit_<snake_name>`, generated from the names in `SCHEMA_LIMITS` and the console limits the schema enforces. Limits kept in `docs/archive/gs-v1-four-engines/` for battle (`movesPerFighterMax`, `nameLengthMax`) are not exported in v1 and return with the battle engine.

**Fixed-point ranges (D-60).** Q23.8 per frame; 256 units is 1 pixel.
| Name | Range (units) | Pixels per frame | Used by |
|---|---|---|---|
| `speed` | 0 to 1024 | 0 to 4 | `walkSpeed`, `runSpeed`, behavior `speed` |
| `velocity` | -2048 to 2048 | -8 to 8 | `drift` and `bounce` `vx` `vy`, `set_velocity`, `dashSpeed`, `projectileSpeed` (0 to 2048) |
| `gravity` | 0 to 128 | 0 to 0.5 | `world.gravity`, `set_gravity` |
| `strength` | 0 to 1536 | 0 to 6 | `jumpStrength`, `flapStrength` |
Reference feel: gravity 32 and jump 768 give an apex of 36 px (4.5 tiles) after 24 frames. Every speed after clamping is at most 8 px per frame, so a swept move reads at most 3 tile columns or rows for an 8 px box and 4 for a 16 px box.

**Engine constants** (pinned by `engineVersion` 1): `HURT_FRAMES` 60 (the hurt window), `DASH_COOLDOWN_FRAMES` 20, `SHOOT_COOLDOWN_FRAMES` 15, `ANIM_FRAMES` 8, `PROJECTILE_OFFSET` 8 pixels in front of the player.

### Recipe shape (R2)
All Zod objects are `z.strictObject`. Numbers are `intIn(min, max)`. JSON keys are camelCase and ids are snake_case. `Recipe` is `z.input` equal to `z.output` (no transforms, no defaults).

**Primitives**
| Name | Rule | Error code |
|---|---|---|
| `id()` | 1 to `idLengthMax`, starts `[a-z]`, then `[a-z0-9]` with single `_`, no trailing `_` | `bad_id`, `limit_id_length_max` |
| `templateId()` | the same with `-` | `bad_template_id` |
| `text(max)` | 1 to `max` characters, each in `GLYPHS` | `bad_text`, `limit_*` |
| `intIn(a, b)` | integer in range | `bad_number`, `out_of_range`, or `limit_*` |

**Top level**
| Field | Type |
|---|---|
| `schemaVersion` | int, at least 1 (current 1) |
| `engine` | `"arcade"` |
| `engineVersion` | int, at least 1 (current 1) |
| `templateId` | `templateId()`; the seed this game started from. Not checked against the catalog, so a remix of a retired seed opens. |
| `title` | `text(titleLengthMax)` |
| `world` | `{ gravity, wrap }` |
| `player` | Player |
| `counters` | Counter[], 1 to `countersMax` |
| `entityDefs` | EntityDef[], max `entityDefsMax` |
| `rules` | Rule[], max `rulesMax` |
| `winGoals`, `loseGoals` | Goal[], max `goalsMax` each |
| `levels` | Level[], 1 to `levelsMax` |
| `assets` | Asset[] |
| `artSlots`, `audioSlots` | ArtSlot[], AudioSlot[] |
| `skin` | `{ palette, labelStyle }` |
| `startingItems` | id[], max `inventorySlots` |

**Player**
| Field | Type | Notes |
|---|---|---|
| `control` | control style | |
| `abilities` | ability[], no duplicates | |
| `health` | 1 to `healthMax` | |
| `size` | 8 or 16 | |
| `artSlot` | id | |
| `walkSpeed`, `runSpeed` | `speed` range | `walkSpeed` for `platform`, `flap`, `four_way`; `runSpeed` for `auto_run` |
| `jumpStrength`, `flapStrength` | `strength` range | stored positive, applied upward |
| `dashSpeed` | `velocity` range, 0 to 2048 | |
| `dashFrames` | 1 to `dashFramesMax` | |
| `projectileSpeed` | 0 to 2048 | |
| `projectileDef` | id or `null` | entity definition of kind `projectile` |
Every field is required whatever the control style (unused ones hold a harmless value), so `toggle_ability` and edits never create a missing field.

**Counter** `{ id, label, start, max }`: `label` is `text(counterLabelMax)`, `start` from 0 to `max` (D-79: `start` must not exceed `max`), `max` from 1 to `scoreMax`. `counters[0]` is the score.

**EntityDef** `{ id, kind, role, size, artSlot, gravity, health, damage, reward, behaviors }`.
| Field | Rule |
|---|---|
| `kind` | an entity kind; `role` must be in `KIND_ROLES[kind]` |
| `role` | `hazard`, `collectible`, `solid`, or `neutral` |
| `health` | 1 to `healthMax`; hit points of a `hazard` shot by a projectile |
| `damage` | 0 to `healthMax`; at least 1 exactly when `role` is `hazard` (`role_fields_mismatch`) |
| `reward` | `{ counter, amount }` or `null`; non-null exactly when `kind` is `coin` and `role` is `collectible`. Kinds `item` and `key` go to the inventory instead |
| `gravity` | boolean; false for `solid` roles |
| `behaviors` | 0 to `behaviorsPerEntityMax` Behavior; none for `solid` roles; only `lifetime` for kind `projectile` |

**Behaviors** (discriminated on `type`; parameters in fixed-point ranges above):
| Type | Parameters | What it does |
|---|---|---|
| `drift` | `vx`, `vy` (velocity) | Sets the entity's velocity every frame. Blocked by blockers (the blocked axis stops for that frame). |
| `patrol` | `axis` (`x` or `y`), `speed`, `ledgeTurn` (boolean) | Moves along the axis in its current direction (starts positive), reverses when blocked or at a level edge, and with `ledgeTurn` also when there is no ground one tile ahead (needs `gravity`). |
| `wander` | `speed`, `everyFrames` (1 to `wanderFramesMax`) | Every `everyFrames` of its age, draws `rngInt(5)`: 0 stand, 1 left, 2 right, 3 up, 4 down (3 and 4 mean stand when `gravity` is true), then moves that way at `speed`. |
| `seek` | `target` (Match), `speed` | Moves toward the nearest target along the axis of larger distance (ties pick x), without overshooting. With `gravity` true, x only. |
| `flee` | `target` (Match), `speed` | The same, moving away. |
| `bounce` | `vx`, `vy` (velocity) | Moves at the velocity and reverses a component when blocked on that axis or at a level edge. |
| `shoot` | `def` (a `projectile` definition), `everyFrames` (1 to `timerFramesMax`), `dir` (`left`, `right`, `up`, `down`, `toward_player`), `speed` (0 to 2048) | Every `everyFrames` of its age, spawns the projectile in `dir` (`toward_player` picks the dominant axis), subject to the live limit. |
| `lifetime` | `frames` (1 to `timerFramesMax`) | Removes the entity when its age reaches `frames`. |
Behaviors run in list order. A later behavior that sets a velocity on an axis replaces an earlier one (R10.2). An entity with no behavior stays still (gravity still applies if the flag is set).

**Match and Selector** (R2.17):
| Type | Variants | Meaning |
|---|---|---|
| `Match` | `{ match: "player" }`, `{ match: "kind", kind }`, `{ match: "def", def }` | Used by `touch`, `health_zero`, `entity_destroyed`, `seek`, `flee`. |
| `Selector` | `{ ref: "player" }`, `{ ref: "event_entity" }`, `{ ref: "def", def }` | Used by actions. `event_entity` is the non-player entity of the firing event (for `touch` between two non-player things, the one matching side `b`). A selector with nothing to act on does nothing. |
`touch` with both sides `player` is rejected as `selector_not_allowed`. `entity_destroyed` with `player` is rejected too.

**Triggers** (discriminated on `type`):
| Type | Parameters |
|---|---|
| `game_start` | none |
| `button_pressed` | `button`: one of the 8 buttons (Start is rejected, R4.9) |
| `touch` | `a`, `b`: Match |
| `timer` | `frames` 1 to `timerFramesMax`, `repeat` boolean |
| `health_zero` | `who`: Match |
| `counter_reached` | `counter`: id, `value`: 1 to `scoreMax` |
| `area_entered` | `area`: id of an area in some level |
| `all_collected` | `kind`: entity kind |
| `entity_destroyed` | `who`: Match |

**Condition** is `null`, `{ type: "flag_is", flag, value }`, or `{ type: "has_item", item }` (an entity definition id of kind `item` or `key`). The key is always present.

**Actions** (every list is 1 to `actionsPerRuleMax`):
| Type | Parameters |
|---|---|
| `add_counter` | `counter`: id, `amount`: -`scoreMax` to `scoreMax` |
| `set_counter` | `counter`: id, `value`: 0 to `scoreMax` |
| `change_health` | `target`: Selector, `amount`: -`healthMax` to `healthMax` |
| `spawn` | `def`, `x`, `y` (tiles), `spreadX` 0 to `levelWidthMax - 1` |
| `destroy` | `target`: Selector |
| `set_velocity` | `target`: Selector, `vx`, `vy`: velocity range |
| `teleport` | `target`: Selector, `x`, `y` (tiles) |
| `play_sound` | `slot`: audio slot id (a music slot restarts the music) |
| `show_text` | `text`: `text(textLengthMax)` |
| `set_flag` | `flag`: id, `value`: boolean |
| `change_level` | `level`: level id |
| `set_gravity` | `gravity`: gravity range |
| `toggle_ability` | `ability`, `on`: boolean |
| `screen_shake` | `frames` 1 to `screenShakeFramesMax` |
| `win`, `lose` | none |

**Goals** (discriminated on `type`, D-78):
| Id | List | Parameters |
|---|---|---|
| `collect_all` | win | `kind` |
| `reach_exit` | win | `area` |
| `survive` | win | `frames` |
| `reach_counter` | win and lose | `counter`, `value` 1 to `scoreMax` |
| `health_zero` | lose | none |
| `timer_out` | lose | `frames` |

**Level**: `{ id, width, height, legend, rows, solidTiles, start, areas, placements, spawners }`.
| Field | Rule |
|---|---|
| `legend` | `{ ch, tile }[]`; `ch` one `GLYPHS` character other than space, unique; `tile` an asset id of kind `tile` |
| `rows` | exactly `height` strings of exactly `width` characters, each in the legend (D-67) |
| `solidTiles` | tile asset ids that block movement |
| `start` | `{ x, y }` tile coordinates |
| `areas` | `{ id, x, y, w, h }[]` tile units |
| `placements` | `{ id, def, x, y }[]` tile coordinates of the top-left tile |
| `spawners` | `{ id, def, startFrames, everyFrames, x, y, spreadX, maxAlive }[]`; `startFrames` 0 to `timerFramesMax`, `everyFrames` 1 to `timerFramesMax`, `maxAlive` 1 to `liveEntitiesMax` |

**Assets** (discriminated on `kind`, each with `id`): `tile` (`rows`: exactly 8 strings matching `^[0-3]{8}$`, D-64; index 0 is transparent in sprites, D-09), `sfx` (the console `Sfx` shape), `music` (the console `MusicPattern` shape). Both are flat: `id` and `kind` sit next to the console fields, and the sfx envelope and sweep `period` may be 0, as in the console (D-80, D-81). The tile bank is the recipe's tile assets in table order, at most `LIMITS.tileBankMax`.
**ArtSlot** `{ id, frames }`: 1 to `artFramesMax` frames of 1 id (8 × 8) or 4 ids in `metaSprite` order (16 × 16). Zod checks the shape only; the validator checks each frame's tile count (task 3.2, D-81).
**AudioSlot** `{ id, asset, preset }`: exactly one non-null; `preset` is one of `SFX_PRESETS` (D-43).

### Error codes (D-69)
`ErrorCode` is a closed string union and `EditError` is `{ code, path, op? }`. `path` holds only schema field names, array indices, and ids that passed the id rule.
| Group | Codes |
|---|---|
| Shape | `wrong_type`, `unknown_key`, `missing_key`, `bad_enum`, `not_json`, `too_large` |
| Values | `bad_id`, `bad_template_id`, `bad_text`, `bad_number`, `out_of_range`, `limit_<name>` (one per limit), plus `limit_tile_bank_max`, `limit_sfx_bank_max`, and `limit_music_bank_max` for the console bank counts (D-83) |
| References | `unknown_reference`, `wrong_kind_reference`, `duplicate_id`, `reserved_id` |
| Compatibility | `unsupported_for_engine`, `incompatible_kind_role`, `incompatible_control_ability`, `incompatible_kind_behavior`, `ability_needs_jump`, `ability_conflict`, `shoot_needs_projectile`, `role_fields_mismatch`, `selector_not_allowed`, `start_button_reserved` |
| Art and map | `art_size_mismatch`, `bad_tile_row`, `tile_map_size`, `tile_map_cell`, `audio_slot_source` |
| Position | `position_outside_level`, `area_outside_level` |
| Ending | `no_win_path`, `no_lose_path` |
| Versions | `newer_schema_version`, `bad_schema_version`, `newer_engine_version`, `bad_engine_version` |
| Size | `decompressed_too_large`, `encoded_too_large`, `size_function_failed` |
| Ops | `ops_not_array`, `op_bad_type`, `op_bad_path`, `op_not_settable`, `op_not_addable`, `op_bad_value`, `op_start_not_first`, `op_start_repeated`, `op_unknown_entry`, `op_duplicate_entry`, `op_unknown_template`, `op_bad_index` |

### Edit context and size functions
```ts
interface EditContext { catalog: TemplateCatalog; limits: typeof SCHEMA_LIMITS; sizeFns: SizeFns }
interface SizeFns { decompressed(recipe: Recipe): number; encoded(recipe: Recipe): number }
type TemplateCatalog = readonly { id: string; recipe: ValidRecipe }[]   // plain list; hosts build it (D-23)
```
**Stand-in size functions** (`@retrogenie/schema/stand-in`): `decompressed` is the byte length of `JSON.stringify(recipe)` as UTF-8; `encoded` is the same length (an upper bound for compressed size). Spec CF ships the real ones. Tests and the health test pass the stand-ins. The catalog is a plain list in v1: no canonical string and no content hash (deferred).

### Validation algorithm
`validateRecipe(x, ctx)` runs stages and stops at the first stage that finds errors, returning all errors of that stage in a fixed order:
1. **JSON shape.** Reject non-JSON values (R4.15) and over-long arrays and strings without reading them (R4.14).
2. **Version gate.** `schemaVersion` first, then `engineVersion` (R4.17). Either newer version returns only its one code.
3. **Zod parse.** Strict objects, types, ranges, ids, text, limits (R2, R3).
4. **Semantic checks**, in order: duplicate ids and reserved ids; references; support matrix and compatibility tables; role field rules; ability cross-checks; selectors and Start button; art sizes; tile maps; positions; endings; counts the schema cannot see (tile bank, sound banks, distinct flags).
5. **Size gate.** Only when stages 1 to 4 passed, call the size functions (R4.16).
Success returns `{ ok: true, value }` where `value` is the input value branded `ValidRecipe` (not a copy), so R4.2 holds by construction. Failure returns `{ ok: false, error }`, the `EditError` list of the first failing stage (D-82). Spawn and teleport coordinates are not checked here, because the engine removes entities outside the level (D-84).

### Edit operations (R5)
```ts
type EditOp =
  | { type: "set"; path: Path; value: unknown }
  | { type: "add"; path: Path; entry: unknown }
  | { type: "remove"; path: Path; id: string }
  | { type: "switch_template"; templateId: string }
  | { type: "compose"; recipe: Record<string, unknown> }
```
- **Settable paths** are every field of the recipe except the ids of entries (changing an id is `remove` plus `add`) and `schemaVersion`. A `set` on an array whose entries have no id (behaviors, rule actions, a level's `rows`) addresses either the whole array or one entry by index.
- **Addable collections** are `entityDefs`, `rules`, `counters`, `assets`, `artSlots`, `audioSlots`, `startingItems`, and per level `placements`, `areas`, `spawners`. The segment that selects a level is its id.
- `parseOps(value)` is pure and total. `applyOps` copies the recipe (`structuredClone`), resolves ids in paths against the working copy, applies ops in order, then runs `validateRecipe` on the final copy. Any failing op or a failing final validation returns an error and no recipe.
- **`compose` and size.** The `compose` value can be large (a full recipe). The parser checks it is a plain JSON object; `validateRecipe` does the rest, including the size gate, so an oversize recipe is rejected as `decompressed_too_large`.
- **Reply budget.** A model reply carrying a full recipe may be too long for one LLM call. How the genie keeps replies short (a compact form that an expander turns into a full recipe) is a spec AI decision (open point O-1). It adds no op type to this spec.

### JSON Schema export (R6)
`toJsonSchema(RecipeSchema, { io: "input" })` and the same for the op list run in a build script that writes `src/generated/json-schema.json` (sorted keys, 2 spaces, LF, one trailing newline). `src/json-schema.ts` imports that JSON and exports it as data. A test regenerates the documents in memory and compares bytes. A construct Zod cannot export makes the script exit with a non-zero status naming the path and leaves the file unchanged.

### Engine API (R7)
```ts
createGame(recipe: ValidRecipe, seed: number): GameState
stepGame(state: GameState, buttons: number): StepResult<GameState>
renderGame(state: GameState, target?: Framebuffer): Framebuffer
hashGameState(state: GameState): number
export const simulation: Simulation<GameState> = { step: stepGame, render: renderGame, hash: hashGameState };
export { rngNext } from "@retrogenie/console";
```
`createGame` reduces the seed with `seed >>> 0`. `stepGame` reduces the mask with `toSimMask`. `compileRecipe(recipe)` builds an immutable `CompiledGame` (ids resolved to numbers, rule and entity tables, level tables with solid grids, the tile bank and sound bank from `convertAssets`, art and audio slot tables, flag names sorted). States share it by reference and never write to it.

### Game state
```ts
interface GameState {
  readonly def: CompiledGame;
  frame: number; levelIndex: number; levelFrame: number;
  rng: number;                          // u32 PRNG state
  prevButtons: number; buttons: number;
  counters: number[];                   // one per recipe counter
  playerHealth: number; hurtFrames: number;
  abilityMask: number;                  // bit i = ABILITIES[i]
  gravity: number;                      // world gravity, fixed-point
  player: Body;                         // { x, y, vx, vy, airJumpUsed, facing, dashLeft, dashCooldown, shotCooldown }
  entities: Entity[];                   // ascending spawn index
  nextIndex: number;
  inventory: number[];
  flags: Uint8Array;
  outcome: 0 | 1 | 2;                   // 0 none, 1 win, 2 lose
  ruleFires: number[];
  memory: TriggerMemory;
  events: GameEvent[];
  hudText: string; shake: number;
  audio: AudioState; audioQueue: AudioCommand[];   // output only
}
interface Entity { index: number; def: number; x: number; y: number; vx: number; vy: number; hp: number; dir: 1 | -1; age: number; owner: 0 | 1 /* 0 level, 1 player, 2 entity */ }
```
Everything is plain data. Flags use a byte array indexed by the sorted flag table. `ruleFires` is a diagnostic counter included in the hash.

### Player control and abilities (R9)
| Control | Per-frame behavior in the player movement phase |
|---|---|
| `platform` | `vx = ±walkSpeed` for exactly one of Left or Right, else 0. A jumps (below). `vy = clamp(vy + gravity)`. Swept move X then Y. |
| `auto_run` | `vx = runSpeed` always, stopped flush by a blocker. A jumps. Gravity applies. |
| `flap` | A newly pressed: `vy = -flapStrength`; otherwise `vy = clamp(vy + gravity)`. `vx = walkSpeed` (forward, by itself) and facing is right, whatever the D-pad holds (D-108). |
| `four_way` | One axis, first held of Up, Down, Left, Right, by up to `walkSpeed` (the largest whole-unit distance that does not overlap a blocker). No velocity kept, no gravity. |
**Jump.** `grounded` is true when the box shifted one pixel down overlaps a blocker (or the level bottom is solid, as in the level edge rule); then `airJumpUsed` resets. A newly pressed with `jump` and grounded: `vy = -jumpStrength`. In the air with `double_jump` and not `airJumpUsed`: the same once, then `airJumpUsed` is set.
**Dash.** B newly pressed with `dash`, no cooldown: `dashLeft = dashFrames`. While `dashLeft > 0`, `vx = facing × dashSpeed` (four_way: the last moved direction on its axis), `dashLeft` decrements, and when it reaches 0 the cooldown `DASH_COOLDOWN_FRAMES` starts.
**Shoot.** B newly pressed with `shoot`, no cooldown: spawn `projectileDef` `PROJECTILE_OFFSET` pixels ahead moving at `facing × projectileSpeed` (`owner` 1), then `SHOOT_COOLDOWN_FRAMES`.
**Phase.** The player's swept move ignores solid tiles and solid-role entities. The level bounds still hold (or wrap).
**Facing** is set by the last non-zero horizontal move (`four_way`: the last move on either axis), starting right.
**Pit.** With gravity above 0, a player whose top passes the level bottom gets health 0, with or without `wrap` (D-108).

### Entity movement, roles, and collision (R10)
- **Blockers:** solid tiles (the level's `solid` grid) and live entities with role `solid`. **Level edges:** the player cannot leave the level: left, right, and top are solid, and the bottom is solid unless world gravity is above 0 and `wrap` is false (then it is a pit, see Player control). Other entities do not collide with edges: `patrol` and `bounce` reverse at them, and an entity wholly outside the level is removed. With `wrap`, X always wraps and the left and right edges are not solid. Y wraps only while gravity is 0; under gravity the top edge stays solid for the player and the bottom is the pit (D-108).
- **Ignore blockers:** kind `ghost` entities, and the player with `phase`.
- **Swept axis move:** for one axis, take the box covering the start and end along that axis with the entity's extent on the other, find blocker edges inside it, move to the nearest edge in the direction of travel flush, and zero the velocity on that axis if blocked. Arithmetic is `fxAdd`, `fxSub`, `fxFloor`, and integer comparison only. X first, then Y.
- **Overlap:** integer boxes `[floor(x), floor(x) + size)` per axis; two things overlap when both axes share at least one pixel.
- **Pair order:** the player against each entity by ascending spawn index first, then entity pairs by the lower index and then the higher. Entity pairs are tested only if a `touch` rule involves two non-player matches, or a projectile exists. A pair key is `(low + 1) * 4096 + (high + 1)`, with the player as 0.
- **Role reactions** (built in, before recipe rules, R8.10): player touches `hazard` and `hurtFrames` is 0: `change_health(player, -damage)` and `hurtFrames = HURT_FRAMES`. Player touches `collectible`: `destroy(entity)` and either `add_counter(reward)` or an inventory add (a full inventory leaves the pickup in the level). Player-owned projectile touches a `hazard` entity: the projectile is destroyed and the entity's `hp` falls by 1 (removed at 0). Entity-owned projectile touches the player: a hazard touch, then the projectile is destroyed. A projectile also disappears when blocked or on `lifetime`.
- **Removal outside the level:** at the end of the entity movement phase, an entity whose box is wholly outside the level is removed and records `entity_destroyed`, unless `wrap`, where its X wraps modulo the level width, and its Y too while gravity is 0 (D-108).
- **Contact with a blocking entity:** the collisions phase treats the player and a flush `solid` entity the player is pushing against as touching, so a `touch(player, door)` rule works for a door the player walks into.

### Rules, triggers, and spawners
**Trigger evaluation** (inside phase 6):
| Trigger | Fires when | Memory |
|---|---|---|
| `game_start` | `levelFrame === 1` and armed | `armed` |
| `button_pressed` | the button is in the newly pressed set | `prevButtons` |
| `touch` | a touch event for a pair matching `a` and `b` in either order, once per overlap | `touchPrev` |
| `timer` | `levelFrame === frames` (once) or `levelFrame % frames === 0` (repeat) | derived |
| `health_zero` | an event for a health that went from above zero to zero | `hpPositive` |
| `counter_reached` | the counter is at or above the value and armed | `armed` |
| `area_entered` | an event for an area newly overlapped | `areaPrev` |
| `all_collected` | `seenKind[kind]`, no live entity of the kind, and armed | `seenKind`, `armed` |
| `entity_destroyed` | an event for a removed entity matching `who` | none |
A false condition still counts the firing as used (R8.8). Numeric actions clamp to their range and never throw.
**Spawner tick** (phase 4): for each spawner of the current level, when `levelFrame >= startFrames` and `(levelFrame - startFrames) % everyFrames === 0` and fewer than `maxAlive` live entities of its definition exist, queue a spawn at `(x + offset, y)` where `offset` is `rngInt(spreadX + 1)` when `spreadX` is above 0 and 0 otherwise (no number drawn). A spawn that would pass `liveEntitiesMax` is skipped.

### Scene builder and HUD (R12)
- **Tile bank:** `scene.tiles = def.tileBank`. The renderer owns the font. The host picks the palette from `skin.palette`.
- **Scroll:** `scrollX = clamp(playerCenterX - 80, 0, levelPixelWidth - 160)`, and the same for Y with 72 and 144; 0 on an axis where the level fits. `screen_shake` offsets by plus or minus 2 pixels on alternate frames and clamps again. With `wrap` and a level at least 176 pixels wide, `scrollX = (playerCenterX - 80 + shake) mod levelPixelWidth` instead, and the map sent to the console has its first 21 columns copied after its last, so the view never jumps at the seam (the console itself never wraps) (D-108).
- **Sprites:** the player (1 or 4 via `metaSprite`), then entities by spawn index, skipping those wholly off screen, stopping before the first that would not fit the sprite limits. The art frame is `floor(frame / 8) % frameCount`. `flipX` follows `facing` or `dir`. While `hurtFrames` is above 0, the player is drawn on every other 4-frame block (a blink).
- **HUD (20 × 18 tiles, text only):** row 0: first counter label and value from column 0, `HP` and health right-aligned to column 19. Row 1: second counter label and value when it exists. Rows 15 to 17: `show_text` text, bottom-anchored, cut into 20-character lines, at most 3 lines, no word wrap. Numbers are decimal without leading zeros. Text is only drawn, never parsed (R3.10).

### Audio and hash
`play_sound` queues `play_sfx` or `play_music` by the audio slot table; an index not in the bank is skipped. `audioStep` runs once per frame and its events are returned unchanged. Audio state and queued commands are in no hash (D-66, kept from revision 1).
`hashGameState` builds a number array in a fixed order and calls console `hashWords`. Header: `HASH_VERSION` (1), engine version, `defHash` (a `hashBytes` of the canonical recipe, computed in `compileRecipe`). Then, in order: `frame`, `levelIndex`, `levelFrame`, `rng`, `prevButtons`, counters (length first), `playerHealth`, `hurtFrames`, `abilityMask`, `gravity`, `outcome`, `shake`, `hudText` glyph codes (length first), player fields, entity count then each entity's fields, `nextIndex`, inventory (length first), flags (length first), `ruleFires`, `armed`, `touchPrev`, `areaPrev`, `hpPositive`, `seenKind`, and events. Booleans are 0 or 1, strings are not hashed except `hudText` glyphs, and no float or key order enters.

### Seed recipes (R13)
| Seed | Control | What it shows |
|---|---|---|
| `haunted-forest-runner` | `platform` with `jump`, `double_jump` | `patrol` enemies with `ledgeTurn`, coins, `reach_exit` or `collect_all`, spooky palette. The default seed (D-16). |
| `crypt-crawler` | `four_way` | `wander` ghosts, a `key` and a `door` opened by a `touch` rule with `has_item`, `reach_exit`. |
| `falling-pumpkins` | `platform` with world gravity 0 (left and right only) | A spawner dropping `drift` pumpkins with `spreadX`, collectible and hazard pumpkins, a counter goal and a timer. |
| `cat-pizza-race` | `four_way` | Two counters (`me`, `rival`), a rival cat `seek`ing pizza, a pizza spawner, rules for the rival's pickups, `reach_counter` win and lose. The demo wish as data. |
Each seed is a single-screen or short side-scrolling level, uses at most 16 tile assets and the default palette, and carries a `templateId` equal to its file name. The 600-frame health test runs three input logs (R13.2).

## Error Handling
Rejection happens only at trust boundaries. Inside the engine every numeric operation is clamped and nothing throws.

| Case | What is rejected | What the host sees | What stays unchanged |
|---|---|---|---|
| Recipe from a share link or storage fails validation | The whole recipe (first failing stage's errors) | `Result` error list; the "cursed cartridge" screen by code group | Shelf and current game |
| Newer schema or engine version | The recipe, with one code | `newer_schema_version` or `newer_engine_version`: "update the app" | Everything |
| Edit op list invalid | The whole list | `parseOps` or `applyOps` errors with op positions | The recipe |
| Composed game invalid | The whole edit | `applyOps` errors from `validateRecipe` with recipe paths | The current game |
| Edit makes the cartridge too big | The edit | `decompressed_too_large` or `encoded_too_large` | The recipe |
| Dangling reference after a remove | The edit | `unknown_reference` with each path | The recipe |
| Size function throws or returns garbage | The edit or recipe | `size_function_failed` | The recipe |
| Seed file bad at test time | The test | The health test names the file | Nothing ships |
| Odd runtime input (masks outside 8 bits, a `spawn` over the limit, a full inventory, an unknown audio slot) | Nothing is thrown; the action is clamped or skipped (D-62) | Nothing visible, or the item stays in the level | The game continues |
Hosts never show raw codes; they map a code group to a message key owned by spec UI and spec AI (haunted-voice.md): `edit.too_big` (size codes), `edit.over_limit` (`limit_*`), `edit.missing_piece` (reference and unknown-entry codes), `edit.cant_do_that` (compatibility, selector, and Start codes), `edit.bad_art`, `edit.bad_name`, `edit.no_ending`, `edit.out_of_place`, `edit.bad_number`, `edit.garbled` (everything else), `cartridge.future` (newer versions), and `cartridge.cursed` (any failure of a recipe from a share link).

## Data Models

Recipes are plain JSON, defined once in Zod in `packages/schema`. Engine state is plain data in `packages/engines`. The table gives each main type and the section that defines it.

| Type | Package | Defined in |
|---|---|---|
| `Recipe`, `RecipeSchema` | schema | Recipe shape (R2) |
| `ValidRecipe` | schema | Validation algorithm (branded; only `validateRecipe` returns it) |
| `EditOp` | schema | Edit operations (R5) |
| `ErrorCode`, `EditError` | schema | Error codes (D-69) |
| `Result<T, E>` | console | Components and Interfaces, console design |
| `CompiledGame` | engines | Engine API (R7) |
| `GameState` | engines | Game state |

## Correctness Properties
*A property is a characteristic or behavior that should hold true across all valid executions of a system. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Six properties are live (credit plan, 2026-11-16). All are `*.prop.test.ts` files with fast-check and Vitest, run once headless in Node. Test names start with the property ID. Recipe and op properties run 100 times; engine properties that step up to 600 frames run 50 times. All are Sonnet-tier. Generators come from `@retrogenie/schema/testing` and `@retrogenie/console/testing`. The IDs GS-P1 to GS-P6 are new; the 42 properties of revision 1 are archived and their deferred status is in `docs/deferred.md`.

### Property 1: The validator is total and faithful
**Validates: Requirements 3.8, 4.1, 4.2, 4.3, 4.13, 4.15**

*For any* JavaScript value `x`, `validateRecipe(x, ctx)` returns without throwing, leaves `x` unchanged, and gives the same result twice; every error entry holds a code from the fixed list and a well-formed path. *For any* valid recipe `r`, `validateRecipe(r, ctx)` is ok and deep-equal to `r`, also after a JSON round trip.

**Generators:** `arbRecipe`, `arbHostile`. File: `packages/schema/src/validate.prop.test.ts`.

### Property 2: Broken recipes are rejected with the right code and path
**Validates: Requirements 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12**

*For any* valid recipe and any one mutation from a fixed list (dangle a reference, duplicate an id, break a compatibility table, break a role field rule, use the Start button in a trigger, break a tile map row, move a position outside its level, remove every win path, exceed a limit by one), `validateRecipe` rejects it with the code and path that mutation names.

**Generators:** `arbRecipe`, `arbMutation` (defined in the test file). File: `packages/schema/src/validate-mutations.prop.test.ts`.

### Property 3: `applyOps` is atomic, pure, deterministic, and its output is valid

**Validates: Requirements 5.6, 5.11, 5.12, 5.13, 5.14, 5.15, 5.16**

*For any* valid recipe `r` and any value `ops` (a list from `arbEditOps`, a malformed one, or a hostile value), `applyOps` does not throw and does not change `r`, `ops`, or the context. If it is ok, the recipe passes `validateRecipe`. If it is an error, there is no recipe. Calling it twice gives deep-equal results. An empty op list on a valid recipe gives an equal recipe, and a `compose` of a valid recipe gives that recipe.

**Generators:** `arbRecipe`, `arbEditOps`, `arbMalformedOps`, `arbHostile`. File: `packages/schema/src/ops.prop.test.ts`.

### Property 4: The same recipe, seed, and inputs always give the same game

**Validates: Requirements 7.3, 7.7, 7.9**

*For any* valid recipe, seed, and input log of 0 to 600 frames, two runs give equal `hashGameState` on every frame, and a run resumed from a `structuredClone` snapshot taken at any frame continues with the same hashes as the original.

**Generators:** `arbRecipe`, `fc.integer`, `arbButtonLog`. File: `packages/engines/src/determinism.prop.test.ts`.

### Property 5: The engine never breaks

**Validates: Requirements 7.10, 7.11, 8.12, 11.4**

*For any* valid recipe and input log of 0 to 600 frames, `stepGame` does not throw and finishes every frame, and every state stays inside its bounds (counters from 0 to `max`, health from 0 to `healthMax`, live entities at most `liveEntitiesMax`, finite integers in range, entities inside the level or removed, a valid shade at every pixel), and `checkSimulationContract` reports no violation.

**Generators:** `arbRecipe`, `arbButtonLog`. File: `packages/engines/src/bounds.prop.test.ts`.

### Property 6: Rule order never changes which rules fire

**Validates: Requirements 8.2, 8.3**

*For any* valid recipe whose rule actions commute (only `add_counter` with non-negative amounts, `set_flag` with value true, and `play_sound`), any permutation of its rules, and any input log, the set of rule ids that fire in each frame is the same, and the counters and flags are equal after every frame. (Compared by rule id, because `ruleFires` is indexed by rule position.)

**Generators:** `arbRecipe` (restricted to commuting actions), `fc.shuffledSubarray`, `arbButtonLog`. File: `packages/engines/src/rules.prop.test.ts`.

## Testing Strategy

Every test runs once, headless in Node, through Vitest, with fast-check for properties. None runs in watch mode. Unit tests sit beside the code as `*.test.ts`. Property tests are `*.prop.test.ts`, and each test name starts with its property ID (for example `GS-P1`). Recipe and op properties run 100 times, and engine properties that step up to 600 frames run 50 times. The shared generators are exported from `@retrogenie/schema/testing` and `@retrogenie/console/testing`. The seed health test in `tests/` validates and boots each seed headless for 600 frames, using the stand-in size functions.

## Open decisions and open points
| ID | Item | Assumed | What changes if different |
|---|---|---|---|
| D-77 | New limit values (countersMax 4, counterLabelMax 6, behaviorsPerEntityMax 3, spawnersPerLevelMax 4, wanderFramesMax 120, dashFramesMax 30) | As listed | Only constants and their tests change. |
| O-1 | How a model reply carries a whole recipe within one LLM call (compact form plus expander, sprite library references) | Owned by spec AI and spec CS; GS adds nothing | If the expander needs a schema change, it is a change request to this spec. |
| O-2 | What `compose` and `switch_template` carry over from the old recipe (camera sprites, label, title) | Nothing carries over in GS; spec AI decides | A carry-over rule is added as a change to R5.17. |
| O-3 | Two playable characters | Not supported; a rival is an AI entity | A second control block would be a spec change. |

## Requirement and architecture changes
- `docs/architecture.md` sections 5, 6, 8, and 22 are updated in the same change as this revision to name the single Arcade engine and mark the Link Cable and battle engine as deferred (section 13 carries a deferred note). Section 23 rows 1 and 2 stay closed in history (D-55, D-57) but are marked deferred or kept as noted there.
- `console-spec.md` and `ai-edit-rules.md` are updated in the same change for the new vocabulary (R1.10).
- The vocabulary-sync test of task 2.2 fails until task 2.3 rewrites the schema lists. This is intended: the steering file changed first.

## Deferred (nothing removed)
The battle engine and its turn API, the Link Cable, separate genre engines, golden hashes, migrations, engine version pinning with old behavior, the catalog builder with content hash, max-limit and worst-case recipe builders, the performance script, the other six seeds, human play tests, and the 36 retired property tests are listed with resume steps in `docs/deferred.md`. The full revision 1 text is in `docs/archive/gs-v1-four-engines/`.
