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
