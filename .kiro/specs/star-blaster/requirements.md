# Requirements Document
## Introduction
Spec SB (Star Blaster) adds the seventh game to the Arcade Shelf and the one engine feature it needs. The feature is an optional player field `aim` with the values `facing` and `up`. With `up`, the player's shot leaves the top of the ship and flies up the screen on the frame B is pressed. The game is `star-blaster`, a three-level vertical shooter that uses the existing `shoot` ability, the `shoot` enemy behavior, `change_level`, and a multi-hit boss.
The decision is D-126 (decided by the human on 2026-11-30). The spec is lean (credit plan D-114): 9 requirements, 5 live properties (SB-P1 to SB-P5), and one deferred property (SB-P6). Limits and vocabulary are named, not copied: they live in `.kiro/steering/console-spec.md` and `SCHEMA_LIMITS` of `@retrogenie/schema`. The spec adds no engine, trigger, condition, action, entity kind, ability, behavior, role, or limit. It adds one optional field to the Recipe schema and one vocabulary list (the aim modes).
**Assumptions (not requirements).**
- `aim` is optional and absent means `facing`. No existing recipe, cartridge, golden file, or share link changes (the design settles that `engineVersion` and `schemaVersion` stay at 1).
- Star Blaster is a plain Recipe file, `templates/shelf/star-blaster.json`, with `templateId` `star-blaster`, authored by Sonnet 5.5 (D-97) like the six Wave 1 games.
- The player steers with `platform` control and `world.gravity` 0, the way `pumpkin-patch` does. This is the "bottom-zone movement" of the brief. `four_way` was the other choice the human offered. The design records why `platform` is used.
- The human play test is a person's job. Agents never write a `ship` verdict, and no spec document claims the game is play-tested.
- Open question for the human (design, "Open questions"): the brief asks for a `pending` row for `star-blaster` in `templates/PLAYTESTS.md`, but requirement 4.3 of spec AS says agents never edit that file. R8.4 assumes the row is added, with the verdict `pending` and no content review, so it cannot ship the game.
## Glossary
- **Recipe**: the JSON game description defined by `packages/schema`.
- **Aim**: the optional field `player.aim`, one of the Aim_Modes.
- **Aim_Modes**: the closed list `facing`, `up`.
- **Player_Shot**: an entity created by the player's `shoot` ability (owner 1 in the engine), of the entity def named by `player.projectileDef`.
- **Star_Blaster**: the shelf game `templates/shelf/star-blaster.json`.
- **Mothership**: the boss entity def of Star_Blaster in level 3.
- **Health_Suite**: the cross-package test suite in `tests/` that validates and boots every shelf game (spec AS).
- **Play_Check**: `checkPlayable` in `apps/api/src/play-check.ts`, which boots a recipe under six scripted input patterns.
## Requirements
### Requirement 1: The `aim` field in the schema
**User Story:** As a game maker, I want to say that my ship shoots up, so that I can make a vertical shooter without code.
#### Acceptance Criteria
1. THE Recipe schema SHALL accept `player.aim` as an optional field whose only valid values are the Aim_Modes.
2. WHEN `player.aim` is absent, THE validator SHALL accept the recipe, SHALL NOT add the field to the validated recipe, and THE engine SHALL treat the player as `facing`.
3. IF `player.aim` holds any other value, such as another string, a number, or `null`, THEN THE validator SHALL reject the recipe with `bad_enum` or `wrong_type` at the path `player.aim`, and SHALL accept nothing.
4. THE `@retrogenie/schema` package SHALL export the Aim_Modes as a frozen list with its type, in the vocabulary entry point, in the order `facing`, `up`.
5. THE committed JSON Schema file SHALL describe `player.aim` as a string enum of the Aim_Modes, SHALL NOT list it as required, and SHALL keep the player object closed to unknown keys.
6. THE generator `arbRecipe` of `packages/schema` SHALL produce recipes with `aim` absent, `facing`, and `up`, so every downstream property test also covers the field.
7. WHEN `aim` is `up` and the player has no `shoot` ability, THE validator SHALL accept the recipe, because the field only matters to a shooting player.
Flags: 1.1 to 1.3 must hold for all inputs (SB-P1).
### Requirement 2: Aiming up in the engine
**User Story:** As a player, I want my laser to leave the top of my ship the moment I press B, so that shooting up feels instant and fair.
#### Acceptance Criteria
1. WHEN the player has the `shoot` ability, `aim` is `up`, B is newly pressed, the shot cooldown is 0, and the recipe names a `projectileDef`, THE engine SHALL queue one Player_Shot on that frame, and it SHALL exist at the end of that frame.
2. THE Player_Shot of `up` SHALL have `vx` equal to 0 and `vy` equal to minus `projectileSpeed`, whatever the player's facing is.
3. THE Player_Shot of `up` SHALL start above the player: its bottom edge is `PROJECTILE_OFFSET_PX` pixels above the player's top edge, and it is centered on the player horizontally, for player sizes 8 and 16 and shot sizes 8 and 16.
4. IF the position of an `up` shot is wholly outside the level, THEN THE engine SHALL create no entity, SHALL still start the shot cooldown, and SHALL throw nothing.
5. THE engine SHALL keep the shot cooldown, the fresh-press rule, the live entity limit, and the creation of the shot in the spawn phase exactly as they are for `facing`.
6. WHEN an `up` shot overlaps a hazard-role entity, THE engine SHALL destroy the shot and lower the hazard's health by 1, as it does for a `facing` shot today.
Flags: 2.1 to 2.4 must hold for all inputs (SB-P2).
### Requirement 3: No change for existing games
**User Story:** As a maker with a saved cartridge, I want my game to play exactly as before, so that the new field never breaks old games.
#### Acceptance Criteria
1. WHEN `aim` is absent or `facing`, THE engine SHALL queue the same Player_Shot as before this spec: `x` is the player's `x` plus the facing times `PROJECTILE_OFFSET_PX` pixels, `y` is the player's `y`, `vx` is the facing times `projectileSpeed`, and `vy` is 0.
2. FOR the same recipe, seed, and input log, THE engine SHALL produce the same state on every frame whether `aim` is absent or `facing`, apart from the definition hash that covers the recipe text.
3. THE state hashes of the shoot-bats pattern and the six Wave 1 shelf games under the pinned input logs SHALL equal the values recorded before this spec.
4. THE spec SHALL NOT change `engineVersion`, `schemaVersion`, the cartridge format, or any file of `packages/cartridge` or its golden fixtures.
5. THE determinism rules of `tech-conventions.md` SHALL hold for the new code: no wall-clock time, no `Math.random`, fixed-point integers only.
Flags: 3.1 to 3.3 must hold for all inputs (SB-P3).
### Requirement 4: Edit operations
**User Story:** As a player who remixes Star Blaster, I want the genie to be able to switch my ship between shooting up and shooting ahead, so that the field is not locked.
#### Acceptance Criteria
1. WHEN a recipe holds `player.aim` and an edit op sets `["player","aim"]` to an Aim_Mode, THE edit pipeline SHALL return a valid recipe whose `player.aim` is that value and whose other parts are equal to the input.
2. IF an edit op sets `["player","aim"]` to any other value, THEN THE edit pipeline SHALL reject the op with `op_bad_value` and leave the recipe unchanged.
3. IF an edit op sets `["player","aim"]` on a recipe that has no `aim` key, THEN THE edit pipeline SHALL reject it with `op_bad_path`, as it does for any missing key, and leave the recipe unchanged.
4. WHEN a `compose` op carries a player with `aim`, THE edit pipeline SHALL accept it under the same rules as R1.
5. THE steering text that becomes the genie prompt SHALL describe `aim` in one line and say that `compose` is the way to add it, and no code of `packages/genie` SHALL change.
Flags: 4.1 to 4.3 must hold for all inputs (SB-P5).
### Requirement 5: The shape of Star Blaster
**User Story:** As a player, I want a short space shooter with an arc: rocks, then an alien swarm, then a boss, so that I get a real ending.
#### Acceptance Criteria
1. THE Star_Blaster recipe SHALL be `templates/shelf/star-blaster.json` with `templateId` `star-blaster`, the title `Star Blaster`, the `arcade` engine, exactly 3 levels, and every level 20 tiles wide and 18 tiles high.
2. THE player SHALL use `platform` control, `world.gravity` 0, `aim` `up`, the abilities list `shoot` only, a projectile def of kind `projectile`, and a `lifetime` behavior on that def.
3. THE game SHALL use no `phase`, `dash`, `jump`, or `double_jump` ability, no collectible that raises health, and no rule that toggles an ability.
4. LEVEL 1 SHALL hold drifting asteroids (hazard role, behavior `drift`) and no shooting enemy. LEVEL 2 SHALL add alien enemies with the `shoot` behavior and `dir` `down`. LEVEL 3 SHALL hold the Mothership with `health` 6, role `hazard`, and the `shoot` behavior with `dir` `down`, together with a lighter field of asteroids and aliens.
5. WHEN the player's score reaches the level's threshold, THE game SHALL move to the next level with a `change_level` action, and SHALL follow the story flag convention of spec AS (`story_moved`, `on_<level id>`), so that each level shows one story line once.
6. WHEN the Mothership is destroyed, THE game SHALL win through a rule with the trigger `entity_destroyed` on the Mothership def and the action `win`.
7. WHEN the player's health reaches zero, THE game SHALL lose.
8. THE game SHALL play a music pattern from a `game_start` rule, SHALL play `hurt_snd` when the player touches a hazard of any kind it uses, and SHALL use the console sound presets or library sounds for the shot, the hit, the explosion, the win, and the lose.
9. THE game SHALL use art from `assets/library` where the library has it (the ship, the aliens, the Mothership, the asteroids, the shots, a space backdrop), and SHALL be original: no Nintendo, Namco, or Taito names, characters, or lookalikes.
10. THE ship SHALL stand out from the background by shade contrast (`art-style.md`), and the ship, the asteroids, the aliens, the Mothership, and the shots SHALL be told apart by silhouette.
Flags: none (examples and the health checks cover it; SB-P4 covers R6.2).
### Requirement 6: Health and determinism of Star Blaster
**User Story:** As a player, I want Star Blaster to start and run on every phone, so that it never breaks in my hands.
#### Acceptance Criteria
1. THE Health_Suite SHALL list `star-blaster` in its expected shelf, SHALL check it with every rule that spec AS applies to a shelf game (validity with `SCHEMA_LIMITS` and `cartridgeSizeFns`, the `arcade` engine, a win and a lose condition, one story line per level, a music pattern, `hurt_snd`, every level harder than the one before, the D-106 budgets), and SHALL allow seven games in the shelf.
2. FOR any input log of 600 frames, THE Health_Suite SHALL boot every level of Star Blaster without a throw, SHALL never see more live entities than `liveEntitiesMax`, and SHALL get equal state hashes from two runs of the same log.
3. THE Play_Check SHALL accept Star Blaster: it is not lost within 60 frames under any of the six scripted patterns while the player does nothing, it is not won within 240 frames, and the player can move.
4. THE shelf health row of Star Blaster SHALL pin: `platform` control, 3 levels, `aim` `up`, the `shoot` ability only, an enemy with the `shoot` behavior and `dir` `down`, a drifting hazard, a boss of `health` 6 with role `hazard`, and the `entity_destroyed` to `win` rule.
5. A scripted run of Star Blaster level 3 SHALL show that the Mothership dies after exactly 6 player shots that hit it, not before, and that the game is won on the frame after it is destroyed or sooner.
Flags: 6.2 must hold for all inputs (SB-P4). Property SB-P6 (R5.6 and R6.5 for all input logs) is deferred.
### Requirement 7: The game is reachable in the apps
**User Story:** As a developer, I want the seventh game in every catalog, so that the rack, the genie, and the checks all see it.
#### Acceptance Criteria
1. THE `apps/api` genie catalog SHALL hold `star-blaster` after the six Wave 1 shelf games, loaded from `templates/shelf/star-blaster.json` by a static import, and its test of the import list SHALL pass.
2. THE `apps/web` shelf catalog SHALL load `star-blaster` from `templates/shelf/`, and it SHALL stay off the production rack until `templates/PLAYTESTS.md` holds a `ship` verdict with a content review of `pass` for it.
3. WHEN the genie switches to `star-blaster`, THE route SHALL accept the switch like any other shelf game.
4. THE genie SHALL list `star-blaster` in `TEMPLATES` without an `about` line, and no keyword fallback SHALL pick it, until a later task adds its blurb (deferred).
5. THE tests that pin the number or the ids of shelf games in `apps/api`, `apps/web`, and `tests/` SHALL describe seven games, and no assertion about the six Wave 1 games SHALL be weakened.
### Requirement 8: Documents and records
**User Story:** As a reader of the repo, I want the steering, the product docs, and the records to say what the console does, so that nothing drifts.
#### Acceptance Criteria
1. THE `console-spec.md` file SHALL describe `aim` and the Aim_Modes in a bullet of its own, SHALL keep the vocabulary parts that `vocabulary-sync.test.ts` reads unchanged, and SHALL contain no `(proposed)` marker.
2. THE `ai-edit-rules.md` file SHALL state that `compose` may set `aim` to `up` for a shooter that fires up the screen, and that `set` cannot add `aim`.
3. THE vocabulary-sync test SHALL compare the Aim_Modes with the `console-spec.md` bullet, and SHALL report drift by name.
4. THE `templates/PLAYTESTS.md` file SHALL get one row for `star-blaster` with the verdict `pending`, an empty content review, and the note `NOT YET PLAYED`, and no other row SHALL change.
5. THE `product-overview.md` and `templates/README.md` files SHALL say that the Arcade Shelf has seven games and that Star Blaster waits for its play test. THE `docs/deferred.md` file SHALL hold a row for every deferred item of this spec.
6. THE `README.md`, `docs/architecture.md`, and `docs/pitch.md` files SHALL keep describing six shipped games until a human `ship` verdict exists (D-123).
### Requirement 9: The human play test
**User Story:** As the owner, I want a person to play Star Blaster before it ships, so that a boring or unfair game never reaches players.
#### Acceptance Criteria
1. THE spec SHALL end with one task tagged `[HUMAN]` that a person runs, on a phone and on a desktop browser, against the fun checklist and the content review of the template authoring guide.
2. NO agent SHALL write a `ship` verdict, a content review result, or a claim of a play test in any file.
3. WHEN the human records `ship` and `pass` for `star-blaster`, THE production rack SHALL list it without a code change.
## Non-functional notes
- Size: the encoded cartridge of Star Blaster stays within the D-106 budgets of the Health_Suite (the encoded cartridge byte budget, the tile asset budget, and the sound budget).
- Phones: ten shots per second is not needed. The fresh-press rule and the 15-frame cooldown stay as they are, so one thumb taps B about 4 times a second.
## Out of scope
- The `phase` ability, a Phase shield, and any toggle of abilities in Star Blaster.
- Heal or health pickups, and power-ups that change the ship.
- Hold-to-fire or auto-fire, and any change to `SHOOT_COOLDOWN_FRAMES` or the fresh-press rule.
- A new control style, a new ability, a new entity kind, behavior, trigger, action, role, or limit.
- Other aim modes, such as `down`, `left`, `right`, `toward_player`, or a free angle.
- Scrolling levels, a second boss, a high-score table, and a vertical scroll of the screen.
- A blurb or keywords for `star-blaster` in `packages/genie` (deferred), and any other change to `packages/genie` code.
- Making `set` create a missing optional key (deferred).
- Genre engines, the Link Cable, and the Camera.
- Writing a play-test verdict, and changing `README.md`, `docs/architecture.md`, or `docs/pitch.md` before a `ship` verdict.
