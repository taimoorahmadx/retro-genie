# Task Workflow Trigger

When the user says "do task X", "run task X", or "Execute Task: X" with a spec task ID (for example "do task 1.2", or "Execute Task: 1.2 Create the @retrogenie/console package" from the Kiro task button), launch the workflow at `/home/user/Desktop/retro-genie/.kiro/workflows/spec-task-tdd.workflow.json` with the task ID as its input. Use the run label "spec-task-tdd-X", with X replaced by the task ID.

- Launch only when the user asks in this way. Do not start the workflow on your own.
- If the task ID does not appear in `.kiro/specs/console-runtime/tasks.md`, ask the user which spec and task they mean.
- Tell the user the run has started and that progress will arrive as notifications.
