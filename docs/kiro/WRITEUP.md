# How We Used Kiro to Build RetroGenie (draft)

A living draft of the Kiro write-up. Each section collects evidence as we go: BUILD_LOG entry numbers (#NNN), file paths, test names, and screenshots. Turn it into prose at the end.

## Strategy in one paragraph
One console spec and game schema is the source of truth, and every Kiro feature reads from it. Specs reference it, steering keeps it in every conversation, property tests assert it, the in-app genie is prompted with it, the custom MCP server validates and boots cartridges against it, and hooks run those checks automatically. Kiro builds the template library, and our own tools verify every template Kiro makes.

## Feature coverage tracker
| Feature | Planned use | Status | Evidence |
|---|---|---|---|
| Steering | 13 files, all four inclusion modes; two files double as the genie's system prompt; goal ids, label styles, and limits synced to the schema by test | in use | #001, #072, #130 |
| Specs | 7 specs with EARS requirements, designs, and tasks (`console-runtime`, `game-schema-and-template-system`, `cartridge-format`, `ai-edit-pipeline`, `camera-to-sprite`, `arcade-shelf`, `dev-kit`). The web app was vibe-coded with no spec | in use | #005, #054, #078, #079, #131, #133 |
| Vibe coding | the web app, the genie pivot (Director, genre functions, genie metadata, vibe-coded in four phases after a measured failure), the camera hero maker, and the Bayer half of the spec vs vibe experiment | in use | #074, #095 to #098, #125 to #128 |
| Hooks | 4 hooks: logging after a spec task, logging on config create and change, and a shell-command hook that verifies changed code cartridges on save | in use | #001, #003, #138 |
| Custom MCP server | `retrogenie-mcp` (stdio): `scaffold_cartridge`, `verify_cartridge`, `validate_cartridge`, `boot_cartridge`, `render_frame`, `render_preview`, `list_console_assets`, `open_playable_preview` | in use | #142, #143 |
| Third-party MCP | `context7` (library docs) is configured in `.kiro/settings/mcp.json` | configured, not yet cited in a log entry | |
| Property-based testing | GS-P1 to GS-P6, CF-P1, CF-P2, AI-P1, CS-P1, DK-P1, DK-P2 live. GS-P5 caught a real bug twice (a spawn and a teleport outside the level) | in use | #071, #104, #105, #145, `pbt-catches.md` |
| Custom agents | `spec-test-writer` (Sonnet 5.5, property tasks), `spec-test-writer-simple` (Sonnet 5.5), `spec-implementer` (Haiku 5.5), `spec-clarifier` (Sonnet 5.5), and `sprite-artist` | in use | #018, #040, #041, #053, #132 |
| Workflows | 5 workflows in `.kiro/workflows/`: four spec-task pipelines (tests first, then the implementer) and a sprite batch. The first design-and-review run produced the architecture | in use | #003, #053, #133, `spec-task-runs.md` |
| Kiro IDE | nearly all work: specs, steering, the task button, workflows, the Dev Kit Power | in use | #001 |
| Agent skills | `architecture-diagram` from `microsoft/github-copilot-modernization`, installed project-scoped; its Mermaid rules shape every diagram in `docs/architecture.md` | in use | #002, #003 |
| Kiro CLI | `kiro-cli chat --no-interactive` ran `pnpm verify:cartridge hello-ghost` and caught a real bug in the root `package.json` script; more batch jobs (templates, labels) planned | in use | #139 |
| Headless mode | the headless verify run above (`--no-interactive --trust-all-tools`, exit code 0, 6 checks); CI use planned | in use | #139 |
| Kiro Web | not used | not used | |
| ACP | the first architecture run used Kiro through an ACP client (session metadata, human to confirm) | used once | #003 |
| Powers | `retrogenie-dev-kit`: skills `create-game`, `playtest-and-polish`, `sprite-artist` plus the 8 MCP tools, started by a bundled launcher so a local-path import needs no hand edit; built the `moon-drifter` code cartridge through it | in use | #142, #143, #151 |
| Kiro Crew | not part of this submission | not used | |

The Dev Kit Power is for the RetroGenie repo; running it elsewhere is deferred (docs/deferred.md).

## The genie: what failed and what replaced it
- **First design (D-109):** the model wrote the game. At level 3 Gemini composed a whole recipe as JSON, and repair code patched what it got wrong. Our evaluation of six wishes (frog and flies, UFO and asteroids, ninja and rubies, rising lava, puppy and bones, wizard and slimes) failed 6 out of 6.
- **Cause:** the language model was writing a program: a recipe with many interlocking keys, level maps, rules and ids. More repair code did not change that.
- **Fix (D-111, D-112):** the model only fills a small form (archetype, setting, hero, good thing, bad thing, shot, pace, extras). Code does the rest: nine tuned genre functions build the game, art comes from a CC0 sprite library matched by tag and then by embedding, a headless play check gates every game, and the say line is written in code when the console could not match the wish. Follow-up wishes ("make the slimes faster") rebuild the game from the stored form and seed, so the layout stays and only the change differs.
- **Genie metadata (D-112):** the cartridge carries optional `{ origin: "genie", seed, form? }`. It shows a "Genie-made" badge, lets a shared or saved game take follow-up edits, is left out of the cartridge id, counts toward the 64 KB limit, and is dropped quietly if invalid. A cartridge without it is byte for byte what it was, and the golden test still passes unchanged.
- **Evidence:** #125 to #128, `docs/genie-eval.md` (20 wishes and 3 follow-ups, for a human to fill in), `docs/decisions.md` D-109, D-111, D-112.
## Q1. Kiro IDE, CLI, Web, Crew: how did they differ?
_What to show:_ the same kind of task in two surfaces, and why we picked each one for its job.
- The IDE did nearly all of the work (spec tasks from the task button, workflows from the orchestrator chat, the Dev Kit Power).
- The CLI ran one headless verify of a code cartridge (`kiro-cli chat --no-interactive --trust-all-tools`, exit 0, six checks) and caught a real bug in the root `package.json` script (#139, `experiments/headless-verify.md`).
- An ACP client ran the first architecture workflows. Two runs stalled because the shell tool returned early on long commands, which led to the background-process steering rule (#003, #004, #026).
- Kiro Web and Kiro Crew were not used.

## Q2. Custom agents: which ones, in which Kiro app, and how did they change the build?
_What to show:_ Template Smith's validate → boot → fix loop, with real fix counts.
- Five agents in `.kiro/agents/`. A spec task runs as tests first (a Sonnet 5.5 test writer, committed), then an implementer (Haiku 5.5) that may not edit tests, with at most two attempts and an escalation rule (#018, `model-routing.md`).
- `spec-clarifier` answers the agents' questions from the spec before a human sees them (#040, #041).
- Session logs showed the implementer had silently run on Sonnet, so it was routed back to Haiku (#024, #132).
- 121 task runs are recorded in `spec-task-runs.md`.

## Q3. Agent hooks: which workflows did we automate?
_What to show:_ a hook firing and catching something real.
- Four hooks. Logging hooks fired on steering and config edits from day one (#001, #003). A shell-command hook, `verify-cartridge-on-save`, runs `pnpm verify:cartridge --changed` after Kiro saves a file under `cartridges/` (#138, `experiments/hook-types.md`).
- Honest limit: that hook fires only for saves Kiro makes, not saves in the editor.

## Q4. Spec-driven development: how were specs structured, and how did it compare to vibe coding?
_What to show:_ the spec map, one property tracing from requirement to test, and the experiment numbers.
- Seven specs in dependency order, each property tied to a task and a test named with its id.
- Experiment (`experiments/spec-vs-vibe.md`): Atkinson dithering through the spec took 45 minutes and 8 prompts, Bayer dithering by vibe took 3 minutes and 1 prompt, and both had 0 bugs. The vibe run built on the spec run's helpers, so it is not an independent comparison.
- A measured failure: the model wrote whole recipes and failed 6 of 6 wishes, so the design became a form plus code (#125 to #128, D-109 to D-112).
- A rewrite instead of a patch: the move from four engines to one rewrote the spec and archived the old one.

## Q5. Steering: what strategy made the biggest difference?
_What to show:_ the inclusion-mode layout, the dual-use files (steering + genie prompt), and one case where a steering change fixed repeated Kiro mistakes.
- `console-spec.md` and `ai-edit-rules.md` are Kiro's steering and the genie's system prompt, built by a script and kept in sync by test (#072).
- `task-workflow-trigger.md` and `model-routing.md` put every task through one tests-first pipeline. Five corrections followed Kiro improvising or running a task twice (#016, #022, #030, #038, #041).
- `kiro-logging.md` made logging part of each task.

## Q6. MCP: what did it make possible?
_What to show:_ Kiro calling `render_frame` and looking at its own output, then fixing a template.
- `retrogenie-mcp` has eight tools. Kiro scaffolds a code cartridge, runs `verify_cartridge`, and views its own game through `render_preview` before committing (#143, #148).
- Each cartridge runs in a child process killed on timeout, so a hung game cannot stop the server.
- `context7` is configured for library docs.

## Q7. Property-based testing: what did it catch that unit tests missed?
_What to show:_ entries from `pbt-catches.md` with shrunk counterexamples.
- GS-P5 (the engine never breaks) found a spawn outside the level (2026-11-17) and a teleport outside the level (2026-11-29). Neither was likely to be found by a unit test. Counterexamples and fixes are in `pbt-catches.md`, each kept as a regression test (#071, #145).
- DK-P2 injects one bug per bug class into a clean cartridge and checks that `verify_cartridge` catches each.

## Q8. Powers: which ones, and what did they bring?
_What to show:_ the bundled best practices each Power added and where we used them.
- One Power, built by us: `retrogenie-dev-kit` (Agent Plugins format, three skills, and `mcp.json`). A fresh-session test built a game with the Power alone (#142, #143).
- Installing from a local path first needed a hand edit of the installed `mcp.json` (#141, #142, `experiments/power-install.md`). A review caught it, and the Power now carries `$schema`, `type: stdio`, and a launcher that finds the checkout, with a test that runs the server from a copied folder (#151).
- A two-model review of the Dev Kit found 21 issues, and the demo-critical ones were fixed (#144).

## Kiro Crew app (bonus prize)
- Not part of this submission.
