# Implementation Plan: Dev Kit

**Spec:** dev-kit (DK). Requirements: `requirements.md` (R1 to R14). Design: `design.md`. Decisions: D-114 to D-118.

## Overview

**Status:** requirements and design are approved. This plan lists 62 tasks in nine groups: records (0), the Devkit package (1), the generic host (2), the cartridge workspace and dev route (3), the MCP server and Verify_Core (4), the Power (5), the showcase proof (6), optional polish (7), and closing (8). Every task has its tests written first. After the credit trim (D-119, below), phases no longer end with their own review task: one combined `[HUMAN]` review (6.9) closes the spec.

Three correctness properties are live, each with its own task: **DK-P1** (task 2.3), **DK-P3** (task 4.5), **DK-P2** (task 4.10). Only those three entries name a property, so only they go to `spec-test-writer`. Every other agent task goes to `spec-test-writer-simple`.

**Checkbox and tag conventions.**
- `- [ ]` is not started, `- [~]` is in progress, `- [x]` is done.
- `[HUMAN]`: only a person can do it (a `pnpm install`, a browser check, a fresh Kiro session, a review). Batch runs skip these in every kind of batch. An agent that reaches one stops.
- `[DEFERRED]` with `- [ ]*`: optional, skipped by batches unless the human says "include deferred". Each has a row in `docs/deferred.md`, written by task 0.1.
- A task that changes a `package.json` or `pnpm-workspace.yaml` is followed by a `[HUMAN]` install task. Agents never run `pnpm install`.

**Decided: one workspace package for all cartridges (human, 2026-11-28).** D-118 first approved `cartridges/*`. The human then approved a single `cartridges` member (one `cartridges/package.json` with `workspace:*` dependencies on `console` and `devkit`). Every cartridge folder resolves those imports through it, so `scaffold_cartridge` and the showcase builds need no `pnpm install`.

**Model routing** (`model-routing.md`, D-114; human decision 2026-11-28, option b).
- Sonnet 5.5 writes every test.
- Haiku 5.5 implements every task, two attempts each, then the normal escalation to Sonnet 5.5, then Opus 5.5 after two Sonnet failures.
- **Exception:** tasks 2.3 and 3.7 are implemented by Sonnet 5.5 (the `apps/web` frame loop and the cart route). Their entries carry the literal text `Implementer: Sonnet 5.5` so the task trigger can route them. The orchestrator adds the Sonnet-implementer workflow path for them.
- Task 3.8 (the production-bundle and isolation tests) is implemented by Haiku.

**Credit trim (D-119, human decision 2026-11-28, 910 of 4,000 credits left).** `requirements.md` is unchanged and `design.md` only gains an amendment note at its end; D-119 records the waivers (R14.3 for single-agent tasks, R14.4 for per-phase reviews). What changed:
- **Test cap.** A test-writing task asks for at most about 10 test cases (a property task: the one property plus at most 5 examples). The bullet lists in a task are a menu: the test writer picks the cases that guard the stated requirements and drops the rest. A table-driven test (`it.each`) counts as one case.
- **Single-agent tasks.** Tasks 1.1, 2.1, 3.1, and 4.1 only write manifests and config. One agent writes the shape test, sees it fail, writes the files, and runs the checks. Tests still come first. No separate test writer and implementer (Path S in `task-workflow-trigger.md`).
- **One review.** The phase reviews 1.10, 2.4, 3.11, and 5.4 are cut (`[DEFERRED]`, rows in `docs/deferred.md`). The one combined review is task 6.9, and it carries the cheap gates those four held.
- **Logging.** `BUILD_LOG.md` gets one entry per phase (written when the last agent task of the phase ends), plus an entry whenever a property test caught a bug, Kiro got something wrong, or a Kiro feature is used for the first time. The one-row-per-task log in `spec-task-runs.md` stays.
- **Cuts inside tasks.** `arbScript` (1.9), the lint self-test harnesses (3.3, 3.4), the leak-test Vite config (3.8), and most of the DK-P2 matrix (4.10: one base cartridge, one injection form per Bug_Class). Task 4.6 stays as written.
- **Showcases.** `moon-drifter` first (6.3). `crypt-shove` (6.4) runs only if the remaining credits are comfortably above the reserve of about 400. `ferryman-talk` is cut. The playtest is part of each build task.

**Human steps** (each is a task): `pnpm install` after 1.1, 2.1, 3.1 and 4.1; the hot-reload check and the cart route play (3.9); the headless Kiro CLI run (4.17); the Power install spike, install, and activation proof (5.1, 5.3); the fresh-session showcase builds, each with its playtest (6.2 to 6.4); the combined final review (6.9).

**Never edited by agents:** `packages/console` (frozen, R1.6), `.kiro/steering/console-spec.md` and `.kiro/steering/ai-edit-rules.md` (R1.4), `packages/schema`, `packages/engines`, `packages/cartridge`, `packages/genie`, and `templates/`. A task that needs a change there stops and asks.

**No vocabulary or limit change.** The spec adds no engine, trigger, condition, action, entity kind, ability, behavior, role, or limit, so there is no closing `console-spec.md` sync task.

**Verification commands** (tests run once, never in watch mode; commands longer than 3 seconds go through background processes, `shell-command-usage.md`):
- In the package folder: `npx vitest run`, then `../../node_modules/.bin/tsc -p tsconfig.json`.
- From the repo root: `node_modules/.bin/biome check <path>` on the folder the task changed.
- A task also lists extra commands it needs (the build scan).

## Tasks

### 0. Records

- [x] 0.1 Update the architecture doc and README diagrams, and write the deferral rows and the WRITEUP line
  - Goal: the docs show the Dev Kit shape before code exists, and every optional task has a ledger row.
  - Package: documents only.
  - Files:
    - `docs/architecture.md`: section 5 diagram and its README copy gain a `devkit` node with an edge to `console`, a `cartridges/` store, dotted edges from `tools/retrogenie-mcp`, `apps/web` (dev server only), and the Power; the sentence under the diagram says "ten" package edges if the count changes; section 5 package table gains a `devkit` row; section 6 Component Inventory gains the generic Sim host (replacing the arcade-only wording of "Game host loop") and a Dev Kit row; section 16 gets one sentence that code cartridges never enter the share path; section 18 gets the child-process verification and the Power. Follow the mermaid rules in the file's `mermaid-checked` comment.
    - `README.md`: the same section 5 diagram copy and the `tools/` and `powers/` rows if missing.
    - `docs/deferred.md`: the four rows for tasks 7.1 to 7.4 were already added when this spec was written; this task only checks that they are still there.
    - `docs/kiro/WRITEUP.md`: one line: "The Dev Kit Power is for the RetroGenie repo; running it elsewhere is deferred (docs/deferred.md)."
  - Tests first: a small test `tests/dev-kit-docs.test.ts` reads those files and asserts that the architecture doc mentions `devkit` and `cartridges/` in its section 5 text, that the README diagram copy has the same `devkit` node id, that `docs/deferred.md` has four rows naming the tasks, and that `WRITEUP.md` has the portability line.
  - Verify: `tests/` vitest, `node_modules/.bin/biome check tests`.
  - Requirements: R14.5, R14.6.

### 1. Phase A: `packages/devkit`

- [x] 1.1 Scaffold the `packages/devkit` manifests and an empty public entry
  - Single agent (D-119): one agent writes the shape test, runs it red, writes the files, and runs the checks. No separate test writer or implementer.
  - Goal: the package exists with exact pins and the console-only dependency rule.
  - Package: `packages/devkit`.
  - Files: `package.json` (`@retrogenie/devkit`, `private`, `type: module`, `exports` for `.` and `./testing` pointing at `src/index.ts` and `src/testing/index.ts`, dependency `@retrogenie/console: workspace:*`, optional peer `fast-check ^4.10.2`, plus dev dependencies `fast-check 4.10.2`, `@types/node 26.6.6`, `@retrogenie/engines` (`workspace:*`), and `@retrogenie/schema` (`workspace:*`), scripts `test` and `typecheck`), `tsconfig.json` like `packages/engines`, `src/index.ts` with `export {}`, `src/testing/index.ts` with `export {}`.
  - Tests first: `src/package-shape.test.ts` reads `package.json` and asserts the name, that `dependencies` is still exactly `@retrogenie/console`, that `devDependencies` holds only `fast-check`, `@types/node`, `@retrogenie/engines`, and `@retrogenie/schema`, that every version is an exact pin (no `^` or `~` outside `peerDependencies`), and that `src/` has no import of a Node module or a DOM global. It must not import `fast-check`, because the install has not run yet.
  - Needs `pnpm install` after: yes, task 1.2.
  - Requirements: R2.1.

- [x] 1.2 [HUMAN] Run `pnpm install` and confirm `packages/devkit/node_modules` links `@retrogenie/console`
  - Stop: agents never install packages. The human runs `pnpm install` at the repo root, then runs the tests of `packages/devkit` and `packages/console` once.

- [x] 1.3 Add `CodeCartridge`, `defineCartridge`, `isCodeCartridge`, and `CODE_CARTRIDGE_KIND`
  - Goal: the one type that a code cartridge exports, with a shape check that never evaluates anything.
  - Package: `packages/devkit`. File: `src/cartridge.ts`, exported from `src/index.ts`.
  - Tests first: `src/cartridge.test.ts`. `defineCartridge` sets `kind`. `isCodeCartridge` accepts a valid cartridge and rejects: a missing `kind`, a wrong `kind`, a `simulation` without `step`, `render`, or `hash`, an `initial` that is not a function, a title over `titleLengthMax` characters (by `LIMITS`/schema name, not a copied number), an unknown `paletteId` (not in `PALETTES`), `null`, and a primitive. It never calls any function it inspects.
  - Requirements: R2.1, R5.5.

- [x] 1.4 Add `snapshotState`, `diffState`, `frozenStep`, `StateMutationError`, and `UnsupportedStateError`
  - Goal: the Frozen_Step guard that detects any write to the incoming state (design "Frozen_Step").
  - Package: `packages/devkit`. File: `src/frozen-step.ts`.
  - Tests first: `src/frozen-step.test.ts`. Test cap (D-119): about 10 cases; the lists below are a menu, and `it.each` tables count as one case. Keep one row per container type, one per rejected kind, the hash-ignored-field case, the clean-step case, and the engines 300-frame guard.
    - Accepted kinds: primitives, plain objects (including a `null` prototype), arrays, typed arrays, `Map`, `Set`, shared references, and cycles keep their aliasing in the snapshot.
    - Detected writes, each reported with its path: a nested object field (`state.player.x`), an array element, an array `push`, a typed array element (`state.flags[2]`), a `Map.set` and `Map.delete`, a `Set.add`, a deleted key, a `NaN` to number change, and `0` to `-0`.
    - Rejected kinds, each with `UnsupportedStateError` and its path: a class instance, a function, a `Date`, a `WeakMap`.
    - The write is detected even when the game's `hash` ignores the field.
    - A clean `step` returns the same next state and the same hash as the unwrapped simulation; the caller's state is not changed and a later `step` on a returned state works (no freezing).
    - An error thrown by the wrapped `step` propagates unchanged; `render` and `hash` pass through.
    - A run of `frozenStep(simulation)` from `@retrogenie/engines` over 300 frames of the arcade state does not report a mutation (a regression guard for the typed `flags` array). `@retrogenie/engines` and `@retrogenie/schema` are test-only imports here (dev dependencies from task 1.1).
  - Requirements: R2.2, R2.3, R2.4, R2.5.

- [x] 1.5 Add the sprite helpers: `gridToTile`, `GridError`, and `TileBankBuilder`
  - Package: `packages/devkit`. File: `src/sprite.ts`.
  - Tests first: `src/sprite.test.ts`. A valid 8 by 8 grid packs to the same 16 bytes as `packTile` of the same pixels. A grid with 7 rows, a row of 9 characters, and a character `"4"` each give an error with the row and column of the first bad cell (`row: -1` for a wrong row count). `TileBankBuilder` returns the same index for an identical tile, builds bank bytes in index order, and returns an error without adding when the bank is full (the `tileBankMax` limit by name).
  - Requirements: R3.1, R3.2.

- [x] 1.6 Add the window and dialogue helpers
  - Package: `packages/devkit`. File: `src/window.ts`.
  - Tests first: `src/window.test.ts`. `windowTileGrids` has 9 valid grids (each passes `gridToTile`). `drawWindow` returns a copy (the input array is unchanged), draws the frame with `hudTile(tileBase + i)`, and clips a rectangle that leaves the 20 by 18 grid without writing outside it. `pageText` wraps on spaces, splits a word longer than the width, splits into pages of the given rows, returns one empty page for empty text, and gives the same result for the same arguments. `drawDialogue` shows the page asked for, and a page index beyond the last page clamps to the last page. No call reads time.
  - Requirements: R3.3, R3.4.

- [x] 1.7 Add the asset-library loader
  - Package: `packages/devkit`. File: `src/assets.ts`.
  - Tests first: `src/assets.test.ts`, using small in-memory library values plus a read-only check against the real `assets/library/` JSON (read in the test with `node:fs`, which is allowed in test files) so the loader accepts the real format. `loadSprite`, `loadTileset`, `loadSfx`, `loadMusic`, and `listAssets` return console-format values for known ids; an unknown id gives `not_found` with at most 5 suggestions ordered by edit distance; a malformed value gives `bad_shape` with a detail; `listAssets` filters by `tag` and `kind`. The module has no `fs` or `process` use (a source scan in the test).
  - Requirements: R3.5, R3.6.

- [x] 1.8 Add the scripted input harness: `parseScript`, `scriptToLog`, `runScript`
  - Package: `packages/devkit`. File: `src/script.ts`.
  - Tests first: `src/script.test.ts`. The grammar of the design (`hold <buttons> <frames>`, `press <buttons>`, `wait <frames>`, statements separated by newlines or `;`). `hold right+a 30` gives 30 frames of the right and A bits; `press a` gives exactly one frame; `wait 10` gives ten zero frames. Errors carry line and column for an unknown word, an unknown button, a frame count that is not an integer or is outside 1 to 36,000 (the limit named from the console `LIMITS` timer name or a devkit constant with a comment), and `start` (rejected, with the reason that the host strips Start). `runScript(sim, initial, text)` equals `runFrames` of the same log with `checkpointEvery: 1`, and two runs give identical checkpoints.
  - Requirements: R3.7, R3.8.

- [x] 1.9 Add the `./testing` generator `arbInputLog` and the helper `lcgLog` (`arbScript` is cut, D-119)
  - Package: `packages/devkit`. File: `src/testing/index.ts` (and `src/testing/arbitraries.ts`).
  - Tests first: `src/testing/arbitraries.test.ts`. `arbInputLog` yields `Uint8Array` logs of length 0 to 600 with the Start bit never set, and shrinks (a shrunk value still passes the same predicate). The pseudo-random log generator used by the Verify_Core (the fixed linear congruential log of `tests/health-kit.ts`, with Start cleared) is exported here as `lcgLog(frames, seed)` and tested for determinism and for Start cleared.
  - Requirements: R8.6 (supports).

- [ ]* 1.10 [HUMAN] [DEFERRED] Phase A review (cut, D-119)
  - Folded into task 6.9. The `BUILD_LOG.md` entry for phase A is written by the merged post-task hook when task 1.9 ends.

### 2. Phase B: the generic host

- [x] 2.1 Add `fast-check` 4.10.2 as a dev dependency of `apps/web`
  - Single agent (D-119): one agent writes the test, runs it red, writes the file, and runs the checks. No separate test writer or implementer.
  - Goal: the DK-P1 test can import fast-check and the Devkit generators (D-118).
  - Package: `apps/web`. File: `package.json` only: `devDependencies` gains `"fast-check": "4.10.2"` and `"@retrogenie/devkit": "workspace:*"`.
  - Tests first: `src/dev-deps.test.ts` reads `package.json` and asserts `fast-check` is pinned at exactly `4.10.2`, that `@retrogenie/devkit` is `workspace:*` and appears only in `devDependencies`, and that `dependencies` is unchanged from this list: `@retrogenie/cartridge`, `@retrogenie/camera`, `@retrogenie/console`, `@retrogenie/engines`, `@retrogenie/genie`, `@retrogenie/schema`, `qrcode-generator`, `react`, `react-dom`.
  - Needs `pnpm install` after: yes, task 2.2.
  - Requirements: R14.1.

- [x] 2.2 [HUMAN] Run `pnpm install` and run the `apps/web` tests once to confirm they are still green
  - Stop: agents never install packages.

- [x] 2.3 Add `createSimHost`, move `createGameHost` onto it, and test DK-P1
  - Goal: one host for every `Simulation<S>`, and the Arcade games run through it with the same hashes as an independent run.
  - Package: `apps/web`. Files: `src/sim-host.ts` (new), `src/game-host.ts` (becomes a thin layer), `src/sim-host.test.ts`, `src/sim-host.prop.test.ts`. Implementer: Sonnet 5.5 (frame loop).
  - Property: **DK-P1** (the generic host matches an independent run).
  - Tests first:
    - `src/sim-host.prop.test.ts`, test name starts `DK-P1:`. For any valid recipe (`arbRecipe` from `@retrogenie/schema/testing`), seed, input log (`arbInputLog` from `@retrogenie/devkit/testing`), and chunking (a list of integers 1 to 5; each `advance` call covers that many frames of `FRAME_MS`), the per-frame hashes of `createSimHost(simulation, createGame(recipe, seed))` equal the checkpoint hashes of `runFrames(simulation, createGame(recipe, seed), log, { checkpointEvery: 1 })` from `@retrogenie/console`. The reference must not call `sim-host.ts` or `game-host.ts`.
    - `src/sim-host.test.ts` repeats the four cases of `game-host.test.ts` against `createSimHost` with a toy simulation (whole frames and remainder, a long stall capped at `MAX_STEPS_PER_ADVANCE`, negative and `NaN` time, one `sampleInput` call per frame, audio per frame, the Start bit stripped by `toSimMask`). It also checks that `createSimHost` does not catch an exception from `step` (R4.7: no new behavior on the phone path).
  - Implementation notes: `FRAME_MS` and `MAX_STEPS_PER_ADVANCE` move to `sim-host.ts`; `game-host.ts` re-exports them and defines `GameHost = SimHost<GameState>` and `createGameHost(recipe, seed) = createSimHost(simulation, createGame(recipe, seed))`. `display.tsx`, `app.tsx`, and `cartridge-rack.tsx` do not change. The existing `game-host.test.ts` is not edited and must stay green.
  - Verify: `apps/web` vitest (the whole suite), `tsc`, Biome on `apps/web/src`.
  - Requirements: R4.1 to R4.5, R4.7, R4.8.

- [ ]* 2.4 [HUMAN] [DEFERRED] Phase B review (cut, D-119)
  - Folded into task 6.9. Task 2.3 already requires the whole `apps/web` suite to stay green and `game-host.test.ts` to stay unedited.

### 3. Phase C: cartridge workspace and the dev route

- [x] 3.1 Add the `cartridges` workspace, its tsconfig, and the root typecheck filter
  - Single agent (D-119): one agent writes the test, runs it red, writes the files, and runs the checks. No separate test writer or implementer.
  - Goal: a place for code cartridges that resolves `@retrogenie/console` and `@retrogenie/devkit`.
  - Files: `cartridges/package.json` (private, `workspace:*` dependencies on `@retrogenie/console` and `@retrogenie/devkit`, no other dependency, `typecheck` script), `cartridges/tsconfig.json` (extends `tsconfig.base.json`, adds `resolveJsonModule`, `include` of `./*/**/*.ts`, `types: ["node"]` is not set: cartridges have no Node types), `cartridges/.gitkeep` is not needed, `pnpm-workspace.yaml` gains the single entry `cartridges`, root `package.json` `typecheck` script gains `--filter "./cartridges"`.
  - Tests first: `tests/cartridges-workspace.test.ts` reads those files and asserts the workspace entry, the exact dependency list, the `resolveJsonModule` option, and the typecheck filter.
  - Needs `pnpm install` after: yes, task 3.2.
  - Requirements: R5.1.

- [x] 3.2 [HUMAN] Run `pnpm install`

- [x] 3.3 Extend the determinism lint to `cartridges/**` and `packages/devkit/src/**`
  - Goal: both kinds of ban (the grit plugin and the denied globals) apply in cartridge and Devkit code. The self-test fixtures and guard scripts are cut (D-119); task 4.7 proves with real fixtures that each ban fires (R5.9).
  - Files: `biome.json` only (the first override's `includes` gains the two globs; a new override for the same globs adds the denied globals `window`, `document`, `navigator`, `self`, `localStorage`, `process`, `Buffer`, `require`, `global` and `noRestrictedImports` for `node:*`, `fs`, `fs/*`; a third override for `cartridges/**/*.test.ts` and `packages/devkit/src/**/*.test.ts` turns the Node bans off and keeps the clock and random bans, like the console test override).
  - Tests first: `tests/dev-kit-lint.test.ts` parses `biome.json` and asserts: the determinism override's `includes` has both new globs; the denied-globals override lists every name above plus `Date`, `performance`, `setTimeout`, `setInterval`, `requestAnimationFrame`, and `crypto`; the test-file override exists and does not turn off the clock and random bans. It also runs `biome check` on `packages/console/src` and asserts it still passes (no regression of the console override).
  - Verify: `node_modules/.bin/biome check biome.json packages/devkit cartridges`.
  - Requirements: R5.8, R2.6. (R5.9 is covered by task 4.7.)

- [x] 3.4 Ban phone code from importing the Dev Kit (isolation layer L2)
  - Files: `biome.json` only (an override on `apps/web/src/**` with `noRestrictedImports` banning `@retrogenie/devkit`, any path containing `cartridges/`, and `./dev/*`; a second override turning it off for `apps/web/src/dev/**` and `apps/web/src/main.tsx`; a third turning the `@retrogenie/devkit` ban off for `apps/web/src/**/*.test.ts` and `apps/web/src/**/*.test.tsx`, which includes `*.prop.test.ts`, because test files never reach the bundle and the scan in task 3.8 still guards the real output). The web fixture files and guard script are cut (D-119).
  - Tests first: `tests/dev-kit-lint.test.ts` gains cases that parse `biome.json` and assert the three overrides exist with the banned specifiers, the `dev/**` and `main.tsx` exemption, and the test-file exemption. The dynamic `import()` in `main.tsx` is covered by the build scan in task 3.8, not by this lint.
  - Requirements: R1.1, R1.5.

- [x] 3.5 Write the `hello-ghost` starter cartridge
  - Goal: a small original game that uses the Devkit helpers and passes every check.
  - Files: `cartridges/hello-ghost/{index.ts,game.ts,art.ts,game.test.ts,README.md,tsconfig.json}`. A ghost moves with the D-pad, collects candles, and A opens a hint in a dialogue window (window helper); art comes from the asset library through a static JSON import and the loader; the score uses HUD text; randomness only from `rngNext` kept in state; only the 8 buttons; the state is plain data.
  - Tests first: `game.test.ts` (may use Node APIs): `initial(1)` is deterministic; moving changes the position; collecting a candle raises the score; the dialogue pages by state; 600 frames of `lcgLog` give the same hashes twice; `checkSimulationContract` returns no violation; `frozenStep` over 600 frames reports no mutation; the rendered frame is not blank; the module imports only `@retrogenie/console`, `@retrogenie/devkit`, and library JSON.
  - Verify: `cartridges` vitest, `tsc -p cartridges/hello-ghost/tsconfig.json`, Biome on `cartridges`.
  - Requirements: R5.1, R5.2.

- [x] 3.6 Add the dev-only Vite plugin: virtual cartridge module and the ping endpoint
  - Files: `apps/web/vite-dev-cartridges.ts` (`devCartridgesPlugin`, `apply: "serve"`; virtual module `virtual:retrogenie-cartridges` that exports the `import.meta.glob("/cartridges/*/index.ts")` loader map and the slug list; `GET /__retrogenie/ping` returning `{ "app": "retrogenie-web", "cartridges": [...] }`), `apps/web/vite.config.ts` (registers the plugin), `apps/web/src/dev/cart-params.ts` (pure `parseCartParams(search): { slug, seed } | null`), `apps/web/src/virtual-modules.d.ts` if needed for the module type.
  - Tests first: `apps/web/src/dev/cart-params.test.ts` (slug must be kebab-case up to the id limit by name, seed a non-negative integer up to 4,294,967,295, default 1, bad values give an error value and never throw). `apps/web/vite-dev-cartridges.test.ts` calls the plugin's functions directly: `resolveId` and `load` for the virtual id, the plugin's `apply` is `"serve"`, the ping handler returns the folders that have an `index.ts` and nothing else, and the handler answers only `GET`.
  - Requirements: R5.3, R5.7, R7.4.

- [x] 3.7 Add the cart route and the dev-only branch in `main.tsx`
  - Goal: `?cart=<slug>` runs a code cartridge on the Sim host in the dev server, and nowhere else.
  - Files: `apps/web/src/dev/cart-route.tsx` (`mountCartRoute(root, slug)`), `apps/web/src/dev/cart-error-screen.tsx`, `apps/web/src/main.tsx` (the `import.meta.env.DEV` branch, then the dynamic import).
  - Implementer: Sonnet 5.5 (cart route).
  - Tests first: `apps/web/src/dev/cart-route.test.ts` tests the pure parts: the error text for an unknown slug, a module without `cartridge`, a bad `initial`, and an import error (each names the slug and the problem and lists known slugs); a loop controller that stops on the first thrown `step` or `render` error, keeps the last frame, and exposes the error text (tested with a fake host and fake scheduler, no DOM). The error text is rendered with `textContent` (a source scan in the test). `main.tsx` has the `import.meta.env.DEV` guard and no static import of `./dev/*` (a source scan). The phone mount path is unchanged when `?cart=` is absent or the build is production (the branch condition is the only difference; a test reads the file).
  - Implementation notes (design "Dev route"): reuses `createSimHost`, `createInputSource`, `Controls`, `createAudioSynth`; does not reuse `Display`; hot reload through `import.meta.hot.accept`, `dispose`, and `data`; Start opens a small pause overlay.
  - Verify: `apps/web` vitest, `tsc`, Biome on `apps/web/src` (the isolation lint of task 3.4 must pass).
  - Requirements: R4.6, R5.3, R5.4, R5.5, R5.6, R5.7.

- [x] 3.8 Prove the production build has no code cartridge, and test the isolation rules
  - Implementer: Haiku 5.5 (the default).
  - Goal: the build-output scan, and the steering and import-graph checks (isolation layers L1, L3, L4). The leak-test Vite config is cut (D-119).
  - Files: `apps/web/src/dev/prod-bundle.test.ts`, `tests/dev-kit-isolation.test.ts`.
  - Tests first:
    - `prod-bundle.test.ts` runs `vite build` into a temp directory (with `VITE_PLAYTEST_BUILD=1`, as the `build` script does) and scans every emitted file for: `retrogenie.code_cartridge.v1`, `cartridges/`, `virtual:retrogenie-cartridges`, `hello-ghost`, and `cart-route`. It expects none. The scan is a small pure function `findLeaks(files, needles)`; one cheap case feeds it an in-memory file that contains a needle and expects a hit, so the scan is proven able to fail without a second build. Timeout 180 s.
    - It also reads `apps/web/public/sw.js` and `manifest.webmanifest` and expects no `cart` or `cartridges` text (R5.7).
    - `tests/dev-kit-isolation.test.ts`: the steering files `console-spec.md` and `ai-edit-rules.md` contain none of `Dev Kit`, `devkit`, `code cartridge`, `retrogenie-mcp`, `Power`, `cartridges/`; no file in `packages/{console,schema,engines,cartridge,genie}/src` or `apps/api/src` imports `@retrogenie/devkit`, `cartridges/`, or `retrogenie-mcp`; `encodeCartridge` and `toShareText` reject a code cartridge object (exception or error result, whichever they do today, asserted by type of outcome); no package other than `devkit`, `tools/retrogenie-mcp`, `apps/web/src/dev`, and `cartridges` imports `@retrogenie/devkit`.
  - Verify: both test files, `tsc`, Biome.
  - Requirements: R1.1 to R1.5, R1.7, R5.6, R5.7.

- [x] 3.9 [HUMAN] Check hot reload and play `hello-ghost` in the integrated browser (one session, merged with 3.10)
  - Start `pnpm --filter @retrogenie/web dev`, run `Browser: Open Integrated Browser`, open `http://localhost:5173/?cart=hello-ghost`. Edit and save a visible value in `cartridges/hello-ghost/game.ts`. Then play with the keyboard and with the on-screen controls: move, collect a candle, open the dialogue, pause with Start, and open `?cart=nope` to see the error screen. Open the normal app URL and confirm the phone app is unchanged. Record in `docs/kiro/BUILD_LOG.md`: whether the page updated without a full reload and restarted from `initial` (R5.4), what happened with a syntax error, and `screenshot needed: the cart route before and after the edit, and the error screen`. If hot reload falls back to a full reload, record it; that still meets R5.4.

- [ ]* 3.10 [HUMAN] [DEFERRED] Play `hello-ghost` on the cart route (merged into 3.9, D-119)
  - No separate step. Everything in this task is part of task 3.9.

- [ ]* 3.11 [HUMAN] [DEFERRED] Phase C review (cut, D-119)
  - Folded into task 6.9. The production-bundle scan of task 3.8 is the standing guard for isolation.

### 4. Phase D: `tools/retrogenie-mcp`

- [x] 4.1 Scaffold the `tools/retrogenie-mcp` manifests and the launcher
  - Single agent (D-119): one agent writes the shape test, runs it red, writes the files, and runs the checks. No separate test writer or implementer.
  - Files: `tools/retrogenie-mcp/package.json` (`private`, `type: module`; dependencies `@retrogenie/console`, `schema`, `engines`, `cartridge`, `devkit` as `workspace:*`; `zod` 4.6.7, `@modelcontextprotocol/sdk` 1.32.2, `tsx` 4.23.15, `fast-check` 4.10.2, `@types/node` 26.6.6, all exact pins; scripts `test`, `typecheck`), `tsconfig.json` (like `packages/engines`), `bin/retrogenie-mcp.mjs` (registers `tsx/esm/api`, then imports `src/server.ts`; resolves the repo root from `import.meta.url`), `src/server.ts` as a stub that exits with a clear message, `.gitignore` for `lint-fixtures/**/.generated`.
  - Tests first: `src/package-shape.test.ts`: every version is an exact pin and matches D-117 and D-118 (zod equals the version in `packages/schema/package.json`), no dependency outside the list, the launcher file exists and contains no absolute path.
  - Needs `pnpm install` after: yes, task 4.2.
  - Requirements: R6.1, R6.2.

- [x] 4.2 [HUMAN] Run `pnpm install`

- [x] 4.3 Add `parseSlug` and the cartridge path guard
  - Package: `tools/retrogenie-mcp`. File: `src/paths.ts` (`parseSlug`, `cartridgePath`, `repoRoot`).
  - Tests first: `src/paths.test.ts`. Accepted: `hello-ghost`, `a1`. Rejected: empty, uppercase, a leading digit or hyphen, a trailing hyphen, a slash, a backslash, a dot, `..`, a NUL, a space, a name longer than the id limit (read by name from `SCHEMA_LIMITS`), and a symlink inside `cartridges/` that points outside (the test creates the symlink in a temp copy and expects rejection through the `realpath` check). A fast-check run over arbitrary strings (`fc.string` and `fc.fullUnicodeString`) asserts that every accepted slug has no character outside `[a-z0-9-]` and that `cartridgePath` of an accepted slug is inside the cartridges directory. This is an example test with a generator, not a numbered property.
  - Requirements: R6.9, R7.2.

- [x] 4.4 Add the tool registry, the stdio server, and the registration
  - Package: `tools/retrogenie-mcp`. Files: `src/registry.ts` (`ToolDef`, `ToolResult`, `allTools`), `src/server.ts` (the only file that imports the MCP SDK; replaces `console.log` with a stderr writer at startup), `.kiro/settings/mcp.json` (adds `retrogenie-mcp` next to `sprite-smith`), `src/tools/ping.ts` is not added.
  - Tests first: `src/registry.test.ts` (every tool has a name, a description, and a Zod object input; `z.toJSONSchema` works on each; names are unique snake_case). `src/server.smoke.test.ts` starts the real server with `node bin/retrogenie-mcp.mjs`, speaks the protocol over a pipe with the SDK client, and checks: `initialize`, `tools/list` returns the registered tools with JSON Schemas, a call with bad arguments returns `isError: true` naming the bad field, a tool that throws returns `isError: true` and the server keeps answering, nothing but protocol frames appears on stdout, and a closed stdin ends the process with code 0. The test file also checks `.kiro/settings/mcp.json` has both entries and a relative path (R6.10). The first step of the task is to confirm that SDK 1.32.2 accepts Zod 4 schemas (design "Decisions"); record the result in the task notes.
  - Test seam (decided by the human): `server.ts` exports `startServer(tools = allTools)` and auto-starts only when run as the CLI entrypoint. The smoke test uses fake tools through `startServer` for the bad-arguments and throwing-tool cases, and runs `node bin/retrogenie-mcp.mjs` for the protocol checks.
  - Requirements: R6.1, R6.2, R6.6, R6.7, R6.8, R6.10.

- [x] 4.5 Add the PNG encoder and the ASCII renderer, and test DK-P3
  - Package: `tools/retrogenie-mcp`. Files: `src/png.ts` (`encodePng`), `src/ascii.ts` (`framebufferToAscii`), `src/scale.ts` (nearest-neighbor scale of RGBA), test helper `src/png-decode.ts` (inside the test folder: signature, chunk CRC check, `inflateSync`, the five PNG filters, color type 6 only).
  - Property: **DK-P3** (PNG output decodes to the framebuffer's pixels).
  - Tests first: `src/png.prop.test.ts`, test name starts `DK-P3:`. For any framebuffer (`fc.uint8Array` of exactly the framebuffer size, so values above 3 are covered), any palette from `PALETTES`, and any scale 1 to 8, `decodePng(encodePng(...))` equals `toRgba(fb, palette)` at scale 1 and equals the exact `k` by `k` pixel repeat at scale `k`. Example tests: the encoder is byte-stable (two calls, same bytes), rejects a buffer of the wrong length, and the output starts with the PNG signature; `framebufferToAscii` maps shades 0 to 3 to `.`, `-`, `+`, `#`, `"half"` gives 80 by 72 characters using the darkest shade of each 2 by 2 block, `"full"` gives 160 by 144, one newline per row.
  - Requirements: R9.2, R9.3, R9.4, R9.7.

- [x] 4.6 Add the recipe tools: `validate_cartridge`, `boot_cartridge`, `render_frame`
  - Package: `tools/retrogenie-mcp`. Files: `src/recipe-input.ts` (exactly one of `recipe`, `shareText`, `templateId`; `shareText` through `fromShareText` and `decodeCartridge`; `templateId` kebab-case, read from `templates/shelf/` or `templates/patterns/`; validation with `SCHEMA_LIMITS` and `cartridgeSizeFns` like `tests/health-kit.ts`), `src/tools/validate-cartridge.ts`, `src/tools/boot-cartridge.ts`, `src/tools/render-frame.ts`.
  - Tests first: one test file per tool. `validate_cartridge` returns `ok` for each shelf game and the error paths for a recipe with a known fault (an unknown entity kind, a level over the size limit). Two or zero input forms give a tool error. A tampered share text gives a decode error and no throw. `boot_cartridge` is deterministic (same inputs, same `finalHash`), honors `script` and `seed`, and rejects frames out of range. `render_frame` returns a PNG block whose bytes decode to the frame and an ASCII block; a frame above the maximum is a tool error. A `templateId` with `..` or a slash is rejected.
  - Requirements: R6.3, R6.4, R6.5, R9.6.

- [x] 4.7 Add the static verify checks: typecheck and lint runners
  - Package: `tools/retrogenie-mcp`. File: `src/verify/static-checks.ts`, `writeFixturesBiomeConfig()`, which writes `lint-fixtures/.generated/biome.json` (git-ignored) at test time from the repo's `biome.json`, adding `tools/retrogenie-mcp/lint-fixtures/cartridges/**` to each override's `includes` and fixing the plugin path. There is no hand-written copy that can drift (D-119).
  - Tests first: `src/verify/static-checks.test.ts`. This test also carries R5.9: the lint fixtures include one fixture per denied global by name (`Date`, `performance`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `crypto`), one `Math.random`, one other banned `Math` function (`Math.sin`), and one `**`, and each one fails Biome. Test cap (D-119): about 10 cases, with the fixture cases as one `it.each` table. The typecheck runner runs `tsc -p <cartridge>/tsconfig.json` as a child process with a 60 s timeout and turns each diagnostic into a failure with `file:line`; a fixture with a type error fails, a clean one passes, a hung child (a fake `tsc` script that sleeps) is killed and reported as a timeout failure. The lint runner runs `biome lint --reporter=json` with `--config-path` when given, and maps diagnostics: the denied globals `Date`, `performance`, `setTimeout`, `setInterval`, `requestAnimationFrame` to `wall_clock`; `crypto` to `random`; the grit plugin diagnostic to `random` when the source text at its span is `Math.random` and `float_math` otherwise; other rules to `null`. Fixtures: one per mapped case.
  - Requirements: R8.1, R8.2.

- [x] 4.8 Add the isolated execution engine: guards, loader, and child process
  - Package: `tools/retrogenie-mcp`. Files: `src/verify/guards.ts`, `src/verify/load.ts`, `src/verify/execute.ts` (the four execution checks), `src/verify/child-entry.ts`, `src/verify/run-child.ts` (spawns `node --import tsx child-entry.ts` with an IPC channel, piped stdout and stderr captured up to 64 KB, a progress message per check, SIGKILL on timeout).
  - Test cap (D-119): about 10 cases across the three files; the lists below are a menu, and `it.each` tables count as one case.
  - Tests first:
    - `guards.test.ts`: the wrappers record `Math.random`, the banned `Math` functions, `Date.now`, `new Date()`, `performance.now`, `crypto.getRandomValues`, `setTimeout`, and `setInterval` only when the stack contains the cartridge folder; a call from the harness records nothing; the wrapped function returns the real value; a reference captured before the cartridge import is already wrapped.
    - `execute.test.ts`: with a clean fixture, all four checks pass; the contract check runs the two fixed logs with `checkpointEvery: 30` and the render-replay compare (a fixture whose render reads a counter that `step` advances fails only the replay compare); the frozen step run reports the path; the random-log run uses the fixed fast-check seed and reports seed and shrunk log of a failure.
    - `run-child.test.ts`: a fixture whose `step` loops forever is killed within the timeout and reported with the running check name; a fixture that throws at import, a fixture that calls `process.exit(3)`, and a fixture that writes to stdout all produce a normal result (failed `load`, or a pass with captured output), and the parent process is unaffected.
  - Requirements: R8.1, R8.3, R8.4, R8.6, R8.8, R8.9, R8.10.

- [x] 4.9 Add `verifyCartridge`, the report, and the Verify_CLI
  - Package: `tools/retrogenie-mcp`. Files: `src/verify/core.ts` (`verifyCartridge`, options `timeoutMs`, `static`, `cartridgesDir`, `lintConfigPath`), `src/verify/report.ts` (table text), `src/cli/verify.ts`, root `package.json` script `verify:cartridge` (`tsx tools/retrogenie-mcp/src/cli/verify.ts`).
  - Tests first: `src/verify/core.test.ts` (`hello-ghost` passes with every check, including typecheck and lint; the result has one entry per check with name, status, failures, and milliseconds; a failed `load` skips the later checks; `static: false` marks the static checks `skipped`; an unsafe slug is rejected before any file is read; the pass result reports frames run and logs run). `src/cli/verify.test.ts` runs the CLI as a child: exit code 0 on pass, 1 on a failing fixture, 2 for a bad argument or unsafe slug; `--json` prints the same `VerifyResult` as the function; `--all` verifies every folder in `cartridges/`; `--no-static`, `--timeout`, `--seed`, and `--log` are honored; the `--changed` flag verifies the cartridge folders with uncommitted changes under `cartridges/` (tested against a temp git repository).
  - Requirements: R8.1, R8.2, R8.7, R10.1.

- [x] 4.10 Test DK-P2: the Verify_Core reports every injected bug (trimmed to one form per Bug_Class, D-119)
  - Package: `tools/retrogenie-mcp`. Files: `src/verify/verify.prop.test.ts`, `lint-fixtures/cartridges/clean-base/` (one clean base cartridge: a small field game with a nested player object, a `Uint8Array`, and a `Set`, whose `hash` leaves one nested field out), `src/verify/injections.ts` (the six live forms with snippet, site, expected `bugClass`, and the checks allowed to catch it; the known gaps KG-1 and KG-2).
  - Live forms, one per Bug_Class, from the table in `design.md`: **F3** `Math["random"]()` (`random`, runtime guard only), **F5** `Date.now()` (`wall_clock`), **F10** `x ** 2` (`float_math`, lint only), **F12** a nested-field write the `hash` ignores (`state_mutation`, frozen step only), **F16** `render` reads a counter that `step` increments (`unstable_render`, render-replay compare), **F17** `step` reads a module-level counter that ends up in hashed state (`nondeterminism_unknown`, two-run hash). The other forms (F1, F2, F4, F6 to F9, F11, F13 to F15) are deferred with a row in `docs/deferred.md`; the table in `design.md` keeps all 17.
  - Property: **DK-P2** (the Verify_Core reports every injected bug). Live scope: every Bug_Class has at least one form under test.
  - Tests first: the test name starts `DK-P2:`. For any injection (`fc.constantFrom` over the six forms and an insertion site inside `step` or inside a helper that `step` calls), the generated cartridge is written to `lint-fixtures/cartridges/<generated>/` (git-ignored, deleted afterward) and `verifyCartridge` returns `ok: false` with at least one failure whose `bugClass` equals the expected class. Two example tests assert the gaps KG-1 and KG-2 return `ok: true` with a `knownGap` flag, so a future fix turns the test red on purpose (KG-3 and KG-4 stay documented in `design.md`; they cannot be built as fixtures). A clean cartridge always returns `ok: true`. F10 runs with `static: true`; the other forms run with `static: false` to keep the run fast; an example test runs F1 with every check on. About 20 runs, timeout 120 s. The test asserts the mapping of each live form to the check that caught it (R8.5), so the table in `design.md` and the code cannot drift.
  - If a form is not caught and is not a listed gap, the implementer fixes the guard or the mapping; if the fix needs a design change, it stops and asks (R8.5 requires a gap to be listed, never silently passed).
  - Requirements: R2.3, R8.3, R8.4, R8.5.

- [x] 4.11 Add `scaffold_cartridge`
  - Package: `tools/retrogenie-mcp`. File: `src/tools/scaffold-cartridge.ts`.
  - Tests first: `src/tools/scaffold-cartridge.test.ts`. A temp slug creates the same file set as `cartridges/hello-ghost` with the slug in its three casings replaced (kebab, title, pascal), writes to a temp folder first and renames in one step (a simulated write failure leaves no folder), and the result passes `verifyCartridge` with every check. A bad slug (not kebab-case, too long, with a separator), an existing folder, and a title over `titleLengthMax` characters create nothing and return an error with the reason. The test deletes its temp cartridge.
  - Requirements: R7.1, R7.2.

- [x] 4.12 Add `list_console_assets`
  - Package: `tools/retrogenie-mcp`. File: `src/tools/list-console-assets.ts`.
  - Tests first: `src/tools/list-console-assets.test.ts`. Output has `limits` from `LIMITS` (by name), the palette ids, and assets with id, kind, size, tags; filters by `kind` and `tag` work; the default limit is 50 and the maximum 200; `total` is the unfiltered match count; a tag with no match returns an empty list, not an error.
  - Requirements: R7.3.

- [x] 4.13 Add `render_preview`
  - Package: `tools/retrogenie-mcp`. Files: `src/tools/render-preview.ts`, `src/verify/preview-child.ts` (runs the cartridge in the child to the frame and returns the framebuffer bytes and the palette id).
  - Tests first: `src/tools/render-preview.test.ts`. Test cap (D-119): about 10 cases; the list is a menu. Rendering `hello-ghost` at frame 0 twice returns identical PNG bytes and identical ASCII; frame 60 with a script differs from frame 60 without it; the PNG decodes (with the test decoder of task 4.5) to `toRgba` of the child's framebuffer at scale 1; scale 3 gives a 480 by 432 image; a negative frame, a fractional frame, and a frame above the maximum are tool errors that render nothing; a script with an error returns its line and column; a cartridge that loops forever is killed and returns a tool error; a cartridge that throws at frame N reports N.
  - Requirements: R9.1, R9.5, R9.6, R9.7.

- [x] 4.14 Add dev-server discovery and `open_playable_preview`
  - Package: `tools/retrogenie-mcp`. Files: `src/dev-server.ts` (`findDevServer`), `src/tools/open-playable-preview.ts`.
  - Tests first: `src/dev-server.test.ts` starts small fake HTTP servers on random ports: a valid ping on a port other than 5173 is found (the tool never hard-codes 5173); a server that answers with a different `app` value or invalid JSON is ignored; probes time out after 400 ms; only localhost and 127.0.0.1 are probed; `RETROGENIE_DEV_URL` is honored when it is a localhost URL and ignored with a stderr note when it is not. `open-playable-preview.test.ts`: found gives `<origin>/?cart=<slug>` and the instruction to run `Browser: Open Integrated Browser`; a slug missing from the ping list gives `slug not found by the dev server`; not found gives `pnpm --filter @retrogenie/web dev` and starts no process (a spy on `child_process` proves it).
  - Requirements: R7.4, R7.5.

- [x] 4.15 Add `verify_cartridge` as a tool, register every tool, and write the README
  - Package: `tools/retrogenie-mcp`. Files: `src/tools/verify-cartridge.ts`, `src/registry.ts` (all eight tools), `README.md` (replaces the planned-tools table with the real list and the status; the three planned tools that are not in this spec stay marked planned).
  - Tests first: `src/tools/verify-cartridge.test.ts` (the tool returns the same JSON as `verifyCartridge`; a timeout still returns a normal result and the server keeps answering the next call; `timeoutMs` outside 1000 to 120000 is a tool error). `src/server.smoke.test.ts` gains a call of `verify_cartridge` on `hello-ghost` and `render_preview` over the real stdio server. A registry test asserts that exactly the eight Dev Kit and recipe tools are registered.
  - Requirements: R6.1, R6.2, R8.1, R8.10.

- [x] 4.16 Add the save hook (spike first)
  - Goal: verify a cartridge on save without an agent turn where Kiro allows it (design "Hook and headless run").
  - Files: `.kiro/hooks/verify-cartridge-on-save.json` and, if the spike requires it, `docs/kiro/experiments/hook-types.md`.
  - Step 1 (spike): find out whether Kiro hooks support a shell-command action, a saved-path substitution, and a manual or user-triggered trigger. Record what was found, with the source, in the task notes and in `BUILD_LOG.md`.
  - Step 2: build the first option that works, in this order: (a) a shell-command hook on `PostFileSave` that runs `pnpm verify:cartridge` (with the saved path if substituted, otherwise `--changed`); (b) a manually triggered hook with the same command; (c) the agent hook, with a `description` that states the cost of one agent turn per save.
  - Tests first: `tests/verify-hook.test.ts` parses the hook file and asserts: valid JSON in the shape the repo's other hooks use; the matcher matches `cartridges/hello-ghost/game.ts` and `cartridges\hello-ghost\game.ts` and does not match `cartridges/lint-fixtures/x.ts`, `packages/devkit/src/index.ts`, or `apps/web/src/main.tsx`; the action never names an MCP tool; the prompt or command contains no file-editing instruction; the agent variant has the cost note.
  - Requirements: R10.1, R10.2, R10.3.

- [x] 4.17 [HUMAN] Run one headless Kiro CLI verify and record it
  - Run the Kiro CLI headless with a prompt that asks it to run `pnpm verify:cartridge hello-ghost`. Save the exact command, its flags, and its output in `docs/kiro/experiments/headless-verify.md`. If the CLI cannot start, write the cause in `BUILD_LOG.md` (R10.5). `screenshot needed: the terminal with the command and the passing table`.

- [x] 4.18 [HUMAN] Check that Kiro starts the server and lists the eight tools (no model review, D-119)
  - Confirm the server starts from `.kiro/settings/mcp.json` in Kiro and that Kiro lists the eight tools. Record it in the phase D `BUILD_LOG.md` entry with `screenshot needed: the MCP panel listing retrogenie-mcp and its tools`. The two-model review of phase D is folded into task 6.9.

### 5. Phase E: the Power

- [x] 5.1 [HUMAN] Spike: read the Powers docs and test a local-path install
  - Open kiro.dev/docs/powers (updated 2026-11-12). Write into `docs/kiro/experiments/power-install.md`: the real `plugin.json` key names (name, description, activation keywords, skills folder, MCP file), whether Kiro copies or references a folder installed from a local path (look for a copy under the Kiro user folder), the working directory of a server started from the Power's `mcp.json`, and whether a second server with the same tool names as a workspace entry conflicts. These facts decide task 5.2 and the fallback in `design.md` (relative path versus `RETROGENIE_ROOT`).

- [x] 5.2 Write the Power files, with the manifest, sync, and secrets tests
  - Package: `powers/retrogenie-dev-kit`. Files: `plugin.json` (name `retrogenie-dev-kit`, description, version, activation keywords from the design, with the key names found in task 5.1), `mcp.json` (one server, `retrogenie-devkit`, command `node`, args `tools/retrogenie-mcp/bin/retrogenie-mcp.mjs`, or the `RETROGENIE_ROOT` fallback found in 5.1), `README.md` (the first paragraph says the Power works only inside a RetroGenie checkout, then local-path install steps and the rules), `skills/create-game/SKILL.md`, `skills/playtest-and-polish/SKILL.md`, and `skills/sprite-artist/` (a byte copy of `.kiro/skills/sprite-artist`).
  - Test cap (D-119): about 10 cases across the three files; the lists below are a menu.
  - Tests first:
    - `tests/power-manifest.test.ts`: `plugin.json` and `mcp.json` parse; the required keys exist; at least one activation keyword; every skill folder named exists and has a `SKILL.md` with front matter `name` and `description`; `mcp.json` has no absolute path and its relative path points at an existing file.
    - `tests/power-sync.test.ts`: the file set and the bytes under `powers/retrogenie-dev-kit/skills/sprite-artist/` equal `.kiro/skills/sprite-artist/` exactly; the test names the first differing file.
    - `tests/power-content.test.ts`: no `/home/`, `/Users/`, `C:\`, or `http://`/`https://` in the Power files (one docs link in the README is allowed by an explicit allow-list entry); the `create-game` skill names `scaffold_cartridge`, `verify_cartridge`, `open_playable_preview`, `defineCartridge`, and the rule that code cartridges never go into a `#c=` link or QR code; the `playtest-and-polish` skill names `render_preview` and each Bug_Class; both skills state the determinism rules; the README's first paragraph contains the words "only inside a RetroGenie checkout".
  - Requirements: R11.1 to R11.8.

- [x] 5.3 [HUMAN] Install the Power from its local path and prove it activates
  - In Kiro, install from `powers/retrogenie-dev-kit`, open a new chat, type a prompt that contains an activation keyword, and check that the Power activates and its tools are listed. Record the result in `BUILD_LOG.md` with `screenshot needed: the Powers panel with the Dev Kit installed, and the chat where it activates`, and record whether the install copied or referenced the folder.

- [ ]* 5.4 [HUMAN] [DEFERRED] Phase E review (cut, D-119)
  - Folded into task 6.9. The three Power tests of task 5.2 are the standing guard.

### 6. Phase F: showcase proof

- [x] 6.1 Add the cartridge health test with a growing showcase list
  - Files: `tests/cartridge-health.test.ts`.
  - Tests first: the test calls `verifyCartridge(slug, { static: false })` for every folder in `cartridges/` and asserts `ok`; it asserts that the folders under `cartridges/` (excluding `lint-fixtures`) equal `EXPECTED_CARTRIDGES`, a list that starts as `["hello-ghost"]`; for each slug in `SHOWCASE` (starts empty) it asserts the `README.md` has the heading `## Beyond the Arcade engine` and the art and text pass the original-content check by name list (no Nintendo names). Each build task below adds its slug to both lists, so the test fails until the cartridge exists.
  - Requirements: R12.2, R12.3, R12.7.

- [x] 6.2 [HUMAN] Prepare the fresh-session setup
  - In `.kiro/settings/mcp.json`, set the `retrogenie-mcp` entry to `"disabled": true` so the tools can come only from the installed Power. Confirm in a new chat that the Dev Kit tools are listed through the Power. Record the setup in `BUILD_LOG.md`.

- [x] 6.3 [HUMAN] Build `moon-drifter` in a fresh session with only the Power, and play it (first showcase)
  - Rotate and thrust with inertia and screen wrap, using the fixed-point trig table from the console. The human gives one short game idea. Kiro builds it through `scaffold_cartridge`, tests first, `verify_cartridge` after each change, and `open_playable_preview`. Record every fix loop in `BUILD_LOG.md` as a table: attempt, failing check, Bug_Class, the change, the next result. The cartridge ends with a passing `verify_cartridge`, a `README.md` with `## Beyond the Arcade engine`, original names, art, and sound, and its slug added to `EXPECTED_CARTRIDGES` and `SHOWCASE` in `tests/cartridge-health.test.ts`.
  - Playtest (merged from the old 6.6 to 6.8, D-119): the human plays it to the end in the integrated browser, records the result and `screenshot needed: moon-drifter in play` in `BUILD_LOG.md`, and checks names, art, and sound against `art-style.md` and for Nintendo lookalikes (R12.6).
  - Requirements: R12.1 to R12.6.

- [ ]* 6.4 [HUMAN] Build `crypt-shove` in a fresh session with only the Power, and play it (second showcase, only if credits allow)
  - Run this task only if the remaining credits are comfortably above the reserve of about 400 (D-119). Otherwise leave it unticked and say so in the final entry.
  - A push-block puzzle on a grid, turn-based, with an undo stack in state. Same process, log, ending, and playtest as task 6.3, with `screenshot needed: crypt-shove in play`.
  - Requirements: R12.1 to R12.6.

- [ ]* 6.5 [HUMAN] [DEFERRED] Build `ferryman-talk` (cut, D-119)
  - A branching conversation with an inventory, using the window helper. Row in `docs/deferred.md`.

- [ ]* 6.6 [HUMAN] [DEFERRED] Playtest `crypt-shove` (merged into 6.4, D-119)
  - No separate step.

- [ ]* 6.7 [HUMAN] [DEFERRED] Playtest `moon-drifter` (merged into 6.3, D-119)
  - No separate step.
  - Requirements: R12.5, R12.6.

- [ ]* 6.8 [HUMAN] [DEFERRED] Playtest `ferryman-talk` (cut with 6.5, D-119)
  - No separate step.

- [ ] 6.9 [HUMAN] Restore the workspace setting and run the one combined final review (D-119)
  - Set the `retrogenie-mcp` entry in `.kiro/settings/mcp.json` back to `"disabled": false`.
  - Cheap gates first, covering the cut phase reviews: the whole suite, `pnpm typecheck`, and `pnpm lint` are green; `git diff --stat <commit before task 1.1> -- packages/console` is empty (R1.6); the whole `apps/web` suite is green and `game-host.test.ts` is unedited (R4.8); `git diff <commit before task 2.3> -- apps/web/src/game-host.ts` shows no new behavior on the phone path.
  - Then the orchestrator runs the two-model review workflow (`bundled://semantic-review-multi-model`) once, on the whole Dev Kit diff against R1 to R12 and the injection table in `design.md`, plus the showcase cartridges and the fix-loop log. The human reads the verdict.
  - Write the total credits spent for the spec (from the Kiro credit counter) in the closing `BUILD_LOG.md` entry (D-114).

### 7. Optional polish

- [ ]* 7.1 [DEFERRED] Add rewind to the cart route
  - Package: `apps/web/src/dev/`. A ring of the last 600 states, keys to step back and forward, replay forward gives the same hashes. Tests first: an example test with a toy simulation (no property), the ring bound, and that the production-bundle scan of task 3.8 still passes. Row in `docs/deferred.md` (task 0.1).
  - Requirements: R13.1, R13.4.

- [ ]* 7.2 [DEFERRED] Add palette dots to the cart route
  - Package: `apps/web/src/dev/`. A dev-only overlay with the four shade indices as dots in the cartridge palette and the pixel count per shade. Tests first: a pure function for the counts, and the production-bundle scan.
  - Requirements: R13.2, R13.4.

- [ ]* 7.3 [DEFERRED] Add the standalone HTML export
  - Package: `tools/retrogenie-mcp`. A command `export_html` (CLI and tool) that bundles one cartridge with a minimal runtime into one self-contained HTML file that runs offline. It never produces a link or QR code. The bundler would be `esbuild`, a new dependency: the task starts by asking the human for approval and stops if it is not given. Tests first: the file has no external URL, runs headless to the same framebuffer as `render_preview`, and refuses a slug that does not verify.
  - Requirements: R13.3.

- [ ]* 7.4 [DEFERRED] Make the Power work outside the RetroGenie repo
  - How to do it (a published package, a bundled single file, or another layout) is this task's own design question and is not decided in this spec. The task starts with a short design note and the human's choice. Tests first: the Power installed in an empty temp project starts its server and lists the tools.
  - Requirements: R11.1 (extends).

### 8. Closing

- [ ] 8.1 Log the spec, update the write-up coverage table, and record the credits
  - Files: `docs/kiro/BUILD_LOG.md` (one entry per phase A to F if missing, titled "dev-kit phase X"; the closing entry names the total credits spent, D-119), `docs/kiro/WRITEUP.md` (the feature coverage table: Powers moves from planned to used, the custom MCP server row lists the real tools, hooks gain the save trigger, headless gains the CLI run, and the portability line from task 0.1 stays), `docs/decisions.md` (D-115 and D-116 rows get a pointer to the finished spec).
  - Tests first: a test in `tests/dev-kit-docs.test.ts` asserts that the coverage table no longer lists Powers or the custom MCP server as `planned`, and that every phase A to F has a BUILD_LOG entry titled "dev-kit phase X", and that the closing entry names credits spent.
  - Requirements: R14.4, R14.6.

## Notes
How to work these tasks:
- Do them in order. Each task ends with a check you can run. No separate checkpoint tasks: every task's verification line is its checkpoint, and the batch pipeline stops on the first failure.
- Tests run once, headless in Node, never in watch mode. Commands that take more than 3 seconds go through background processes (`shell-command-usage.md`).
- Commit after each task with Conventional Commits, for example `feat(devkit): add frozen-state step`, and put `Spec: dev-kit, task N.M` in the commit body.
- The four `pnpm install` stops are tasks 1.2, 2.2, 3.2, and 4.2. Agents never install packages.
- `[HUMAN]` tasks (installs, the browser check, the headless CLI run, the Power install, the MCP panel check, the showcase builds with their playtests, and the final review) are skipped by every batch. A batch that reaches one stops and reports it.
- `[DEFERRED]` tasks 7.1 to 7.4, the cut phase reviews (1.10, 2.4, 3.11, 5.4), 3.10, and the cut showcase tasks (6.5 to 6.8) are optional (`- [ ]*`) and skipped unless the human says "include deferred". Their rows are in `docs/deferred.md`. Task 6.4 (`crypt-shove`) is optional and conditional on credits (D-119).
- Routing (`model-routing.md`, D-114, D-119): Sonnet 5.5 writes every test and Haiku 5.5 implements, two attempts each. Tasks 2.3 and 3.7 say `Implementer: Sonnet 5.5`, so they use the `-sonnet-impl` workflows. Tasks marked `Single agent` (1.1, 2.1, 3.1, 4.1) run as one agent (Path S).
- Logging (D-119): one `BUILD_LOG.md` entry per phase, plus the exceptions in "Credit trim" above. The one-row-per-task log in `spec-task-runs.md` stays.
- The property tasks are 2.3 (DK-P1), 4.5 (DK-P3), and 4.10 (DK-P2). A property task is done when its property passes. If it finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
- Never edited by agents: `packages/console`, `.kiro/steering/console-spec.md`, `.kiro/steering/ai-edit-rules.md`, `packages/schema`, `packages/engines`, `packages/cartridge`, `packages/genie`, and `templates/`. A task that needs a change outside the files it names stops and asks.
## Task Dependency Graph
All tasks run one after another in file order, because most of them depend on the one before and several share files (`biome.json` in 3.3 and 3.4, `tests/cartridge-health.test.ts`, `docs/kiro/BUILD_LOG.md`). Key edges: tasks 1.3 to 1.9 need the install of 1.2, and 1.9 needs the parser of 1.8. Task 2.3 needs the install of 2.2 and the generators of 1.9. Task 3.5 needs the workspace of 3.2 and the helpers of 1.3 to 1.8. Task 3.7 needs the host of 2.3, the cartridge of 3.5, and the plugin of 3.6. Tasks 3.8 and 3.9 need 3.7. Tasks 4.3 to 4.15 need the install of 4.2. Task 4.6 needs the PNG encoder of 4.5, and 4.9 needs the static checks of 4.7 and the execution engine of 4.8. Task 4.10 needs 4.9, 4.13 needs 4.5 and 4.8, and 4.15, 4.16, and 4.17 need 4.9. Task 5.2 needs the spike of 5.1 and the tools of 4.15. Task 6.1 needs 4.9, 6.2 needs the install of 5.3, and 6.3 and 6.4 need 6.1 and 6.2 (6.4 also needs 6.3 and the credit check). Task 6.9 needs 6.3. Tasks 7.1 and 7.2 need 3.7, 7.3 needs 4.9, and 7.4 needs 5.2. Task 8.1 needs everything.
```json
{
  "waves": [
    {"id": 0, "tasks": ["0.1"]},
    {"id": 1, "tasks": ["1.1"]},
    {"id": 2, "tasks": ["1.2"]},
    {"id": 3, "tasks": ["1.3"]},
    {"id": 4, "tasks": ["1.4"]},
    {"id": 5, "tasks": ["1.5"]},
    {"id": 6, "tasks": ["1.6"]},
    {"id": 7, "tasks": ["1.7"]},
    {"id": 8, "tasks": ["1.8"]},
    {"id": 9, "tasks": ["1.9"]},
    {"id": 10, "tasks": ["1.10"]},
    {"id": 11, "tasks": ["2.1"]},
    {"id": 12, "tasks": ["2.2"]},
    {"id": 13, "tasks": ["2.3"]},
    {"id": 14, "tasks": ["2.4"]},
    {"id": 15, "tasks": ["3.1"]},
    {"id": 16, "tasks": ["3.2"]},
    {"id": 17, "tasks": ["3.3"]},
    {"id": 18, "tasks": ["3.4"]},
    {"id": 19, "tasks": ["3.5"]},
    {"id": 20, "tasks": ["3.6"]},
    {"id": 21, "tasks": ["3.7"]},
    {"id": 22, "tasks": ["3.8"]},
    {"id": 23, "tasks": ["3.9"]},
    {"id": 24, "tasks": ["3.10"]},
    {"id": 25, "tasks": ["3.11"]},
    {"id": 26, "tasks": ["4.1"]},
    {"id": 27, "tasks": ["4.2"]},
    {"id": 28, "tasks": ["4.3"]},
    {"id": 29, "tasks": ["4.4"]},
    {"id": 30, "tasks": ["4.5"]},
    {"id": 31, "tasks": ["4.6"]},
    {"id": 32, "tasks": ["4.7"]},
    {"id": 33, "tasks": ["4.8"]},
    {"id": 34, "tasks": ["4.9"]},
    {"id": 35, "tasks": ["4.10"]},
    {"id": 36, "tasks": ["4.11"]},
    {"id": 37, "tasks": ["4.12"]},
    {"id": 38, "tasks": ["4.13"]},
    {"id": 39, "tasks": ["4.14"]},
    {"id": 40, "tasks": ["4.15"]},
    {"id": 41, "tasks": ["4.16"]},
    {"id": 42, "tasks": ["4.17"]},
    {"id": 43, "tasks": ["4.18"]},
    {"id": 44, "tasks": ["5.1"]},
    {"id": 45, "tasks": ["5.2"]},
    {"id": 46, "tasks": ["5.3"]},
    {"id": 47, "tasks": ["5.4"]},
    {"id": 48, "tasks": ["6.1"]},
    {"id": 49, "tasks": ["6.2"]},
    {"id": 50, "tasks": ["6.3"]},
    {"id": 51, "tasks": ["6.4"]},
    {"id": 52, "tasks": ["6.5"]},
    {"id": 53, "tasks": ["6.6"]},
    {"id": 54, "tasks": ["6.7"]},
    {"id": 55, "tasks": ["6.8"]},
    {"id": 56, "tasks": ["6.9"]},
    {"id": 57, "tasks": ["7.1"]},
    {"id": 58, "tasks": ["7.2"]},
    {"id": 59, "tasks": ["7.3"]},
    {"id": 60, "tasks": ["7.4"]},
    {"id": 61, "tasks": ["8.1"]}
  ]
}
```

## Requirement coverage

| Requirement | Tasks |
|---|---|
| R1 | 3.4, 3.7, 3.8 |
| R2 | 1.1, 1.3, 1.4, 3.3, 4.10 |
| R3 | 1.5 to 1.8 |
| R4 | 2.3, 3.7 |
| R5 | 3.1, 3.3, 3.5, 3.6, 3.7, 3.8 |
| R6 | 4.1, 4.3, 4.4, 4.6, 4.15 |
| R7 | 4.3, 4.11, 4.12, 4.14 |
| R8 | 4.7 to 4.10, 4.15 |
| R9 | 4.5, 4.6, 4.13 |
| R10 | 4.9, 4.16, 4.17 |
| R11 | 5.1 to 5.3, 7.4 |
| R12 | 6.1 to 6.8 |
| R13 | 7.1 to 7.3 |
| R14 | 0.1, 2.1, every phase review, 8.1 |
