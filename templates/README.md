# templates
Game data as JSON, one file per recipe. Templates are data, not code. Three layers (D-94, spec arcade-shelf):
- **`shelf/`:** the Arcade Shelf, six Wave 1 Shelf_Games named `<id>.json`. Players see them after a `ship` verdict in `PLAYTESTS.md`.
- **`patterns/`:** 11 pattern recipes, one mechanic each, named `<id>.json`, plus `_index.json` (ids, Tags, and the default pattern). Players never see them. The genie uses them.
- **Legacy files** (`haunted-forest-runner.json`, `crypt-crawler.json`, `falling-pumpkins.json`, `cat-pizza-race.json`): frozen test fixtures for package unit tests (D-95). Do not edit them, and do not use them for new games.

- **Format:** defined by the `game-schema-and-template-system` spec (GS).
- **How to write one:** `.kiro/steering/template-authoring-guide.md`.
- **Gate:** every shelf game must validate, boot headless for 600 frames, and pass a human play-test (`PLAYTESTS.md`) before it ships.
- **Status:** the six Wave 1 shelf games (Haunted Forest, Crypt Crawler, Pumpkin Patch, Ghost Flap, Graveyard Dash, Candy Muncher) and the 11 patterns are done. The production build lists all of them with a "Not play-tested" badge until a `ship` verdict is added to `PLAYTESTS.md`. The Wave 2 games are deferred (`docs/deferred.md`). The health tests in `tests/` validate and boot each file.
