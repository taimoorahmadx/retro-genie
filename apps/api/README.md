# apps/api

Server-side routes: the genie LLM call (keys and rate limiting live here, never in the client), cartridge storage behind short share IDs, and the Link Cable relay.

- **Owning specs:** `ai-edit-pipeline` (AI), `cartridge-format` (CF), `link-cable` (LC).
- **Open decisions:** hosting D-04, storage D-05, relay D-06, LLM provider D-07.
- **Status:** not started. No code until the owning spec's tasks say so.

## Avatar route (`POST /api/avatar`)
A small JPEG, PNG, or WebP photo goes in as a data URL (`{"image": "data:image/jpeg;base64,..."}`, 256 KB limit). A closed set of look traits comes out (`{"traits": {...}}`). The photo is passed to the model once and dropped: it is never stored, never logged (`log.ts` only writes route, status, code, and latency), and never echoed.
- **Model:** `@cf/meta/llama-3.2-11b-vision-instruct` (D-88), named only in `src/workers-ai-vision.ts`. Workers AI has no JSON mode for it, so the prompt asks for JSON and `parseAvatarTraits` checks it. Anything the model says outside the allowed values is dropped.
- **One-time setup:** the model needs the Meta license accepted once per account: `curl https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/ai/run/@cf/meta/llama-3.2-11b-vision-instruct -X POST -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -d '{"prompt":"agree"}'`.
- **Rate limit:** `AVATAR_LIMITER`, 4 a minute per IP (placeholder, see `wrangler.toml`).
- **Checked live (2026-11-18):** the `image_url` message with a JPEG data URL works on the native `ai/run` endpoint, and returns the JSON the parser reads. The unit tests use a fake binding, so this live check is the only proof of the real call.
- **Local dev:** `vite dev` in `apps/web` serves `/api/genie` and `/api/avatar` through `apps/web/vite-api-proxy.ts`. It runs the same Worker code and calls the Workers AI REST API with `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` from the repo-root `.env`. Without those values, the routes answer 503 and the camera falls back to the manual controls. `vite preview` does not serve `/api`.
- **Errors:** 400 `bad_image`, 405, 413 `body_too_large`, 429 `rate_limited`, 502 `avatar_failed` or `avatar_unreadable`, 504 `avatar_timeout`. The web app turns every one into a kind line and keeps the manual look controls.
