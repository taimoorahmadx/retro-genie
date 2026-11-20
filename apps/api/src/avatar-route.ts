import { type AvatarTraits, parseAvatarTraits } from "@retrogenie/camera";
import type { AvatarEnv } from "./bindings";
import { type LogEntry, writeLog } from "./log";
import { createRateLimiter } from "./rate-limit";
import { createVisionAdapter, type VisionAdapter } from "./workers-ai-vision";
// POST /api/avatar: a small photo in, a closed set of look traits out. The photo is read once,
// passed to the model, and dropped. It is never stored and never logged. The reply holds only the
// values parseAvatarTraits allows, so nothing the model writes can travel to a client as text.
export interface AvatarDeps {
  readonly vision: VisionAdapter;
  readonly limiter: (key: string) => Promise<boolean>;
  readonly now: () => number;
  readonly log: (entry: LogEntry) => void;
}
// The client sends about 384 px of JPEG, which is 20 to 60 KB. 256 KB leaves room and still
// stops anyone from using the route as a free upload.
export const AVATAR_BODY_LIMIT_BYTES = 262_144;
const DEADLINE_MS = 12_000;
const TEXT_DECODER = new TextDecoder("utf-8", { fatal: true });
const JSON_HEADERS: Readonly<Record<string, string>> = {
  "content-type": "application/json",
  "cache-control": "no-store",
};
interface Outcome {
  readonly status: number;
  readonly body: unknown;
  readonly headers: Readonly<Record<string, string>>;
  readonly code?: string;
}
const failure = (
  status: number,
  code: string,
  headers: Readonly<Record<string, string>> = {},
): Outcome => ({ status, body: { error: { code } }, headers, code });
async function readBody(request: Request): Promise<Uint8Array | null> {
  if (request.body === null) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > AVATAR_BODY_LIMIT_BYTES) {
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
const DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
// The first bytes must be those of the format the header names, so a text file or a script
// labeled as a JPEG never reaches the model.
function looksLikeImage(kind: string, base64: string): boolean {
  if (base64.length < 16 || base64.length % 4 !== 0) return false;
  let head: string;
  try {
    head = atob(base64.slice(0, 16));
  } catch {
    return false;
  }
  const at = (i: number): number => head.charCodeAt(i);
  if (kind === "jpeg") return at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff;
  if (kind === "png") return at(0) === 0x89 && head.slice(1, 4) === "PNG";
  return head.slice(0, 4) === "RIFF" && head.slice(8, 12) === "WEBP";
}
// Returns the data URL when the body is a valid image request, else null.
function parseImage(text: string): string | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const image = (raw as { image?: unknown }).image;
  if (typeof image !== "string") return null;
  const match = DATA_URL.exec(image);
  if (match === null) return null;
  return looksLikeImage(match[1] as string, match[2] as string) ? image : null;
}
async function runGuards(request: Request, deps: AvatarDeps): Promise<Outcome> {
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
  const image = parseImage(text);
  if (image === null) return failure(400, "bad_image");
  let reply: string;
  try {
    reply = await deps.vision(image, DEADLINE_MS);
  } catch (error) {
    const timedOut =
      typeof error === "object" && error !== null && "kind" in error && error.kind === "timeout";
    return timedOut ? failure(504, "avatar_timeout") : failure(502, "avatar_failed");
  }
  const traits: AvatarTraits | null = parseAvatarTraits(reply);
  if (traits === null) return failure(502, "avatar_unreadable");
  return { status: 200, body: { traits }, headers: {} };
}
export function createAvatarHandler(deps: AvatarDeps): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const startedAt = deps.now();
    let outcome: Outcome;
    try {
      outcome = await runGuards(request, deps);
    } catch {
      outcome = failure(500, "internal_error");
    }
    deps.log({
      route: "avatar",
      status: outcome.status,
      ...(outcome.code === undefined ? {} : { code: outcome.code }),
      latencyMs: Math.max(0, deps.now() - startedAt),
    });
    return new Response(JSON.stringify(outcome.body), {
      status: outcome.status,
      headers: { ...JSON_HEADERS, ...outcome.headers },
    });
  };
}
export function handleAvatarRequest(
  request: Request,
  env: AvatarEnv,
  deps?: AvatarDeps,
): Promise<Response> {
  const wired: AvatarDeps = deps ?? {
    vision: createVisionAdapter(env.AI),
    limiter: createRateLimiter(env.AVATAR_LIMITER),
    now: () => Date.now(),
    log: writeLog,
  };
  return createAvatarHandler(wired)(request);
}
