import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { CARRIED_OPS } from "./carry-over";
import type { GenieError, GenieLevel, GenieReply, Result } from "./types";

// Spec: ai-edit-pipeline, task 1.5. Requirements 3.1, 3.3, 3.12, 5.1, 5.9 (design C6).
// Checks the reply envelope's level, refusal, count, and op-type layout. The contents of each op
// are checked later by applyOps, the one op validator.

export type CheckedReply =
  | { readonly kind: "refusal"; readonly reason: string; readonly offer: string }
  | { readonly kind: "ops"; readonly level: GenieLevel; readonly ops: readonly unknown[] };

const START_TYPES: ReadonlySet<string> = new Set(["switch_template", "compose"]);

// Ops arrive as untrusted JSON, so only a plain object with a string type counts as an op.
const opType = (op: unknown): string | null => {
  if (typeof op !== "object" || op === null || Array.isArray(op)) return null;
  const type = (op as { readonly type?: unknown }).type;
  return typeof type === "string" ? type : null;
};

const isStartOp = (op: unknown): boolean => {
  const type = opType(op);
  return type !== null && START_TYPES.has(type);
};

// Level 1 has no start op. Level 2 starts with switch_template, level 3 with compose, and a start
// op may appear only at index 0.
const levelOpsMismatch = (level: GenieLevel, ops: readonly unknown[]): boolean => {
  if (level === 1) return ops.some(isStartOp);
  const required = level === 2 ? "switch_template" : "compose";
  if (opType(ops[0]) !== required) return true;
  return ops.some((op, index) => index > 0 && isStartOp(op));
};

const fail = (code: GenieError["code"], path: GenieError["path"]): Result<never, GenieError[]> => ({
  ok: false,
  error: [{ code, path }],
});

export function checkReply(
  reply: GenieReply,
  askedMax: GenieLevel,
): Result<CheckedReply, readonly GenieError[]> {
  if (reply.level > askedMax) return fail("level_not_allowed", ["level"]);

  if (reply.refusal !== null) {
    return {
      ok: true,
      value: { kind: "refusal", reason: reply.refusal.reason, offer: reply.refusal.offer },
    };
  }

  const { ops } = reply;
  if (ops.length === 0) return fail("empty_reply", ["ops"]);

  // Carried ops (carry-over) are added after a switch_template start, so the model gets fewer slots.
  const carried = opType(ops[0]) === "switch_template" ? CARRIED_OPS : 0;
  if (ops.length > SCHEMA_LIMITS.opsPerEditMax - carried) {
    return fail("limit_ops_per_edit_max", ["ops"]);
  }

  if (levelOpsMismatch(reply.level, ops)) return fail("level_ops_mismatch", ["ops"]);

  return { ok: true, value: { kind: "ops", level: reply.level, ops } };
}
