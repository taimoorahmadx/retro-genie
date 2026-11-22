# Requirements Document

**Spec:** game-schema-and-template-system (GS), revision 2 (the Arcade pivot).
**Status:** revised 2026-11-16 after the product pivot (D-72 to D-77). The four-engine revision is archived in `docs/archive/gs-v1-four-engines/`. Nothing in it is deleted; shelved parts are listed in `docs/deferred.md`.
**Owns:** `packages/schema`, `packages/engines`, `templates/` (seed recipes), and the seed health test in `tests/`.
**Depends on:** console-runtime (CR), done.
**Follows:** `docs/architecture.md` sections 5, 6, 8, 9, 17, 22.
**Decisions used:** L-02, L-03, L-04, D-03, D-08, D-09, D-11, D-12, D-13, D-15, D-16, D-23, D-24, D-26, D-41, D-42, D-43, D-56, D-57, D-59, D-60, D-62, D-63, D-64, D-67, D-69, D-72 to D-77. D-77 (the new limit values) is proposed; the human confirms it when task 2.4 starts.

## Introduction
A RetroGenie game is a recipe: JSON data built only from blocks the console understands (L-02). This spec defines that data and the one engine that runs it.

- `packages/schema` holds the recipe schema in Zod 4 (D-03), the vocabulary, the edit operations, the validator, `applyOps`, JSON Schema export, and the shared fast-check generators.
- `packages/engines` holds the single **Arcade Behavior Engine** (`engine: "arcade"`): player controls, entity behaviors, roles, counters, spawners, a rule interpreter, collision, a scene builder, and the step, render, and hash contract.
- `templates/` holds four seed recipes. A seed is a starting point and a few-shot example for the genie. It is not the product: the genie composes a whole recipe from a wish (D-72).
- `tests/` holds the seed health test.

Every edit, from any source, goes through one function that returns a valid recipe or rejects the edit and leaves the recipe unchanged. A recipe from a share link is untrusted input. The engine is deterministic: the same recipe, seed, and input log give the same state on every frame and every device (L-04).

## How to read this document
- "The schema" means `packages/schema`. "The engine" means `packages/engines`. "The health test" means the seed health test in `tests/`.
- Console limits and vocabulary are named as they appear in `.kiro/steering/console-spec.md` and in the `LIMITS` constant in `packages/console`. This spec does not copy their numbers.
- Limits that this spec adds are listed once, in R3.
- **(all inputs)** marks a criterion that must hold for every input of the stated type. Each becomes a correctness property in `design.md`, or is covered by a deferred property (see `docs/deferred.md`).

## Glossary
| Term | Meaning |
|---|---|
| Recipe | The JSON game data: versions, world, player, counters, entity definitions, rules, goals, levels, asset table, art and audio slots, skin, title, and starting items. |
| Valid recipe | A recipe that `validateRecipe` accepts. |
| Vocabulary | The ids listed in console-spec.md: engine, control styles, abilities, entity kinds, roles, behaviors, triggers, conditions, actions, and goals. |
| Support matrix | The table, exported by the schema, of which ids each engine accepts. It has one row, `arcade`. A deferred engine is added as another row. |
| Compatibility tables | Exported tables that say which roles a kind may have, which abilities a control style allows, and which behaviors a kind may have. |
| Control style | How the player moves: `platform`, `four_way`, `flap`, or `auto_run`. |
| Ability | A player power that rules can switch on and off: `jump`, `double_jump`, `dash`, `phase`, `shoot`. |
| Entity definition | A recipe entry with an id, a kind, a role, and behaviors. Levels place instances of definitions. |
| Role | What touching an entity does by default: `hazard`, `collectible`, `solid`, or `neutral`. |
| Behavior | One of eight movement or action blocks on an entity: `drift`, `patrol`, `wander`, `seek`, `flee`, `bounce`, `shoot`, `lifetime`. |
| Counter | A named number with a label and a maximum. The first counter is the score. Races and goals use counters. |
| Spawner | A level entry that creates an entity on a fixed schedule. |
| Placement | One instance of an entity definition in a level, with its own id and position. |
| Area | A named rectangle in a level, used by `area_entered` and the "reach the exit" goal. |
| Asset table | The recipe's tiles (JSON tile form) and sounds (console sound formats), each with an id (D-56). |
| JSON tile | A tile stored as 8 strings of 8 shade digits (D-64). The engine converts it to console packed tile bytes. |
| Art slot, audio slot | A named reference from a part of the recipe to tiles, or to a sound or sound preset. |
| Edit op | One restricted edit operation: `set`, `add`, `remove`, `switch_template`, or `compose` (D-15, D-76). |
| Start op | `switch_template` or `compose`: an op that replaces the working recipe before the other ops apply. |
| Edit context | What `applyOps` and `validateRecipe` need besides the recipe: the seed catalog, the limits, and the size functions. |
| Size functions | Functions the caller supplies that measure a cartridge holding a recipe (decompressed size and `encodedSize`). The schema cannot import `packages/cartridge`, so it receives them. |
| Stand-in size functions | Size functions defined in design.md that tests and hosts pass until spec CF ships the real ones. |
| Error code | A value from a fixed list, paired with a recipe path or an op position. Never free text taken from the input. |
| Seed recipe | A starter recipe in `templates/<template-id>.json`. Also called a template in older documents. |
| Game state | The runtime state of one game, owned by the engine. Never stored in a cartridge. |
| Input mask | The 8 button bits sampled once per frame (spec CR). |
| Snapshot | A copy of a game state made with `structuredClone`. |

## Requirements

### R1. Vocabulary, support matrix, and compatibility tables
**User story:** As the genie, the MCP server, and the validator, I want one exported list of every block the console understands and the rules for combining them, so that no recipe can use a block that does not exist or a combination the engine cannot run.

1.1 THE schema SHALL export the vocabulary as eleven separate read-only lists: engine ids, control styles, abilities, entity kinds, roles, behaviors, triggers, conditions, actions, win goals, and lose goals. Each list SHALL hold every id that console-spec.md gives for that category and no other id, with no duplicates, in the order of console-spec.md.
1.2 THE schema SHALL export one win goal id for each win condition and one lose goal id for each lose condition in console-spec.md. Each goal id SHALL be snake_case. Rules that trigger `win` or `lose` directly are actions, not goal ids.
1.3 THE schema SHALL be the only place where the vocabulary is defined. Code outside `packages/schema` SHALL import the lists and derived types from the schema and SHALL NOT declare its own list, enum, or union of vocabulary ids.
1.4 IF code tries to add, remove, or replace an entry of an exported list, of the support matrix, or of a compatibility table at runtime, THEN THE schema SHALL make the attempt throw in strict mode and SHALL leave the value unchanged.
1.5 THE schema SHALL export a support matrix with exactly one entry for each engine id (v1: `arcade`). Each entry SHALL list the control styles, abilities, entity kinds, roles, behaviors, triggers, conditions, actions, and goals that engine accepts. Every id in an entry SHALL be a member of its list, and no id SHALL appear twice in one category of one entry.
1.6 THE support matrix SHALL list every id of the vocabulary under at least one engine.
1.7 THE schema SHALL export three compatibility tables: `KIND_ROLES` (the roles each entity kind may have), `CONTROL_ABILITIES` (the abilities each control style allows), and `KIND_BEHAVIORS` (the behaviors each entity kind may have). Every id in them SHALL be a member of its list. The table contents are fixed in design.md.
1.8 WHEN the vocabulary test runs, THE test SHALL compare every list in 1.1 with the ids in console-spec.md (ids and order), compare the number of win and lose goal ids with the number of win and lose conditions listed there, and check the support matrix against 1.5 and 1.6.
1.9 IF any comparison in 1.8 finds a missing id, an extra id, a renamed id, a different order, a count mismatch, or a matrix entry that breaks 1.5 or 1.6, THEN THE test SHALL fail and name the list or engine and the id.
1.10 THE schema SHALL NOT add any engine, control style, ability, entity kind, role, behavior, trigger, action, condition, or goal beyond those in console-spec.md. WHEN the goal ids (1.2), label style ids (D-63), or recipe limits (R3) change, THE same change SHALL update console-spec.md and ai-edit-rules.md (change control in spec-conventions.md).

### R2. Recipe shape
**User story:** As every package that reads a game, I want one exact recipe shape written in Zod 4, so that the types, the validator, and the JSON Schema can never disagree.

2.1 THE schema SHALL define the recipe as one Zod 4 schema, derive the exported recipe type from it, and generate the recipe JSON Schema from it (D-03). THE schema SHALL NOT export a hand-written recipe type or JSON Schema.
2.2 THE schema SHALL require every recipe to hold: `schemaVersion`, `engine` (an engine id), `engineVersion`, `templateId` (a template id under the rule in 3.6), `title` (1 to `titleLengthMax` characters), `world`, `player`, `counters`, `entityDefs`, `rules`, `winGoals`, `loseGoals`, `levels` (1 to `levelsMax`), `assets`, `artSlots`, `audioSlots`, `skin`, and `startingItems`. IF a field is missing, THEN THE validator SHALL reject the recipe with an error code and the path of the field.
2.3 THE schema SHALL give the world a `gravity` (a fixed-point value in its named range, R3.5) and a `wrap` boolean. Gravity 0 means no gravity.
2.4 THE schema SHALL give the player: a control style; a list of abilities with no duplicates; a health from 1 to `healthMax`; a sprite size; the id of one art slot; and these fixed-point or integer settings, each in its named range: `walkSpeed`, `runSpeed`, `jumpStrength`, `flapStrength`, `dashSpeed`, `dashFrames`, `projectileSpeed`; plus `projectileDef`, the id of an entity definition or `null`. Every recipe SHALL hold the whole player block whatever its control style, so that `toggle_ability` and edits never meet a missing field.
2.5 THE schema SHALL give the recipe 1 to `countersMax` counters. Each counter SHALL hold an id, a `label` (1 to `counterLabelMax` characters in the console glyph set), a `start` and a `max` from 0 to `scoreMax` with `start` not above `max`, and `max` at least 1. The first counter is the score shown on the HUD.
2.6 THE schema SHALL give each entity definition: an id; one entity kind; one role; a sprite size from `LIMITS`; the id of one art slot; a `gravity` boolean; a `health` from 1 to `healthMax`; a `damage` from 0 to `healthMax`; a `reward` that is `null` or `{ counter, amount }` (a counter id and an amount from 0 to `scoreMax`); and from 0 to `behaviorsPerEntityMax` behaviors. THE schema SHALL define each behavior by its type and exactly the parameters design.md lists for it, and no others.
2.7 THE schema SHALL give each rule an id, exactly one trigger, a condition that is `null` or exactly one condition (D-11), and from 1 to `actionsPerRuleMax` actions. Each trigger, condition, and action SHALL hold every parameter its type defines and no other.
2.8 THE schema SHALL accept as win goals and lose goals only the goals in console-spec.md, each holding only the parameters its type needs (design.md). Every goal duration and timer SHALL be a whole number of frames from 1 to `timerFramesMax`; no duration is stored in seconds. Each goal list SHALL hold at most `goalsMax` goals.
2.9 THE schema SHALL give each level: an id; a width from 1 to `levelWidthMax` and a height from 1 to `levelHeightMax` tiles; a tile map of exactly `height` strings of exactly `width` glyph characters with a legend that maps each character to a tile asset id (D-67); a list of solid tile asset ids; the player start; 0 to `areasPerLevelMax` areas; 0 to `placementsPerLevelMax` placements; and 0 to `spawnersPerLevelMax` spawners.
2.10 THE schema SHALL make the asset table hold only plain JSON values. Each tile SHALL be the JSON tile form (D-64); sounds SHALL be the console sound formats; each asset SHALL have an id unique in the table (D-56). THE schema SHALL NOT store a typed array.
2.11 THE schema SHALL give each art slot an id and 1 to `artFramesMax` frames. Every frame of one slot SHALL hold the same number of tile references: 1 for an 8 × 8 sprite or 4 for a 16 × 16 sprite. IF an entity definition's or the player's sprite size does not match its art slot's frames, THEN THE validator SHALL reject the recipe with an error code and the path of the art slot reference.
2.12 THE schema SHALL give each audio slot the shape `{ id, asset, preset }` where `asset` and `preset` are both present, each an id or `null`, and exactly one is non-null: a sound in the asset table or a console sound effect preset (D-43).
2.13 THE schema SHALL require the skin to hold a palette id from the console's built-in palettes and a label style id (D-63), and SHALL NOT fill in a missing palette id.
2.14 THE schema SHALL hold the starting items as 0 to `inventorySlots` ids of entity definitions whose kind is `item` or `key` (D-57).
2.15 THE schema SHALL store every ordered collection as an array, and SHALL give each entry of an addable collection (R5.3) an id unique in that collection (starting items are themselves entity definition ids). Behaviors and rule actions have no id; a whole list is replaced through a `set` op. THE schema SHALL NOT store any part of the recipe as a keyed object whose key order affects the engine.
2.16 THE schema SHALL express every position (player start, placements, areas, spawners, `spawn` and `teleport` actions) in whole tile units from the level's top-left tile. THE `spawn` action and each spawner SHALL carry `spreadX`, a whole number of tiles from 0 to `levelWidthMax - 1`.
2.17 THE schema SHALL define two parameter types. A **match** (used by `touch`, `health_zero`, `entity_destroyed`, and the `seek` and `flee` targets) is the player, an entity kind, or an entity definition. A **selector** (used by actions) is the player, the event's entity, or an entity definition. design.md lists the variants.
2.18 THE Zod schemas for console data formats (JSON tile, instrument, sound effect, music pattern) SHALL accept every value at the minimum and maximum of each range in `LIMITS` and reject every value one step outside, and SHALL produce values that type-check as the console types.

### R3. Limits, numbers, ids, and text
**User story:** As the engine and the cartridge, I want every count, size, and number in a recipe to have a named limit and an exact form, so that a recipe always fits the console, the size cap, and a phone screen, and two phones read it the same way.

3.1 THE schema SHALL export the limits in design.md "Limits" as named, frozen integer constants. Assigning to a limit at runtime SHALL leave it unchanged. THE schema SHALL be the only place that defines them. Every limit is inclusive. Console limits stay in `LIMITS` in `packages/console`.
3.2 IF any count, length, or value in a recipe is above its limit, THEN THE validator SHALL return an error result with a code that names the limit and the path of the field, SHALL return no recipe, and SHALL NOT throw. **(all inputs)**
3.3 THE validator SHALL accept a recipe only when its tile count is at or under the console tile bank limit (the built-in font is not counted), its sound effect count (sound effect assets plus the distinct presets its audio slots name) is at or under the sound effect bank limit, and its music pattern count is at or under the music pattern bank limit.
3.4 THE schema SHALL accept for every numeric field only a JavaScript number that is an integer from the field's named minimum to its named maximum, inclusive. IF a numeric field holds a fraction, `NaN`, an infinity, negative zero, an out-of-range value, or a non-number (including a numeric string or a boolean), THEN THE validator SHALL reject the recipe with an error code and the field's path, and SHALL NOT clamp, round, or coerce. **(all inputs)**
3.5 THE schema SHALL store speeds, velocities, gravity, and jump, flap, and dash strengths as raw integers in the console's fixed-point format (D-13), with a named minimum and maximum for each in design.md.
3.6 THE schema SHALL accept an id only when it is 1 to `idLengthMax` characters, starts with a lowercase ASCII letter, holds only lowercase ASCII letters, digits, and single underscores between them, and does not end with an underscore. A template id follows the same rule with hyphens instead of underscores. **(all inputs)**
3.7 THE schema SHALL accept a text field only when it is at least 1 character, every character is in the console glyph set (`GLYPHS`, D-42), and its length is at most the field's limit. THE schema SHALL import only constants and types from `packages/console`, never a runtime function. IF an id or text field fails these rules, THEN THE validator SHALL reject the recipe with an error code and the path, and SHALL NOT trim, truncate, change case, or replace any character. **(all inputs)**
3.8 WHEN the validator accepts a recipe, THE recipe it returns SHALL hold every number, id, and text exactly as given. **(all inputs)**
3.9 THE schema SHALL set `placementsPerLevelMax` equal to `liveEntitiesMax`, so a level start never creates more live entities than the live limit, and a test SHALL fail if the two differ. The player does not count as a live entity.
3.10 WHEN the engine draws a text field, THE engine SHALL draw exactly its characters in order, one glyph per character, and SHALL NOT treat any character sequence (braces, angle brackets, dollar signs, a leading slash) as a command, placeholder, or markup.

### R4. Validation
**User story:** As the cartridge decoder, the genie route, and the MCP server, I want one validator that accepts only recipes the engine can run and never crashes on hostile data, so that a share link can never break the app.

4.1 WHEN `validateRecipe` is given any JavaScript value and a valid edit context, THE schema SHALL return an ok result with a typed recipe or an error result, SHALL NOT throw, and SHALL NOT modify the input. **(all inputs)**
4.2 WHEN `validateRecipe` is given a valid recipe, THE schema SHALL return an ok result holding a recipe deep-equal to the input, and the same holds after `JSON.stringify` and `JSON.parse`. **(all inputs)**
4.3 IF an object has an own key the schema does not define for it (including `__proto__`, `constructor`, and `prototype`), lacks a required key, or holds a value of the wrong type, THEN THE validator SHALL reject the recipe with an error code and the path of that key. **(all inputs)**
4.4 IF a reference (art slot, audio slot, asset, entity definition, level, area, counter, flag, starting item, placement, spawner, `shoot` target, `projectileDef`, `reward.counter`, or console sound preset) names an id that does not exist or names an entry of the wrong kind, THEN THE validator SHALL reject the recipe with an error code and the path of the referencing field.
4.5 IF two entries of the same array share an id, THEN THE validator SHALL reject the recipe with the duplicate id error code and the path of the later entry. THE id `player` is reserved: no id of any entry SHALL equal it.
4.6 IF a recipe uses an id the support matrix does not list for its engine, or breaks a compatibility table (a role not in `KIND_ROLES`, an ability not in `CONTROL_ABILITIES` for the control style, a behavior not in `KIND_BEHAVIORS`), THEN THE validator SHALL reject the recipe with an error code and the path of the entry.
4.7 IF an entity definition breaks the role field rules in design.md (a `hazard` with damage 0, a non-`hazard` with damage above 0, a `coin` that is `collectible` without a reward, a reward on any other entity, or a `solid` role with behaviors or gravity), THEN THE validator SHALL reject the recipe with an error code and the path of the field.
4.8 IF the player's abilities hold `double_jump` without `jump`, or hold both `dash` and `shoot` (both use the B button), or hold `shoot` (or a rule's `toggle_ability` turns `shoot` on) while `projectileDef` is `null` or names a definition whose kind is not `projectile`, THEN THE validator SHALL reject the recipe with an error code and the path of the entry.
4.9 IF a rule's `button_pressed` trigger names Start (reserved for the host pause menu, D-41), THEN THE validator SHALL reject the recipe with an error code and the path of the trigger.
4.10 IF a level's tile map does not hold exactly `height` rows of exactly `width` characters, a character is not in the legend, or a legend or solid tile id is not a tile asset, THEN THE validator SHALL reject the recipe with an error code and the path of the first bad row, cell, or id.
4.11 IF a position, start, area, or spawner lies outside its level, THEN THE validator SHALL reject the recipe with an error code and the path.
4.12 IF a recipe has no win goal and no rule with a `win` action, or no lose goal and no rule with a `lose` action, THEN THE validator SHALL reject the recipe with an error code and the path of the goals.
4.13 WHEN the validator rejects a recipe, THE error result SHALL hold one or more entries, each with an error code from the schema's fixed list and a path made only of schema field names, array indices, and ids that passed the id rule. The same input SHALL always give the same entries in the same order. **(all inputs)**
4.14 IF an array or string is longer than its maximum, THEN THE validator SHALL reject the recipe with a length error code and the path, without reading any element or character of it.
4.15 IF the input holds a value JSON cannot represent (`undefined`, a function, a symbol, a `BigInt`, an array with holes, or an object whose prototype is neither `Object.prototype` nor `null`), THEN THE validator SHALL reject the recipe with an error code and the path. **(all inputs)**
4.16 IF a recipe passes every other check and a size function in the edit context reports a decompressed size above `cartridgeDecompressedMax` or a compressed size above `cartridgeCompressedMax` (D-12), or throws, or returns a value that is not a non-negative integer, THEN THE validator SHALL reject the recipe with a size error code. THE validator SHALL NOT call a size function for a recipe that failed an earlier check.
4.17 THE recipe SHALL carry `schemaVersion` and `engineVersion`, each an integer of at least 1. IF either is missing, not an integer, or below 1, THEN THE validator SHALL reject the recipe with an error code and the path. IF `schemaVersion` is above the current schema version, THEN THE validator SHALL return exactly one error, `newer_schema_version`, at `schemaVersion`. IF `engineVersion` is above the newest the app supports for the engine, THEN THE validator SHALL return `newer_engine_version` at `engineVersion`. In v1 both current versions are 1, and there are no migrations (deferred).
4.18 THE schema SHALL make `validateRecipe`, and `applyOps` through its final call to `validateRecipe`, the only functions that return the validated recipe type. The schema's main entry SHALL export no cast or constructor that returns that type without running `validateRecipe`.

### R5. Edit operations and applying edits
**User story:** As the genie and the recipe editor, I want a small fixed set of edit operations, and I want every edit to fully work or change nothing, so that a game can never end up half-edited or broken.

5.1 THE schema SHALL define exactly five edit op types: `set`, `add`, `remove`, `switch_template`, and `compose` (D-15, D-76). Each op names its own type.
5.2 THE schema SHALL define `set` as a path to a settable recipe field plus one value, checked against the schema at that path, including R3 limits that apply to the value itself.
5.3 THE schema SHALL define `add` as a path to an addable collection plus exactly one new entry that carries its own id, and `remove` as a path to an addable collection plus the id of one entry. Addable collections are entity definitions, rules, counters, assets, art slots, audio slots, starting items, and each level's placements, areas, and spawners.
5.4 THE schema SHALL define `switch_template` as exactly one template id under the rule in 3.6 (whether it is in the catalog is checked when the op applies), and `compose` as exactly one value that is a plain JSON object holding a whole recipe. THE parser SHALL check only that the `compose` value is a plain object; the whole recipe is checked by `validateRecipe` at the end of `applyOps`.
5.5 THE schema SHALL define an op path as a list of segments, each a schema field name, an id that passes 3.6, or a zero-based integer index. A segment that selects an entry of a collection whose entries have ids SHALL be the id. An index SHALL be used only for arrays whose entries have no id (behaviors, rule actions).
5.6 WHEN the edit op parser is given any JavaScript value, THE parser SHALL return an ok result with a typed op list or an error result, SHALL NOT throw, SHALL NOT modify the value, and SHALL return equal results for equal input. **(all inputs)**
5.7 IF the input is not an array, or holds more than `opsPerEditMax` ops (checked before any op is read), or holds a start op anywhere but the first position, or holds more than one start op, or any op is malformed (not a plain object, unknown type, missing or extra key including `__proto__`, bad path, a path that is not settable or addable, a segment of the wrong kind, a negative or too large index, or a value that does not match the schema at the path), THEN THE parser SHALL reject the whole list and return no ops. **(all inputs)**
5.8 THE parser SHALL check each op using only the op and the schema. It SHALL leave to `applyOps` and the final validation whether an id in a path exists, whether an index is inside the collection, whether a new id is unique, whether a count limit holds after the edit, whether references resolve, and whether a template id is in the catalog.
5.9 WHEN the parser rejects a list, THE error result SHALL hold entries with a code from the fixed list, the op position (omitted for list-level errors), and a path as in 4.13, and SHALL NOT contain text copied from the input except ids that passed 3.6. **(all inputs)**
5.10 WHEN the parser is given an array of at most `opsPerEditMax` ops that all meet 5.2 to 5.5 and 5.7, including the empty array, THE parser SHALL return an op list deep-equal to the input, also after a JSON round trip. **(all inputs)**
5.11 WHEN `applyOps` is given a recipe, any value as the op list, and an edit context, THE schema SHALL return an ok result holding a recipe or an error result holding none, SHALL NOT throw, and SHALL NOT modify the recipe, the ops, or the context (including the catalog). An ok recipe SHALL share no mutable object with the input or the catalog. **(all inputs)**
5.12 IF the parser rejects the list, or any op fails to apply, or the final recipe fails `validateRecipe`, THEN THE schema SHALL return an error result with no recipe. A partly applied recipe SHALL NOT be returned. **(all inputs)**
5.13 WHEN `applyOps` returns an ok result, THE recipe SHALL be accepted by `validateRecipe` with the same context. **(all inputs)**
5.14 WHEN `applyOps` is given the same recipe, ops, and context twice, THE schema SHALL return deep-equal results, with the same error entries in the same order. **(all inputs)**
5.15 THE schema SHALL apply the ops in list order to a copy, each op to the recipe the earlier ops left, and SHALL validate only the final recipe, so a state between two ops that would fail validation does not cause a rejection when the final recipe is valid.
5.16 WHEN `applyOps` is given an empty op list and a valid recipe, THE schema SHALL return an ok result deep-equal to the recipe. WHEN the recipe is one `validateRecipe` rejects, THE schema SHALL return an error result.
5.17 WHEN a start op is applied, THE schema SHALL replace the working recipe with a copy of the named seed recipe from the catalog (`switch_template`) or with a copy of the `compose` value, before the remaining ops apply. IF a `switch_template` id is not in the catalog, THEN THE schema SHALL reject the edit with an error code and the op position. What carries over from the old recipe (camera sprites, label) is decided by spec AI as a change to this spec.
5.18 IF a `set` or `remove` op names an entry that does not exist when it applies, or an `add` op adds an id that already exists, THEN THE schema SHALL reject the edit with an error code and the op position.
5.19 WHEN a `remove` leaves a reference to the removed entry in the final recipe, THE schema SHALL reject the edit through the reference check (4.4), with each dangling path. IF a later op in the same list removes or changes every such reference, THEN THE schema SHALL NOT reject the edit for that reason.
5.20 THE edit context type SHALL require the seed catalog, the limits, and both size functions, so a call that leaves one out fails the TypeScript typecheck. THE size gate of 4.16 SHALL apply to the final recipe of an edit.
5.21 THE schema SHALL export `applyOps` and `validateRecipe` as pure functions with no I/O, clock, randomness, or state kept between calls, and every error entry SHALL hold a code from the fixed list and a path or op position, never free text from the recipe or the ops. **(all inputs)**

### R6. JSON Schema export
**User story:** As the genie route and the MCP server, I want JSON Schema made from the same Zod types, so that the model's structured output and the tool inputs match the validator.

6.1 THE schema SHALL generate exactly two JSON Schema documents, one for the recipe and one for the edit op list, with Zod 4's built-in export from the same Zod objects the validator and the parser use, each naming its JSON Schema draft in `$schema`.
6.2 WHEN the schema package is built, THE build SHALL write both documents to a generated file that holds only JSON data. THE schema SHALL export the documents as data read from that file, and importing the export SHALL NOT call Zod's JSON Schema export (a Cloudflare Worker does no schema building at startup).
6.3 WHEN the schema's tests run, THE test SHALL generate both documents in memory and compare them byte for byte with the generated file, and SHALL fail with a message naming the file when it is missing or different.
6.4 THE generation SHALL be byte-identical across runs and processes: the same key order, indentation, LF line endings, and one trailing newline.
6.5 IF a Zod schema that feeds either document uses a construct the export cannot represent, THEN generation SHALL fail naming the schema path, the build SHALL exit with a failure status, and the generated file SHALL stay unchanged.
6.6 THE genie route and the MCP server SHALL pass every model or tool op list to `applyOps` with a full edit context before using it, and SHALL NOT accept an op list because it conforms to the JSON Schema, because JSON Schema cannot express the reference, compatibility, and size checks.

### R7. Engine contract and determinism
**User story:** As the web host, the health test, and the MCP server, I want the engine behind one pure contract, so that boot tests, snapshots, and replays work the same way everywhere.

7.1 THE engine SHALL export `createGame(recipe, seed)`, `stepGame(state, buttons)`, `renderGame(state, target?)`, `hashGameState(state)`, and one console `Simulation` value whose `step`, `render`, and `hash` are those functions. `stepGame` SHALL return a console `StepResult` (the next state and an ordered list of console audio events). `renderGame` SHALL return a console framebuffer with a valid shade index for every pixel; when `target` is given it SHALL write into `target` and return it, with contents equal to a call without `target`.
7.2 THE engine SHALL type the `recipe` parameter of `createGame` as the validated recipe type, so a plain object literal or a `JSON.parse` result is a compile error.
7.3 WHEN `createGame` is given any number as the seed, THE engine SHALL store `seed >>> 0` as the PRNG state, so `createGame(r, s)` and `createGame(r, s >>> 0)` hash equal. **(all inputs)**
7.4 THE engine SHALL build every game state only from plain objects, arrays, strings, finite numbers, booleans, and typed arrays, so a `structuredClone` deep-equals the original. **(all inputs)**
7.5 WHEN `stepGame` is given any number as the input mask, THE engine SHALL give the same result as with `toSimMask(m)`: equal hash, equal render, and deep-equal audio events. **(all inputs)**
7.6 WHEN `createGame`, `stepGame`, `renderGame`, or `hashGameState` is called, THE engine SHALL leave its arguments unchanged. **(all inputs)**
7.7 THE engine SHALL compute `hashGameState` with the console `hashWords` over a serialization in a fixed field order that does not depend on object key order, giving an integer from 0 to 4294967295, equal for deep-equal states. The serialization SHALL include every field `stepGame` or `renderGame` reads except the audio state and the queued audio commands, because audio is output only. IF two states differ only in audio, THEN THE engine SHALL give next states that are equal outside audio and equal framebuffers. **(all inputs)**
7.8 THE engine SHALL NOT read the clock, `Math.random`, `Math.sin`, `Math.cos`, `Math.pow`, `Math.exp`, or `**`, and SHALL draw randomness only from the PRNG in the game state, in a fixed order. Positions and velocities SHALL use fixed-point integers, and order SHALL come from arrays. The guard from console task 1.3 and engines task 1.3 enforces this.
7.9 WHEN a game is created from a valid recipe and stepped with the same seed and the same input log twice, THE engine SHALL give equal `hashGameState` values on every frame, and a game resumed from a snapshot SHALL continue with the same hashes as the original. **(all inputs)**
7.10 WHEN `stepGame` is given any valid recipe and any input log of 0 to 600 frames, THE engine SHALL NOT throw, SHALL finish every frame, and SHALL keep the state inside its bounds: every counter from 0 to its `max`, health from 0 to `healthMax`, live entities at most `liveEntitiesMax`, every position and velocity a finite integer inside the fixed-point range, every entity inside the level (or removed), and a valid shade for every rendered pixel. **(all inputs)**
7.11 WHEN `checkSimulationContract` runs on the engine's `Simulation` for any valid recipe, any seed, any input log of 0 to 600 frames, and any checkpoint interval, THE result SHALL be an empty violation list. **(all inputs)**
7.12 THE engine SHALL export a pure converter from a recipe's asset table to console data: each JSON tile to the console packed bytes (`packTile` of its shades in row order), and the sounds to a console sound bank in asset table order. The conversion lives in `packages/engines`, because the schema may not import console runtime functions.
7.13 THE engine SHALL re-export the console `rngNext` as the same function (D-24). THE engine's only supported engine version is 1.

### R8. Frame order and the rule interpreter
**User story:** As a seed author and the genie, I want rules to run in one fixed, documented order, so that the same recipe always plays the same and a rule never depends on hidden timing.

8.1 WHEN `stepGame` steps a frame, THE engine SHALL run these phases once each in this order: input, player movement, entity movement, spawners, collisions, rules, the spawn and destroy queues, win and lose checks, then a level change queued in that frame. A phase with no work SHALL run as a no-op in the same position.
8.2 THE engine SHALL check every trigger only in the rules phase and evaluate each rule once per rules phase, in recipe order. Events found by earlier phases of the same frame SHALL be visible to that rules phase.
8.3 WHEN the rules phase runs, THE engine SHALL evaluate every trigger and condition against the state as it was at the start of the phase, so whether a rule fires never depends on its position in the recipe or on an action queued in the same frame. A change made by an action SHALL first be seen by the next frame. **(all inputs)**
8.4 WHEN a rule fires, THE engine SHALL append its actions to the frame's action queue in list order. Rules are appended in recipe order, and several firings of one rule in event order. THE engine SHALL apply the queue in order, each action to the state the previous one left, except `spawn` and `destroy`, which apply in the spawn and destroy queues phase in queue order.
8.5 THE engine SHALL give each entity a spawn index when it enters a level: placements in list order at level start, then spawns in the order they apply. Indices SHALL only increase and SHALL NOT be reused in a level. Entities are listed by ascending index. Collision pairs are checked with the player's pairs first, then entity pairs by the lower index, then the higher.
8.6 WHEN a `button_pressed` trigger names a button, THE engine SHALL fire it only in a frame where the button's bit is set and was clear in the previous frame's mask. The mask before the first frame is all released, and the previous mask carries across a level start. **(all inputs)**
8.7 WHEN a level starts, THE engine SHALL arm every rule whose trigger is `game_start`, `counter_reached`, `all_collected`, or a one-shot `timer`, and each armed rule SHALL fire at most once until the next level start. `counter_reached` fires in the first frame where the counter at the start of the rules phase is at or above the value. `all_collected` fires in the first frame where the level has no live entity of the kind after it has had at least one since the level started. A one-shot `timer` fires when the level frame equals its frames; a repeating one fires at every multiple.
8.8 IF a rule's condition is false when its trigger fires, THEN THE engine SHALL count the firing as used: an armed rule is disarmed and an edge trigger waits for its next edge.
8.9 THE engine SHALL fire `touch` once at the start of each overlap of two matching things, in either order, `area_entered` in the frame the player enters an area, `health_zero` in the frame a health goes from above zero to zero, and `entity_destroyed` in the frame after an entity is removed by any means.
8.10 THE engine SHALL run the built-in role reactions (R10.8, R10.9) as actions placed in the action queue before the recipe rules' actions, driven by the same events.
8.11 THE engine SHALL clamp every numeric action to its range and never throw. A `spawn` past `liveEntitiesMax` is skipped; when several win or lose outcomes happen in one frame the first in evaluation order is kept; a touched item with a full inventory stays in the level; when several `change_level` actions apply in one frame only the first in queue order counts (D-62).
8.12 THE engine SHALL guarantee that a frame ends: actions never trigger rule evaluation in the same frame, and the action queue holds at most `rulesMax × actionsPerRuleMax` recipe actions plus the built-in reactions.

### R9. Player control and abilities
**User story:** As a player, I want the character to move and act the way the genie said, with the 8 buttons only.

9.1 WHEN the control style is `platform`, THE engine SHALL set the player's horizontal velocity to `walkSpeed` toward exactly one held direction of Left and Right (0 if both or neither), apply world gravity, and sweep the move per axis.
9.2 WHEN the control style is `auto_run`, THE engine SHALL move the player right by `runSpeed` every frame, stopped flush by a blocker, ignore Left and Right, and apply world gravity.
9.3 WHEN the control style is `flap`, THE engine SHALL set the vertical velocity to `-flapStrength` in each frame where A is newly pressed, otherwise add world gravity, and move right by `walkSpeed` every frame whatever the D-pad holds (D-108, 2026-11-22; it was "toward exactly one held direction").
9.4 WHEN the control style is `four_way`, THE engine SHALL move the player by `walkSpeed` along one axis only, using the first held direction in the order Up, Down, Left, Right, apply no gravity, and keep no velocity.
9.5 WHEN A is newly pressed and the player has `jump` and is grounded, THE engine SHALL set the vertical velocity to `-jumpStrength`. WHEN it is newly pressed in the air, the player has `double_jump`, and no air jump was used since the last grounded frame, THE engine SHALL do the same once. Otherwise A SHALL do nothing for jumping. `jump` and `double_jump` apply only under `platform` and `auto_run` (R1.7).
9.6 WHEN B is newly pressed, the player has `dash`, and the dash is not cooling down, THE engine SHALL, for `dashFrames` frames, set the horizontal velocity to the facing direction times `dashSpeed` (under `four_way`, the last direction moved), then start the cooldown (design.md constants).
9.7 WHEN the player has `phase`, THE engine SHALL ignore solid tiles and solid-role entities for the player's movement, and SHALL NOT let the player leave the level (or SHALL wrap it when `world.wrap` is true; under gravity only X wraps, D-108).
9.8 WHEN B is newly pressed, the player has `shoot`, and the shot is not cooling down, THE engine SHALL spawn an entity of `projectileDef` in front of the player moving in the facing direction at `projectileSpeed`, subject to the live entity limit.
9.9 WHEN a `toggle_ability` action applies, THE engine SHALL change the ability from the next frame. WHEN a `set_gravity` action applies, THE engine SHALL set `world.gravity` for use from the next frame. Both persist across level changes.
9.10 THE engine SHALL sweep every move per axis (X, then Y) against the blocker edges between the start and end position, so no speed within its named range lets the player pass through a one-tile blocker. WHEN the player's top passes the bottom of a level with `world.gravity` above 0, wrap or not (D-108), THE engine SHALL set the player's health to 0 (a pit).

### R10. Entity behaviors, roles, and collision
**User story:** As the genie, I want a few composable entity behaviors and roles, so that "a rival cat that chases pizza" or "ghosts that drift through walls" is a combination of blocks and not a new engine.

10.1 THE engine SHALL implement the eight behaviors exactly as the table in design.md "Behaviors" defines them: `drift`, `patrol`, `wander`, `seek`, `flee`, `bounce`, `shoot`, and `lifetime`.
10.2 THE engine SHALL run an entity's behaviors in the order listed in its definition, entities in ascending spawn index, and the last behavior that sets a velocity on an axis wins that axis.
10.3 WHEN `seek` or `flee` chooses a target, THE engine SHALL pick the live entity (or the player) matching the target with the smallest Manhattan distance between top-left positions, ties to the lowest spawn index (the player counts as lowest), and SHALL use integer arithmetic only. IF there is no target, THE engine SHALL leave the entity still. **(all inputs)**
10.4 THE engine SHALL draw randomness for `wander` only from the game state's PRNG, once per decision, in spawn order.
10.5 WHILE an entity's `gravity` flag is true, THE engine SHALL add world gravity to its vertical velocity each frame, clamped to the velocity range, and SHALL let `seek`, `flee`, `wander`, and `patrol` act on the horizontal axis only.
10.6 THE blockers SHALL be solid tiles and live entities whose role is `solid`. Entities of kind `ghost` and the player with `phase` SHALL ignore blockers.
10.7 THE engine SHALL decide overlap on integer boxes (the floor of the fixed-point position, half-open, 8 or 16 pixels): two things overlap when both axes share at least one pixel. THE engine SHALL remove any entity whose box is wholly outside the level, firing `entity_destroyed`, unless `world.wrap` is true, in which case it wraps.
10.8 WHEN the player touches a `hazard` entity and is not in its hurt window, THE engine SHALL lower the player's health by the entity's `damage` and open a hurt window (design.md constants) in which no further damage applies. WHEN the player touches a `collectible` entity, THE engine SHALL remove it and add its `reward.amount` to the reward counter (kind `coin`), or add its definition id to the inventory (kinds `item` and `key`). A `solid` entity blocks movement. A `neutral` entity does nothing by itself.
10.9 WHEN an entity of kind `projectile` fired by the player touches a `hazard` entity, THE engine SHALL remove the projectile and lower that entity's health by 1, removing it at 0. WHEN a projectile fired by an entity touches the player, THE engine SHALL treat it as a hazard touch and remove the projectile. A projectile SHALL be removed when blocked or when its `lifetime` ends.

### R11. Counters, spawners, outcomes, levels, and inventory
**User story:** As a kid, I want races, scores, waves, doors, and endings that work the way I described.

11.1 THE engine SHALL keep each counter at an integer from 0 to its `max`. THE `add_counter` action SHALL add its amount and `set_counter` SHALL set its value, each clamped to that range.
11.2 THE engine SHALL run each spawner of the current level from level frame `startFrames` (the first spawn) and then every `everyFrames` frames, creating one entity of its definition at its position plus a random whole-tile offset from 0 to `spreadX` tiles drawn from the PRNG (no number is drawn when `spreadX` is 0), only while fewer than `maxAlive` entities of that definition are alive and the live limit allows.
11.3 THE engine SHALL, in the win and lose checks phase and only while no outcome is set, check the win goals in recipe order and then the lose goals, and the first one met SHALL set the outcome. `win` and `lose` actions set the outcome first. Goals: `collect_all` (the level has no live entity of the kind, after it had one), `reach_exit` (the player overlaps the area), `survive` (the level frame reaches the frames), `reach_counter` (a counter is at or above the value), `health_zero` (the player's health is 0), `timer_out` (the level frame reaches the frames).
11.4 WHEN an outcome is set, THE engine SHALL stop simulating: every later `stepGame` on that state SHALL return a state equal to it.
11.5 WHEN a level starts, THE engine SHALL create placements as entities in list order, put the player at the level's start, reset the level frame, timers, trigger memory, and pending events, and keep counters, flags, inventory, health, abilities, and world gravity.
11.6 THE engine SHALL keep a fixed-size inventory of entity definition ids (at most `inventorySlots`), starting with the recipe's starting items. `has_item` SHALL be true while the id is in it.
11.7 THE engine SHALL keep one boolean per distinct flag name, in a table sorted by name, so no flag depends on key order.

### R12. Scene, HUD, and audio output
**User story:** As the web host, I want a finished scene and sound events every frame, so that the app only blits pixels and plays sounds.

12.1 THE engine SHALL build the scene for `renderScene` from the current level's tile map (the recipe's tile assets in table order are the bank), the player's sprite first, then entities by ascending spawn index, skipping entities wholly off screen and stopping before a sprite that would exceed the console sprite limits (the player is first, so it is never dropped), and the HUD. The host picks the palette from `skin.palette`; the engine does not pass it.
12.2 THE engine SHALL choose the art frame as `floor(frame / 8) % frameCount` and flip a sprite horizontally from the facing or direction of the thing it draws.
12.3 THE engine SHALL scroll the background so the screen centers on the player and stays inside the level (zero on an axis where the level fits the screen), and `screen_shake` SHALL offset the scroll by plus or minus 2 pixels on alternate frames, then clamp again.
12.4 THE engine SHALL draw the HUD as text only: row 0 shows the first counter's label and value on the left and the player's health on the right; row 1 shows the second counter's label and value when it exists; `show_text` text fills the bottom three rows. Text is cut into lines of the screen width without word wrapping.
12.5 WHEN a `play_sound` action applies, THE engine SHALL queue an audio command through the audio slot, skip it quietly when the sound is not in the bank, and return the console's audio events from `stepGame` in order. Audio SHALL NOT change any non-audio field of the state or any pixel (7.7).

### R13. Seed recipes and the health test
**User story:** As the genie and a first-time player, I want a few playable starting recipes that are known to be valid and fun, so the genie has good examples and the app is never empty.

13.1 THE `templates/` folder SHALL hold four seed recipes as JSON data: `haunted-forest-runner` (`platform`), `crypt-crawler` (`four_way`, doors and keys), `falling-pumpkins` (spawner and falling hazards), and `cat-pizza-race` (a rival that seeks pizza, two counters, first to 10 wins). Each file name SHALL equal its `templateId`. Each seed SHALL use the console's default palette (D-16) unless it names another built-in palette.
13.2 THE health test SHALL, for every seed file, check that `validateRecipe` accepts it with the stand-in size functions, that `createGame` boots it, and that it runs 600 frames under three input logs (no input, Right held, and a fixed pseudo-random log) without throwing.
13.3 THE health test SHALL run each of those games twice and check equal `hashGameState` on every frame, and SHALL check that the first rendered frame holds more than one shade.
13.4 THE health test SHALL fail when a seed file is not valid JSON, fails validation, or has an id that differs from its file name, and SHALL name the file.
13.5 THE seeds SHALL be playable with the 8 console buttons only, and each SHALL have at least one way to win and one way to lose (guaranteed by 4.12).
13.6 A seed SHALL ship only after a human plays it and records a verdict in `templates/PLAYTESTS.md`. The play tests are human tasks and are not automated.

### R14. Shared test generators
**User story:** As every package that tests against recipes, I want shared generators of valid and hostile data, so that no package writes its own and the properties agree on what a valid recipe is.

14.1 THE schema SHALL export from `@retrogenie/schema/testing`: `arbRecipe` (valid recipes), `arbHostile` (any JSON-like and non-JSON value), `arbEditOps` (op lists that parse), and `arbMalformedOps` (lists that the parser must reject). THE main entry SHALL NOT export anything from `testing` or the stand-in size functions.
14.2 THE recipes `arbRecipe` yields SHALL pass `validateRecipe` (checked in the generator's own test), and over a fixed number of samples SHALL cover every control style, ability, entity kind, role, behavior, trigger, condition, action, and goal at least once.
14.3 THE generators SHALL draw only from fast-check's seeded randomness.

## Out of scope
- The battle engine, turn-based duels, the battle config, `turn_start`, and the Link Cable (packages/link, relay, trade). Deferred, see `docs/deferred.md`.
- Separate platformer, top-down, and catcher-runner engines. The Arcade engine covers their play patterns. Deferred as extra engine rows.
- Golden hashes and their update script, schema migrations, engine version pinning with old behavior kept, the template catalog builder and content hash, the max-limit and worst-case recipe builders, the performance script, and the other six seed recipes. Deferred.
- The 36 property tests of the four-engine revision that no longer back a live claim. Deferred.
- The genie, its prompt, and the sprite library (spec AI), the cartridge format and size functions (spec CF), photo-to-sprite (spec CS), and the web app (spec UI).
