# RetroGenie Build Log

A running journal of how we used Kiro to build RetroGenie: what we tried, what worked, what broke. Format and rules are in `.kiro/steering/kiro-logging.md`. Newest entry at the bottom.

---

### #001 · 2026-11-12 · Context engineering base before any code
- **Surface:** Kiro IDE · vibe session · Claude Opus 5.5
- **Features:** [steering] [hook] [vibe]
- **Goal:** Turn the rough idea (`ideation/idea.md`) and the hackathon rules into Kiro context, a logging system, and a folder skeleton. No implementation.
- **What happened:** Kiro checked the current Kiro docs for steering front matter and the hook file format, then created 10 steering files covering all four inclusion modes: always (product overview, tech conventions, console spec, logging rules), fileMatch (spec conventions, template authoring, art style, genie edit rules), auto (haunted voice), and manual (`/log-kiro-moment`). It added 3 logging hooks, the `docs/kiro/` evidence folder, a decision register (`docs/decisions.md`, 7 locked and 20 open items), and the monorepo skeleton with one README per package. `console-spec.md` and `ai-edit-rules.md` are written so they can also serve as the in-app genie's system prompt.
- **Went wrong / surprised us:** While turning the idea into steering, Kiro found gaps in it: index-0 sprite transparency would erase the lightest shade of camera selfies (D-09); doors and keys need rule conditions the vocabulary didn't have (D-11); browser `Math` functions can differ between Chrome and Safari and would desync the Link Cable, so simulation should use fixed-point math (D-13); `.gitignore` ignores anything named `logs`, so the log folder had to be named something else; the user-level workflow steering assumed a `mainline` branch, but this repo uses `main`.
- **Evidence:** `.kiro/steering/`, `.kiro/hooks/`, `docs/`; screenshot needed: the Kiro steering panel showing the inclusion modes.
- **Judge questions:** Q3, Q5

### #002 · 2026-11-12 · Project-scoped agent skill: architecture-diagram
- **Surface:** Kiro IDE · vibe session · Claude Haiku 5.5
- **Features:** [vibe]
- **Goal:** Install the `architecture-diagram` skill from `microsoft/github-copilot-modernization` into this project only, so the agent can use it.
- **What happened:** Ran `npx skills add <repo> --skill architecture-diagram -y` from the workspace root. The CLI cloned the repo, found 41 skills, and installed the selected one to `.agents/skills/architecture-diagram/SKILL.md`. It symlinked that folder into `.kiro/skills/architecture-diagram` for Kiro and wrote `skills-lock.json`. Before the skill was relied on, we read `SKILL.md`: it contains instructions only, with no network calls or shell commands. It writes one report to `.github/modernize/assessment/engines/facts/architecture-diagram.md` and enforces strict Mermaid syntax rules.
- **Went wrong / surprised us:** The shell tool reported exit -1 with no output for the first three `npx` attempts. The install itself finished: the log file written by the third run ends with `EXIT=0`. The installer warns that skills run with full agent permissions, so we reviewed the file before using it. Skills have no tag in the logging list yet. The new files are untracked and not committed.
- **Evidence:** `.agents/skills/architecture-diagram/SKILL.md`, `.kiro/skills/architecture-diagram` (symlink), `skills-lock.json`. Screenshot needed: none.
- **Judge questions:** Q5 (loosely: skills give the agent reusable instructions, which is close to steering)
