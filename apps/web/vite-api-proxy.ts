// Dev only: serves /api/genie and /api/avatar inside `vite dev`. The handlers are the same code the
// deployed Worker runs (apps/api/src/worker.ts), and the genie models are wired by the same
// genieDepsFromEnv. With GEMINI_API_KEY the genie needs nothing else. Workers AI is used for avatar
// vision, and for the genie when there is no Gemini key: it calls the Workers AI REST API with the
// account id and token from the repo-root .env. These values are read here in Node. They never
// reach the browser bundle, because Vite exposes only VITE_ names.
// Rate limits mirror apps/api/wrangler.toml, so a dev session behaves like production.
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Plugin } from "vite";

interface AiBinding {
  run(model: string, input: unknown): Promise<unknown>;
}
interface RateLimitBinding {
  limit(options: { readonly key: string }): Promise<{ readonly success: boolean }>;
}
interface WorkerModule {
  readonly default: { fetch(request: Request, env: unknown): Promise<Response> };
}

export interface ApiProxyOptions {
  readonly repoRoot: string;
  readonly accountId: string | undefined;
  readonly apiToken: string | undefined;
  // Dev only. When set, Gemini serves the genie (the Director and the old path). Several keys can
  // be given, separated by commas.
  readonly geminiApiKey?: string | undefined;
}

const ROUTES = new Set(["/api/genie", "/api/avatar"]);
// Same numbers as apps/api/wrangler.toml. Change both together.
const GENIE_LIMIT = { limit: 6, periodMs: 60_000 };
const AVATAR_LIMIT = { limit: 4, periodMs: 60_000 };
// Dev only. The 70B model takes about 30 s per call over the REST API, so the spec's 8 s and 15 s
// would always time out. The browser timeout in app.tsx must stay above deadlineMs. One call, no retry: a retry would double the wait.
const GENIE_DEV_TUNING = {
  limits: { maxCalls: 1, callTimeoutMs: 35_000, minRetryMs: 1_000 },
  deadlineMs: 60_000,
};
// Gemini answers in 2 to 14 s, so a run can make 3 calls. The per-call timeout must stay above the
// adapter's own budget (45 s, apps/api/src/gemini-adapter.ts), and the browser timeout in app.tsx
// above deadlineMs.
const GENIE_DEV_TUNING_FAST = {
  limits: { maxCalls: 3, callTimeoutMs: 50_000, minRetryMs: 1_000 },
  deadlineMs: 80_000,
};
// Headers the browser sets for the proxied request. Node sets or rewrites these itself.
const SKIPPED_HEADERS = new Set(["host", "connection", "content-length", "transfer-encoding"]);

// The Workers AI REST call. The binding returns the model output directly, while the REST API wraps
// it in { result, success }, so the wrapper is unwrapped here.
function restAi(accountId: string, apiToken: string): AiBinding {
  return {
    async run(model, input) {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`,
        {
          method: "POST",
          headers: { authorization: `Bearer ${apiToken}`, "content-type": "application/json" },
          body: JSON.stringify(input),
        },
      );
      const json = (await response.json().catch(() => null)) as {
        success?: unknown;
        result?: unknown;
      } | null;
      if (!response.ok || json === null || json.success !== true) {
        // Dev only: the body holds Cloudflare's reason (schema error, quota, upstream 5xx), never a secret.
        console.error(
          "[Cloudflare AI Error]",
          response.status,
          JSON.stringify(json)?.slice(0, 600),
        );
        throw new Error(`Workers AI call failed with HTTP ${response.status}`);
      }
      return json.result;
    },
  };
}

// A fixed window per key, the same shape as the production rate limiter binding.
function windowLimiter({ limit, periodMs }: { limit: number; periodMs: number }): RateLimitBinding {
  const hits = new Map<string, number[]>();
  return {
    async limit({ key }) {
      const now = Date.now();
      const recent = (hits.get(key) ?? []).filter((at) => now - at < periodMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { success: false };
      }
      recent.push(now);
      hits.set(key, recent);
      return { success: true };
    },
  };
}

// Copied into a plain Uint8Array, which is a valid fetch body; a Node Buffer is not typed as one.
async function readBody(req: IncomingMessage): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk as Buffer));
  return new Uint8Array(Buffer.concat(chunks));
}

function requestFrom(req: IncomingMessage, body: Uint8Array<ArrayBuffer> | undefined): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined || SKIPPED_HEADERS.has(name)) continue;
    headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  // Bodies are null, not undefined, for requests that have none (exactOptionalPropertyTypes).
  return new Request(`http://localhost${req.url ?? "/"}`, {
    method: req.method ?? "GET",
    headers,
    body: body ?? null,
  });
}

function send(res: ServerResponse, status: number, code: string): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ error: { code } }));
}

export function apiProxy(options: ApiProxyOptions): Plugin {
  const workerFile = path.resolve(options.repoRoot, "apps/api/src/worker.ts");
  const { accountId, apiToken, geminiApiKey } = options;
  const hasCloudflare = !(
    accountId === undefined ||
    apiToken === undefined ||
    accountId === "" ||
    apiToken === ""
  );
  const geminiApiKeys = (geminiApiKey ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter((key) => key !== "");
  const hasGemini = geminiApiKeys.length > 0;
  const cloudflareAi = hasCloudflare ? restAi(accountId as string, apiToken as string) : null;
  const warned = new Set<string>();
  return {
    name: "retrogenie-api-proxy",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
        if (!ROUTES.has(pathname)) return next();
        // The genie runs on Gemini alone. The avatar route always needs Workers AI vision.
        const isGenie = pathname === "/api/genie";
        if (!(isGenie ? hasGemini || cloudflareAi !== null : cloudflareAi !== null)) {
          if (!warned.has(pathname)) {
            warned.add(pathname);
            console.warn(
              isGenie
                ? "[api] GEMINI_API_KEY, or CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, is missing from the repo-root .env. /api/genie will answer 503."
                : "[api] CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are missing from the repo-root .env. /api/avatar will answer 503.",
            );
          }
          return send(res, 503, "dev_credentials_missing");
        }
        try {
          const worker = (await server.ssrLoadModule(workerFile)) as WorkerModule;
          const env = {
            ...(cloudflareAi === null ? {} : { AI: cloudflareAi }),
            GENIE_LIMITER: windowLimiter(GENIE_LIMIT),
            AVATAR_LIMITER: windowLimiter(AVATAR_LIMIT),
            GENIE_TUNING: hasGemini ? GENIE_DEV_TUNING_FAST : GENIE_DEV_TUNING,
            ...(hasGemini ? { GEMINI_API_KEY: geminiApiKeys.join(",") } : {}),
          };
          const method = req.method ?? "GET";
          const body = method === "GET" || method === "HEAD" ? undefined : await readBody(req);
          const response = await worker.default.fetch(requestFrom(req, body), env);
          res.statusCode = response.status;
          for (const [name, value] of response.headers) res.setHeader(name, value);
          res.end(new Uint8Array(await response.arrayBuffer()));
        } catch (error) {
          server.config.logger.error(`[api] ${pathname} failed: ${(error as Error).message}`);
          send(res, 500, "internal_error");
        }
      });
    },
  };
}
