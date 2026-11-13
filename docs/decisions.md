# Decisions

The register of project decisions. Steering and specs point here, by ID, for anything that is not final.

- **Locked** decisions change only with a new dated note in the row.
- **Open** items move from `open` → `proposed` → `decided (date)`. Kiro never decides an open item silently: it proposes, the human agrees, then the row is updated.

## Locked
| ID | Decision | Why | Date |
|---|---|---|---|
| L-01 | Mobile-first installable PWA, one codebase. Desktop is the same app centered like a handheld. No app store, no native desktop build. | Phones are where kids play; no install friction | 2026-11-12 |
| L-02 | Games are data: recipes built from known blocks. The genie emits validated edit operations, never code. Edits are atomic. | Generated games can never break | 2026-11-12 |
| L-03 | Console core: 160 × 144, 4 shades, 8 × 8 tiles, 4 synthesized audio channels, 8 buttons (D-pad, A, B, Start, Select) | Game Boy-inspired limits keep AI edits in bounds and give one consistent look | 2026-11-12 |
| L-04 | Simulation is deterministic: fixed timestep, seeded PRNG, per-frame input log | Headless tests, property tests, replays, and Link Cable sync depend on it | 2026-11-12 |
| L-05 | Public repo, MIT license, `.kiro/` committed | Hackathon requirement | 2026-11-12 |
| L-06 | No Nintendo names, logos, characters, or assets in the product. All art, sound, and games are original. | Trademark and copyright | 2026-11-12 |
| L-07 | Kiro usage evidence lives in `docs/kiro/`, logged from day one | A large part of the score is how we used Kiro | 2026-11-12 |

## Open
| ID | Question | Options | Proposed | Status |
|---|---|---|---|---|
| D-01 | Repo layout | pnpm workspaces monorepo; single app | Monorepo: the web app, API, MCP server, and tests share the same packages | decided (2026-11-12) |
| D-02 | Web framework | Vite + React; Next.js | Vite + React: client-side canvas app, no SSR needed, simple PWA plugin | decided (2026-11-12) |
| D-03 | Schema library | Zod; TypeBox; hand-written JSON Schema | Zod 4: types, validation, and built-in JSON Schema export for the LLM and MCP tools | decided (2026-11-12) |
| D-04 | Hosting and serverless routes | Cloudflare; Vercel; Netlify | Cloudflare: static hosting, Workers routes, KV, and Durable Objects from one provider | decided (2026-11-12) |
| D-05 | Cartridge storage | Cloudflare KV; Supabase; Vercel KV | Follows D-04 | decided (2026-11-12) |
| D-06 | Link Cable transport | WebSocket relay (Durable Objects, PartyServer, or PartyKit); WebRTC peer-to-peer | Relay first. WebRTC only if time allows | decided (2026-11-12) |
| D-07 | Genie LLM provider and model | to research | Decided: Cloudflare Workers AI with JSON mode, model `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, the cheapest option that stays on one platform. Go/no-go test before the AI spec: valid-op rate on 20 recorded wishes. If it fails, a hosted model goes behind the same adapter. Verify the free allowance before relying on it | decided (2026-11-12) |
| D-08 | Sprite limits | | 40 per screen, 10 per line; entities are 8 × 8 or 16 × 16 | decided (2026-11-12) |
| D-09 | Sprite transparency | index 0 is transparent (3 visible shades per sprite, Game Boy style); separate alpha mask (4 shades plus transparency) | Decided: index 0 is transparent. Camera sprites map the photo to shades 1 to 3. Before the camera spec, test 10 real selfies at 16 × 16 and check the subject still reads | decided (2026-11-12) |
| D-10 | Audio channel model | | 2 pulse, 1 wave, 1 noise | decided (2026-11-12) |
| D-11 | Rule conditions | none; minimal `if` clause | Minimal `if` (`flag_is`, `has_item`): doors and keys need it | decided (2026-11-12) |
| D-12 | Cartridge size cap | | 64 KB compressed | decided (2026-11-12) |
| D-13 | Simulation math | floating point; fixed-point integers | Fixed-point: `Math.sin` and similar can return different results in Chrome and Safari, which would desync the Link Cable | decided (2026-11-12) |
| D-14 | Lint and format | ESLint + Prettier; Biome | Biome: one fast tool | decided (2026-11-12) |
| D-15 | Genie edit operation format | restricted ops on schema paths; JSON Patch; full recipe replacement | Restricted ops (`set`, `add`, `remove`, `switch_template`), each validated against the schema path | decided (2026-11-12) |
| D-16 | Default palette | the 4 palettes in `art-style.md` | Decided: Graveyard Green as the default. Revisit after the first art pass if it reads poorly | decided (2026-11-12) |
| D-17 | PWA shell spec | own small spec; first slice of `studio-ui-and-haunted-skin` | Decided: a small separate spec, written first, before `studio-ui-and-haunted-skin` | decided (2026-11-12) |
| D-18 | In-app name for the Link Cable | keep "Link Cable"; an original name | Decided: keep "Link Cable" in the app. Risk accepted by the human: it is a Nintendo product term, which L-06 and product-overview.md otherwise rule out. Revisit if the Nintendo trademark becomes a problem before submission | decided (2026-11-12) |
| D-19 | Raw prompt logging | off; local gitignored log; committed log | Off. Curated BUILD_LOG only, because the repo is public and raw prompts can leak secrets | decided (2026-11-12) |
| D-20 | MCP server folder name | `tools/retrogenie-mcp`; `tools/RetroGenie-mcp` (as written in the idea) | `tools/retrogenie-mcp`, matching the kebab-case convention | decided (2026-11-12) |
| D-21 | Deployment shape | one Worker serving the PWA (Workers static assets) and `/api` on one origin; Cloudflare Pages plus a separate API Worker | One Worker, one origin: no CORS, one deploy, direct Durable Object bindings. See `docs/architecture.md` section 4 | decided (2026-11-12) |
| D-22 | Where the game loop runs | main thread; Web Worker with OffscreenCanvas | Main thread for v1: the step is small and the iOS audio unlock needs a tap handler. Packages stay DOM-free so it can move later | decided (2026-11-12) |
| D-23 | How code gets the template catalog | pass a validated `TemplateCatalog` into functions that need it; let a package import `templates/` | Pass it in. Each app, the MCP server, and tests build it from `templates/` and validate it at build or start | decided (2026-11-12) |
| D-24 | Home of fixed-point helpers, seeded PRNG, and state hashing | `packages/console` (re-exported by `engines`); new `packages/sim` | `packages/console`: no new package or dependency edge; `link` gets them through `engines` | decided (2026-11-12) |
| D-25 | Cartridge id | hash of canonical JSON (RFC 8785 JCS); hash of compressed bytes; random id | First 16 bytes of SHA-256 over JCS bytes, base64url (22 chars). Same content gives the same id with any compressor | decided (2026-11-12) |
| D-26 | Cartridge compression | `deflate-raw` with native Compression Streams; one pinned pure-JS deflate library; none | Encode with one pinned pure-JS raw deflate with fixed settings on every host, so the compressed size is identical everywhere and `encodedSize` is synchronous. Decode with native `DecompressionStream` where supported or the same library, with a streamed 512 KB cap | decided (2026-11-12) |
| D-27 | Self-contained fragment links | none; `#c=<base64url>` link for small cartridges | Offer a fragment link when the text is at most 8,000 characters, as an offline and outage fallback. QR always encodes the short link | decided (2026-11-12) |
| D-28 | Accounts | anonymous, no accounts; optional accounts | Anonymous. No account data stored; a published cartridge can still hold a photo sprite the player chose to include (D-30). A delete token on the device is the only ownership proof | decided (2026-11-12) |
| D-29 | Publish policy | store as sent; validate on the server before storing | Decode and validate before storing; per-IP limits (budget: 5 per minute, 50 per day) | decided (2026-11-12) |
| D-30 | Published cartridge lifetime and deletion | keep forever; expire after N days; delete token | Decided: a delete token kept on the device (the server stores its hash). Published cartridges expire after 365 days without an open. Deletion removes the server copy only | decided (2026-11-12) |
| D-31 | Genie abuse and cost guard | rate limit only; rate limit plus strict daily budget | Workers Rate Limiting binding per IP (approximate) plus a Budget Durable Object with a strict daily cap; presets-only mode when the cap is hit | decided (2026-11-12) |
| D-32 | Link Cable room rules | open rooms; short codes with host confirmation | 6-character code that admits a guest for 10 minutes and nobody new after the host confirms; rejoin needs a per-phone seat token; exactly 2 players, host confirms or declines, no free-text chat, names at most 10 characters | decided (2026-11-12) |
| D-33 | Link Cable authority | relay only, clients simulate and compare hashes; server runs the battle engine | Relay only: the Durable Object checks shape, size, and turn order and keeps the log. Accepts that a modified client could cheat | decided (2026-11-12) |
| D-34 | Kid-safety text filter | word list on device and server; a moderation service; LLM rules only | Decided: no separate filter for the hackathon. The genie rules in ai-edit-rules.md still apply. Revisit before any public release, because the architecture ranks kid safety first | decided (2026-11-12) |
| D-35 | Cloudflare plan | Workers Free; Workers Paid (5 USD per month) | Decided: Workers Free for the hackathon. Limits to live with: 1,000 KV writes per day and 10 ms CPU per request. Move to Paid if the demo hits them | decided (2026-11-12) |
| D-36 | Engine behavior versioning | none; `engineVersion` in the recipe with old behavior kept | `engineVersion` in the recipe; engines keep old behavior selectable so old cartridges play the same | decided (2026-11-12) |
| D-37 | App update policy | apply updates at once; apply only outside play | New service worker waits; apply outside play or on cold start; check for updates before the Link lobby | decided (2026-11-12) |
| D-38 | Speech-to-text | browser Web Speech API only; server-side speech service | Web Speech only, where it exists. The transcript goes into the always-visible text box. No audio reaches our servers | decided (2026-11-12) |
| D-39 | Layer order and HUD opacity | background, sprites, HUD; other orders; transparent HUD shade 0 | Background, then sprites, then HUD. A HUD cell that holds a tile or glyph is opaque, including shade 0, so text stays readable. Spec CR, design section 5 | decided (2026-11-13) |
| D-40 | Tile bank | shared 256-tile bank with the font inside it; shared bank with a separate font bank | 256 tiles per cartridge, shared by background, sprites, and HUD. The 8 × 8 font is a separate built-in bank that does not count. Spec CR, design sections 2 and 6 | decided (2026-11-13) |
| D-41 | Keyboard map, Start, Select | Start reaches games; Start reserved for the host | Keyboard map as in console-spec.md, keyed by physical key code. Start is reserved for the host pause menu and removed from the mask before the simulation and input log see it. Select is free for game use. Spec CR, design section 7 | decided (2026-11-13) |
| D-42 | Font glyph set | uppercase only; printable ASCII; ASCII plus accented letters | Printable ASCII (95 glyphs) plus one fallback glyph. User text in cartridges is limited to the glyph set. Spec CR, design section 6 | decided (2026-11-13) |
