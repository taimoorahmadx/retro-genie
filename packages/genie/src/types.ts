import type { EditContext, EditOp, ErrorCode, ValidRecipe } from "@retrogenie/schema";
import type { z } from "zod";
import type { AssetLibrary } from "./asset-library";
import type { GenieResponse } from "./genie-response";
import type { PatternCatalog } from "./pattern-catalog";

export type GenieLevel = 1 | 2 | 3;

export type GenieReply = z.infer<typeof GenieResponse>;

// Local to genie because it may not import the console package, which has its own Result of the
// same shape.
export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export interface LlmPrompt {
  readonly system: string;
  readonly user: string;
}

export type JsonSchema = Readonly<Record<string, unknown>>;

// Rejects on timeout or failure. The pipeline reads the rejection's kind to pick the error code.
export type LlmAdapter = (
  prompt: LlmPrompt,
  schema: JsonSchema,
  timeoutMs: number,
) => Promise<string>;

// Returns one unit-length vector per text, in order. Rejects with { kind: "timeout" } on timeout.
export type Embedder = (
  texts: readonly string[],
  timeoutMs: number,
) => Promise<readonly (readonly number[])[]>;

export interface GenieLimits {
  readonly maxCalls: number;
  readonly callTimeoutMs: number;
  readonly minRetryMs: number;
}

export const DEFAULT_LIMITS: GenieLimits = { maxCalls: 3, callTimeoutMs: 8_000, minRetryMs: 1_000 };

export interface GenieInput {
  readonly wish: string;
  readonly recipe: ValidRecipe;
  readonly maxLevel: GenieLevel;
  // Receipt time plus 15 seconds. Every model call is capped by what is left before this.
  readonly deadlineAt: number;
}

// What a headless run of a composed game says about it. The reason goes back to the model.
export type PlayVerdict = { readonly ok: true } | { readonly ok: false; readonly reason: string };

export interface GenieDeps {
  readonly llm: LlmAdapter;
  readonly now: () => number;
  readonly systemPrompt: string;
  readonly ctx: EditContext;
  readonly library: AssetLibrary;
  readonly limits?: GenieLimits;
  // Absent: TEMPLATES carries no Tags and no PATTERNS block is sent (arcade-shelf, C6).
  readonly patterns?: PatternCatalog;
  // On: when the model gives no usable reply, a shelf game whose keywords match the wish is
  // switched to, so the player gets a playable game and not a fizzle. Absent: off.
  readonly shelfFallback?: boolean;
  // Runs a composed game before the player gets it. A game that ends in a second, or cannot move,
  // counts as a failed level 3 reply (code "unplayable"). Absent: no check, as in the tests.
  readonly playCheck?: (recipe: ValidRecipe) => PlayVerdict;
}

// Codes of the schema package pass through unchanged. The rest are genie pipeline codes (design C4, C6).
export type GenieErrorCode =
  | ErrorCode
  | "bad_reply"
  | "bad_refusal"
  | "empty_reply"
  | "level_not_allowed"
  | "level_ops_mismatch"
  | "bad_compose"
  | "unknown_asset_id"
  | "unplayable"
  | "llm_failed"
  | "llm_timeout";

export interface GenieError {
  readonly code: GenieErrorCode;
  readonly path: readonly (string | number)[];
  readonly detail?: string;
}

export interface RunMeta {
  readonly calls: number;
  readonly codes: readonly GenieErrorCode[];
}

export type GenieResult =
  | {
      readonly kind: "ops";
      readonly level: GenieLevel;
      readonly ops: readonly EditOp[];
      readonly say: string;
      readonly meta: RunMeta;
    }
  | {
      readonly kind: "refusal";
      readonly level: GenieLevel;
      readonly reason: string;
      readonly offer: string;
      readonly meta: RunMeta;
    }
  | { readonly kind: "no_reply"; readonly meta: RunMeta };
