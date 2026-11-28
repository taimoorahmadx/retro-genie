# Model Routing

Which model does which work. Keep this short; check it before each task.

## Tiers
| Work | Model |
|---|---|
| Spec authoring for all remaining specs (3, 4, 5, and the later spec 7), and any contract work | Sonnet 5.5 (since 2026-11-17, D-86). Opus 5.5 only as the 2-strike escalation below |
| Property-based tests (any task with a correctness property, `<CODE>-P<n>`, e.g. `CR-P`, `GS-P`) | Sonnet 5.5 |
| Simple tests only: constants, scaffolding, smoke tests, no correctness property | Sonnet 5.5 |
| Implementing code to make the existing tests pass | Haiku 5.5 |
| Web shell frame loop, touch input, and audio (vibe-coded in chat, no spec) | Sonnet 5.5, never Haiku: a retry costs more than one Sonnet pass |
| Mechanical web files (manifest, icons, config, README) | Haiku 5.5 |
| Answering a test writer's or implementer's question (names, sizes, which reading is right, which side of a test dispute the spec backs) | Sonnet 5.5 (`spec-clarifier`) |
| Escalation: failing property-based tests, multi-file bugs, or Haiku failing twice | Sonnet 5.5 first. Opus 5.5 only after Sonnet fails the same task twice |

## Rules for implementation (Haiku)
- Do not edit `*.test.ts` or `*.prop.test.ts` files. If a test looks wrong, stop and say so.
- Change only files in the package the task names. If another package needs a change, stop and ask.
- If the spec is ambiguous, stop and ask. Do not guess.
- Make the smallest change that passes the tests.

## Escalation
- Two failed fix attempts on the same task: stop and hand the task to a stronger model. Haiku twice goes to Sonnet 5.5. Sonnet twice goes to Opus 5.5 (the 2-strike rule). Opus is never the first choice.
- Any change needed outside the task's package: stop and ask.

## Credit plan (2026-11-16)
The budget is shared with a second project, so work is deferred, never dropped (ledger: `docs/deferred.md`).
- A spec keeps at most about 6 showcase property tasks live (for example the ones that back a pitch claim). Other property tasks are tagged `[DEFERRED]` and marked optional in `tasks.md`.
- Sonnet 5.5 writes the tests for live property tasks. Opus 5.5 is for specs 2 and 4 contracts. New specs 3, 5 and 7 are written lean with Sonnet 5.5: at most about 10 requirements and 20 tasks.
- Every deferral gets a row in `docs/deferred.md` with the reason and the resume step.
- Haiku gets 2 attempts per task, then the task stops for escalation.

## Logging
- After each task, add one line to `docs/kiro/BUILD_LOG.md` or the task's log entry: task ID, model used, fix attempts, escalations (yes/no).

## Test writer per task
- A task whose entry names a correctness property uses `spec-test-writer` (Sonnet 5.5).
- A task without one uses `spec-test-writer-simple` (Sonnet 5.5). It has the same instructions.
- The button chat coordinating the run only needs Haiku 5.5.
- A `QUESTION:` from a test writer or the implementer goes to `spec-clarifier` (up to 3 calls per task) before it reaches the human (see `task-workflow-trigger.md`).

## Credit plan (2026-11-17, D-86)
This section replaces the line "Opus 5.5 is for specs 2 and 4 contracts" in the 2026-11-16 plan above. Spec 2 is finished, and the edit contract lives in `packages/schema`, so spec 4 only consumes it.
- About 1,300 of 4,000 credits are used. The rest of RetroGenie is capped at about 400 credits, so about 2,300 stay for the second project.
- Sonnet 5.5 writes all remaining specs and tests: specs 3, 4, and 5 are lean (about 6 requirements, 8 tasks, 1 live property each). Haiku 5.5 implements their tasks, 2 attempts each.
- Phase 1 (the web shell) is vibe-coded in chat with Sonnet 5.5. Do not run it through the spec workflow.
- Credit caps per phase and the cut order are in `docs/deferred.md`, section "Execution roadmap after specs 1 and 2". After each phase, log the credits actually spent in `docs/kiro/BUILD_LOG.md`.
- The 2026-11-16 plan (showcase properties only, deferrals logged in `docs/deferred.md`) still applies.

## Credit plan (2026-11-28, D-114)
This section replaces the credit numbers in the two plans above. The model tiers, the 2-attempt rule, and the 2-strike escalation stay.
- The D-86 cap is lifted. RetroGenie has a budget of 1,000 Kiro credits. Do not cut scope or skip checks to save credits or time.
- Quality is the constraint: tests first, then vitest, tsc, and Biome green on every task, plus a two-model review at the end of each phase.
- The Dev Kit spec (`dev-kit`, DK) follows the same tiers: Sonnet 5.5 writes the spec and the tests, Haiku 5.5 implements, and Sonnet 5.5 implements anything in the `apps/web` frame loop.
- After each phase, log the credits actually spent in `docs/kiro/BUILD_LOG.md`.
