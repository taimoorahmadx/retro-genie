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
| D-01 | Repo layout | pnpm workspaces monorepo; single app | Monorepo: the web app, API, MCP server, and tests share the same packages | proposed |
| D-02 | Web framework | Vite + React; Next.js | Vite + React: client-side canvas app, no SSR needed, simple PWA plugin | proposed |
| D-03 | Schema library | Zod; TypeBox; hand-written JSON Schema | Zod 4: types, validation, and built-in JSON Schema export for the LLM and MCP tools | proposed |
| D-04 | Hosting and serverless routes | Cloudflare; Vercel; Netlify | Cloudflare: static hosting, Workers routes, KV, and Durable Objects from one provider | proposed |
| D-05 | Cartridge storage | Cloudflare KV; Supabase; Vercel KV | Follows D-04 | proposed |
| D-06 | Link Cable transport | WebSocket relay (Durable Objects, PartyServer, or PartyKit); WebRTC peer-to-peer | Relay first. WebRTC only if time allows | proposed |
| D-07 | Genie LLM provider and model | to research | Needs reliable structured JSON output, low latency, and a cost cap | open |
| D-08 | Sprite limits | | 40 per screen, 10 per line; entities are 8 × 8 or 16 × 16 | proposed |
| D-09 | Sprite transparency | index 0 is transparent (3 visible shades per sprite, Game Boy style); separate alpha mask (4 shades plus transparency) | Decide in the console-runtime spec. Affects camera sprites: with index 0 transparent, the lightest shade of a selfie disappears | open |
| D-10 | Audio channel model | | 2 pulse, 1 wave, 1 noise | proposed |
| D-11 | Rule conditions | none; minimal `if` clause | Minimal `if` (`flag_is`, `has_item`): doors and keys need it | proposed |
| D-12 | Cartridge size cap | | 64 KB compressed | proposed |
| D-13 | Simulation math | floating point; fixed-point integers | Fixed-point: `Math.sin` and similar can return different results in Chrome and Safari, which would desync the Link Cable | proposed |
| D-14 | Lint and format | ESLint + Prettier; Biome | Biome: one fast tool | proposed |
| D-15 | Genie edit operation format | restricted ops on schema paths; JSON Patch; full recipe replacement | Restricted ops (`set`, `add`, `remove`, `switch_template`), each validated against the schema path | proposed |
| D-16 | Default palette | the 4 palettes in `art-style.md` | Pick after the first art pass | open |
| D-17 | PWA shell spec | own small spec; first slice of `studio-ui-and-haunted-skin` | Needed in week 1 either way | open |
| D-18 | In-app name for the Link Cable | keep "Link Cable"; an original name | Check trademark risk before the UI copy is final | open |
| D-19 | Raw prompt logging | off; local gitignored log; committed log | Off. Curated BUILD_LOG only, because the repo is public and raw prompts can leak secrets | proposed |
| D-20 | MCP server folder name | `tools/retrogenie-mcp`; `tools/RetroGenie-mcp` (as written in the idea) | `tools/retrogenie-mcp`, matching the kebab-case convention | proposed |
