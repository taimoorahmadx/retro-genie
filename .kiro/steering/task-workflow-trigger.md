# Task Workflow Trigger

When the user says "do task X" or "run task X" with a spec task ID (for example "do task 1.2"), launch the workflow at `/home/user/Desktop/retro-genie/.kiro/workflows/spec-task-tdd.json` with the task ID as its input. Use the run label "spec-task-tdd-X", with X replaced by the task ID.

- Launch only when the user asks in this way. Do not start the workflow on your own.
- If the task ID does not appear in `.kiro/specs/console-runtime/tasks.md`, ask the user which spec and task they mean.
- Tell the user the run has started and that progress will arrive as notifications.
