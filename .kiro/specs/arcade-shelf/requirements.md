# Requirements Document

## Introduction

Spec AS (Arcade Shelf) replaces the four-seed model of D-58 and D-72 with three layers:

1. **Arcade Shelf**: polished games for players, each with 5 to 8 levels, its own characters, music, a difficulty ramp, and story text. Wave 1 is six games. Wave 2 (six more) is deferred. Cat Pizza Race is cut.
2. **Pattern Recipes**: about 10 small, hidden, single-screen recipes, one mechanic each, each with tags. They replace the four seeds as `switch_template` targets, as the `TEMPLATES` catalog, and as the source of compose few-shot examples.
3. **Asset Library**: a standalone, authored, tagged library of art and sound, and a builder that produces the genie's generated library from it. This spec builds the format, the tag scheme, the builder, and only the Wave 1 slice of content.

The spec is lean (credit plan D-86): 10 requirements and one live property (AS-P1, few-shot selection). Limits and vocabulary are named, not copied: they live in `.kiro/steering/console-spec.md` and `SCHEMA_LIMITS` of `@retrogenie/schema`. The spec adds no engine, trigger, condition, action, entity kind, ability, behavior, role, or limit, and changes no Recipe schema field.

**Assumptions (not requirements).**
- Shelf games and Pattern Recipes are plain Recipe files that pass `validateRecipe`. Proposed folders are `templates/shelf/<id>.json` and `templates/patterns/<id>.json`; the design confirms them. Each file's `templateId` equals its file name.
- Tags live outside the Recipe (for example in a pattern index file), because the Recipe schema is strict and does not change.
- Authoring of the six Wave 1 recipes uses Sonnet 5.5 with routing unchanged, and Opus 5.5 only after two failures on the same recipe (2-strike rule in `model-routing.md`). This is recorded as a decision (R10.1).
- The health checks reach level n without changing `packages/engines` (for example by booting a copy of the recipe whose level list starts at level n). The design picks the method.
- The share link shape follows D-91: `<app address>/#seed=<Shelf_Id>` for an unmodified shelf game, next to the existing `<app address>/#c=<Share_Text>`.

## Glossary

- **Recipe**: the JSON game description defined by `packages/schema`.
- **Arcade_Shelf**: the player-facing list of Shelf_Games in `apps/web`. It is a different thing from the CF **Shelf** of saved cartridges.
- **Shelf_Game**: a polished game Recipe on the Arcade_Shelf.
- **Shelf_Id**: the kebab-case `templateId` of a Shelf_Game.
- **Shipped_Shelf_Game**: a Shelf_Game whose id has a row with verdict `ship` and content review `pass` in `templates/PLAYTESTS.md`.
- **Pattern_Recipe**: a small, single-level Recipe that shows one mechanic. Pattern_Recipes are never shown to players.
- **Pattern_Catalog**: the ordered list of Pattern_Recipes with their ids and Tags, used as the genie's `TemplateCatalog`.
- **Tag**: a lowercase word from the closed Tag_Vocabulary.
- **Tag_Vocabulary**: the one closed list of Tags shared by the Pattern_Catalog and the Asset_Library.
- **Pattern_Selector**: the pure function in `packages/genie` that maps a wish string to Pattern_Recipe ids.
- **Asset_Library**: the authored, tagged art and sound entries in `assets/library/` (proposed).
- **Library_Builder**: `packages/genie/scripts/build-generated.ts`, which turns the Asset_Library into `packages/genie/generated/asset-library.json`.
- **Health_Suite**: the cross-package test suite in `tests/` that validates and boots Shelf_Games and Pattern_Recipes (today `tests/seeds.test.ts`).
- **Seed_Link_Flow**: what `apps/web` does when the app opens with a `#seed=` fragment.
- **Share_Modal**: the CF share modal in `apps/web`.

## Requirements

### Requirement 1: Shelf game validity and health

**User Story:** As a player, I want every game on the Arcade Shelf to start and run, so that no shelf game ever breaks in my hands.

#### Acceptance Criteria

1. THE Health_Suite SHALL check that every Shelf_Game passes `validateRecipe` with `SCHEMA_LIMITS` and `cartridgeSizeFns`, so it stays within the console-spec limits by name: `levelsMax`, `levelCellsTotalMax`, `entityDefsMax`, `rulesMax`, the tile bank size, the sound effect and music limits, and `cartridgeCompressedMax`.
2. THE Health_Suite SHALL boot every level of every Shelf_Game headless for 600 frames under at least two fixed input logs (no input, and a scripted button pattern), and SHALL fail the run when any frame throws.
3. THE Health_Suite SHALL check that every Shelf_Game uses only the `arcade` engine and the controls, abilities, entity kinds, roles, behaviors, triggers, conditions, and actions listed in `console-spec.md`.
4. THE Health_Suite SHALL check that every Shelf_Game has at least one win goal or `win` action and at least one lose goal or `lose` action, and that each Shelf_Game's `templateId` equals its file name.
5. THE Health_Suite SHALL run headless in Node with the same `@retrogenie/schema` and `@retrogenie/engines` code that the app uses, with no test-only engine.

### Requirement 2: Shelf game content bar

**User Story:** As a player, I want shelf games that feel finished, so that they are worth playing and showing to friends.

#### Acceptance Criteria

1. THE Health_Suite SHALL check that every Shelf_Game has at least 5 and at most 8 levels.
2. THE Health_Suite SHALL check that every level of every Shelf_Game shows one story line through a `show_text` action on a rule fired by `game_start`, with text no longer than `textLengthMax`.
3. THE Health_Suite SHALL check that every Shelf_Game assigns a music pattern in its audio slots and plays it when the game starts.
4. THE Health_Suite SHALL check that the player art slot of each Shelf_Game uses sprite art that no other Shelf_Game's player art slot uses.
5. THE Health_Suite SHALL check that, for every level after the first, at least one difficulty knob is harder than in the level before: more hazard placements, a faster hazard speed, or a shorter spawner interval.
6. THE Shelf_Games SHALL use original names, art, and sound in the spooky-cute style of `art-style.md` and `haunted-voice.md`, and SHALL contain no Nintendo names, characters, or lookalikes. A human checks this in the play test of R3.

### Requirement 3: Wave 1 games

**User Story:** As a player, I want six different kinds of game on the shelf, so that I can find one I like.

#### Acceptance Criteria

1. THE Arcade_Shelf SHALL hold exactly the six Wave 1 Shelf_Games below. The design confirms the proposed Shelf_Ids.

   | Proposed Shelf_Id | Game | Built from |
   |---|---|---|
   | `haunted-forest` | Haunted Forest | expands `haunted-forest-runner` |
   | `crypt-crawler` | Crypt Crawler | expands `crypt-crawler` |
   | `pumpkin-patch` | Pumpkin Patch | expands `falling-pumpkins` |
   | `ghost-flap` | Ghost Flap | new |
   | `graveyard-dash` | Graveyard Dash | new |
   | `candy-muncher` | Candy Muncher | new |

2. THE Haunted Forest Shelf_Game SHALL use `platform` controls, have 6 levels, and have a feather item whose pickup runs `toggle_ability` to turn on `double_jump`.
3. THE Crypt Crawler Shelf_Game SHALL use `four_way` controls with the `dash` ability, have 6 levels (floors) with keys and doors, have ghosts that use the `wander` and `seek` behaviors, and have a phase potion that turns on `phase` for 300 frames (5 seconds) and then turns it off. The 300 frames are counted from the pickup by a short-lived clock entity (`lifetime` behavior) whose `entity_destroyed` rule turns `phase` off (D-107, confirmed by the human).
4. THE Pumpkin Patch Shelf_Game SHALL be a catcher with no gravity, have 5 levels (nights), have good, rotten, and golden pumpkins with different counter or health effects, and have spawners whose interval is shorter in each later night.
5. THE Ghost Flap Shelf_Game SHALL use `flap` controls, have tombstone gaps to fly through, candles to collect, and bats as hazards.
6. THE Graveyard Dash Shelf_Game SHALL use `auto_run` controls, have 5 levels (stages), and have gaps, spikes, and coins.
7. THE Candy Muncher Shelf_Game SHALL use `four_way` controls in a maze, win when all candy is collected (`collect_all`), have ghosts that chase the player, and have a power candy whose pickup sets a flag that makes ghosts edible while the flag is on.
8. WHEN the author of a Wave 1 recipe finds that a game in this table needs a block that `console-spec.md` does not list, THE author SHALL stop and propose a spec change instead of adding the block.

### Requirement 4: Play-test gate

**User Story:** As the team, I want only human-approved games in front of players, so that nothing boring or off-tone ships.

#### Acceptance Criteria

1. THE `apps/web` production build SHALL list on the Arcade_Shelf only Shipped_Shelf_Games, with the verdict read from `templates/PLAYTESTS.md` as the single source.
2. WHILE the app runs as a development build, THE Arcade_Shelf SHALL list every Shelf_Game and SHALL mark each one that is not a Shipped_Shelf_Game as not play-tested, so humans can play-test it.
3. THE agents of this spec SHALL NOT add, edit, or remove rows or verdicts in `templates/PLAYTESTS.md`. Humans add rows.
4. IF a Shelf_Game's latest `PLAYTESTS.md` row has verdict `fix` or `cut`, or a content review of `fail`, THEN THE `apps/web` production build SHALL leave that Shelf_Game off the Arcade_Shelf.

### Requirement 5: Playing, remixing, and sharing a shelf game

**User Story:** As a player, I want to play a shelf game, change it with the genie, and share it, so that a friend can play the original or my remix.

#### Acceptance Criteria

1. WHEN the player picks a Shelf_Game on the Arcade_Shelf, THE `apps/web` shell SHALL boot that Shelf_Game's Recipe.
2. WHEN the player asks the genie for an edit while a Shelf_Game is loaded, THE genie pipeline SHALL apply the edit to the loaded Recipe through the normal edit operations, with the Shelf_Game Recipe in the `RECIPE` block.
3. WHEN the Share_Modal opens and the canonical bytes of the current Recipe equal the canonical bytes of a Shipped_Shelf_Game's Recipe, THE Share_Modal SHALL show the link `<app address>/#seed=<Shelf_Id>` (D-91 shape) and a QR code of that link.
4. WHEN the Share_Modal opens and the current Recipe differs from every Shipped_Shelf_Game Recipe, THE Share_Modal SHALL build the `#c=` link and apply the `FRAGMENT_LINK_MAX_CHARS` and `QR_MAX_LINK_CHARS` rules exactly as spec CF R5 and D-90 define.
5. THE genie pipeline SHALL NOT send any Shelf_Game Recipe or Shelf_Id in the `TEMPLATES` block or as a few-shot example, and SHALL reject a `switch_template` op whose `templateId` is a Shelf_Id with the existing unknown-template error.

### Requirement 6: Opening a seed link

**User Story:** As a friend who gets a seed link, I want the shelf game to open, and a bad link to be refused kindly, so that nothing hostile can run.

#### Acceptance Criteria

1. THE `@retrogenie/cartridge` fragment parsing used by `apps/web/src/open-link.ts` SHALL recognize both the `#c=` prefix and the `#seed=` prefix and SHALL return which prefix matched together with the text after it.
2. WHEN the app opens with a `#seed=` fragment whose text is a Shipped_Shelf_Game's Shelf_Id, THE Seed_Link_Flow SHALL show the same preview as spec CF R4.6 (title as plain text, Play, Save to shelf, Close) and SHALL boot the Shelf_Game only when the player taps Play.
3. IF the `#seed=` text is empty, is not kebab-case, is longer than `idLengthMax`, or is not the Shelf_Id of a Shipped_Shelf_Game (including a Pattern_Recipe id and an unshipped Shelf_Id), THEN THE Seed_Link_Flow SHALL end in the `failed` state with one line worded as `haunted-voice.md` says and one Close button, SHALL NOT boot anything, SHALL NOT show the fragment text, and SHALL leave the current game and the CF Shelf unchanged.
4. FOR ALL strings after `#seed=`, THE Seed_Link_Flow SHALL end in either the preview of a Shipped_Shelf_Game or the `failed` state, and SHALL NOT throw. (For all inputs. Covered by example tests, not a live property, under the credit plan.)
5. WHEN the Seed_Link_Flow has shown the preview or the failure line, THE `apps/web` shell SHALL remove the `#seed=` fragment from the address bar as spec CF R4.9 defines for `#c=`.

### Requirement 7: Pattern Recipes

**User Story:** As the genie, I want small, clear examples of one mechanic each, so that I can build new games from them without wasting prompt space.

#### Acceptance Criteria

1. THE Pattern_Catalog SHALL hold between 8 and 12 Pattern_Recipes, each with a kebab-case id equal to its file name and between 1 and 8 Tags from the Tag_Vocabulary.
2. THE Health_Suite SHALL check that every Pattern_Recipe passes `validateRecipe`, has exactly one level whose width and height fit the screen size in tiles from `console-spec.md`, and boots headless for 600 frames without throwing.
3. THE Health_Suite SHALL check that the canonical JSON of every Pattern_Recipe is at most `PATTERN_BYTES_MAX` bytes (proposed 3,000 bytes, below the smallest current seed of 4,678 bytes; recorded as a decision).
4. THE Pattern_Catalog SHALL cover each of the four control styles (`platform`, `four_way`, `flap`, `auto_run`) in at least one Pattern_Recipe, and each player ability in `console-spec.md` in at least one Pattern_Recipe.
5. THE Pattern_Catalog SHALL hold one AI-rival Pattern_Recipe that keeps the mechanic of `cat-pizza-race`: a rival entity that seeks collectibles, a second counter for the rival, and a `counter_reached` rule that decides the winner.
6. THE `apps/web` shell SHALL NOT show any Pattern_Recipe to the player in the Arcade_Shelf or in any picker.

### Requirement 8: Patterns replace the seeds in the genie

**User Story:** As a developer, I want one catalog of patterns behind every genie path, so that the old seed list does not linger in prompts or code.

#### Acceptance Criteria

1. THE `apps/api` seed code (`apps/api/src/seeds.ts`) SHALL build the genie `EditContext` catalog from the Pattern_Catalog, so that `switch_template` accepts exactly the Pattern_Recipe ids.
2. THE `TEMPLATES` block built by `packages/genie/src/user-prompt.ts` SHALL list one summary per Pattern_Recipe, including its Tags, and SHALL list no Shelf_Game and none of the four old seed ids that are not Pattern_Recipe ids.
3. WHEN the genie runs at level 3 (compose), THE genie pipeline SHALL put the full prompt form of each Pattern_Recipe that the Pattern_Selector returns into one delimited data block, in the order the Pattern_Selector returns them, and SHALL treat that block as data, never instructions.
4. THE `cat-pizza-race` template file SHALL be removed from the set the app, the genie, and the Health_Suite load (Cat Pizza Race is cut), and its mechanic SHALL live only in the AI-rival Pattern_Recipe of R7.5.

### Requirement 9: Few-shot selection

**User Story:** As a player making a wish, I want the genie to look at the examples closest to my wish, so that the game it composes matches what I asked for.

#### Acceptance Criteria

1. THE Pattern_Selector SHALL be a pure function of the wish string and the Pattern_Catalog that scores each Pattern_Recipe by how many of its Tags appear as whole words in the lowercased wish, and SHALL make no model call, network call, clock read, or random draw.
2. THE Pattern_Selector SHALL return the highest-scoring Pattern_Recipe id first, SHALL add the second-highest id only when its score is above 0, and SHALL break ties by Pattern_Catalog order.
3. IF no Tag appears in the wish, THEN THE Pattern_Selector SHALL return exactly one id, the default Pattern_Recipe id named in the Pattern_Catalog.
4. FOR ALL wish strings, including the empty string, very long strings, and strings with non-ASCII characters or block delimiters, THE Pattern_Selector SHALL return 1 or 2 distinct ids that exist in the Pattern_Catalog, SHALL NOT throw, and SHALL return the same ids in the same order for the same input (AS-P1, live property).

### Requirement 10: Asset Library, builder, and records

**User Story:** As a recipe author and as the genie, I want one tagged library of art and sound, so that games share good assets and the genie can pick them by meaning.

#### Acceptance Criteria

1. THE Asset_Library SHALL store each tile, sprite, tile set, sound effect, and music pattern as an entry with a unique id and between 1 and 8 Tags from the Tag_Vocabulary, using the tile form of D-64 (8 rows of 8 shade digits) and sprite sizes of 8 × 8 or 16 × 16 with at most `artFramesMax` frames.
2. THE Asset_Library SHALL hold the Wave 1 slice only: about 30 sprites and 4 tile sets, and the sound effects and music patterns the six Wave 1 Shelf_Games use.
3. WHEN the Library_Builder runs, THE Library_Builder SHALL read only the Asset_Library and SHALL write `packages/genie/generated/asset-library.json` with the Tags of every sprite and tile entry.
4. IF an Asset_Library entry has a duplicate id, a Tag outside the Tag_Vocabulary, a row that is not 8 shade digits, or a frame count above `artFramesMax`, THEN THE Library_Builder SHALL stop with an error that names the entry id and SHALL leave the generated file unchanged.
5. FOR ALL runs on the same Asset_Library, THE Library_Builder SHALL write byte-identical output, and a test SHALL check that the committed generated file equals a fresh build. (For all inputs. Covered by an example test, not a live property.)
6. THE `libraryMenu` function in `packages/genie/src/asset-library.ts` SHALL write one line per sprite and tile entry with its id, its kind, and its Tags.
7. THE spec SHALL record decisions D-94 onward in `docs/decisions.md`: the `#seed=` link (R6), the authoring routing (Sonnet 5.5, Opus 5.5 only after 2 failures), the deferred asset scope, tag-based few-shot selection (R9), the Wave 1 and Wave 2 split, the Cat Pizza Race cut, `PATTERN_BYTES_MAX`, and the replacement of the four-seed model of D-58 and D-72.
8. THE spec SHALL add the code `AS` and the folder `arcade-shelf` to the spec map in `.kiro/steering/spec-conventions.md`, and SHALL add rows to `docs/deferred.md` for Wave 2 and the rest of the Asset_Library, each with a reason and a resume step.
9. THE spec SHALL update these consumers to the three-layer model: `apps/web/src/seed-catalog.ts`, `apps/api/src/seeds.ts`, `packages/genie/scripts/build-generated.ts`, `packages/genie/generated/asset-library.json`, `packages/genie/src/asset-library.ts`, `packages/genie/src/user-prompt.ts`, `tests/seeds.test.ts`, and the documents `.kiro/steering/template-authoring-guide.md`, `.kiro/steering/product-overview.md`, `.kiro/steering/ai-edit-rules.md`, and `templates/README.md`.

## Open points for the design

- **Empty shelf at first boot.** Until a human marks a Shelf_Game `ship`, the production Arcade_Shelf is empty. The design proposes what the app boots then (for example, the genie wish box with an empty-shelf line), and the human confirms.
- **Shelf_Ids.** The proposed ids in R3.1 rename two existing files (`haunted-forest-runner`, `falling-pumpkins`). The existing `PLAYTESTS.md` rows use the old ids, so a human adds rows under the new ids.
- **Default Pattern_Recipe** for R9.3, and the exact list of 8 to 12 patterns.
- **How the web build reads `PLAYTESTS.md`** (parsed at build time, or a generated list checked against it).

## Out of scope

All of these wait in `docs/deferred.md`.

- Wave 2 Shelf_Games: Bat Blaster, Trick-or-Treat Rush, Witch Tower, Graveyard Crossing, Last Lantern, Mansion Mystery.
- Cat Pizza Race as a Shelf_Game (cut, not deferred).
- Asset_Library content beyond the Wave 1 slice, and sound entries in `libraryMenu`.
- Any new engine, trigger, condition, action, entity kind, ability, behavior, role, or limit, and any change to the Recipe schema or `packages/engines`.
- A Remix button and lineage for shelf remixes; a remixed shelf game is shared as an ordinary `#c=` cartridge.
- Short links, the `/c/<id>` route, and server storage of Shelf_Games.
- A second model call for few-shot selection, embeddings, or synonym lists.
- Golden state hashes and migrations.
- The camera hero maker UI (D-89) and the Link Cable (D-73).
- Writing play-test verdicts; humans own `templates/PLAYTESTS.md`.
