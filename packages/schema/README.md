# packages/schema

The single source of truth for game data: the recipe schema, the rule vocabulary (triggers, conditions, actions), edit operations, the validator, and shared fast-check generators. The app, the genie, the MCP server, hooks, and tests all read from here.

- **Owning spec:** `game-schema-and-template-system` (GS).
- **Depends on:** `console` (hardware constants and data-format types only).
- **Open decisions:** schema library D-03, rule conditions D-11, edit op format D-15.
- **Status:** not started. No code until the owning spec's tasks say so.
