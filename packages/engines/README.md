# packages/engines
The four v1 game engines that run recipes: `platformer`, `top_down`, `catcher_runner`, and `battle`. Deterministic, like the console.
- **Owning spec:** `game-schema-and-template-system` (GS).
- **Depends on:** `console`, `schema`.
- **Entry points:** `.` (`src/index.ts`, engine runtime, empty for now) and `./testing` (`src/testing/index.ts`, test helpers that pull in fast-check; runtime code must never import it).
- **Status:** scaffolded (task 1.2). The package has no engine code yet.
