import {
  type AssetLibrary,
  createAssetLibrary,
  type GenieLevel,
  type GenieLimits,
  GenieRequest,
  type GenieResult,
  type LlmAdapter,
  type PatternCatalog,
  type PlayVerdict,
  runGenie,
} from "@retrogenie/genie";
import assetLibraryJson from "@retrogenie/genie/asset-library.json";
import { SYSTEM_PROMPT } from "@retrogenie/genie/system-prompt";
import {
  type EditContext,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import type { GenieEnv } from "./bindings";
import { type LogEntry, writeLog } from "./log";
import { checkPlayable } from "./play-check";
import { createRateLimiter } from "./rate-limit";
import { seedEditContext, seedPatternCatalog } from "./seeds";
import { createWorkersAiAdapter } from "./workers-ai-adapter";

export type { LogEntry } from "./log";

// Spec: ai-edit-pipeline, task 1.6 (design C8). Guards run in R6 order and none of them reaches
// the model. One exit (`respond`) writes exactly one log entry per request.
export interface RouteDeps {
  readonly llm: LlmAdapter;
  readonly limiter: (key: string) => Promise<boolean>;
  readonly now: () => number;
  readonly log: (entry: LogEntry) => void;
  readonly systemPrompt: string;
  readonly library: AssetLibrary;
  readonly ctx: () => EditContext;
  // The Pattern_Catalog. Absent: TEMPLATES has no Tags and no PATTERNS block (arcade-shelf, C7).
  readonly patterns?: PatternCatalog;
  // Passed to runGenie: with no usable model reply, a keyword in the wish may pick a shelf game.
  readonly shelfFallback?: boolean;
  // Passed to runGenie: runs a composed game headless and rejects one that is not playable.
  readonly playCheck?: (recipe: ValidRecipe) => PlayVerdict;
  // Optional overrides for local dev, where Workers AI over REST is slower than the binding.
  // Production never sets them, so the spec values apply (R6, 15 s deadline, 8 s per call).
  readonly limits?: GenieLimits;
  readonly deadlineMs?: number;
}

interface GenieRequestBody {
  readonly wish: string;
  readonly recipe: Record<string, unknown>;
  readonly maxLevel: GenieLevel;
}

const BODY_LIMIT_BYTES = 98_304;
const DEFAULT_DEADLINE_MS = 15_000;
const TEXT_DECODER = new TextDecoder("utf-8", { fatal: true });

interface Outcome {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Readonly<Record<string, string>>;
  readonly meta: Omit<LogEntry, "route" | "status" | "latencyMs">;
}

const JSON_HEADERS: Readonly<Record<string, string>> = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

const failure = (
  status: number,
  code: string,
  headers: Readonly<Record<string, string>> = {},
): Outcome => ({
  status,
  body: { error: { code } },
  headers: { ...headers },
  meta: { code },
});

// Reads the body through a counting reader. Returns null once the body is over the limit, so a
// false or missing Content-Length cannot hide an oversize body.
async function readBody(request: Request): Promise<Uint8Array | null> {
  if (request.body === null) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > BODY_LIMIT_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

// The wish is trimmed before the schema check, so a whitespace-only wish is an empty wish.
const parseRequest = (text: string): GenieRequestBody | null => {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const candidate =
    typeof raw === "object" && raw !== null && !Array.isArray(raw) && "wish" in raw
      ? { ...raw, wish: typeof raw.wish === "string" ? raw.wish.trim() : raw.wish }
      : raw;
  const parsed = GenieRequest.safeParse(candidate);
  return parsed.success ? parsed.data : null;
};

const resultOutcome = (result: GenieResult): Outcome => {
  if (result.kind === "no_reply") {
    return {
      status: 504,
      body: { error: { code: "genie_timeout" } },
      headers: {},
      meta: { code: "genie_timeout", retries: Math.max(0, result.meta.calls - 1) },
    };
  }
  const retries = Math.max(0, result.meta.calls - 1);
  if (result.kind === "refusal") {
    return {
      status: 200,
      body: {
        level: result.level,
        ops: [],
        say: "",
        refusal: { reason: result.reason, offer: result.offer },
      },
      headers: {},
      meta: { level: result.level, ops: 0, retries },
    };
  }
  return {
    status: 200,
    body: { level: result.level, ops: result.ops, say: result.say, refusal: null },
    headers: {},
    meta: { level: result.level, ops: result.ops.length, retries },
  };
};

async function runGuards(request: Request, deps: RouteDeps, startedAt: number): Promise<Outcome> {
  if (request.method !== "POST") return failure(405, "method_not_allowed", { allow: "POST" });

  const bytes = await readBody(request);
  if (bytes === null) return failure(413, "body_too_large");

  const key = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (!(await deps.limiter(key).catch(() => false))) return failure(429, "rate_limited");

  let text: string;
  try {
    text = TEXT_DECODER.decode(bytes);
  } catch {
    return failure(400, "bad_request");
  }
  const body = parseRequest(text);
  if (body === null) return failure(400, "bad_request");

  const ctx = deps.ctx();
  const recipe = validateRecipe(body.recipe, {
    catalog: ctx.catalog,
    limits: SCHEMA_LIMITS,
    sizeFns: standInSizeFns,
  });
  if (!recipe.ok) return failure(400, "bad_recipe");

  const result = await runGenie(
    {
      wish: body.wish,
      recipe: recipe.value,
      maxLevel: body.maxLevel,
      deadlineAt: startedAt + (deps.deadlineMs ?? DEFAULT_DEADLINE_MS),
    },
    {
      llm: deps.llm,
      now: deps.now,
      systemPrompt: deps.systemPrompt,
      ctx,
      library: deps.library,
      ...(deps.patterns === undefined ? {} : { patterns: deps.patterns }),
      ...(deps.shelfFallback === true ? { shelfFallback: true } : {}),
      ...(deps.playCheck === undefined ? {} : { playCheck: deps.playCheck }),
      ...(deps.limits === undefined ? {} : { limits: deps.limits }),
    },
  );
  return resultOutcome(result);
}

export function createGenieHandler(deps: RouteDeps): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const startedAt = deps.now();
    let outcome: Outcome;
    try {
      outcome = await runGuards(request, deps, startedAt);
    } catch {
      outcome = failure(500, "internal_error");
    }
    deps.log({
      route: "genie",
      status: outcome.status,
      ...outcome.meta,
      latencyMs: Math.max(0, deps.now() - startedAt),
    });
    return new Response(JSON.stringify(outcome.body), {
      status: outcome.status,
      headers: { ...JSON_HEADERS, ...outcome.headers },
    });
  };
}

// Production wiring. Built per request from the bindings; the prompt, library, and seeds are
// loaded once per isolate by module scope and the seed cache.
const LIBRARY = createAssetLibrary(assetLibraryJson);

export function handleGenieRequest(
  request: Request,
  env: GenieEnv,
  deps?: RouteDeps,
): Promise<Response> {
  const wired: RouteDeps = deps ?? {
    llm: createWorkersAiAdapter(env.AI),
    limiter: createRateLimiter(env.GENIE_LIMITER),
    now: () => Date.now(),
    log: writeLog,
    systemPrompt: SYSTEM_PROMPT,
    library: LIBRARY,
    ctx: seedEditContext,
    patterns: seedPatternCatalog(),
    // A wish whose reply the model gets wrong still ends in a playable shelf game (D-109).
    shelfFallback: true,
    playCheck: checkPlayable,
    ...(env.GENIE_TUNING === undefined ? {} : env.GENIE_TUNING),
  };
  return createGenieHandler(wired)(request);
}
