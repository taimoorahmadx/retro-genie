# RetroGenie developer tier, verifier, Power, and Moon Drifter showcase

## Summary

The change adds TypeScript code cartridges, a generic simulation host, a dev-only browser route, eight MCP tools, isolated verification and preview processes, a Kiro Power, and the Moon Drifter showcase. The architecture generally follows the Dev Kit design: production isolation is layered, Arcade games keep a thin host wrapper, and cartridge checks run outside the long-lived MCP server. Three **confirmed** blockers remain: the checked-in Power cannot start its MCP server after installation, Frozen_Step violates its caller-state contract, and input scripts have no cumulative frame bound. **Watch for:** **confirmed** installed-Power launch failure, **confirmed** Frozen_Step caller corruption and alias-detection gaps, and **confirmed** unbounded cumulative script expansion in the MCP process.

**Verdict**: NEEDS_CHANGES

## High-level view

The developer tier is separated from the consumer app through a dev-only dynamic route, a serve-only Vite module, import restrictions, and a production-bundle scan. `createGameHost` delegates to `createSimHost`; DK-P1 compares that host with the independent console runner rather than with another wrapper around the same loop.

The Devkit package covers code-cartridge shape validation, tiles, windows, asset lookup, scripts, and state-mutation detection. **Confirmed:** `frozenStep` passes the caller’s original object to cartridge code and compares only afterward, so a failing step has already modified the caller; its graph comparison also misses some observable reference-topology changes.

The verifier combines typecheck and Biome diagnostics with guarded execution, two-run contract checks, render replay, frozen-state runs, and fixed-seed fast-check logs in a killable child process. The live DK-P2 scope matches the D-119 amendment: F3, F5, F10, F12, F16, and F17 cover every Bug_Class, while known and deferred gaps remain named in the design.

The MCP surface validates recipes and slug paths, returns structured errors, and isolates code-cartridge execution. **Confirmed:** scripts cap each statement at 36,000 frames but not the sum; `scriptToLog` allocates the full sum in the server process, and all script-accepting tools expose an unbounded `z.string()`.

The Power contains the intended create and polish skills. **Confirmed:** its committed `mcp.json` does not work after Kiro copies the Power. The BUILD_LOG records that the real install needed extra schema/type fields and a manually inserted absolute checkout path, while the repository retained the broken relative form.

Moon Drifter supplies the required non-Arcade rotate-and-thrust mechanic, fixed-point motion, seeded state, original assets, a passing Verify_Core run, and a completed human playtest. Its fix-loop table accurately records that verification passed on the first call; the separate Biome formatting correction is also disclosed.

<details>
<summary>Issues (4)</summary>

1. **Confirmed: Frozen_Step corrupts caller state** — `frozenStep` runs `step` against the original object, so a detected mutation remains applied after it throws. Run cartridge code against an isolated working clone and add a regression test that the original remains unchanged on failure.
2. **Confirmed: Alias rewrites bypass mutation detection** — `diffState` can accept replacement of a shared reference with a deep-equal clone, even though reference equality changed. Enforce a bijection between snapshot and live graph nodes and test shared references, Map keys, Set members, and cycles.
3. **Confirmed: Cumulative scripts exceed the frame limit** — individually valid statements can sum past 36,000 frames and trigger a large `Uint8Array` allocation in the MCP process. Reject cumulative overflow during parsing and bound script text in each Zod tool schema.
4. **Confirmed: Installed Power cannot launch its MCP server** — the checked-in MCP entry lacks the fields the Agent Plugins loader required and resolves its script relative to the copied Power. Add a valid stdio configuration with a supported workspace-root locator, then test a copied installation rather than the source checkout.

</details>

<details>
<summary>Details</summary>

## Frozen_Step throws after caller state is already mutated

`frozenStep` snapshots the state, passes that same object to `sim.step`, and calls `diffState` only after the step returns (`packages/devkit/src/frozen-step.ts:276-278`). **Confirmed:** if cartridge code writes `state.player.x`, the wrapper throws but leaves the new value in place. This contradicts R2.5 and the design’s statement that the caller’s state is never changed. Tests check caller preservation only for a clean step; mutation cases assert the error path but not the state left behind.

Run `step` against an isolated working clone, compare that graph with its pre-step snapshot, and never pass caller-owned state to the guarded simulation. Add a regression case that catches a nested write and then asserts the original object is byte-for-byte and reference-for-reference unchanged.

## Shared-reference replacement escapes diffState

The graph comparison records `snapshot object -> live object`, but overwrites that mapping if the same snapshot node later appears with a different live node (`packages/devkit/src/frozen-step.ts:198-201`). **Confirmed:** starting from `{ a: shared, b: shared }`, a step can replace `b` with a deep-equal clone. Both branches compare equal, no error is reported, and `state.a === state.b` silently changes from true to false. Equivalent gaps apply to Map keys, Set members, and cycle edges.

Track both snapshot-to-live and live-to-snapshot mappings and reject either side mapping to a second node. Add regression cases for a broken shared reference and a changed cycle edge.

## Verification coverage depends on the Frozen_Step fix

The Verify_Core orders static checks before one isolated execution child and converts hangs, crashes, and `process.exit` into failed checks. Runtime guards are installed before cartridge import, so bracket access and captured globals can still be attributed to cartridge source.

The reduced DK-P2 property matches the approved amendment rather than claiming all 17 forms are live. F3 covers bracket-spelled random access, F5 wall time, F10 exponentiation through lint, F12 hash-omitted mutation, F16 step-driven hidden render state, and F17 unknown hidden-state nondeterminism. KG-1 and KG-2 are asserted as known gaps; KG-3, KG-4, and the deferred spellings remain documented. F12 and the random-log mutation path rely on Frozen_Step, so the two defects above weaken the verifier’s guarantee beyond the injected case currently tested.

## Input scripts can exceed the documented ten-minute bound

`parseFrameCount` rejects one statement above `MAX_SCRIPT_FRAMES`, but `scriptToLog` sums all accepted statements and constructs `new Uint8Array(total)` (`packages/devkit/src/script.ts:158-161`). **Confirmed:** `wait 36000; wait 36000` produces 72,000 frames even though the design caps a whole script at 36,000. Longer valid scripts can request a large allocation before `boot_cartridge`, `render_frame`, or `render_preview` truncates the log to the requested frame.

This allocation happens in the long-lived MCP process. The three public schemas use `script: z.string().optional()` without a text-size limit, so schema-valid input can consume memory before the server returns an error. Enforce the cumulative limit while parsing, report the statement that crosses it, cap script text in the Zod schemas, and test two individually valid statements whose sum exceeds `MAX_SCRIPT_FRAMES`.

## Installed Power cannot launch the checked-in MCP configuration

The Power’s `mcp.json` contains only `command: "node"` and a repository-relative argument (`powers/retrogenie-dev-kit/mcp.json:2-5`). **Confirmed:** BUILD_LOG entry #142 says the Agent Plugins loader ignored the server without `"$schema"` and `"type": "stdio"`. Kiro also copied the Power under `~/.kiro/powers/installed`, where `tools/retrogenie-mcp/bin/retrogenie-mcp.mjs` no longer resolves. The proof succeeded only after the installed copy received an absolute checkout path, and the log says the repository copy was left relative to keep its test green.

A fresh install therefore exposes skills but not tools, so the Power-only proof is not reproducible from version-controlled files. The manifest test reinforces the wrong behavior by resolving the argument from the repository root. Add the required Agent Plugins fields, use a supported workspace-root placeholder or environment expansion without committing a user path, and run the integration test from a copied Power directory.

## Moon Drifter proof and fix-loop evidence

Moon Drifter keeps motion, angle, PRNG state, timers, input history, and moving rocks in `DrifterState`, with those gameplay fields included in its hash. The README identifies rotate-and-thrust inertia and wrap-around as mechanics the Arcade engine cannot express.

The BUILD_LOG reports all six Verify_Core checks passing on the first call over 6,740 frames and 27 logs, with no failed verification loop. It separately records the formatting correction that `biome check` found after verifier lint passed. The human playtest covered turn, thrust, inertia, wrap, collection, collisions, lose, and restart, and the in-play screenshot is committed.

## Test evidence and review boundary

The diff includes focused unit suites, three live properties, a production build scan, stdio smoke coverage, cartridge health checks, Power checks, and human evidence for the route, MCP registration, Power activation, and Moon Drifter. **Not tested in this review pass:** the full repository suite, root typecheck, and root lint were not rerun; task 6.9’s cheap gates should run after the blocking fixes. The one-line compatibility correction in `tests/genre-health.prop.test.ts` belongs to another feature area and was not behaviorally reviewed.

</details>

<details>
<summary>File map</summary>

- `.kiro/hooks/verify-cartridge-on-save.json`, `.kiro/settings/mcp.json` — register save-time verification and the workspace MCP server.
- `.kiro/specs/dev-kit/{clarifications.md,tasks.md,tasks.meta.json}`, `.kiro/steering/task-workflow-trigger.md` — record task decisions, completion state, and workflow cleanup.
- `apps/web/src/{sim-host.ts,game-host.ts,main.tsx}`, `apps/web/src/dev/**`, and related tests/config — generalize the host and add the dev-only route, loader, hot reload, ping endpoint, and production isolation checks.
- `biome.json`, `apps/web/package.json`, `apps/web/tsconfig.json` — add determinism/import boundaries and web test support.
- `packages/devkit/**` — add cartridge types, frozen-state checks, sprite/window/assets/script helpers, testing generators, and tests.
- `cartridges/{package.json,tsconfig.json,hello-ghost/**,moon-drifter/**}` — create the cartridge workspace, starter, and showcase.
- `tools/retrogenie-mcp/**` — add the stdio server, eight tools, verifier, isolated children, PNG/ASCII rendering, CLI, and tests.
- `powers/retrogenie-dev-kit/**` — add the Power manifest, MCP entry, create/polish skills, and bundled sprite skill.
- `tests/{cartridge-health,cartridges-workspace,dev-kit-isolation,dev-kit-lint,power-content,power-manifest,power-sync,verify-hook}.test.ts` — add cross-package health, isolation, Power, lint, and hook checks.
- `tests/genre-health.prop.test.ts` — update a pre-existing slot-size test; outside this review’s behavioral scope.
- `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` — add scripts, workspace membership, and approved dependency locks.
- `docs/kiro/**` — record runs, experiments, fix-loop/playtest evidence, write-up coverage, and the Moon Drifter screenshot.

Full diff: `git diff 2f9ae85fffba49958bc508a86fe268400d7d81dd..HEAD`

</details>
