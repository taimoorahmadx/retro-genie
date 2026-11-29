// Parent side of the cartridge child process. Spec: dev-kit, task 4.8; design "Verify_Core", step 3.
// The child runs cartridge code, so a hang, crash, or process.exit must never hang or crash the
// caller. runChild always resolves, with a failed check that names the step that was running.
import { type ChildProcess, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { ExecuteResult, ProgressEvent } from "./execute";
import type { CheckResult, ExecCheckName, Failure } from "./types";

/** Captured stdout and stderr are kept up to this many bytes each. */
export const OUTPUT_CAP_BYTES = 65536;

const TOOL_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CHILD_ENTRY = fileURLToPath(new URL("./child-entry.ts", import.meta.url));
const ORDER: readonly ExecCheckName[] = ["load", "contract", "frozen_step", "random_logs"];

const CRASH_HINT =
  "The cartridge process stopped without a result. Check for process.exit, a crash at import, or an error in step, render, or hash.";
const TIMEOUT_HINT =
  "The check did not finish in time. Look for a loop that never ends in step, render, or hash.";

export interface RunChildOptions {
  readonly slugDir: string;
  readonly timeoutMs: number;
  readonly seed?: number;
  readonly log?: string;
  readonly onProgress?: (event: ProgressEvent) => void;
}

export interface RunChildResult extends ExecuteResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  readonly exitCode: number | null;
}

type ChildMessage = ProgressEvent | ({ readonly type: "result" } & ExecuteResult);

function isChildMessage(value: unknown): value is ChildMessage {
  if (typeof value !== "object" || value === null) return false;
  const type = (value as { type?: unknown }).type;
  return type === "start" || type === "done" || type === "result";
}

/** Keeps the first OUTPUT_CAP_BYTES bytes of a stream and drops the rest. */
function capture(): { push(chunk: Buffer): void; text(): string } {
  const chunks: Buffer[] = [];
  let size = 0;
  return {
    push(chunk) {
      const room = OUTPUT_CAP_BYTES - size;
      if (room <= 0) return;
      const kept = chunk.subarray(0, room);
      chunks.push(kept);
      size += kept.length;
    },
    text() {
      return Buffer.concat(chunks).toString("utf8");
    },
  };
}

/** Runs the execution checks for one cartridge in a child process. Never rejects. */
export function runChild(options: RunChildOptions): Promise<RunChildResult> {
  return new Promise((resolve) => {
    const stdout = capture();
    const stderr = capture();
    const done = new Map<string, CheckResult>();
    let reply: ExecuteResult | null = null;
    let timedOut = false;
    let settled = false;

    const child: ChildProcess = spawn(process.execPath, ["--import", "tsx", CHILD_ENTRY], {
      cwd: TOOL_ROOT,
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });

    child.stdout?.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr?.on("data", (chunk: Buffer) => stderr.push(chunk));

    child.on("message", (message: unknown) => {
      if (!isChildMessage(message)) return;
      if (message.type === "result") {
        reply = { checks: message.checks, framesRun: message.framesRun, logsRun: message.logsRun };
        return;
      }
      if (message.type === "done") done.set(message.result.name, message.result);
      options.onProgress?.(message);
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, options.timeoutMs);

    const settle = (
      exitCode: number | null,
      signal: NodeJS.Signals | null,
      spawnError?: string,
    ): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const output = { stdout: stdout.text(), stderr: stderr.text(), exitCode };

      if (reply !== null) {
        resolve({ ...reply, ...output, timedOut: false });
        return;
      }

      // The check that never reported a result is the first one in order without a done event.
      const running = ORDER.find((name) => !done.has(name)) ?? "random_logs";
      const detail = timedOut
        ? `no result after ${options.timeoutMs} ms: the cartridge may loop forever in step, render, or hash`
        : spawnError !== undefined
          ? `the cartridge process could not start: ${spawnError}`
          : signal !== null
            ? `the cartridge process was killed by signal ${signal}`
            : `the cartridge process exited with code ${exitCode} before it replied`;
      const failure: Failure = {
        bugClass: null,
        frame: null,
        detail,
        hint: timedOut ? TIMEOUT_HINT : CRASH_HINT,
      };
      const checks: CheckResult[] = ORDER.map((name) => {
        const prior = done.get(name);
        if (prior !== undefined) return prior;
        if (name === running) return { name, status: "fail", failures: [failure], ms: 0 };
        return { name, status: "skipped", failures: [], ms: 0 };
      });
      resolve({ checks, framesRun: 0, logsRun: 0, ...output, timedOut });
    };

    child.on("error", (err: Error) => settle(null, null, err.message));
    child.on("close", (code, signal) => settle(code, signal));

    try {
      child.send({
        slugDir: options.slugDir,
        timeoutMs: options.timeoutMs,
        ...(options.seed !== undefined ? { seed: options.seed } : {}),
        ...(options.log !== undefined ? { log: options.log } : {}),
      });
    } catch {
      // The child is gone already. Its close event settles the promise.
    }
  });
}
