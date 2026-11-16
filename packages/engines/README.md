# packages/engines
The Arcade Behavior Engine (`engine: "arcade"`) that runs recipes: control styles, entity behaviors and roles, counters, spawners, and rules. Deterministic, like the console. The turn-based battle engine and the separate genre engines are deferred (`docs/deferred.md`).
- **Owning spec:** `game-schema-and-template-system` (GS).
- **Depends on:** `console`, `schema`.
- **Entry points:** `.` (`src/index.ts`, engine runtime, empty for now) and `./testing` (`src/testing/index.ts`, test helpers that pull in fast-check; runtime code must never import it).
- **Status:** scaffolded (task 1.2). The package has no engine code yet.
