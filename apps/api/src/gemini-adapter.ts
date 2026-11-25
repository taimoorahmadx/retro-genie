import type { Embedder, JsonSchema, LlmAdapter, LlmPrompt } from "@retrogenie/genie";

// Native Gemini adapter (D-111): generate with a JSON schema, and embed. The retry policy is the
// one apps/web/vite-api-proxy.ts uses for the old OpenAI-compatible path: alternate models, rotate
// keys on 429, back off on 5xx, stop at an overall budget.

// The first two are the list in GEMINI_MODELS of apps/web/vite-api-proxy.ts (apps/api may not
// import from apps/web). The last one is tried only after the others fail; a model that the key
// does not offer answers 404 and is dropped for that run.
export const DEFAULT_GEMINI_MODELS: readonly string[] = [
  "gemini-3.8-flash",
  "gemini-flash-lite-latest",
  "gemini-3.5-flash-lite",
];
export const DEFAULT_EMBED_MODEL = "gemini-embedding-001";
export const DEFAULT_EMBED_DIMS = 256;

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
// Per run, retrying until this much time is used (or the caller's timeout, if shorter).
const BUDGET_MS = 45_000;
// One attempt never takes more than this, so a hanging call cannot use up the whole budget.
const ATTEMPT_MS = 25_000;
// Pause before each retry. The last value repeats.
const BACKOFF_MS: readonly number[] = [500, 1_000, 2_000];
const RETRYABLE = new Set([500, 502, 503, 504]);

export interface GeminiConfig {
  readonly apiKeys: readonly string[]; // rotated on 429
  readonly models: readonly string[];
  readonly embedModel: string;
  readonly embedDims: number;
  readonly schemaMode?: "json_schema" | "json_object";
  // Extra text after the user prompt (the old path's format reminder).
  readonly appendToUser?: string;
  readonly fetchFn?: typeof fetch; // for tests
  // For tests, so a backoff does not wait in real time.
  readonly sleepFn?: (ms: number) => Promise<void>;
}

export function geminiConfigFromEnv(env: Record<string, string | undefined>): GeminiConfig | null {
  const apiKeys = (env.GEMINI_API_KEY ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter((key) => key.length > 0);
  if (apiKeys.length === 0) return null;
  const embedModel = env.GEMINI_EMBED_MODEL?.trim();
  return {
    apiKeys,
    models: DEFAULT_GEMINI_MODELS,
    embedModel: embedModel !== undefined && embedModel !== "" ? embedModel : DEFAULT_EMBED_MODEL,
    embedDims: DEFAULT_EMBED_DIMS,
  };
}

interface TimeoutError extends Error {
  readonly kind: "timeout";
}
const timeoutError = (timeoutMs: number): TimeoutError =>
  Object.assign(new Error(`Gemini call timed out after ${timeoutMs} ms`), {
    kind: "timeout" as const,
  });

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

interface Outcome {
  readonly status: number;
  readonly json: unknown;
  readonly timedOut: boolean;
}

async function post(
  fetchFn: typeof fetch,
  url: string,
  key: string,
  body: unknown,
  timeoutMs: number,
): Promise<Outcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchFn(url, {
      method: "POST",
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const json: unknown = await response.json().catch(() => null);
    return { status: response.status, json, timedOut: false };
  } catch {
    // An abort or a network failure. Only an abort is a timeout.
    return { status: 504, json: null, timedOut: controller.signal.aborted };
  } finally {
    clearTimeout(timer);
  }
}

const errorMessage = (json: unknown): string => {
  const message = (json as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof message === "string" ? message : "";
};

const replyText = (json: unknown): string => {
  const parts = (json as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] } | null)
    ?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts.map((part) => (typeof part.text === "string" ? part.text : "")).join("");
};

export function createGeminiLlm(config: GeminiConfig): LlmAdapter {
  const fetchFn = config.fetchFn ?? fetch;
  const sleep = config.sleepFn ?? defaultSleep;
  // Remembered across calls, like the proxy's key index: a key that hit 429 stays skipped, and a
  // model that rejected thinkingConfig or responseJsonSchema keeps the working form.
  let keyIndex = 0;
  const noThinking = new Set<string>();
  const oldSchemaKey = new Set<string>();

  return async (prompt: LlmPrompt, schema: JsonSchema, timeoutMs: number): Promise<string> => {
    const user =
      config.appendToUser === undefined ? prompt.user : `${prompt.user}\n\n${config.appendToUser}`;
    const budgetMs = Math.min(BUDGET_MS, timeoutMs);
    const startedAt = Date.now();
    const models = [...config.models];
    const buildBody = (model: string): unknown => {
      const generationConfig: Record<string, unknown> = {
        responseMimeType: "application/json",
        temperature: 0.7,
        maxOutputTokens: 1024,
      };
      if (config.schemaMode !== "json_object") {
        generationConfig[oldSchemaKey.has(model) ? "responseSchema" : "responseJsonSchema"] =
          schema;
      }
      if (!noThinking.has(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
      return {
        systemInstruction: { parts: [{ text: prompt.system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig,
      };
    };

    let lastStatus = 0;
    let lastTimedOut = false;
    let attempt = 0;
    // A parameter fix retries the same model at once, without a pause or a new attempt number.
    let sameModelRetry = false;
    while (models.length > 0 && keyIndex < config.apiKeys.length) {
      if (attempt > 0 && !sameModelRetry) {
        const pause = BACKOFF_MS[Math.min(attempt - 1, BACKOFF_MS.length - 1)] ?? 0;
        if (Date.now() - startedAt + pause >= budgetMs) break;
        await sleep(pause);
      }
      const left = budgetMs - (Date.now() - startedAt);
      if (left <= 0) break;
      const model = models[attempt % models.length] as string;
      sameModelRetry = false;

      const outcome = await post(
        fetchFn,
        `${BASE_URL}/${model}:generateContent`,
        config.apiKeys[keyIndex] as string,
        buildBody(model),
        Math.min(ATTEMPT_MS, left),
      );
      lastStatus = outcome.status;
      lastTimedOut = outcome.timedOut;
      if (outcome.status === 200) {
        const text = replyText(outcome.json);
        if (text !== "") return text;
        // A 200 with no text (blocked or empty) is worth one more try on the next model.
        lastStatus = 502;
        attempt += 1;
        continue;
      }
      if (outcome.status === 400) {
        const message = errorMessage(outcome.json);
        if (
          (/thinking/i.test(message) || /invalid argument/i.test(message)) &&
          !noThinking.has(model)
        ) {
          noThinking.add(model);
          sameModelRetry = true;
          continue;
        }
        if (
          (/responseJsonSchema/i.test(message) || /invalid argument/i.test(message)) &&
          !oldSchemaKey.has(model)
        ) {
          oldSchemaKey.add(model);
          sameModelRetry = true;
          continue;
        }
        console.error(`[Gemini Error 400] ${model}:`, JSON.stringify(outcome.json));
        break;
      }
      if (outcome.status === 429) {
        // This key is used up for now. The next one is tried right away.
        keyIndex += 1;
        continue;
      }
      if (outcome.status === 404) {
        // The model is not offered on this key. Drop it for this run.
        models.splice(models.indexOf(model), 1);
        continue;
      }
      if (!RETRYABLE.has(outcome.status)) break;
      attempt += 1;
    }
    if (lastTimedOut) throw timeoutError(timeoutMs);
    throw new Error(`Gemini call failed with HTTP ${lastStatus}`);
  };
}

const unit = (values: readonly number[]): number[] => {
  const length = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  return length === 0 ? [...values] : values.map((value) => value / length);
};

export function createGeminiEmbedder(config: GeminiConfig): Embedder {
  const fetchFn = config.fetchFn ?? fetch;
  let keyIndex = 0;
  return async (texts, timeoutMs) => {
    if (texts.length === 0) return [];
    const startedAt = Date.now();
    const body = {
      requests: texts.map((text) => ({
        model: `models/${config.embedModel}`,
        content: { parts: [{ text }] },
        taskType: "SEMANTIC_SIMILARITY",
        outputDimensionality: config.embedDims,
      })),
    };
    let lastStatus = 0;
    let lastMessage = "";
    let saw429 = false;
    for (let tried = 0; tried < config.apiKeys.length; tried += 1) {
      const left = timeoutMs - (Date.now() - startedAt);
      if (left <= 0) throw timeoutError(timeoutMs);
      const key = config.apiKeys[keyIndex % config.apiKeys.length] as string;
      const outcome = await post(
        fetchFn,
        `${BASE_URL}/${config.embedModel}:batchEmbedContents`,
        key,
        body,
        left,
      );
      lastStatus = outcome.status;
      lastMessage = errorMessage(outcome.json);
      if (outcome.timedOut) throw timeoutError(timeoutMs);
      if (outcome.status === 429) {
        saw429 = true;
        keyIndex += 1;
        continue;
      }
      if (outcome.status === 403) {
        console.error(`[Gemini Embed 403] ${lastMessage || "Permission denied"}`);
        keyIndex += 1;
        continue;
      }
      if (outcome.status !== 200) break;
      const embeddings = (outcome.json as { embeddings?: { values?: unknown }[] } | null)
        ?.embeddings;
      if (!Array.isArray(embeddings) || embeddings.length !== texts.length) {
        throw new Error("Gemini embedding reply has the wrong number of vectors");
      }
      return embeddings.map((entry) => {
        const values = entry.values;
        if (!Array.isArray(values) || !values.every((value) => typeof value === "number")) {
          throw new Error("Gemini embedding reply has an unusable vector");
        }
        return unit(values as number[]);
      });
    }
    const status = saw429 && lastStatus === 403 ? 429 : lastStatus;
    const detail = lastMessage !== "" ? `: ${lastMessage}` : "";
    throw new Error(`Gemini embedding call failed with HTTP ${status}${detail}`);
  };
}
