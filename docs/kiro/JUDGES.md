# Judges: where to look
A map from each judging question to the files, log entries, and commits that answer it. Everything here was written while building. [`BUILD_LOG.md`](BUILD_LOG.md) is append-only, and its early entries are historical: where one disagrees with the code, the code is right.

## Try it
- **The app, in about a minute:** open the live app on a phone (https://try-retrogenie.vercel.app/). Tap start. Open the genie (the lamp button), type "a frog catching flies near a swamp", and play the game it builds. Tap Share to see the link and the QR code.
- **The Dev Kit, in about five minutes:** import `powers/retrogenie-dev-kit` into Kiro (steps in its [README](../../powers/retrogenie-dev-kit/README.md)), then ask Kiro for a small game. Or run `pnpm verify:cartridge moon-drifter`, then `pnpm --filter @retrogenie/web dev` and open `?cart=moon-drifter`.

## Numbers (2026-12-04)
| What | Count | Where |
|---|---|---|
| Commits | about 700 | `git log` |
| Build log entries | 157 numbered (#001 to #157), plus a few unnumbered or duplicate-numbered early ones (see the note at the top of the log) | [`BUILD_LOG.md`](BUILD_LOG.md) |
| Specs | 8 (all with requirements, design, and tasks; `star-blaster` was built directly, see #155) | `.kiro/specs/` |
| Spec task runs recorded | 121 | [`spec-task-runs.md`](spec-task-runs.md) |
| Steering files | 13, with all four inclusion modes | `.kiro/steering/` |
| Custom agents | 5 | `.kiro/agents/` |
| Workflows | 5 | `.kiro/workflows/` |
| Hooks | 4 | `.kiro/hooks/` |
| MCP servers | 3 (`retrogenie-mcp` with 8 tools, `sprite-smith`, `context7`) | `.kiro/settings/mcp.json` |
| Power | 1, with 3 skills | `powers/retrogenie-dev-kit/` |
| Decisions | 128 numbered, plus 7 locked | [`../decisions.md`](../decisions.md) |
| Test files | about 220, of which 28 are property tests | `**/*.test.ts` |
| Bugs caught by property tests | 2 (the same property, GS-P5, twice) | [`pbt-catches.md`](pbt-catches.md) |

## Q1. Kiro IDE, CLI, Web, Crew: how did they differ?
- **IDE:** almost all of the work. Spec tasks ran from the task button, and workflows ran from the orchestrator chat (entries #014, #018, #053).
- **CLI, headless:** one task of the Dev Kit spec ran `kiro-cli chat --no-interactive --trust-all-tools "Run pnpm verify:cartridge hello-ghost"`. It exited 0 with six checks passing, and it caught a real bug in the root `package.json` script that the IDE path had not hit. Entry #139, [`experiments/headless-verify.md`](experiments/headless-verify.md).
- **ACP client:** the first architecture run used Kiro through an ACP client (entry #003, "per session metadata"). Two workflow runs stalled there because the shell tool returned early on long commands. That led to the steering rule in entries #004 and #026.
- **Web and Crew:** not used. A Crew app is not part of this submission.

## Q2. Custom agents
Five agents in `.kiro/agents/`: `spec-test-writer` (property tasks), `spec-test-writer-simple`, `spec-implementer`, `spec-clarifier`, and `sprite-artist`. A task runs as tests first, written by one agent and committed, then an implementer that may not edit tests, with at most two attempts and an escalation rule (`.kiro/steering/model-routing.md`). Entries #018, #040, #041, #053, #062. The `spec-clarifier` answers the agents' questions from the spec before they reach a human (#040, #041). Entry #024 verified from session logs which model each sub-agent really ran on, and #132 found the implementer had silently been Sonnet and routed it back to Haiku.

## Q3. Hooks
Four hooks in `.kiro/hooks/`: logging after a spec task, logging when Kiro config files change or are created, and `verify-cartridge-on-save.json`, a shell-command hook that runs `pnpm verify:cartridge --changed` after Kiro saves a file under `cartridges/`. Entry #138 and [`experiments/hook-types.md`](experiments/hook-types.md) compare the hook types. The save hook fires only for saves Kiro itself makes, which the Power README states.

## Q4. Spec-driven vs vibe coding
- Eight specs, in the order in `.kiro/steering/spec-conventions.md`. Each property becomes a task and a test whose name starts with its id (for example `CF-P1`).
- **The measured experiment:** [`experiments/spec-vs-vibe.md`](experiments/spec-vs-vibe.md). Atkinson dithering through the `camera-to-sprite` spec took 45 minutes and 8 prompts. Bayer dithering by vibe took 3 minutes and 1 prompt. Both had 0 bugs found afterward. The file explains why this is not an independent comparison: the vibe run built on the spec run's pipeline and test helpers.
- **A measured failure:** the genie first let the model write whole recipes as JSON. A 6-wish evaluation failed 6 of 6, so the design changed so the model only fills a small form and code builds the game (entries #125 to #128, decisions D-109 to D-112, [`../genie-eval.md`](../genie-eval.md)). The web app itself was vibe-coded with no spec, and its pure logic is covered by tests.
- **A rewrite instead of a patch:** when the product moved from four engines to one (the Arcade pivot, D-72), the spec was rewritten and the old one archived in `docs/archive/gs-v1-four-engines/`.

## Q5. Steering
Thirteen steering files. Three had the biggest effect:
- `console-spec.md` and `ai-edit-rules.md` are both Kiro's steering and the genie's system prompt. A build step turns them into `packages/genie/generated/system-prompt.ts`, and `vocabulary-sync.test.ts` fails when the schema drifts from them (entry #072).
- `task-workflow-trigger.md` and `model-routing.md` made every spec task go through the same tests-first pipeline. They were corrected five times after Kiro improvised or ran a task twice (entries #016, #022, #030, #038, #041).
- `kiro-logging.md` made logging part of every task, which is why the build log exists.

## Q6. MCP
`retrogenie-mcp` has eight tools over the same packages the app ships. Kiro scaffolds a code cartridge, runs `verify_cartridge`, and looks at its own game through `render_preview` (a PNG and an ASCII frame) before it commits. The game `moon-drifter` was built that way and passed all six checks on the first call (entries #143, #148, `cartridges/moon-drifter/`). The server runs each cartridge in a child process killed on timeout, so a hung game cannot stop the server. A plan from another model was checked against the repo before the spec started, and about a third of its claims were wrong (entry #130). `context7` is also configured for library docs.

## Q7. Property-based testing
Live properties: GS-P1 to GS-P6 (schema and engine), CF-P1 and CF-P2 (cartridge round trip and total decode), AI-P1 (any model text gives valid ops or a refusal), CS-P1 (camera output size and shades), DK-P1 and DK-P2 (Dev Kit). GS-P5 found a real bug twice: entities could end up outside the level after a `shoot` spawn, and again after a `teleport`. The shrunk counterexamples and the fixes are in [`pbt-catches.md`](pbt-catches.md), and each is kept as a regression test. DK-P2 injects bugs into a clean cartridge, one form per bug class (six forms), and checks that `verify_cartridge` catches each.

## Q8. Powers
One Power, built by us: `retrogenie-dev-kit`, in the Agent Plugins format (`plugin.json`, three skills, and `mcp.json`). It scaffolds, verifies, previews, and polishes a code cartridge, and works inside a RetroGenie checkout. Installing from a local path first needed a hand edit of the installed `mcp.json` (an absolute server path and a `$schema` line), and the log says so (entries #141, #142, [`experiments/power-install.md`](experiments/power-install.md)). That is fixed: the Power now ships `$schema`, `type: stdio`, and a launcher that finds the checkout, so import needs no edit (D-124, entry #151). A fresh-session test confirmed that the Power alone was enough to build a game. A two-model review found 21 issues, and the demo-critical ones were fixed (#144). The rest are in [`../deferred.md`](../deferred.md).

## Honest gaps
- Kiro Web and Kiro Crew were not used.
- The Dev Kit Power works only inside a RetroGenie checkout. It is not yet portable to an empty project (`deferred.md`). It no longer needs a hand edit to start.
- The Camera hero maker is built and tested but not shipped. The Camera button is hidden because the result on real photos is noisy (D-128).
- `docs/genie-eval.md` and `templates/PLAYTESTS.md` are the human evaluation sheets. Fill-in status is shown in the files.
- The vibe-coded `moon-drifter` tests were written after the code (entry #143).
