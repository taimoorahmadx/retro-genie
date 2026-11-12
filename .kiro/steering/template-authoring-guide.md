---
inclusion: fileMatch
fileMatchPattern: "templates/**/*"
---

# Template Authoring Guide (draft)

Draft until the `game-schema-and-template-system` spec defines the recipe format. When the first template is finished and play-tested, add a file reference to it here as the worked example.

A template is a game recipe (JSON data) at `templates/<template-id>.json`. Players start from templates and the genie edits them, so every template must be valid, bootable, and fun.

## Hard rules
- Use only the engines, entity kinds, abilities, triggers, conditions, and actions in `console-spec.md`. If a template needs something missing, stop and propose a spec change.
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

## Planned starter set
| Engine | Templates |
|---|---|
| `platformer` | `haunted-forest-runner` (default), `coin-cavern`, `ghost-flap` |
| `top_down` | `crypt-crawler`, `maze-of-mirrors`, `treasure-hunt`, `push-block-puzzle` (optional) |
| `catcher_runner` | `falling-pumpkins`, `graveyard-dash` |
| `battle` | `ghost-duel` (also the Link Cable battle) |

## File conventions
- File name = template ID, kebab-case.
- Fill the template metadata: title, one-line description, engine, author (`human` or `kiro`), created date. Exact field names come from the GS spec.
