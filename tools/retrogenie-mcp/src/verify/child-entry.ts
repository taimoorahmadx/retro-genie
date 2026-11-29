// Entry point of the cartridge child process, started by run-child.ts as
// `node --import tsx child-entry.ts`. It runs the execution checks for one cartridge and replies
// over IPC. Spec: dev-kit, task 4.8; design "Verify_Core", step 3.
import { type ProgressEvent, runChecks } from "./execute";

interface StartMessage {
  readonly slugDir: string;
  readonly timeoutMs: number;
  readonly seed?: number;
  readonly log?: string;
}

function isStartMessage(value: unknown): value is StartMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { slugDir?: unknown }).slugDir === "string"
  );
}

function send(message: unknown, callback?: () => void): void {
  if (process.send === undefined) return;
  if (callback === undefined) {
    process.send(message);
  } else {
    process.send(message, () => callback());
  }
}

process.once("message", (raw: unknown) => {
  if (!isStartMessage(raw)) {
    process.exit(2);
  }
  runChecks({
    slugDir: raw.slugDir,
    ...(raw.seed !== undefined ? { seed: raw.seed } : {}),
    ...(raw.log !== undefined ? { log: raw.log } : {}),
    onProgress: (event: ProgressEvent) => send(event),
  }).then(
    (result) => send({ type: "result", ...result }, () => process.exit(0)),
    () => process.exit(1),
  );
});
