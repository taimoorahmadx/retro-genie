# packages/engines

The Arcade Behavior Engine (`engine: "arcade"`, D-72) that runs recipes: control styles, entity behaviors and roles, counters, spawners, and rules. Deterministic, like the console. The turn-based battle engine and the separate genre engines are deferred (`docs/deferred.md`).

- **Owning spec:** `game-schema-and-template-system` (GS).
- **Depends on:** `console` (framebuffer, PRNG, and the simulation contract), `schema` (recipe types and limits).

## Entry points
- `.` (`src/index.ts`): named re-exports only, with no `export *`. Runtime API: `compileRecipe`, `createGame`, `stepGame`, `renderGame`, `hashGameState`, `rngNext`, and the `simulation` object (`{ step, render, hash }`, the console's simulation contract). Types: `CompiledGame`, `GameState`.
- `./testing` (`src/testing/index.ts`): test helpers that pull in fast-check. Runtime code must never import it.

## The API
- `createGame(recipe: ValidRecipe, seed: number): GameState`. Takes a recipe that `@retrogenie/schema` has validated. A plain object is rejected by the typecheck. The seed is reduced with `>>> 0`, so `-1` and `4294967295` give the same game.
- `stepGame(state, buttons)`: advances one 60 Hz frame. `buttons` is the 8-bit mask for that frame.
- `renderGame(state, target?)`: builds the frame into a console framebuffer and returns it.
- `hashGameState(state)`: a number over the game fields. Audio fields are excluded, so two states that differ only in audio hash equal.
- `compileRecipe(recipe)`: builds the immutable `CompiledGame` that states share by reference. Nothing writes to it.

## Determinism rules
- Same recipe, seed, and input log give the same state on every frame and on every device.
- No wall-clock time (`Date`, `performance`, `setTimeout`) and no `Math.random`, `Math.sin`, `Math.cos`, `Math.pow`, `Math.exp`, or `**` in simulation code. The determinism guard (`lint:guard-selftest:engines`) checks this.
- Randomness comes only from the PRNG stored in `GameState.rng`.
- Positions and velocities are fixed-point integers.
- Functions never modify their arguments.

## Commands
From the repo root:
- `pnpm --filter @retrogenie/engines test`: runs `vitest run` once, headless. Do not use watch mode in agent sessions.
- `pnpm --filter @retrogenie/engines typecheck`: runs `tsc -p tsconfig.json`.
- `pnpm lint:guard-selftest:engines`: checks that the determinism guard reports every banned item in `lint-fixtures/determinism-bad.ts`.
- Property tests: `GS-P4` (`determinism.prop.test.ts`), `GS-P5` (`bounds.prop.test.ts`), and `GS-P6` (`rules.prop.test.ts`) run inside `pnpm --filter @retrogenie/engines test`. Generators come from `@retrogenie/schema/testing`.
