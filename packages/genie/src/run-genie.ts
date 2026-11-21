import { applyOps, type EditError, type EditOp, SCHEMA_LIMITS } from "@retrogenie/schema";
import { type AssetLibrary, libraryMenu } from "./asset-library";
import { carryOver } from "./carry-over";
import { type CheckedReply, checkReply } from "./check-reply";
import { type ComposeOp, expandCompose } from "./compact-compose";
import {
  GENIE_DONE_LINE,
  PIPELINE_REFUSAL_OFFER,
  PIPELINE_REFUSAL_REASON,
  SEED_FALLBACK_LINE,
} from "./genie-lines";
import { GenieResponse, replyJsonSchema } from "./genie-response";
import { selectPatterns } from "./pattern-select";
import {
  DEFAULT_LIMITS,
  type GenieDeps,
  type GenieError,
  type GenieErrorCode,
  type GenieInput,
  type GenieLevel,
  type GenieReply,
  type GenieResult,
  type RunMeta,
} from "./types";
import { buildUserPrompt, type PatternExample } from "./user-prompt";

// Spec: ai-edit-pipeline, task 1.5. Requirements 3.4, 4.4 to 4.9, 5.4 to 5.6, 5.8, 5.9 (design C7).
// The pipeline never throws. Every reply is checked before any op reaches the game, so a model
// reply can at worst cost a retry (property AI-P1).

const TEXT_MAX = SCHEMA_LIMITS.textLengthMax;

const countChars = (text: string): number => [...text].length;

// Cuts to `max` code points at a word boundary, with an ellipsis that counts as one of them.
const cutAtWord = (text: string, max: number): string => {
  if (countChars(text) <= max) return text;
  const head = [...text].slice(0, max - 1).join("");
  const space = head.lastIndexOf(" ");
  const base = space > 0 ? head.slice(0, space) : head;
  return `${base}…`;
};

// The genie line. After a level 3 fallback, the fixed line follows the model's line when both fit,
// and stands alone otherwise.
const fitSay = (say: string, fellBack: boolean): string => {
  const cleaned = say.replace(/\s+/g, " ").trim();
  if (!fellBack) return cleaned === "" ? GENIE_DONE_LINE : cutAtWord(cleaned, TEXT_MAX);
  const combined = cleaned === "" ? SEED_FALLBACK_LINE : `${cleaned} ${SEED_FALLBACK_LINE}`;
  return countChars(combined) <= TEXT_MAX ? combined : SEED_FALLBACK_LINE;
};

const parseReply = (text: string): GenieReply | null => {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = GenieResponse.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

// A rejection with kind "timeout" is a timeout. Any other rejection is a failure.
const llmErrorCode = (error: unknown): GenieErrorCode => {
  const kind =
    typeof error === "object" && error !== null ? (error as { kind?: unknown }).kind : undefined;
  return kind === "timeout" ? "llm_timeout" : "llm_failed";
};

const toGenieError = (error: EditError): GenieError => ({ code: error.code, path: error.path });

type Expanded =
  | { readonly ok: true; readonly ops: unknown[]; readonly composed: ComposeOp | null }
  | { readonly ok: false; readonly errors: readonly GenieError[] };

// Expands a compose start op into a full recipe. Other ops pass through unchanged.
const expandStart = (ops: readonly unknown[], library: AssetLibrary): Expanded => {
  const first = ops[0] as { readonly type?: unknown; readonly recipe?: unknown } | undefined;
  if (first?.type !== "compose") return { ok: true, ops: [...ops], composed: null };
  const expanded = expandCompose(first.recipe, library);
  if (!expanded.ok) return { ok: false, errors: expanded.error };
  return { ok: true, ops: [expanded.value, ...ops.slice(1)], composed: expanded.value };
};

type Judged =
  | {
      readonly kind: "refusal";
      readonly level: GenieLevel;
      readonly reason: string;
      readonly offer: string;
    }
  | {
      readonly kind: "ops";
      readonly level: GenieLevel;
      readonly ops: EditOp[];
      readonly say: string;
    }
  | {
      readonly kind: "failed";
      readonly errors: readonly GenieError[];
      readonly declaredLevel: GenieLevel | null;
    };

// Runs one reply through the checks. The input recipe is only read here: applyOps clones it.
const judge = (
  text: string,
  input: GenieInput,
  askedMax: GenieLevel,
  deps: GenieDeps,
  fellBack: boolean,
): Judged => {
  const reply = parseReply(text);
  if (reply === null)
    return { kind: "failed", errors: [{ code: "bad_reply", path: [] }], declaredLevel: null };

  const checked: { ok: true; value: CheckedReply } | { ok: false; error: readonly GenieError[] } =
    checkReply(reply, askedMax);
  if (!checked.ok) return { kind: "failed", errors: checked.error, declaredLevel: reply.level };
  const value = checked.value;
  if (value.kind === "refusal") {
    return { kind: "refusal", level: reply.level, reason: value.reason, offer: value.offer };
  }

  const expanded = expandStart(value.ops, deps.library);
  if (!expanded.ok) return { kind: "failed", errors: expanded.errors, declaredLevel: reply.level };

  const startType = (expanded.ops[0] as { readonly type?: unknown } | undefined)?.type;
  const finalOps =
    startType === "switch_template" || startType === "compose"
      ? carryOver(input.recipe, expanded.ops as EditOp[], expanded.composed)
      : expanded.ops;

  const applied = applyOps(input.recipe, finalOps, deps.ctx);
  if (!applied.ok) {
    return {
      kind: "failed",
      errors: applied.error.map(toGenieError),
      declaredLevel: reply.level,
    };
  }
  // applyOps accepted the ops, so they are valid edit ops.
  return {
    kind: "ops",
    level: value.level,
    ops: finalOps as EditOp[],
    say: fitSay(reply.say, fellBack),
  };
};

// The patterns the wish selects, as recipes from the edit context. An id the context does not hold
// is skipped, so the block never names a game the app cannot load.
const selectExamples = (wish: string, deps: GenieDeps): PatternExample[] => {
  if (deps.patterns === undefined) return [];
  const examples: PatternExample[] = [];
  for (const id of selectPatterns(wish, deps.patterns)) {
    const entry = deps.ctx.catalog.find((candidate) => candidate.id === id);
    if (entry !== undefined) examples.push({ id, recipe: entry.recipe });
  }
  return examples;
};

export async function runGenie(input: GenieInput, deps: GenieDeps): Promise<GenieResult> {
  const limits = deps.limits ?? DEFAULT_LIMITS;
  // Chosen once per run, so every retry sees the same examples.
  const examples = selectExamples(input.wish, deps);
  const codes: GenieErrorCode[] = [];
  let calls = 0;
  let gotReply = false;
  let askedMax: GenieLevel = input.maxLevel;
  let level3Failures = 0;
  let fellBack = false;
  let previousErrors: readonly GenieError[] = [];

  const meta = (): RunMeta => ({ calls, codes: [...codes] });

  try {
    for (;;) {
      const remaining = input.deadlineAt - deps.now();
      const allowed =
        calls === 0 ? remaining > 0 : calls < limits.maxCalls && remaining >= limits.minRetryMs;
      if (!allowed) break;

      calls += 1;
      const timeoutMs = Math.min(limits.callTimeoutMs, remaining);
      const user = buildUserPrompt({
        recipe: input.recipe,
        catalog: deps.ctx.catalog,
        patterns: deps.patterns,
        examples: askedMax === 3 ? examples : [],
        library: askedMax === 3 ? { menu: libraryMenu(deps.library) } : null,
        wish: input.wish,
        maxLevel: askedMax,
        previousErrors,
      });

      let text: string;
      try {
        text = await deps.llm(
          { system: deps.systemPrompt, user },
          replyJsonSchema(askedMax, deps.library),
          timeoutMs,
        );
      } catch (error) {
        const code = llmErrorCode(error);
        codes.push(code);
        previousErrors = [{ code, path: [] }];
        continue;
      }
      gotReply = true;

      const judged = judge(text, input, askedMax, deps, fellBack);
      if (judged.kind === "refusal") {
        return {
          kind: "refusal",
          level: judged.level,
          reason: judged.reason,
          offer: judged.offer,
          meta: meta(),
        };
      }
      if (judged.kind === "ops") {
        return { kind: "ops", level: judged.level, ops: judged.ops, say: judged.say, meta: meta() };
      }

      for (const error of judged.errors) codes.push(error.code);
      previousErrors = judged.errors;
      if (askedMax === 3 && judged.declaredLevel === 3) {
        level3Failures += 1;
        if (level3Failures === 2) {
          askedMax = 2;
          fellBack = true;
        }
      }
    }
  } catch {
    // An unexpected exception ends the loop. The outcome below depends only on whether a reply came back.
  }

  if (gotReply) {
    return {
      kind: "refusal",
      level: input.maxLevel,
      reason: PIPELINE_REFUSAL_REASON,
      offer: PIPELINE_REFUSAL_OFFER,
      meta: meta(),
    };
  }
  return { kind: "no_reply", meta: meta() };
}
