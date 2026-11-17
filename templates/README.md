# templates
Starter games as JSON recipes, one file per template: `templates/<template-id>.json`. Templates are data, not code.
- **Format:** defined by the `game-schema-and-template-system` spec (GS).
- **How to write one:** `.kiro/steering/template-authoring-guide.md`.
- **Gate:** every template must validate, boot headless for 600 frames, and pass a human play-test (`PLAYTESTS.md`) before it ships.
- **Status:** four seed recipes exist: `haunted-forest-runner` (default), `crypt-crawler`, `falling-pumpkins`, and `cat-pizza-race`. The health test (`tests/seeds.test.ts`) validates and boots each one. All four have verdict `pending` in `PLAYTESTS.md`, so none ships yet. The other six seeds and `ghost-duel` are deferred (`docs/deferred.md`).
