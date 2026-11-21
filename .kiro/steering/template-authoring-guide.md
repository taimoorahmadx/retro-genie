---
inclusion: fileMatch
fileMatchPattern: "templates/**/*"
---

# Template Authoring Guide (draft)

Draft until the `game-schema-and-template-system` spec (revision 2, Arcade) ships its seed recipes. When the first template is finished and play-tested, add a file reference to it here as the worked example.

A template (also called a seed recipe) is a game recipe (JSON data) at `templates/<template-id>.json`. The genie composes new games from wishes and uses seeds as patterns and fallbacks, and players can start from one, so every seed must be valid, bootable, and fun. A seed is a starting point, not the product (D-72).

## Three layers (D-94, spec arcade-shelf)
The four-seed model is replaced by three layers. Each has its own folder and its own audience:
- **Arcade Shelf** (`templates/shelf/<id>.json`): six Wave 1 Shelf_Games, 5 to 8 levels each. Players see them, after a `ship` verdict in `templates/PLAYTESTS.md`. Each game follows the story flag convention in its levels and stays inside the per-game budgets: at most 12,288 cells, 64 tile assets, 12 sound effects, 1 or 2 music patterns, 32,768 bytes of canonical JSON, and 5,600 bytes encoded (D-106). Timed abilities such as the phase potion and the power candy use a clock entity with the `lifetime` behavior, not a plain timer (D-107).
- **Pattern Recipes** (`templates/patterns/<id>.json`, indexed by `_index.json`): 11 small single-screen recipes, one mechanic each, with Tags. Players never see them. The genie uses them for `switch_template` and as examples at level 3.
- **Asset Library** (`assets/library/**.json`): tagged tiles, sprites, tile sets, sound effects, and music. Recipe authors and the genie use it. Art comes from the library first, so a game does not invent new tiles when one already fits. Heroes are 16 × 16 and each biome is a small kit (`forest`, `crypt`, `graveyard`, `night_sky`); the rules are in `art-style.md` under "Polish bar".

The legacy seed files stay as frozen fixtures for package tests (D-95). New games do not use them.

## Art: use the library kits, match the bar
Every shelf game starts from the Asset Library, not from blobs. Pick a hero (16 × 16), one or two 16 × 16 enemies, and one kit, then add only what the game needs on top. The quality bar is `art-style.md` ("Polish bar"). `templates/shelf/haunted-forest.json` is the worked example: a 16 × 16 hero, a scenery kit with joint tiles, soft far pines, and an 8 × 8 feather, built by `tools/art/build_forest.py`. Look at its previews in `tools/art/` before you start. A game that is over a budget (tile assets, bytes) drops tiles from the kit, not quality from the hero.

## Hard rules
- Use only the `arcade` engine, controls, abilities, entity kinds, roles, behaviors, triggers, conditions, and actions in `console-spec.md`. If a template needs something missing, stop and propose a spec change.
- Stay inside every console limit: sprites, tiles, level size, cartridge size.
- Must pass schema validation and boot headless for 600 frames (10 seconds) without errors. Once the MCP server exists, use `validate_cartridge`, then `boot_cartridge`, then `render_frame` to look at the result.
- Playable with the 8 console buttons only. At least one way to win and one way to lose.
- Original names, art, and music only. Haunted theme, spooky-cute (see `art-style.md` and the haunted voice guide).
- Games with hazard enemies should include a player-enemy touch rule to play `hurt_snd`. Match the hazard's entity kind (`enemy`, `ghost`, and so on).

## Sound & Polish Checklist
Every shelf game passes this before it ships. Wire each sound as an audio slot (from `assets/library/sounds/sfx.json`) plus a rule that plays it.
- **Hurt sound:** a game with hazards plays `hurt_snd` when the player touches one. Match the hazard's entity kind (`enemy`, `ghost`, and so on).
- **Ability sounds:** a platformer plays a jump sound on `a`. A dasher plays a dash sound on `b`. A flapper plays a flap sound on `a`.
- **Outcomes:** reaching the win condition plays `win_snd`. A `health_zero` rule for the player plays `lose_snd`.
- **Despawning:** a spawner or a falling item must despawn when it misses the floor, or carry a `lifetime` behavior, so the game never goes over the 40-entity limit.
## Fun checklist
A template that boots can still be boring. Check each one:
- A new player understands the goal within 5 seconds, without reading.
- The core action happens within the first 3 seconds.
- One clear goal and one clear threat.
- A run lasts 30 seconds to 2 minutes.
- Difficulty ramps up. The first loss feels like the player's fault, not the game's.
- One twist that makes it memorable (for example, ghosts only move while you jump).
- Obvious knobs for the genie to turn: speed, gravity, enemy count, theme, palette.

## Play-test gate
Only templates a human has played and marked fun ship. Record every verdict in `templates/PLAYTESTS.md` (create it with the first template): template, date, tester, verdict (ship / fix / cut), notes.

## Starter set (four seeds, D-72)
| Seed | Control | What it shows the genie |
|---|---|---|
| `haunted-forest-runner` (default) | `platform` | gravity, jumping, patrolling enemies, coins, an exit |
| `crypt-crawler` | `four_way` | wandering ghosts, a key and a door, an exit |
| `falling-pumpkins` | `platform` with no gravity | a spawner, falling things, a counter goal and a timer |
| `cat-pizza-race` | `four_way` | two counters, a rival that seeks pizza, first to 10 wins |
The other six seeds (`coin-cavern`, `ghost-flap`, `graveyard-dash`, `maze-of-mirrors`, `treasure-hunt`, `push-block-puzzle`) and the battle seed `ghost-duel` are deferred (`docs/deferred.md`).

## File conventions
- File name = template ID, kebab-case.
- A seed is a plain recipe file: its `title` and `templateId` are in the recipe, and `templateId` equals the file name. Notes such as author and date go in `templates/PLAYTESTS.md`.
