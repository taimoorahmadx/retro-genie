---
inclusion: always
---

# Kiro Usage Logging

Judges score how deeply and thoughtfully we use Kiro, and they can only score what we show them. Logging is part of every task, written as we go, not reconstructed at the end.

## Where things go (`docs/kiro/`)
| File | Contents |
|---|---|
| `BUILD_LOG.md` | append-only journal of Kiro moments, newest entry at the bottom |
| `WRITEUP.md` | draft of the final write-up; its feature coverage table is updated whenever a Kiro feature is used for the first time or in a new way |
| `pbt-catches.md` | every bug a property-based test caught, with the shrunk counterexample |
| `experiments/` | structured experiments (spec vs vibe coding, IDE vs CLI, ...) |
| `screenshots/` | images named `YYYY-MM-DD-<slug>.png`, referenced from log entries |

## When to write a BUILD_LOG entry
Write one as the last step of your turn when any of these happened:
- A steering file, spec, hook, custom agent, MCP server or tool, or Power was added or meaningfully changed.
- A spec task finished.
- A hook, property test, validator, or MCP tool caught a real problem.
- Kiro got something wrong and we corrected it. Say how: steering change, spec change, or re-prompt.
- A Kiro surface or feature was used for the first time: CLI, headless mode, Web, Crew, ACP, workflows, Powers, custom agents.
- An experiment produced data.

Skip routine edits. If this session already has an entry for the same work, update that entry instead of adding another.

## Entry format
```md
### #NNN · YYYY-MM-DD · Short title
- **Surface:** Kiro IDE | CLI | Web | Crew | headless | ACP client · session type (vibe / spec / workflow / agent: <name>) · model if known
- **Features:** tags from the list below
- **Goal:** what we asked Kiro to do, in one line
- **What happened:** 2–5 concrete lines: files, commands, test names, numbers
- **Went wrong / surprised us:** honest, or "nothing"
- **Evidence:** commit, file paths, test names, screenshot path, or "screenshot needed: <what>"
- **Time (optional):** rough minutes, and the estimate without Kiro if we have one
- **Judge questions:** which of Q1–Q8 this supports
```

Tags: `[steering]` `[spec]` `[vibe]` `[hook]` `[mcp]` `[pbt]` `[agent]` `[powers]` `[workflow]` `[cli]` `[headless]` `[web]` `[crew]` `[acp]` `[experiment]` `[bug-caught]` `[correction]`

Judge questions: Q1 Kiro surfaces (IDE, CLI, Web, Crew) · Q2 custom agents · Q3 hooks · Q4 spec-driven vs vibe coding · Q5 steering · Q6 MCP · Q7 property-based testing · Q8 Powers.

## Rules
- Be honest. Failures and corrections are worth more to judges than a polished success story.
- Be specific: name the file, the property, the number of fix loops, the minutes saved.
- Never log secrets, API keys, or personal data. Paraphrase a prompt instead of pasting it if it contains anything sensitive.
- Kiro cannot screenshot itself. Write "screenshot needed: <what>" so the human captures it.
- Number entries in sequence. Never renumber or delete old entries; add a correction entry instead.
