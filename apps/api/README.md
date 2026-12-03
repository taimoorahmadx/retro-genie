# apps/api
The server side of RetroGenie: the genie route. It holds the model key and the rate limit, which never live in the client.

- **Specs:** `ai-edit-pipeline` (AI) for the route, and the camera work for the avatar route.
- **Status:** shipped. The deployed app calls the same-origin path `/api/genie`.
- **Not here:** there are no cartridge routes, no storage, and no Link Cable relay. Cartridges travel in share links (see `docs/deferred.md`).

## Routes
`src/worker.ts` exports `fetch(request, env)` and serves two paths. Anything else answers 404.

### `POST /api/genie`
Body: `{ wish, recipe, maxLevel, genie? }`. Reply: `{ level, ops, say, refusal, genie? }`.
- **Guards, in order, none of which reaches the model:** `POST` only (405), body at most 96 KB (413), per-IP rate limit (429), strict UTF-8 and the request schema (400), and a recipe check (400).
- **With `GEMINI_API_KEY`:** `runWish` from `packages/genie`. Gemini is the Director, which fills a small form. Code resolves the art (embeddings through the same Gemini key, against `packages/genie/src/sprite-index.json`), a genre function builds the game, and `play-check.ts` boots it headless under six scripted button patterns and rejects one that is lost or won too soon. If the Director cannot be used, the older pipeline (`runGenie`) runs, and last a shelf game picked by keyword.
- **Without the key:** the older pipeline runs with Workers AI as its model (`workers-ai-adapter.ts`). It needs the `AI` binding, or `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in local dev.
- **Errors:** 400 `bad_request` or `bad_recipe`, 405 `method_not_allowed`, 413 `body_too_large`, 429 `rate_limited`, 500 `internal_error`, 504 `genie_timeout` (only when no model call returned at all). Everything else is a 200 with a refusal and an offer.
- **Logs:** route, status, level, op count, retry count, latency, and error code. Never the wish, the recipe, or an IP address (`log.ts`).

### `POST /api/avatar`
A small JPEG, PNG, or WebP photo (256 KB limit) goes in as a data URL. A closed set of look traits comes out. The photo is passed to the model once and dropped: it is never stored, logged, or echoed. The model is `@cf/meta/llama-3.2-11b-vision-instruct`, named only in `src/workers-ai-vision.ts`. **The web app does not call this route today.** The camera modal dithers the photo on the phone. Errors: 400 `bad_image`, 405, 413, 429, 502 `avatar_failed` or `avatar_unreadable`, 504 `avatar_timeout`.

## Models
- **Gemini** (`src/gemini-adapter.ts`): JSON-schema generation and embeddings. It tries a short list of Flash models in turn, rotates keys on a 429 (the secret can hold several keys, separated by commas), backs off on a 5xx, and stops at an overall budget.
- **Workers AI** (`src/workers-ai-adapter.ts`, `src/workers-ai-vision.ts`): the fallback model and the avatar vision model.

## Environment
Names only. Values go in a server-side secret store, or in the gitignored repo-root `.env` for local work. See `.env.example`.
| Name | Used for |
|---|---|
| `GEMINI_API_KEY` | The Director and the embedder. One key, or several separated by commas |
| `GEMINI_EMBED_MODEL` | Optional override of the embedding model. Server environment only: the local dev proxy does not pass it, and it is not in `.env.example` |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Local dev only: the Workers AI REST calls of the dev proxy |

The route expects the rate-limit bindings `GENIE_LIMITER` (6 per minute per IP) and `AVATAR_LIMITER` (4 per minute), declared in `wrangler.toml`.
## Deployed on Vercel (D-127)
The shipped build runs the genie route as a Vercel Node function. `src/vercel-function.ts` turns the Node request into a web `Request`, reads `GEMINI_API_KEY` from the function's environment (503 `genie_not_configured` if it is missing), and calls the same `handleGenieRequest`. It serves `/api/genie` only. The rate limit (6 per minute per IP, `src/memory-rate-limit.ts`) is held in memory per function instance, so it is looser than the Cloudflare limiter. The run deadline is 50 s inside a 60 s function limit. `wrangler.toml` and `src/worker.ts` are no longer deployed.

## Local dev
`vite dev` in `apps/web` serves both routes through `apps/web/vite-api-proxy.ts`, which loads this same handler code and raises the model time limits (a local connection is slower). Its rate limits match `wrangler.toml`. `vite preview` does not serve `/api`.

## Commands
- `pnpm --filter @retrogenie/api test` and `pnpm --filter @retrogenie/api typecheck`.
