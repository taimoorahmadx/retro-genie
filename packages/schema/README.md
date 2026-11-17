# packages/schema
The single source of truth for game data: the recipe schema, the rule vocabulary (triggers, conditions, actions), edit operations, the validator, and shared fast-check generators. The app, the genie, the MCP server, hooks, and tests all read from here.
- **Owning spec:** `game-schema-and-template-system` (GS).
- **Depends on:** `console` (hardware constants and data-format types only). Zod 4 (pinned to an exact version).
- **Open decisions:** rule conditions D-11, edit op format D-15.
- **Status:** package scaffold in place (task 1.1). Entry files are placeholders until their tasks land.

## Entry points
- `@retrogenie/schema` (`src/index.ts`): the validator, types, limits, vocabulary, and canonical JSON. Filled in by tasks 2.x and 4.x.
- `@retrogenie/schema/vocabulary` (`src/vocabulary.ts`): lists, support matrix, limits, and fixed-point ranges. No Zod import, so the engines and the phone bundle can load it without the validator.
- `@retrogenie/schema/testing` (`src/testing/index.ts`): fast-check generators and `maxLimitRecipe`. Not part of the runtime API.
- `@retrogenie/schema/stand-in` (`src/stand-in.ts`): stand-in size functions, used until the cartridge format ships.
- `@retrogenie/schema/json-schema` (`src/json-schema.ts`): generated JSON Schema data for the genie and the MCP server, read from `src/generated/json-schema.json`. Importing it calls no Zod.

## Commands
From the repo root:
- `pnpm --filter @retrogenie/schema test`: runs `vitest run` once, headless. Do not use watch mode in agent sessions.
- `pnpm --filter @retrogenie/schema typecheck`: runs `tsc -p tsconfig.json`.
- `pnpm --filter @retrogenie/schema build:json-schema`: rewrites `src/generated/json-schema.json` after a change to the recipe or op schemas.
