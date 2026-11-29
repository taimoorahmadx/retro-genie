import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { cartridgeSizeFns, decodeCartridge, fromShareText } from "@retrogenie/cartridge";
import { type RunResult, runFrames } from "@retrogenie/console";
import { MAX_SCRIPT_FRAMES, parseScript, scriptToLog } from "@retrogenie/devkit";
import { createGame, type GameState, hashGameState, simulation } from "@retrogenie/engines";
import { SCHEMA_LIMITS, type ValidRecipe, validateRecipe } from "@retrogenie/schema";
import { z } from "zod";
import { parseSlug } from "./paths";
import type { ToolResult } from "./registry";

export const RECIPE_INPUT_SHAPE = {
  recipe: z.record(z.string(), z.unknown()).optional(),
  shareText: z.string().optional(),
  templateId: z.string().optional(),
};

export interface RecipeInputArgs {
  readonly recipe?: Record<string, unknown> | undefined;
  readonly shareText?: string | undefined;
  readonly templateId?: string | undefined;
}

export interface ValidationIssue {
  readonly path: string;
  readonly message: string;
}

export type ResolveRecipeOutcome =
  | { readonly kind: "ok"; readonly recipe: ValidRecipe }
  | {
      readonly kind: "validation_error";
      readonly code: string;
      readonly errors: readonly ValidationIssue[];
    }
  | { readonly kind: "tool_error"; readonly message: string };

export function toolError(message: string): ToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: message }],
  };
}

export function toolJson(payload: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
  };
}

function validateRawRecipe(raw: unknown): ResolveRecipeOutcome {
  const checked = validateRecipe(raw, {
    catalog: [],
    limits: SCHEMA_LIMITS,
    sizeFns: cartridgeSizeFns,
  });
  if (checked.ok) {
    return { kind: "ok", recipe: checked.value };
  }
  return {
    kind: "validation_error",
    code: "invalid",
    errors: checked.error.map((issue) => ({
      path: issue.path.join("."),
      message: issue.code,
    })),
  };
}

function loadTemplateJson(
  templateId: string,
  repoRoot: string,
):
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly message: string } {
  let slug: string;
  try {
    slug = parseSlug(templateId);
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    };
  }

  const candidates = [
    path.join(repoRoot, "templates", "shelf", `${slug}.json`),
    path.join(repoRoot, "templates", "patterns", `${slug}.json`),
  ];
  const file = candidates.find((candidate) => existsSync(candidate));
  if (!file) {
    return { ok: false, message: `Unknown templateId "${slug}".` };
  }

  try {
    return { ok: true, value: JSON.parse(readFileSync(file, "utf8")) };
  } catch (err) {
    return {
      ok: false,
      message: `Template "${slug}" is not valid JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/** Resolves exactly one of `recipe`, `shareText`, or `templateId` into a `ValidRecipe`. */
export function resolveRecipeInput(args: RecipeInputArgs, repoRoot: string): ResolveRecipeOutcome {
  const provided =
    (args.recipe !== undefined ? 1 : 0) +
    (args.shareText !== undefined ? 1 : 0) +
    (args.templateId !== undefined ? 1 : 0);

  if (provided !== 1) {
    return {
      kind: "tool_error",
      message: "Provide exactly one of recipe, shareText, or templateId.",
    };
  }

  if (args.templateId !== undefined) {
    const loaded = loadTemplateJson(args.templateId, repoRoot);
    if (!loaded.ok) {
      return { kind: "tool_error", message: loaded.message };
    }
    return validateRawRecipe(loaded.value);
  }

  if (args.recipe !== undefined) {
    return validateRawRecipe(args.recipe);
  }

  const rawBytes = fromShareText(args.shareText ?? "");
  if (!rawBytes.ok) {
    return {
      kind: "validation_error",
      code: rawBytes.error.code,
      errors: [{ path: "", message: `Share text decode failed: ${rawBytes.error.code}` }],
    };
  }

  const decoded = decodeCartridge(rawBytes.value);
  if (!decoded.ok) {
    const err = decoded.error;
    const errors =
      err.code === "invalid" && err.errors
        ? err.errors.map((issue) => ({
            path: issue.path.join("."),
            message: issue.code,
          }))
        : [{ path: "", message: `Cartridge decode failed: ${err.code}` }];
    return {
      kind: "validation_error",
      code: err.code,
      errors,
    };
  }

  return { kind: "ok", recipe: decoded.value.cartridge.recipe };
}

/** Runs `frames` of a validated recipe with an optional devkit input script. */
export function runRecipeSimulation(
  recipe: ValidRecipe,
  frames: number,
  seed: number,
  scriptText?: string,
):
  | { readonly ok: true; readonly result: RunResult<GameState>; readonly finalHash: number }
  | { readonly ok: false; readonly message: string } {
  if (!Number.isInteger(frames) || frames < 0 || frames > MAX_SCRIPT_FRAMES) {
    return {
      ok: false,
      message: `frames must be an integer between 0 and ${MAX_SCRIPT_FRAMES}, got ${frames}.`,
    };
  }

  const log = new Uint8Array(frames);
  if (scriptText !== undefined) {
    const parsed = parseScript(scriptText);
    if (!parsed.ok) {
      return {
        ok: false,
        message: `Script error at line ${parsed.error.line}, col ${parsed.error.col}: ${parsed.error.reason}`,
      };
    }
    const scriptLog = scriptToLog(parsed.value);
    log.set(scriptLog.subarray(0, frames));
  }

  const initial = createGame(recipe, seed);
  const result = runFrames(simulation, initial, log, {
    checkpointEvery: frames > 0 ? frames : 1,
  });
  return {
    ok: true,
    result,
    finalHash: hashGameState(result.final),
  };
}
