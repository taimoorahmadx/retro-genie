---
inclusion: fileMatch
fileMatchPattern: "templates/**/*"
---

# Template Authoring Guide (draft)

Draft until the `game-schema-and-template-system` spec (revision 2, Arcade) ships its seed recipes. When the first template is finished and play-tested, add a file reference to it here as the worked example.

A template (also called a seed recipe) is a game recipe (JSON data) at `templates/<template-id>.json`. The genie composes new games from wishes and uses seeds as patterns and fallbacks, and players can start from one, so every seed must be valid, bootable, and fun. A seed is a starting point, not the product (D-72).

## Hard rules
- Use only the `arcade` engine, controls, abilities, entity kinds, roles, behaviors, triggers, conditions, and actions in `console-spec.md`. If a template needs something missing, stop and propose a spec change.
- Stay inside every console limit: sprites, tiles, level size, cartridge size.
- Must pass schema validation and boot headless for 600 frames (10 seconds) without errors. Once the MCP server exists, use `validate_cartridge`, then `boot_cartridge`, then `render_frame` to look at the result.
- Playable with the 8 console buttons only. At least one way to win and one way to lose.
- Original names, art, and music only. Haunted theme, spooky-cute (see `art-style.md` and the haunted voice guide).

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
