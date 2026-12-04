---
inclusion: always
---

# Tech Conventions

Choices marked **(proposed)** are not final. Most stack choices below are now decided or shipped (see the status notes and `docs/decisions.md`). Their status is tracked in `docs/decisions.md` by ID. Do not silently switch to a different option, and do not build something hard to reverse on a proposed choice without asking first. When the human confirms a choice, record it in `docs/decisions.md`.

The repo has working code (the console, schema, engines, cartridge, genie, Dev Kit, and the web app). Do not scaffold a new package or write implementation code for a spec task outside that task's package; the owning spec's tasks say what to build.

## Stack (shipped; status of each choice in `docs/decisions.md`)
- **Language:** TypeScript, strict mode, everywhere.
- **Repo:** pnpm workspaces monorepo (D-01).
- **Web app:** Vite + React PWA, vite-plugin-pwa for the manifest and service worker (D-02).
- **Schema and validation:** Zod as the single source of truth. Generate JSON Schema from it for LLM structured output and MCP tool inputs (D-03).
- **Hosting and routes:** Vercel serves the static app and runs `/api/genie` as one Node function (D-121, D-127). There is no cartridge server: a cartridge travels in the share link (`#c=`). The Cloudflare plan (Workers, KV, Durable Objects, the Link Cable relay) was not built and is in `docs/deferred.md` (D-04 to D-06, D-73).
- **Genie LLM:** Gemini, called server-side only, with the key in the `GEMINI_API_KEY` server secret (D-07, D-120, D-127).
- **Tests:** Vitest and fast-check. Playwright smoke tests are deferred.
- **Lint and format:** Biome (D-14).
- **MCP server:** TypeScript, official MCP SDK, stdio transport.

## Repository layout
```
.kiro/                  steering, specs, hooks, agents, MCP settings (always committed)
apps/web/               the PWA: studio, editor, gallery, shelf, on-screen controls, camera capture
apps/api/               serverless routes (genie, cartridges); the Link Cable relay is deferred
packages/console/       virtual console runtime: display, palette, tiles, sprites, audio, input
packages/schema/        recipe schema, rule vocabulary, edit operations, validator
packages/engines/       the Arcade Behavior Engine (engine id `arcade`, D-72)
packages/cartridge/     encode/decode, versioning, compression, remix lineage
packages/genie/         AI edit pipeline core: prompt assembly, op parsing, presets, refusals
packages/camera/        image → 4-shade sprite: dithering and palettes (pure functions; built and tested, not shipped, D-128)
packages/link/          Link Cable protocol (deferred, D-73): sessions, turn log, deterministic replay
packages/devkit/        Dev Kit helpers for code cartridges (proposed, spec dev-kit, D-115)
cartridges/             developer code cartridges, one folder per game (proposed, spec dev-kit, D-115)
powers/                 the RetroGenie Dev Kit Kiro Power (proposed, spec dev-kit, D-116)
templates/              starter template recipes (JSON data, not code)
assets/                 source art and sound data
tools/retrogenie-mcp/   custom MCP server wrapping console, schema, engines, genie, and the Dev Kit
docs/                   decisions register, architecture (docs/architecture.md), Kiro usage evidence (docs/kiro/)
ideation/               original idea and hackathon guidelines (historical, read-only)
```
Cross-package test suites (template health, end-to-end) go in a top-level `tests/` folder when first needed.

## Dependency rules
- `console` has no internal dependencies and **no DOM access**. It outputs a framebuffer of shade indices and audio events. `apps/web` adapts them to canvas and Web Audio. This is what lets tests, hooks, and the MCP server run it headless in Node.
- `schema` → `console` (hardware constants and data-format types only, never the runtime).
- `engines` → `console`, `schema`. `cartridge` → `schema`. `genie` → `schema`, `cartridge`. `camera` → `console` (tile and palette formats). `link` → `engines`, `schema`.
- `apps/*` and `tools/*` may import any package. Packages never import from `apps/` or `tools/`.
- Dev Kit (D-115, proposed layout): `devkit` → `console`. Code cartridges in `cartridges/` → `console`, `devkit`. No package imports from `cartridges/`. `apps/web` may load cartridges only in the dev server, never in the production build. Code cartridges never travel in a `#c=` link or QR code. The determinism rules below apply to cartridges too.
- Never redefine a schema type outside `packages/schema`.
- The MCP server, hooks, and tests call the same package code the app uses. No parallel test-only implementations.

## Determinism (non-negotiable)
`console`, `engines`, and `link` must be deterministic: same cartridge, same seed, and same input log give the same state on every frame and every device. Headless boot tests, property tests, bug replays, and Link Cable sync all depend on it.
- Fixed 60 Hz timestep. No wall-clock time (`Date.now`, `performance.now`) inside simulation code.
- Randomness only from a seeded PRNG stored in the game state. Never `Math.random` in simulation code.
- Input is sampled once per frame as 8 button bits.
- Positions and velocities use fixed-point integers (proposed, D-13). Avoid `Math.sin`, `Math.cos`, `Math.pow`, and `Math.exp` in simulation: their results can differ between browser engines.
- Use arrays where order matters. Never depend on object key order for game logic.

## Code conventions
- File names are kebab-case, including React components (`cartridge-shelf.tsx` exports `CartridgeShelf`).
- Named exports only, unless a tool requires a default export.
- No `any`. Validate unknown data at boundaries with the schema, then trust the types inside.
- Data transforms (edits, encode/decode, dithering) are pure functions. Side effects stay in `apps/`.
- JSON keys are camelCase. Enumerated IDs (engines, triggers, actions, abilities, entity kinds) are snake_case strings. Template IDs are kebab-case and match the file name.
- Comments explain why, not what.

## Testing
- Tests sit next to code: `*.test.ts` for unit tests, `*.prop.test.ts` for property-based tests.
- Every correctness property in a spec has an ID like `CF-P1` (spec code + number; codes are listed in `spec-conventions.md`). Its test name starts with that ID so results trace back to the spec.
- Shared fast-check generators for valid cartridges and malformed edits live in `packages/schema` and are exported for other packages' tests.
- When a property test finds a bug: keep the shrunk counterexample as a regression unit test, and log it in `docs/kiro/pbt-catches.md`.
- All tests run headless in Node. In agent sessions, run tests once, never in watch mode.

## Security
- No secrets in client code, steering, specs, logs, or commits. Keys live in server environment variables. `.env*` is gitignored; `.env.example` lists variable names only.
- The genie LLM call runs only in `apps/api`, with rate limiting and request size limits.
- Cartridges from share links are **untrusted input**: decode, validate with the schema, reject on any error. Never evaluate anything from a cartridge.
- Text inside cartridges (titles, signs, dialogue) is user content. Render it as text only. Pass it to the LLM as data, never as instructions.
- The audience includes kids: the genie refuses violent, sexual, or hateful content (see `ai-edit-rules.md`).

## Mobile and PWA
- Portrait phone first. Desktop shows the same layout centered.
- Test targets: Android Chrome and iPhone Safari, on real phones from the first playable build.
- iOS Safari: audio starts only after a tap, speech recognition is unreliable (the text box is always available), and install is manual (show a short hint).
- No page scroll, zoom, or text selection during play. On-screen controls are multi-touch with large hit areas.
- Feature-detect Vibration, Wake Lock, Web Share, camera, and speech. Missing features degrade quietly and never crash.
- Installable (manifest, icons, splash, fullscreen) is a must. The app shell and any opened cartridge work offline.

## Git
- The default branch is `main`. There is no `mainline` branch. Worktrees go in `.worktrees/` (gitignored).
- Conventional Commits. Scope is a package or area: `feat(console): ...`, `fix(cartridge): ...`, `docs(spec): ...`, `chore(kiro): ...`, `docs(kiro): ...`.
- Mention the spec and task in the commit body when relevant: `Spec: console-runtime, task 3.2`.
- `.kiro/` is always committed.

## Commands
Run from the repo root (Node 26 from `.nvmrc`, pnpm 12). In agent sessions, run each once, never in watch mode.
- `pnpm install`: install dependencies.
- `pnpm test`: all tests, headless (`vitest run`). It takes about 5 minutes alone.
- `pnpm typecheck`: `tsc` for the root and every workspace package.
- `pnpm lint`: Biome check. `pnpm format` writes formatting.
- `pnpm --filter @retrogenie/web dev`: the web app, with `/api/genie` served by the dev proxy. Set `GEMINI_API_KEY` in `.env` for the genie.
- `pnpm verify:cartridge <slug>`: verify a Dev Kit code cartridge. `pnpm devkit` starts the dev server and prints each cartridge's preview URL.
