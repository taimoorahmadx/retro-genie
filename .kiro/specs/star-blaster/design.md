# Design Document: Star Blaster (SB)
## Open questions (for the human)
- **Q1 (resolved 2026-11-30: the human played all seven games and added `ship` rows to `templates/PLAYTESTS.md`, so no `pending` row was needed).** PLAYTESTS row. The brief asks for a `star-blaster` row in `templates/PLAYTESTS.md` marked not yet played. Requirement 4.3 of spec AS says agents never edit that file. This design assumes the exception: task 6.1 adds exactly one row with the verdict `pending`, an empty content review, and the note `NOT YET PLAYED`. The game parser (`apps/web/src/playtests.ts`) ships only `ship` with `pass`, so the row cannot ship the game. If the human refuses, delete that line from task 6.1 and nothing else changes.
No other point needs a human choice. Points (a) to (e) of the brief are resolved below from the code and recorded in D-126.
## Overview
Spec SB adds one optional player field and one shelf game. The field is `player.aim`, with the values `facing` (the default, today's behavior) and `up`. The game is `templates/shelf/star-blaster.json`, a three-level fixed-screen vertical shooter. The ship moves left and right at the bottom, fires up with B, and meets rocks, then alien shooters, then a six-health Mothership.
Changes by package: `packages/schema` (field, vocabulary list, JSON Schema, generator, tests), `packages/engines` (`compile.ts` carries `aim`, `player.ts` `applyShoot` uses it), `templates/shelf` (the recipe), `apps/api` and `apps/web` (catalog wiring and pinned tests), `tests/` (Health_Suite rows and checks), and the steering and product docs. Nothing in `packages/console`, `packages/cartridge`, or `packages/genie` changes.
**Technology stack (locked on approval).** TypeScript strict, Zod 4 in `packages/schema`, Vitest and fast-check, Biome, pnpm workspaces. No new dependency.
## Decisions
### Existing decisions this design depends on
| ID | Decision | Assumed option |
|---|---|---|
| D-72 | One `arcade` engine | unchanged |
| D-13 | Fixed-point positions and velocities | 256 units per pixel (`PX` in `player.ts`) |
| D-94, D-95 | The Arcade Shelf and its folders | `templates/shelf/<id>.json` |
| D-102 | Play-test gate read from `templates/PLAYTESTS.md` | a game ships only with `ship` and `pass` |
| D-106 | Shelf budgets (`SHELF_BUDGET` in `tests/health-kit.ts`) | unchanged |
| D-109 | Level 2 of the genie switches to shelf games, every valid shelf file counts | star-blaster is a switch target with no blurb |
| D-114 | Credit plan: Sonnet 5.5 writes tests and content, Haiku 5.5 implements code | content tasks use `Implementer: Sonnet 5.5` |
| D-123 | Docs describe the shipped build only | public docs keep "six" until a `ship` verdict |
| D-126 | This spec: the `aim` field and Star Blaster | decided by the human, open points resolved here |
### Resolution of the open points (recorded in D-126)
**(a) No version bump.** `engineVersion` and `schemaVersion` stay 1. Evidence: `validate.ts` rejects only versions above the current ones. The schema is `z.strictObject`, so an older build that sees `aim` rejects the recipe with `unknown_key` and never plays it wrongly. `aim` is optional, so no existing recipe changes: `engineVersion` is part of `hashGameState` only as the number inside the recipe, and `defHash` is the hash of `canonicalJson(recipe)`, which is identical for a recipe without `aim`. The cartridge golden (`packages/cartridge/fixtures`) holds no `aim`, so its bytes and id stay. I use `.optional()`, not `.default("facing")`: a default would make Zod write the key into every validated recipe and change the canonical bytes and the cartridge id of every saved game.
**(b) Spawn position of an `up` shot.** Offset `PROJECTILE_OFFSET_PX` (8 px) above the player's top edge, and centered on the ship: `x = body.x + (playerSize - shotSize) * 128`, `y = body.y - PROJECTILE_OFFSET_PX * 256`, `vx = 0`, `vy = 0 - projectileSpeed`. Sizes are 8 or 16 (the player size and the entity size are both limited to those), so the half difference is a whole number of pixels or exactly 4 px, and `* 128` keeps it an integer. For an 8 px shot the bottom edge touches the ship's top edge, so the laser never overlaps the ship. `facing` is ignored for position and velocity with `up`. `dir` stays `body.facing`, so nothing else that reads `dir` changes. `0 - projectileSpeed` is used instead of `-projectileSpeed` so a speed of 0 gives +0, as `entities.ts` does for enemy shots. The shot is created in phase 7, so phase 3 does not move it on its first frame: on the frame B is pressed, the shot exists at its spawn position with `age` 0.
**(c) Edit ops.** `aim` is schema-only for ops. `parseOps` walks `RecipeSchema.shape`, so `["player","aim"]` is a legal path and the value is checked against the field schema (`op_bad_value` for a bad value). `applyOps` locates the key in the working copy, so a recipe without `aim` fails with `op_bad_path`. That is the existing behavior for any missing key, and I keep it (changing it touches every optional field, deferred in `docs/deferred.md`). `compose` can carry `aim` because the compact form passes `player` through. The genie prompt gets one line in `ai-edit-rules.md` and the `console-spec.md` bullet, which already are the prompt sources (`packages/genie/generated/system-prompt.ts` is built from them and is gitignored, so no generated file is committed). `packages/genie` code does not change.
**(d) Movement, layout, art, sound.** `platform` control with `world.gravity` 0 and `wrap` false, as `pumpkin-patch` already does (`player.size` 16, no `jump`, no ground needed). Reasons: it is the "bottom-zone" movement the engine already has and a shipped game proves it; `four_way` would let the ship fly into the alien rows, and `four_way` takes Up, Down, Left, Right one axis at a time with the first held key winning. A level of 20 by 18 tiles never scrolls, so the layout is a fixed Galaga screen. Art comes from `assets/library` (see "Art and sound").
**(e) Pinned tests.** Found by reading: `tests/shelf-health.test.ts` (`EXPECTED_SHELF`, "no more than the six Wave 1 games", the `WAVE1` table), `apps/api/src/seeds.test.ts` (17 catalog entries, `WAVE_1_SHELF_IDS`, the static import list), `apps/api/src/genie-route.test.ts` (`SHELF_IDS`, the count of `"about":`), `apps/api/src/play-check.test.ts` (`SHELF`), `apps/web/src/seed-catalog.test.ts` ("loads the six real shelf games"). Not pinned: `packages/genie` (the `about` entry is optional, `shelf-games.ts` says so), `tests/genre-health.prop.test.ts` (its own list of six), `tests/shelf-art.test.ts` (accepts player size 8 or 16), `packages/schema` vocabulary tests (they pin the lists they read; the new list is added by task 1.3). `packages/schema/src/api-surface.test.ts` pins the export list and changes in task 1.1.
## Architecture
```
packages/schema   vocabulary.ts  AIM_MODES, type AimMode
                  recipe.ts      PlayerSchema.aim = z.enum(AIM_MODES).optional()
                  generated/json-schema.json (regenerated)
                  testing/recipe-arb.ts (aim absent, facing, up)
packages/engines  compile.ts     CompiledPlayer.aim: AimMode (p.aim ?? "facing")
                  player.ts      applyShoot: branch on aim
templates/shelf   star-blaster.json
apps/api          seeds.ts       one import and one SHELF_FILES entry
apps/web          seed-catalog.ts (no change: import.meta.glob finds the file)
tests/            shelf-health.test.ts, star-blaster.test.ts, star-blaster.prop.test.ts
```
Dependency rules hold: `schema` depends on `console` only; `engines` on `console` and `schema`; the new constant is imported through `@retrogenie/schema`. `apps/*` import the JSON files, as they do today.
## Components and interfaces
### C1 Schema (`packages/schema`)
- `vocabulary.ts`: `export const AIM_MODES = Object.freeze(["facing", "up"] as const); export type AimMode = (typeof AIM_MODES)[number];` placed after `CONTROL_STYLES`.
- `recipe.ts`: `PlayerSchema` gets `aim: z.enum(AIM_MODES).optional()` as its last key. It does not change `RecipeSchema` keys, so `ops.ts` needs no change. The validator needs no new rule: a value outside the list is Zod's issue, mapped to `bad_enum` (a string) or `wrong_type` (any other type) at `["player","aim"]` by the existing mapping in `validate.ts`.
- `index.ts` and `vocabulary` entry: export `AIM_MODES` and `AimMode`. `api-surface.test.ts` lists them.
- JSON Schema: `pnpm`-free command from `packages/schema`: `node --experimental-strip-types scripts/build-json-schema.ts`. `json-schema-build.test.ts` compares the committed file with the generator output, so the regenerated file lands in the same task as the field.
- `testing/recipe-arb.ts`: `playerRaw` gets `aim: fc.constantFrom(undefined, "facing", "up")`, written so that an `undefined` leaves the key out. The generator stays valid for every consumer (`cartridge`, `genie`, `engines`).
### C2 Engine (`packages/engines`)
`compile.ts`: add `readonly aim: ValidRecipe["player"]["aim"] extends infer A ? NonNullable<A> : never` as `AimMode`, and `aim: p.aim ?? "facing"` in `compilePlayer`. `hashGameState` does not read it, so no hash shape changes.
`player.ts`, `applyShoot`:
```ts
const shotDef = state.def.entityDefs[p.projectileDef];
if (p.aim === "up" && shotDef !== undefined) {
  state.spawnQueue.push({
    def: p.projectileDef,
    x: body.x + (state.def.playerSize - shotDef.size) * (PX / 2),
    y: body.y - PROJECTILE_OFFSET_PX * PX,
    vx: 0,
    vy: 0 - p.projectileSpeed,
    owner: 1,
    dir: body.facing,
  });
} else { /* today's code, unchanged */ }
body.shotCooldown = SHOOT_COOLDOWN_FRAMES;
```
The `facing` branch is the current code, character for character. `applyShoot` runs at the end of `movePlayer`, after the move, so the shot uses the post-move position of the same frame. Edge cases: a spawn wholly above the level is dropped by `applySpawnsAndDestroys` (no entity, no event, spawn index still used) and the cooldown still starts. A full live list (64) drops the spawn the same way. With a 16 px player the spawn x is 4 px to the right of `body.x` for an 8 px shot; with equal sizes it is `body.x`. Level `wrap` wraps `x` and `y` by the existing spawn code.
Shot vs. hazard is the existing `applyRoleReactions` rule (owner 1 against hazard role: shot destroyed, hazard health minus 1, destroyed at 0), so a health-6 boss takes 6 hits. Enemy shots (owner 2) hurt the player by their own def's `damage` and vanish, whatever their role.
### C3 Star Blaster recipe (`templates/shelf/star-blaster.json`)
**World and player.** `world {gravity 0, wrap false}`, three levels `space_1`, `space_2`, `space_3` (ids are the author's; the story convention uses `on_<id>`), each 20 by 18 tiles, `skin` palette `night_sky`-style dark palette from the console palettes (the author picks one that keeps shades 0 and 3 far apart) and a label style from the existing six. `player`: `control platform`, `abilities ["shoot"]`, `aim "up"`, `health 5`, `size 16`, `walkSpeed 256` (1 px per frame, 60 px per second, crossing the 160 px screen in under 3 seconds), `projectileSpeed 768` (3 px per frame), `projectileDef "laser"`, `jumpStrength 0`, `flapStrength 0`, `dashSpeed 0`, `dashFrames 1`. The ship starts at tile column 9, row 15, so it fills rows 15 and 16 and row 17 stays free for the story text, which the HUD draws on the bottom rows. Rows 0 and 1 are the HUD rows (score at the left of row 0, health at the right) and stay free of enemies at the start.
**Entity defs** (about 9 of the 32 allowed):
| Def | Kind | Role | Size | Health | Damage | Behaviors |
|---|---|---|---|---|---|---|
| `laser` | projectile | neutral | 8 | 1 | 0 | `lifetime` 50 frames |
| `asteroid` | enemy | hazard | 16 or 8 (author's choice, by the tile budget) | 2 | 1 | `drift` vx 16, vy 64 |
| `alien` | enemy | hazard | 8 or 16 | 1 | 1 | `patrol` axis x, speed 32, `shoot` def `alien_bolt`, `everyFrames` 120, `dir` down, speed 192 |
| `mothership` | enemy | hazard | 16 | **6** | 1 | `patrol` axis x, speed 48, `shoot` def `boss_bolt`, `everyFrames` 90, `dir` down, speed 256 |
| `alien_bolt`, `boss_bolt` | projectile | neutral | 8 | 1 | 1 | `lifetime` 150 |
All numbers are starting values. The authoring task may tune them inside the constraints of R5 and R6 (the Play_Check, the ramp, and the budgets). The role of a bolt is `neutral` on purpose: a `hazard` bolt could be shot down by the player, which is a feature this spec does not add. The enemy shot spawns at its owner's top-left corner (`entities.ts`), so it starts over the sprite and runs down. That is how the engine works today, and the art keeps the bolt visible against the body.
**Rules** (the story flag convention of spec AS, `tests/health-kit.ts` `storyRuleFor`):
| Rule | Trigger | Condition | Actions |
|---|---|---|---|
| `music_start` | `game_start` | none | `play_sound` music slot |
| `story_1` | `game_start` | `flag_is story_moved false` | `show_text` (at most `textLengthMax`) |
| `story_2` | `game_start` | `flag_is on_space_2 true` | `show_text` |
| `story_3` | `game_start` | `flag_is on_space_3 true` | `show_text` |
| `hit_score` | `touch` laser against kind `enemy` | none | `add_counter score 1`, `play_sound hit_snd` |
| `hurt_enemy` | `touch` player against kind `enemy` | none | `play_sound hurt_snd`, `screen_shake` |
| `hurt_bolt` | `touch` player against kind `projectile` | none | `play_sound hurt_snd` |
| `to_level_2` | `counter_reached score 10` | `flag_is story_moved false` | `set_flag story_moved true`, `set_flag on_space_2 true`, `play_sound`, `change_level space_2` |
| `to_level_3` | `counter_reached score 30` | `flag_is on_space_2 true` | `set_flag on_space_2 false`, `set_flag on_space_3 true`, `play_sound`, `change_level space_3` |
| `boss_down` | `entity_destroyed` of def `mothership` | none | `play_sound win_snd`, `win` |
| `ship_down` | `health_zero` | none | `play_sound lose_snd` |
`loseGoals` is `[health_zero]`. `winGoals` is empty, because the win is the rule `boss_down` (R5.6, R1.4 of spec AS accepts a `win` action).
**Why the progress rules carry flags.** `counter_reached` fires whenever the counter is at least the value and the rule is armed, and `enterLevel` re-arms every rule. The score stays across levels. Without the flag conditions, `to_level_2` would fire again on entering level 2 and bounce the player back. With them, each rule fires once: the transition sets the flags, and the next arming finds the condition false. The same convention gives each level exactly one story line.
**Why the score counts hits and not kills.** `entity_destroyed` fires for every removal, including an asteroid that drifts off the bottom (phase 3 records it). A rule on that event would let the idle player advance. So the score rises only on `touch` between a laser and an enemy (one point per hit, so a 2-health asteroid pays 2). The Mothership is the only def whose `entity_destroyed` matters, and it cannot leave the level because `patrol` turns it at the edges.
**Levels.** Each is 20 by 18 with a sparse star backdrop on non-solid tiles and no solid tiles at all (so a laser is never stopped by a tile: projectiles end at the first blocker). Difficulty ramps by hazard placements, hazard speed, and spawner interval (the R2.5 checks of spec AS):
| Level | Content | Ramp |
|---|---|---|
| `space_1` | 5 placed asteroids in rows 3 to 7, and one asteroid spawner (every 150 frames, `spreadX` 17, `maxAlive` 6) | the base |
| `space_2` | 6 placed aliens in two rows (rows 3 and 5), 3 placed asteroids, an asteroid spawner every 120 frames | more hazards, a faster spawner, shooting enemies |
| `space_3` | the Mothership at column 8, row 2, 2 placed aliens, an asteroid spawner every 180 frames | a boss with health 6 and a faster bolt |
Limits: at most 64 placements per level, 4 spawners per level, 64 live entities, and 10 sprites per scanline (a row of 16 px entities counts per scanline: keep at most 6 entities in any 16 px band, which the author checks with `render_frame`). Level 1 asteroids start no lower than row 7, so the ship (row 15) cannot be hit within 60 frames while idle (`vy` 64 is 0.25 px per frame, about 130 frames per 32 px), and the ship has 5 health with a 60-frame hurt window, so even then the Play_Check cannot see a loss before frame 60. The score for a win is not a goal, so no input wins within 240 frames: it needs 10 and 30 points and a dead boss.
**Art and sound.** Sprites are copied from `assets/library/sprites` into the recipe as tile assets and art slots, the way the other shelf games embed theirs: ship `hero.retro_rocket` (16 px), aliens `hero.green_alien` or `hero.grey_alien`, Mothership `hero.alien_biocraft` or `hero.retro_ufo`, asteroid `hero.rock_alien` (or a drawn rock, if the tag fit is poor), shots `shot.red_laser` for the ship, `shot.alien_goo` and `shot.plasma_ball` for the enemies. A backdrop uses a few tiles of `assets/library/tilesets/space.json`. The unique tile budget is 64 (`SHELF_BUDGET.tileAssetsMax`) and the encoded size budget is 5,600 bytes, so the author reuses frames, uses 8 px sprites for asteroids or aliens when a 16 px one does not fit, and may draw a 2-frame cycle for the ship only. If a library sprite cannot meet the budget, the author draws tiles in `tools/art/` and follows `art-style.md`. Original art only. Sound: the console presets `laser`, `explosion`, `hit`, `power_up` and the library effects (at most the SHELF_BUDGET sound count, counting distinct presets), one original music pattern of 32 rows (a steady bass and a rising lead), one music asset. Audio slots: `music_slot`, `laser_snd`, `hit_snd`, `hurt_snd`, `win_snd`, `lose_snd`, and one transition sound. The B press plays `laser_snd` through a `button_pressed` rule on B.
### C4 Catalog wiring
`apps/api/src/seeds.ts`: `import starBlaster from "../../../templates/shelf/star-blaster.json";` and `{ id: "star-blaster", file: starBlaster }` after `candy-muncher`; the comment says seven. `seedEditContext` then holds 11 patterns and 7 shelf games (18 entries). `apps/web/src/seed-catalog.ts` needs no change because it globs the folder; in production it hides the game until a `ship` row exists. The genie route needs no change: `switch_template` to `star-blaster` is accepted because it is in the catalog, and the `TEMPLATES` entry has no `about`. The Play_Check must accept the game, because a switch result goes through the route's checks.
### C5 Health_Suite (`tests/`)
`shelf-health.test.ts`: `EXPECTED_SHELF` gets `star-blaster`; the test "no more than the six Wave 1 games" becomes "no more than seven"; the `WAVE1` table gets one row (control `platform`, levels 3, a probe for R6.4). The generic checks then run on the new file. `tests/star-blaster.test.ts` holds the scripted examples (shots, the boss, the flow). `tests/star-blaster.prop.test.ts` holds SB-P4. The recipe is built up over tasks 3.1, 5.1, and 5.2 (one level and the shared kit, then level 2 with the first progress rule, then level 3 and the boss), and each task's test writer sets the `WAVE1` level count to what the file will hold at the end of that task.
## Data models
`PlayerSchema.aim?: "facing" | "up"`. No other type changes. `CompiledPlayer.aim: AimMode`. `SpawnRequest` is unchanged.
## Error handling
| Operation | Failure | Recoverable | Result |
|---|---|---|---|
| `validateRecipe` with `aim` outside the list | `bad_enum` (string) or `wrong_type` (other type) at `["player","aim"]` | yes, caller fixes the value | `err([EditError])`, nothing accepted; the app shows the existing "cartridge could not be opened" or the genie retries with the code in `PREVIOUS_ERRORS` |
| `validateRecipe` with an unknown key next to `aim` | `unknown_key` | yes | unchanged behavior |
| `applyOps` `set ["player","aim"]` with a bad value | `op_bad_value` | yes | the whole edit is rejected, recipe unchanged (atomic) |
| `applyOps` `set ["player","aim"]` on a recipe with no `aim` | `op_bad_path` | yes | rejected, recipe unchanged; the genie reads the code and retries or says it cannot |
| `applyShoot` with `aim up` and no `projectileDef` | none (already guarded by `p.projectileDef < 0` and by the validator rule `shoot_needs_projectile`) | n/a | no shot |
| `up` shot spawned wholly outside the level, or live list full | none | n/a | no entity, cooldown still starts, no log, no throw |
| Older client opens a recipe with `aim` | `unknown_key` from its strict schema | no (needs the new build) | the existing validation error screen; the client never plays it wrongly |
| Star Blaster file invalid or too big | Health_Suite and `apps/api` import-time validation fail (`bundled shelf game star-blaster failed validation`) | fatal for the build | the test run fails; nothing ships |
Invariants and who owns them: the legal values of `aim` belong to the schema (Zod enum, one place); the shot geometry belongs to `applyShoot`; the "facing is unchanged" invariant belongs to SB-P3 and its pinned hashes; the playability of Star Blaster belongs to the Health_Suite and the Play_Check.
## Correctness properties
### SB-P1: `aim` defaults to `facing` and round-trips (validates R1.1 to R1.3, R1.5, R1.6)
For any valid recipe `r` and any `a` in {absent, `facing`, `up`}: `validateRecipe` accepts `r` with `player.aim` set to `a` (or the key removed), the accepted value deep-equals the input (an absent `aim` stays absent), and the compiled player has `aim` `facing` when absent and `a` otherwise. For any value outside the Aim_Modes (strings, numbers, booleans, `null`, objects, arrays), the result is an error at `["player","aim"]` with `bad_enum` or `wrong_type`. The committed JSON Schema lists `aim` as an optional string enum of `AIM_MODES` and keeps `additionalProperties` false for the player (a fixed example check on the file, run in the same test file).
Generators: `arbRecipe` (extended), plus `fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null), fc.object(), fc.array(fc.anything()))` filtered to exclude `facing` and `up`.
### SB-P2: aim up fires from the top of the ship on frame 0 (validates R2.1 to R2.4)
For any valid recipe with `shoot`, a `projectileDef`, `aim` `up`, `world.wrap` false, a player of size 8 or 16, a shot def of size 8 or 16, a player placed anywhere in the level, any earlier input history (random horizontal presses, so `facing` is -1 or 1), and a frame where B is newly pressed with the cooldown 0: after that frame's `stepGame` there is exactly one new Player_Shot (owner 1) of the shot def, with `vx` equal to 0 (`Object.is`, so not -0), `vy` equal to `0 - projectileSpeed`, `age` 0, `y` equal to the player's `y` minus 8 px, and `x` equal to the player's `x` plus `(playerSize - shotSize) * 128`; except when that box is wholly outside the level, where no entity exists and the cooldown is `SHOOT_COOLDOWN_FRAMES`. The cooldown is `SHOOT_COOLDOWN_FRAMES` in both cases. The recipe has no rules, so nothing else moves the player after phase 2.
Generators: `arbRecipe` narrowed by a builder `arbShooterRecipe` (new, exported from `packages/schema/src/testing`, or built locally from `entity-test-kit.ts` in `packages/engines`), `fc.array(arbInputMask)` for the history, and `fc.constantFrom(8, 16)` for both sizes.
### SB-P3: `facing` is unchanged (validates R3.1 to R3.3)
For any valid recipe `r` without `aim`, and the same recipe with `aim` set to `facing`, and any input log (an array of 8-bit masks, up to 300 frames, with and without B pulses): every frame's `GameState` is equal when the `def` field is left out (the definition hash differs because the recipe text differs), and so is the rendered framebuffer. The shot of a `facing` player has `x` equal to the player's `x` plus the facing times 8 px (in fixed point), `y` equal to the player's `y`, `vx` equal to the facing times `projectileSpeed`, and `vy` 0. A second clause is a set of pinned hashes (file `packages/engines/fixtures/aim-facing-golden.json`): the final `hashGameState` and every 50th frame hash of the `shoot-bats` pattern and the six Wave 1 shelf games, each under three scripted input logs (idle, right plus B pulses, a fixed LCG log with Start masked) for 300 frames, **captured by the test writer from the unchanged engine before any source edit of task 2.1**, so the pin proves the old behavior.
Generators: `arbRecipe`, `fc.array(fc.integer({min:0,max:255}), {maxLength: 300})`; the pinned part reads `templates/patterns/shoot-bats.json` and the six files of `templates/shelf/` by name (not star-blaster).
### SB-P4: Star Blaster boots and replays (validates R6.1 to R6.2)
For any input log of 600 masks (`fc.array(fc.integer({min:0,max:255}), {minLength: 600, maxLength: 600})`), and for every level `n` of `star-blaster` (via `startAtLevel`): `bootRun` does not throw, the live entity count after every frame is at most `liveEntitiesMax`, and a second run of the same log gives equal hash sequences. At least 100 runs of the log property (use 20 runs per level when a run is slow; the example checks of the Health_Suite cover the three fixed logs). Written once in task 3.1 and generic over `recipe.levels.length`, so it also covers levels added later.
Generators: the mask array above; the recipe is the file.
### SB-P5: `set player.aim` round-trips (validates R4.1 to R4.3)
For any valid recipe that holds `player.aim` and any Aim_Mode `m`: `applyOps(r, [set ["player","aim"] m])` returns a valid recipe whose `player.aim` is `m` and which equals `r` with only that key changed. For any value outside the list the result is `op_bad_value` with the input unchanged. For any valid recipe without the key, the op gives `op_bad_path` and the input is unchanged. `compose` with `aim` in the player accepts exactly the values SB-P1 accepts.
Generators: `arbRecipe` filtered to those with `aim`, plus the hostile values of SB-P1; `arbRecipe` with the key removed for the missing-key clause.
### SB-P6 (deferred, task 6.2): the boss gates the win (validates R5.6, R6.5)
For any input log of 3000 frames played on level 3 of `star-blaster`: the outcome is win only if a Mothership has been destroyed, the Mothership's health falls by exactly 1 per overlap with an owner-1 shot, and the destroyed event is followed by `win` within 2 frames. Generator: input masks as above. Deferred (row in `docs/deferred.md`).
## Testing strategy
**Property tests (fast-check, in the package that owns the code):** SB-P1 and SB-P5 in `packages/schema` (`src/aim.prop.test.ts`), SB-P2 and SB-P3 in `packages/engines` (`src/aim.prop.test.ts`, `src/aim-facing.test.ts`, the fixture file), SB-P4 in `tests/star-blaster.prop.test.ts`. Names start with the property ID.
**Example tests:**
- Schema: the JSON Schema file entry; `AIM_MODES` order and frozen; the golden cartridge still decodes and encodes to the same bytes (`packages/cartridge` suite run unchanged).
- Engine: an 8 px ship and a 16 px ship, a 16 px shot, `aim` `up` with `facing` -1, the second press inside the cooldown does nothing, a spawn above the top edge is dropped, a full live list drops it, an `up` laser kills a 1-health enemy placed above the ship and a 6-health boss takes exactly 6 hits.
- Star Blaster: the shelf row (R6.4), the flow by script (idle for 2000 frames does not win; a scripted ship that holds under asteroids and taps B advances to level 2 when the score reaches 10; the story flag rules fire once per level; the Mothership dies after 6 hits and the next frame's outcome is win), the Play_Check for the file, hurt sound coverage, and the budgets.
- Catalog: `apps/api` seeds (18 entries, the import list equals the files of the folder, the catalog recipe equals the file), the route accepts the switch, `TEMPLATES` lists `star-blaster` without `about`; `apps/web` loads seven real files and the production list hides the game without a `ship` row.
**Not unit-testable here:** feel, difficulty, and whether the boss is fun. They belong to the human play test (task 7.1). No document says the game was play-tested.
**Dependents to run after the schema and engine tasks:** `packages/cartridge`, `packages/genie`, `packages/engines`, `tests/` (read-only checks, so a generator change that breaks a consumer shows early).
## Consumer files changed
| Area | Files |
|---|---|
| `packages/schema` | `src/vocabulary.ts`, `src/recipe.ts`, `src/index.ts`, `src/testing/recipe-arb.ts`, `src/generated/json-schema.json`, `src/api-surface.test.ts`, `src/vocabulary-sync.test.ts`, new `src/aim.prop.test.ts` |
| `packages/engines` | `src/compile.ts`, `src/player.ts`, new `src/aim.prop.test.ts`, `src/aim-facing.test.ts`, `fixtures/aim-facing-golden.json` |
| `templates/shelf` | new `star-blaster.json` |
| `apps/api` | `src/seeds.ts`, `src/seeds.test.ts`, `src/genie-route.test.ts`, `src/play-check.test.ts` |
| `apps/web` | `src/seed-catalog.test.ts` |
| `tests/` | `shelf-health.test.ts`, new `star-blaster.test.ts`, `star-blaster.prop.test.ts`, `star-blaster-records.test.ts` |
| Steering and docs | `.kiro/steering/console-spec.md`, `ai-edit-rules.md`, `product-overview.md`, `templates/README.md`, `templates/PLAYTESTS.md`, `docs/deferred.md` (already written), `docs/decisions.md` (D-126, already written), `.kiro/steering/spec-conventions.md` (row 10, already written) |
`README.md`, `docs/architecture.md`, and `docs/pitch.md` stay as they are (D-123) until the human `ship` verdict.
## Architecture document changes
None. The design follows `docs/architecture.md`. After a `ship` verdict, task 7.1 lists the lines that change.
