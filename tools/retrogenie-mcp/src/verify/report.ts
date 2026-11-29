import type { Failure, VerifyResult } from "./types";

function formatFailure(checkName: string, failure: Failure): string[] {
  const lines: string[] = [];
  const meta: string[] = [`check=${checkName}`];
  if (failure.bugClass !== null) meta.push(`class=${failure.bugClass}`);
  if (failure.frame !== null) meta.push(`frame=${failure.frame}`);
  if (failure.location) meta.push(`at=${failure.location}`);
  if (failure.path) meta.push(`path=${failure.path}`);
  lines.push(`  - [${meta.join(" ")}] ${failure.detail}`);
  lines.push(`    hint: ${failure.hint}`);
  if (failure.replay) {
    lines.push(`    replay: --seed ${failure.replay.seed} --log ${failure.replay.log}`);
  }
  return lines;
}

/** Formats a single VerifyResult as a human-readable table + failure hints. */
export function formatVerifyReport(result: VerifyResult): string {
  const verdict = result.ok ? "PASS" : "FAIL";
  const lines: string[] = [
    `${result.slug}: ${verdict} (${result.framesRun} frames, ${result.logsRun} logs, ${Math.round(result.totalMs)}ms)`,
  ];

  for (const check of result.checks) {
    const name = check.name.padEnd(12, " ");
    const status = check.status.padEnd(8, " ");
    const ms = `${Math.round(check.ms)}ms`.padStart(6, " ");
    lines.push(`  ${name} ${status} ${ms}  (${check.failures.length} failures)`);
  }

  const failureLines: string[] = [];
  for (const check of result.checks) {
    for (const failure of check.failures) {
      failureLines.push(...formatFailure(check.name, failure));
    }
  }
  if (failureLines.length > 0) {
    lines.push("Failures:");
    lines.push(...failureLines);
  }

  return lines.join("\n");
}
