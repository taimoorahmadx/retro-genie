# templates

Starter games as JSON recipes, one file per template: `templates/<template-id>.json`. Templates are data, not code.

- **Format:** defined by the `game-schema-and-template-system` spec (GS).
- **How to write one:** `.kiro/steering/template-authoring-guide.md`.
- **Gate:** every template must validate, boot headless for 600 frames, and pass a human play-test (`PLAYTESTS.md`) before it ships.
- **Status:** none yet.
