# RetroGenie Dev Kit: devkit package, generic sim host, dev cartridge route, MCP server, Power, and the moon-drifter showcase

Spec `dev-kit` (DK), reviewed against R1 to R12 in `.kiro/specs/dev-kit/requirements.md` and the injection table in `design.md`. Range: `2f9ae85..HEAD` (6f3aaee), 145 files, +14,182 / -126.

## Summary

The change adds the whole developer tier: `packages/devkit` (frozen-step guard, sprite/window/asset/script helpers), a generic `createSimHost` that the phone's `createGameHost` now wraps, a dev-only `?cart=<slug>` route behind `import.meta.env.DEV`, the `tools/retrogenie-mcp` stdio server with eight tools, a Verify_Core that runs cartridge code in a killable child process with runtime guards for clocks and randomness, a save hook, the `powers/retrogenie-dev-kit` Power, and `moon-drifter` as the first showcase cartridge. Isolation is enforced by four layers that fail independently (build-output scan, import-graph scan, Biome import bans, steering grep), `packages/console`, `schema`, `engines`, `cartridge`, `genie`, `apps/api` and the two genie steering files are untouched, and DK-P1 to DK-P3 each compare against a reference that shares no code with the thing under test. I reproduced the gates: `vitest run tests/cartridge-health.test.ts` 9/9, `vitest run cartridges` 38/38, `biome check` clean over 152 files, and `verify:cartridge moon-drifter` green on all six checks (6,740 frames, 27 logs, 1.86 s).

Watch for: the Power's committed `mcp.json` cannot start the server from the location Kiro installs it to, and the only working configuration was a hand-edit under `~/.kiro` that no test or deferred row covers (confirmed); `verify_cartridge`'s lint check runs `biome lint` only, so a cartridge can pass verify and still fail the repo's `biome check` gate, which is what happened to `moon-drifter` (confirmed); the DK-P2 property test writes its fixtures into a directory another test file deletes wholesale (confirmed); and `tests/cartridge-health.test.ts` asserts the exact set of folders under `cartridges/`, so the Dev Kit's own first step, `scaffold_cartridge`, turns the repo test run red (confirmed).

**Verdict**: NEEDS_CHANGES

## High-level view

Four independent layers guard the rule that no code cartridge reaches the phone app: a real `vite build` whose output is scanned for five needles, an import-graph scan over six phone packages, Biome overrides banning `@retrogenie/devkit` and `./dev/*` from `apps/web/src/**`, and a grep that keeps the Dev Kit out of the two steering files that double as the genie prompt. The frozen packages are untouched at file level, so R1.4, R1.6 and R1.7 hold mechanically rather than by review. The one soft spot is the steering grep's banned-word list, which includes the bare word `Power`.

`createSimHost` is the old `game-host` loop with the Arcade types lifted out, and `createGameHost` is three lines over it. DK-P1 compares per-frame hashes against `runFrames` from the console across generated recipes, seeds, input logs and `advance` chunk sizes, which is what keeps the property meaningful now that the two hosts are one implementation.

The Verify_Core does what R8 asks: static checks, then one child process that installs guards before importing the cartridge and runs the console contract check, a render-replay compare the console check cannot do, a frozen-step run, and 25 fast-check input logs at a fixed seed, with SIGKILL on timeout and a normal `VerifyResult` either way. Its hole is that the lint step runs `biome lint` and not `biome check`, so formatting never reaches the developer through the one tool the skills tell them to trust.

DK-P2 reads the injection table out of `design.md` and asserts that each live form's Bug_Class and "Caught by" cell match what the code reports, with the two known gaps asserted as passing so a future fix turns the test red on purpose. Its fixtures live in `lint-fixtures/cartridges/`, which `static-checks.test.ts` deletes recursively, and the test papers over the race with a three-attempt retry loop.

The MCP surface is eight tools behind Zod schemas, with slug validation and `realpath` containment checks in two places and stdout kept protocol-only. The weak spots are robustness against the repo's own data: a library JSON file with an unexpected shape silently contributes zero assets, and a malformed one fails the whole `list_console_assets` call as an internal error.

The scaffold-to-preview loop, the loop the Power sells, has two rough edges. The dev plugin computes its slug list when the virtual module is loaded and never invalidates it, while `/__retrogenie/ping` recomputes per request, so right after `scaffold_cartridge` the preview tool can hand back a URL the route cannot resolve. And an interrupted scaffold leaves a `.tmp-<slug>-XXXX` folder inside `cartridges/`, which makes `verify:cartridge --all` and the save hook's `--changed` throw on slug validation instead of verifying the healthy cartridges.

The Power is the piece that does not work as committed. `BUILD_LOG` #142 records that Kiro's plugin loader ignored `mcp.json` without `"$schema"` and `"type": "stdio"`, and that the repo-relative `args` path cannot resolve from `~/.kiro/powers/installed/`; the fix went into the installed copy only, and the repo copy was left in the non-working shape to keep `tests/power-manifest.test.ts` green. R11.7 asks for a path that works from the installed location, the design named a `RETROGENIE_ROOT` fallback that `paths.ts` already supports, and neither was built or recorded as deferred.

`moon-drifter` is a real answer to R12.3: heading plus velocity with fixed-point trig, screen wrap, and 16 ship headings rasterised in code from the console trig table. Its collision test ignores the wrap seam. The log around it is candid about two process misses, tests written after the code and the formatting error verify's lint missed, and doc upkeep lags the code: the WRITEUP feature table still calls the MCP server, Powers, CLI and headless mode "planned" and still lists tools that do not exist, `architecture.md` names a different tool set, and a whole "Path S" section was removed from a steering file with no BUILD_LOG entry.

<details>
<summary>Issues (20)</summary>

1. **Power MCP server cannot start as committed** — `powers/retrogenie-dev-kit/mcp.json` lacks `"$schema"` and `"type": "stdio"` and uses a repo-relative `args` path; #142 proved all three block startup from `~/.kiro/powers/installed/`. Build the design's `RETROGENIE_ROOT` fallback (`paths.ts` already reads it) or a wrapper command, add `"type": "stdio"`, and extend the `power-content` URL allow-list so `$schema` can be added.
2. **The install gap has no deferred row or decision** — `docs/deferred.md` only covers "Power outside the RetroGenie repo" (task 7.4), a different problem. R14.6 wants a row for the install-location gap, or a decision that records it.
3. **Verify's lint check ignores formatting** — `runLint` runs `biome lint --reporter=json`; `moon-drifter` passed `verify_cartridge` and then failed `biome check` on formatting (#143). Run `biome check` in the lint step, or say in `create-game` that verify does not cover format.
4. **Health test pins the exact cartridge folder set** — `expect(listCartridgeFolders()).toEqual(EXPECTED_CARTRIDGES)` makes `scaffold_cartridge` fail the repo test run before a line of game code exists. R12.7 only requires that every folder verify; keep the showcase list, drop the equality assertion.
5. **DK-P2 fixtures live in a directory another test deletes** — `static-checks.test.ts` calls `rmSync(lint-fixtures/cartridges)`; `verify.prop.test.ts` writes `dkp2-*` there and retries three times to survive it. Move the DK-P2 fixtures to `lint-fixtures/exec/`, as the task 4.8 clarification already specified.
6. **Virtual cartridge list is never invalidated** — `devCartridgesPlugin.load()` snapshots the slug list with no watcher or `handleHotUpdate`, while `/__retrogenie/ping` recomputes per request, so `open_playable_preview` can return a URL the route rejects until the dev server restarts. Invalidate the virtual module on a new `cartridges/*/index.ts`, or tell the skill to restart the server after scaffolding.
7. **The cart error screen offers no way back** — once `step` or `render` throws, `createCartLoop` latches `failure` and `start()` is a no-op, and the overlay holding Resume and Restart is hidden while `errorText !== null`. Render the existing Restart button (it already remounts via `attempt`) on the error screen.
8. **Cartridge tests resolve `vitest` through an undeclared dependency** — `cartridges/moon-drifter/game.test.ts` imports `vitest` while `cartridges/package.json` declares only console and devkit, and `cartridges-workspace.test.ts` asserts `devDependencies` is `undefined`. It works only because `vitest` is hoisted to the root; a scaffolded cartridge's typecheck rides on that. Declare it, or keep test files out of the cartridge tsconfig.
9. **`--all` and `--changed` abort on a non-slug folder** — `listAllSlugs` and `listChangedSlugs` let `parseSlug` throw, so a leftover `.tmp-<slug>-XXXX` folder from an interrupted scaffold makes the CLI, and therefore the save hook, exit 2 instead of verifying healthy cartridges. Skip names that fail `parseSlug`.
10. **`list_console_assets` hides or fails hard on odd library JSON** — `listAssets` returns `[]` for a shape it does not recognise and the tool's `JSON.parse` is uncaught, so a bad file either silently lowers `total` or fails the whole call as an internal error. Report per-file problems in the payload.
11. **The save hook cannot fire on a human save** — `PostFileSave` fires only for Kiro's own saves, `--changed` verifies every dirty cartridge rather than the saved one, and the experiment doc says the matcher and stdin shape are unverified in a running IDE. State the manual fallback (`pnpm verify:cartridge <slug>`) in the Power README and the skills.
12. **WRITEUP feature table is stale** — the Custom MCP server row still says "planned" and still lists `apply_edit` and `list_vocabulary`; Powers, Kiro CLI and headless mode are "planned" although #139, #141 and #142 used all three. Only the Hooks row was updated.
13. **Steering change not logged** — the "Path S: single-agent tasks" section was removed from `.kiro/steering/task-workflow-trigger.md` in this range with no BUILD_LOG entry; the only trace is a parenthesis in a `spec-task-runs.md` row. Add a `[correction]` entry.
14. **`architecture.md` contradicts the shipped MCP server** — it lists `render_ascii_preview`, `apply_edit` and `list_vocabulary`; the server ships eight different tools. R14.5 wants the doc updated in the same change.
15. **Showcase tests were written after the code** — #143 records that `game.test.ts` never had a red run, against R14.1 and step 3 of `create-game`. Note it for the 6.9 phase review so the proof is not read as test-first.
16. **`moon-drifter` collisions ignore the wrap seam** — gem pickup and rock hits compare raw pixel deltas (`Math.abs(px - gemX) < 7`), so a gem or rock straddling the x or y seam is missed and the ship passes through it at the edge. Compare wrapped distances.
17. **The code-cartridge title limit is spelled twice with unrelated constants** — `cartridge.ts` uses `LIMITS.screenTilesX` (20) and `scaffold-cartridge.ts` uses `SCHEMA_LIMITS.titleLengthMax` (20). They agree by coincidence; if either moves, `isCodeCartridge` and the scaffold diverge silently.
18. **`logsRun` counts fast-check shrink runs** — `randomLogs` increments `h.stats.logs` inside the property, so the reported log count mixes the two fixed logs with every generated and shrunk attempt. Count accepted runs if the number is meant to be read.
19. **BUILD_LOG screenshot note is stale** — #143 says the moon-drifter screenshot is "to be saved by the human" while commit 838d889 committed it at exactly the path the entry names.
20. **The steering grep bans the bare word "Power"** — `dev-kit-isolation.test.ts` fails if `console-spec.md` or `ai-edit-rules.md` ever contains "Power", a word the product already uses lowercase ("three levels of power"). Match on "Kiro Power" or "powers/" instead.

</details>

<details>
<summary>Details</summary>

### Four isolation layers, and the one that actually proves R1.1

R1.1 is a statement about build output, and the only check that can settle it is `prod-bundle.test.ts`, which runs a real `vite build` into a temp directory and scans every emitted file for `retrogenie.code_cartridge.v1`, `cartridges/`, `virtual:retrogenie-cartridges`, `hello-ghost` and `cart-route`. Two details make it trustworthy: it asserts that at least one `.js` file was emitted, so an empty build cannot pass the scan for the wrong reason, and it forces `NODE_ENV=production` with `VITEST=""` in the child environment, because under vitest's own `NODE_ENV=test` Vite keeps `import.meta.env.DEV` true and the dev route survives into the bundle. `VITE_PLAYTEST_BUILD=1` matches the real `apps/web` build script, so the test builds what ships.

The steering grep's banned-word list includes the bare word `Power`, which is a false positive waiting to happen: `ai-edit-rules.md` already says "your three levels of power" in lowercase, and the check passes only because `String.includes` is case-sensitive. An edit that capitalises that heading fails a Dev Kit isolation test with a message about the Dev Kit, which is the worst kind of red.

The L1 share-encoder case is weaker than it reads. It hands a fake code-cartridge object to `encodeCartridge` and accepts either a thrown error or an empty string from `toShareText`, which is a statement about today's implementation rather than about the absence of a path. R1.3 is really carried by `packages/cartridge`'s own validation, which this change does not touch.

### The cart loop stops dead, and the way back is hidden

`cart-loop.ts` takes the scheduler, the canvas draw and the host as parameters, and it draws only after `render` returns, which is what leaves the last good frame on screen when a cartridge throws (R4.6). Recovery is the gap: `fail()` sets `failure`, `start()` returns early forever after, and in `cart-route.tsx` the overlay that holds Resume and Restart renders only when `paused && errorText === null`. After a throw the page shows the error text and a dead frame, while the Restart button that would work (it bumps `attempt`, which remounts and re-runs `initial`) is off screen. The only route back is saving a file or reloading the page.

### Verify_Core: child isolation, guards, and the check that does not look at formatting

The execution half runs in a child spawned as `node --import tsx child-entry.ts` with an IPC channel and both stdio streams piped and capped at 64 KB. `runChild` never rejects: it tracks per-check `done` messages, and when the child dies or the SIGKILL timer fires it synthesises a `fail` on the first check that never reported and `skipped` for the rest, so a cartridge with a synchronous infinite loop in `step` still produces a `VerifyResult` and leaves the MCP server running (R8.9, R8.10). The healthy path costs 1.86 s against a 30 s default budget, so the timeout exists for pathological cartridges rather than for normal ones.

`guards.ts` installs its wrappers before the cartridge is imported, so a module-level `const r = Math.random` captures the wrapper, and it blames a call only when `new Error().stack` contains the cartridge folder path or its `file://` form. That is what separates a cartridge calling `Math.sin` from the console's own `fxSin` table and from fast-check's internals, and why `moon-drifter` can use `Math.abs`, `Math.max`, `Math.min` and `Math.trunc` freely while `Math.sin` would be caught.

The static half is where the gap is. `runLint` invokes `biome lint --reporter=json` and classifies each diagnostic: plugin diagnostics map to `random` when the span text contains `Math.random` and to `float_math` otherwise, and `noRestrictedGlobals` diagnostics map to `wall_clock` or `random` by the denied name. `biome lint` does not check formatting and `biome check` does. #143 is the proof that this matters: `verify_cartridge` reported all six checks green on `moon-drifter` while `biome check` found a formatting error in `art.ts`. The `create-game` skill tells Kiro to call `verify_cartridge` after every change and treat it as the gate, so the tool a cartridge author is told to trust covers two of the three gates in R14.1.

Two smaller reporting notes. `runCheck`'s catch-all clears guard hits before building the "the cartridge threw" failure, so when a cartridge both throws and reads the clock, the clock evidence is dropped. And `randomLogs` increments `logsRun` inside the fast-check property, so the count advertised in the pass result (R8.7) includes generated and shrunk attempts and reads higher than the work it implies.

### DK-P2 checks itself against the design table

The property test parses `design.md`, requires exactly 17 `F<n>` rows, and asserts for each live form that the table's Bug_Class cell and "Caught by" cell agree with the class the code reports and the checks allowed to report it, so R8.5's "caught or listed as a gap" is enforced against the document rather than against a copy of it. KG-1 and KG-2 are asserted as `ok: true` with a `knownGap` marker, which turns the test red on purpose if someone fixes them without updating the design. The generated base cartridge omits `player.y` from `hash` on purpose, which is what makes F12 (frozen step only) distinguishable from a contract-visible mutation, and each form runs both inside `step` and inside a helper `step` calls.

The fixture plumbing is the problem. Fixtures are written to `tools/retrogenie-mcp/lint-fixtures/cartridges/dkp2-<pid>-<n>/`, and `static-checks.test.ts` ends with `rmSync(FIXTURES_DIR, { recursive: true, force: true })` on that same parent directory. `verifySource` works around it by re-running up to three times when its own `index.ts` vanished mid-verify. The task 4.8 clarification had already carved out `lint-fixtures/exec/` so that "4.7's test deletes it" could not happen, and the `.gitignore` entry for it is committed but unused. Moving the DK-P2 fixtures there removes both the retry loop and the flake.

### MCP surface: eight tools, path guards, and token weight

The registry holds `validate_cartridge`, `boot_cartridge`, `render_frame`, `scaffold_cartridge`, `list_console_assets`, `render_preview`, `open_playable_preview` and `verify_cartridge`, each with a Zod object whose JSON Schema the server derives with `z.toJSONSchema`. Tool modules never import the SDK, bad input returns a tool error naming the field (R6.6), an unexpected throw is logged to stderr and returned as `isError` (R6.7), and stdout stays protocol-only on both ends: `console.log`, `console.info` and `console.debug` are replaced with stderr writers at startup, and cartridge children have their stdout piped into a capped buffer. For a server that writes files, slug handling is guarded twice: `parseSlug` enforces `^[a-z][a-z0-9]*(-[a-z0-9]+)*$` plus the schema id limit, and both `cartridgePath` and `verify/core.ts`'s `resolveSlugDir` re-resolve the target and compare `realpath` against the cartridges directory, so a symlink inside `cartridges/` pointing out of the tree is rejected rather than followed.

Robustness against the repo's own data is thinner than against tool input. `list_console_assets` walks `assets/library/**.json` with a bare `JSON.parse`, so one malformed file turns the whole call into "internal error in list_console_assets", and `listAssets` returns `[]` for any shape it does not recognise, so a file that parses but does not match the expected entry layout contributes nothing and lowers `total` with no explanation. For a tool whose job is telling Kiro what art exists, a per-file note in the payload beats the silence.

On output weight: `render_preview` defaults to `scale: 3` and `render_frame` to `scale: 2`, so a routine playtest call returns a 480×432 PNG as base64 plus 80×72 ASCII. DK-P3 pins the pixels at scale 1, so the default is a pure token choice, and a scale-1 default with explicit upscaling when a human needs to look would cost noticeably fewer tokens per playtest loop.

### The scaffold-to-preview loop has two rough edges

`scaffold_cartridge` copies the `hello-ghost` files with the slug substituted in three casings, writes into `mkdtempSync(cartridges/.tmp-<slug>-…)` and renames into place, and removes the temp folder on its error path. A crash or kill between `mkdtemp` and `rename` still leaves `.tmp-<slug>-XXXXXX` with an `index.ts` inside `cartridges/`. `cartridge-health.test.ts` filters dot-prefixed names and survives it; the CLI does not, because `listAllSlugs` and `listChangedSlugs` call `parseSlug` on the folder name and let it throw, so `pnpm verify:cartridge --all` and the hook's `--changed` abort with exit 2 and verify nothing, which is the opposite of what a health command should do when it meets one odd directory.

The dev plugin computes the slug list inside `load()` for `virtual:retrogenie-cartridges` and registers no watcher, `handleHotUpdate` or invalidation, while `createPingMiddleware` calls `listCartridgeSlugs` on every request. The two therefore disagree in the window right after a scaffold: `open_playable_preview` sees the new slug through the ping and returns `http://localhost:5173/?cart=<slug>`, while the route resolves `cartridgeLoaders` from the cached virtual module and can answer "Cannot find cartridge" with the new slug missing from its known list. The error screen makes that debuggable (and renders every message through `textContent`, so a thrown cartridge message cannot inject markup), but step one of the advertised workflow should not be able to disagree with itself.

### The Power does not work as committed

R11.7 asks that `mcp.json` locate the server without an absolute user path "in the way that works from the installed location", and the design named the fallback: `RETROGENIE_ROOT` in `mcp.json`'s `env`, read by a small wrapper, with no absolute path in the repo. `paths.ts` already implements the repo-root half (`repoRoot()` honours `RETROGENIE_ROOT`) and the launcher resolves its own location from `import.meta.url`, so only the `args` path depends on the working directory.

What is committed is the plain relative form:

```json
{ "mcpServers": { "retrogenie-devkit": { "command": "node", "args": ["tools/retrogenie-mcp/bin/retrogenie-mcp.mjs"] } } }
```

BUILD_LOG #142 records what happened on install: Kiro copied the Power to `~/.kiro/powers/installed/retrogenie-dev-kit/`, the loader ignored `mcp.json` because it lacked `"$schema"` and `"type": "stdio"`, and the relative `args` path could not resolve from there. All three were fixed in the installed copy with an absolute checkout path, and the entry states that the repo copy was left relative "to keep `tests/power-manifest.test.ts` green". So the repository holds a Power manifest known not to start, a test that pins the non-working shape (`isAbsolute(script)` must be false and the path must exist from the repo root), and a `power-content` URL allow-list covering `README.md` and `plugin.json` but not `mcp.json`, which means adding the `$schema` key the loader needs would fail that test too. Two of the three missing pieces, `"type": "stdio"` and `"$schema"`, need no absolute path at all; only the root location needs the env-var fallback. `docs/deferred.md` covers making the Power work *outside* a RetroGenie checkout (task 7.4), a different problem that does not record this one.

The rest of the Power holds up: the seven activation keywords from the design, skills that name every Bug_Class with hints matching the classes the Verify_Core emits, a README whose first paragraph states the checkout-only limitation, a content test that greps for user paths and secret-shaped strings, and `power-sync.test.ts` comparing the bundled `sprite-artist` with `.kiro/skills/sprite-artist` byte for byte and naming the first differing file.

### moon-drifter as proof, and what its log admits

The cartridge answers R12.3 in code, not just in prose: fixed-point position and velocity at 256 units per pixel, a 256-step angle, thrust through the console's `fxSin`/`fxCos`, `Math.trunc` cutting toward zero so left and right behave alike, a speed cap, positive-modulo wrap on both axes, and all 16 ship headings rasterised in `art.ts` from the same trig table. `hash` covers every state field including `rng`, `frame` and `prevInput` plus each rock's components, so the contract check has something real to compare, and the static sky is precomputed into a module-level array that `render` only reads.

Collisions compare raw pixel deltas, so the wrap seam is invisible to them: a gem at x=2 and a ship at x=158 are 156 apart by subtraction and never collide, and the same holds for rocks, so the ship is safe while crossing an edge.

The log is candid about process rather than code. #143 states that tests were written after the implementation, so there was no red run, which contradicts R14.1 and step 3 of the skill the session was following, and that verify's lint step missed a formatting error. The fix-loop table R12.4 requires exists with a single "none" row, satisfying the requirement vacuously. The entry also still says the playtest screenshot is "to be saved by the human" although commit 838d889 committed it at that exact path.

### Repo hygiene the Dev Kit changed

The Biome additions are five new overrides: the determinism grit plugin and `**` ban extended to `cartridges/**` and `packages/devkit/src/**`, a denied-globals block for the same globs covering clocks, `crypto`, DOM globals and Node globals, a test-file variant that keeps the clock and random bans while dropping the Node bans, the `apps/web/src/**` import bans, and the `src/dev/**` plus `main.tsx` exemption. They work because each later block restates the full option set instead of relying on merge semantics, which is the thing to remember when editing them.

`cartridges/` becomes a pnpm workspace with exactly two dependencies, and `cartridges-workspace.test.ts` locks that down by asserting `devDependencies` is `undefined`. That assertion is load-bearing in an unintended way: `moon-drifter/game.test.ts` imports `vitest`, and the cartridge tsconfig includes `./**/*.ts`, so both the test run and `verify_cartridge`'s typecheck resolve `vitest` by walking up to the root `node_modules`. It is one pnpm layout change away from a scaffolded cartridge failing its own typecheck for a reason invisible from the cartridge folder. In the same area, the code-cartridge title limit is spelled twice with unrelated constants: `LIMITS.screenTilesX` in devkit (which may not import the schema) and `SCHEMA_LIMITS.titleLengthMax` in the scaffold tool, both 20 today.

### Logging and doc drift

The evidence trail is strong where it reports failure: #137 names the `import.meta.glob` bug only a browser could show, #139 names `tsx: not found` in the root script that the headless CLI run caught, #142 names the plugin loader rejecting `mcp.json`, and `experiments/hook-types.md` cites the docs line saying File Save hooks do not fire for manual editor saves and admits the matcher and stdin shape were never observed in a running IDE. That last limitation means the hook does not do what a developer would assume from R10.1, so it belongs in the Power README and the skills, not only in an experiment file.

Three doc items lag the code. The WRITEUP feature coverage table, which `kiro-logging.md` requires updating the first time a feature is used, still marks the custom MCP server, Powers, Kiro CLI and headless mode "planned" and still describes the server by a tool list (`apply_edit`, `list_vocabulary`) this change did not build; only the Hooks row gained an entry. `docs/architecture.md` repeats that stale tool list. And `.kiro/steering/task-workflow-trigger.md` lost its entire "Path S: single-agent tasks" section in this range, exactly the kind of steering change `kiro-logging.md` wants a `[correction]` entry for; the only record is "(1.1, Path B after Path S was removed)" inside a run-log row.

</details>

<details>
<summary>File map</summary>

- `packages/devkit/src/{cartridge,frozen-step,sprite,window,assets,script}.ts` plus `testing/` — cartridge type and shape check, snapshot-based mutation guard, tile and window helpers, pure asset loader, input-script parser, fast-check generators.
- `apps/web/src/sim-host.ts`, `src/game-host.ts` — generic 60 Hz host; the Arcade host becomes a wrapper.
- `apps/web/src/dev/{cart-route.tsx,cart-loop.ts,cart-params.ts,cart-error-screen.tsx}`, `vite-dev-cartridges.ts`, `src/main.tsx` — dev-only `?cart=<slug>` route, frame loop, param parsing, error screen, virtual cartridge module and ping endpoint.
- `tools/retrogenie-mcp/src/verify/*` — Verify_Core: static checks, runtime guards, child process, execution checks, report, CLI.
- `tools/retrogenie-mcp/src/tools/*`, `server.ts`, `registry.ts`, `png.ts`, `ascii.ts`, `scale.ts`, `dev-server.ts`, `recipe-input.ts`, `paths.ts` — the eight MCP tools and their shared plumbing.
- `cartridges/hello-ghost/*`, `cartridges/moon-drifter/*` — starter and showcase cartridges.
- `powers/retrogenie-dev-kit/*` — `plugin.json`, `mcp.json`, README, `create-game`, `playtest-and-polish`, bundled `sprite-artist`.
- `tests/{cartridge-health,dev-kit-isolation,dev-kit-lint,cartridges-workspace,power-manifest,power-content,power-sync,verify-hook}.test.ts` — repo-level gates.
- `biome.json`, `pnpm-workspace.yaml`, `package.json`, `.kiro/settings/mcp.json`, `.kiro/hooks/verify-cartridge-on-save.json` — lint overrides, workspace entry, `verify:cartridge` script, server registration, save hook.
- `docs/kiro/{BUILD_LOG.md,WRITEUP.md,spec-task-runs.md,experiments/*}`, `.kiro/specs/dev-kit/{tasks.md,tasks.meta.json,clarifications.md}` — evidence and spec bookkeeping.

Full diff: `git diff 2f9ae85fffba49958bc508a86fe268400d7d81dd..HEAD`

</details>
