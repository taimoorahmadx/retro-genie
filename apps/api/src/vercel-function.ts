import type { IncomingMessage, ServerResponse } from "node:http";
import type { AiBinding, GenieEnv } from "./bindings";
import { handleGenieRequest } from "./genie-route";
import { createMemoryLimiter } from "./memory-rate-limit";

// D-127: the genie route as a Vercel Node function. The route code is the same one the dev server
// runs (genie-route.ts). This file only turns a Node request into a web Request and back, reads
// GEMINI_API_KEY from the function's environment, and supplies the rate limiter.
const GENIE_PATH = "/api/genie";
// Same numbers as apps/api/wrangler.toml and vite-api-proxy.ts. Change all three together.
const GENIE_LIMIT = { limit: 6, periodMs: 60_000 };
// The whole function must finish inside the platform limit (maxDuration, set in
// apps/web/scripts/build-vercel-output.mjs, 60 s). The run deadline leaves 10 s for the
// fallback game and the reply. A call may use up to the deadline: Gemini answers in 2 to 14 s, so
// up to 3 calls fit when the model is quick, and a slow one is cut at the deadline.
const GENIE_TUNING = {
  limits: { maxCalls: 3, callTimeoutMs: 50_000, minRetryMs: 1_000 },
  deadlineMs: 50_000,
};
// A little above the route's own 96 KiB limit, so the route answers 413 for a body just over it.
const BODY_CAP_BYTES = 131_072;
// Never reached: with a Gemini key the route does not touch Workers AI. The stub keeps the
// route's environment type honest and fails loudly if that ever changes.
const NO_WORKERS_AI: AiBinding = {
  run: () => Promise.reject(new Error("Workers AI is not available on Vercel")),
};
const limiter = createMemoryLimiter(GENIE_LIMIT);
function sendJson(res: ServerResponse, status: number, code: string): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify({ error: { code } }));
}
// null when the body is over the cap.
async function readBody(req: IncomingMessage): Promise<Uint8Array<ArrayBuffer> | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.from(chunk as Buffer);
    total += buffer.byteLength;
    if (total > BODY_CAP_BYTES) return null;
    chunks.push(buffer);
  }
  return new Uint8Array(Buffer.concat(chunks));
}
// The route keys its rate limit on `cf-connecting-ip`. Vercel sets x-real-ip and x-forwarded-for
// itself and overwrites any value the client sent, so they are safe to trust here. The client's
// own `cf-connecting-ip` is dropped first, so it cannot choose its own limiter key.
function requestFrom(req: IncomingMessage, body: Uint8Array<ArrayBuffer>): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (name === "host" || name === "connection" || name === "content-length") continue;
    if (name === "transfer-encoding" || name === "cf-connecting-ip") continue;
    headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  }
  const realIp = req.headers["x-real-ip"];
  const forwarded = req.headers["x-forwarded-for"];
  const firstForwarded = (Array.isArray(forwarded) ? forwarded.join(",") : forwarded)
    ?.split(",")[0]
    ?.trim();
  const clientIp = (Array.isArray(realIp) ? realIp[0] : realIp) ?? firstForwarded;
  if (clientIp !== undefined && clientIp !== "") headers.set("cf-connecting-ip", clientIp);
  const method = req.method ?? "GET";
  const hasBody = method !== "GET" && method !== "HEAD";
  return new Request(`https://localhost${req.url ?? "/"}`, {
    method,
    headers,
    body: hasBody ? body : null,
  });
}
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { pathname } = new URL(req.url ?? "/", "https://localhost");
  if (pathname !== GENIE_PATH) return sendJson(res, 404, "not_found");
  const geminiApiKey = process.env.GEMINI_API_KEY;
  if (geminiApiKey === undefined || geminiApiKey.trim() === "") {
    // The deploy is missing its secret. The log line names the variable, never a value.
    console.error("[api] GEMINI_API_KEY is not set for this deployment");
    return sendJson(res, 503, "genie_not_configured");
  }
  try {
    const body = await readBody(req);
    if (body === null) return sendJson(res, 413, "body_too_large");
    const env = {
      AI: NO_WORKERS_AI,
      GENIE_LIMITER: limiter,
      GEMINI_API_KEY: geminiApiKey,
      GENIE_TUNING,
      ...(process.env.GEMINI_EMBED_MODEL === undefined
        ? {}
        : { GEMINI_EMBED_MODEL: process.env.GEMINI_EMBED_MODEL }),
    } satisfies GenieEnv;
    const response = await handleGenieRequest(requestFrom(req, body), env);
    res.statusCode = response.status;
    for (const [name, value] of response.headers) res.setHeader(name, value);
    res.end(new Uint8Array(await response.arrayBuffer()));
  } catch (error) {
    // The message can carry request details, so only its name is logged.
    console.error(`[api] ${pathname} failed: ${(error as Error).name}`);
    if (!res.headersSent) sendJson(res, 500, "internal_error");
    else res.end();
  }
}
