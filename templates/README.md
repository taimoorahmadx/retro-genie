# templates
Game data as JSON, one file per recipe. Templates are data, not code. Three layers (D-94, spec arcade-shelf):
- **`shelf/`:** the Arcade Shelf, seven Shelf_Games (six Wave 1 plus Star Blaster) named `<id>.json`. Players see them after a `ship` verdict in `PLAYTESTS.md`.
- **`patterns/`:** 11 pattern recipes, one mechanic each, named `<id>.json`, plus `_index.json` (ids, Tags, and the default pattern). Players never see them. The genie uses them.
- **Legacy files** (`haunted-forest-runner.json`, `crypt-crawler.json`, `falling-pumpkins.json`, `cat-pizza-race.json`): frozen test fixtures for package unit tests (D-95). Do not edit them, and do not use them for new games.

- **Format:** defined by the `game-schema-and-template-system` spec (GS).
- **How to write one:** `.kiro/steering/template-authoring-guide.md`.
- **Gate:** every shelf game must validate, boot headless for 600 frames, and pass a human play-test (`PLAYTESTS.md`) before it ships.
- **Status:** the seven shelf games (Haunted Forest, Crypt Crawler, Pumpkin Patch, Ghost Flap, Graveyard Dash, Candy Muncher, Star Blaster) and the 11 patterns are done. All seven shelf games have a `ship` verdict in `PLAYTESTS.md` (2026-11-30, Taimoor), so the production build lists them with no badge. A new game without a `ship` row stays hidden in production. The Wave 2 games are deferred (`docs/deferred.md`). The health tests in `tests/` validate and boot each file.
