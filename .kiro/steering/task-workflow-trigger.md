# Task Workflow Trigger

This rule applies when the user says "do task X", "run task X", or "Execute Task: X" with a spec task ID. Examples: "do task 1.2", or "Execute Task: 1.2 Create the @retrogenie/console package", which the Kiro task button sends.

- Act only when the user asks in this way. Do not start a task on your own.
- If the task ID does not appear in `.kiro/specs/console-runtime/tasks.md`, ask the user which spec and task they mean.
- Both paths below keep the same split: Opus 5.5 writes the tests, and Haiku 5.5 makes them pass in at most 3 attempts. Do not write tests or implementation code yourself.

## Path A: you have the `run_workflow` tool (orchestrator chat)
Launch the workflow at `/home/user/Desktop/retro-genie/.kiro/workflows/spec-task-tdd.workflow.json` with the task ID as its input. Use the run label "spec-task-tdd-X", with X replaced by the task ID. Tell the user the run has started and that progress will arrive as notifications.

## Path B: no `run_workflow`, but you have `invoke_sub_agent` (task button chat)
TASKS = `/home/user/Desktop/retro-genie/.kiro/specs/console-runtime/tasks.md`. Pass `specTask: { taskId: "X", tasksFilePath: TASKS }` on every `invoke_sub_agent` call. If a call is rejected because of `specTask`, retry it once without `specTask` and note this in the final report.

1. Call `task_update` with TASKS, task X, status `in_progress`.
2. Invoke the custom agent `spec-test-writer` with the prompt "Task ID: X". If it is not available, stop and tell the user to type "do task X" in the orchestrator chat. Do not fall back to a built-in agent.
3. If its final message starts with `QUESTION:`, relay the question to the user and stop.
4. Invoke the custom agent `spec-implementer` with the prompt "Task ID: X" plus the test writer's final message (commit sha and test paths). After it returns, read `/home/user/Desktop/retro-genie/.agents/tasks/spec-task-impl/result.json`.
   - If it says `PASSED`, go to step 5.
   - If its final message starts with `QUESTION:`, relay the question and stop.
   - If it says `FAILED`, invoke `spec-implementer` again, up to 3 attempts in total. After 3 failed attempts, set the task back to `not_started` with `task_update` and the error, then tell the user that the task needs escalation to Sonnet 5.5 or Opus 5.5, as `model-routing.md` says.
5. Do the steps in 'Logging every run' below, then call `task_update` with status `completed`.

## Logging every run (both paths)
Path A's `log_run` step does this, and path B does it in step 5.
- Append one row to `/home/user/Desktop/retro-genie/docs/kiro/spec-task-runs.md` with the date, task, path (`workflow` or `button`), run or session ID, test model, implementation model, attempts, escalation, test commit, implementation commit, and result.
- Append the one-line summary to `docs/kiro/BUILD_LOG.md`.
- On `PASSED`, tick `- [ ] X ` or `- [~] X ` to `- [x] X ` in TASKS, if it is not already ticked.
- Commit these files, staged by explicit path, with the message `docs(kiro): log spec task X run`.
