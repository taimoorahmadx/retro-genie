# Model Routing

Which model does which work. Keep this short; check it before each task.

## Tiers
| Work | Model |
|---|---|
| Architecture, contracts, specs | Opus 5.5 |
| Property-based tests (any task with a correctness property, `<CODE>-P<n>`, e.g. `CR-P`, `GS-P`) | Sonnet 5.5 |
| Simple tests only: constants, scaffolding, smoke tests, no correctness property | Sonnet 5.5 |
| Implementing code to make the existing tests pass | Haiku 5.5 |
| Answering a test writer's or implementer's question (names, sizes, which reading is right, which side of a test dispute the spec backs) | Sonnet 5.5 (`spec-clarifier`) |
| Escalation: failing property-based tests, multi-file bugs, or Haiku failing twice | Sonnet 5.5 or Opus 5.5 |

## Rules for implementation (Haiku)
- Do not edit `*.test.ts` or `*.prop.test.ts` files. If a test looks wrong, stop and say so.
- Change only files in the package the task names. If another package needs a change, stop and ask.
- If the spec is ambiguous, stop and ask. Do not guess.
- Make the smallest change that passes the tests.

## Escalation
- Two failed fix attempts on the same task: stop and hand the task to a stronger model.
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
