# Task Workflow Trigger

This rule applies whenever the user asks to run spec tasks, in any chat, in any wording. Every task goes through the same test-first pipeline, whatever started it.

Triggers:
- **One task:** "do task X", "run task X", or "Execute Task: X" with a spec task ID. Example: "Execute Task: 1.2 Create the @retrogenie/console package", which the Kiro task button sends.
- **A batch:** "Run all tasks", "Run all required tasks", "Run all required and optional tasks", or similar wording from the Kiro run-all button or the user. The wording of the request never changes the pipeline.

## Resolving the spec folder (SPEC)
Every spec lives in `.kiro/specs/<spec-folder>/`, and task IDs repeat across specs (every spec has a task 1.1). Settle SPEC before anything else:
1. If the user names the spec ("do task 1.1 in game-schema-and-template-system"), or the request includes a path under `.kiro/specs/`, use that folder.
2. Otherwise look for the task ID and, when given, its title in every `.kiro/specs/*/tasks.md`. If exactly one file matches, use it.
3. If several match, prefer the one whose task is still `- [ ] ` or `- [~] ` and whose title matches. If that is still not exactly one, ask the user which spec they mean, and stop.
4. A request with only a task ID and no match anywhere: ask the user. Never assume `console-runtime` (it is only the fallback inside the agent files, for old callers).
5. For a batch, SPEC is the spec the user names, or the one the run-all button was pressed in. If neither is known, ask.
Tell the user the resolved SPEC in your first message. Pass it on every agent and workflow call below.
Rules for every trigger:
- Act only when the user asks in one of these ways. Do not start a task on your own.
- If a task ID does not appear in `.kiro/specs/<SPEC>/tasks.md`, ask the user which spec and task they mean.
- Sonnet 5.5 writes the tests for property tasks (Opus 5.5 is reserved for architecture and contracts), and Haiku 5.5 makes them pass in at most 2 attempts (credit plan, 2026-11-16). Do not write tests or implementation code yourself.
- Never use the built-in `spec-task-execution` agent, the built-in task queue, or any other built-in agent to run a task, even when the request is "run all" and even when the first step looks easier that way. If your first move would be to call one, stop and use the paths below.

## Batch requests
TASKS = `.kiro/specs/<SPEC>/tasks.md`. Build the list yourself by reading TASKS:
- **Run all tasks** and **Run all required tasks**: every task still marked `- [ ] ` or `- [~] `, in file order, skipping optional tasks (marked `- [ ]* `).
- **Run all required and optional tasks**: the same list, with optional tasks included in file order.
- Skip `- [x] ` tasks, and skip every task tagged `[DEFERRED]` in all three batch kinds, including "required and optional", unless the user says "include deferred". Also skip every task tagged `[HUMAN]` in all three batch kinds, with no override: only a person can do it. A single task the user names runs even when deferred. Deferred tasks are tracked in `docs/deferred.md`. If the list is empty, say so and stop.
- Tell the user the list (task IDs only) before starting.

Run the tasks **one at a time, in order**, each through the full per-task path below (A or B, whichever you have). Never run two tasks at once, because each task depends on the one before it. Do not start the next task until the current one is finished: on Path A, wait for the run's completion notification; on Path B, wait until step 7 is done.

Stop the whole batch, and report the task ID and the reason, when any task:
- ends with a `QUESTION:` message that the clarifier could not settle (`NEEDS_HUMAN:` or budget used up),
- fails 2 implementation attempts (escalation needed),
- fails the step 5 checks, or
- hits a failure the steps do not cover.

Do not skip a failed task and continue with the next one. When the batch ends, report which tasks passed, which stopped it, and which were not started.

## Questions from the test writer or the implementer
A `QUESTION:` from `spec-test-writer`, `spec-test-writer-simple`, or `spec-implementer` goes to the custom agent `spec-clarifier` (Sonnet 5.5) before it goes to the human. Allow up to **3** clarifier calls per task, counted across all agents. Answered questions never count as failed implementation attempts.
1. Invoke `spec-clarifier` with the prompt "Spec: <SPEC>. Task ID: X. Asked by: <test writer | implementer>. Question: <the exact question text>".
2. If it answers with `ANSWER:`, act on the answer:
   - **Test writer question:** invoke the same test writer again with "Spec: <SPEC>. Task ID: X. Binding clarification from the spec clarifier: <the answer>. Use these names and values exactly."
   - **Implementer question, answer says the spec or design means the implementer should change code:** invoke `spec-implementer` again with "Spec: <SPEC>. Task ID: X. Binding clarification from the spec clarifier: <the answer>."
   - **Implementer question, answer says a test is wrong:** invoke the test writer that wrote it (`spec-test-writer` if the task names a correctness property (`<CODE>-P<n>`, for example `CR-P` or `GS-P`), else `spec-test-writer-simple`) with "Spec: <SPEC>. Task ID: X. Fix your own test file(s) as the spec clarifier decided: <the answer>. Change only what the answer names, commit only those files, and reply with the new commit sha. Do not modify source files." Then invoke `spec-implementer` again with the new commit sha and "An uncommitted or existing source file may already exist; reuse it."
3. If it answers with `NEEDS_HUMAN:`, relay its reason and decision to the user and stop.
4. If the 3-call budget is used up, relay the next question to the user and stop.
5. The clarifier logs each resolution to `docs/kiro/BUILD_LOG.md` itself. Mention in the final report each clarifier answer in one line, so the human can review them.

Tooling setup, workspace config, and build-script approvals (for example `allowBuilds` in `pnpm-workspace.yaml`) are clarifier cases. The clarifier decides them under `spec-clarifier.md` section 3b before they reach the human. Its limits still apply: a new dependency always goes to the human, and the clarifier never changes a test assertion.

Always go to the human, without calling the clarifier, when the question is about: a license, security or kids' safety, a new dependency, a product or gameplay choice, a change to a limit, format, or public API shape, or an edit to `requirements.md`, `design.md`, `decisions.md`, or `tasks.md`. The clarifier also answers `NEEDS_HUMAN:` for these, and for any test dispute where the spec does not clearly say which side is wrong.

The lint or typecheck failure of a test file is not a clarifier case: use step 4 of Path B (the test writer fixes its own file, no clarifier call).

## Path A: you have the `run_workflow` tool (orchestrator chat)
Pick the workflow by the task's entry in TASKS:
- The entry names a correctness property (`<CODE>-P<n>`): launch `/home/user/Desktop/retro-genie/.kiro/workflows/spec-task-tdd.workflow.json` (Sonnet 5.5 writes the tests, medium effort). Run label "spec-task-tdd-<SPEC>-X".
- The entry names no property: launch `/home/user/Desktop/retro-genie/.kiro/workflows/spec-task-tdd-simple.workflow.json` (Sonnet 5.5 writes the tests, medium effort). Run label "spec-task-tdd-simple-<SPEC>-X".
- The entry contains the literal text `Implementer: Sonnet 5.5` (for example apps/web frame-loop tasks, D-114): use the `-sonnet-impl` variant of the workflow chosen above, `/home/user/Desktop/retro-genie/.kiro/workflows/spec-task-tdd-sonnet-impl.workflow.json` or `/home/user/Desktop/retro-genie/.kiro/workflows/spec-task-tdd-simple-sonnet-impl.workflow.json`. Same inputs and run label with `-sonnet-impl` appended. Every other task is implemented by Haiku 5.5.
Pass `spec_folder` (SPEC) and `task_id` as inputs either way, with X replaced by the task ID. For a batch, launch the workflow for the first task in the list, and launch the next task only after the previous run reports success. Each task picks its own workflow. Tell the user the run has started and that progress will arrive as notifications.
If the `write_tests` step reports a question (a `warning` notification), follow "Test writer questions" above: run the custom agent with `run_workflow` and `workflowPath: "agent://spec-clarifier"` and the prompt "Spec: <SPEC>. Task ID: X. Question: <the question>", then answer the paused step by calling `send_message` with that step's session id and the clarifier's answer. Follow the same 3-call budget and `NEEDS_HUMAN:` rules; when the budget is used up or the answer is `NEEDS_HUMAN:`, ask the user.

## Path B: no `run_workflow`, but you have `invoke_sub_agent` (task button chat)
TASKS = `/home/user/Desktop/retro-genie/.kiro/specs/<SPEC>/tasks.md`. Pass `specTask: { taskId: "X", tasksFilePath: TASKS }` on every `invoke_sub_agent` call. If a call is rejected because of `specTask`, retry it once without `specTask` and note this in the final report.

1. Call `task_update` with TASKS, task X, status `in_progress`. If `task_update` is not available in this session, do not stop: continue, tick the task's checkbox in TASKS yourself in the logging step, and say in the final report that `task_update` was missing.
2. Read the task's entry in TASKS. If it names a correctness property (`<CODE>-P<n>`, codes in `spec-conventions.md`), invoke the custom agent `spec-test-writer`; otherwise invoke `spec-test-writer-simple`. Prompt for both: "Spec: <SPEC>. Task ID: X". If it is not available, stop and tell the user to type "do task X in <SPEC>" in the orchestrator chat. Do not fall back to a built-in agent.
3. If its final message starts with `QUESTION:`, follow "Questions from the test writer or the implementer" above.
   - Stay in your role: you only call `task_update`, read files, run `invoke_sub_agent` for `spec-test-writer`, `spec-clarifier` and `spec-implementer`, and write the run log. Never edit source or test files yourself, and never call any other agent (`spec-task-execution` and the other built-in agents included). If something fails that the steps below do not cover, stop and report it to the user.
4. Invoke the custom agent `spec-implementer` with the prompt "Spec: <SPEC>. Task ID: X" plus the test writer's final message (commit sha and test paths). After it returns, read `/home/user/Desktop/retro-genie/.agents/tasks/spec-task-impl/result.json`.
   - If it says `PASSED`, go to step 5.
   - If its final message starts with `QUESTION:` and says a test file fails lint (or typecheck), invoke `spec-test-writer` once with the prompt "Spec: <SPEC>. Task ID: X. Fix the lint errors in your own test files: <paste the question>. Commit only those files." Then invoke `spec-implementer` again. This does not count as a failed attempt, and uses no clarifier call. Any other `QUESTION:`: follow "Questions from the test writer or the implementer" above.
   - If it says `FAILED`, invoke `spec-implementer` again, up to 2 attempts in total. After 2 failed attempts, set the task back to `not_started` with `task_update` and the error, then tell the user that the task needs escalation to Sonnet 5.5 or Opus 5.5, as `model-routing.md` says.
5. Verify before you complete: run `npx vitest run` in the task's package, then `tsc -p tsconfig.json` in that package (`../../node_modules/.bin/tsc`), then `node_modules/.bin/biome check <package>/src` from the repo root. How to run them, because `execute_bash` returns `Exit Code: -1` with no output for commands longer than a few seconds:
   - First try `load_resource` with `tool::control_bash_process` and `tool::get_process_output`, then call them through `tool_call`. Start each command with `cwd` set, and read its output until it finishes.
   - If those cannot be loaded, run each check in the background and poll it: `execute_bash` with `nohup sh -c 'npx vitest run > /tmp/verify-X-vitest.log 2>&1; echo EXIT=$? >> /tmp/verify-X-vitest.log' > /dev/null 2>&1 &` (working directory: the package). Then, in separate calls, run `sleep 5; cat /tmp/verify-X-vitest.log` until the log ends with an `EXIT=` line. Do the same for tsc. `EXIT=0` means it passed. A log without `EXIT=` means the command is still running, not that it failed.
   All three must pass. If any fails, do not mark the task completed: report the output to the user and stop.
6. Write the model line of the log from what you can observe. For each sub-agent, record the model name only if a tool result shows it; otherwise write `configured, unverified`.
7. Do the steps in 'Logging every run' below, then call `task_update` with status `completed`. Use the full task title as `taskId`, because the short ID is rejected.

## Path S: single-agent tasks (D-119, dev-kit)
Applies only when the task's entry in TASKS contains the literal text `Single agent (D-119)` (dev-kit tasks 1.1, 2.1, 3.1, 4.1: manifests and config only). It replaces steps 2 to 4 of Path B and the two-agent workflows of Path A. Do not use it for any other task.
1. Set the task `in_progress` as in Path B step 1.
2. Invoke one `general-task-execution` sub-agent with "Spec: <SPEC>. Task ID: X. Read the task entry in TASKS. First write the test the entry names and commit it. Run it and confirm it fails. Then write the files the entry names and run it until it passes. Change only the files the entry names. Do not run `pnpm install`. Reply with both commit shas and the test output." If the agent asks a question, follow "Questions from the test writer or the implementer" (clarifier first).
3. Run the step 5 checks of Path B yourself, then do "Logging every run" and call `task_update` with `completed`. Record both models as `configured, unverified` in the run log. One failed attempt may be retried once; after that, stop and report.

## Logging every run (both paths)
Path A's `log_run` step does this, and path B does it in step 5.
- Append one row to `/home/user/Desktop/retro-genie/docs/kiro/spec-task-runs.md` with the date, task (written `<SPEC>/X`, for example `game-schema-and-template-system/1.1`), path (`workflow` or `button`), run or session ID, test model, implementation model, attempts, escalation, test commit, implementation commit, and result.
- BUILD_LOG: for the dev-kit spec (D-119), do not append a per-task line. The post-task hook writes one entry per phase and the exceptions it lists. For every other spec, append the one-line summary to `docs/kiro/BUILD_LOG.md`, naming the spec (`spec <SPEC> task X`). (The Path A workflow files still append a per-task line; they are not changed.)
- On `PASSED`, tick `- [ ] X ` or `- [~] X ` to `- [x] X ` in TASKS, if it is not already ticked.
- Commit these files, staged by explicit path, with the message `docs(kiro): log spec <SPEC> task X run`. Every commit footer reads `Spec: <SPEC>, task X`.
