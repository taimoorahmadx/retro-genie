# Kiro Usage Evidence
How we show what Kiro did for RetroGenie. Everything here is written while we build, not at the end.
Start with [`JUDGES.md`](JUDGES.md): it maps each judging question (Q1 to Q8) to the files, log entries, and commits that answer it.

| File | Purpose |
|---|---|
| [`JUDGES.md`](JUDGES.md) | the map from each judging question to its evidence, with counts |
| [`BUILD_LOG.md`](BUILD_LOG.md) | chronological, append-only journal of Kiro moments: what we tried, what worked, what broke. Early entries are historical, and where one disagrees with the code, the code is right |
| [`WRITEUP.md`](WRITEUP.md) | the Kiro write-up: a feature coverage table and an answer for each judging question |
| [`pbt-catches.md`](pbt-catches.md) | bugs caught by property-based tests that unit tests missed |
| [`spec-task-runs.md`](spec-task-runs.md) | one row per spec task run: path, models, attempts, escalation, commits |
| [`experiments/`](experiments/) | `spec-vs-vibe.md`, `headless-verify.md`, `hook-types.md`, `power-install.md` |
| `screenshots/` | screenshots referenced from log entries, named `YYYY-MM-DD-<slug>.png` |

## How entries get written
1. **Always-on steering:** `.kiro/steering/kiro-logging.md` tells Kiro when to log and in what format.
2. **Hooks** (`.kiro/hooks/`):
   - `commit-after-spec-task.json`: logs and commits after a spec task.
   - `log-kiro-config-change.json` and `log-kiro-config-create.json`: when steering, hooks, agents, or MCP settings change.
   - `verify-cartridge-on-save.json`: not logging. It verifies changed code cartridges when Kiro saves one.
3. **On demand:** type `/log-kiro-moment` in Kiro chat (a manual steering file that works as a slash command).
4. **Humans** add screenshots and what Kiro can't know: time spent, how it felt, which app was used.

## Other Kiro evidence in the repo
| Where | What |
|---|---|
| `.kiro/steering/` | 13 steering docs, using all four inclusion modes (always, fileMatch, auto, manual) |
| `.kiro/specs/` | 8 specs: `console-runtime`, `game-schema-and-template-system`, `cartridge-format`, `ai-edit-pipeline`, `camera-to-sprite`, `arcade-shelf`, `dev-kit`, `star-blaster` |
| `.kiro/hooks/` | 4 agent and command hooks |
| `.kiro/agents/` | 5 custom agents: `spec-test-writer`, `spec-test-writer-simple`, `spec-implementer`, `spec-clarifier`, `sprite-artist` |
| `.kiro/workflows/` | 5 workflows: four spec-task pipelines and a sprite batch |
| `.kiro/settings/mcp.json`, `tools/retrogenie-mcp/` | MCP: `retrogenie-mcp` (8 tools), `sprite-smith`, and `context7` |
| `powers/retrogenie-dev-kit/` | the Dev Kit Power: three skills and an MCP config |
