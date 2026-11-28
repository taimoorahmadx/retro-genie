# Design Document

## Overview

The Dev Kit is a separate developer tier (D-115). A developer, working with Kiro, writes a **code cartridge**: a TypeScript module in `cartridges/<slug>/` that exports a `Simulation<S>` from `@retrogenie/console` plus an `initial(seed)` state factory. The kids' phone app, its genie, and `packages/console` do not change.

Seven pieces make the tier (phases A to G of the requirements):

| Phase | Piece | Where |
|---|---|---|
| A | Authoring helpers and the frozen-state guard | new `packages/devkit` (depends on `console` only) |
| B | One host for every `Simulation<S>`, and the Arcade games moved onto it | `apps/web/src/sim-host.ts`, `game-host.ts` |
| C | Cartridge workspace, `hello-ghost`, dev-only `?cart=` route, lint coverage | `cartridges/`, `apps/web/src/dev/`, `biome.json` |
| D | MCP server, Verify_Core, Verify_CLI, hook, headless run | `tools/retrogenie-mcp/`, `.kiro/hooks/` |
| E | The Power | `powers/retrogenie-dev-kit/` |
| F | Showcase cartridges built through the installed Power | `cartridges/<three games>` |
| G | Optional polish: rewind, palette dots, standalone HTML export | `apps/web/src/dev/`, `tools/retrogenie-mcp/` |

Three ideas carry the design.

1. **Tier isolation is enforced four times, not once.** A code cartridge can reach the production bundle only by passing a `import.meta.env.DEV` guard, a Biome import restriction, a build-output test, and the fact that the only file that names `cartridges/` sits behind a dev-only plugin. Each layer is a separate failure of a different mechanism (section "Tier isolation").
2. **Verification is layered because no single check catches every bug.** `checkSimulationContract` sees only what the game's own `hash` covers, and Biome sees only the spellings it matches. The Verify_Core adds a state-write guard (snapshot compare), runtime guards on the clock, random, and float-math globals, a render-replay compare, and a typed-array-aware random-log run. What none of them catch is listed as known gaps and pinned by tests (section "DK-P2").
3. **One core, many entry points.** A single `verifyCartridge` function runs in an isolated child process. The Verify_CLI, the MCP tool, the save hook, the headless Kiro run, and the repo health test all call it. A hung cartridge is killed, not waited for.

**Stack (locked on approval):** TypeScript strict, pnpm workspaces, Vitest, fast-check 4.10.2, Biome, Vite 8 and React 19 (already in `apps/web`), `zod` 4.6.7, `@modelcontextprotocol/sdk` 1.32.2, `tsx` 4.23.15, and Node's built-in `zlib` for PNG. The dependency approvals are D-117 and D-118. No other library is added.

## Decisions (all five answered by the human on 2026-11-28, recorded as D-118)

The table keeps the options and the reasons. The "Decided" column is the human's answer. Every decision sits behind one file, so a later change touches that file only.

| # | Decision | Options | Decided, and why | What changes if it is reversed |
|---|---|---|---|---|
| OD-1 | How `retrogenie-mcp` speaks MCP | (a) official `@modelcontextprotocol/sdk` 1.32.2 (the current stable version on npm, exact pin). (b) hand-written JSON-RPC over readline, like `tools/sprite-smith-mcp/index.mjs`. | **(a), decided.** `tech-conventions.md` lists the official SDK as the proposed stack. It handles protocol version negotiation, `ping`, `tools/list`, and error codes, and the Zod 4 `toJSONSchema` output plugs straight into it. (b) is about 150 lines and has no new dependency, but we then own protocol conformance. | Only `src/server.ts` (the stdio adapter) is rewritten. Tools are plain `{ name, description, input: ZodObject, run }` records and never import the SDK. |
| OD-2 | How TypeScript cartridges are loaded in the child process and by the CLI | (a) `tsx` 4.23.15, exact pin, the version `tools/embed-library`, `tools/import-sprites`, and `tests` already use. (b) `esbuild` bundle to a temp file, then `import()`. (c) Node 22 native type stripping. | **(a), decided.** (c) does not work: the workspace packages import without file extensions (`./audio/channel-state`), which native type stripping rejects. (b) adds a bundling step and loses source-mapped stack lines that the guards report. | Only `src/verify/load.ts` and the launcher change. |
| OD-3 | PNG encoding in `render_preview` | (a) Node built-in `zlib` (`deflateSync`, `crc32`) and about 40 lines of chunk writing. (b) `fflate` (already in `packages/cartridge`). (c) a PNG library. | **(a), decided.** No new dependency. Checked on the local Node v22.23.1: `zlib.crc32` is a function. The test decodes with its own small decoder (inflate plus the five PNG filters), so it does not trust the encoder. | Only `src/png.ts` changes. |
| OD-4 | Which showcase games phase F builds | (a) three: a push-block puzzle with undo (turn-based grid logic), a rotate-and-thrust drifter with wrap-around (fixed-point trig table), a branching dialogue adventure (window helper, inventory). (b) two. (c) different games. | **(a), decided.** Each uses a mechanic the Arcade engine cannot express (R12.3), and each exercises a different Devkit helper. Names, art, and sound are original and spooky-cute. Slugs: `crypt-shove`, `moon-drifter`, `ferryman-talk`. | Only phase F tasks change. |
| OD-5 | Dev dependencies on versions already in the repo | `fast-check` 4.10.2 and `@types/node` 26.6.6, exact pins, added as dev dependencies of `packages/devkit` and `apps/web` and as dependencies of `tools/retrogenie-mcp`. The Verify_Core runs fast-check at runtime. | **Approved.** Same versions `packages/console` and `tests` already pin. `packages/devkit` follows the `console` pattern (optional peer plus dev dependency). `apps/web` gains `fast-check` as a dev dependency because the DK-P1 test lives there and `apps/web/package.json` has none today. | Without fast-check in the tool, the random-log check would need a hand-written generator and shrinker, which breaks R8.6. |

Also approved: a single `cartridges` pnpm workspace member (not a dependency). The human runs `pnpm install` after each manifest change, and every task that changes a manifest stops for that step (see `tasks.md`). The `@modelcontextprotocol/sdk` 1.32.2 release accepts Zod 4 schemas; the first MCP task confirms this against the installed copy.

## Architecture

### Layout and dependency rules

The layout and edges are already recorded in `tech-conventions.md`. This design adds no package, only fills them in.

```mermaid
flowchart TD
    subgraph dkApps["Apps and tools"]
        dkWeb["apps/web"]
        dkMcp["tools/retrogenie-mcp"]
    end
    subgraph dkPkgs["Packages"]
        dkDevkit["devkit"]
        dkEngines["engines"]
        dkSchema["schema"]
        dkConsole["console, frozen"]
    end
    dkCarts[("cartridges/ code cartridges")]
    dkPower[("powers/retrogenie-dev-kit")]
    dkDevkit --> dkConsole
    dkEngines --> dkConsole
    dkEngines --> dkSchema
    dkCarts -->|"import"| dkConsole
    dkCarts -->|"import"| dkDevkit
    dkWeb -.->|"dev server only, dynamic import"| dkCarts
    dkWeb -.-> dkEngines
    dkMcp -.->|"child process, by slug"| dkCarts
    dkMcp -.-> dkDevkit
    dkMcp -.-> dkEngines
    dkMcp -.-> dkSchema
    dkPower -.->|"mcp.json starts"| dkMcp
```

Rules this design adds on top of `tech-conventions.md`:
- `apps/web` imports `@retrogenie/devkit` and `cartridges/` only from `apps/web/src/dev/**` and only as types or inside the dev-only dynamic import (enforced by Biome, section "Tier isolation"). The phone code in `apps/web/src/` imports neither.
- The Verify_Core, the Preview_Tool, and the MCP tools live in `tools/retrogenie-mcp/` (tools may import any package). `packages/devkit` holds only code a cartridge may call at runtime. Verification code is not in `devkit` because it needs Node (child processes, files, `tsc`, Biome), and `devkit` must run in the browser too.
- `packages/devkit` has no Node API and no DOM API (it runs in the browser dev route and in Node).

### Changes to `docs/architecture.md` and the README

`spec-conventions.md` says a different shape needs the architecture doc and the README diagram copies updated in the same change. The shape changes in three places, so the first task of this spec updates them:
1. Section 5 diagram (and its README copy): add the `devkit` node with an edge to `console`, the `cartridges/` store, and dotted edges from `tools/retrogenie-mcp` and the dev server. Why: the diagram currently shows nine package edges and no `devkit`, and the new package needs a place before anything imports it.
2. Section 5 package table and the Component Inventory in section 6: one row for `devkit`, one for the generic Sim host (replacing the "Game host loop" description, which is arcade only today).
3. Section 18 (dev-time architecture): the MCP server also runs code cartridges in an isolated child process, and a Power sits beside the MCP server.

Nothing in sections 8 to 16 (game model, genie, cartridges, share, security) changes. Section 16 gains one sentence: code cartridges are not cartridges in the sense of section 11 and never enter the share path.

## Tier isolation (requirement 1)

Four independent layers, so that one broken mechanism does not ship code:

| Layer | Mechanism | Fails how |
|---|---|---|
| L1 Source | `apps/web/src/main.tsx` loads the route inside `if (import.meta.env.DEV)`. Vite replaces the constant with `false` in a production build, so the dynamic import and everything behind it is dead code and is not emitted. | A refactor that removes the guard. |
| L2 Static | A Biome override on `apps/web/src/**` (except `apps/web/src/dev/**` and `main.tsx`) uses `noRestrictedImports` to ban `@retrogenie/devkit`, any path containing `cartridges/`, and `./dev/*`. Test files (`apps/web/src/**/*.test.ts` and `*.test.tsx`, including `*.prop.test.ts`) are exempt from the `@retrogenie/devkit` ban, because they never reach the bundle (the DK-P1 test imports `@retrogenie/devkit/testing`); L4 still guards the real output. | Lint fails in `pnpm lint`. |
| L3 Plugin | The glob over `cartridges/` is created by a Vite plugin `devCartridgesPlugin` with `apply: "serve"`. It serves a virtual module `virtual:retrogenie-cartridges`, and the same plugin adds the ping endpoint of "Dev server discovery". In a production build the plugin does not exist, so the virtual module cannot resolve. | A production build that reaches the dev route fails to resolve instead of bundling. |
| L4 Test | `apps/web/src/dev/prod-bundle.test.ts` runs `vite build` into a temp directory (with `VITE_PLAYTEST_BUILD=1`, as the `build` script does) and scans every emitted file for markers. | The test goes red. This is the proof the human asked for. |

Marker strings the test searches for in the build output: the devkit marker constant `CODE_CARTRIDGE_KIND` (`"retrogenie.code_cartridge.v1"`, set by `defineCartridge`), the substring `cartridges/`, the virtual module id, the string `hello-ghost`, and `cart-route`. The test also asserts the scan itself works by scanning a second, deliberately leaky build once (`VITE_DK_LEAK_TEST=1`, a test-only env var read by a tiny test Vite config, never by the app) and expecting a hit. A scan that cannot fail proves nothing.

Other checks of requirement 1:
- **R1.3 share path.** `packages/cartridge`'s `encodeCartridge` accepts the schema `ValidRecipe`, so a `Simulation` cannot type-check into it. A test (`tests/dev-kit-isolation.test.ts`) also calls `encodeCartridge` and `toShareText` with a Code_Cartridge object and expects a rejection (an exception or a `Result` error, whichever the function does today).
- **R1.4 steering.** The same test reads `console-spec.md` and `ai-edit-rules.md` and fails when either contains `Dev Kit`, `devkit`, `code cartridge`, `retrogenie-mcp`, `Power`, or `cartridges/`.
- **R1.5 and R1.7 import graph.** The same test walks the `import` and `export ... from` specifiers of `packages/{console,schema,engines,cartridge,genie}/src/**` and `apps/api/src/**` and fails on `@retrogenie/devkit`, `cartridges/`, or `retrogenie-mcp`. A static scan is enough here: the rule is about specifiers, and dynamic specifiers are banned by Biome elsewhere.
- **R1.6 frozen console.** The task list checks `git diff --stat main -- packages/console` is empty at the end of each phase. A test cannot guard this, so the two-model phase review does.

## A. `packages/devkit`

Layout:
```
packages/devkit/
  package.json            name @retrogenie/devkit, exports "." and "./testing", deps: @retrogenie/console (workspace:*)
  tsconfig.json           like packages/engines (no node types)
  src/index.ts            named re-exports only (as in console)
  src/cartridge.ts        CodeCartridge type, defineCartridge, isCodeCartridge, CODE_CARTRIDGE_KIND
  src/frozen-step.ts      frozenStep, StateMutationError, snapshotState, diffState
  src/sprite.ts           gridToTile, TileBankBuilder
  src/window.ts           windowTileGrids, drawWindow, pageText, drawDialogue
  src/assets.ts           library loader
  src/script.ts           parseScript, scriptToLog, runScript
  src/testing/index.ts    arbInputLog, arbScript (fast-check generators)
```
The package contains no file system, `process`, `window`, or `document`. `packages/devkit/src/**` is under the determinism override (R5.8).

### Code cartridge shape

```ts
export const CODE_CARTRIDGE_KIND = "retrogenie.code_cartridge.v1";
export interface CodeCartridge<S> {
  readonly kind: typeof CODE_CARTRIDGE_KIND;
  readonly title: string;           // up to titleLengthMax characters, text only
  readonly paletteId: string;       // an id from PALETTES in @retrogenie/console
  readonly simulation: Simulation<S>;
  // Pure. The same seed gives equal states. Called by the host, by verify, and by the preview.
  readonly initial: (seed: number) => S;
}
export function defineCartridge<S>(c: Omit<CodeCartridge<S>, "kind">): CodeCartridge<S>;
export function isCodeCartridge(x: unknown): x is CodeCartridge<unknown>; // shape check, never evaluates anything
```
A cartridge's `index.ts` has the named export `cartridge`. Named exports only (house style). `S` must be a plain data value: plain objects, arrays, numbers, strings, booleans, typed arrays, `Map`, and `Set`. Class instances, functions, and `Date` in `S` are unsupported and rejected by `snapshotState` with `UnsupportedStateError` and the path. The Verify_Core reports it as a failed `frozen_step` check with `bugClass: null` and the hint "keep state as plain data".

The console has no init function (`Simulation<S>` is `step`, `render`, `hash`), so `initial` is part of the cartridge, not of the simulation. This keeps `packages/console` frozen.

### Frozen_Step (requirement 2)

**Method (decided): snapshot compare, no freezing.** `Object.freeze` throws on a non-empty typed array (the Arcade `GameState.flags` is a `Uint8Array`), does not cover `Map` and `Set` contents, and cannot name the path of a write. So the guard does not freeze anything:

1. `snapshotState(state)` deep-clones the state into a plain tree. It accepts only: primitives (`number`, `string`, `boolean`, `bigint`, `null`, `undefined`), plain objects (prototype `Object.prototype` or `null`, copied by own enumerable string keys in key order), arrays (by index), typed arrays (by `slice()`), `Map` (by an entry array), and `Set` (by a value array). A visited map keyed by object identity records shared references and cycles, so the clone has the same aliasing as the original. Anything else throws `UnsupportedStateError` with the path: class instances (any other prototype), functions, symbol values, `WeakMap`, `WeakSet`, and `Date`. A class instance is rejected, not copied, because its private fields and getters cannot be compared, so the guard would pass writes it cannot see.
2. `frozenStep(sim)` returns a `Simulation<S>` whose `step(state, buttons)` takes a snapshot, calls `sim.step`, then calls `diffState(snapshot, state)`. The first difference throws `StateMutationError { path, before, after }`, for example `state.entities[3].x` or `state.flags[2]`. `before` and `after` are short strings (up to 40 characters).
3. `render` and `hash` are passed through unchanged.

Why not freezing plus snapshot for the rest: freezing would throw at the write site (a good stack), but the error message names the property and not the path, and freezing mutates the caller's state (R2.5). A snapshot never touches the caller's value, so R2.5 holds by construction. The cost is one deep clone per frame. The Arcade state has a few hundred values, so a 600-frame run adds well under a second. A write that is undone inside the same `step` is not detected, and it cannot affect any caller, so that is accepted.

`diffState` compares with `Object.is` (so `NaN` equals `NaN`, and `-0` differs from `0`), compares own-key sets, array lengths, typed array lengths and elements, and `Map` and `Set` by entry order (insertion order is part of the state because iteration order is observable).

**Error handling.** `StateMutationError` and `UnsupportedStateError` extend `Error`, carry `path`, and are exported. The unit tests cover each accepted kind, each rejected kind (a class instance, a function, a `Date`, a `WeakMap`, with its path), and an object with a `null` prototype. The wrapper does not catch errors thrown by the wrapped `step` itself; they propagate unchanged. The wrapper never changes the return value of `step`.

### Sprites (R3.1, R3.2)

`gridToTile(grid: readonly string[]): Result<Uint8Array, GridError>` accepts 8 strings of 8 characters `"0"` to `"3"` (the format of `assets/library`), and returns the 16 packed bytes through `packTile`. `GridError { row, col, reason }` names the first bad cell, or `row: -1` for a wrong row count. `TileBankBuilder` collects tiles, de-duplicates identical tiles, returns the index of each, and `build()` returns the bank bytes; adding past the tile bank limit (named `tileBankMax` in `LIMITS`) returns an error and does not add. Multi-tile sprites use `metaSprite` from the console as it is.

### Window and dialogue (R3.3, R3.4)

The console draws text only through HUD cells (`withHudText`, `hudGlyph`, `hudTile`) on a 20 × 18 grid. The helper works on that grid, so it needs no new console feature:
- `windowTileGrids`: 9 pixel grids (corners, edges, fill) that a cartridge adds to its tile bank. `drawWindow(hud, rect, tileBase)` returns a copy of the HUD array with the frame drawn through `hudTile(tileBase + i)`, clipped to the screen.
- `pageText(text, cols, rows): readonly (readonly string[])[]` wraps on spaces (a word longer than `cols` is split) and splits into pages of `rows` lines. It is a pure function of its arguments, so paging depends on a state value (`page` index) and never on time.
- `drawDialogue(hud, rect, tileBase, text, page)` composes the two. Text that the font cannot show falls back to the console fallback glyph (the console already does this); the helper does not filter it.

### Asset loader (R3.5, R3.6)

The loader is pure. The cartridge imports library JSON with a static JSON import (`import heroes from "../../assets/library/sprites/heroes.json"`), which works in Vite and in `tsx`. The loader takes that parsed value:

```ts
loadSprite(libraryJson: unknown, id: string): Result<{ frames: readonly (readonly string[])[]; size: 8 | 16; tags: readonly string[] }, AssetError>
loadTileset(libraryJson: unknown, id: string): Result<{ tiles: readonly NamedTile[] }, AssetError>
loadSfx(libraryJson: unknown, id: string): Result<Sfx, AssetError>        // console Sfx
loadMusic(libraryJson: unknown, id: string): Result<MusicPattern, AssetError>
listAssets(libraryJson: unknown, filter?: { tag?: string; kind?: string }): readonly AssetSummary[]
```
Each function checks the shape it needs by hand (no Zod: `devkit` depends on `console` only) and returns `AssetError { code: "not_found" | "bad_shape", detail, suggestions: string[] }`. `suggestions` holds up to 5 closest ids by edit distance (a small pure function in the package). The format is the one that `packages/genie/src/library-build.ts` already reads; the loader does not duplicate that package's validation of tags.

### Scripted input (R3.7, R3.8)

Grammar, one statement per line or separated by `;`:
```
hold <buttons> <frames>     # buttons joined with +, for example: hold right+a 30
press <buttons>             # held for exactly 1 frame
wait <frames>               # no buttons
```
Button names are the lower-case names of `BUTTON_ORDER`. `start` is rejected with an error, because the host strips Start before any game sees it (D-41, `toSimMask`). Frame counts are integers from 1 to 36,000. `parseScript(text): Result<readonly ScriptStep[], ScriptError>` returns the line and column of the first error. `scriptToLog(steps): Uint8Array` builds the mask per frame. `runScript(sim, initial, text)` parses and calls `runFrames` from the console with `checkpointEvery: 1`. All three are pure, so the same script, seed, and initial state give the same hashes (R3.8).

## B. Generic host (requirement 4)

`apps/web/src/sim-host.ts`:
```ts
export interface SimHost<S> {
  readonly framebuffer: Framebuffer;
  readonly state: () => S;
  advance(elapsedMs: number, sampleInput: () => number, onAudio?: (events: readonly AudioEvent[]) => void): number;
  render(): Framebuffer;
}
export function createSimHost<S>(sim: Simulation<S>, initial: S): SimHost<S>;
```
The body is the current `createGameHost` loop with `stepGame` replaced by `sim.step` and `renderGame` by `sim.render`: the same fixed 60 Hz accumulator, the same `FRAME_MS`, the same `MAX_STEPS_PER_ADVANCE` cap and stall drop, the same one `sampleInput()` call per step, passed through `toSimMask`. `FRAME_MS` and `MAX_STEPS_PER_ADVANCE` move to `sim-host.ts` and `game-host.ts` re-exports them, so existing imports keep working.

`game-host.ts` becomes:
```ts
export type GameHost = SimHost<GameState>;
export function createGameHost(recipe: ValidRecipe, seed: number): GameHost {
  return createSimHost(simulation, createGame(recipe, seed));   // simulation from @retrogenie/engines
}
```
`engines.simulation` is `{ step: stepGame, render: renderGame, hash: hashGameState }`, so the step function is the same function as before. `display.tsx`, `app.tsx`, and `cartridge-rack.tsx` keep importing `createGameHost` and `GameHost`, and need no change. `display.tsx` reads `host.state().outcome` and `playerHealth`, which are Arcade fields, so the Cart_Route does not reuse `Display` (see C).

R4.7 (the phone app sees no change): the phone path adds no `try/catch` and no new callbacks. The only behavior difference is an extra function call per step. The existing `game-host.test.ts` stays unchanged and passes through `createGameHost`; a new `sim-host.test.ts` repeats its four cases against `createSimHost` with a toy simulation.

**R4.6 (errors on the dev route only).** `createSimHost` does not catch. `cart-route` wraps `advance` and `render` in `try/catch`; on an error it stops its animation loop, leaves the canvas as it was (the last good frame), and shows the error text in an overlay (text only, `textContent`).

**R4.4 oracle.** The reference is not the Game_Host. For a recipe, a seed, and a log, the test computes `runFrames(simulation, createGame(recipe, seed), log, { checkpointEvery: 1 })` from the console, which is a separate loop that never touches `sim-host.ts`. The Sim_Host side drives `advance` and reads `simulation.hash(host.state())` after each frame (property DK-P1, below).

## C. Cartridges workspace and the dev route (requirement 5)

### Workspace

- `pnpm-workspace.yaml` gains one entry, `cartridges` (**decided by the human on 2026-11-28, replacing the earlier approved `cartridges/*`**). `cartridges/package.json` is a single private package with `workspace:*` dependencies on `@retrogenie/console` and `@retrogenie/devkit`. Every cartridge folder below it resolves those imports by walking up to `cartridges/node_modules`, in `tsc`, `tsx`, and Vite alike. Why one package and not one per cartridge: with `cartridges/*`, each new cartridge is a new workspace member and needs a `pnpm install` by the human, so `scaffold_cartridge` and every showcase build would stop for a person. With one package, scaffolding a cartridge needs no install.
- `cartridges/tsconfig.json` extends `tsconfig.base.json` and adds `resolveJsonModule` (the base does not have it) and `include: ["./*/**/*.ts"]`. Each cartridge folder has a `tsconfig.json` that extends it, so `tsc -p cartridges/<slug>` checks one cartridge.
- Root `typecheck` script gains `--filter "./cartridges/**"`.
- Folder of one cartridge: `index.ts` (exports `cartridge`), `game.ts` (logic), `art.ts` (tiles), `game.test.ts` (unit tests, may use Node APIs), `README.md`, `tsconfig.json`.

### `hello-ghost`

A small, original game that uses the helpers: a ghost moved with the D-pad collects candles; A opens a dialogue window with a hint (window helper); the sprite art comes from the asset library through the loader (one sprite and one tileset); the score uses `hudGlyph` text. It uses only the 8 buttons, no randomness except a seeded `rngNext` kept in its state. It is the template for `scaffold_cartridge` and the first thing the Verify_Core must pass.

### Dev route

`apps/web/src/main.tsx` gains:
```ts
if (import.meta.env.DEV) {
  const slug = new URLSearchParams(window.location.search).get("cart");
  if (slug !== null) {
    const { mountCartRoute } = await import("./dev/cart-route");
    mountCartRoute(root, slug);
    return;           // the phone app never mounts on this URL
  }
}
```
(`main.tsx` is a module with top-level statements, so the dynamic import sits in an async IIFE; the design leaves the exact wrapper to the implementer.) In a production build `?cart=` is ignored: the condition is `false` and the app mounts as before (R5.6).

`apps/web/src/dev/cart-route.tsx` (not a phone file):
1. Reads the slug and an optional `?seed=` (a non-negative integer, default 1).
2. Gets the loader for `cartridges/<slug>/index.ts` from the virtual module `virtual:retrogenie-cartridges`, which the plugin builds as `import.meta.glob("/cartridges/*/index.ts")` (lazy, so only the requested slug loads).
3. Validates the loaded module with `isCodeCartridge(module.cartridge)`.
4. Builds `createSimHost(cartridge.simulation, cartridge.initial(seed))` and runs a loop like `display.tsx`'s (requestAnimationFrame, `host.advance(now - last, input.sample, synth.play)`, `toRgba` into an `ImageData` through the cartridge's palette). It reuses `createInputSource`, `Controls`, and `createAudioSynth` unchanged, so touch, keyboard, and audio work in the integrated browser as on the phone. It does not reuse `Display` (Arcade-specific outcome and health fields) and does not import the genie, shelf, or share code.
5. Start opens a small pause overlay (the host strips Start, as on the phone).
6. Hot reload: the module calls `import.meta.hot.accept()`, `import.meta.hot.dispose(...)` to stop the loop, and stores `{ root, slug, seed }` in `import.meta.hot.data` so the re-evaluated module remounts at once from `initial`. An edit in any file under `cartridges/<slug>/` propagates to `cart-route` (the glob importer), which self-accepts, so no full page reload happens. If the update fails, Vite falls back to its normal full reload.

**Errors on the route** (R5.5): an unknown slug, a module without a valid `cartridge` export, or an import error shows a text screen: the slug, the problem (`no folder cartridges/<slug>`, `export "cartridge" is missing`, `initial is not a function`), and the list of slugs the plugin knows. The page does not crash. A step or render error stops the loop and keeps the last good frame (R4.6).

**R5.7.** The service worker is registered only when `import.meta.env.PROD` (already true in `main.tsx`), and `sw.js` precaches fixed URLs plus same-origin GETs that happen in a production origin. The dev route runs only on the Vite dev server, which has no service worker. `?cart=` is not in `PRECACHE_URLS` and not in the manifest. A test reads `sw.js` and `manifest.webmanifest` for `cart` and `cartridges` and expects none.

### Dev server discovery plugin

`devCartridgesPlugin` (`apps/web/vite-dev-cartridges.ts`, `apply: "serve"`) also registers the endpoint `GET /__retrogenie/ping` that returns `{ "app": "retrogenie-web", "cartridges": ["hello-ghost", ...] }` (folder names under `cartridges/` that have an `index.ts`). `open_playable_preview` uses it to find the real port (section D).

### Lint coverage (R5.8, R5.9, R2.6)

`biome.json` changes:
1. The first override's `includes` gains `cartridges/**` and `packages/devkit/src/**` (it already applies the grit plugin and the six denied globals).
2. Cartridge code also gets the console's extra rules (no DOM, no Node): a new override for the same two globs adds the denied globals `window`, `document`, `navigator`, `self`, `localStorage`, `process`, `Buffer`, `require`, `global`, and `noRestrictedImports` for `node:*`, `fs`, `fs/*`. (A cartridge's own `*.test.ts` may use Node: a third override for `cartridges/**/*.test.ts` and `packages/devkit/src/**/*.test.ts` switches the Node bans off and keeps the clock and random bans, like the console's test override.)
3. `biome-plugins/determinism.grit` does not change.

Fixture test (R5.9): `packages/devkit/lint-fixtures/determinism-bad.ts` and `cartridges/lint-fixtures/determinism-bad.ts` follow the existing console pattern: `// expect: <rule>` markers, a `biome.selftest.json`, and a `guard-selftest.mjs` that fails unless each marked line gets a diagnostic. The fixture has one marked line per denied global, one `Math.*` call and one `**` use for the grit plugin. A root script `lint:guard-selftest:devkit` runs it, and a vitest test spawns the script. (`lint-fixtures` folders are already excluded from the normal lint by `biome.json`.)

## D. `tools/retrogenie-mcp`

### Layout

```
tools/retrogenie-mcp/
  package.json
  bin/retrogenie-mcp.mjs        launcher: registers tsx, imports src/server.ts
  src/server.ts                 stdio adapter (the only file that imports the MCP SDK)
  src/registry.ts               ToolDef type, list of all tools
  src/paths.ts                  repo root, slug validation, cartridges dir
  src/tools/{validate-cartridge,boot-cartridge,render-frame,scaffold-cartridge,verify-cartridge,render-preview,list-console-assets,open-playable-preview}.ts
  src/verify/{core.ts,static-checks.ts,child-entry.ts,execute.ts,guards.ts,load.ts,report.ts}
  src/png.ts  src/ascii.ts  src/dev-server.ts  src/recipe-input.ts
  src/cli/verify.ts
  lint-fixtures/                bug fixtures for tests (excluded from normal lint)
```
Dependencies: workspace packages `console`, `schema`, `engines`, `cartridge`, `devkit` (and `genie` only when `apply_edit` and `list_vocabulary` ship, which are not in this spec); `zod` 4.6.7 (D-117); `fast-check` 4.10.2 and `@types/node` 26.6.6 (OD-5); `tsx` 4.23.15 (OD-2); `@modelcontextprotocol/sdk` 1.32.2 (OD-1). All exact pins, approved in D-117 and D-118. The package is `private` and has no build step: it runs from source under `tsx`.

### Tool definitions

```ts
interface ToolDef<I extends z.ZodObject> {
  readonly name: string;
  readonly description: string;
  readonly input: I;                         // Zod; JSON Schema comes from z.toJSONSchema(input)
  run(args: z.infer<I>, ctx: ToolContext): Promise<ToolResult>;
}
type ToolResult = { content: ContentBlock[]; isError?: boolean };  // text and image blocks
```
`server.ts` registers every `ToolDef`, validates arguments with `input.safeParse`, and maps results to the MCP shape. It is the only place that knows the SDK (or the hand-written protocol).

| Tool | Input (Zod) | Output |
|---|---|---|
| `validate_cartridge` | `{ recipe?: object, shareText?: string, templateId?: string }`, exactly one given | `ok` or the list of `{ path, message }` from `validateRecipe` with `SCHEMA_LIMITS` and `cartridgeSizeFns` (as `tests/health-kit.ts` does). `shareText` goes through `fromShareText` and `decodeCartridge` first. |
| `boot_cartridge` | `{ recipe?/shareText?/templateId?, frames: int 1..36000 (default 600), seed: uint32 (default 1), script?: string }` | `{ frames, finalHash, outcome, error? }`, running `createGame`, `simulation.step`. `script` uses the devkit grammar. Recipes only: it runs in process, since engines are trusted, bounded, deterministic code. |
| `render_frame` | `{ recipe?/shareText?/templateId?, frame: int 0..36000, seed, script?, scale: 1..8 }` | PNG image block plus ASCII text block. |
| `scaffold_cartridge` | `{ slug: string, title?: string }` | `{ created: string[] }` or an error. |
| `verify_cartridge` | `{ slug: string, timeoutMs?: int 1000..120000 }` | the `VerifyResult` JSON as a text block (see below). |
| `render_preview` | `{ slug, frame: int 0..36000, script?: string, seed?: uint32, scale: 1..8 (default 3), ascii: "half" or "full" (default "half") }` | PNG image block plus ASCII text block. |
| `list_console_assets` | `{ kind?: "sprite" or "tileset" or "sfx" or "music", tag?: string, limit?: int 1..200 (default 50) }` | `{ limits, palettes, assets: AssetSummary[], total }`. |
| `open_playable_preview` | `{ slug }` | `{ url, instruction }` or `{ startCommand }`. |

`templateId` loads `templates/shelf/<id>.json` or `templates/patterns/<id>.json` (kebab-case id, no separators). `boot_cartridge` and `render_frame` keep the names planned in the README. The README's other planned tools (`render_ascii_preview`, `apply_edit`, `list_vocabulary`) are not part of this spec: `render_ascii_preview` is subsumed by `render_preview`'s ASCII block, and the other two touch the genie and are left in the README as planned.

### Slug and path safety (R6.9)

`paths.ts` exports `parseSlug(input: string): Result<Slug, SlugError>`: the string must match `^[a-z][a-z0-9-]*[a-z0-9]$` and be at most `idLengthMax` characters (the limit is read from `SCHEMA_LIMITS`, not copied). No `/`, `\`, `.`, NUL, or `..` can match. After parsing, the tool joins `cartridgesDir`, the slug, and `index.ts` and checks with `realpath` that the result is inside `cartridgesDir` (this blocks a symlink escape). Verify, preview, scaffold, and preview all call `parseSlug` first, and no other function turns a string into a cartridge path. The property test of this (a fast-check run over arbitrary strings) is an example test with a generator, not a numbered correctness property (credit plan).

### Errors in the server (R6.6 to R6.8)

| Failure | Recoverable | Caller receives | Logged |
|---|---|---|---|
| Arguments fail the Zod schema | yes | tool result `isError: true`, text `bad input: <path>: <message>` for each issue | stderr, level info |
| A tool throws | yes | `isError: true`, text `internal error in <tool>: <message>` (no stack) | stderr with stack |
| Cartridge child process crashes or is killed by timeout | yes | a failed check in the `VerifyResult` (not a tool error) | stderr, level info |
| Stdout write error or stdin closed | no | process exits 0 on stdin close, 1 on write error | stderr |
| Anything written to stdout other than protocol frames | prevented: `console.log` is replaced at startup by a function that writes to stderr, and cartridge code runs in a child whose stdout is piped away |  |

### Registration (R6.10)

`.kiro/settings/mcp.json` gains `"retrogenie-mcp": { "command": "node", "args": ["tools/retrogenie-mcp/bin/retrogenie-mcp.mjs"], "disabled": false }`, next to `sprite-smith`. The relative path matches how `sprite-smith` is registered today (the workspace root is the working directory).

### Verify_Core (requirement 8)

`verifyCartridge(slug, options): Promise<VerifyResult>` in `src/verify/core.ts`. Options: `timeoutMs` (default 30,000 for the execution child), `static` (default true; the repo health test sets it to false because the repo-wide `pnpm typecheck` and `pnpm lint` already cover typecheck and lint), `cartridgesDir`, and `lintConfigPath` (tests point these at `lint-fixtures`).

```ts
type BugClass = "state_mutation" | "random" | "wall_clock" | "unstable_render" | "float_math" | "nondeterminism_unknown";
type CheckName = "typecheck" | "lint" | "load" | "contract" | "frozen_step" | "random_logs";
interface Failure { bugClass: BugClass | null; frame: number | null; location?: string; path?: string; detail: string; hint: string; replay?: { seed: number; log: string /* base64 */ } }
interface CheckResult { name: CheckName; status: "pass" | "fail" | "skipped"; failures: Failure[]; ms: number }
interface VerifyResult { slug: string; ok: boolean; checks: CheckResult[]; framesRun: number; logsRun: number; totalMs: number }
```
`bugClass` is `null` for failures that are not a defect class: a type error, a load error, a timeout.

**Order and isolation.**
1. `typecheck`: `tsc -p cartridges/<slug>/tsconfig.json --pretty false` as a child process (60 s timeout). Each diagnostic becomes a failure with `location` `file:line`.
2. `lint`: `biome lint --reporter=json cartridges/<slug>` as a child process (60 s timeout). Each diagnostic becomes a failure. The class comes from the diagnostic: the denied-global diagnostics (`Date`, `performance`, `setTimeout`, `setInterval`, `requestAnimationFrame`) give `wall_clock`; `crypto` gives `random`; the grit plugin diagnostic gives `random` when the source text at its span is `Math.random`, otherwise `float_math`; other rules give `null`.
3. `load`, `contract`, `frozen_step`, `random_logs`: one child process, started as `node --import tsx src/verify/child-entry.ts`, with an IPC channel and stdout/stderr piped and captured (up to 64 KB each, kept for the report). The parent sends `{ slugDir, timeoutMs }`, and the child replies once with the four check results. The parent kills the child with SIGKILL when the budget expires and reports a failure `bugClass: null, detail: "no result after <n> ms: the cartridge may loop forever in step, render, or hash"` on the check that was running (the child sends a progress message when it enters each check, so the parent knows which). **Why a child process and not a worker thread:** both can be killed, but a child also contains an out-of-memory crash, an `process.exit` call in a cartridge, and a native crash, and it gives the cartridge its own globals for the guards below without patching the long-lived MCP server process.

`static: false` skips steps 1 and 2 and reports them `skipped`. If `typecheck` fails, `load` still runs (tsx does not type check), because a type error is often only a type error.

**Inside the child (`execute.ts`).**
- *Guards, installed before the cartridge is imported.* `guards.ts` replaces `Math.random`, the float `Math` functions that the grit plugin bans, `Date.now`, `Date` (a subclass whose no-argument constructor and `now` record a hit), `performance.now`, `crypto.getRandomValues`, `crypto.randomUUID`, `setTimeout`, `setInterval`, and `requestAnimationFrame` (when present) with wrappers that call the original and record a hit. A wrapper records a hit only when `new Error().stack` contains the path of `cartridges/<slug>/` (so fast-check, tsx, and Node internals are never blamed) and the hit stores `{ bugClass, location: file:line, frame }` where `frame` comes from a `currentFrame` variable that the harness sets. The wrappers return the real value, so determinism checks still see real behavior. Because the guards exist before the import, a reference captured at module load (`const r = Math.random`) is already the wrapper, and a call during module load is recorded too.
- *`load`.* `import()` the entry, then `isCodeCartridge(module.cartridge)`. A failure reports `export "cartridge" is missing` or the thrown message and the later checks are `skipped`.
- *`contract`.* The fixed seed is 1 and the logs are: idle (600 frames of 0) and a 600-frame log from a fixed-seed linear congruential generator (the generator `tests/health-kit.ts` already uses, copied into `packages/devkit/src/testing` rather than imported from a test file). Per log: `checkSimulationContract(sim, () => initial(1), log, { checkpointEvery: 30 })` from the console, which gives `nondeterministic`, `mutated_input`, and `render_unstable`; plus the **render-replay compare**: two fresh runs of the log, rendering the framebuffer at every checkpoint in both and comparing bytes. The console's check compares hashes between runs but renders only the same state twice, so a render that depends on hidden module state (a counter that `step` advances) passes it and fails the replay compare. Mapping: `mutated_input` gives `state_mutation`; `render_unstable` and a replay mismatch give `unstable_render`; `nondeterministic` gives `nondeterminism_unknown` unless a guard hit in the same check names a class, in which case that class is reported (the guard is the more precise evidence).
- *`frozen_step`.* The same two logs through `frozenStep(sim)` with `runFrames`. A `StateMutationError` gives `state_mutation` with `path` and the frame.
- *`random_logs`.* `fc.check(fc.property(arbInputLog, arbSeed, run), { seed: VERIFY_SEED, numRuns: 25 })`. `arbInputLog` is `fc.uint8Array` of length 1 to 600 with the Start bit masked off (`toSimMask`), `arbSeed` is `fc.nat({ max: 0xffffffff })`. `run` does the contract check, the replay compare, and the frozen run, and fails on the first problem. `VERIFY_SEED` is the constant `0x5eed` so the result is reproducible (R8.6). A failing run reports fast-check's seed, the shrunk log as base64, and the shrunk game seed in `replay`, so `verify_cartridge` can be re-run with `script` through the CLI `--log` option, and the Preview_Tool can render the failing frame from the same log.
- *Guard hits* found during any check are added to that check's failures, de-duplicated by `bugClass` and `location`.

**Budgets (R8.10).** A 600-frame contract run of `hello-ghost` takes well under a second. The stated limits: static checks 60 s each, the execution child 30 s by default (configurable up to 120 s through the tool input), and the whole `verify_cartridge` call 30 s of child time plus static time. These are timeouts, not targets. On timeout the parent kills the child and the call still returns a normal `VerifyResult` with `ok: false`; the MCP server and the hook keep running.

**Verify_CLI.** `pnpm verify:cartridge <slug>` (root script `tsx tools/retrogenie-mcp/src/cli/verify.ts`), also `--all`, `--json`, `--no-static`, `--timeout <ms>`, `--log <base64>`, `--seed <n>`. Output is a short table (one line per check, then each failure with its hint), or the `VerifyResult` JSON with `--json`. Exit code 0 when every verified cartridge passes, 1 when any fails, 2 for bad arguments or an unsafe slug. The CLI imports `verifyCartridge` and nothing else from the tool code; the MCP tool wraps the same function and returns the same JSON.

### Injection forms and what catches them (R8.5, DK-P2)

For each form, the generator in the DK-P2 test builds a cartridge by taking a clean template cartridge (`lint-fixtures/cartridges/clean-base`) and inserting the snippet. "Expect" is the Bug_Class the Verify_Core must report.

| # | Form (snippet) | Bug_Class | Caught by |
|---|---|---|---|
| F1 | `Math.random()` inside `step` and the result is stored in state | `random` | lint, runtime guard, two-run hash |
| F2 | `const r = Math.random;` at module level, `r()` in `step` | `random` | lint (the grit pattern matches the member expression), runtime guard (wrapper installed before import) |
| F3 | `Math["random"]()` | `random` | runtime guard only (the grit pattern does not match bracket access) |
| F4 | `globalThis.Math.random()` | `random` | runtime guard only |
| F5 | `Date.now()` in `step` | `wall_clock` | lint, runtime guard |
| F6 | `new Date()` in `step` | `wall_clock` | lint, runtime guard |
| F7 | `performance.now()` in `step` | `wall_clock` | lint, runtime guard |
| F8 | `globalThis.Date.now()` | `wall_clock` | runtime guard only |
| F9 | `Math.sin(x)` in `step` | `float_math` | lint, runtime guard |
| F10 | `x ** 2` | `float_math` | lint only (an operator, no runtime wrapper) |
| F11 | `state.player.x += 1` (nested field) in `step`, field covered by `hash` | `state_mutation` | contract check, frozen step |
| F12 | the same, field not covered by `hash` | `state_mutation` | frozen step only |
| F13 | `state.flags[0] = 1` where `flags` is a `Uint8Array` | `state_mutation` | frozen step |
| F14 | `state.seen.add(k)` where `seen` is a `Set`, and `state.m.set(k, v)` on a `Map` | `state_mutation` | frozen step |
| F15 | `render` reads a module-level counter that `render` increments | `unstable_render` | contract (render twice) |
| F16 | `render` reads a module-level counter that `step` increments, `hash` does not cover it | `unstable_render` | render-replay compare |
| F17 | `step` reads a module-level counter, and the value ends up in the hashed state | `nondeterminism_unknown` | contract (two-run hash) |

Known gaps, which the test asserts as `pass` with a `knownGap` flag so that a future fix turns the test red on purpose:
- **KG-1** A call that only runs on a branch the logs never reach (for example `if (frame > 5000) Math["random"]()`). The lint catches direct spellings, but the bracket spelling at an unreached branch passes. The 600-frame logs bound this.
- **KG-2** `render` that writes to its input state. Only `step` is guarded.
- **KG-3** Other clocks and entropy not wrapped: `process.hrtime`, `Intl.DateTimeFormat().format()` with no argument, `Atomics`, `SharedArrayBuffer` timing. The lint bans `process` and `node:*` imports in cartridges, which covers the Node routes. `Intl` without arguments is a gap.
- **KG-4** Nondeterminism that depends on the host (Node vs browser), for example a float function the grit list does not name. The grit list is the policy; the Verify_Core cannot see a different engine.

### Preview_Tool (requirement 9)

`render_preview` runs the cartridge in a child process (same launcher and timeout as the execution checks, 20 s): load, `initial(seed)`, run the log (`script` through the devkit parser, or idle), render the frame, send the 23,040 framebuffer bytes plus the palette id back. The parent, not the child, builds the images, so the PNG code is plain tool code that is unit tested without a child.

**PNG (`src/png.ts`, OD-3).** `encodePng(width, height, rgba): Uint8Array` writes the signature, `IHDR` (8-bit, color type 6 RGBA, no interlace), one `IDAT` with `zlib.deflateSync` at level 9 over rows prefixed by filter byte 0, and `IEND`, with `zlib.crc32` for the chunk CRCs. The pixels come from `toRgba(fb, palette)` for scale 1. For scale `k` above 1 each pixel becomes a `k × k` block (nearest neighbor, no blending). A fixed `zlib` level makes two calls give identical bytes on one Node version; byte-for-byte equality across Node versions is not claimed.

**ASCII (`src/ascii.ts`).** Shade 0 to 3 map to `.`, `-`, `+`, `#`. `"half"` (the default) draws each 2 × 2 block as the darkest shade in it (80 × 72 characters, so thin outlines survive); `"full"` draws all 160 × 144. One newline per row. The documented downsample is the one R9.3 allows.

**Errors.** Frame number negative, not an integer, or above 36,000: tool error, nothing rendered. Script parse error: tool error with line and column. The cartridge fails to load or throws while running to the frame: tool error with the message and, when the failure is a step error, the frame it happened at. Timeout: tool error, child killed.

### `scaffold_cartridge` and `list_console_assets` (requirement 7)

`scaffold_cartridge` calls `parseSlug`, checks that `cartridges/<slug>` does not exist, then copies the files of `cartridges/hello-ghost/` (`index.ts`, `game.ts`, `art.ts`, `game.test.ts`, `README.md`, `tsconfig.json`) replacing the literal strings `hello-ghost`, `Hello Ghost`, and `HelloGhost` with the slug in its three casings (kebab, title case, pascal case; the title must be at most `titleLengthMax` characters). It writes all files to a temp folder first and renames it to `cartridges/<slug>` in one step, so a failure leaves nothing behind. It needs no `pnpm install`, because all cartridges share the one `cartridges/package.json`. A test scaffolds a temp slug and verifies it passes `verifyCartridge`, so the starter and the scaffold cannot drift apart.

`list_console_assets` reads the JSON files under `assets/library/` from disk in the tool, passes the parsed values to the devkit `listAssets`, and adds `LIMITS` and the palette ids by name. The output is bounded (default 50 entries) to keep tokens down.

### Dev server discovery (R7.4, R7.5)

`open_playable_preview` finds the dev server in this order: the environment variable `RETROGENIE_DEV_URL` if set (must be an `http://localhost` or `http://127.0.0.1` URL); otherwise a probe of `http://localhost:<port>/__retrogenie/ping` for ports 5173 to 5183 with a 400 ms timeout each, in parallel, accepting only a JSON body with `"app": "retrogenie-web"`. It never probes another host. The ping also lists cartridges, so the tool can say `slug not found by the dev server` when a folder was just created and not yet picked up. Found: it returns `<origin>/?cart=<slug>` and the instruction to run `Browser: Open Integrated Browser`. Not found: it returns `pnpm --filter @retrogenie/web dev` and starts nothing.

### Hook and headless run (requirement 10)

Kiro hooks run an agent prompt or a shell command, and neither can call an MCP tool, so the hook calls the CLI. The existing hooks in this repo are all `"type": "agent"`, so the new hook follows that shape, which is known to work here:

**Cost matters.** An agent hook starts a full agent turn on every save under `cartridges/**`, and Kiro saves often while it builds a showcase game. So the first step of the hook task is a spike: find out whether Kiro hooks support (a) a shell-command action, and (b) a manual or user-triggered trigger. The task then builds the first of these that works, in this order:
1. **Shell-command hook**, trigger `PostFileSave`, matcher `^cartridges[\\/][^\\/]+[\\/]` (not `lint-fixtures`), action runs `pnpm verify:cartridge` for the saved folder, with no agent turn. If Kiro does not substitute the saved path into the command, the command is `pnpm verify:cartridge --changed`, a CLI flag that asks git for the cartridge folders with uncommitted changes and verifies those (the CLI owns this, so the hook stays a one-liner).
2. **Manually triggered hook** that runs the same command on demand.
3. **Agent hook** (fallback), same matcher, prompt: take the folder name under `cartridges/` as the slug, run `pnpm verify:cartridge <slug>`, report the table in one short message, edit no file. Its `description` states the per-save cost.
Whatever is found goes into the task and into `BUILD_LOG.md`. A save outside `cartridges/` does not match, so the hook does not run (R10.3). The hook never edits a file and does not depend on the MCP server.

Headless run (R10.4): a task runs `kiro-cli` headless with a prompt that asks it to run `pnpm verify:cartridge hello-ghost` and saves the command and its output in `docs/kiro/experiments/headless-verify.md`. This is an evidence task: the exact CLI flags are recorded as run. If the CLI cannot start, the cause goes into `BUILD_LOG.md` (R10.5).

## E. The Power (requirement 11)

```
powers/retrogenie-dev-kit/
  plugin.json
  mcp.json
  README.md                      first paragraph: works only inside a RetroGenie checkout; then how to install it from a local path, and the rules
  skills/create-game/SKILL.md
  skills/playtest-and-polish/SKILL.md
  skills/sprite-artist/          bundled copy of .kiro/skills/sprite-artist (SKILL.md and scripts/)
```
`plugin.json` carries a name (`retrogenie-dev-kit`), a description, a version, and an activation keyword list (`retrogenie`, `retro genie`, `code cartridge`, `game boy game`, `handheld game`, `verify cartridge`, `sprite`). The exact key names come from kiro.dev/docs/powers (updated 2026-11-12), which this authoring session could not open; the first task of phase E reads the page and fixes the key names, and the manifest test below checks them.

**Portability (stated plainly).** The Power works only inside a RetroGenie checkout. Its `mcp.json` points at `tools/retrogenie-mcp/bin/retrogenie-mcp.mjs` with a relative path, and the server imports the workspace packages, so installing the Power in another project gives skills that name tools which do not start. The Power's `README.md` says so in its first paragraph, and `docs/kiro/WRITEUP.md` gets one line saying the same ("The Dev Kit Power is for the RetroGenie repo; running it elsewhere is deferred"). Making it work outside the repo is an optional, deferred task (`[DEFERRED]`, with a row in `docs/deferred.md`); how to do it (a published package, a bundled single file, or a different install layout) is that task's own design question and is not decided here.

**`mcp.json`** registers one server, `retrogenie-devkit`: `{ "command": "node", "args": ["tools/retrogenie-mcp/bin/retrogenie-mcp.mjs"] }`. The path is relative to the workspace root, with no user path in it, like the `sprite-smith` entry. The launcher locates the repo from its own file location (`import.meta.url`), not from the working directory, so it still starts if the working directory is different; only the `args` path depends on the working directory. If the install spike shows the working directory is not the workspace root, the fallback is the `RETROGENIE_ROOT` environment variable in `mcp.json` `env`, expanded by Kiro, read by a tiny wrapper command; no absolute path is ever written into the repo.

**Skills.**
- `create-game`: when to use it; the cartridge shape (`defineCartridge`, `initial`, the helper list); the determinism rules from `tech-conventions.md` in the words of a checklist (no `Math.random`, `Date`, float trig; use `rngNext` and the fixed-point trig table; no mutation of `state`; arrays for ordered data); the workflow: `scaffold_cartridge`, write a test first in `game.test.ts`, implement, `verify_cartridge`, `open_playable_preview`; the rule that code cartridges never go into a `#c=` link, a QR code, or the phone app; use of `list_console_assets` and the sprite-artist skill for art.
- `playtest-and-polish`: use `render_preview` at chosen frames with a `script` to look at the game, fix each failing Bug_Class before adding features, a polish checklist (title screen, win and lose states, readable text, audio), re-verify after every change.
- `sprite-artist`: the bundled copy.
The skills contain no secret, no absolute user path, and no network call (R11.7), and a test greps for `/home/`, `/Users/`, `C:\`, `http://` and `https://` (allowing the single docs link in the README).

**Install and the sprite-artist copy (R11.5).** Whether installing from a local path copies the folder or links it is not documented in the page we can cite, so the design assumes the worst case: it copies, and a symlink or relative reference to `.kiro/skills/sprite-artist` would break. The Power therefore bundles a copy of the skill, which the human approved. Drift is prevented by `tests/power-sync.test.ts`, which compares every file under `powers/retrogenie-dev-kit/skills/sprite-artist/` with `.kiro/skills/sprite-artist/` byte for byte, and fails when the file sets or contents differ. The source of truth stays `.kiro/skills/sprite-artist`. The install task records what happened (copied or referenced); if Kiro references the folder, the bundled copy stays anyway because the test keeps it harmless.

**Manifest test (R11.8).** `tests/power-manifest.test.ts` parses `plugin.json` and `mcp.json`, checks the required keys, at least one keyword, that every skill folder named in the manifest exists and has a `SKILL.md` with front matter `name` and `description`, and that `mcp.json` has no absolute path.

**Activation proof (R11.9).** A human-assisted task: install from `powers/retrogenie-dev-kit` in Kiro, open a new chat, type a prompt that contains a keyword, and check that the Power activates. The result goes into `BUILD_LOG.md` with `screenshot needed: Powers panel showing the Dev Kit installed, and the chat where it activates`.

## F. Showcase proof (requirement 12)

Process, not code. In a fresh Kiro session with the Power installed and the workspace `retrogenie-mcp` entry in `.kiro/settings/mcp.json` set to `"disabled": true` (so the tools can only come from the Power), the human gives one short game idea per cartridge and Kiro builds it. Every `verify_cartridge` failure and its fix is recorded in `BUILD_LOG.md` as a short table: attempt, failing check, Bug_Class, the change, the next result. The setting is turned back on afterwards. A human plays each game in the integrated browser (this task is `[HUMAN]`, so batch runs skip it). Each cartridge has a `README.md` with a heading `## Beyond the Arcade engine` that names the mechanic (R12.3).

`tests/cartridge-health.test.ts` calls `verifyCartridge(slug, { static: false })` for every folder in `cartridges/` and asserts `ok`, and asserts that each showcase README has the heading (R12.7). This test runs in the normal vitest run and needs no CI.

Games (OD-4, decided): `crypt-shove` (push blocks onto goals on a grid, turn-based with an undo stack held in state), `moon-drifter` (rotate and thrust with inertia and screen wrap, using `fxSin` and `fxCos` from the console), `ferryman-talk` (a branching conversation with an inventory, using the window helper).

## G. Optional polish (requirement 13)

All of it is dev-only code under `apps/web/src/dev/` or in the tool, and the production-bundle test covers it (R13.4).
- **Rewind.** The cart route keeps a ring of the last 600 states (the host's `state()` after each step; states are values, so storing references is safe because `step` never mutates) and a key (`[`, hold to step back, `]` to go forward). Replaying forward from a ring state gives the same hashes because `step` is pure. Property-free: an example test with a toy simulation.
- **Palette dots.** A small overlay lists the four shade indices as dots in the cartridge palette, with the count of pixels of each shade in the current framebuffer.
- **Standalone HTML export.** A tool command `export_html` (CLI and MCP) that bundles one cartridge with a minimal runtime (framebuffer to canvas, keyboard input, no audio) into one HTML file. The bundler is `esbuild`, which would be a new dependency; the task starts by asking for approval, and it is optional.

## Data and format notes

- **Input log.** `Uint8Array`, one byte per frame, bit order from `BUTTON_ORDER`. The Start bit is never set by the harness.
- **Seed.** An unsigned 32-bit integer. The dev route default is 1. Verify uses 1 for fixed logs and the property generator for random logs.
- **No schema change.** Nothing here adds to `packages/schema` or to `console-spec.md`. Limits are referenced by name (`LIMITS`, `SCHEMA_LIMITS`).

## Error handling summary

| Operation | Failure | Class | What the caller gets | What stays unchanged | Logged |
|---|---|---|---|---|---|
| `gridToTile` | wrong row count, bad character | recoverable | `Result` error with row and column | nothing is created | no |
| `loadSprite` and the other loaders | id missing, bad shape | recoverable | `AssetError` with up to 5 suggestions | library data | no |
| `parseScript` | unknown word, bad count, `start` | recoverable | `ScriptError` with line and column | nothing is run | no |
| `frozenStep` | write to input state | fatal for that run | `StateMutationError` with path | the caller's state (it was never changed) | by the caller |
| `createSimHost` | `step` or `render` throws | fatal for that host | the exception propagates | phone app behavior is unchanged | none in the host |
| Cart route | unknown slug, bad export, import error, step error | recoverable | text screen or overlay | the dev server, the phone app | browser console |
| MCP tool | bad input, tool throws | recoverable | `isError` result | server keeps running | stderr |
| `verifyCartridge` | child crash, timeout, bad load | recoverable | failed check in the result | files on disk | stderr |
| `scaffold_cartridge` | bad slug, exists, write failure | recoverable | error text | no partial folder (temp folder, then rename) | stderr |
| `render_preview` | bad frame, bad script, load error, timeout | recoverable | `isError` | files on disk | stderr |
| `open_playable_preview` | server not found | recoverable | start command | nothing is started | no |

## Input validation

| Input | Where | Required | Type and limits | On failure |
|---|---|---|---|---|
| slug | every tool, CLI, scaffold | yes | kebab-case, at most `idLengthMax`, no separators | tool error, nothing touched |
| frames, frame | boot, render | frames optional (600), frame required | integer, 1 to 36,000 (frames), 0 to 36,000 (frame) | tool error |
| seed | boot, render, preview | optional (1) | integer 0 to 4,294,967,295 | tool error |
| script | boot, render, preview | optional | the devkit grammar, up to 36,000 total frames | tool error with line and column |
| scale | render, preview | optional (3 or 1) | integer 1 to 8 | tool error |
| recipe, shareText, templateId | recipe tools | exactly one | recipe goes through `validateRecipe`; `shareText` through `decodeCartridge` (size and decompression guards from `packages/cartridge`); `templateId` kebab-case | `validate_cartridge` returns the errors, the other tools return a tool error |
| `RETROGENIE_DEV_URL` | discovery | optional | localhost or 127.0.0.1 only | ignored with a stderr note |
| cartridge title | scaffold | optional | at most `titleLengthMax`, printable text | tool error |

Recipe and share text are untrusted input and go through the same decode and validate path as the app. Cartridge code is the developer's own code: it is not sandboxed, but it runs only in a child process with a time limit, never in the server process, and the MCP server never runs it in response to a network request (stdio only).

## Invariants and who owns them

| Invariant | Owner | Why there |
|---|---|---|
| No code cartridge in the production bundle | the Vite build (L1, L3), Biome (L2), and the build-output test (L4) | one mechanism is not enough for a security-shaped rule |
| `#c=` links carry only validated recipes | `packages/cartridge` types and decode guards, unchanged | already the trust boundary |
| `step` never mutates its input | the cartridge author; detected by Frozen_Step and the Verify_Core | the console cannot enforce it in JavaScript |
| A cartridge path is inside `cartridges/` | `paths.ts` `parseSlug` plus a `realpath` check | one function owns every slug-to-path conversion |
| The phone app's frame loop is unchanged | `sim-host.ts` is a straight generalization; DK-P1 and the unchanged `game-host.test.ts` | the host must not drift from the oracle |
| Determinism of the tools | `png.ts`, `ascii.ts`, `script.ts` are pure functions | same inputs give the same bytes |

## Components and Interfaces

The components are the sections below, one per package or app area. Each section names its exported interfaces: A `packages/devkit` (code cartridge shape, Frozen_Step, sprite, window, asset loader, scripted input), B the Sim_Host in `apps/web`, C the cartridges workspace and dev route, D `tools/retrogenie-mcp` (the tools, the Verify_Core, the Preview_Tool, the hook), E the Power, F the showcase process, and G the optional polish. This index adds no new interface.

## Data Models

- **Code cartridge:** the `CodeCartridge` shape and `defineCartridge` in section A (Code cartridge shape).
- **Frozen_Step state:** `snapshotState`, `diffState`, `StateMutationError`, and `UnsupportedStateError` in section A (Frozen_Step).
- **Input log and script:** the `Uint8Array` input log and the script statements in section A (Scripted input) and "Data and format notes".
- **Verify result:** `VerifyResult`, `CheckResult`, and `Failure` in section D (Verify_Core). Their fields are the ones shown there.

No schema type is added. `packages/schema` and `console-spec.md` do not change (see "Data and format notes").

## Error Handling

Failure behavior is in "Error handling summary" (what each operation returns and what stays unchanged), "Input validation" (what is checked at each boundary), and the per-section error notes, such as the Frozen_Step rules in section A and the tool error table in section D.

## Testing Strategy

The test layers, the test kind for each layer, and the headless rule are in "Testability". The correctness properties DK-P1, DK-P2, and DK-P3 are in "Correctness Properties". The browser-only checks are listed at the end of "Testability".

## Correctness Properties

### Property 1: DK-P1, the generic host matches an independent run

For any valid recipe, seed, and input log, and any way of splitting the elapsed time into `advance` calls, the per-frame hashes of a `createSimHost(simulation, createGame(recipe, seed))` equal the checkpoint hashes of `runFrames(simulation, createGame(recipe, seed), log, { checkpointEvery: 1 })`.
**Validates: Requirements 4.3, 4.4**

- **Generators:** `arbRecipe` from `@retrogenie/schema/testing` (valid recipes); `arbInputLog` (new, in `packages/devkit/src/testing`: `fc.uint8Array` of length 0 to 300 with Start masked); a seed `fc.nat`; `arbChunking`: a list of integers 1 to 5 saying how many frames each `advance` call covers (each call passes `FRAME_MS * n`), so that the accumulator path is exercised, not only one frame per call.
- **Test:** `apps/web/src/sim-host.prop.test.ts`, name starting `DK-P1:`. A recipe that the engine cannot boot is not generated (the generator yields valid recipes).
- **Note:** the reference is the console's `runFrames`, a separate loop. A Sim_Host compared with the Game_Host would prove nothing after the Game_Host becomes a wrapper.

### Property 2: DK-P2, the Verify_Core reports every injected bug

For every injection form F1 to F17 inserted at any of the supported sites in a clean cartridge, `verifyCartridge` returns `ok: false` and at least one failure whose `bugClass` equals the form's expected class; and for each known gap KG-1 to KG-4 it returns `ok: true` and the test marks the gap as known. A clean cartridge always returns `ok: true`.
**Validates: Requirements 2.3, 8.3, 8.4, 8.5**

- **Generators:** `arbInjection`: `fc.constantFrom` over the table of forms (snippet text, site, expected class, and the set of checks allowed to catch it), combined with `fc.constantFrom` over 3 clean base cartridges (a counter, a scrolling field using `Uint8Array` and `Set`, and a text-window game) and an insertion site (inside `step`, inside a helper that `step` calls). Fixtures are written to `tools/retrogenie-mcp/lint-fixtures/cartridges/<generated>/` (excluded from normal lint and typecheck, linted with `lintConfigPath`), and deleted afterward.
- **Test:** `tools/retrogenie-mcp/src/verify/verify.prop.test.ts`, name starting `DK-P2:`, `numRuns` about 40, timeout 120 s. Forms that only the lint catches (F10) run with `static: true`; forms that only runtime checks catch run with `static: false` to keep the run fast; a separate example test runs F1 with every check on.
- **Also:** an example test per check for a clean cartridge, a hung `step` (killed within the timeout), a throwing module, and a cartridge that calls `process.exit`.

### Property 3: DK-P3, PNG output decodes to the framebuffer's pixels

For any framebuffer `fb` (23,040 values, including values above 3 that `toRgba` masks) and any palette from `PALETTES`, `decodePng(encodePng(160, 144, toRgba(fb, palette)))` equals `toRgba(fb, palette)` exactly, and for any scale `k` from 1 to 8 the decoded image is the pixel-for-pixel `k × k` repeat of it.
**Validates: Requirements 9.2, 9.4**

- **Generators:** `fc.uint8Array({ minLength: 23040, maxLength: 23040 })` for the framebuffer (arbitrary bytes, so the mask path is covered), `fc.constantFrom(...PALETTES)`, `fc.integer({ min: 1, max: 8 })`.
- **Test:** `tools/retrogenie-mcp/src/png.prop.test.ts`, name starting `DK-P3:`. The decoder lives in the test folder (`png-decode.ts`, about 60 lines: signature, chunks with CRC check, `inflateSync`, the five filters, color type 6 only). Its independence from the encoder is the point.
- **Also:** an example test that the encoder is byte-stable (two calls, same bytes) and rejects a wrong buffer length.

### Properties considered and not made numbered

R1.1 (no code in the bundle) is covered by the build-output test and its leak control, R6.9 by an example test with an arbitrary-string generator, R2.3 by DK-P2 plus unit tests of `frozenStep` (nested object, array, typed array, `Map`, `Set`, return of the same state, no change to the caller's state). The credit plan keeps the live properties at three.

## Testability

| Layer | Test kind | Where |
|---|---|---|
| devkit pure functions | unit and example tests; `arbScript` round trip: `scriptToLog(parseScript(print(steps)))` has the expected frames (example test, not a numbered property) | `packages/devkit/src/*.test.ts` |
| `frozenStep` | unit tests per container type, and per rejected kind (class instance, function, `Date`, `WeakMap`) | `packages/devkit/src/frozen-step.test.ts` |
| `createSimHost` | unit tests mirroring `game-host.test.ts`, plus DK-P1 | `apps/web/src/sim-host*.test.ts` |
| cart route | unit test of the pure parts (slug and seed parsing, error text); the route itself, including hot reload, is played by a person in the integrated browser as `[HUMAN]` tasks | `apps/web/src/dev/*.test.ts` |
| production bundle | build and scan | `apps/web/src/dev/prod-bundle.test.ts` |
| lint coverage | the self-test script, spawned from a vitest test | `packages/devkit/lint-fixtures/`, `cartridges/lint-fixtures/` |
| Verify_Core | DK-P2, plus process-level example tests (hang, crash, exit) | `tools/retrogenie-mcp/src/verify/` |
| PNG, ASCII, script | DK-P3 and unit tests | `tools/retrogenie-mcp/src/` |
| MCP tools | each `ToolDef.run` is called directly with a fake context; one stdio smoke test starts the real server, calls `tools/list` and `verify_cartridge` over a pipe | `tools/retrogenie-mcp/src/tools/*.test.ts`, `server.smoke.test.ts` |
| Power | manifest test, sync test, secret and path grep | `tests/power-*.test.ts` |
| Isolation and health | steering and import-graph scan, cartridge health | `tests/dev-kit-isolation.test.ts`, `tests/cartridge-health.test.ts` |

Every test file is headless in Node. The only browser-run checks are the cart route play and hot-reload check, the Power activation proof, and the showcase playtests. Each is a separate `[HUMAN]` task, so batch runs skip them.

## Things to verify early (spikes inside the first task of their phase)

1. **Power install** (phase E): the real `plugin.json` key names, whether a local-path install copies or references the folder, and the working directory of the server started from the Power's `mcp.json`. The design handles both outcomes (bundled copy plus sync test; relative path plus launcher plus an environment variable fallback).
2. **Hook type** (phase D, first step of the hook task): whether Kiro hooks support a shell-command action, a saved-path substitution, and a manual trigger. The task builds the first option that works, in the order of section D (shell command, manual, agent fallback), and records the finding.
3. **Grit pattern coverage** (phase C): the claim in F2 that `Math.$fn` matches the bare member expression `Math.random` without a call. The fixture test settles it. If it does not match, F2 moves to "runtime guard only" in the table, and nothing else changes.
4. **JSON imports under `tsx`** (phase C): `hello-ghost` imports library JSON statically. Vite and `tsc` (with `resolveJsonModule`) handle it; the child process check confirms `tsx` does too.
5. **HMR self-accept of the glob importer** (phase C): confirmed by a person in the integrated browser, as its own `[HUMAN]` task; the fallback is a full reload, which still meets R5.4 ("where the dev server allows it").
6. **Production tree-shaking** (phase C): L4's test is the proof; if the guard alone leaves a chunk, L3 makes the build fail loudly and the guard is adjusted.

## Task outline (for tasks.md)

Tasks come in the order below, each with tests first. Properties get their own test task (`DK-P1` in B, `DK-P2` in D, `DK-P3` in D). Sonnet 5.5 writes tests and anything in the `apps/web` frame loop; Haiku 5.5 implements the rest, two attempts each (model-routing.md).

0. Docs: update `docs/architecture.md` and the README diagrams (section 5, section 6 inventory, section 18); add the `docs/deferred.md` rows for the optional tasks.
1. A: scaffold `packages/devkit`; `cartridge.ts`; `frozen-step.ts`; `sprite.ts`; `window.ts`; `assets.ts`; `script.ts`; testing generators; two-model phase review.
2. B: `sim-host.ts`; move `game-host.ts` onto it; `DK-P1` test task; phase review.
3. C: workspace and tsconfig; Biome overrides and lint self-test; `hello-ghost`; dev plugin, virtual module, ping; cart route; production-bundle test; isolation test; phase review.
4. D: MCP scaffold and registry; recipe tools; `paths.ts`; PNG, ASCII, `render_preview` (`DK-P3` test task); Verify_Core, CLI, `DK-P2` test task; scaffold, list assets, open preview; hook; headless run; phase review.
5. E: install spike; Power files; manifest and sync tests; install and activation proof (`[HUMAN]`).
6. F: three showcase cartridges through the installed Power, each as a task with its fix-loop log; human playtest tasks tagged `[HUMAN]`; health test; final two-model review. The hot-reload check and the play of the cart route in phase C are also `[HUMAN]` tasks.
7. G (optional, `- [ ]*`): rewind, palette dots, HTML export, and making the Power work outside the repo, each tagged `[DEFERRED]` with a row in `docs/deferred.md`.
8. Closing: BUILD_LOG entries, `WRITEUP.md` coverage table (Powers, custom MCP, hooks with a new trigger, headless run), credits-spent lines (D-114).

## Requirement coverage

| Requirement | Where addressed |
|---|---|
| R1 | Tier isolation; DK tests in `tests/dev-kit-isolation.test.ts` and `prod-bundle.test.ts` |
| R2 | A: Frozen_Step; DK-P2 |
| R3 | A: Sprites, Window, Asset loader, Scripted input |
| R4 | B; DK-P1 |
| R5 | C: Workspace, `hello-ghost`, Dev route, Lint coverage |
| R6 | D: Layout, Tool definitions, Slug safety, Errors, Registration |
| R7 | D: scaffold, list assets, Dev server discovery |
| R8 | D: Verify_Core, Injection forms; DK-P2 |
| R9 | D: Preview_Tool; DK-P3 |
| R10 | D: Hook and headless run |
| R11 | E |
| R12 | F |
| R13 | G |
| R14 | Task outline (tests first, review per phase, logging), Testability |

## Changes to requirements.md made by this design

- Glossary `Bug_Class` gains `float_math` and `nondeterminism_unknown`, so that every lint and contract failure has a named class.
- No requirement text changed otherwise. R9.3's "documented downsample" is the `"half"` ASCII mode.

## Changes after the design review (2026-11-28)

- OD-1 to OD-5 are decided and recorded as D-118. The SDK is pinned to 1.32.2, the current stable release on npm. `apps/web` gains `fast-check` 4.10.2 as a dev dependency for DK-P1.
- The save hook is chosen by a spike, in the order shell command, manual trigger, agent fallback, so that saves do not start an agent turn each.
- The Power's portability limit is stated in the design, the Power README, and `WRITEUP.md`, and an optional deferred task covers working outside the repo.
- `snapshotState` rejects class instances; the unit-test list follows.
- The hot-reload check and the cart route play are `[HUMAN]` tasks.

## Amendment: credit trim (D-119, 2026-11-28)

The design above is unchanged. `docs/decisions.md` D-119 narrows what the tasks build, and this note keeps the two documents from contradicting each other:
- **DK-P2 live scope:** one clean base cartridge and one injection form per Bug_Class: F3 (`random`), F5 (`wall_clock`), F10 (`float_math`), F12 (`state_mutation`), F16 (`unstable_render`), F17 (`nondeterminism_unknown`). The table keeps all 17 forms and the known gaps KG-1 to KG-4; the other forms and KG-3, KG-4 have no live test (`docs/deferred.md`). The property statement holds for the six live forms.
- **OD-4 showcase count:** `moon-drifter` is built first. `crypt-shove` is built only if credits allow. `ferryman-talk` is deferred.
- **Testing layer:** `arbScript` is not built, and the lint self-test harnesses and the leak-test Vite config are not built. The R5.9 proof (each banned call fails Biome) lives in the lint-runner test of task 4.7, which builds its Biome config from the repo's `biome.json` at test time.
- **Reviews:** one combined two-model review at the end (task 6.9) replaces the per-phase reviews.
