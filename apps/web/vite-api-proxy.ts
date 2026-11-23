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
  // Dev only. When set, the genie's text model is served by Gemini instead of Workers AI. Several
  // keys can be given, separated by commas.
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
// Gemini answers in 2 to 14 s (a composed game is the slow one), so a run can make 3 calls. The
// per-call timeout must stay above GEMINI_BUDGET_MS, and the browser timeout in app.tsx above deadlineMs.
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

// Gemini (dev only), through its OpenAI-compatible endpoint. It stands in for the genie's text model
// only; other models (avatar vision) still go to Workers AI. The reply is reshaped to the Workers AI
// form, { response }, so the adapter needs no change. JSON object mode does not enforce the schema,
// but the pipeline validates every reply anyway.
// Only fast models. Measured 2026-11-20 with the real 44 KB genie prompt on a free-tier key: short
// replies (switch_template, about 75 tokens) answer in 1.5-7 s and rarely fail. Long replies (a
// compose recipe, about 1,500 tokens) get 503 "high demand" on most calls, so retries help only
// partly. A paid-tier key is the real fix. gemini-3.5-flash and
// 3.6-flash often took over 12 s and used up the budget, so they are left out. gemini-1.5-*, 2.0 and
// 2.5 are not offered on our key (404).
const GEMINI_MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash-lite"];
// Per run: keep retrying, alternating models, until this budget is used. It stays under the
// adapter's per-call timeout (GENIE_DEV_TUNING_FAST.limits.callTimeoutMs, 50 s).
const GEMINI_BUDGET_MS = 45_000;
// One attempt never takes more than this, so a hanging call cannot use up the whole budget. A
// composed game takes up to 14 s to write, so 12 s aborted good replies (2026-11-22 measurement).
const GEMINI_ATTEMPT_MS = 25_000;
// Pause before each retry, so a short 503 burst has time to clear. The last value repeats.
const GEMINI_BACKOFF_MS = [500, 1_000, 2_000];
// Busy or slow answers worth retrying. Any other error (400, 401) is about the request or the key.
const GEMINI_RETRYABLE = new Set([500, 502, 503, 504]);
const FORMAT_REMINDER = `Reply with one JSON object and nothing else. Every op has a "type" field, always:
{"level":1,"ops":[{"type":"set","path":["title"],"value":"Ghost Maze"},{"type":"add","path":["entityDefs"],"entry":{}},{"type":"remove","path":["entityDefs"],"id":"x"}],"say":"...","refusal":null}
Level 2 or 3 may start with {"type":"switch_template","templateId":"<id from TEMPLATES>"}: pick the game whose "about" line is nearest the wish. TEMPLATES lists only ready-made games; never name any other id. Then change its look with {"type":"swap_art","slot":"<a slot from swapSlots>","sprite":"<sprite id from the menu>"} (the sprite's size 8 or 16 must equal the slot's "px"; at most 4 per reply; hero and main enemies only) and "set" ops such as ["skin","palette"] and ["title"]. Keep the game's controls, levels, rules and goals.
Level 3 may start with {"type":"compose","recipe":{...}}. The compose recipe is COMPACT and its keys are exactly: "title", "world", "player", "counters", "entityDefs", "rules", "winGoals", "loseGoals", "levels", "art", "sounds", "skin", "startingItems". Never send schemaVersion, engine, engineVersion, templateId, assets, artSlots, audioSlots, or any other key.
IDS: every sprite and tile id must be copied EXACTLY from the library menu at the end of the TEMPLATES block, including its group prefix, for example "ghost.float" or "crypt.wall". Never invent or shorten an id. A tile marked "solid" in the menu goes in "solidTiles".
"art" is [{"id":"hero_art","sprite":"<sprite id from the menu>"}]; entities and the player point at your own art id with "artSlot". "sounds" is [{"id":"pop","preset":"<one of the sound presets below>"}]. In "levels", every legend "tile" and every "solidTiles" entry is a tile id from the menu. Seed recipes in the RECIPE block use short tile ids such as "floor_tile"; in a compose recipe that short form is WRONG and always fails. Use the full menu id. Shape world, player, counters, entityDefs, rules, winGoals, loseGoals, and skin like the seed recipes.
ENTITIES: each entityDefs item has exactly these keys: {"id":"ghost","kind":"enemy","role":"hazard","size":8,"artSlot":"ghost_art","gravity":false,"health":1,"damage":1,"reward":null,"behaviors":[B]}. "reward" is null or {"counter":"score","amount":1}. "role" is hazard | collectible | solid | neutral. "size" is 8 or 16. "behaviors" holds at most 3 of B:
{"type":"drift","vx":0,"vy":64} | {"type":"patrol","axis":"x","speed":96,"ledgeTurn":false} | {"type":"wander","speed":64,"everyFrames":60} | {"type":"seek","target":M,"speed":64} | {"type":"flee","target":M,"speed":64} | {"type":"bounce","vx":64,"vy":64} | {"type":"shoot","def":"<id>","everyFrames":60,"dir":"left","speed":128} | {"type":"lifetime","frames":300}. "seek" and "flee" always need "target" (an M). "dir" is left | right | up | down | toward_player.
LEVELS: each levels item has exactly these keys: {"id":"level_1","width":20,"height":18,"legend":[{"ch":".","tile":"<menu id>"},{"ch":"#","tile":"<menu id>"}],"rows":[<18 strings of 20 characters, each character is in the legend>],"solidTiles":["<menu id of the wall tile>"],"start":{"x":3,"y":14},"areas":[{"id":"exit","x":17,"y":2,"w":2,"h":2}],"placements":[{"id":"p1","def":"ghost","x":10,"y":5}],"spawners":[{"id":"s1","def":"coin","startFrames":30,"everyFrames":120,"x":10,"y":2,"spreadX":8,"maxAlive":4}]}. EVERY placement, area and spawner has its own "id", and "def" is an entityDefs id. "rows" has exactly "height" strings and each one has exactly "width" characters, so count them. An entity or player "size" equals the number after "sprite" in the menu line of the sprite it uses (8 or 16). A "collectible" has a "reward" and damage 0; a "hazard" has damage 1 or more and reward null. The first level is 20 wide and 18 high, so one screen shows it whole.
RULES: each rule is {"id":"r1","trigger":{...},"condition":null,"actions":[{...}]}. The "condition" key is always there: null, {"type":"flag_is","flag":"f","value":true}, or {"type":"has_item","item":"key_item"}. Use only these exact shapes and no other keys:
Triggers: {"type":"game_start"} | {"type":"button_pressed","button":"a"} | {"type":"touch","a":M,"b":M} | {"type":"timer","frames":120,"repeat":true} | {"type":"health_zero","who":M} | {"type":"counter_reached","counter":"score","value":5} | {"type":"area_entered","area":"exit"} | {"type":"all_collected","kind":"coin"} | {"type":"entity_destroyed","who":M}.
M (a match) is {"match":"player"} | {"match":"kind","kind":"<enemy|coin|door|key|ghost|wall|projectile|item>"} | {"match":"def","def":"<an entityDefs id>"}. Only "kind" matches take an entity kind, and a "def" match takes an id you defined.
Actions: {"type":"add_counter","counter":"score","amount":1} | {"type":"set_counter","counter":"score","value":0} | {"type":"change_health","target":S,"amount":-1} | {"type":"spawn","def":"<id>","x":10,"y":2,"spreadX":0} | {"type":"destroy","target":S} | {"type":"set_velocity","target":S,"vx":0,"vy":0} | {"type":"teleport","target":S,"x":2,"y":2} | {"type":"play_sound","slot":"<a sounds id>"} | {"type":"show_text","text":"Short message"} | {"type":"set_flag","flag":"f","value":true} | {"type":"change_level","level":"<a level id>"} | {"type":"set_gravity","gravity":48} | {"type":"toggle_ability","ability":"jump","on":true} | {"type":"screen_shake","frames":10} | {"type":"win"} | {"type":"lose"}.
S (a target) is {"ref":"player"} | {"ref":"event_entity"} | {"ref":"def","def":"<an entityDefs id>"}. Every key in an action is required, and "play_sound" always has "slot" and needs a matching entry in "sounds".
Example rule, touching a coin scores and removes it: {"id":"coin_hit","trigger":{"type":"touch","a":{"match":"player"},"b":{"match":"kind","kind":"coin"}},"condition":null,"actions":[{"type":"add_counter","counter":"score","amount":1},{"type":"destroy","target":{"ref":"event_entity"}}]}.
"winGoals" and "loseGoals" are lists. Win: {"type":"collect_all","kind":"coin"} | {"type":"reach_exit","area":"exit"} | {"type":"survive","frames":1800} | {"type":"reach_counter","counter":"score","value":10}. Lose: {"type":"health_zero"} | {"type":"timer_out","frames":3600} | {"type":"reach_counter","counter":"rival","value":10}.
A refusal is {"reason":"...","offer":"..."} with empty ops.`;
const GENIE_MODEL_PREFIX = "@cf/meta/llama-3.3";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
interface GeminiOutcome {
  readonly status: number;
  readonly content: string | null;
}
async function callGemini(
  key: string,
  model: string,
  messages: unknown,
  timeoutMs: number,
): Promise<GeminiOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(GEMINI_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        response_format: { type: "json_object" },
        temperature: 0.2,
      }),
      signal: controller.signal,
    });
    const json = (await response.json().catch(() => null)) as {
      choices?: { message?: { content?: unknown } }[];
    } | null;
    const content = json?.choices?.[0]?.message?.content;
    if (response.ok && typeof content === "string") return { status: response.status, content };
    // Dev only: the body holds Gemini's reason (quota, bad request), never the key.
    console.error(`[Gemini Error] ${model}`, response.status, JSON.stringify(json)?.slice(0, 400));
    return { status: response.status, content: null };
  } catch {
    // An abort or a network failure. 504 lets the caller retry.
    console.error(`[Gemini Error] ${model} no answer within ${timeoutMs} ms`);
    return { status: 504, content: null };
  } finally {
    clearTimeout(timer);
  }
}
// geminiApiKeys comes from GEMINI_API_KEY, which may hold several keys separated by commas. A key
// that hits 429 is skipped for the rest of the session, so the next call starts with a working one.
// 503, 504 and 5xx are retried, alternating models, with a short backoff, until GEMINI_BUDGET_MS.
function geminiAi(
  geminiApiKeys: readonly string[],
  fallback: AiBinding | null,
  getHints: () => Promise<string>,
): AiBinding {
  let keyIndex = 0;
  return {
    async run(model, input) {
      if (!model.startsWith(GENIE_MODEL_PREFIX)) {
        if (fallback === null) throw new Error(`No dev credentials for model ${model}`);
        return fallback.run(model, input);
      }
      const { messages } = input as { messages: unknown };
      // Gemini cannot compile the full schema as a constraint (400, too many states), so json_object
      // mode is used. The full schema as text added about 5,000 tokens, so a short format reminder
      // is used instead. The system prompt already lists the ops; the reminder stops the model from
      // dropping an op's "type", which json_object mode does not enforce.
      const hints = await getHints();
      const withSchema = (messages as { role: string; content: string }[]).map((m) =>
        m.role === "system" ? { ...m, content: `${m.content}\n\n${FORMAT_REMINDER}\n${hints}` } : m,
      );
      const startedAt = Date.now();
      const models = [...GEMINI_MODELS];
      let lastStatus = 0;
      for (let attempt = 0; models.length > 0 && keyIndex < geminiApiKeys.length; attempt += 1) {
        if (attempt > 0) {
          const pause = GEMINI_BACKOFF_MS[Math.min(attempt - 1, GEMINI_BACKOFF_MS.length - 1)] ?? 0;
          if (Date.now() - startedAt + pause >= GEMINI_BUDGET_MS) break;
          await sleep(pause);
        }
        const left = GEMINI_BUDGET_MS - (Date.now() - startedAt);
        if (left <= 0) break;
        const geminiModel = models[attempt % models.length] as string;
        const outcome = await callGemini(
          geminiApiKeys[keyIndex] as string,
          geminiModel,
          withSchema,
          Math.min(GEMINI_ATTEMPT_MS, left),
        );
        if (outcome.content !== null) return { response: outcome.content };
        lastStatus = outcome.status;
        if (outcome.status === 429) {
          // This key is used up for now. The next one is tried right away.
          keyIndex += 1;
        } else if (outcome.status === 404) {
          // The model is not offered on this key. Drop it for this run.
          models.splice(models.indexOf(geminiModel), 1);
        } else if (!GEMINI_RETRYABLE.has(outcome.status)) {
          break;
        }
      }
      throw new Error(`Gemini call failed with HTTP ${lastStatus}`);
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
  // Filled in by configureServer, which can load the schema package through Vite.
  let loadHints: () => Promise<string> = async () => "";
  const ai = hasGemini ? geminiAi(geminiApiKeys, cloudflareAi, () => loadHints()) : cloudflareAi;
  let warned = false;

  return {
    name: "retrogenie-api-proxy",
    apply: "serve",
    configureServer(server) {
      let hints: Promise<string> | null = null;
      // The valid ids come from the schema package, so they cannot drift from the validator.
      loadHints = () => {
        hints ??= server
          .ssrLoadModule("@retrogenie/schema")
          .then((schema) => {
            const { SFX_PRESET_IDS, PALETTE_IDS } = schema as {
              SFX_PRESET_IDS: readonly string[];
              PALETTE_IDS: readonly string[];
            };
            return `Sound presets: ${SFX_PRESET_IDS.join(", ")}.\nSkin palettes: ${PALETTE_IDS.join(", ")}.`;
          })
          .catch(() => "");
        return hints;
      };
      server.middlewares.use(async (req, res, next) => {
        const pathname = new URL(req.url ?? "/", "http://localhost").pathname;
        if (!ROUTES.has(pathname)) return next();
        if (ai === null) {
          if (!warned) {
            warned = true;
            console.warn(
              "[api] GEMINI_API_KEY, or CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, is missing from the repo-root .env. /api routes will answer 503.",
            );
          }
          return send(res, 503, "dev_credentials_missing");
        }
        try {
          const worker = (await server.ssrLoadModule(workerFile)) as WorkerModule;
          const env = {
            AI: ai,
            GENIE_LIMITER: windowLimiter(GENIE_LIMIT),
            AVATAR_LIMITER: windowLimiter(AVATAR_LIMIT),
            GENIE_TUNING: hasGemini ? GENIE_DEV_TUNING_FAST : GENIE_DEV_TUNING,
            // With a Gemini key the route also uses Gemini as the Director (D-111), through the
            // native adapter in apps/api. The old OpenAI-compatible path above stays for the
            // fallback pipeline until phase 4 removes it.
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
