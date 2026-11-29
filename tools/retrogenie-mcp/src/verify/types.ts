// Result shapes shared by the Verify_Core checks. Spec: dev-kit, task 4.8; design "Verify_Core".
// BugClass comes from static-checks.ts, so there is one definition of each bug class.
export type { BugClass } from "./static-checks";

import type { BugClass } from "./static-checks";

export type ExecCheckName = "load" | "contract" | "frozen_step" | "random_logs";
export type CheckName = "typecheck" | "lint" | ExecCheckName;

/** A failing input: `replay` is set only for a random_logs failure, so it can be run again. */
export interface Failure {
  readonly bugClass: BugClass | null;
  readonly frame: number | null;
  readonly location?: string;
  readonly path?: string;
  readonly detail: string;
  readonly hint: string;
  readonly replay?: { readonly seed: number; readonly log: string };
}

export interface CheckResult {
  readonly name: CheckName;
  readonly status: "pass" | "fail" | "skipped";
  readonly failures: readonly Failure[];
  readonly ms: number;
}

export interface VerifyResult {
  readonly slug: string;
  readonly ok: boolean;
  readonly checks: readonly CheckResult[];
  readonly framesRun: number;
  readonly logsRun: number;
  readonly totalMs: number;
}
