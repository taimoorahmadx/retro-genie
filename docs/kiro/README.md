# Kiro Usage Evidence

How we show what Kiro did for RetroGenie. Everything here is written while we build, not at the end.

| File | Purpose |
|---|---|
| [`BUILD_LOG.md`](BUILD_LOG.md) | chronological journal of Kiro moments: what we tried, what worked, what broke |
| [`WRITEUP.md`](WRITEUP.md) | draft of the final Kiro write-up, with a feature coverage tracker |
| [`pbt-catches.md`](pbt-catches.md) | bugs caught by property-based tests that unit tests missed |
| [`experiments/spec-vs-vibe.md`](experiments/spec-vs-vibe.md) | spec-driven vs vibe coding experiment |
| `screenshots/` | screenshots referenced from log entries, named `YYYY-MM-DD-<slug>.png` |

## How entries get written
1. **Always-on steering:** `.kiro/steering/kiro-logging.md` tells Kiro when to log and in what format.
2. **Hooks:** remind Kiro at the right moments.
   - `.kiro/hooks/build-log-on-task-complete.json`: after every spec task.
   - `.kiro/hooks/log-kiro-config-change.json` and `log-kiro-config-create.json`: when steering, hooks, agents, or MCP settings change.
3. **On demand:** type `/log-kiro-moment` in Kiro chat (a manual steering file that works as a slash command).
4. **Humans** add screenshots and what Kiro can't know: time spent, how it felt, which app was used.

## Other Kiro evidence in the repo
| Where | What |
|---|---|
| `.kiro/steering/` | steering docs, using all four inclusion modes (always, fileMatch, auto, manual) |
| `.kiro/specs/` | specs (planned, see `.kiro/steering/spec-conventions.md`) |
| `.kiro/hooks/` | agent hooks |
| `.kiro/agents/` | custom agents (planned) |
| `.kiro/settings/mcp.json`, `tools/retrogenie-mcp/` | MCP (planned) |
