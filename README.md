# RetroGenie
> Make, Remix & Play 1989 Game Boy-style Games by Talking to a Genie.

RetroGenie is a mobile-first web app (an installable PWA) for making tiny Game Boy-style games.

**Players:** type a wish to the genie, play the result at once, save it as a cartridge, and send the link or QR code to a friend.

**Developers:** the same virtual console runs TypeScript games, with a Kiro Power that scaffolds, verifies, and previews them.

Built for the **Kiroween Hackathon 2026**, category **Resurrection**.

![RetroGenie on a laptop: the app in a phone-shaped frame, with a keyboard guide and a QR code](docs/images/desktop_view.png)

On a phone the app fills the screen. On a laptop it sits in a phone-shaped frame, with a keyboard guide and a QR code to open it on your phone.

![The RetroGenie virtual console](docs/images/console.png)

## How to use RetroGenie
| You are | What you do |
|---|---|
| A player (a kid with a phone) | Open the app, pick a game or wish for one, play, save, and share a link. |
| A developer | Import the Dev Kit Power into Kiro, ask for a game, and Kiro scaffolds, tests, verifies, and previews a TypeScript game on the same console. See [`powers/retrogenie-dev-kit/README.md`](powers/retrogenie-dev-kit/README.md). |

## What it does
- **Wish a game.** The genie fills a small form (what kind of game, where, who the hero is) and code builds a playable game from it, with art from a bundled CC0 sprite library. A headless play check runs scripted button presses and rejects a game that is won or lost in its first seconds, such as a hero over a pit. Six preset wishes (haunted forest, double jump, low gravity, faster enemies, more coins, spooky palette) work offline.
- **The genie never writes code.** A game is a recipe: JSON made only of blocks the console understands. Every change is an edit operation that is validated and applied all or nothing, so a bad edit is rejected instead of breaking the game.
- **Arcade Shelf.** Seven ready games (Haunted Forest, Crypt Crawler, Pumpkin Patch, Ghost Flap, Graveyard Dash, Candy Muncher, Star Blaster).
- **Share as a cartridge.** The game is compressed to at most 64 KB and travels in the link (`#c=...`). The share sheet draws a QR code too when the link is short enough. A friend opens it, plays, can change it with their own wish, and saves it. No account and no cartridge server.
- **Four console skins**, touch controls with multi-touch, keyboard controls, and a service worker so the app shell works offline. On a laptop the app sits in a phone-shaped frame, with a skin picker, a keyboard guide, and a QR code.

### The Arcade Shelf
<table>
<tr><td align="center"><img src="docs/images/shelf/haunted-forest.gif" width="100%" alt="Haunted Forest"><br><sub>Haunted Forest</sub></td><td align="center"><img src="docs/images/shelf/crypt-crawler.gif" width="100%" alt="Crypt Crawler"><br><sub>Crypt Crawler</sub></td><td align="center"><img src="docs/images/shelf/pumpkin-patch.gif" width="100%" alt="Pumpkin Patch"><br><sub>Pumpkin Patch</sub></td><td align="center"><img src="docs/images/shelf/ghost-flap.gif" width="100%" alt="Ghost Flap"><br><sub>Ghost Flap</sub></td></tr>
<tr><td align="center"><img src="docs/images/shelf/graveyard-dash.gif" width="100%" alt="Graveyard Dash"><br><sub>Graveyard Dash</sub></td><td align="center"><img src="docs/images/shelf/candy-muncher.gif" width="100%" alt="Candy Muncher"><br><sub>Candy Muncher</sub></td><td align="center"><img src="docs/images/shelf/star-blaster.gif" width="100%" alt="Star Blaster"><br><sub>Star Blaster</sub></td><td></td></tr>
</table>

### The asset library
200+ sprites, 13 tilesets, 14 sound effects and 6 music tracks for building games.

![The RetroGenie asset library](docs/images/asset-library.png)

## Quick start
You need Node 26 (`.nvmrc`) and pnpm 12.
```bash
pnpm install
pnpm --filter @retrogenie/web dev     # the app, with /api/genie served by the dev proxy
pnpm test                             # all tests, headless
pnpm typecheck
pnpm lint                             # Biome
```
To use the genie locally, copy `.env.example` to `.env` and set `GEMINI_API_KEY`. Without a key, the preset wishes and the shelf games still work. Keys stay on the server side and are never sent to the browser.

For the Dev Kit: `pnpm verify:cartridge <slug>` verifies a code cartridge, `pnpm devkit` starts the web dev server and prints the preview URL of each cartridge, and `?cart=<slug>` on the dev server plays it.

## Try the Dev Kit Power in Kiro
You need Kiro IDE and this checkout.
1. Open this folder in Kiro and run `pnpm install` once.
2. Open the Powers panel, choose **Add Custom Power**, then **Import power from a folder**, and select `powers/retrogenie-dev-kit`. In the Linux folder picker, press Ctrl+L and type the path.
3. Open a new chat and say: "make a retrogenie code cartridge called blinky". Kiro scaffolds it, writes the test first, verifies it, and opens the preview. The dev server starts by itself.

All 8 tools appear with no file edits. If they do not, set `RETROGENIE_ROOT` to this folder and reload the window. Details, and the manual check `pnpm verify:cartridge <slug>`, are in [`powers/retrogenie-dev-kit/README.md`](powers/retrogenie-dev-kit/README.md).

![The RetroGenie Dev Kit in Kiro](docs/images/dev-kit.png)

## Architecture
The game runs entirely on the phone as a deterministic simulation. The only server code is one route that holds the Gemini key. The diagrams below are copied from [`docs/architecture.md`](docs/architecture.md), the full design and the source of truth. Choices marked D-xx are in [`docs/decisions.md`](docs/decisions.md).

### System overview
<!-- Source: docs/architecture.md, section 3. Keep this copy identical. -->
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

### Packages and dependency rules
Solid arrows are the only imports allowed between packages. `console` has no dependencies and no DOM access, so the app, tests, hooks, and the MCP server all run the same code.
<!-- Source: docs/architecture.md, section 5. Keep this copy identical. -->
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

### A wish becomes a game
Preset wishes work offline. For any other wish, the model only fills a form, and code builds and play-checks the game. The server checks the result, and the phone checks it again before the game changes.
<!-- Source: docs/architecture.md, section 9. Keep this copy identical. -->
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

### Share a cartridge
The link carries the whole cartridge in its fragment, so no server stores anything.
<!-- Source: docs/architecture.md, section 10, the sequence diagram. Keep this copy identical. -->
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

### Dev Kit: code cartridges
Developers write a game as TypeScript against the same console. Each run happens in a child process that is killed on timeout. Code cartridges never reach the phone app, a link, or a QR code.
<!-- Source: docs/architecture.md, section 15. Keep this copy identical. -->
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

The [full design](docs/architecture.md) also covers the frame loop and determinism rules, the recipe model, the single edit path, the cartridge format and decode guards, the camera pipeline, security and kid safety, testing, and how Kiro plugs in.

## Repository layout
| Path | What lives there |
|---|---|
| `.kiro/` | Kiro steering, specs, hooks, custom agents, workflows, MCP settings |
| `apps/web/` | the web app (Vite and React), with the dev-only code cartridge route |
| `apps/api/` | the genie route (`/api/genie`) and the avatar route |
| `packages/console/` | the virtual console: display, palettes, tiles, sprites, audio, input |
| `packages/schema/` | the recipe schema, vocabulary, edit operations, and validator |
| `packages/engines/` | the Arcade Behavior Engine |
| `packages/cartridge/` | encode and decode, share links, size limits, lineage |
| `packages/genie/` | the wish pipeline: Director form, genre functions, art matching, presets |
| `packages/camera/` | photo to four-shade sprite (built and tested, not shipped in the app) |
| `packages/devkit/` | helpers for developer code cartridges |
| `packages/link/` | empty placeholder for the deferred Link Cable |
| `templates/` | the Arcade Shelf games (`shelf/`) and pattern recipes (`patterns/`), as JSON data |
| `assets/` | the CC0 sprite, tile, and sound library and its sources |
| `cartridges/` | developer code cartridges, one folder per game (dev only) |
| `powers/` | the RetroGenie Dev Kit Kiro Power (dev only) |
| `tools/retrogenie-mcp/` | the MCP server that lets Kiro validate, boot, verify, and see cartridges |
| `tools/` (others) | art import, sprite embedding, and sprite drawing helpers |
| `tests/` | cross-package tests: template health, Dev Kit isolation, cartridge health, docs |
| `docs/` | architecture, decision register, deferred work, and Kiro usage evidence |
| `ideation/` | the original idea and hackathon notes (historical) |

## How I used Kiro
Kiro was the build system, not just a coding assistant. The main approach was spec-driven development plus test-first development with property tests: **steering** sets the rules, a **spec** defines the behavior, a **test-first agent pipeline** builds it, **vibe sessions** handle UI and feel, and **hooks and MCP tools** verify the output.

| Kiro feature | What I built | Why it mattered |
|---|---|---|
| **Specs** | 8 specs with EARS requirements, design and tasks: `console-runtime`, `game-schema-and-template-system`, `cartridge-format`, `ai-edit-pipeline`, `camera-to-sprite`, `arcade-shelf`, `dev-kit`, `star-blaster`. Seven ran through the test-first pipeline. | Every limit and rule had one source of truth, so work could be split across agents without drifting. |
| **Custom agents** | 5 agents: `spec-test-writer`, `spec-implementer`, `spec-clarifier`, `sprite-artist`, `spec-test-writer-simple` | A test writer cannot touch source, and the implementer cannot touch tests. The clarifier answers questions from the spec before they reach a human. |
| **Workflows** | 5 workflows: four test-first pipelines (121 task runs recorded in `spec-task-runs.md`) and a sprite batch. | Each task became test commit, then implementation, then verify. The first design-and-review workflow produced the architecture. |
| **Model routing** | Opus for architecture and contracts, Sonnet writes the tests, Haiku implements at roughly a twentieth of Opus's credit cost, two attempts, then escalate. | I optimized the whole build to stay under the 4,000-credit limit without cutting tests or checks. |
| **Property-based tests** | `fast-check` properties for the schema, engine, cartridge round trip and genie (28 property test files, 223 test files and 5,276 passing tests in all). | They found a real engine bug twice in rare edge cases. |
| **Steering** | 13 steering files covering all four inclusion modes. `console-spec.md` and `ai-edit-rules.md` also become the genie's system prompt, built by a script and held in sync by a test. | The rules I build by are the rules the genie follows. A test fails when the schema and the steering disagree. |
| **Hooks** | 4 hooks: logging after each spec task, logging when steering or config is created or edited, and `verify-cartridge-on-save`, which runs `pnpm verify:cartridge --changed` after Kiro saves a file in `cartridges/`. | Evidence logging happens by itself, and a saved game is verified before I look at it. |
| **Context7 MCP** | Connected so Kiro could pull up-to-date library documentation when it needed it, and so I could settle questions about how the Kiro platform itself works (steering, hooks, Powers, the plugin format). | It cut guessing. When docs were unclear, I checked them instead of trusting memory. |
| **Custom MCP servers** | `retrogenie-mcp` (8 tools: scaffold, validate, verify, boot, render a frame, render a preview, list assets, open a preview) and `sprite-smith` (sprite brief, check, save and build). | Kiro boots a cartridge headless and looks at the pixels before it commits. Each game runs in a child process that is killed on timeout, so a hung game cannot stop the server. |
| **Power** | `retrogenie-dev-kit`: 3 skills (`create-game`, `playtest-and-polish`, `sprite-artist`) plus the 8 tools, started by a bundled launcher so import needs no hand edit. | Another developer gets a working game loop in Kiro. A fresh-session test built a game with the Power alone. |
| **Kiro CLI, headless** | `kiro-cli chat --no-interactive --trust-all-tools "Run pnpm verify:cartridge hello-ghost"` exited 0 with six checks passing. | It caught a real bug in the root `package.json` script that the IDE path had not hit. |
| **Agent skill** | `architecture-diagram`, installed project-scoped. | Its Mermaid rules shaped every diagram in `docs/architecture.md`. |
| **Vibe coding** | The phone app, the genie redesign, the UI tweaks, and the Dev Kit preview shell. | Fast iteration on things you must see and play. Tests and specs sat underneath. |

The evidence is in [`docs/kiro/`](docs/kiro/README.md): the build log, the write-up, property-test catches, and experiments. [`docs/kiro/JUDGES.md`](docs/kiro/JUDGES.md) maps each judging question to the files and commits that answer it.

## License
[MIT](LICENSE). Notices for third-party material are in [`NOTICE.md`](NOTICE.md).
