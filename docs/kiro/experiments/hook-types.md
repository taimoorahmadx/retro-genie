# Experiment: which Kiro hook types can verify a cartridge on save

Spec dev-kit, task 4.16 (step 1, the spike). Date: 2026-11-29. Surface: Kiro IDE docs, read from kiro.dev. The spike read the docs only; it did not run a save in the IDE.

## Question
1. Does a hook support a shell-command action?
2. Is the saved file path substituted into the command?
3. Does a manual (user-triggered) hook exist that can run a command?

## Findings

| Question | Answer | Source |
|---|---|---|
| Shell-command action | Yes. "Shell Command action ... IDE CLI". Exit 0 sends stdout to the agent; any other exit sends stderr. Default timeout 60 s, 0 disables it. | https://kiro.dev/docs/hooks/actions/ |
| Saved-path substitution | No placeholder is documented. "The hook receives the saved file path and session context via STDIN." The matcher, not the command, is where the path is checked (a regex against the file path). | https://kiro.dev/docs/hooks/ (Quick example, and Hook file schema) |
| File Save trigger | Yes in IDE and CLI V3. "Triggers when the agent saves or modifies files matching specific patterns." **"Manual editor changes do not trigger File Create, File Save, or File Delete hooks."** | https://kiro.dev/docs/hooks/types/ (File Save) |
| Manual trigger | Not usable in the IDE. "you can't create a new Manual-trigger Hook in the IDE." CLI V3 lists Manual hooks, but "/hooks doesn't provide an action to invoke them." Only Kiro Web can create one. | https://kiro.dev/docs/hooks/types/ (Manual, CLI V3 and legacy sections) |
| Agent action cost | "Agent Prompt actions consume credits as these actions trigger a new agent loop, whereas Shell Command actions do not." | https://kiro.dev/docs/hooks/actions/ |

## Decision
Option (a) works, so it is built: a shell-command hook on `PostFileSave`, command `pnpm verify:cartridge --changed`, matcher `^cartridges[\\/](?!lint-fixtures[\\/])[^\\/]+[\\/]`, timeout 300 s. The CLI already accepts `--changed` (`tools/retrogenie-mcp/src/cli/verify.ts`, `parseArgs`, and `listChangedSlugs`, which asks git for changed cartridge folders). That replaces the saved-path substitution the spec allowed for.

Options (b) and (c) were not built. (b) is not available in the IDE. (c) is the fallback in the spec, and it costs one agent turn per save.

## Limits found (record for the showcase)
- **The hook fires on Kiro's saves only, not on the user's editor saves.** The docs say so directly. A human saving `cartridges/hello-ghost/game.ts` in the editor will not verify it. Kiro's own edits do trigger it. Closing that gap needs a manual check (`pnpm verify:cartridge hello-ghost`) or a later change; this is not verified in the IDE.
- The file path arrives on stdin. The command ignores stdin, so the verify is for every changed cartridge, not only the saved one.
- Not verified in a running IDE: whether the matcher fires for a file under `cartridges/` as written, and the exact stdin shape. Task 4.17 (headless CLI run) and a live save test would prove both.

## Sources
- https://kiro.dev/docs/hooks/ (overview, hook file schema, STDIN note)
- https://kiro.dev/docs/hooks/types/ (trigger table, File Save, Manual)
- https://kiro.dev/docs/hooks/actions/ (shell command and agent prompt, credits)
- https://kiro.dev/docs/hooks/management/ (enable, disable, delete)
