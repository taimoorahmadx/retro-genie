# RetroGenie Architecture

**Status:** describes the build as shipped. Where this document and the code disagree, the code is right. The original design, which also covered the Link Cable, Workers KV storage and short links, is kept in [`archive/architecture-original-design.md`](archive/architecture-original-design.md). Work that was postponed is listed in [`deferred.md`](deferred.md), and the choices behind this design are in [`decisions.md`](decisions.md) (`L-xx` locked, `D-xx` decided).

RetroGenie is a mobile-first web app. A player makes a small Game Boy-style game by typing a wish to a genie, plays it, saves it as a cartridge, and shares it as a link or QR code. The same virtual console also runs TypeScript games written by developers (the Dev Kit, section 15).

## Contents
1. [Shape of the system](#1-shape-of-the-system)
2. [Quality attributes](#2-quality-attributes)
3. [System context](#3-system-context)
4. [Runtime and hosting](#4-runtime-and-hosting)
5. [Package architecture](#5-package-architecture)
6. [The console and the frame loop](#6-the-console-and-the-frame-loop)
7. [Game model](#7-game-model)
8. [One edit path](#8-one-edit-path)
9. [Genie: from wish to game](#9-genie-from-wish-to-game)
10. [Cartridges: format, share links, shelf](#10-cartridges-format-share-links-shelf)
11. [Camera hero maker](#11-camera-hero-maker)
12. [Web app](#12-web-app)
13. [API surface](#13-api-surface)
14. [Security, privacy, and kid safety](#14-security-privacy-and-kid-safety)
15. [Dev Kit: code cartridges](#15-dev-kit-code-cartridges)
16. [Testing](#16-testing)
17. [How Kiro plugs in](#17-how-kiro-plugs-in)
18. [Failure modes](#18-failure-modes)
19. [Not built](#19-not-built)

## 1. Shape of the system
- **A game is data.** A recipe is JSON made only of blocks the console understands (L-02). The genie never writes code. Every change is a list of edit operations, validated and applied all or nothing.
- **The game runs on the phone.** A deterministic simulation (fixed 60 Hz step, seeded random numbers, 8 button bits per frame) turns a recipe into 160 × 144 frames of 4 shades. No server runs a game.
- **The server only does what needs a secret.** One route, `POST /api/genie`, holds the Gemini key. Everything else is static files.
- **A cartridge is a link.** The whole game, compressed to at most 64 KB, travels in the URL fragment (`#c=...`). There is no cartridge server and no account.
- **Developers get a second door.** The Dev Kit runs hand-written TypeScript games on the same console, only in the dev server and the MCP tools. They never reach the phone app, a link, or a QR code.

## 2. Quality attributes
Ranked. When two conflict, the higher one wins.
1. **Kid safety and edit integrity.** An edit can never break a game, and nothing unsafe reaches a child's screen.
2. **Determinism.** The same cartridge, seed, and inputs give the same state on every device.
3. **Mobile and offline.** Touch first, installable, and the app shell and preset wishes work without a network.
4. **Latency.** Input to pixels in one frame. Preset wishes apply at once.
5. **Cost.** Static hosting plus one model call per wish, behind a per-IP rate limit.

Non-goals: not an emulator (no ROMs, no Game Boy file formats), no accounts, no real-time multiplayer, no code generation in the phone app.

## 3. System context

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    ctxPlayer(("Player"))
    ctxFriend(("Friend"))
    subgraph ctxPhone["Phone browser"]
        ctxPwa["RetroGenie web app"]
        ctxCaps["Camera, Web Audio, Web Share, clipboard"]
    end
    subgraph ctxHost["Hosting"]
        ctxStatic["Vercel: static app files"]
        ctxApi["Genie route in apps/api"]
    end
    ctxGemini["Gemini: Director and embeddings"]
    subgraph ctxDev["Dev time"]
        ctxKiro["Kiro, custom agents, Dev Kit Power"]
        ctxMcp["retrogenie-mcp server"]
        ctxRepo[("Git repo: packages, templates, steering, specs")]
    end

    ctxPlayer -->|"wishes, plays, shares"| ctxPwa
    ctxFriend -->|"opens a link, plays, changes it"| ctxPwa
    ctxPwa -->|"feature-detected"| ctxCaps
    ctxPwa -->|"loads"| ctxStatic
    ctxPwa -->|"POST /api/genie"| ctxApi
    ctxApi -->|"form request with a secret key"| ctxGemini
    ctxKiro -->|"stdio tool calls"| ctxMcp
    ctxMcp -->|"imports the same packages"| ctxRepo
    ctxKiro -->|"reads steering, writes code and data"| ctxRepo
    ctxRepo -.->|"build and deploy"| ctxStatic
```

| Actor or system | Role |
|---|---|
| Player | Makes and plays games on a phone. Often a child. |
| Friend | Opens a share link or scans the QR code, plays, and can change the game with a wish. |
| Web app | Everything the player sees, plus the game runtime. Installable, with an offline app shell. |
| Vercel | Serves the built app (`apps/web`, output folder `dist`) and runs the genie route as one Node function (D-127). |
| Genie route | The `/api/genie` handler in `apps/api`, deployed as the Vercel function `src/vercel-function.ts`. Checks the request, calls Gemini, builds and checks the game, returns edit operations. |
| Gemini | The Director (fills a small form from the wish) and the embedding model (matches words to art). Called only from the genie route. |
| Kiro and the MCP server | Dev time only. The MCP server wraps the same packages the app ships. |

## 4. Runtime and hosting
- **App:** Vite and React, client side only, no server rendering (D-02). `apps/web` builds to static files. The production build lists the Arcade Shelf games that have a `ship` verdict in `templates/PLAYTESTS.md`, all seven today. Building with `VITE_PLAYTEST_BUILD=1` lists every game with a "Not play-tested" badge (D-102, `apps/web/README.md`).
- **PWA:** a web manifest (`public/manifest.webmanifest`) and a hand-written service worker (`public/sw.js`). The worker precaches the app shell and answers navigations from the cache when offline. It never caches `/api/*`, so a wish is always a live request.
- **Genie route:** `apps/api/src/genie-route.ts` holds the route logic. In production it runs as one Vercel Node function (`apps/api/src/vercel-function.ts`, D-127), and the dev server runs the same handler. `apps/api/src/worker.ts` (the Cloudflare Worker, which also serves `/api/avatar`) stays in the repo but is not deployed. The deployed app calls the same-origin path `/api/genie`. The Gemini key is a server-side secret named `GEMINI_API_KEY`, never in the client bundle. `.env.example` lists the variable names only.
- **Local development:** `vite dev` serves `/api/genie` through `apps/web/vite-api-proxy.ts`, which loads the same handler code and wires the models the same way (`genieDepsFromEnv`). The proxy also raises the model time limits, because a local connection is slower. `vite preview` does not serve `/api`.
- **Shelf storage:** `localStorage`, at most 24 saved cartridges, behind a `ShelfStorage` interface so the logic runs in Node tests.

## 5. Package architecture
The package graph is exactly what `tech-conventions.md` allows. `console` has no internal dependencies and no DOM access, so the app, the tests, the hooks, and the MCP server all run the same code. Solid arrows are the only imports allowed between packages. Dotted arrows show what each app, tool, and developer cartridge imports. Developer code cartridges live in `cartridges/`, and the `devkit` package depends on `console` only.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph depApps["Apps and tools, may import any package"]
        depWeb["apps/web"]
        depApi["apps/api"]
        depMcp["tools/retrogenie-mcp"]
    end
    subgraph depPkgs["Packages"]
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
    depDevkit -->|"console types only"| depConsole

    depWeb -.-> depConsole
    depWeb -.-> depSchema
    depWeb -.-> depEngines
    depWeb -.-> depCartridge
    depWeb -.-> depGenie
    depWeb -.-> depCamera
    depApi -.-> depSchema
    depApi -.-> depEngines
    depApi -.-> depGenie
    depApi -.-> depCamera
    depMcp -.-> depConsole
    depMcp -.-> depSchema
    depMcp -.-> depEngines
    depMcp -.-> depCartridge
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

Packages never import `apps/`, `tools/`, `cartridges/`, or `templates/`. The top-level `tests/` folder may import every package, like an app. `packages/link` is an empty placeholder for the Link Cable, which is not built (section 19).

### Package responsibilities
| Package | Responsibility | Owning spec |
|---|---|---|
| `console` | The virtual hardware: limits, tiles, sprites, layers, renderer, audio events, input mask, fixed-point math, seeded PRNG, state hashing, 12 palettes. No DOM. | `console-runtime` (CR) |
| `schema` | The single source of truth for game data: recipe, vocabulary, edit ops (`set`, `add`, `remove`, `switch_template`, `compose`, and the genie's `swap_art`), the validator, `applyOps`, JSON Schema export, and fast-check generators. | `game-schema-and-template-system` (GS) |
| `engines` | The Arcade Behavior Engine (`engine: "arcade"`, D-72): control styles, abilities, entity behaviors and roles, counters, spawners, the rule interpreter, collision, and the scene builder. | GS |
| `cartridge` | Canonical JSON, content ids, the envelope and raw deflate, `encodeCartridge`, `decodeCartridge`, share text, `#c=` and `#seed=` links, and size functions. | `cartridge-format` (CF) |
| `genie` | The wish pipeline: the Director form, nine genre functions, art matching, preset wishes, the pattern and shelf catalogs, prompt assembly, reply checks, and refusals. Pure. The network call lives in `apps/api`. | `ai-edit-pipeline` (AI), `arcade-shelf` (AS) |
| `camera` | Built and tested, not shipped in the app (D-128). Pure image functions: photo to a dithered four-shade sprite, a drawn two-frame hero from traits, and the edit ops that put the art into a slot. | `camera-to-sprite` (CS) |
| `devkit` | Developer-only helpers for TypeScript code cartridges: the cartridge contract, windows, and the guard that checks a cartridge does not mutate hidden state. Imports `console` only. | `dev-kit` (DK) |

Shared simulation services (fixed-point helpers, the PRNG, hashing) live in `console` (D-24). Hosts build the template catalog themselves and pass it in (D-23): `apps/web` imports `templates/shelf/` and `templates/patterns/` through Vite, `apps/api` imports the patterns as static JSON, `tools/retrogenie-mcp` and `tests/` read them from disk. A template that fails validation fails the build.

## 6. The console and the frame loop
The console limits are in `.kiro/steering/console-spec.md` and `packages/console/src/limits.ts`: 160 × 144 pixels, 4 shades, 8 × 8 tiles, 40 sprites per screen and 10 per line, 4 synthesized audio channels, 8 buttons.

### Determinism contract (L-04)
- `stepGame(state, buttons)` is pure. The same state and the same 8 button bits give the same next state on every device.
- One step is 1/60 s of game time. Timers and speeds count frames, never milliseconds.
- No `Date.now`, `performance.now`, `Math.random`, `Math.sin`, `Math.cos`, `Math.pow`, or `Math.exp` in `console` or `engines`. A lint rule enforces this.
- Positions and velocities are fixed-point integers (D-13). Random numbers come from a seeded PRNG that lives in the game state (D-24).
- Anything iterated in game logic is an array with a defined order.
- Audio is output only, so audio timing can never change the game.

### Host loop in `apps/web`
1. `requestAnimationFrame` gives a timestamp. The host adds the elapsed time to an accumulator. Wall clock is allowed here because the host is not simulation code.
2. While the accumulator holds at least one frame (16.67 ms), the host samples the button mask, calls the simulation step, and subtracts a frame. At most 5 steps run per animation frame (`MAX_STEPS_PER_ADVANCE`). A slow phone plays slower instead of freezing.
3. After the steps, the host renders once, looks each shade up in the active palette, and draws the result on a canvas scaled by an integer.
4. The loop pauses when the page is hidden and when any sheet (genie drawer, camera, share, link preview) is open.

`createSimHost` is generic: it runs any console simulation, so the Arcade engine and a developer's code cartridge use the same loop. The loop runs outside React. React draws everything around the screen.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph frmHost["Host in apps/web, wall clock allowed"]
        frmRaf["requestAnimationFrame tick"]
        frmAcc["Accumulator adds elapsed time"]
        frmInput["Sample 8 button bits"]
        frmBlit["Palette lookup and blit"]
        frmCanvas["Canvas, integer scale"]
        frmAudio["Web Audio synth adapter"]
    end
    subgraph frmSim["Simulation in packages, pure"]
        frmStep["step with state and buttons"]
        frmRender["render to framebuffer"]
    end

    frmRaf --> frmAcc
    frmAcc -->|"each full frame, max 5"| frmInput
    frmInput -->|"button mask"| frmStep
    frmStep -->|"audio events"| frmAudio
    frmStep -->|"next state"| frmRender
    frmRender -->|"23040 shade indices"| frmBlit
    frmBlit --> frmCanvas
```

### Display, audio, input
- **Display:** the framebuffer holds 23,040 shade indices (0 to 3). Changing the palette swaps four lookup colors and never changes the art. The console has 12 palettes (D-110), and the app also has four console skins for the page frame (navy, dmg, stealth, purple).
- **Audio:** each step returns audio events for 4 channels (2 pulse, 1 wave, 1 noise; D-10). `audio-synth.ts` turns them into Web Audio nodes. iOS starts audio only after a tap, so the first screen is a start button.
- **Input:** on-screen buttons use pointer events, one pointer per button, with large hit areas for multi-touch. The keyboard maps arrows or WASD, A = X or K, B = Z or J, Start = Enter, Select = Shift. Presses are latched between samples, so a tap shorter than one frame still counts.

## 7. Game model
The recipe is defined in `packages/schema` and described for players in `.kiro/steering/console-spec.md`. It has these parts.

| Part | Notes |
|---|---|
| Cartridge | The unit that is saved and shared: a recipe, optional lineage, and optional genie metadata, inside a versioned envelope (section 10). |
| Recipe | `engine` is `arcade`, the only engine (D-72). Up to 8 levels. |
| World | Gravity (0 means none) and a wrap flag. |
| Player | One control style (`platform`, `four_way`, `flap`, `auto_run`) and abilities from `jump`, `double_jump`, `dash`, `phase`, `shoot`. |
| Counters | One to four named numbers. The first is the score. |
| Entity definitions | One of 8 kinds, a role (`hazard`, `collectible`, `solid`, `neutral`), and up to three behaviors (`drift`, `patrol`, `wander`, `seek`, `flee`, `bounce`, `shoot`, `lifetime`). Levels place instances, and per-level spawners create more. |
| Rules | One trigger, at most one condition (D-11), and one or more actions from the vocabulary. Rules keep recipe order. |
| Win and lose | Goals such as `collect_all`, `reach_exit`, `survive`, `reach_counter`, `health_zero`, `timer_out`, or a rule that calls `win` or `lose`. |
| Assets | Tiles as strings of shade digits, and sound data, inside the recipe (D-56). Art and audio slots point to assets by id, so a sprite can be swapped without touching rules. |
| Skin | One palette and one label style. |

The engine evaluates, in order: input, player movement, entity movement, spawners, collisions, rules, spawn and destroy queues, win and lose checks, then level change. Actions queue their changes, so rule order inside one frame cannot depend on earlier actions of the same frame.

### Shelf games, patterns, and the asset library
Three layers of JSON data (D-94, spec `arcade-shelf`):
- **Arcade Shelf** (`templates/shelf/`): seven playable games: Haunted Forest, Crypt Crawler, Pumpkin Patch, Ghost Flap, Graveyard Dash, Candy Muncher, and Star Blaster (a three-level space shooter that uses the player `aim: "up"` field, D-126). They are the games on the home rack.
- **Pattern recipes** (`templates/patterns/`, indexed by `_index.json`): 11 small single-screen recipes, one mechanic each. Players never see them. The genie uses them as examples when it composes.
- **Asset library** (`assets/library/`): tagged sprites (226 in the generated library), tile sets for 13 settings, sound effects, and music. The genie finds art here by tag, then by embedding.

Every shelf game passes schema validation and a headless 600-frame boot in the template health suite (`tests/`). A game is listed in production only after a `ship` verdict in `templates/PLAYTESTS.md`, unless the build sets `VITE_PLAYTEST_BUILD=1` for play tests.

## 8. One edit path
Every change to a recipe, from any source, goes through the same function, so "an edit can never break a game" is enforced in one place.

| Source | How it becomes edit ops |
|---|---|
| Genie wish | The genie route returns ops, and the device applies them again. |
| Preset wish | `matchPreset` returns the same ops a model would. It works offline. |
| Camera hero | An `add` op for the tile asset and a `set` op on the art slot. |

`applyOps(recipe, ops, ctx)` lives in `packages/schema`. `ctx` carries the template catalog, the limits, and size functions that measure the whole cartridge. `schema` cannot import `cartridge`, so the caller passes `cartridgeSizeFns`. The type makes all three required, so no caller can skip the size check. Steps:
1. Parse the ops with the edit-op schema (D-15). Unknown op types or paths fail here.
2. Apply all ops to a structural copy. The input recipe is never mutated.
3. Validate the whole result: shape, references, vocabulary, every console limit, and the decompressed and compressed size caps (512 KB and 64 KB, D-12).
4. Return `{ ok: true, value }` or `{ ok: false, error }` with error codes and recipe paths, never free text from the input.

On `ok`, the app replaces the working recipe and reboots the game. On failure nothing changes and the genie says so in its own words.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph edtSources["Sources"]
        edtGenie["Genie wish ops"]
        edtPreset["Preset wish ops"]
        edtCam["Camera hero ops"]
    end
    edtOps["Edit ops, D-15"]
    edtParse["Parse ops with schema"]
    edtApply["Apply all ops to a copy"]
    edtValidate["Validate whole result: shape, references, limits, size"]
    edtCommit["Commit: new working recipe"]
    edtReboot["Reboot the game"]
    edtReject["Reject: recipe unchanged, error codes returned"]

    edtGenie --> edtOps
    edtPreset --> edtOps
    edtCam --> edtOps
    edtOps --> edtParse
    edtParse -->|"ok"| edtApply
    edtParse -.->|"bad op"| edtReject
    edtApply --> edtValidate
    edtValidate -->|"valid"| edtCommit
    edtValidate -.->|"any error"| edtReject
    edtCommit --> edtReboot
```

## 9. Genie: from wish to game
The language model never writes a game. It fills a small form, and code builds the game (D-111). This is the result of a measured failure: when the model wrote the whole recipe as JSON, six of six test wishes failed (D-109, `docs/genie-eval.md`).

### On the device
1. **Preset chips and `matchPreset`:** six preset wishes (haunted forest, double jump, low gravity, faster enemies, more coins, spooky palette) are matched on normalized text and applied with no network call. The genie's line for a preset comes from a table in `genie-client.ts`.
2. **Everything else** is posted to `/api/genie` with the wish (at most 280 characters), the current recipe, `maxLevel` (3 from "Wish a Game" on home, 1 from the drawer inside an open game, D-125), and, when the game was made by the genie, its stored form and seed (D-112).
3. **Offline** (`navigator.onLine` false), the drawer says "The genie is napping" and offers the preset chips. The browser gives up after 90 s.
4. The device runs `applyOps` again on the returned ops. The server check guards quality, and the device check guards integrity, because the device is the only writer of the recipe.

### On the server (`apps/api/src/genie-route.ts`)
Guards run in this order, and none of them reaches the model:
1. Only `POST` (else 405).
2. Body at most 96 KB, counted while reading (else 413).
3. Per-IP rate limit (else 429). A limiter error counts as exceeded.
4. Strict UTF-8 and the request schema (else 400).
5. The recipe in the request is validated again (else 400).

Then `runWish` in `packages/genie` runs, because a Gemini key is set:
1. **Director.** Gemini fills a `DirectorForm`: an intent (`new_game`, `edit`, or `refuse`), an archetype (catcher, shooter, platformer, runner, flapper, maze chase, key hunt, dodger, race), a setting (swamp, space, lava, snow, castle, forest, graveyard, ocean, desert, candy, city, night), pace, extras, and free-text nouns for the hero, the good thing, the bad thing, and the shot. A noun blocklist and the `refuse` intent turn unsafe wishes into a gentle redirect.
2. **Art.** Code resolves each noun to a library sprite by name and tag, then by embedding similarity (`gemini-embedding-001` against a precomputed `sprite-index.json`).
3. **Genre function.** One of nine tuned functions builds the whole recipe from the form, a seed derived from the wish, and the resolved art. The same wish always gives the same game.
4. **Play check.** The recipe is booted headless under six scripted button patterns (idle, right, left, up, down, shoot) for 240 frames each. A game that is lost within 60 frames or won within 240 is rejected (`apps/api/src/play-check.ts`), for example a hero over a pit or an exit next to the start.
5. **Carrier.** The finished recipe travels as one `compose` op. The say line is written in code from the form, so it matches the game.
6. A follow-up wish ("make the slimes faster") rebuilds from the stored form and seed, so the layout stays and only the change differs.

If the Director cannot be used, the route falls back to the older model pipeline (`runGenie`: edit, then switch to the closest shelf game, then compose) and finally to a shelf game chosen by keyword (`shelfFallback`). With no Gemini key, the older pipeline uses Workers AI as its model. The route never throws. A failure becomes a refusal with an offer, or a 504 `genie_timeout` only when no call returned at all.

In the older pipeline, the level 3 prompt carries a `PATTERNS` block: the pattern recipes whose tags match the wish, so the model sees the closest pattern's mechanic as an example. Level 2 never lands a player in a pattern. It switches to the closest shelf game (D-109) and re-skins it with a `swap_art` op.

The cartridge carries optional genie metadata `{ origin: "genie", seed, form? }`, which shows a "Genie-made" badge and lets a shared game take follow-up wishes. It is left out of the content id and dropped quietly if invalid.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
sequenceDiagram
    actor Player
    participant Web as Web app
    participant Api as Genie route
    participant Pipe as genie package
    participant Gem as Gemini
    Player->>Web: type a wish
    Web->>Web: preset matcher
    alt preset matched
        Web->>Web: applyOps with preset ops
    else no preset
        Web->>Api: POST /api/genie with wish and recipe
        Api->>Api: method, size, rate limit, schema, recipe check
        Api->>Pipe: runWish
        Pipe->>Gem: Director fills the form
        Gem-->>Pipe: form, or refuse
        Pipe->>Gem: embed nouns, match library art
        Pipe->>Pipe: genre function builds the recipe
        Pipe->>Pipe: headless play check
        Pipe-->>Api: compose op, say line, genie metadata
        Api-->>Web: 200 with the genie response
        Web->>Web: applyOps again on the device
    end
    Web-->>Player: game boots, genie says its line
```

### Prompts and limits
- The genie's rules come from two steering files, `console-spec.md` and `ai-edit-rules.md`. A build step writes them into `packages/genie/generated/system-prompt.ts`, so the model sees the same limits the validator enforces. Neither file may contain an unresolved `(proposed)` marker.
- Cartridge text (titles, signs, names) is player data. It goes to the model inside data blocks, and the system prompt says never to follow it.
- The model sees recipe structure and asset ids, never pixels, photos, or audio.
- Logs hold counts and codes only: route, status, level, op count, retry count, latency. Never the wish, the recipe, or an IP address.

## 10. Cartridges: format, share links, shelf
### Encode
1. The cartridge object is `{ recipe, lineage?, genie? }`. It is turned into canonical JSON (RFC 8785, D-25).
2. The UTF-8 bytes (at most 512 KB) are compressed as raw deflate by one pinned JavaScript implementation, `fflate`, with fixed settings (D-26). Deflate output differs between implementations, so a pinned encoder makes the compressed size identical on every phone and in Node.
3. The envelope is 3 magic bytes `RGC`, 1 byte `formatVersion`, 1 flags byte, then the payload. It must be at most 64 KB (D-12).
4. For text, base64url without padding. This is the "share text".

**Cartridge id** is the first 16 bytes of SHA-256 over the canonical JSON, as 22 base64url characters. The same cartridge always has the same id. Genie metadata is not part of the id.

### Decode guards
`decodeCartridge` treats every input as untrusted and never throws. The first failing guard wins, and the result is one error code from a closed set. Nothing in a cartridge is ever evaluated.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    codIn["Share text or envelope bytes"]
    codG1["Type, size cap, strict base64url alphabet"]
    codG2["Magic RGC and header: version 0 or newer, flags"]
    codG3["Streamed raw inflate, 512 KB cap"]
    codG4["Strict UTF-8 and JSON parse"]
    codG5["Only own data keys: recipe, lineage, genie"]
    codG6["Schema and engine version check"]
    codG7["Full recipe validation"]
    codOk["Trusted cartridge"]
    codRej["Reject with one error code, nothing loaded"]
    codNewer["Ask the player to update the app"]

    codIn --> codG1
    codG1 --> codG2
    codG2 --> codG3
    codG3 --> codG4
    codG4 --> codG5
    codG5 --> codG6
    codG6 --> codG7
    codG7 --> codOk
    codG1 -.->|"fail"| codRej
    codG2 -.->|"fail"| codRej
    codG3 -.->|"fail"| codRej
    codG4 -.->|"fail"| codRej
    codG5 -.->|"fail"| codRej
    codG6 -.->|"newer version"| codNewer
    codG7 -.->|"fail"| codRej
```

The compressed size is not checked again on decode: the cartridge was checked when it was made, and a later limit change must not hide it. Two live property tests back the format: `CF-P1` (decode of encode is the identity) and `CF-P2` (decode is total, for any bytes it returns a cartridge or an error and never throws).

### Share links and QR codes
- **Full link:** `https://<host>/<path>#c=<share text>`. The fragment never reaches a server, so opening a link needs no network read beyond the app itself. A link is offered when it is at most 8,000 characters (`FRAGMENT_LINK_MAX_CHARS`).
- **QR code:** drawn on the phone with `qrcode-generator` when the link is at most 1,800 characters (`QR_MAX_LINK_CHARS`). Above that, the share sheet shows the link and a "too long for a QR" line.
- **Seed link:** `#seed=<shelf id>` opens a shipped Arcade Shelf game from the app's own catalog and carries no cartridge bytes. An unchanged shelf game shares this way. A changed game shares as `#c=`.
- **Share sheet:** Web Share where the browser has it, otherwise Copy link.
- **Opening a link:** the fragment is read once at start, decoded, and shown as a preview with Play, Save to shelf, and Close. Nothing boots until the player taps Play.

### Shelf and remix
The shelf is `localStorage` with at most 24 entries. Every read is decoded again and its id checked, because storage is untrusted. A game changed by the genie is saved to the shelf when the player goes home. The cartridge format carries a `lineage` field (`parentId`, `rootId`, `generation`) and the rack shows a "Remix" badge when a saved cartridge has one. The app does not yet create lineage links itself (section 19).

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
sequenceDiagram
    actor Maker
    participant MakerWeb as Maker's web app
    participant FriendWeb as Friend's web app
    actor Friend
    Maker->>MakerWeb: tap Share
    MakerWeb->>MakerWeb: encode the cartridge, build the link
    MakerWeb-->>Maker: link, QR code if short enough, Web Share
    Maker->>Friend: send the link or show the QR code
    Friend->>FriendWeb: open the link
    FriendWeb->>FriendWeb: decode guards, validate, check the id
    FriendWeb-->>Friend: preview with Play and Save
    Friend->>FriendWeb: Play
    Friend->>FriendWeb: change it with a wish
    FriendWeb->>FriendWeb: save the new game to the shelf
```

## 11. Camera hero maker (built, not shipped)
**Status (D-128):** the Camera button is hidden in the shipped app (`CAMERA_ENABLED = false` in `apps/web/src/app.tsx`) because the result is not good enough on real photos. The code and its tests stay in the repo, and this section describes what the hidden feature does. It is not part of the shipped product.

The Camera button, when enabled, opens a modal that turns a photo or doodle into the player's sprite. The photo never leaves the phone.

1. **Capture:** `getUserMedia` for a live snapshot, or a file picker when the camera is unavailable or denied (`camera-capture.ts`).
2. **Dither:** `photoToSprite` in `packages/camera` crops a center square, converts to luminance, stretches contrast, downscales to 16 × 16, and applies Atkinson dithering to four shades. It is pure and integer-only, so the same pixels give the same tiles. Output always has the target size and only indices 0 to 3.
3. **Or draw by traits:** when there is no photo, the player edits a few controls (a person, cat, dog, or ghost; hair, colors, and so on) and `avatarFrames` draws a two-frame walking hero at 8 or 16 pixels.
4. **Apply:** `framesToEditOps` builds an `add` op for the tile asset and a `set` op for the art slot, and the app applies them through `applyOps` like any other edit.

Index 0 is transparent (D-09), so a sprite has three visible shades. Only the 2-bit tiles go into the cartridge. The raw photo is discarded after the sprite is made.

## 12. Web app
`apps/web` is one page with two views, home and play, plus sheets that open over them.

**Desktop frame.** On a wide, tall, non-touch screen (`DESKTOP_QUERY` in `apps/web/src/desktop-frame.tsx`, the same query as the "desktop frame" block of `styles.css`), the home view sits in an iPhone-style body (metal rim, black bezel, side and power buttons, no Dynamic Island), and the play view keeps its console body. A left panel holds the genie, the tagline, and a four-skin picker that shares the app's theme state. A right panel holds a keyboard guide and a QR code of the page's own address, drawn on the device. On phones the wrappers are `display: contents` and the panels are not rendered, so the phone UI is unchanged (checked by screenshot comparison). Cards lift up and left off a plate on hover. This is vibe work with no spec.

| Part | What it does |
|---|---|
| Start screen | A "tap to start" button that unlocks audio (iOS needs a tap). |
| Home (the rack) | The seven Arcade Shelf games and the player's saved cartridges. Opening a game goes to play. |
| Play (the handheld) | The 160 × 144 screen, on-screen D-pad, A, B, Start, Select, and a row of icon buttons: Home, Sound, Genie, Share, Console skin. Start pauses. The Camera button is hidden (D-128). |
| Genie drawer | A text box, preset chips, and the genie's reply line. From home ("Wish a Game") it composes a new game, which closes the drawer and boots at once. Inside a game it is "Remix This Game": it only edits the open game and refuses a different genre (D-125). |
| Share modal | The link, Copy or Web Share, and the QR code when the link is short enough. |
| Link sheet | The preview of an opened link: Play, Save to shelf, Close. A bad link shows one kind line and a Close button. |
| Camera modal | Hidden, not shipped (D-128). Section 11. |
| Skins | Four console skins, remembered in `localStorage`. |

State is held in React state. The recipe the player is playing (`working`) and the genie metadata change only through `applyOps` or by opening a cartridge. Titles and other cartridge text are rendered as React text only. The app has no router, no accounts, and no screens beyond the ones above.

Device features (camera, Web Share, clipboard, service worker) are feature-detected, and a missing one degrades quietly. There is no speech input, vibration, or wake lock.

## 13. API surface
Both routes are in `apps/api/src/worker.ts`; in production only `/api/genie` is deployed, as a Vercel function (D-127). Anything else answers 404.

| Route | What it does | Errors |
|---|---|---|
| `POST /api/genie` | Body `{ wish, recipe, maxLevel, genie? }`. Returns `{ level, ops, say, refusal, genie? }`. Rate limit 6 per minute per IP (in memory per Vercel function instance, `memory-rate-limit.ts`; the Cloudflare limiter in `wrangler.toml` is no longer deployed). | 400 `bad_request` or `bad_recipe`, 405, 413 `body_too_large`, 429 `rate_limited`, 500 `internal_error`, 504 `genie_timeout` |
| `POST /api/avatar` | A small photo as a data URL goes to a vision model, which returns a closed set of look traits. The photo is not stored or logged. Rate limit 4 per minute. The web app does not call this route today. | 400, 405, 413, 429, 502, 504 |

Responses are JSON with `cache-control: no-store`. The route needs the secret `GEMINI_API_KEY` for the Director path. On Vercel, a missing key answers 503 `genie_not_configured`. In the undeployed Worker, the older model pipeline runs on Workers AI instead, which needs the `AI` binding and, in local dev, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`.

## 14. Security, privacy, and kid safety
- **Untrusted input.** A cartridge from a link is decoded by the guards in section 10, validated by the schema, and rejected on any error. Nothing in a cartridge is evaluated.
- **Secrets.** `GEMINI_API_KEY` exists only on the server side. `.env` is gitignored, and `.env.example` lists names only. Vite exposes only `VITE_` names to the browser.
- **Rate limit and size cap** on the genie route, applied before any model call.
- **Kid safety.** A noun blocklist and the Director's `refuse` intent redirect unsafe wishes to a gentle offer (for example, a ghost who catches stars). An offline path checks the wish against a word list. All art comes from the original asset library and the say line is written by code, so model text does not reach the screen. A published text filter and a daily budget cap are not built (section 19).
- **Privacy.** There are no accounts and no cartridge server. The camera photo stays on the phone. Logs hold counts and codes only.
- **Content.** No Nintendo names or assets (L-06). The built-in font starts from public-domain `font8x8_basic` (`NOTICE.md`).

## 15. Dev Kit: code cartridges
The Dev Kit (D-115 to D-119, spec `dev-kit`) lets a developer write a game as TypeScript against the console, so they are not limited to the Arcade engine. It has four parts.

| Part | Where | What it does |
|---|---|---|
| `devkit` package | `packages/devkit` | The cartridge contract, windows, sprite and asset helpers, a script language for scripted input, and `frozenStep`, which checks that a cartridge's `step` does not mutate state it should not. |
| Code cartridges | `cartridges/<slug>/` | One folder per game. `hello-ghost` is the template and `moon-drifter` is the showcase. Each has `index.ts`, `game.ts`, `art.ts`, tests, and a README. |
| MCP server | `tools/retrogenie-mcp` | Eight stdio tools: `scaffold_cartridge`, `verify_cartridge`, `render_preview`, `render_frame`, `boot_cartridge`, `validate_cartridge`, `list_console_assets`, `open_playable_preview`. Each cartridge runs in an isolated child process, so a hang or crash is killed on timeout and the server keeps running. `open_playable_preview` starts the web dev server when none runs, and `pnpm devkit` does the same from a terminal. |
| Power | `powers/retrogenie-dev-kit` | The Kiro Power (Agent Plugins format, D-116) with three skills: `create-game`, `playtest-and-polish`, and `sprite-artist`. It works only inside a RetroGenie checkout. Its `mcp.json` runs a bundled launcher (`bin/launch.mjs`) through `${PLUGIN_ROOT}`, which finds the checkout from `RETROGENIE_ROOT`, by walking up from the working directory, or from the workspace folders Kiro records in its storage file, so an imported copy needs no hand edit. |

`verify_cartridge` runs typecheck, `biome check`, and determinism checks (same inputs, same state, and no clock, `Math.random`, or float trig). The dev server serves a cartridge at `?cart=<slug>` through a route that exists only when `import.meta.env.DEV` is true, and a test scans the production bundle to prove no cartridge or devkit code is in it. A `PostFileSave`-style hook (`.kiro/hooks/verify-cartridge-on-save.json`) verifies changed cartridges when Kiro saves a file.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    dkKiro["Kiro with the Dev Kit Power"]
    subgraph dkTools["tools/retrogenie-mcp"]
        dkScaffold["scaffold_cartridge"]
        dkVerify["verify_cartridge"]
        dkPreview["render_preview and render_frame"]
        dkOpen["open_playable_preview"]
    end
    dkChild["Child process per run, killed on timeout"]
    dkCart[("cartridges/slug")]
    dkDevkit["packages/devkit"]
    dkConsole["packages/console"]
    dkRoute["Dev server route with cart=slug"]

    dkKiro -->|"stdio tool calls"| dkScaffold
    dkKiro --> dkVerify
    dkKiro --> dkPreview
    dkKiro --> dkOpen
    dkScaffold -->|"copies hello-ghost"| dkCart
    dkVerify --> dkChild
    dkPreview --> dkChild
    dkChild -->|"runs"| dkCart
    dkCart -->|"imports"| dkDevkit
    dkCart -->|"imports"| dkConsole
    dkDevkit --> dkConsole
    dkOpen -->|"returns the URL"| dkRoute
    dkRoute -->|"dev only, never in production"| dkCart
```

Code cartridges are developer-only. They never travel in a `#c=` link or a QR code and never ship in the phone app.

## 16. Testing
- **Unit tests** sit next to the code (`*.test.ts`). **Property tests** (`*.prop.test.ts`, fast-check) check universal statements, and each name starts with its property id (for example `CF-P1`). Shared generators live in `packages/schema`.
- **Live properties:** GS-P1 to GS-P6 (schema and engine, including that the engine never breaks), CF-P1 and CF-P2 (cartridge), AI-P1 (the pipeline returns valid ops or a refusal for any model text), DK-P1 (the generic sim host matches an independent run) and DK-P2 (verify catches injected bugs). Every bug a property found is in [`kiro/pbt-catches.md`](kiro/pbt-catches.md).
- **Health suites** in `tests/` validate and boot every shelf game and pattern, run the Dev Kit isolation and docs checks, and verify every code cartridge.
- All tests run headless in Node (Vitest). The repo has about 220 test files. There are no Playwright tests and no cross-engine suite, and golden framebuffer hashes are deferred (section 19).

## 17. How Kiro plugs in
Kiro builds most of the system, and our own tools check what Kiro builds.

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart LR
    subgraph kiroSteer["Steering in .kiro/steering"]
        kiroAlways["Always: product, tech, console spec, logging, routing"]
        kiroMatch["File match: genie rules, art, templates, specs"]
    end
    subgraph kiroSpecs["Specs in .kiro/specs"]
        kiroReq["requirements.md"]
        kiroDes["design.md with properties"]
        kiroTasks["tasks.md"]
    end
    kiroAgent["Kiro, custom agents, workflows"]
    subgraph kiroChecks["Checks"]
        kiroHooks["Hooks: logging, verify cartridge on save"]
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
    kiroHooks -->|"failures"| kiroAgent
    kiroAgent -->|"tool calls"| kiroMcp
    kiroMcp -->|"imports"| kiroPkgs
    kiroMcp -->|"errors and rendered frames"| kiroAgent
    kiroAlways -->|"console-spec.md body"| kiroPrompt
    kiroMatch -->|"ai-edit-rules.md body"| kiroPrompt
    kiroPrompt -->|"system prompt for packages/genie"| kiroPkgs
    kiroAgent -->|"logs Kiro moments"| kiroLog
```

| Piece | What it is here |
|---|---|
| Steering | 13 files in `.kiro/steering/`. `console-spec.md` and `ai-edit-rules.md` also become the genie's system prompt. |
| Specs | Eight specs: `console-runtime`, `game-schema-and-template-system`, `cartridge-format`, `ai-edit-pipeline`, `camera-to-sprite`, `arcade-shelf`, `dev-kit`, `star-blaster`. The web app was vibe-coded and has no spec. |
| Custom agents | `spec-test-writer`, `spec-test-writer-simple`, `spec-implementer`, `spec-clarifier`, `sprite-artist` (`.kiro/agents/`). |
| Workflows | Five (`.kiro/workflows/`): four spec-task pipelines (tests first, then the implementer) and a sprite batch. |
| Hooks | Four (`.kiro/hooks/`): three that keep the build log and spec task records, and one that verifies changed code cartridges on save. |
| MCP | `retrogenie-mcp` (section 15), `sprite-smith`, and `context7`. |
| Power | The Dev Kit Power (section 15). |

The evidence trail is in [`kiro/`](kiro/README.md): the build log, the write-up, property-test catches, and experiments.

## 18. Failure modes
Player copy follows `.kiro/steering/haunted-voice.md`.

| Failure | What the player sees | What stays unchanged |
|---|---|---|
| Model timeout or outage | "The genie is napping" or "The spirits lost the signal. Try again?" with preset chips | The recipe |
| Rejected ops | "My magic fizzled. Try wishing another way?" | The recipe |
| Rate limited | "The genie needs a breather. Try again soon." | The recipe |
| Wish too big | "That wish is too big for me. Try a smaller one?" | The recipe |
| Unsafe wish | A gentle refusal with a fun offer | The recipe |
| Offline | The genie naps, and presets still work | Everything local |
| Bad or oversized link | One kind line and a Close button | The shelf and the current game |
| Cartridge from a newer version | A line asking the player to update the app | The shelf |
| An edit would make the cartridge too big | A "too big" line | The recipe |
| Camera denied or missing (hidden feature, D-128) | The modal offers a photo picker or the trait controls | The recipe |
| Storage blocked | The console still starts. Saving fails with a line. | The current game |
| A game fails validation at build time | The build fails and it never reaches players | The released app |

## 19. Not built
These are designed or partly built but not part of the shipped product. They are tracked, with resume steps, in [`deferred.md`](deferred.md), and the original designs are in [`archive/architecture-original-design.md`](archive/architecture-original-design.md).
- **Link Cable and the battle engine:** the relay, the turn protocol, and the trade (D-73). `packages/link` is empty.
- **Cartridge server and short links:** Workers KV storage, `/api/cartridges` routes, and `/c/<id>` links. Sharing uses `#c=` and `#seed=` links only.
- **Durable Object guards:** the daily genie budget and room objects.
- **Published-text safety filter** (D-34) beyond the blocklists described in section 14.
- **Speech input, vibration, wake lock, the IndexedDB shelf, a Remix button and lineage view, Web Share Target.**
- **The `/api/avatar` vision step in the app,** and other camera extras.
- **Golden framebuffer hashes, schema migrations, and engine version pinning.**
- **Dev Kit extras:** rewind, a palette overlay, HTML export, and running the Power outside a RetroGenie checkout.
