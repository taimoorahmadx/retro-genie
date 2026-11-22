import {
  applyOps,
  type EditError,
  type EditOp,
  SCHEMA_LIMITS,
  type TemplateCatalog,
} from "@retrogenie/schema";
import { type AssetLibrary, promptMenu } from "./asset-library";
import { carryOver } from "./carry-over";
import { type CheckedReply, checkReply } from "./check-reply";
import { type ComposeOp, expandCompose } from "./compact-compose";
import {
  GENIE_DONE_LINE,
  PIPELINE_REFUSAL_OFFER,
  PIPELINE_REFUSAL_REASON,
  SEED_FALLBACK_LINE,
  SHELF_PICK_LINE,
} from "./genie-lines";
import { GenieResponse, replyJsonSchema } from "./genie-response";
import { selectPatterns } from "./pattern-select";
import { explainDroppedSwap, reTheme, startBase } from "./retheme";
import { pickShelfGame, rankShelfGame } from "./shelf-games";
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

// The games the genie may switch to: every catalog entry except the pattern recipes. Patterns are
// examples for compose. They are small, bare-art mechanic demos and never a game to land a player in.
// With no pattern catalog, every entry counts (the old behavior).
interface Templates {
  readonly catalog: TemplateCatalog;
  // null: no limit on the template ids a reply may name.
  readonly ids: ReadonlySet<string> | null;
}

const switchableTemplates = (deps: GenieDeps): Templates => {
  if (deps.patterns === undefined) return { catalog: deps.ctx.catalog, ids: null };
  const patternIds = new Set(deps.patterns.entries.map((entry) => entry.id));
  const catalog = deps.ctx.catalog.filter((entry) => !patternIds.has(entry.id));
  return { catalog, ids: new Set(catalog.map((entry) => entry.id)) };
};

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
  templates: Templates,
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

  // swap_art and the title of a switched game become plain set ops. A composed recipe has its
  // own art, so a swap_art after compose has nothing to swap and is dropped.
  let startOps = expanded.ops;
  if (expanded.composed === null) {
    const start = startBase(startOps, input.recipe, deps.ctx.catalog, templates.ids);
    if (!start.ok) return { kind: "failed", errors: start.errors, declaredLevel: reply.level };
    const swaps = startOps.filter((op) => (op as { type?: unknown } | null)?.type === "swap_art");
    startOps = reTheme(
      startOps,
      { base: start.base, library: deps.library },
      { newTitle: start.newTitle },
    );
    // Every op was a swap that did not fit. Nothing would change, so the reply must not pass: the
    // say line would claim a change that never happens.
    if (startOps.length === 0) {
      const detail = explainDroppedSwap(swaps[0], { base: start.base, library: deps.library });
      return {
        kind: "failed",
        errors: [{ code: "empty_reply", path: ["ops"], detail }],
        declaredLevel: reply.level,
      };
    }
  } else {
    startOps = startOps.filter((op) => (op as { type?: unknown } | null)?.type !== "swap_art");
  }

  const startType = (startOps[0] as { readonly type?: unknown } | undefined)?.type;
  const finalOps =
    startType === "switch_template" || startType === "compose"
      ? carryOver(input.recipe, startOps as EditOp[], expanded.composed)
      : startOps;

  const applied = applyOps(input.recipe, finalOps, deps.ctx);
  if (!applied.ok) {
    return {
      kind: "failed",
      errors: applied.error.map(toGenieError),
      declaredLevel: reply.level,
    };
  }
  // A composed game must also be a game. The reason is the error detail, so the retry can read it.
  if (expanded.composed !== null && deps.playCheck !== undefined) {
    const verdict = deps.playCheck(applied.value);
    if (!verdict.ok) {
      return {
        kind: "failed",
        errors: [{ code: "unplayable", path: [], detail: verdict.reason }],
        declaredLevel: reply.level,
      };
    }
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
  const templates = switchableTemplates(deps);
  // Two or more keyword hits make a game the clear nearest, and the model is told so.
  const ranked = rankShelfGame(
    input.wish,
    templates.catalog.map((entry) => entry.id),
  );
  const nearest = ranked !== null && ranked.score >= 2 ? ranked.id : null;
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
        catalog: templates.catalog,
        patterns: deps.patterns,
        examples: askedMax === 3 ? examples : [],
        nearestGame: nearest,
        // Level 3 gets tiles and sprites. Lower levels get the sprites only, for swap_art.
        library: { menu: promptMenu(deps.library, askedMax === 3) },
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

      const judged = judge(text, input, askedMax, deps, fellBack, templates);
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

  // Nothing usable came back from the model, but a keyword in the wish may still name a shelf game.
  // Then the player gets a real game instead of a fizzle. A wish with no matching keyword gets the
  // fizzle as before, so an unsafe wish never turns into anything.
  const fallback = shelfFallback(input, deps, templates);
  if (fallback !== null) return { ...fallback, meta: meta() };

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

// Level 2 without the model: the shelf game whose keywords match the wish, switched to through the
// same checks as a model reply. Off unless the deployment turns it on (GenieDeps.shelfFallback).
function shelfFallback(
  input: GenieInput,
  deps: GenieDeps,
  templates: Templates,
): { kind: "ops"; level: GenieLevel; ops: EditOp[]; say: string } | null {
  if (deps.shelfFallback !== true) return null;
  const picked = pickShelfGame(
    input.wish,
    templates.catalog.map((entry) => entry.id),
  );
  if (picked === null) return null;
  const text = JSON.stringify({
    level: 2,
    ops: [{ type: "switch_template", templateId: picked }],
    say: SHELF_PICK_LINE,
    refusal: null,
  });
  const judged = judge(text, input, 2, deps, false, templates);
  return judged.kind === "ops"
    ? { kind: "ops", level: judged.level, ops: judged.ops, say: judged.say }
    : null;
}
