> **Archived, not current.** This is the original design document (draft v0, 2026-11-12, revised for the Arcade pivot on 2026-11-16). It is kept because it holds the designs that were postponed: the Link Cable (section 13), Workers KV cartridge storage and short links (section 11), Durable Object rate and budget guards (sections 10 and 15), the Cloudflare-only hosting plan (sections 3, 4 and 20), the full screen table (section 14), and the Workers AI model plan (D-07). Where it disagrees with the code, the code is right. The current document is [`../architecture.md`](../architecture.md), and the postponed work is listed in [`../deferred.md`](../deferred.md).

# RetroGenie Architecture and System Design

**Status:** draft v0, 2026-11-12. Revised 2026-11-16 for the Arcade pivot (D-72 to D-77). Each spec in `.kiro/specs/` finalizes the details for the parts it owns.

> **Pivot note (2026-11-16).** The game model is now one composable Arcade Behavior Engine (`engine: "arcade"`), and the genie composes whole recipes from a wish (D-72, D-76). Sections 5, 6, 8, and 22 are updated. The Link Cable (section 13), the battle engine, and the relay are deferred (D-73, `docs/deferred.md`); wherever other sections still mention four engines, a battle engine, or the Link Cable, read them as deferred design that is kept, not removed. Sharing is a short link plus a QR code of that link.

This document decides how RetroGenie is put together: which parts exist, where each one runs, what data flows between them, and how the system stays safe, deterministic, and usable offline. It builds on the steering files in `.kiro/steering/` and the register in [`decisions.md`](../decisions.md). Where this document and steering disagree, steering wins and this document is wrong.

## Contents
1. [Reading guide](#1-reading-guide)
2. [Goals, constraints, quality attributes](#2-goals-constraints-quality-attributes)
3. [System context](#3-system-context)
4. [Application Architecture](#4-application-architecture)
5. [Package architecture](#5-package-architecture)
6. [Component Relationships](#6-component-relationships)
7. [Runtime: the console and the frame loop](#7-runtime-the-console-and-the-frame-loop)
8. [Game model](#8-game-model)
9. [One edit path](#9-one-edit-path)
10. [Genie: the AI edit pipeline](#10-genie-the-ai-edit-pipeline)
11. [Cartridges: format, storage, sharing, remix](#11-cartridges-format-storage-sharing-remix)
12. [Camera-to-sprite](#12-camera-to-sprite)
13. [Link Cable: battle and trade](#13-link-cable-battle-and-trade)
14. [Web app: the studio](#14-web-app-the-studio)
15. [API surface](#15-api-surface)
16. [Security, privacy, and safety](#16-security-privacy-and-safety)
17. [Determinism and testing strategy](#17-determinism-and-testing-strategy)
18. [Dev-time architecture: how Kiro plugs in](#18-dev-time-architecture-how-kiro-plugs-in)
19. [Versioning and compatibility](#19-versioning-and-compatibility)
20. [Capacity, performance, and cost](#20-capacity-performance-and-cost)
21. [Failure modes and degradation](#21-failure-modes-and-degradation)
22. [Spec and decision map](#22-spec-and-decision-map)
23. [Open questions and risks](#23-open-questions-and-risks)
24. [Glossary](#24-glossary)

## 1. Reading guide
This section explains the markers and codes used in the rest of the document.

| Marker | Meaning |
|---|---|
| `L-xx` | A locked decision in `decisions.md`. This design treats it as fixed. |
| `D-xx` | A decision in `decisions.md`. Rows D-21 to D-38 were added with this document and approved on 2026-11-12. |
| (decided, D-xx) | This design uses the option decided for D-xx in `decisions.md`. |
| open, D-xx | No option is assumed. The design lists what each option would change. |
| finalized by spec XX | A smaller detail that the owning spec settles. No decision row is needed. |
| budget | A target number this design suggests, for example a frame time. The owning spec confirms or changes it. Budgets are not measurements. |
| verify | A platform fact that could not be confirmed from official docs while writing. Check it before relying on it. |

Spec codes come from `.kiro/steering/spec-conventions.md`:

| Code | Spec folder | Owns |
|---|---|---|
| CR | `console-runtime` | `packages/console` |
| GS | `game-schema-and-template-system` | `packages/schema`, `packages/engines`, `templates/` |
| CF | `cartridge-format` | `packages/cartridge`, cartridge routes in `apps/api` |
| AI | `ai-edit-pipeline` | `packages/genie`, genie route in `apps/api` |
| CS | `camera-to-sprite` | `packages/camera`, capture UI in `apps/web` |
| LC | `link-cable` | `packages/link`, relay in `apps/api` |
| UI | `studio-ui-and-haunted-skin` | `apps/web` |

Interface lines such as `applyOps(recipe, ops, ctx) -> EditResult` are sketches. The owning spec finalizes names and types in `packages/schema` or the owning package.

**How to change this document.** Change it in the same commit as the spec that needs the change, and say why in the commit body. The README copies six of the diagrams below. Update the README copy in the same change; each copy carries an HTML comment naming its source section.

## 2. Goals, constraints, quality attributes
This section fixes what the architecture optimizes for, in order, so later trade-offs have a tie-breaker.

### Product goals
- A 10-year-old with a phone can pick a template, say a wish, and play the changed game within seconds.
- A game can be saved as a cartridge, shared by link or QR, played, and remixed by a friend.
- A selfie becomes a 4-shade sprite inside the game.
- Two phones can battle or trade over the Link Cable.
- Kiro builds most of the system, and our own tools (tests, hooks, MCP server) check what Kiro builds.

### Locked decisions this design builds on
| ID | What it means for the architecture |
|---|---|
| L-01 | One PWA codebase. No native shells. Desktop is the same layout, centered. |
| L-02 | A game is a recipe (data). Every change is a validated, atomic edit op. Nothing in a cartridge is ever executed. |
| L-03 | Console limits are hardware constants in `packages/console`. Schema limits derive from them. |
| L-04 | The simulation is a pure function of cartridge, seed, and input log. |
| L-05 | Public repo. No secrets in code, docs, or logs. `.kiro/` is committed. |
| L-06 | No Nintendo names or assets. Templates, art, and audio are original data files. |
| L-07 | Kiro evidence goes in `docs/kiro/` as we build. |

### Quality attributes, ranked
1. **Kid safety and edit integrity.** An edit can never break a game, and nothing unsafe reaches a child's screen. When these conflict with any other attribute, they win.
2. **Determinism.** Same cartridge, seed, and inputs give the same state on every device. Tests, replays, and the Link Cable depend on it.
3. **Mobile and offline experience.** Touch first, installable, works offline for anything already opened.
4. **Latency.** Input to pixels within one frame. Preset wishes apply at once. Model wishes return within the genie timeout.
5. **Cost.** Free or near-free hosting at hackathon scale, and a hard daily cap on LLM spend.

### Non-goals
- Not an emulator. No ROMs, no CPU emulation, no Game Boy file formats.
- No user accounts, profiles, chat, or public comments (decided, D-28).
- No real-time multiplayer. The Link Cable is turn-based.
- No code generation in the product. The genie only emits edit ops.
- No server-side game simulation. Games run on the phone.

## 3. System context
This section shows who and what RetroGenie talks to, at runtime and at dev time.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    ctxPlayer(("Player"))
    ctxFriend(("Friend"))
    subgraph ctxPhone["Phone browser"]
        ctxPwa["RetroGenie PWA"]
        ctxCaps["Camera, speech, Web Audio, vibration, wake lock, share"]
    end
    subgraph ctxCloud["Cloudflare"]
        ctxApi["RetroGenie API Worker"]
    end
    ctxLlm["Genie LLM provider, D-07"]
    subgraph ctxDev["Dev time"]
        ctxKiro["Kiro and custom agents"]
        ctxMcp["retrogenie-mcp server"]
        ctxRepo[("Git repo: packages, templates, steering")]
    end

    ctxPlayer -->|"wishes, plays, shares"| ctxPwa
    ctxFriend -->|"opens link, remixes, battles"| ctxPwa
    ctxPwa -->|"feature-detected"| ctxCaps
    ctxPwa -->|"HTTPS and WebSocket"| ctxApi
    ctxApi -->|"structured output request"| ctxLlm
    ctxKiro -->|"stdio tool calls"| ctxMcp
    ctxMcp -->|"imports the same packages"| ctxRepo
    ctxKiro -->|"reads steering, writes code and data"| ctxRepo
    ctxRepo -.->|"build and deploy"| ctxApi
```

| Actor or system | Role |
|---|---|
| Player | Makes and plays games on a phone. Often a child. |
| Friend | Receives a share link or QR, plays, remixes, or joins a Link Cable room. Uses the same PWA on their own phone. |
| RetroGenie PWA | Everything the player sees, plus the game runtime. Runs offline once installed. |
| Browser capabilities | Camera, speech recognition, Web Audio, vibration, wake lock, Web Share. Each is feature-detected and optional (section 14). |
| RetroGenie API Worker | Serves the PWA files and the `/api` routes: genie, cartridges, Link Cable rooms (decided, D-21). |
| Genie LLM provider | Turns a wish plus recipe structure into edit ops. Called only from the API Worker. Provider is Workers AI JSON mode (D-07). |
| Kiro and the MCP server | Dev time only. The MCP server wraps the same packages the app ships, so Kiro can validate, boot, and look at cartridges. |

## 4. Application Architecture
This section decides the containers and where they are deployed: one phone-side PWA, one Cloudflare Worker that serves both the static files and the API on the same origin, and one external LLM.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph appPhone["Phone: installed PWA"]
        appUi["React studio UI"]
        appHost["Game host loop and console runtime"]
        appSw["Service worker"]
        appIdb[("IndexedDB: shelf and drafts")]
        appCache[("Cache Storage: shell, templates, cartridges")]
    end
    subgraph appCf["Cloudflare, D-04 D-05 D-06"]
        appAssets["Workers static assets: PWA files"]
        appWorker["API Worker: /api routes"]
        appRl["Rate Limiting binding"]
        appBudget["Budget Durable Object"]
        appKv[("Workers KV: published cartridges")]
        appRoom["Room Durable Object, one per Link room"]
    end
    subgraph appExt["External"]
        appLlm["LLM provider, D-07"]
    end

    appUi -->|"starts and controls"| appHost
    appUi -->|"save and load"| appIdb
    appUi -->|"fetch"| appSw
    appSw -->|"cache first"| appCache
    appSw -->|"HTTPS, same origin"| appAssets
    appSw -->|"HTTPS, network only for genie"| appWorker
    appUi -->|"WebSocket upgrade"| appWorker
    appWorker -->|"per-IP soft limit"| appRl
    appWorker -->|"strict daily cost cap"| appBudget
    appWorker -->|"put and get by id"| appKv
    appWorker -->|"route by room code"| appRoom
    appWorker -->|"genie call with secret key"| appLlm
```

### Technology Stack Summary
| Layer | Technology | Version | Purpose |
|---|---|---|---|
| Language | TypeScript, strict mode | pin at scaffold | Everywhere: packages, apps, MCP server, tests |
| Monorepo | pnpm workspaces (decided, D-01) | pin at scaffold | Shared packages for app, API, MCP server, and tests |
| Web app | Vite and React (decided, D-02) | pin at scaffold | Client-side studio UI. No SSR. |
| PWA | vite-plugin-pwa (decided, D-02) | pin at scaffold | Manifest, service worker, precache list |
| Schema | Zod 4 (decided, D-03) | Zod 4 (D-03) | Recipe, edit ops, messages; JSON Schema export for the LLM and MCP tools |
| Hosting and API | Cloudflare Workers with static assets (decided, D-04, D-21) | pin at scaffold | PWA files and `/api` routes on one origin |
| Cartridge storage | Workers KV (decided, D-05) | n/a (managed) | Published cartridges under immutable ids |
| Link Cable relay | Durable Objects with the WebSocket Hibernation API, through `partyserver` (decided, D-06) | pin at scaffold | One room per object, turn log, relay |
| Cartridge compression | `fflate`, raw deflate (decided, D-26) | exact pin | Identical compressed bytes on every host |
| QR codes | `qrcode-generator` (decided, D-45) | pin at scaffold | Short-link QR drawn on the phone |
| Rate limiting | Workers Rate Limiting binding; Budget Durable Object (decided, D-31) | pin at scaffold ([docs](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)) | Soft per-IP limits; strict daily LLM budget |
| Genie LLM | Workers AI, JSON mode (D-07) | n/a (managed) | Structured JSON output |
| Tests | Vitest, fast-check, Playwright | pin at scaffold | Unit, property, and smoke tests, all headless |
| Lint and format | Biome (decided, D-14) | pin at scaffold | One tool for lint and format |
| MCP server | official MCP TypeScript SDK, stdio transport | pin at scaffold | Kiro tools over the same packages |

### Data Storage & External Services
On the phone, IndexedDB holds the player's shelf (saved cartridges), the current draft, and settings. Cache Storage, managed by the service worker, holds the app shell, the template catalog, the font, sound data, and every published cartridge the phone has opened. In the cloud, Workers KV holds published cartridges as immutable values keyed by content id, which suits KV's eventually consistent, read-heavy model ([How KV works](https://developers.cloudflare.com/kv/concepts/how-kv-works/)). Durable Objects hold short-lived state that needs one strict owner: each Link Cable room, and the daily genie budget counter. The only external service is the LLM provider (D-07), called from the API Worker with a key kept in a Worker secret ([Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)). No account data is stored, because there are no accounts (decided, D-28). A published cartridge can contain a dithered photo sprite that the player chose to include (see D-30).

### Key Architectural Decisions
- **One Worker, one origin (decided, D-21).** The Worker serves the PWA through Workers static assets and handles `/api/*` first through `run_worker_first`, with `not_found_handling = "single-page-application"` for client routes ([Static assets](https://developers.cloudflare.com/workers/static-assets/)). Same origin means no CORS, one deploy, and a simple CSP. Cloudflare's migration guide notes that Workers support features Pages does not, including Durable Objects, and that using Durable Objects from Pages needs a separate Worker ([Migrate from Pages](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/)).
- **Packages are platform-agnostic.** Everything Cloudflare-specific (KV, Durable Objects, rate limiting, secrets) sits behind small adapters in `apps/api`. If D-04, D-05, or D-06 flip to another provider, only those adapters and the deploy config change.
- **The game runs on the phone.** The server never simulates games. It validates data, stores cartridges, calls the LLM, and relays Link Cable messages.

**If D-21 flips** to Cloudflare Pages for the PWA plus a separate Worker for the API, the API moves to its own origin or a Pages Function, the CSP gains a `connect-src` entry, and Durable Objects need a separate Worker binding. Packages do not change.

## 5. Package architecture
This section fixes the package dependency graph exactly as `tech-conventions.md` states it, and decides which package owns each shared type and service.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph depApps["Apps and tools, may import any package"]
        depWeb["apps/web"]
        depApi["apps/api"]
        depMcp["tools/retrogenie-mcp"]
    end
    subgraph depPkgs["Packages"]
        depLink["link, deferred"]
        depGenie["genie"]
        depEngines["engines, arcade"]
        depCartridge["cartridge"]
        depCamera["camera"]
        depSchema["schema"]
        depConsole["console"]
        depDevkit["devkit, dev only, D-115"]
    end
    depTpl[("templates/ JSON data")]
    depCarts[("cartridges/ dev code cartridges")]
    depPower["powers/ Dev Kit Power, D-116"]

    depSchema -->|"constants and data types only"| depConsole
    depEngines --> depConsole
    depEngines --> depSchema
    depCartridge --> depSchema
    depGenie --> depSchema
    depGenie --> depCartridge
    depCamera -->|"tile and palette formats"| depConsole
    depLink --> depEngines
    depLink --> depSchema
    depDevkit -->|"console types only"| depConsole

    depWeb -.-> depConsole
    depWeb -.-> depSchema
    depWeb -.-> depEngines
    depWeb -.-> depCartridge
    depWeb -.-> depGenie
    depWeb -.-> depCamera
    depWeb -.-> depLink
    depApi -.-> depSchema
    depApi -.-> depCartridge
    depApi -.-> depGenie
    depApi -.-> depLink
    depMcp -.-> depConsole
    depMcp -.-> depSchema
    depMcp -.-> depEngines
    depMcp -.-> depCartridge
    depMcp -.-> depGenie
    depTpl -.->|"bundled as catalog"| depWeb
    depTpl -.->|"bundled as catalog"| depApi
    depTpl -.->|"read as catalog"| depMcp
    depMcp -.->|"child process, by slug"| depCarts
    depMcp -.-> depDevkit
    depWeb -.->|"dev server only"| depCarts
    depCarts -.->|"imports only"| depConsole
    depCarts -.->|"imports only"| depDevkit
    depPower -.->|"runs tools from"| depMcp
```

Solid arrows are the ten package-to-package edges: the nine that `tech-conventions.md` allows, and the `devkit` edge to `console` that the Dev Kit proposes (D-115). No others. The `link` package stays scaffolded and empty while the Link Cable is deferred (D-73); its edges are kept so the rules do not change when it resumes. Dotted arrows show what each app, tool, and dev-only code cartridge in `cartridges/` imports, and what the Dev Kit Power drives. Packages never import `apps/`, `tools/`, `cartridges/`, or `templates/`. The top-level `tests/` folder (template health, end-to-end) may import every package, like an app.

### Package responsibilities
| Package | Responsibility | Main exports (sketches) | Consumers | Owning spec | Schema ownership |
|---|---|---|---|---|---|
| `console` | Hardware model: limits, tiles, sprites, layers, renderer, audio event model, input mask, and shared simulation services. No DOM. | `LIMITS`; `renderScene(scene) -> Framebuffer`; `AudioEvent`; `Buttons` bit constants; `fx` fixed-point helpers; `rngNext(seed) -> [value, seed]`; `hashWords(words) -> u32` | schema (types only), engines, camera, web, mcp | CR | Hardware constants and data-format types (tile, palette, framebuffer). No game types. |
| `schema` | Single source of truth for game data: recipe, vocabulary and compatibility tables, edit ops (`set`, `add`, `remove`, `switch_template`, `compose`), validator, edit application, generators. | `Recipe`, `EditOp`, `Vocabulary`; `validateRecipe(x, ctx) -> Result`; `applyOps(recipe, ops, ctx) -> EditResult`; `toJsonSchema(...)`; fast-check `arbRecipe`, `arbEditOps` | every package except console and camera; all apps | GS | Owns recipe, vocabulary, edit ops, and template metadata. |
| `engines` | The single Arcade Behavior Engine (`engine: "arcade"`): player control styles, entity behaviors and roles, counters, spawners, the rule interpreter, collision, and the scene builder (D-72). Further engines, such as the battle engine, are deferred. | `createGame(recipe, seed) -> GameState`; `stepGame(state, buttons) -> StepResult`; `renderGame(state) -> Framebuffer`; `hashGameState(state) -> u32`; re-exports `rngNext` | link, web, mcp, tests | GS | Uses schema types. Owns runtime `GameState`, which is not persisted in cartridges. |
| `cartridge` | Envelope, canonical JSON, compression, ids, migrations, size checks, lineage. | `encodeCartridge(c) -> Bytes`; `decodeCartridge(input, limits) -> Result`; `cartridgeId(c) -> Id`; `encodedSize(c) -> number`; `toShareText`, `fromShareText` | genie, web, api, mcp | CF | Owns the envelope and lineage. The recipe inside is a schema type. |
| `genie` | Prompt assembly, genie request and response schemas, response parsing, preset matcher, retry and fallback logic. Pure, no network. | `matchPreset(wish, recipe) -> EditOp[]` or none; `buildPrompt(recipe, wish, level, catalog) -> Prompt`; `parseGenieReply(text) -> Result`; `runGenie(input, llmCall, ctx) -> GenieResponse` | web, api, mcp | AI | Owns `GenieRequest`, `GenieResponse`. Reuses `EditOp`. |
| `camera` | Pure image functions: crop, luminance, downscale, level stretch, dither. Builds sprite edit ops from tiles. The caller packs the shade grids into bytes. | `photoToSprite(pixels, options) -> Result<SpriteTiles, CameraError>`; `spriteToEditOps(tiles, recipe, options) -> Result<SpriteEditOp[], CameraError>` | web | CS | `PhotoOptions`, `SpriteOpOptions`. Imports only `console`. `@retrogenie/schema` is a test-only dependency. |
| `link` | **Deferred (D-73).** Link Cable protocol: messages, session rules, turn log, replay, trade handshake. | `LinkMessage` schemas; `replayTurns(recipe, seed, log) -> BattleState`; `sessionReducer(session, event) -> session` | web, api | LC | Owns protocol messages. Reuses schema types and engine state hashing. |
| `devkit` | **Proposed (D-115), dev only.** Helpers for developer code cartridges: a small typed API on top of `console`. Runs in the browser dev route and in Node, and never ships in the phone app. | `defineCartridge(...)` sketch; Devkit helpers for windows, fixed-point trig tables, and undo | apps/web dev route, cartridges, mcp | DK | None. Imports `console` only. |

### Where shared simulation services live (decided, D-24)
Fixed-point helpers, the seeded PRNG, and state hashing live in `packages/console`. Console has no internal dependencies, every deterministic package already depends on it directly or through engines, and the services are "hardware" in spirit: they define how the virtual console computes. `link` must not import console, so `engines` exports `hashGameState` (a fixed-order serialization of `GameState` passed to console's `hashWords`) and re-exports `rngNext`, and link takes them from there. `link` also cannot import `cartridge`, so its messages carry a battle cartridge as an opaque base64url string, and `apps/web` decodes it through `packages/cartridge` before handing the recipe to `link`. The alternative, a new `packages/sim` package, would add a package and an edge that `tech-conventions.md` does not list, so it would need a steering change first.

### How apps get the seed catalog (decided, D-23)
Three folders in `templates/` and `assets/library/` feed the apps (D-94, spec arcade-shelf). The Arcade Shelf games in `templates/shelf/` are the web rack. The pattern recipes in `templates/patterns/`, with their index `_index.json`, are the genie's catalog: few-shot examples and `switch_template` targets, never shown to players. The four legacy seed files stay as frozen test fixtures (D-95). Packages never import `templates/`. Instead, `schema` defines a `TemplateCatalog` type (a list of template id and recipe pairs), and functions that need templates take it as an argument: `applyOps(recipe, ops, { catalog, limits, sizeFns })` uses it for `switch_template`, and `buildPrompt` uses the catalog's metadata. Each host builds the catalog itself:

| Host | How it builds the catalog |
|---|---|
| `apps/web` | Globs `templates/shelf/` for the rack and imports `templates/patterns/` and `_index.json` at build time through Vite. It imports `templates/PLAYTESTS.md` as raw text for the play-test gate (D-102). It validates in a build step and precaches them. |
| `apps/api` | Imports `templates/patterns/` and `_index.json` as static JSON at build time, so the server-side genie check uses identical patterns. |
| `tools/retrogenie-mcp` | Reads `templates/` from disk at start and validates every file. |
| `tests/` | Reads `templates/shelf/` and `templates/patterns/` from disk. The Health_Suite fails on any invalid file. |

A seed that fails validation fails the build. The content hash that lets the API detect a different catalog version (section 19) is deferred (D-75); in v1 the catalog is a plain list.

## 6. Component Relationships
This section shows the main components inside each container, aggregated by package or module, and how they call each other.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph cPresentation["Presentation, apps/web"]
        cScreens["Studio screens"]
        cInput["Touch and keyboard input"]
        cBlit["Canvas blitter"]
        cSynth["Web Audio synth adapter"]
        cCapture["Camera capture"]
    end
    subgraph cAppLogic["Application logic, apps/web"]
        cHost["Sim host"]
        cEditor["Editor store and undo"]
        cShelf["Shelf repository"]
        cGenieClient["Genie client"]
        cLinkClient["Link session client, deferred"]
    end
    subgraph cDomain["Domain packages"]
        cEngines["engines, arcade"]
        cConsole["console"]
        cSchema["schema"]
        cCartridge["cartridge"]
        cGenie["genie"]
        cCamera["camera"]
        cLink["link, deferred"]
    end
    subgraph cServer["Server, apps/api"]
        cRouter["Router and guards"]
        cGenieRoute["Genie route"]
        cCartRoute["Cartridge routes"]
        cRoom["Room relay object, deferred"]
        cLlmAdapter["LLM adapter"]
        cStore["Storage adapter"]
    end

    cInput -->|"button mask"| cHost
    cHost -->|"step and render"| cEngines
    cEngines -->|"renderer, PRNG, hash"| cConsole
    cHost -->|"framebuffer"| cBlit
    cHost -->|"audio events"| cSynth
    cScreens -->|"user edits"| cEditor
    cCapture -->|"photo pixels"| cCamera
    cCamera -->|"sprite tiles"| cEditor
    cEditor -->|"applyOps"| cSchema
    cEditor -->|"size and id"| cCartridge
    cEditor -->|"new recipe"| cHost
    cGenieClient -->|"presets and response schema"| cGenie
    cGenieClient -->|"ops"| cEditor
    cShelf -->|"encode and decode"| cCartridge
    cLinkClient -->|"messages and replay"| cLink
    cLink -->|"engine state hash"| cEngines
    cGenieClient -->|"POST /api/genie"| cRouter
    cShelf -->|"publish and fetch"| cRouter
    cLinkClient -->|"WebSocket"| cRouter
    cRouter --> cGenieRoute
    cRouter --> cCartRoute
    cRouter -->|"by room code"| cRoom
    cGenieRoute -->|"runGenie"| cGenie
    cGenieRoute --> cLlmAdapter
    cCartRoute -->|"decode and validate"| cCartridge
    cCartRoute --> cStore
    cRoom -->|"message schemas"| cLink
```

### Component Inventory
| Component | Layer | Type | Responsibility |
|---|---|---|---|
| Studio screens | Presentation | React components | Wish, Play, Camera, Shelf, Share, Recipe view. A Link screen is deferred (D-73). Text only for user content. |
| Touch and keyboard input | Presentation | Input adapter | Multi-touch on-screen buttons and the keyboard map, merged into one 8-bit mask. |
| Canvas blitter | Presentation | Output adapter | Shade indices to palette colors to a 160 × 144 canvas, scaled by an integer. |
| Web Audio synth adapter | Presentation | Output adapter | Turns console audio events into Web Audio nodes on 4 channels. Unlocks on the first tap. |
| Camera capture | Presentation | Device adapter | `getUserMedia` stream or a file input; hands raw pixels to `camera` and drops them. |
| Sim host | Application logic | Plain TypeScript class | Generic host for any console game: an arcade recipe, or a dev code cartridge (D-115). `requestAnimationFrame`, fixed-step accumulator, input sampling, input log, snapshots. Runs outside React. |
| Editor store and undo | Application logic | Store | Holds the working recipe and the undo stack. The only writer of the recipe. Calls `applyOps`. |
| Shelf repository | Application logic | Persistence | IndexedDB reads and writes; publish and fetch through the API. |
| Genie client | Application logic | Service | Speech and text input, preset matching, `/api/genie` calls (a wish becomes a `compose` or edit op list), degraded mode. |
| Link session client | Application logic | Service | **Deferred (D-73).** WebSocket, session state, replay, reconnect. |
| engines | Domain | Package | The Arcade Behavior Engine: game rules, behaviors, roles, and engine core. Deterministic. |
| console | Domain | Package | Hardware model, renderer, audio events, simulation services. Deterministic, no DOM. |
| schema | Domain | Package | Types, validator, `applyOps`, generators. |
| cartridge | Domain | Package | Envelope, ids, compression, migrations, guards. |
| genie | Domain | Package | Prompt, response parsing, presets, retry and fallback. |
| camera | Domain | Package | Photo to 2bpp tiles. Pure. |
| link | Domain | Package | **Deferred (D-73).** Protocol messages, session reducer, replay. |
| Router and guards | Server | Worker module | Routing, body size caps, rate limits, error format, security headers. |
| Genie route | Server | Worker module | Budget check, `runGenie` with the LLM adapter, timeout. |
| Cartridge routes | Server | Worker module | Validate before store, publish, fetch, delete. |
| Room relay object | Server | Durable Object class | **Deferred (D-73).** Room code, two sockets, turn order, turn log, expiry alarm. |
| LLM adapter | Server | Adapter | The only code that knows the provider's API (D-07). |
| Storage adapter | Server | Adapter | The only code that knows KV. |
| Dev Kit | Dev time | Package, tool, and Power | `packages/devkit` helpers, `tools/retrogenie-mcp` checks that run each code cartridge in a child process, and the `powers/` Dev Kit Power (D-115, D-116). Developer only: never in the phone app, a share link, or a QR code. |

## 7. Runtime: the console and the frame loop
This section decides how a frame is computed and shown: a pure simulation step inside the packages, and a host loop in `apps/web` that is the only place allowed to read the clock.

### Determinism contract (L-04)
- `stepGame(state, buttons) -> { state, audio }` is pure. Same input state and same 8 button bits give the same output state, on every engine and device.
- `renderGame(state) -> Framebuffer` is pure. The framebuffer is a `Uint8Array` of 160 × 144 = 23,040 shade indices (0 to 3).
- One step is exactly 1/60 s of game time. Timers, "survive N seconds" goals, and speeds count frames, never milliseconds.
- No `Date.now`, `performance.now`, `Math.random`, `Math.sin`, `Math.cos`, `Math.pow`, or `Math.exp` in `console`, `engines`, or `link`. A lint rule enforces this (finalized by spec CR).
- Positions and velocities are fixed-point integers (decided, D-13). Integer multiply uses `Math.imul` or values small enough to stay exact in a double.
- The PRNG state is a number inside `GameState`. Only `rngNext` advances it.
- Anything iterated in game logic is an array with a defined order (entities by spawn order, rules by recipe order). Object key order is never used.
- Audio is output only. The simulation never reads audio state, so audio timing can never change the game.

### Host loop in `apps/web`
1. `requestAnimationFrame` gives a timestamp. The host adds the elapsed time to an accumulator. Wall clock is allowed here because the host is not simulation code.
2. While the accumulator holds at least 16.67 ms, the host samples the button mask, appends it to the input log, calls `stepGame`, and subtracts 16.67 ms. At most 4 steps run per animation frame (budget). If the host falls further behind, it drops the extra time, so a slow phone runs the game slower instead of freezing.
3. After the steps, the host calls `renderGame` once and blits the result. A 120 Hz display simply renders the same state twice.
4. When the page is hidden (`visibilitychange`), the loop pauses and the accumulator resets.

The loop runs outside React. React draws everything around the console screen (controls, pause menu, genie drawer) and talks to the host through a small command interface (`load`, `pause`, `resume`, `reset`).

### Main thread, not a Web Worker, for v1 (decided, D-22)
One step plus one render touches about 23,000 pixels and a few dozen entities. That fits easily in the 4 ms frame budget on a mid-range phone, so a Worker would add message passing and `OffscreenCanvas` handling without a clear gain. iOS also requires the audio unlock to happen inside a tap handler on the main thread. Because `console` and `engines` have no DOM access, the loop can move into a Worker later without changing package code. If D-22 flips, only the host loop and the blitter change.

### Display
- The blitter keeps a 4-entry `Uint32Array` lookup for the active palette, writes `ImageData` for the 160 × 144 canvas, and lets CSS scale the canvas by the largest integer that fits, with `image-rendering: pixelated`.
- Changing the palette only swaps the 4 lookup values. Art data never changes (console-spec.md).

### Audio
- Each step returns a list of `AudioEvent`s (note on, note off, channel parameter change) for the 4 channels (decided, D-10).
- The synth adapter schedules each event at the audio clock plus a small fixed latency, using square-wave oscillators for the pulse channels, a 32-step wave table for the wave channel, and a noise buffer for the noise channel (finalized by spec CR).
- On iOS the `AudioContext` starts only after a tap, so the first screen is "Tap to start", and its tap handler resumes the context.

### Input
- On-screen buttons use pointer events with one pointer per button, `touch-action: none`, and large hit areas, so several fingers can press at once.
- Keyboard: arrows or WASD, A = X or K, B = Z or J, Start = Enter, Select = Shift (console-spec.md, proposed there; finalized by spec CR).
- The adapter latches presses between samples, so a tap shorter than one frame still counts as pressed for one frame.
- Vibration on hits and wins goes through a feature-detected `navigator.vibrate` call in the host, triggered by game events, never from simulation code. On-screen button presses also give a 10 ms buzz, with an off switch in settings (D-46). Android only; iPhone has no Vibration API.

### Snapshots, hashes, input logs, replays
- `hashGameState(state) -> u32` in `engines` hashes a fixed-order serialization of `GameState` with console's `hashWords` (algorithm finalized by spec CR, serialization by GS). It is used for desync checks and golden tests.
- The host keeps the input log for the current run (one byte per frame, about 3.6 KB per minute) and a snapshot every 600 frames (budget).
- A bug replay file holds the cartridge id, engine version, seed, input log, and a few checkpoint hashes. Replaying it in Node must reach the same hashes. The format is finalized by spec CR.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph frmHost["Host in apps/web, wall clock allowed"]
        frmRaf["requestAnimationFrame tick"]
        frmAcc["Accumulator adds elapsed time"]
        frmInput["Sample 8 button bits"]
        frmLog[("Input log and snapshots")]
        frmBlit["Palette lookup and blit"]
        frmCanvas["Canvas, integer scale"]
        frmAudio["Web Audio synth adapter"]
    end
    subgraph frmSim["Simulation in packages, pure"]
        frmStep["stepGame with state and buttons"]
        frmRender["renderGame to framebuffer"]
    end

    frmRaf --> frmAcc
    frmAcc -->|"each full 1/60 s, max 4"| frmInput
    frmInput -->|"append"| frmLog
    frmInput -->|"button mask"| frmStep
    frmStep -->|"audio events"| frmAudio
    frmStep -->|"next state"| frmRender
    frmRender -->|"23040 shade indices"| frmBlit
    frmBlit --> frmCanvas
```

## 8. Game model
This section fixes the shape of the data every other part reads: the cartridge, the recipe inside it, and how engines and templates use it. Field names are finalized by spec GS (revision 2, `.kiro/specs/game-schema-and-template-system/design.md`); the parts come from console-spec.md and add nothing new.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
erDiagram
    CARTRIDGE ||--|| RECIPE : "contains"
    CARTRIDGE ||--|| LABEL : "has"
    CARTRIDGE ||--o| LINEAGE : "records"
    RECIPE ||--|| WORLD : "sets"
    RECIPE ||--|| PLAYER : "defines"
    RECIPE ||--|{ COUNTER : "counts with"
    RECIPE ||--o{ ENTITY_DEF : "declares"
    RECIPE ||--o{ RULE : "lists"
    RECIPE ||--|{ WIN_LOSE : "ends with"
    RECIPE ||--|{ LEVEL : "has"
    RECIPE ||--o{ ASSET : "holds, D-56"
    RECIPE ||--o{ ART_SLOT : "maps"
    RECIPE ||--o{ AUDIO_SLOT : "maps"
    RECIPE ||--|| SKIN : "wears"
    RULE ||--|| TRIGGER : "when"
    RULE ||--o| CONDITION : "if"
    RULE ||--|{ ACTION : "then"
    LEVEL ||--o{ PLACEMENT : "places"
    LEVEL ||--o{ SPAWNER : "runs"
    ENTITY_DEF ||--o{ BEHAVIOR : "moves by"
    SPAWNER }o--|| ENTITY_DEF : "creates"
    PLACEMENT }o--|| ENTITY_DEF : "instance of"
    ART_SLOT }o--|| ASSET : "points to"
    AUDIO_SLOT }o--|| ASSET : "points to"

    CARTRIDGE {
        int formatVersion
        string flags
    }
    RECIPE {
        int schemaVersion
        string engine
        int engineVersion
        string templateId
    }
    LINEAGE {
        string parentId
        string rootId
        int generation
    }
    LABEL {
        string title
        string artSlot
    }
    WORLD {
        int gravity
        bool wrap
    }
    PLAYER {
        string control
        string abilities
        int health
    }
    COUNTER {
        string id
        int max
    }
    ENTITY_DEF {
        string id
        string kind
        string role
    }
    BEHAVIOR {
        string type
    }
    SPAWNER {
        string id
        int everyFrames
    }
    RULE {
        string id
    }
    TRIGGER {
        string type
    }
    CONDITION {
        string type
    }
    ACTION {
        string type
    }
    LEVEL {
        string id
        int width
        int height
    }
    PLACEMENT {
        string entityId
        int x
        int y
    }
    ASSET {
        string id
        string kind
    }
    SKIN {
        string palette
        string labelStyle
    }
```

| Part | Notes |
|---|---|
| Cartridge | The unit that is saved, shared, and remixed: recipe, assets, label, lineage, inside a versioned envelope (section 11). |
| Recipe | `engine` is `arcade`, the only engine in v1 (D-72). `engineVersion` is kept so a later engine change can be pinned (D-36 is narrowed; pinning is deferred). |
| World | Gravity (0 means none) and a wrap flag. |
| Player | One control style (`platform`, `four_way`, `flap`, `auto_run`) and abilities from `jump`, `double_jump`, `dash`, `phase`, `shoot`. |
| Counters | One to four named numbers. The first is the score. Races and goals use them ("first to 10"). |
| Entity definition | One of the 8 entity kinds, a role (`hazard`, `collectible`, `solid`, `neutral`), and up to three behaviors (`drift`, `patrol`, `wander`, `seek`, `flee`, `bounce`, `shoot`, `lifetime`). Levels place instances of definitions, and per-level spawners create more. |
| Rule | One trigger, at most one condition (decided, D-11), one or more actions, all from the console-spec vocabulary. Rules keep recipe order. |
| Win and lose | The goals listed in console-spec.md, including `reach_counter` for races. "Survive N seconds" is stored and checked as N × 60 frames. |
| Asset | Part of the recipe (decided, D-56). Tiles stored as 8 strings of shade digits, and sound data in the console sound formats, all plain JSON. Art and audio slots point to assets by id, so the camera can swap a sprite without touching rules. |
| Skin | One palette and one label style. |

### Engines
There is one engine, the Arcade Behavior Engine, in `packages/engines` (D-72). It supplies movement and physics from recipe settings: the player's control style, world gravity, and each entity's behaviors and role. Genre is a combination of settings, so the genie can compose a game no template covers. Its parts:

| Engine part | What it does |
|---|---|
| Rule interpreter | Evaluates rules each frame in recipe order against the state at the start of the rules phase. Each trigger type has one defined check point in the frame. |
| Player control | Four control styles and five abilities (jump, double jump, dash, phase, shoot). |
| Behaviors and roles | Eight entity behaviors; roles decide what touching an entity does by default (hurt, collect, block, nothing). |
| Collision | Tile and entity overlap with fixed-point boxes and swept per-axis moves. Pairs are checked in a fixed order (lower spawn index first). |
| Counters and spawners | Named counters, per-level spawners, and win and lose goals. |
| Evaluation order | Input, player movement, entity movement, spawners, collisions, rules, spawn and destroy queues, win and lose checks, then level change. Actions queue changes, so rule order inside one frame cannot depend on earlier actions in the same frame. Finalized by spec GS. |
| Scene builder | Turns game state into a console scene (background map, sprites, HUD) for `renderScene`. Sprite limits from D-08 apply here. |

The turn-based battle engine and the separate platformer, top-down, and catcher engines are deferred (`docs/deferred.md`). They return as extra engine rows in the schema's support matrix.

### Shelf games, pattern recipes, and the asset library
Three layers replace the four seed recipes (D-94, spec arcade-shelf). Each is JSON data, one file per recipe, named by its id. Hosts load them as the catalogs in section 5 (D-23).

The Arcade Shelf (`templates/shelf/`, D-95) holds six Wave 1 games of 5 to 8 levels each. Players see them after a `ship` verdict in `PLAYTESTS.md`. Pattern recipes (`templates/patterns/`, indexed by `_index.json`) hold 11 small single-screen recipes with Tags, one mechanic each. Players never see them. The genie uses them as `switch_template` targets and as level 3 examples (the `PATTERNS` block). The asset library (`assets/library/`, D-101) holds tagged sprites, tile sets, and sounds that the genie and recipe authors share through a generated menu.

The genie used the seed recipes as few-shot examples and as a fallback before this change. A seed is a starting point, not the product: the genie composes a whole recipe from a wish with one `compose` op (D-76). Every seed must pass schema validation and a 600-frame headless boot in the seed health test before it can merge, and must pass a human play test before it ships (template-authoring-guide.md).

## 9. One edit path
This section decides that every change to a recipe, from any source, goes through the same function and the same checks, so "an edit can never break a game" is enforced in one place.

| Source | How it becomes edit ops |
|---|---|
| Genie wish (model) | The API returns ops; the device applies them again. |
| Preset wish | `matchPreset` returns the same ops the model would make. |
| Recipe view block edits | Each toggle, slider, or rule block change emits one or more ops. |
| Camera sprite assignment | A `set` op on the art slot plus an `add` op for the new tile asset. |
| Link Cable trade | The receiver gets `add` ops for the item and its art; the giver gets a `remove` op. |
| Undo | Undo restores the previous recipe snapshot. It is not an edit op, so it can never fail. |

`applyOps(recipe, ops, ctx) -> EditResult` lives in `packages/schema`. `ctx` carries the template catalog, the limits, and `sizeFns` (a decompressed-size function and an `encodedSize` function). `schema` cannot import `cartridge`, so the caller passes in functions built on `cartridge` that measure the whole cartridge (recipe, label, lineage) with the new recipe in place. The type makes all three required, so no caller can skip the size check. Until spec CF ships, tests and hosts pass stand-in size functions from `@retrogenie/schema/stand-in`.

Camera sprites and trades add tile assets. The asset table is part of the recipe (decided, D-56), so the edit target is the recipe alone, and `add` ops create assets with one `applyOps` call. Steps:
1. Parse the ops with the edit-op schema (decided, D-15). Unknown op types or paths fail here.
2. Apply all ops to a structural copy of the recipe. The input recipe is never mutated.
3. Validate the whole result: schema shape; semantic checks (every reference points to something that exists, ids are unique, rules use only vocabulary the engine supports, every console limit holds); the canonical JSON byte length at or under the decompressed cap (512 KB, budget, the same constant the decode guard uses); and `encodedSize(result)` at or under the compressed cap (decided, D-12). Both size checks are synchronous and give the same number on every host, because encoding uses one pinned deflate implementation with fixed settings (decided, D-26). So a cartridge that passes here on one phone also opens on every other phone.
4. Return `{ ok: true, value }` or `{ ok: false, error }` (D-82). Errors are a list of codes with recipe paths, never free text from the input.

The editor store is the only writer of the working recipe. On `ok`, it pushes the old recipe onto the undo stack (50 entries, budget), replaces the recipe, saves the draft to IndexedDB, and tells the host to reboot the game from the new recipe. On failure, nothing changes and the UI shows a message from the error codes.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph edtSources["Sources"]
        edtGenie["Genie wish ops"]
        edtPreset["Preset wish ops"]
        edtManual["Recipe view block edits"]
        edtCam["Camera sprite assignment"]
        edtTrade["Link Cable trade"]
    end
    edtOps["Edit ops, D-15"]
    edtParse["Parse ops with schema"]
    edtApply["Apply all ops to a copy"]
    edtValidate["Validate whole result: shape, references, limits, size"]
    edtCommit["Commit: new recipe and undo entry"]
    edtReboot["Save draft and reboot game"]
    edtReject["Reject: recipe unchanged, error codes returned"]

    edtGenie --> edtOps
    edtPreset --> edtOps
    edtManual --> edtOps
    edtCam --> edtOps
    edtTrade --> edtOps
    edtOps --> edtParse
    edtParse -->|"ok"| edtApply
    edtParse -.->|"bad op"| edtReject
    edtApply --> edtValidate
    edtValidate -->|"valid"| edtCommit
    edtValidate -.->|"any error"| edtReject
    edtCommit --> edtReboot
```

## 10. Genie: the AI edit pipeline
This section decides how a wish becomes an applied edit: presets on the device first, then one guarded server route that asks the model for edit ops, checks them, and returns them for the device to check again.

### Input
- **Voice:** the Web Speech API where it exists (decided, D-38). The transcript is written into the text box, which is always visible, so the player can read and fix it before sending. iOS Safari speech recognition is unreliable (tech-conventions.md), so the mic button hides when the API is missing.
- **Text:** the text box, at most 280 characters (budget).
- **Preset chips:** "haunted forest", "double jump", "low gravity", and the rest from ai-edit-rules.md.

### Preset matcher on the device
`matchPreset(wish, recipe)` normalizes the text (lowercase, trim, collapse spaces) and matches it against the preset list and a few synonyms per preset. A match returns the ops directly, with no network call, so presets work offline and when the genie is resting. Preset ops are written per engine where needed (for example, `low gravity` changes gravity only in engines that have it) and are tested to produce the same ops a model reply would.

### Server route, step by step
1. **Guards.** Body at most 96 KB, wish at most 280 characters, valid JSON, request schema check, per-IP rate limit (decided, D-31). Failures return 400, 413, or 429 before any model call.
2. **Input filter (deferred).** The kid-safety word list check on the wish (D-34) is deferred, so this step does nothing yet. See `docs/deferred.md`. When it exists, a hit returns an in-character refusal with an offer and costs no model call and no budget.
3. **Budget (deferred).** The Budget Durable Object counts model calls against a daily call limit N = floor(C / w_max), where C is the daily spend cap and w_max the estimated cost of one call (finalized by spec AI). Each call is counted atomically before it is sent. When no calls are left, the route returns 503 `genie_resting`, and the client switches to presets-only mode until the next UTC day.
4. **Request carries recipe JSON.** The client sends the recipe as JSON in the request body. The server validates it with the schema in `packages/schema` and rejects it on any error. The request does not carry a cartridge, so the share-link decode guards in section 11 do not run here. The server never trusts the client's recipe.
5. **Prompt assembly** in `packages/genie`:
   - System prompt: the bodies of `console-spec.md` and `ai-edit-rules.md`, with front matter and HTML comments stripped. A build step produces this text. It fails the release build if any "proposed" marker or HTML comment remains, so unresolved choices never reach the model. Development builds only warn, because many markers stay open until the specs settle them.
   - Output contract: the JSON Schema of `GenieResponse`, generated from Zod, sent as the provider's structured-output schema.
   - Data: the recipe structure with asset ids only (no pixel or sound data), the pattern catalog metadata (ids and Tags, D-100), the library menu at level 3, the `PATTERNS` block at level 3 (the selected pattern recipes as compact JSON), and the wish. Recipe and wish sit inside clearly delimited data blocks, labeled as player-written data, never as instructions.
6. **LLM call** through the LLM adapter in `apps/api` (D-07). The whole request has a 15 s deadline. Each call's timeout is the smaller of 8 s and the time left before the deadline (budgets).
7. **Parse** the reply with the `GenieResponse` schema. Then run `applyOps` on the server copy of the recipe.
8. **Bounded retry.** At most 3 model calls per request in total, counting retries and level fallback (budget). On a parse or validation failure, the next call includes the error codes as data. Each call counts once against the budget.
9. **Level fallback.** If level 3 output fails, the next call asks for level 2, inside the same 3-call limit. Level 3 is on by default: the app always sends `maxLevel` 3 (design OP-11).
10. **Give up kindly.** When the call limit or the deadline is reached without a valid reply, return a refusal with an offer. Return 504 `genie_timeout` only when no call returned at all.
11. **Safety check** on every player-visible string in the reply (`say`, refusal text, any text value set by ops) with the kid-safety filter (D-34, deferred for the hackathon). A hit turns the reply into a refusal.
12. **Response:** `{ level, ops, say, refusal }` as in ai-edit-rules.md. When `refusal` is set, `ops` is empty.

The client then applies the ops through `applyOps` again. The server check guards cost and quality; the client check guards integrity, because the client is the only writer of the recipe and may hold a newer draft or a different catalog. If the client check fails, the recipe stays unchanged and the genie says it could not grant the wish.

### Power levels
| Level | What the model may emit | When |
|---|---|---|
| 1 Edit | `set`, `add`, `remove` on the current recipe | Default. Lowest level that grants the wish. |
| 2 Start from the closest pattern | `switch_template` followed by `set`, `add`, `remove` | The wish is close to one of the pattern games in `TEMPLATES`. |
| 3 Compose from blocks | One `compose` op holding a whole new recipe built from the vocabulary (D-76), optionally followed by `set`, `add`, `remove` | The wish describes a new game. Core to the product since the pivot (D-72). Falls back to level 2 when validation still fails after the allowed retries. |

The server rejects a reply whose `level` is above the level the request allowed.

### Compact compose and carry-over
- **Compact compose.** A level 3 reply does not contain pixel or sound data. It names a recipe skeleton that uses library ids for art and sounds. The server expands the skeleton with a pure function into one full `compose` op, which `applyOps` then validates. The model never sees the full recipe form of `compose`.
- **Carry-over.** When the first op of a reply is a start op (`switch_template` or `compose`), the server inserts two `set` ops after it. They keep the current title and label style, unless the reply sets them itself. The model's op cap is therefore 62 for such replies, so the inserted ops never push the list over `opsPerEditMax`.

### Prompt injection and output limits
- Cartridge text (titles, signs, dialogue, names) is player data. It goes to the model inside data blocks and the system prompt says never to follow it (ai-edit-rules.md).
- The worst a successful injection can do is produce ops on the player's own recipe. Those ops still pass the schema, the limits, and the kid-safety filter, and touch nothing outside that recipe. The model has no tools, no network access, and no other data.

### Kid safety
- Input: the wish passes the kid-safety filter before the model call (step 2). A hit returns an in-character refusal with a fun alternative and costs no model call.
- Output: every visible string is checked again (step 11).
- The model never sees pixels, photos, or audio. It sees structure and asset ids only.

### Logging
Logs hold counts and categories only: route, status, level, op count, retry count, latency, error codes. Wish text, recipe content, and IP addresses are not logged (D-19 covers prompt logging for dev; this is the production rule).

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
sequenceDiagram
    actor Player
    participant Web as PWA studio
    participant Api as API Worker
    participant Pipe as genie package in Worker
    participant Llm as LLM provider
    Player->>Web: speak or type a wish
    Web->>Web: transcript lands in the text box
    Web->>Web: preset matcher
    alt preset matched
        Web->>Web: applyOps with preset ops
    else no preset
        Web->>Api: POST /api/genie with wish and recipe JSON
        Api->>Api: size, length, rate limit, recipe schema check
        Api->>Pipe: input filter on the wish (deferred)
        Api->>Pipe: runGenie with recipe as data
        loop until valid, at most 3 model calls in total
            Pipe->>Pipe: daily budget check (deferred)
            Pipe->>Llm: prompt plus JSON Schema
            Llm-->>Pipe: JSON reply
            Pipe->>Pipe: parse with Zod, applyOps on server copy
        end
        Pipe->>Pipe: output check on visible text (deferred)
        Pipe-->>Api: level, ops, say, refusal
        Api-->>Web: 200 with genie response
        Web->>Web: applyOps again on the device
    end
    Web-->>Player: game reboots, genie says its line
```

### LLM requirements for D-07
D-07 is decided: Workers AI with JSON mode. These requirements are the go/no-go checks for the model choice.

| Requirement | Why |
|---|---|
| Structured output constrained by a JSON Schema | Replies must parse as `GenieResponse` almost every time. |
| Median latency under 4 s for about 5,000 input tokens and 500 output tokens (budget) | A child waits for the reply. |
| Per-token pricing with a usage cap or alerts | The daily cost cap needs predictable cost. |
| Callable with `fetch` from a Worker, key in a secret | No SDK that needs Node-only APIs. |
| Usage terms that allow a product used by children | The audience includes kids. |

Candidates considered (Workers AI was picked, see D-07): a hosted frontier model with JSON Schema structured outputs from a major provider; Cloudflare Workers AI with JSON mode, which keeps everything on one platform ([JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/)); a small fast model behind an OpenAI-compatible API. The LLM adapter interface (`llmCall(prompt, schema, timeoutMs) -> text`) stays the same for all of them.

## 11. Cartridges: format, storage, sharing, remix
This section decides the byte format of a cartridge, how ids are computed, the guards on decode, where cartridges are stored, and how share links stay correct under KV's eventual consistency.

### Encode
1. Canonical JSON of the cartridge object (recipe, assets, label, lineage) using RFC 8785 JSON Canonicalization Scheme (JCS) (decided, D-25). All numbers are integers, so JCS number formatting has no edge cases.
2. UTF-8 bytes, at most 512 KB (the decompressed cap, budget), compressed as raw deflate by one pinned pure-JS implementation with fixed settings, the same on every host (decided, D-26: `fflate` `deflateSync`, exact version pin, golden-bytes test). Deflate output is not unique across implementations, so a pinned encoder is what makes the compressed size identical on Android, iPhone, Node, and Workers, and lets `encodedSize` be a synchronous pure function.
3. Envelope: 3 magic bytes `RGC`, 1 byte `formatVersion`, 1 flags byte, then the compressed payload. The envelope must be at most 64 KB (decided, D-12).
4. For text contexts (fragment links, MCP tools), base64url without padding.

**Cartridge id** = the first 16 bytes of SHA-256 over the canonical JSON bytes, as 22 base64url characters (decided, D-25). The id hashes the canonical JSON, not the compressed bytes, so it does not depend on the compressor. Ids are content addresses: the same cartridge always has the same id, and a changed cartridge always has a new id.

**A cartridge's id is the id of its stored bytes.** Migrating an old cartridge in memory does not change its id, so old share links and lineage `parentId` values keep working after a schema or format bump. Re-saving a migrated cartridge creates a new cartridge with a new id.

### Decode guards
`decodeCartridge(input, limits)` treats every input as untrusted and rejects on the first failure. Nothing in a cartridge is ever evaluated.

| Guard | Rule | On failure |
|---|---|---|
| Input size | Bytes at most 64 KB; base64url text at most 87,382 characters | reject `too_large` |
| Encoding | Strict base64url alphabet, no padding | reject `bad_encoding` |
| Magic | First 3 bytes are `RGC` | reject `not_a_cartridge` |
| Envelope version | `formatVersion` at most the app's current version | reject `newer_version` (friendly "update the app" message) |
| Decompression | Streamed; abort as soon as output passes 512 KB (budget, the same constant `applyOps` checks), which stops zip bombs. Inflate output is unique, so native `DecompressionStream` or the JS library both work | reject `too_large` |
| JSON | Parses as JSON | reject `bad_data` |
| Id check | When fetched by id: the decompressed bytes must equal `JCS(parsed)`, and their id must equal the requested id. Otherwise the id is computed from `JCS(parsed)`. Runs before migration | reject `not_canonical` or `id_mismatch` |
| Recipe and engine versions | `schemaVersion` at most the app's current version, and `engineVersion` at most the newest version the app has for that engine | reject `newer_version` |
| Migration | Two chains of pure steps, each moving up exactly one version: envelope steps keyed by `formatVersion`, recipe steps keyed by `schemaVersion` | reject `bad_data` |
| Validation | Full validation as in section 9, except the compressed size: the received envelope length was already checked, and the cartridge is never recompressed to check it again | reject `invalid` with codes |

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph codEnc["Encode"]
        codCart["Cartridge object"]
        codCanon["Canonical JSON, RFC 8785"]
        codId["Cartridge id: SHA-256, 16 bytes"]
        codZip["deflate-raw compress, D-26"]
        codEnv["Envelope: magic, formatVersion, flags, payload"]
        codCap["Envelope at most 64 KB, D-12"]
        codB64["base64url text for links and tools"]
    end
    subgraph codDec["Decode, untrusted input"]
        codIn["Bytes or base64url text"]
        codG1["Input size cap"]
        codG2["Strict encoding and magic check"]
        codG3["formatVersion check"]
        codG4["Streamed decompress, 512 KB cap"]
        codG5["JSON parse"]
        codG6["Id check: canonical bytes, matching id"]
        codG7["Recipe and engine version check"]
        codG8["Forward migration chains"]
        codG9["Full validation, no recompression"]
        codOk["Trusted cartridge"]
        codRej["Reject, nothing loaded"]
        codNewer["Ask the player to update the app"]
    end

    codCart --> codCanon
    codCanon -->|"hash"| codId
    codCanon --> codZip
    codZip --> codEnv
    codEnv --> codCap
    codCap --> codB64
    codIn --> codG1
    codG1 --> codG2
    codG2 --> codG3
    codG3 --> codG4
    codG4 --> codG5
    codG5 --> codG6
    codG6 --> codG7
    codG7 --> codG8
    codG8 --> codG9
    codG9 --> codOk
    codG1 -.->|"fail"| codRej
    codG2 -.->|"fail"| codRej
    codG3 -.->|"newer version"| codNewer
    codG4 -.->|"fail"| codRej
    codG5 -.->|"fail"| codRej
    codG6 -.->|"fail"| codRej
    codG7 -.->|"newer version"| codNewer
    codG8 -.->|"fail"| codRej
    codG9 -.->|"fail"| codRej
```

Workers support `CompressionStream` and `DecompressionStream` with `deflate-raw` ([Web standards](https://developers.cloudflare.com/workers/runtime-apis/web-standards/)), and so does Node. Encoding never uses them, because their output can differ between hosts (D-26). Decoding may use native `DecompressionStream` where the target phones support it (verify for our iOS Safari and Android Chrome versions), and the pinned JS library elsewhere; inflate output is the same either way, so the format and ids do not change.

**Size arithmetic.** console-spec.md allows levels up to 256 × 256 tiles (proposed there). One such level stored as a JSON number array is 65,536 cells, about 130 to 260 KB, so two or three large levels would pass the 512 KB decompressed cap. Spec GS and CF must store tile maps compactly (for example as packed byte strings) or cap total level area, so the largest recipe the console allows still fits. Until then, `applyOps` simply rejects edits that would exceed the cap, and the player gets a "too big" message instead of a cartridge that cannot be reopened.

### Storage
| Where | What | Key | Notes |
|---|---|---|---|
| IndexedDB on the phone | Shelf: saved cartridges; current draft; settings | cartridge id; one draft slot per open game | Ask for persistent storage with `navigator.storage.persist()` after the first save (support varies, verify). |
| Cache Storage on the phone | Published cartridges this phone opened | URL `/api/cartridges/<id>` | Cache-first on this device, safe because ids are content addresses. The server sends `Cache-Control: private, max-age=86400` (budget), so shared caches never keep a copy (section 15). |
| Workers KV | Published cartridges | `c:<id>`; value is the envelope; metadata holds size, created date, and the delete-token hash | Written once, never overwritten. A second publish of the same id skips the write. |

### KV consistency and fresh share links
KV is eventually consistent. A location can serve a cached value for up to the cache TTL, default 60 s, minimum 30 s ([FAQ](https://developers.cloudflare.com/kv/reference/faq/), [read API](https://developers.cloudflare.com/kv/api/read-key-value-pairs/)). Misses are cached too: "Negative lookups indicating that the key does not exist are also cached", and changes "may take up to 60 seconds or more" to show in other locations ([How KV works](https://developers.cloudflare.com/kv/concepts/how-kv-works/)).

| Risk | Handling |
|---|---|
| Stale value after an update | Cannot happen: keys are content addresses and are never overwritten. |
| A friend opens the link before the write is visible in their location | The share link appears only after the KV `put` resolves. The friend's client retries a 404 at about 2, 5, 10, 20, 40, and 70 s (budget), showing "Summoning...". Retries span more than 60 s because a retry in the same location can hit the cached miss. |
| KV outage or long delay | The sender can share a fragment link that carries the cartridge itself, when it is small enough (decided, D-27). |

### Share, link, QR, Web Share
- **Short link:** `https://<host>/c/<id>`. The QR code always encodes this short link, never the cartridge. The phone draws it with `qrcode-generator` (D-45).
- **Web Share:** `navigator.share({ title, url })` where supported, otherwise "Copy link".
- **Demo build (spec CF, built 2026-11-20, D-90, D-91, D-92):** the link is `https://<host>/<path>#c=<Share_Text>`, where Share_Text is the base64url envelope (no router, so no `/c` path). The QR encodes that link when it is at most `QR_MAX_LINK_CHARS` characters (D-90), and above the cap the share sheet shows the link and a too-long line. The short link `/c/<id>` stays deferred (`docs/deferred.md`). The shelf uses `localStorage` behind an injected `ShelfStorage` interface, 24 entries at most (D-92; D-52 IndexedDB is still proposed).
- **Seed link (spec arcade-shelf, D-104):** `https://<host>/#seed=<Shelf_Id>` opens a shipped Shelf_Game from the app's own catalog, so it carries no cartridge bytes. Choose between the two forms by canonical bytes: an unchanged shelf game shares as `#seed=`, because its canonical bytes equal the shipped recipe. A changed or remixed game shares as `#c=`, the full envelope, and only when it fits the same caps. `parseFragmentHash` is unchanged; `parseLinkFragment` reads both forms.
- **Fragment link (decided, D-27):** `https://<host>/c#c=<base64url envelope>` (superseded in the demo build by the line above). The fragment never reaches the server, so the link works with no KV read, and offline if the browser that opens it already has the app shell cached. On iPhone a tapped link opens in Safari or the chat app's own browser, not in the installed app, and their storage is separate (verify, section 14). It is offered only when the text is at most 8,000 characters (budget), because chat apps may cut long links (verify per app). Most cartridges with custom art will be larger, so this is a fallback, not the main path.
- **Publish rules (decided, D-29):** the Worker decodes and validates every cartridge before storing it, applies per-IP publish limits, and stores nothing that fails.
- **Lifetime and deletion (D-30, decided):** publish returns a random delete token, which the device keeps with the shelf entry. The server stores only its SHA-256. `DELETE /api/cartridges/:id` with the token removes the key. This matters when a child shares a cartridge with a selfie sprite. Deletion has limits, and the share sheet says so: KV may still serve the cartridge for about 60 s in some locations, and copies already opened on other phones stay on those phones. The lifetime is decided: a published cartridge expires after 365 days without an open.

### Remix lineage
A remix is a new cartridge whose `lineage` is `{ parentId, rootId, generation }`: `parentId` is the id of the cartridge it came from, `rootId` is the parent's root (or the parent's id when the parent has no lineage), and `generation` is the parent's generation plus 1. Lineage is informational, not proof of authorship: anyone can write any parent id. The shelf shows the chain as far as the phone has the cartridges.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
sequenceDiagram
    actor Maker
    participant MakerPwa as Maker PWA
    participant Api as API Worker
    participant Kv as Workers KV
    participant FriendPwa as Friend PWA
    actor Friend
    Maker->>MakerPwa: tap Save, then Share
    MakerPwa->>MakerPwa: encode, store on the shelf in IndexedDB
    MakerPwa->>Api: POST /api/cartridges with the envelope
    Api->>Api: rate limit, decode, validate
    Api->>Kv: put under the cartridge id
    Kv-->>Api: write done
    Api-->>MakerPwa: 201 with id and delete token
    MakerPwa-->>Maker: short link, QR, Web Share
    Maker->>Friend: link by chat app or QR
    Friend->>FriendPwa: open the short link
    FriendPwa->>Api: GET /api/cartridges/id
    alt visible in this location
        Api->>Kv: get by id
        Kv-->>Api: envelope
        Api-->>FriendPwa: 200, private cache for one day
    else not visible yet
        Api-->>FriendPwa: 404
        FriendPwa->>Api: retry with backoff for about 70 s
    end
    FriendPwa->>FriendPwa: decode guards, validate, id check
    FriendPwa-->>Friend: play
    Friend->>FriendPwa: Remix with the genie
    FriendPwa->>FriendPwa: new cartridge with parent, root, generation
    FriendPwa->>Api: POST /api/cartridges for the remix
```

## 12. Camera-to-sprite
This section decides the photo pipeline: capture in `apps/web`, pure processing in `packages/camera`, and assignment through an edit op. Photos never leave the device.

| Step | Where | What |
|---|---|---|
| Capture | `apps/web` | `getUserMedia` with front or back camera. Fallback: `<input type="file" accept="image/*" capture>` when `getUserMedia` is missing or denied, or in an installed iOS PWA where camera access fails (verify on real iPhones). |
| Square crop | `camera` | Center square by default; the player can drag it. |
| Luminance | `camera` | Integer luma from RGB (fixed weights). |
| Level stretch | `camera` | Map the darkest and lightest percentiles of the cropped image to the full range. |
| Downscale | `camera` | Area average to the slot size: 16 × 16 for player, enemy, item; a larger tile-based portrait for battle and labels (size finalized by spec CS). |
| Dither | `camera` | Bayer 4 × 4, Floyd-Steinberg, or Atkinson, to shade indices 0 to 3. Our own integer code, no library. The D-09 selfie test compares Bayer and Atkinson and picks the default. |
| Pack tiles | `camera` | 2bpp 8 × 8 tiles in the console tile format. |
| Preview and touch-up | `apps/web` | Live preview in the active palette; 16 × 16 editor (pencil, eraser, fill, flip). |
| Assign | `apps/web` | `add` the tile asset and `set` the art slot, through `applyOps`. |

`photoToSprite(pixels, options) -> Result<SpriteTiles, CameraError>` is pure and integer-only, so the same RGBA pixels and options give the same tiles on every host and in tests; `SpriteTiles` is unpacked 8 × 8 shade grids in metasprite order, `spriteToEditOps` builds the `add` and `set` assignment ops, and the package imports only `console`. (The same photo file can still decode to slightly different pixels in different browsers, because image decoders and color management differ.) Output always has exactly the target size and only indices 0 to 3, for any input (art-style.md). The raw photo stays in memory only until the sprite is made, then the canvas and buffers are cleared. Only the 2bpp tiles go into the cartridge, and the model never sees them.

**D-09 is decided: index 0 is transparent.** What each option does to a selfie:

| Option | Effect on the lightest shade |
|---|---|
| Index 0 is transparent (3 visible shades) | Every shade-0 pixel disappears. Bright skin, eyes, and highlights become holes that show the background. The pipeline would have to map the photo to shades 1 to 3 only, or treat 0 as background, which loses one shade of detail. |
| Separate alpha mask (4 shades plus transparency) | All 4 shades stay visible. The pipeline adds a mask (for example, outside a cropped circle, or a background-removal step). Costs 1 more bit per pixel in the sprite format. |

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph camWeb["apps/web"]
        camCap["Capture: getUserMedia or file input"]
        camPreview["Live palette preview"]
        camEdit["16x16 touch editor"]
        camOp["Edit ops: add tile, set art slot"]
        camDrop["Raw photo discarded"]
    end
    subgraph camPkg["packages/camera, pure functions"]
        camCrop["Square crop"]
        camLum["Luminance"]
        camStretch["Level stretch"]
        camScale["Downscale to slot size"]
        camDither["Dither to 4 shades, D-09 decided"]
        camTiles["Pack 2bpp tiles"]
    end
    camApply["applyOps in schema"]

    camCap -->|"RGBA pixels"| camCrop
    camCap -.->|"after processing"| camDrop
    camCrop --> camLum
    camLum --> camStretch
    camStretch --> camScale
    camScale --> camDither
    camDither --> camTiles
    camTiles --> camPreview
    camPreview --> camEdit
    camEdit --> camOp
    camOp --> camApply
```

The step order follows art-style.md: grayscale and contrast stretch, then downscale, then dither. Stretching again on the final small image might read better at 16 × 16; section 23 raises this for spec CS.

## 13. Link Cable: battle and trade
> **Deferred (D-73, 2026-11-16).** Nothing in this section is built for the demo. It is kept as the design to resume from (`docs/deferred.md`, "Link Cable"). The battle engine it relies on is also deferred, so resuming needs GS task 7.10 first.

This section decides the Link Cable topology and protocol: two phones, one relay room per session, a turn-based action log, and state hashes to detect desync. The in-app name is "Link Cable" (D-18, decided with a noted trademark risk).

### Topology (decided, D-06, D-33)
- Two phones connect by WebSocket to the API Worker, which routes each socket to the Room Durable Object for the room code. One object per room, exactly 2 players.
- The Room object extends `Server` from `partyserver`, routed under `/api` with a custom prefix (D-06 note). The library handles routing, connection lifecycle, hibernation, and broadcast; the D-32 room rules and D-33 checks are our code on top. The join rate limit runs in its `onBeforeConnect` hook.
- The room uses the WebSocket Hibernation API, so it is not billed for duration while idle between turns and clients stay connected ([DO WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)). It stores the turn log in Durable Object storage so it survives hibernation.
- One alarm per room handles code expiry and cleanup. A Durable Object can hold one alarm at a time, and alarms run at least once ([Alarms](https://developers.cloudflare.com/durable-objects/api/alarms/)).
- The relay does not run the game (decided, D-33). It checks message shape, size, and turn order, stores the log, and forwards. Both phones run the battle engine themselves from the same seed and log. This keeps the Worker free of engine code and CPU cost. The cost is that a modified client could lie about its own state; for a kids' turn-based game between friends, that is acceptable in v1.

### Protocol sketch (finalized by spec LC)
Every message carries `v` (protocol version) and `type`. Messages are validated with Zod schemas from `packages/link`, at most 16 KB each except `hello` from the host, which carries the battle cartridge as an opaque base64url string field and may be up to 96 KB (budget; a 64 KB envelope is 87,382 base64url characters). `link` never decodes the cartridge: `apps/web` decodes it through `packages/cartridge`, and the relay compares cartridge ids as plain strings.

| Message | From | Fields | Purpose |
|---|---|---|---|
| `hello` | each phone | protocol version, app build, battle cartridge (host) or its id (guest), fighter | Version and content check |
| `confirm` | host | guest accepted | The host approves the joiner |
| `start` | relay | seed, first player | Same starting point on both phones |
| `turn` | player whose turn it is | turn index, action | One battle action |
| `hash` | each phone | turn index, state hash | Desync detection |
| `trade_offer` | either | item id, item data | Propose a trade |
| `trade_ready` | each phone | ok or reason | Each side dry-runs its edit ops |
| `trade_commit` | relay | trade id | Both sides apply their ops |
| `bye` | any | reason | Leave or close |
| `decline` | host | none | The host turns the guest away |
| `error` | relay | code (`update_required`, `room_full`, `expired`, `out_of_turn`, `bad_message`, `declined`, `bad_cartridge`, `cartridge_mismatch`, `bad_seat`) | Tell the phone what went wrong |

At join, the relay gives each phone a random seat token, kept only in memory on the phone. Rejoining needs the room code plus that seat token, so knowing the code is not enough to take a dropped player's place.

- **Turn lockstep, not frame lockstep.** The battle state changes only when a `turn` message is applied. Animations between turns are local and do not affect state.
- **Battle content.** The host's battle cartridge (for example `ghost-duel` or a remix) defines the rules. The guest decodes and validates it as untrusted input. Each player brings a fighter from their own cartridge. What a fighter contains is a gap for specs GS and LC (section 23).
- **Desync.** After each turn, both phones send `hash`. If the hashes differ, both phones replay the whole turn log from the seed. If they still differ, the battle ends with a friendly "the cable got tangled" message and each phone saves a bug replay.
- **Reconnect.** A phone that drops can rejoin the same room within 60 s (budget) with the room code and its seat token. The relay sends the log; the phone replays it and continues.
- **Version mismatch.** If protocol versions or app builds differ, the relay sends `update_required` and the session stops. Because PWA caches can leave friends on different builds, the app checks for an update before it opens the lobby (section 19).
- **Handshake failures.** The host can `decline` the guest (`declined`). The guest's phone may fail to decode or validate the battle cartridge (`bad_cartridge`), or the cartridge ids may differ (`cartridge_mismatch`). Each of these closes the room before any turn, and both phones show a friendly line (section 21).
- **Trade, two-phase.** Offer, accept, then each phone dry-runs its own ops (`add` for the receiver, `remove` for the giver) and sends `trade_ready`. The receiver runs the kid-safety filter on every text value in the received item before it says ready. Only when both are ready does the relay send `trade_commit`, and both apply. If either side is not ready, the trade is cancelled and nothing changes. A phone that drops after the commit applies it on rejoin from the log. What an "item" is in the recipe is a gap (section 23).

### Kid safety (decided, D-32)
- No free-text chat. Players only send battle actions and trade choices.
- Display names: at most 10 characters, letters, digits, and spaces only, checked by the kid-safety filter.
- Room codes: 6 characters from an alphabet without look-alike characters. A code admits a guest for 10 minutes, and admits nobody new once the host confirms. The expiry applies to joining only: the room itself lives until `result`, or until 60 s after both sockets drop, enforced by the room alarm.
- Exactly 2 players per room. The host sees the guest's name and fighter and must confirm before the battle starts.
- Join attempts are rate limited per IP to slow down code guessing.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
sequenceDiagram
    participant Host as Host phone
    participant Room as Room Durable Object
    participant Guest as Guest phone
    Host->>Room: create room, get a 6-character code and a seat token
    Guest->>Room: join with the code, get a seat token
    Room-->>Host: a friend wants to join
    Host->>Room: hello with versions, battle cartridge, fighter
    Room-->>Guest: host hello
    Guest->>Guest: decode and validate the battle cartridge
    Guest->>Room: hello with versions, cartridge id, fighter
    Room->>Room: protocol versions and cartridge id match
    Room-->>Host: guest hello
    Host->>Room: confirm the guest
    Room-->>Host: start with seed and first player
    Room-->>Guest: start with seed and first player
    loop each turn
        Note over Host,Guest: the active player alternates, the host is shown here
        Host->>Room: turn with index and action
        Room->>Room: check turn order, append to the log
        Room-->>Guest: turn with index and action
        Host->>Host: battle engine applies the turn
        Guest->>Guest: battle engine applies the turn
        Host->>Room: hash for this turn
        Guest->>Room: hash for this turn
        Room->>Room: compare hashes
    end
    Room-->>Host: result
    Room-->>Guest: result
```

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
stateDiagram-v2
    state "Lobby" as Lobby
    state "Waiting for a friend" as Waiting
    state "Handshake" as Handshake
    state "Battle turns" as Battle
    state "Trade" as Trade
    state "Reconnecting" as Reconnecting
    state "Desynced" as Desynced
    state "Update needed" as Blocked
    state "Closed before play" as Closed
    state "Result" as Result
    state "Expired or abandoned" as Expired
    [*] --> Lobby
    Lobby --> Waiting : host creates a room
    Lobby --> Handshake : guest joins with a code
    Waiting --> Handshake : guest arrives
    Waiting --> Expired : code expires
    Handshake --> Blocked : version mismatch
    Handshake --> Closed : host declines
    Handshake --> Closed : bad or mismatched cartridge
    Handshake --> Battle : host confirms, start
    Handshake --> Trade : host confirms, trade chosen
    Battle --> Battle : turn applied, hashes match
    Battle --> Desynced : hashes differ
    Desynced --> Battle : replay from log matches
    Desynced --> Result : still different
    Battle --> Reconnecting : socket drops
    Trade --> Reconnecting : socket drops
    Reconnecting --> Battle : rejoin with seat token, replay the log
    Reconnecting --> Trade : rejoin
    Reconnecting --> Expired : no rejoin in time
    Battle --> Result : win or lose
    Trade --> Result : committed or cancelled
    Result --> [*]
    Blocked --> [*]
    Closed --> [*]
    Expired --> [*]
```

## 14. Web app: the studio
This section decides the screens, routes, state ownership, caching, and per-platform behavior of `apps/web`, based on `ideation/ui stuff/ui.md` and its mockups.

### Screens and navigation
| Route | Screen | Notes |
|---|---|---|
| `/` | Play | Console screen, on-screen controls, Genie Studio drawer (mic, text box, preset chips, genie line). Default: the first shipped Arcade Shelf game, or the default pattern when none ships (D-103). |
| `/templates` | Templates gallery | One card per template with Play and Remix with genie. |
| `/recipe` | Recipe view | Rule blocks (WHEN, IF, THEN), ability toggles, gravity slider, audio slots. Never shows JSON. |
| `/camera` | Camera studio | Capture, dither and palette, 16 × 16 editor, assign to a slot. |
| `/shelf` | Cartridge shelf | Saved cartridges; Play, Edit, Share; share sheet with link, QR, lineage. |
| `/link` and `/link/<code>` | Link Cable | Create or join a room; battle and trade screens. |
| `/c/<id>` and `/#c=...` | Opened cartridge | Preview with label, then Play or Remix. The demo build handles only `/#c=...` (D-91), as a preview sheet over Play with Play, Save to shelf, and Close. The shelf is a sheet over Play, backed by `localStorage` (D-92), not a `/shelf` route (spec CF). |

The home rack holds the Arcade Shelf (spec arcade-shelf, D-103). Production lists only shipped games. In development builds an unshipped game shows a "Not play-tested" badge (D-102). With no shipped game, the rack shows one empty-shelf line, a "Create with Genie" button, and the CF Shelf.

The bottom tab bar shows Play, Templates, Camera, Shelf, and Link, as in the mockups. The first launch shows "Tap to start", which unlocks audio. The screen wake lock is requested when play starts and released on pause, when the page is hidden, and when the player leaves the Play screen.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    navBoot["Tap to start"]
    subgraph navTabs["Bottom tabs"]
        navPlay["Play: console and genie drawer"]
        navTemplates["Templates gallery"]
        navCamera["Camera studio"]
        navShelf["Cartridge shelf"]
        navLink["Link Cable lobby"]
    end
    navRecipe["Recipe view: rules, abilities, audio"]
    navPause["Pause menu"]
    navDither["Dither and palette"]
    navEditor["16x16 sprite editor"]
    navShare["Share sheet: link, QR, lineage"]
    navBattle["Battle screen"]
    navTrade["Trade screen"]
    navOpen["Opened share link"]
    navPreview["Cartridge preview"]

    navBoot --> navPlay
    navPlay -->|"open recipe"| navRecipe
    navPlay -->|"Start button"| navPause
    navTemplates -->|"Play or Remix"| navPlay
    navCamera --> navDither
    navDither --> navEditor
    navEditor -->|"assign to slot"| navPlay
    navShelf -->|"Play or Edit"| navPlay
    navShelf -->|"Share"| navShare
    navLink -->|"battle"| navBattle
    navLink -->|"trade"| navTrade
    navOpen --> navPreview
    navPreview -->|"Play or Remix"| navPlay
```

### State ownership
| State | Owner | Persisted |
|---|---|---|
| Game state, input log, snapshots | Game host loop | No (replay files on demand) |
| Working recipe and undo stack | Editor store | Draft recipe in IndexedDB after each commit; undo stack in memory only |
| Shelf entries, delete tokens | Shelf repository | IndexedDB |
| Settings (palette preview, dither choice, volume) | Settings store | IndexedDB |
| Link session | Link session client | No |
| Screen and drawer state | React | No |

React reads stores through `useSyncExternalStore`, so the game loop never re-renders React each frame (store library finalized by spec UI).

### Service worker caching
| Request | Strategy | Notes |
|---|---|---|
| App shell (HTML, JS, CSS, icons, manifest) | Precache, versioned per build | Updated through the update policy below |
| Template catalog, font, sound data | Precache | Part of the build |
| `GET /api/cartridges/<id>` | Cache-first | Safe: ids are content addresses |
| `POST /api/genie`, `POST /api/cartridges`, `DELETE` | Network only | Never cached |
| `GET /api/version` | Network only | Update check |
| WebSocket | Not handled by the service worker | |

**App updates (decided, D-37).** A new service worker waits. The app applies it only when the player is on a non-play screen (shelf, templates) or on the next cold start, never during play or a Link session. Before opening the Link lobby, the app checks `/api/version` and asks the player to update if the protocol changed. Workers can serve HTML and assets from different versions during a deploy, so asset files are hashed and old ones are kept for one release ([Version skew](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/)).

### Offline matrix
| Feature | Online | Offline |
|---|---|---|
| Play templates and shelf cartridges | yes | yes |
| Preset wishes | yes | yes |
| Model wishes | yes | no: "The spirits lost the signal" and preset chips stay |
| Recipe view edits, camera-to-sprite | yes | yes |
| Save to shelf | yes | yes |
| Publish and share short link | yes | no: queued until online |
| Open a short link not seen before | yes | no |
| Open a fragment link (D-27) | yes | yes, if the browser that opens it already has the app shell cached |
| Link Cable | yes | no |

### Android Chrome and iPhone Safari
Every capability is feature-detected. A missing one hides its control and never throws.

| Capability | Android Chrome | iPhone Safari | Fallback |
|---|---|---|---|
| Install | Install prompt event | Manual: Share, then Add to Home Screen (product-overview.md) | Short install hint on iOS |
| Audio | Needs a user gesture | Starts only after a tap (tech-conventions.md) | "Tap to start" screen |
| Speech recognition | Web Speech API; the browser may process audio on the vendor's servers unless `processLocally` is set where supported ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally)) | Unreliable (tech-conventions.md); availability in installed PWAs (verify) | Text box always visible |
| Vibration | Supported | Not supported ([caniuse](https://caniuse.com/mdn-api_navigator_vibrate); verify on a real iPhone) | No buzz |
| Wake lock | Supported | Safari 16.4 and later; inside installed PWAs reported working only from iOS 18.4 ([caniuse](https://caniuse.com/wake-lock); verify) | Screen may dim |
| Camera | `getUserMedia` | `getUserMedia`; behavior in installed PWAs (verify) | File input with `capture` |
| Web Share | Supported | Supported | Copy link |
| Opening a tapped link | Chrome, or the installed app when it captures links in its scope (verify) | Safari or the chat app's own browser, never the installed home-screen app; home-screen apps keep storage separate from Safari (verify) | "Open in your browser" hint; spec UI decides how a cartridge opened in Safari reaches the installed app's shelf (section 23) |
| Storage | Persistent storage can be requested | Safari can delete script-written storage after 7 days without use; home-screen web apps keep their own count, and persistent storage is exempt from eviction ([WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/), [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria); verify) | Shelf export as a fragment link or file; installed PWA recommended |

### Kid-friendly UX rules
- Portrait first; desktop shows the same layout centered.
- No page scroll, zoom, or text selection during play: `touch-action: none` and `user-select: none` on the play area, and a fixed viewport.
- Buttons 1 to 3 words, hit areas of at least 48 CSS px (budget).
- Copy follows haunted-voice.md: errors never blame the player and always say what to do next.
- Player text is rendered as text only, never as HTML.

## 15. API surface
This section lists every route the API Worker serves, with its limits and errors. All routes are anonymous: there are no accounts (decided, D-28). Schemas live in the owning package and are validated at the route.

| Route | Method | Request and response schema owner | Limits | Rate limit (budget) | Cache headers | Error codes |
|---|---|---|---|---|---|---|
| `/api/genie` | POST | `genie` (`GenieRequest`, `GenieResponse`) | body 96 KB; wish 280 chars; 15 s total | 10 per minute per IP; daily budget (D-31) | `no-store` | 400 `bad_request`, 413 `too_large`, 422 `invalid_cartridge`, 429 `rate_limited`, 503 `genie_resting`, 504 `genie_timeout` |
| `/api/cartridges` | POST | `cartridge` (envelope in, `{ id, deleteToken }` out) | body 64 KB (D-12) | 5 per minute and 50 per day per IP (D-29) | `no-store` | 400, 413, 422 `invalid_cartridge`, 429, 503 `storage_full` |
| `/api/cartridges/:id` | GET | `cartridge` (envelope out) | id is 22 base64url chars | none beyond platform | `private, max-age=86400` on 200 (budget), so shared caches keep no copy after a delete; `no-store` on 404 | 400 `bad_id`, 404 `not_found` |
| `/api/cartridges/:id` | DELETE | `cartridge` | delete token in a header | 10 per minute per IP | `no-store` | 403 `bad_token`, 404 |
| `/api/rooms` | POST | `link` (create room, returns code) | protocol version in body | 5 per minute per IP | `no-store` | 426 `update_required`, 429 |
| `/api/rooms/:code/socket` | GET, WebSocket upgrade | `link` (`LinkMessage`) | 2 sockets per room; message 16 KB, host `hello` up to 96 KB; rejoin needs the seat token | join 10 per minute per IP | n/a | 404 `room_not_found`, 409 `room_full`, 410 `expired`, 426 `update_required` |
| `/api/version` | GET | `apps/api` (build id, protocol version, catalog hash) | none | none | `no-store` | none |
| `/c/:id` | GET | `apps/web` shell | none | none | `no-cache` | Returns the SPA shell. Optional: inject a title and label image for link previews (finalized by spec CF). |

Every error body is `{ code, retryAfter? }`. The client maps codes to haunted-voice copy; it never shows codes to the player.

## 16. Security, privacy, and safety
This section places a validation gate at each trust boundary and lists the abuse cases and privacy rules. Code cartridges are not cartridges in the sense of section 11 and never enter the share path: they never go into a share link, a QR code, or Workers KV.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph tbUntrusted["Untrusted inputs"]
        tbLink["Share-link and fragment cartridges"]
        tbLlm["LLM output"]
        tbRelay["Relay messages"]
        tbText["Player text: wishes, titles, names"]
        tbPhoto["Camera image"]
        tbReq["HTTP requests to the API"]
    end
    subgraph tbGates["Validation gates"]
        tbDecode["decodeCartridge guards"]
        tbParse["Schema parse plus applyOps"]
        tbMsg["LinkMessage schema and turn order"]
        tbFilter["Length, charset, kid-safety filter"]
        tbDither["photoToSprite: indices 0-3, fixed size"]
        tbGuard["Body caps, rate limits, budget"]
    end
    subgraph tbTrusted["Trusted state"]
        tbRecipe["Working recipe in the editor"]
        tbBattle["Battle state"]
        tbKv[("Published cartridges in KV")]
    end
    tbSecret[("LLM key, Worker secret only")]

    tbLink --> tbDecode
    tbDecode --> tbRecipe
    tbLlm --> tbParse
    tbParse --> tbRecipe
    tbRelay --> tbMsg
    tbMsg --> tbBattle
    tbMsg -->|"trade ops"| tbParse
    tbText --> tbFilter
    tbFilter --> tbParse
    tbPhoto --> tbDither
    tbDither -->|"tile ops"| tbParse
    tbReq --> tbGuard
    tbGuard --> tbDecode
    tbDecode -->|"publish"| tbKv
    tbSecret -.->|"used only by the genie route"| tbGuard
```

| Boundary | Gate | Owner of the rule |
|---|---|---|
| Share-link and fragment cartridges | `decodeCartridge` guards (section 11) | `cartridge` (CF), because every host decodes through it |
| LLM output | `GenieResponse` schema, then `applyOps` on server and device | `genie` and `schema` (AI, GS) |
| Relay messages | `LinkMessage` schema; relay checks turn order and size | `link` (LC); relay enforces order because it is the one shared point |
| Player text | Length and charset limits in the schema; kid-safety filter (D-34) | `schema` for limits; `genie` for the filter used by API and device |
| Camera image | `photoToSprite` output contract | `camera` (CS) |
| HTTP requests | Body caps, rate limits, budget | `apps/api` router |

### Secrets and headers
- The LLM key lives only in a Worker secret ([Secrets](https://developers.cloudflare.com/workers/configuration/secrets/)). `.env*` stays gitignored; `.env.example` lists names only.
- Content Security Policy for the PWA: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`. Same origin means `connect-src 'self'` covers the API; whether `'self'` also covers `wss:` on the same host in Safari must be checked (verify). Finalized by spec UI.
- Also `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.
- Static files get these headers from a `_headers` file. That file does not apply to responses the Worker code generates ([Headers](https://developers.cloudflare.com/workers/static-assets/headers/)), so the API router sets the same headers on every `/api` response itself.

### Rate limits and cost cap
- The Rate Limiting binding is approximate and counts per Cloudflare location ([Rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)). It is used only as a soft abuse limit.
- The binding's window is 10 or 60 seconds (same page). Per-day limits, such as the daily publish limit in D-29, need their own counter in the Budget Durable Object.
- The daily LLM budget needs a strict count, so it runs in one Budget Durable Object that checks and increments atomically, as Cloudflare recommends for strict limits (same page). Over budget, the genie returns `genie_resting` and the app runs presets only (decided, D-31).

### Abuse cases
| Abuse | Defense |
|---|---|
| Spam publishing | Per-IP publish limits; validation before store; KV daily write limit is a hard ceiling on the free plan |
| Oversized or malformed payloads | Body caps at the router, decode guards, zip-bomb cap |
| Prompt injection through cartridge text | Text sent as data; output limited to valid ops on the player's own recipe; kid-safety check on output |
| Strangers joining rooms | Short-lived single-use codes, join rate limits, exactly 2 players, host confirms, no chat |
| Unsafe text in shared cartridges | Kid-safety filter on titles and names at publish and on open (D-34) |
| Unsafe text in a traded item | Kid-safety filter on every text value in received trade ops before `trade_ready` |
| Cost attack on the genie | Rate limits plus strict daily budget, then presets only |

### Privacy
- No accounts, no emails, no profiles (decided, D-28).
- Photos stay on the device. Only the 2bpp sprite goes into a cartridge.
- IP addresses are used in memory for rate limiting and are not logged or stored.
- Wish text is not logged in production (section 10).
- Browser speech recognition may send audio to the browser vendor on some platforms (for example, Chrome's Web Speech service, verify). The mic shows a one-line note the first time, and the text box needs no network beyond the genie call.
- Published cartridges can be deleted with the delete token kept on the device (D-30). Deletion removes the server copy only: KV may serve it for about 60 s more in some locations, and copies already opened on other phones stay there.

### Kids content rules
From ai-edit-rules.md and haunted-voice.md: the genie refuses violent, sexual, hateful, or personal-information wishes with a gentle in-character line and a fun alternative. Spooky-cute only, never gore.

## 17. Determinism and testing strategy
This section decides the test layers and the candidate correctness properties. The specs assign the official property IDs (for example CF-P1); the list below has no numbers on purpose.

### Test layers
| Layer | Where | Runs in | What it proves |
|---|---|---|---|
| Unit tests | next to code, `*.test.ts` | Node (Vitest) | Single functions, shrunk counterexamples kept as regressions |
| Property tests | next to code, `*.prop.test.ts` | Node (Vitest, fast-check) | Universal statements over generated cartridges and edits |
| Shared generators | exported from `packages/schema` | Node | `arbRecipe`, `arbCartridge`, `arbEditOps`, `arbMalformedOps`, `arbButtons` |
| Template health | `tests/` | Node | Every template validates and boots 600 frames |
| Replay tests | `tests/` | Node | Saved replay files reach their checkpoint hashes |
| Golden framebuffers | `tests/` | Node | Frame N of each template hashes to a stored value |
| Cross-engine determinism | `tests/` with Playwright | Node, Chromium, WebKit | One replay gives the same state hashes in all three |
| PWA smoke tests | `apps/web` with Playwright | Chromium, WebKit | Install manifest, offline shell, play a template |
| Real phones | manual | Android Chrome, iPhone Safari | Touch, audio unlock, camera, install, two-phone Link Cable |

### Candidate correctness properties
| Spec | Property (universal statement) |
|---|---|
| CR | For any valid scene, `renderScene` output has exactly 23,040 entries, each 0 to 3. |
| CR | For any scene, `renderScene` gives the same framebuffer in Node, Chromium, and WebKit. |
| GS | For any valid recipe, seed, and button sequence, two runs give identical `hashGameState` on every frame. |
| GS | For any button sequence, a replay from a snapshot reaches the same hash as a replay from frame 0. |
| GS | For any valid recipe and any op list, `applyOps` returns a valid recipe or a rejection with the input unchanged. Never a partial state. |
| GS | For any valid recipe, the game boots and runs 600 frames without throwing. |
| GS | Every template in `templates/` validates and boots. |
| CF | For any valid cartridge c, `decode(encode(c))` equals c. |
| CF | For any valid cartridge, the id is the same after a round trip and under a different compression level. |
| CF | For any byte string, `decodeCartridge` returns a valid cartridge or a rejection, and never throws. |
| CF | For any cartridge `applyOps` accepts, `decodeCartridge(encodeCartridge(c))` succeeds. `arbCartridge` must reach near-cap sizes for this to mean anything. |
| CF | For any cartridge `applyOps` accepts, `encodedSize` gives the same number in Node, Chromium, and WebKit (runs in the cross-engine layer). |
| CF | A cartridge published before a schema or format bump still opens by its old id after the bump. |
| CF | For any remix of a valid cartridge, lineage has the parent's id, the parent's root, and generation plus 1. |
| AI | For any model reply text (including malformed text), the pipeline returns valid ops that `applyOps` accepts, or a refusal. Never a partial state. |
| AI | For every preset wish and every template, the preset ops are accepted by `applyOps`. |
| CS | For any input image and options, `photoToSprite` returns exactly the target size with indices 0 to 3 only. |
| LC | For any turn log, both sides replaying it from the same seed reach the same state hash. |
| LC | For any trade, either both sides apply their ops or neither does. |

## 18. Dev-time architecture: how Kiro plugs in
This section shows how steering, specs, hooks, custom agents, and the MCP server fit around the same packages the app ships, so Kiro's work is checked by our own tools.

The Dev Kit (D-115) adds one more check. `tools/retrogenie-mcp` runs each developer code cartridge in an isolated child process, so a hung or crashing cartridge is killed on timeout and the MCP server keeps running. The RetroGenie Dev Kit Power in `powers/` (D-116) gives Kiro the instructions for these tools. Neither the child process nor the Power is part of the phone app.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph kiroSteer["Steering in .kiro/steering"]
        kiroAlways["Always: product, tech, console spec, logging"]
        kiroMatch["File match: genie rules, art, templates, specs"]
    end
    subgraph kiroSpecs["Specs in .kiro/specs"]
        kiroReq["requirements.md"]
        kiroDes["design.md with properties"]
        kiroTasks["tasks.md"]
    end
    kiroAgent["Kiro and custom agents"]
    subgraph kiroChecks["Checks"]
        kiroHooks["Hooks: property tests, boot, assets, spec sync"]
        kiroMcp["retrogenie-mcp over stdio"]
    end
    kiroPkgs["packages and apps"]
    kiroTpl["templates and assets"]
    kiroPrompt["Genie prompt build step"]
    kiroLog[("docs/kiro: BUILD_LOG, WRITEUP")]

    kiroAlways --> kiroAgent
    kiroMatch --> kiroAgent
    kiroReq --> kiroDes
    kiroDes --> kiroTasks
    kiroTasks --> kiroAgent
    kiroAgent -->|"writes code"| kiroPkgs
    kiroAgent -->|"writes data"| kiroTpl
    kiroPkgs -.->|"on save"| kiroHooks
    kiroTpl -.->|"on save"| kiroHooks
    kiroHooks -->|"failures"| kiroAgent
    kiroAgent -->|"tool calls"| kiroMcp
    kiroMcp -->|"imports"| kiroPkgs
    kiroMcp -->|"errors and rendered frames"| kiroAgent
    kiroAlways -->|"console-spec.md body"| kiroPrompt
    kiroMatch -->|"ai-edit-rules.md body"| kiroPrompt
    kiroPrompt -->|"system prompt for packages/genie"| kiroPkgs
    kiroAgent -->|"logs Kiro moments"| kiroLog
```

| Piece | Role |
|---|---|
| Steering | Always-included files keep the limits and conventions in every session. `console-spec.md` and `ai-edit-rules.md` also become the genie's system prompt through the build step in section 10. |
| Specs | Seven specs in dependency order (spec-conventions.md). Each design lists its correctness properties; each property becomes a task and a test. |
| MCP server | `tools/retrogenie-mcp`, stdio transport. Tools: `validate_cartridge`, `boot_cartridge` (runs N headless frames through `engines`), `render_frame` (returns a PNG of frame N), `render_preview` (PNG and ASCII, one character per shade), `scaffold_cartridge`, `verify_cartridge`, `list_console_assets`, `open_playable_preview` (Dev Kit, D-115). Tool input schemas are JSON Schema generated from the same Zod types. |
| Custom agents (planned) | Template Smith (write, validate, boot, render, fix loop), Cartridge Doctor (reads failures, proposes fixes), Sprite Smith (assets and art rules only), Spec Reviewer (checks specs against console limits). |
| Hooks (planned) | Property tests on schema save; template boot test on save in `templates/`; asset validation on save in `assets/`; console-spec sync check (constants in `packages/console` and vocabulary in `packages/schema` must match `console-spec.md`). Logging hooks exist today. |

**Single sources of truth.**
- Zod types in `packages/schema`, `packages/genie`, and `packages/link` generate the JSON Schema used for LLM structured output and for MCP tool inputs.
- Hardware constants live in `packages/console`. The sync hook compares them, and the vocabulary in `packages/schema`, with `console-spec.md`.
- The genie prompt is built from the steering bodies, never copied by hand.

## 19. Versioning and compatibility
This section decides what is versioned and what each version change requires.

| Version | Where | Rule |
|---|---|---|
| `schemaVersion` | In the recipe | Bumped when the recipe shape changes. A forward migration from the previous version is required in the same change. Newer versions are rejected with "update the app". |
| `formatVersion` | In the envelope | Bumped when the envelope or compression changes. Old versions decode through the envelope migration chain. Newer versions are rejected with "update the app". |
| `engineVersion` | In the recipe (decided, D-36) | Pins engine behavior. An engine keeps every old behavior selectable by version, so an old cartridge plays the same forever. A behavior change gets a new version and new golden hashes; old golden hashes must still pass. A version newer than the app has is rejected with "update the app". |
| Cartridge id | Derived from the stored bytes | Never changes when a cartridge is migrated in memory, so old share links and lineage keep working (section 11). |
| Protocol version | In every Link message | Must match exactly. Mismatch blocks the session with "update needed". |
| App build and catalog hash | `/api/version` and the genie request | The API can reject a genie request from a build it cannot serve, with an update message. |

**App update policy (decided, D-37):** updates install in the background and apply only outside play, on the next cold start, or when the player taps "Update". The app checks for updates before the Link lobby.

## 20. Capacity, performance, and cost
This section gives back-of-envelope numbers. Budgets are targets for the specs to confirm; platform numbers are cited.

### Expected scale
Hackathon scale: the team, judges, and friends. Plan for hundreds of players per day, tens of published cartridges per day, and a few Link rooms at once. The design must stay correct beyond that, but cost and limits are sized for this.

### Budgets
| Item | Budget |
|---|---|
| `stepGame` plus `renderGame` per frame on a mid-range phone | 4 ms |
| Input to pixels | at most 1 frame of added latency |
| Initial JS (gzip) | 250 KB |
| Genie median latency | 4 s; timeout 15 s |
| Cartridge envelope | 64 KB (decided, D-12) |
| Decompressed cartridge | 512 KB |
| Wish length | 280 characters |
| Undo depth | 50 |
| Link message | 16 KB; host `hello` up to 96 KB |

### Cloudflare limits that matter
| Limit | Free plan | Paid plan | Source | Impact |
|---|---|---|---|---|
| Worker requests | 100,000 per day | 10 million per month included | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [pricing](https://developers.cloudflare.com/workers/platform/pricing/) | Enough at hackathon scale. Static asset requests are free and unlimited. |
| Worker CPU time per request | 10 ms | 30 s default, up to 5 min | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) | Waiting on the LLM does not count. Decoding and validating a large cartridge might pass 10 ms; measure it (D-35). |
| Worker size | 64 MiB uncompressed | 64 MiB | same | Not a concern. |
| Worker startup | 1 s | 1 s | same | Do not build large schemas in global scope; build JSON Schema at build time. |
| KV writes to different keys | 1,000 per day | 1 million per month included | [KV limits](https://developers.cloudflare.com/kv/platform/limits/), [KV pricing](https://developers.cloudflare.com/kv/platform/pricing/) | Hard ceiling of 1,000 publishes per day on the free plan. |
| KV reads | 100,000 per day | 10 million per month included | same | Fine; phones also cache cartridges. |
| KV value size | 25 MiB | 25 MiB | [KV limits](https://developers.cloudflare.com/kv/platform/limits/) | 64 KB cap is far below it. |
| Durable Objects | SQLite-backed only on Free; 100,000 requests per day | 1 million requests per month included | [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/), [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) | Use SQLite-backed classes. Incoming WebSocket messages bill at 20 to 1 on Paid. |
| Paid plan minimum | n/a | 5 USD per month | [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) | The plan choice is D-35. |

### LLM cost
Cost per model wish = (input tokens × input price + output tokens × output price) × (1 + average retries). Input is roughly the system prompt (the two steering bodies) plus recipe structure plus catalog metadata, estimated at 5,000 tokens (budget, measure once the prompt exists). Output is at most 500 tokens. With a daily cap `C` and cost per wish `w`, the most model wishes per day is `C / w`; past that, presets only. Prices depend on D-07.

## 21. Failure modes and degradation
This section says, for each failure, what the player sees, what stays unchanged, and how it recovers. Player copy follows haunted-voice.md.

| Failure | What the player sees | What stays unchanged | Recovery |
|---|---|---|---|
| LLM timeout or outage | "The genie is napping. Try a quick wish below!" with preset chips | Recipe | Retry later; presets work |
| Invalid ops after retries | Genie says it could not grant that wish and offers a nearby one | Recipe | Rephrase or pick a preset |
| Rate limited | "The genie needs a breather. Try again in a moment." | Recipe | `retryAfter` countdown |
| Daily cost cap reached | Presets-only mode, chip row highlighted | Recipe | Next UTC day |
| Offline | "The spirits lost the signal. Try again?" on network actions only | Everything local | Automatic when online; queued publishes send |
| KV miss right after publish | Friend sees "Summoning..." | Friend's shelf | Client retries for about 70 s, then offers retry |
| Bad or oversized share link | "This cartridge is cursed. Ask your friend to share it again." | Shelf and current game | New link |
| Cartridge from a newer version | "This cartridge is from the future. Update the app to play it." | Shelf | App update |
| Relay disconnect | "Reconnecting the cable..." | Battle state and log | Rejoin within 60 s, replay log; else battle ends with no result |
| Desync | "The cable got tangled." | Both shelves | Replay from log; if still different, end and save a bug replay |
| Version mismatch | "One of you needs to update." | Everything | Update, then reconnect |
| Host declines the guest | "Your friend is busy right now." | Everything | Ask again with a new room |
| Battle cartridge bad or different | "The cable sparked. Try another battle cartridge." | Everything | Host picks another cartridge |
| Link opened in a chat app's browser, or in Safari instead of the installed app | Cartridge plays there; an "Open in your browser" or "Add to your shelf" hint | Installed app's shelf | Spec UI defines the hand-over (section 23) |
| An edit would make the cartridge too big | "Your cartridge is full. Remove something first." | Recipe | Remove levels, entities, or sprites |
| Camera denied | Camera screen offers "Pick a photo" | Recipe | File input |
| Speech unsupported | Mic button hidden; text box shown | n/a | Typing |
| Audio locked on iOS | "Tap to start" screen | n/a | One tap |
| Storage eviction | Shelf is empty on next visit | Published cartridges in KV | Re-open shared links; install hint; ask for persistent storage |
| Template fails validation | Build fails; never reaches players | Released app | Fix the template |

## 22. Spec and decision map
This section maps each component to its owning spec and the decisions it depends on, with the option this design assumes.

| Component | Owning spec | Decisions it depends on (assumed option) |
|---|---|---|
| `packages/console` | CR | D-08 (40 per screen, 10 per line), D-09, D-10 (2 pulse, wave, noise), D-13 (fixed-point), D-24 (shared services here) |
| `packages/schema` | GS | D-03 (Zod 4), D-11 (minimal if), D-15 (restricted ops) amended by D-76 (`compose`), D-23 (catalog argument), D-72, D-77 (proposed limits) |
| `packages/engines` | GS | D-13, D-24, D-72 (one Arcade engine); D-36 narrowed, version pinning deferred |
| `templates/` (four seed recipes) | GS | D-16 (Graveyard Green default), D-23, D-58 narrowed by D-72 |
| `packages/cartridge` | CF | D-12 (64 KB), D-25 (JCS and SHA-256 ids), D-26 (deflate-raw), D-27 (fragment links) |
| Cartridge routes in `apps/api` | CF | D-05 (KV), D-29 (publish rules), D-30 (lifetime and deletion, decided) |
| `packages/genie` | AI | D-07, D-76 (the `compose` op and its reply size, GS design O-1), D-15, D-34 (deferred: text filter), D-38 (Web Speech only); the release prompt build also needs every proposed marker in `console-spec.md` and `ai-edit-rules.md` resolved (section 23, row 18) |
| Genie route in `apps/api` | AI | D-07, D-31 (budget guard), D-35 (Free plan, decided) |
| `packages/camera` | CS | D-09 |
| `packages/link` | LC, **deferred (D-73)** | D-06 (relay), D-18 (name, decided), D-32 (room rules), D-33 (relay only) |
| Relay in `apps/api` | LC, **deferred (D-73)** | D-06, D-32, D-33 |
| `apps/web` | UI | D-27 and D-45 (share by short link and a QR of the link, D-73), D-02 (Vite, React), D-16, D-17 (small shell spec, decided), D-22 (main thread), D-37 (update policy) |
| Deployment and router in `apps/api` | not owned yet (section 23) | D-04 (Cloudflare), D-21 (one Worker), D-28 (no accounts), D-35 |
| `tools/retrogenie-mcp` | none yet; built after CR and GS | D-20 (folder name) |

## 23. Open questions and risks
This section lists what is unresolved, each with a next step and a decision or owning spec.

| # | Question or risk | Next step | Where |
|---|---|---|---|
| 1 | Battle content is undefined. The mockups show Attack, Magic, Item, Run, and HP, but the vocabulary has only `turn_start` and generic actions. What is a fighter, and what battle actions exist? | **Closed (D-55).** Battle is engine data (two fighters, moves as lists of existing actions) with no new vocabulary. Details in the GS design. | GS, LC |
| 2 | Trade needs an item model. The vocabulary has the `item` entity kind and the `has_item` condition, but no inventory or "give item" action. | **Closed (D-57).** Touching an `item` or `key` adds its definition id to a fixed-size inventory; no new action. | GS, LC |
| 3 | Camera portrait size (battle screens, labels) is not in console-spec.md and uses tile bank space. | Spec CS proposes a size; if it is a new limit, update console-spec.md | CS, CR |
| 4 | This design follows art-style.md and stretches contrast before downscaling. A second stretch on the final 16 × 16 image might read better. | Spec CS compares both on real selfies and updates art-style.md if the order changes | CS |
| 5 | The 8 × 8 font's character set is undefined. It limits what titles and names can contain and how the filter works. | **Closed (D-42).** The glyph set is printable ASCII plus a fallback; the schema limits text to `GLYPHS`. | CR, GS |
| 6 | No spec owns the `apps/api` shell: router, guards, headers, deploy config, budget object. | Add it to the D-17 decision (shell spec) or to spec CF | D-17 |
| 7 | Does `switch_template` keep camera sprites and the label? | Spec AI decides carry-over rules | AI |
| 8 | ai-edit-rules.md allows the genie to ask one question, but the response has no question field. | Spec AI: a question is a `say` with empty ops and no refusal | AI |
| 9 | Kid-safety text filter: word list or a moderation service. | Deferred for the hackathon (D-34) | D-34 |
| 10 | Free plan CPU limit may be too low for server-side validation. | Measure decode and validate on a 64 KB cartridge in a Worker | D-35 |
| 11 | Published cartridge lifetime, especially with selfie sprites. | Human decides D-30 | D-30 |
| 12 | `deflate-raw` stream support on target phones. | Check iOS and Android versions | D-26 |
| 13 | iOS facts marked verify in section 14 (speech, wake lock, camera in installed PWAs, storage eviction, vibration). | Test on a real iPhone in week 1 and record results | UI, D-17 |
| 14 | Link Cable over mobile networks: sockets drop when a phone locks or switches networks. | Reconnect within 60 s; test on two real phones early | LC |
| 15 | Trademark risk of the name "Link Cable" in the UI. | Decide D-18 before UI copy is final | D-18 |
| 16 | Risk: the genie prompt grows with the vocabulary and costs more per wish. | Measure tokens once the prompt build exists; trim the catalog metadata | AI |
| 17 | console-spec.md puts art and audio data beside the recipe in the cartridge, but camera sprites and trades must add assets through edit ops. Is the asset table part of the recipe type, or a sibling that `applyOps` also receives? | **Closed (D-56).** The asset table is part of the recipe; spec CF's envelope holds recipe, label, and lineage. | GS, CF |
| 18 | console-spec.md has 5 `(proposed)` markers with no decision ID: the layer order, the 256-tile bank, the 256 × 256 level size, the keyboard map, and "Select is free for game use". tech-conventions.md says proposed choices are tracked by ID. The genie's release prompt build fails until every marker in console-spec.md and ai-edit-rules.md is resolved, so these block spec AI from shipping. | Give each one an owner (CR: layers, tile bank, keyboard, Select; GS: level size) or a decision row, and settle them before spec AI ships | CR, GS, AI |
| 19 | On iPhone, a tapped share link opens in Safari or a chat app's browser, not the installed app, and storage is separate (verify). A cartridge opened there does not land on the installed app's shelf. | Spec UI designs the hand-over, for example "Add to shelf" through a fragment link or a file | UI |

## 24. Glossary
| Term | Meaning |
|---|---|
| applyOps | The one function that applies edit ops to a recipe and validates the result, or rejects with the recipe unchanged. |
| Art slot, audio slot | A named place in the recipe that points to an asset by id. |
| Asset | Tile data (2bpp shade indices) or sound data stored in a cartridge. |
| Budget | A target number this design proposes, confirmed by the owning spec. |
| Budget Durable Object | The single counter that enforces the daily LLM cost cap. |
| Cartridge | The saved unit: recipe, assets, label, lineage, in a versioned envelope. |
| Cartridge id | First 16 bytes of SHA-256 over the cartridge's stored canonical JSON, as base64url. Migrating in memory does not change it. |
| Degraded mode | Presets-only genie, used offline, when the genie is resting, or when the model fails. |
| Desync | The two phones' state hashes differ after the same turn. |
| Edit op | One change to a recipe (`set`, `add`, `remove`, `switch_template`, `compose`), D-15 and D-76. |
| Engine | One of the 4 world types that run a recipe. |
| Envelope | Magic bytes, format version, flags, and the compressed canonical JSON. |
| Fighter | The data a player brings into a Link Cable battle (definition open, section 23). |
| Fragment link | A link that carries the whole cartridge after `#c=`, so no server read is needed (D-27). |
| Framebuffer | 160 × 144 shade indices produced by `renderGame`. |
| Genie response | `{ level, ops, say, refusal }`. |
| Host, guest | The phone that created the Link room, and the phone that joined it. |
| Input mask | The 8 button bits sampled once per frame. |
| Input log | The input mask of every frame in a run. |
| Lineage | Parent id, root id, and generation of a remix. Informational only. |
| Link Cable | The two-phone battle and trade feature. In-app name decided (D-18). |
| Palette | 4 colors for the 4 shade indices, applied at blit time. |
| Power level | Genie level 1 (edit), 2 (bend the closest template), or 3 (compose). |
| Preset wish | A fixed wish matched on the device that produces known ops without the model. |
| Publish | Upload a cartridge to KV and get a short link. |
| Recipe | The game as data: engine, player, entities, rules, win and lose, levels, slots, skin. |
| Relay | The Room Durable Object that forwards Link messages and keeps the turn log. |
| Replay file | Cartridge id, engine version, seed, input log, and checkpoint hashes. |
| Room, room code | One Link session and the 6-character code to join it. |
| Shade index | 0 (lightest) to 3 (darkest). |
| Share link | The short link `/c/<id>`. The QR code encodes it. |
| Shelf | The cartridges saved on this phone, in IndexedDB. |
| Skin | Palette plus label style. |
| State hash | `hashGameState` in `engines`: a fixed-order serialization of game state, hashed with console's `hashWords`. |
| Step | One 1/60 s simulation update: `stepGame(state, buttons)`. |
| Template, template catalog | A starter recipe in `templates/`; the validated list of all templates passed into functions that need it. |
| Trade | A two-phase Link exchange that applies edit ops on both phones or on neither. |
| Turn log | The ordered list of turn actions in a Link room. |
