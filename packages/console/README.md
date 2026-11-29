# @retrogenie/console

The RetroGenie virtual console runtime: display, palette, tiles, sprites, audio channels, input, and the limits in `.kiro/steering/console-spec.md`.

- **Owning spec:** `console-runtime` (CR), in `.kiro/specs/console-runtime/`.
- **Depends on:** nothing inside the repo.
- **Status:** shipped. It runs every game in the app, the tests, and the MCP server. It has 12 palettes, a built-in 8 × 8 font, and 4 audio channels.

## Entry points

- `@retrogenie/console` (`src/index.ts`): the runtime API. It re-exports named values and types from each module. Other packages import only from here.
- `@retrogenie/console/testing` (`src/testing/index.ts`): fast-check arbitraries and simulation fixtures for tests. Not part of the runtime API.

`scripts/` holds one-off dev tools and is not exported.

## Rules this package follows

- **Deterministic.** Same cartridge, same seed, and same input log give the same state on every frame and every device. The simulation uses a fixed 60 Hz step, no wall-clock time, a seeded PRNG kept in game state, and fixed-point integers. The `determinism` lint rule enforces the banned calls.
- **No DOM.** The package outputs a framebuffer of shade indices (0 to 3) and audio events. `apps/web` adapts them to canvas and Web Audio. Tests, hooks, and the MCP server run the same code headless in Node.
- **No internal dependencies.** Other packages may depend on this one, not the reverse.

## Commands

From the repo root:

- `pnpm --filter @retrogenie/console test`: runs `vitest run` once, headless. Do not use watch mode in agent sessions.
- `pnpm --filter @retrogenie/console typecheck`: runs `tsc -p tsconfig.json`.
