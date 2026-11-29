# Final consolidated issues report — RetroGenie Dev Kit: devkit package, generic sim host, dev cartridge route, MCP server, Power, and the moon-drifter showcase (Whole Dev Kit diff: git diff 2f9ae85fffba49958bc508a86fe268400d7d81dd..HEAD (commit before dev-kit task 1.1), reviewed against requirements R1 to R12 in .kiro/specs/dev-kit/requirements.md and the injection table in .kiro/specs/dev-kit/design.md. Include the showcase cartridge cartridges/moon-drifter and the fix-loop log entries in docs/kiro/BUILD_LOG.md. Out of scope: other specs.)

Issues are sorted from highest to lowest combined importance/confidence.

---

## 1. Power's committed MCP config cannot start the server after install

**Severity: High**

- **User impact:** A developer who installs the RetroGenie Dev Kit Power gets the skills but no MCP tools. The Power-only workflow (scaffold, verify, preview) does not work from version-controlled files. The only working setup was a hand edit under `~/.kiro/powers/installed/` that nobody can reproduce from the repo.
- **Issue:** `powers/retrogenie-dev-kit/mcp.json` has only `command: "node"` and a repo-relative `args` path (`tools/retrogenie-mcp/bin/retrogenie-mcp.mjs`). BUILD_LOG #142 records three blockers. The loader ignored the file without `"$schema"` and `"type": "stdio"`, and the relative path cannot resolve from the installed copy. The fix went only into the installed copy, and the repo copy was left in the broken shape to keep `tests/power-manifest.test.ts` green. That test pins the non-working shape (it resolves the argument from the repo root, and `isAbsolute(script)` must be false). The `power-content` URL allow-list also does not cover `mcp.json`, so adding `$schema` would fail it. The design's `RETROGENIE_ROOT` fallback was never built, although `paths.ts` already honours the variable. `docs/deferred.md` has no row for this gap. Its only related row, task 7.4 (Power outside a RetroGenie checkout), is a different problem, and R14.6 expects either a row or a decision.
- **Recommendation:** Add `"$schema"` and `"type": "stdio"` to `mcp.json`. Locate the server without a committed user path, using the `RETROGENIE_ROOT` env fallback with a small wrapper, or a supported workspace-root placeholder. Extend the `power-content` allow-list for `$schema`. Change `power-manifest.test.ts` to test a copied installation directory instead of the source checkout. If any part is postponed, record it in `docs/deferred.md` and `decisions.md`.

## 2. Frozen_Step mutates the caller's state before it throws

**Severity: High** · *(cluster: Frozen_Step integrity — see also #4)*

- **User impact:** When a cartridge illegally writes to its state inside `step`, the guard reports the error but the caller's state object has already been changed. Anything that continues after the error (repeat runs, fix loops, the contract check) works on corrupted state. The guarantee that verify detects a mutation without disturbing the run does not hold.
- **Issue:** `frozenStep` in `packages/devkit/src/frozen-step.ts` (around lines 276-278) snapshots the state and then passes the caller's original object to `sim.step`. It calls `diffState` only after the step returns. A write such as `state.player.x = …` therefore stays applied after the wrapper throws. This contradicts R2.5 and the design statement that the caller's state is never changed. Existing tests check preservation only for a clean step. The mutation cases assert the error but not the state left behind.
- **Recommendation:** Run `step` against an isolated working clone and compare that clone with the pre-step snapshot. Never hand caller-owned state to the guarded simulation. Add a regression test that triggers a nested write and then asserts that the original object is unchanged in value and in reference structure.

## 3. Input scripts can exceed the frame limit in total and allocate unbounded memory

**Severity: Medium**

- **User impact:** A script such as `wait 36000; wait 36000` is accepted and expands to 72,000 frames, past the documented ten-minute bound. Longer scripts can make the long-lived MCP server allocate a very large buffer. Schema-valid input can exhaust the server's memory before it returns an error, so an MCP session can be lost mid-work.
- **Issue:** `parseFrameCount` in `packages/devkit/src/script.ts` rejects a single statement above `MAX_SCRIPT_FRAMES` (36,000). `scriptToLog` (around lines 158-161) sums all accepted statements and calls `new Uint8Array(total)`. `boot_cartridge`, `render_frame` and `render_preview` truncate only afterwards. All three tool schemas declare `script: z.string().optional()` with no length limit.
- **Recommendation:** Enforce the cumulative limit during parsing and report the statement that crosses it. Cap the script text length in each Zod tool schema. Add a test with two individually valid statements whose sum exceeds `MAX_SCRIPT_FRAMES`.

## 4. Frozen_Step's graph diff misses reference-topology changes

**Severity: Medium** · *(cluster: Frozen_Step integrity — see also #2)*

- **User impact:** A cartridge can break shared references in its state, for example by replacing one of two aliased objects with a deep-equal clone. Verify reports success, yet the cartridge's hidden state has changed. Real bugs in hidden state can pass the guard that is meant to catch them.
- **Issue:** `diffState` in `packages/devkit/src/frozen-step.ts` (around lines 198-201) records a snapshot-to-live mapping and overwrites it when the same snapshot node later appears with a different live node. From `{ a: shared, b: shared }`, a step that replaces `b` with an equal clone passes. `state.a === state.b` flips from true to false with no error. The same gap applies to Map keys, Set members and cycle edges. F12 and the random-log mutation path depend on this guard.
- **Recommendation:** Track both snapshot-to-live and live-to-snapshot mappings and reject any node that maps to a second counterpart (a bijection). Add regression tests for a broken shared reference, a changed cycle edge, Map keys and Set members.

## 5. `verify_cartridge` lint check ignores formatting, so a verified cartridge can fail the repo gate

**Severity: Medium**

- **User impact:** A developer is told to treat `verify_cartridge` as the gate, but a cartridge can pass all six checks and still fail `biome check` on formatting. This happened to moon-drifter (BUILD_LOG #143), so the "verified" result is misleading and the failure appears only later at commit or CI time.
- **Issue:** `runLint` in the Verify_Core runs `biome lint --reporter=json`. That command does not check formatting, and `biome check` does. The `create-game` skill tells Kiro to call `verify_cartridge` after every change and trust it. As a result, verify covers only two of the three gates named in R14.1.
- **Recommendation:** Run `biome check` (or lint plus format) in `runLint` and classify formatting diagnostics. If that is deliberately postponed, state in the `create-game` skill that verify does not cover formatting and that `biome check` must be run too.

## 6. Cartridge health test pins the exact folder set, so scaffolding breaks the repo test run

**Severity: Medium**

- **User impact:** The Dev Kit's first step, `scaffold_cartridge`, turns the repo test run red before the developer has written any game code. New cartridges look like they break the repo.
- **Issue:** `tests/cartridge-health.test.ts` asserts `expect(listCartridgeFolders()).toEqual(EXPECTED_CARTRIDGES)`. R12.7 requires only that every cartridge folder verifies.
- **Recommendation:** Keep a check that the showcase cartridges exist, but replace the equality assertion with "every folder under `cartridges/` passes verify".

## 7. `verify:cartridge --all` and `--changed` abort on a single non-slug folder

**Severity: Medium**

- **User impact:** After an interrupted scaffold, a leftover `.tmp-<slug>-XXXXXX` folder makes `pnpm verify:cartridge --all` and the save hook's `--changed` exit with code 2. Nothing is verified, including the healthy cartridges.
- **Issue:** `scaffold_cartridge` creates `cartridges/.tmp-<slug>-XXXXXX` with `mkdtempSync` and renames it into place. A crash between those steps leaves the folder with an `index.ts`. `listAllSlugs` and `listChangedSlugs` call `parseSlug` on every folder name and let it throw. `cartridge-health.test.ts` filters dot-prefixed names, but the CLI does not.
- **Recommendation:** Skip names that fail `parseSlug` (or start with `.`) in both list functions. Optionally print a warning that names the skipped folder.

## 8. Dev cartridge list goes stale after scaffolding, so the preview URL can fail

**Severity: Medium**

- **User impact:** Right after `scaffold_cartridge`, `open_playable_preview` can return a `?cart=<slug>` URL that the dev route rejects with "Cannot find cartridge" until the dev server restarts. The first step of the advertised workflow disagrees with itself.
- **Issue:** `devCartridgesPlugin.load()` computes the slug list for `virtual:retrogenie-cartridges` once. It registers no watcher, `handleHotUpdate` or invalidation. `createPingMiddleware` (`/__retrogenie/ping`) recomputes the list on every request, so the two sources disagree after a scaffold.
- **Recommendation:** Invalidate the virtual module when a `cartridges/*/index.ts` is added or removed, for example with a watcher or `handleHotUpdate` hook. As a fallback, have the skill tell the developer to restart the dev server after scaffolding.

## 9. Cart error screen offers no way back to a working game

**Severity: Medium**

- **User impact:** When a cartridge throws in `step` or `render`, the developer sees the error text and a frozen last frame, with no Restart or Resume button. The only ways out are saving a file or reloading the page.
- **Issue:** `createCartLoop` in `apps/web/src/dev/cart-loop.ts` latches `failure` in `fail()`, and `start()` returns early from then on. In `cart-route.tsx` the overlay holding Resume and Restart renders only when `paused && errorText === null`. The existing Restart button, which bumps `attempt` and remounts, is therefore hidden on the error screen.
- **Recommendation:** Render the existing Restart button on the error screen (the one that bumps `attempt`).

## 10. The save hook does not fire on a human save and verifies more than the saved cartridge

**Severity: Medium**

- **User impact:** A developer who edits a cartridge in the editor and saves gets no automatic verification, contrary to what R10.1 suggests. They may believe the cartridge was checked when it was not.
- **Issue:** The `PostFileSave`-style hook fires only for Kiro's own saves. `--changed` verifies every dirty cartridge rather than the saved one. The experiment doc `experiments/hook-types.md` admits the matcher and stdin shape were never observed in a running IDE. That limitation is recorded only in the experiment file, not in the Power README or the skills.
- **Recommendation:** State in the Power README and in both skills that the hook covers only agent saves, and give the manual fallback `pnpm verify:cartridge <slug>`. Verify the matcher and stdin shape in a running IDE, or log the gap as deferred.

## 11. DK-P2 property test writes fixtures into a directory another test deletes

**Severity: Low**

- **User impact:** The property test can flake when it runs in parallel with the static-checks tests. The retry loop hides the race instead of removing it, so a rare failure is harder to diagnose.
- **Issue:** `static-checks.test.ts` ends with `rmSync(lint-fixtures/cartridges, { recursive: true, force: true })`. `verify.prop.test.ts` writes its `dkp2-<pid>-<n>` fixtures into that same directory and survives only because `verifySource` re-runs up to three times when `index.ts` vanishes. The task 4.8 clarification already named `lint-fixtures/exec/` for this purpose, and its `.gitignore` entry is committed but unused.
- **Recommendation:** Move the DK-P2 fixtures to `lint-fixtures/exec/` and remove the retry loop.

## 12. `list_console_assets` silently drops or hard-fails on odd library JSON

**Severity: Low**

- **User impact:** If an asset library file has an unexpected shape, the tool quietly reports fewer assets than exist, so Kiro may conclude that art is missing. If a file is malformed, the whole call fails with a generic "internal error".
- **Issue:** `listAssets` returns `[]` for any shape it does not recognise, which lowers `total` with no explanation. The tool walks `assets/library/**.json` with an uncaught `JSON.parse`, so one bad file fails the entire call.
- **Recommendation:** Wrap each file in a try/catch and report per-file problems in the payload (file name and reason) while returning the assets that did load.

## 13. Cartridge test files resolve `vitest` through an undeclared dependency

**Severity: Low**

- **User impact:** A scaffolded cartridge's typecheck and tests work only because `vitest` is hoisted to the root `node_modules`. A pnpm layout change could break them for a reason that is invisible from the cartridge folder.
- **Issue:** `cartridges/moon-drifter/game.test.ts` imports `vitest`, and the cartridge tsconfig includes `./**/*.ts`. `cartridges/package.json` declares only console and devkit, and `cartridges-workspace.test.ts` asserts that `devDependencies` is `undefined`.
- **Recommendation:** Declare `vitest` as a devDependency of `cartridges/` and update the workspace test. Alternatively, keep test files out of the cartridge tsconfig.

## 14. moon-drifter collisions ignore the screen-wrap seam

**Severity: Low**

- **User impact:** A player crossing a screen edge passes through gems and rocks that straddle the seam, so pickups are missed and the ship is safe at the edge. The game still plays, but the wrap-around feels inconsistent.
- **Issue:** Gem pickups and rock hits compare raw pixel deltas (for example `Math.abs(px - gemX) < 7`). A gem at x=2 and a ship at x=158 are 156 apart by subtraction, so they never collide even though they are 4 pixels apart on the wrapped screen. The same applies on the y axis and to rocks.
- **Recommendation:** Compare wrapped distances, taking the shorter of the direct and wrapped delta on each axis, and add a test at the seam.

## 15. WRITEUP feature table and `architecture.md` are stale against the shipped Dev Kit

**Severity: Low**

- **User impact:** Judges and readers see "planned" for features that shipped, and a tool list that does not match the server. This understates the Kiro usage that `kiro-logging.md` wants shown.
- **Issue:** The `docs/kiro/WRITEUP.md` feature table still marks the custom MCP server, Powers, Kiro CLI and headless mode as "planned". It still lists `apply_edit` and `list_vocabulary`, which do not exist. BUILD_LOG #139, #141 and #142 used all of those surfaces. Only the Hooks row was updated. `docs/architecture.md` also lists `render_ascii_preview`, `apply_edit` and `list_vocabulary`, while the server ships `validate_cartridge`, `boot_cartridge`, `render_frame`, `scaffold_cartridge`, `list_console_assets`, `render_preview`, `open_playable_preview` and `verify_cartridge`. R14.5 expects the doc to change in the same change.
- **Recommendation:** Update the WRITEUP rows to reflect actual use, and replace the tool list in both documents with the eight shipped tools.

## 16. Steering file lost its "Path S" section with no BUILD_LOG entry

**Severity: Low**

- **User impact:** A change to how tasks are run is untraceable for judges and for future sessions. This is the kind of steering correction the logging rule asks to be recorded.
- **Issue:** The "Path S: single-agent tasks" section was removed from `.kiro/steering/task-workflow-trigger.md` in this range. The only trace is the parenthesis "(1.1, Path B after Path S was removed)" in a `spec-task-runs.md` row.
- **Recommendation:** Add a `[steering]` `[correction]` BUILD_LOG entry that explains why Path S was removed and which commit did it.

## 17. Showcase tests were written after the code

**Severity: Low**

- **User impact:** The test-first proof for the showcase is weaker than it appears. A reader of the evidence could take the green tests as evidence of the spec's test-first pipeline.
- **Issue:** BUILD_LOG #143 states that `cartridges/moon-drifter/game.test.ts` never had a red run. This is against R14.1 and step 3 of the `create-game` skill that the session was following.
- **Recommendation:** Keep the honest note, and point to it in the task 6.9 phase review so the proof is not read as test-first. For later cartridges, commit the tests before the implementation.

## 18. Steering isolation grep bans the bare word "Power"

**Severity: Low**

- **User impact:** An ordinary edit to `console-spec.md` or `ai-edit-rules.md` can fail a Dev Kit isolation test with a message about the Dev Kit, even though the edit has nothing to do with it.
- **Issue:** `dev-kit-isolation.test.ts` fails if either genie steering file contains "Power". The product already uses "power" in lowercase (for example "your three levels of power" in `ai-edit-rules.md`). The test passes today only because `String.includes` is case-sensitive, so capitalising that heading would turn it red.
- **Recommendation:** Match on more specific terms such as "Kiro Power", "powers/" or "retrogenie-dev-kit".

## 19. Verify reports inaccurate counts and drops evidence on throw

**Severity: Low**

- **User impact:** The "27 logs" figure in a passing result reads higher than the real number of input logs. When a cartridge both throws and reads the clock, the developer sees only the throw and misses the clock bug until the next run.
- **Issue:** In the Verify_Core, `randomLogs` increments `h.stats.logs` inside the fast-check property, so the count in the pass result (R8.7) includes generated and shrunk attempts together with the two fixed logs. `runCheck`'s catch-all clears guard hits before it builds the "cartridge threw" failure, so clock or random evidence is discarded.
- **Recommendation:** Count accepted runs only, or relabel the figure as "runs". Keep the guard hits in the failure report when the cartridge also throws.

## 20. The code-cartridge title limit is defined twice with unrelated constants

**Severity: Low**

- **User impact:** None today, because both values are 20. If either limit changes, a cartridge could pass `isCodeCartridge` but not scaffold, or the reverse, with no test pointing to the cause.
- **Issue:** `packages/devkit/src/cartridge.ts` uses `LIMITS.screenTilesX`, because devkit may not import the schema. `scaffold-cartridge.ts` uses `SCHEMA_LIMITS.titleLengthMax`. They agree only by coincidence.
- **Recommendation:** Add a test that asserts the two values are equal, or derive one from the other in the tool layer, where importing both is allowed.

## 21. BUILD_LOG #143 says the moon-drifter screenshot is still to be saved

**Severity: Low**

- **User impact:** The log contradicts the repo state, so a reader may think the in-play screenshot evidence is missing.
- **Issue:** BUILD_LOG #143 says the screenshot is "to be saved by the human". Commit 838d889 already committed it at the path the entry names.
- **Recommendation:** Add a short correction entry (the log is append-only) that says the screenshot was committed in 838d889 and gives its path.
