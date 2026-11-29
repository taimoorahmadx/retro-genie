# Experiment: headless Kiro CLI verify run

Spec dev-kit, task 4.17. Date: 2026-11-29. Surface: `kiro-cli` 3.7.1 on Ubuntu Linux (logged in with Google).

## Command and flags

```bash
kiro-cli chat --no-interactive --trust-all-tools "Run pnpm verify:cartridge hello-ghost"
```

- `chat`: invoke the Kiro CLI agent chat runner.
- `--no-interactive`: run headlessly for a single prompt and exit without opening an interactive session.
- `--trust-all-tools`: allow tool execution (shell command) without interactive confirmation prompts.

## Fix required for root `pnpm verify:cartridge`

An initial run failed on `pnpm verify:cartridge hello-ghost` with `tsx: not found` because `tsx` is installed in `tools/retrogenie-mcp` rather than the root workspace. Root `package.json` was updated to invoke `tools/retrogenie-mcp/node_modules/.bin/tsx tools/retrogenie-mcp/src/cli/verify.ts`.

## Output

```text
user@user:~/Desktop/retro-genie$ kiro-cli chat --no-interactive --trust-all-tools "Run pnpm verify:cartridge hello-ghost"
[sandbox] Sandbox is off; network policy is not enforced by the local sandbox.
[sandbox] Sandbox is off; network policy is not enforced by the local sandbox.
[tool] Run cartridge verification for hello-ghost
[tool] status: InProgress
[tool] status: InProgress
[tool] status: Completed
[tool] Remove temporary log file
[tool] status: InProgress
[tool] status: InProgress
[tool] status: Completed
`pnpm verify:cartridge hello-ghost` passed with exit code 0. It ran 6,740 frames and 27 logs in 2,518 ms.

| Check | Result | Time | Failures |
|---|---|---|---|
| typecheck | pass | 666 ms | 0 |
| lint | pass | 306 ms | 0 |
| load | pass | 377 ms | 0 |
| contract | pass | 232 ms | 0 |
| frozen_step | pass | 32 ms | 0 |
| random_logs | pass | 171 ms | 0 |

I didn't add a BUILD_LOG entry, because a routine verify run doesn't need one.
```

