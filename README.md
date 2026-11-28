# RetroGenie

> Make a retro game by talking to a genie, then share it like a cartridge.

RetroGenie is a mobile-first web app (an installable PWA) for making tiny Game Boy-inspired games. Say or type a wish to the genie, and play the result right away. It builds a whole game from your wish. Starter games are there if you want a head start. Save it as a cartridge, send the link to a friend, and they can play it or remix it. You can also turn a selfie into a four-shade pixel sprite and drop it into your game.

The genie never writes code. Every game is data built from blocks the console understands, and the genie edits that data through validated, all-or-nothing changes. Generated games can't break, and when a wish is out of reach, the genie says so and offers the closest thing it can make.

Built for the **Kiroween Hackathon 2026** (category: Resurrection).

## Status
Planning and design. No application code yet. The architecture and system design are in [`docs/architecture.md`](docs/architecture.md).

## Architecture
The game runs entirely on the phone as a deterministic simulation. A single Cloudflare Worker serves the app and a small API: the genie route and cartridge storage. The Link Cable relay is deferred. These are the main diagrams. Each is copied from the full design doc, which is the source of truth. Choices marked D-xx are tracked in [`docs/decisions.md`](docs/decisions.md).

### System overview
The phone does almost all the work. The server only does what needs a secret key, shared storage, or a meeting point for two phones.

<!-- Source: docs/architecture.md, section 4. Keep this copy identical. -->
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

### Packages and dependency rules
Solid arrows are the only imports allowed between packages. The `link` package is deferred (D-73) and stays empty. `console` has no dependencies and no DOM access, so the app, tests, hooks, and the MCP server all run the same code.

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

### A wish becomes a game edit
Preset wishes work offline. Model replies are checked on the server and again on the phone, and an edit that fails any check leaves the game unchanged.

<!-- Source: docs/architecture.md, section 10. Keep this copy identical. -->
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

### Share and remix a cartridge
Cartridge ids are content hashes, so a published cartridge never changes. The friend's phone treats it as untrusted and validates it before playing.

<!-- Source: docs/architecture.md, section 11. Keep this copy identical. -->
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

### Link Cable battle (deferred)
> The Link Cable is deferred (D-73): no battle, trade, or relay in the demo. Sharing is a short link and a QR code of that link. This diagram is kept as the design to resume from.

Both phones run the same deterministic battle from the same seed and turn log. The relay orders turns and compares state hashes to catch a desync.

<!-- Source: docs/architecture.md, section 13. Keep this copy identical. -->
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

### How Kiro checks the build
Steering and specs guide Kiro. Hooks, property tests, and our own MCP server check what it writes, using the same packages the app ships.

<!-- Source: docs/architecture.md, section 18. Keep this copy identical. -->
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

The [full design](docs/architecture.md) also covers the frame loop and determinism rules, the recipe data model, the single edit path, the cartridge format and decode guards, camera to sprite, Link Cable states and trades, screens and offline behavior, the API, security and kid safety, testing, capacity and cost, failure modes, and open questions.

## Repository layout
| Path | What lives there |
|---|---|
| `.kiro/` | Kiro steering, specs, hooks, custom agents, MCP settings |
| `apps/web/` | the PWA |
| `apps/api/` | serverless routes (the Link Cable relay is deferred) |
| `packages/` | console runtime, schema, the Arcade engine, cartridge format, genie, camera (Link Cable deferred) |
| `templates/` | the Arcade Shelf games (`shelf/`) and pattern recipes (`patterns/`) as JSON data |
| `assets/` | original art and sound data |
| `tools/retrogenie-mcp/` | custom MCP server so Kiro can validate, boot, and see cartridges |
| `cartridges/` | developer code cartridges, one folder per game (dev only, never in the phone app) |
| `powers/` | the RetroGenie Dev Kit Kiro Power (dev only) |
| `docs/` | architecture and system design, decision register, Kiro usage evidence |
| `ideation/` | the original idea and hackathon notes |

## How we use Kiro
See [`docs/kiro/`](docs/kiro/README.md): the build log, the write-up draft, property-test catches, and experiments.

## License
[MIT](LICENSE)
