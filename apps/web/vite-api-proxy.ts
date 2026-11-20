// Dev only: serves /api/genie and /api/avatar inside `vite dev`. The handlers are the same code the
// deployed Worker runs (apps/api/src/worker.ts). Only the Workers AI binding changes: it calls the
// Workers AI REST API with the account id and token from the repo-root .env. Both values are read
// here in Node. They never reach the browser bundle, because Vite exposes only VITE_ names.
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
}

const ROUTES = new Set(["/api/genie", "/api/avatar"]);
// Same numbers as apps/api/wrangler.toml. Change both together.
const GENIE_LIMIT = { limit: 6, periodMs: 60_000 };
const AVATAR_LIMIT = { limit: 4, periodMs: 60_000 };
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
      // The error body is not included, so no account detail reaches a log line.
      if (!response.ok || json === null || json.success !== true) {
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
  const { accountId, apiToken } = options;
  let warned = false;

  return {
    name: "retrogenie-api-proxy",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
        if (!ROUTES.has(pathname)) return next();
        if (
          accountId === undefined ||
          apiToken === undefined ||
          accountId === "" ||
          apiToken === ""
        ) {
          if (!warned) {
            warned = true;
            console.warn(
              "[api] CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN is missing from the repo-root .env. /api routes will answer 503.",
            );
          }
          return send(res, 503, "dev_credentials_missing");
        }
        try {
          const worker = (await server.ssrLoadModule(workerFile)) as WorkerModule;
          const env = {
            AI: restAi(accountId, apiToken),
            GENIE_LIMITER: windowLimiter(GENIE_LIMIT),
            AVATAR_LIMITER: windowLimiter(AVATAR_LIMIT),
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
