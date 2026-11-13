# Shell Command Usage

For any command expected to take more than 3 seconds (builds, tests, servers, loops, installs), always use `control_bash_process` to start it and `get_process_output` to read its output. Do not use `execute_bash` for these.

Why: `execute_bash` returned only the first line of output and `Exit Code: -1` for a 15-second loop, while the same command ran fully in the user's terminal. Background processes stream their full output, so `get_process_output` shows every line.

- Start with `control_bash_process` (action `start`, with `cwd` set to the workspace or subfolder).
- Read progress with `get_process_output`. Call it again until the output shows the command has finished.
- Use `execute_bash` only for quick commands under 3 seconds, such as `git status` or `ls`.
- Never use `cd` inside either tool. Pass the directory in `cwd`.
