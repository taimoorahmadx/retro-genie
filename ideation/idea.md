THE IDEA (still flexible, but this is the base of the whole project):

## RetroGenie — A Shareable AI Game Creation Studio

> **Tagline**: *We resurrected the cartridge, the Link Cable, and the Game Boy Camera—and gave them an AI brain.*

> **One-line pitch**: *Make a retro game by talking to a genie, then share it like a cartridge.*

### 📋 Overview & Metadata
* **Theme Category**: 🎃 **Resurrection** (Rebuilding the Game Boy-era cartridge, Link Cable, and camera experiences as software, then extending them with AI-assisted game creation and sharing). ("Resurrection: Bring your favorite dead technology back to life. Reimagine obsolete tech with today's innovations or solving tomorrow's problems.")
* **Target Audience**: Kids, aspiring game creators, retro gaming fans, and friends who want to make and share small games.
* **Category Fit**: Resurrection / Best Demo.
* **Platform**: A **mobile-first PWA** (a website that installs to the home screen like an app). One codebase, no app store, no desktop build. Desktop works as a bonus, centered like a handheld on a table. Test targets: Android Chrome and iPhone Safari.
* **Build Window**: 3–4 weeks, with heavy AI-assisted development. Scope below is planned for that window (see the Build Plan).

### 🧞 RetroGenie in Simple Words
RetroGenie is a website where you make a tiny retro, Game Boy-style game just by talking or typing, then play it yourself or send it to a friend.

**The flow:** Pick a starter template → tell the genie what you want → play it instantly → save it as a cartridge → share the link → a friend plays, remixes, or battles you over the Link Cable.

**The key design choice:** The genie does not invent a whole game from nothing and hope it works. A game in RetroGenie is *data* (a recipe made of known building blocks), and the genie edits that data. Because the AI can only use blocks the console runtime understands, **generated games never break**, and when a wish is out of reach, the genie says so honestly and offers the closest thing it can do.

### 🎯 The Real, Relatable Problem
The Game Boy's cartridge, Link Cable, and Camera made games feel tangible and social: you could pick up a game, trade or battle with a friend, and turn a photo into pixel art. Those dedicated devices and limits are gone from everyday play, while modern game-making tools often overwhelm new creators with large editors, code, and setup. And today's "AI makes a game" tools often produce broken, unpredictable output with no structure.

RetroGenie resurrects those recognizable experiences in a browser-based creation studio. Its virtual console gives creators a small, understandable set of hardware-like limits; AI helps them build *within* those limits so results always work; and shareable cartridges let friends play, remix, trade, and pass games along.

### ⚡ What It Does & How It Works
RetroGenie is a mobile-first, installable game creation studio (a PWA, with desktop as a bonus) built around a custom 2D virtual console. The console uses a strict Game Boy-inspired specification: a 160×144 display, four shades, 8×8 tiles, defined sprite limits, and four synthesized audio channels. These constraints give generated games a consistent retro look and keep AI edits within what the runtime can play.

1. **Create Within the Virtual Console**: Start from a template in the gallery (8–10 templates built on a few game engines). Use the visual editor, voice, or text to change supported levels, characters, rules, and sounds; playtest changes immediately.
2. **Talk to the Genie**: Say or type a wish. The genie turns it into validated edit operations on the game data, applies them atomically, and reboots the game. (Details in "The Template System" and "The Genie's Three Levels of Power".)
3. **Bring Back the Game Boy Camera**: Use the phone's front or back camera (or a webcam on desktop) to take a photo and convert it into a four-shade dithered sprite (choose a dither style and a four-shade palette). Edit it in the studio and drop it into the game as the player, an enemy, or an item.
4. **Save It as a Cartridge**: Package the game, assets, and a generated cartridge label in a constrained, versioned, compressed format. Share it through the phone's native share sheet or a link, with a QR code as a secondary option for passing it between two phones in person. Play it in the browser, and remix it; each remix links back to its source.
5. **Reconnect the Link Cable**: Connect with a friend over WebRTC or PartyKit to trade items or play turn-based battles. The interaction is turn-based so it works without frame-perfect synchronization.

The app gets a haunted retro skin, with cursed templates and eerie cartridge labels, while keeping the games and assets original.

### 📱 Mobile-First Design (it should feel like a handheld)
* **Layout (portrait):** the Game Boy-style screen on top; the genie, editor, and cartridge shelf below. On desktop, the same layout is centered like a handheld on a table.
* **Controls:** on-screen D-pad plus A, B, Start, and Select buttons (multi-touch). Keyboard is secondary. The control scheme is part of the console spec, so every template and engine supports it.
* **Genie input:** a big **mic button** is the main input, with a text box as the backup (talking is easier than typing on a phone).
* **Camera:** direct front and back camera access for the Game Boy Camera feature.
* **Sharing:** native share sheet (Web Share API) plus link; QR for in-person sharing.
* **Handheld feel:** haptic buzz on hits and wins (Vibration API where supported), screen wake lock while playing, and no accidental page scroll or zoom during play.
* **Offline:** the app shell and any cartridge already opened work offline (service worker), like a cartridge you own.
* **Installable:** home-screen install with a proper icon, splash screen, and fullscreen display. This is a **must**, not a bonus.

### 🧱 The Template System (the core of the product)
Every game is a **recipe** made from the same small set of building blocks. We do not hand-build lots of games. We build the blocks once, and templates become small JSON files combining them. This is what lets a few engines turn into many different games.

**The parts of a game recipe:**
* **Engine type**: how the world works (see below).
* **Player**: movement style and abilities (jump, double jump, walk in 4 directions, flap, auto-run).
* **Entities**: enemies, coins, doors, keys, ghosts, walls, projectiles, items.
* **Rules**: event-based, "when X happens, do Y".
* **Win and lose conditions**: collect all, reach the exit, survive 30 seconds, health reaches zero.
* **Levels**: tile maps plus entity placement.
* **Art slots**: which sprites and tiles to use (swappable, including camera sprites).
* **Audio slots**: which synthesized sounds and music pattern to use on the four channels.
* **Skin**: palette and cartridge label style.

**Engine types (v1 target: 4):**
1. **Platformer**: gravity, jumping, side-scrolling or single-screen levels.
2. **Top-down**: 4-direction movement, rooms, doors, keys, maze-style levels.
3. **Catcher / Runner**: simple arcade play (falling objects, auto-run, flap-style), the easy third engine.
4. **Turn-based Battle**: used for Link Cable duels and as a standalone single-player mode.

**Starter template list (target: 8–10, play-tested for fun):**
* Platformer: *Haunted Forest Runner* (default), *Coin Cavern*, *Ghost Flap* (flappy-style via gravity and controls).
* Top-down: *Crypt Crawler*, *Maze of Mirrors*, *Treasure Hunt*, optionally *Push-Block Puzzle*.
* Catcher / Runner: *Falling Pumpkins*, *Graveyard Dash*.
* Battle: *Ghost Duel* (also the Link Cable battle).

A template that boots can still be boring, so every template gets a manual play-test and only fun ones ship.

**Draft v1 rule vocabulary (keep it small on purpose; this is the biggest risk and the biggest strength):**
* **Triggers (~10):** game starts · button pressed · two things touch · timer fires or repeats · health reaches zero · score reaches N · player enters an area · all of a kind collected · an entity is destroyed · turn starts (battle).
* **Actions (~14):** add or set score · change health · spawn entity · destroy entity · set velocity or move · teleport · play sound · show text · set a flag · change level · change gravity · toggle an ability (e.g. double jump) · screen shake · win · lose.

Adding a new trigger or action is a spec change, never an ad-hoc hack. The AI, the runtime, the validator, and the tests all read the same vocabulary.

### 🧞 The Genie's Three Levels of Power
Honest and layered, so it never promises what the console cannot deliver:
1. **Edit (safest, the default):** Change an existing template. *"Make the forest haunted and let the ghost double jump."* → validated edit operations → applied atomically → game reboots.
2. **Pick the closest template and bend it:** For a wish like "make a flappy ghost game," choose the nearest engine and template and change its rules, gravity, and controls.
3. **Compose from blocks (stretch goal):** For an unusual wish, assemble a new recipe from the rule vocabulary, validate it, auto-fix errors in a loop, and boot-test it. If it still fails, fall back to level 2 and say so honestly.

**Out-of-scope wishes:** If the user asks for something the console cannot do (for example, a racing game), the genie says so in character and offers the nearest match: *"The genie's powers have limits… for now. I can't build a racing game yet, but I can make a top-down chase game. Want that?"*

**AI safety rails:**
* The AI never outputs raw game code. It outputs structured edit operations that must pass schema validation.
* Invalid or unsupported edits are rejected and leave the cartridge unchanged (atomic).
* The LLM call runs behind a server route (no keys in the client) with rate limiting.
* **Offline-safe fallback:** a set of preset commands (like "haunted forest" or "double jump") works even if the AI call or the network fails, so the demo cannot die.
* Voice uses browser speech-to-text, and a text box is always available.

### 🧩 Possible Extensions
* **Game Boy Printer**: Export a sticker-style image of a generated sprite or cartridge label.
* **Community gallery**: Browse and remix cartridges that others published.
* **Community engines and templates**: Because templates are just data, future creators could contribute their own starter games.
* **More engines**: shooter, puzzle, racing-lite, added over time.
* **Swappable palettes**: several original four-shade palettes (haunted purple, graveyard green, etc.).

### 🎬 The "30-Second Wow" Demo Video
* **Opening Shot**: Take a quick selfie on the phone camera and watch RetroGenie dither it into a four-shade sprite.
* **The Magic**: Drop the sprite into a starter game, then say: *"Make the forest haunted and let the ghost double jump."* RetroGenie applies the supported edits and boots the updated cartridge.
* **The Climax**: Share the cartridge with a friend, start a turn-based Link Cable battle, then show the friend remixing the game in their own style.
* **The Kiro Segment (about 20% of the full video)**: Show the `.kiro/` folder, a spec, a hook firing, the MCP server letting Kiro see its own render, and one property test catching a real bug.
* **Demo rules**: Film on a real phone (portrait, or screen-recorded), ideally with two phones side by side for the Link Cable moment. Record a backup take of every step (live AI and network steps can fail). Open with the problem and audience in one line.

### 🛠️ Tech Stack
* **Frontend / PWA**: React or Next.js, built mobile-first with a touch-friendly editor and installable PWA support (manifest, service worker, offline cartridges). Desktop is a bonus layout.
* **Virtual Console**: A custom canvas-based 2D runtime implementing the resolution, palette, tile, sprite, and audio-channel limits. It must run headlessly too (for tests, hooks, and the MCP server).
* **Camera and Audio**: Browser camera capture (front and back on phones), image dithering for sprites (ordered and error-diffusion options), and Web Audio API synthesis for the four chiptune channels.
* **Voice and AI Pipeline**: Speech-to-text (browser API with text fallback) and an AI interpreter that converts voice or text requests into validated edit operations on the game data.
* **Link Cable**: PartyKit or a WebSocket relay as the reliable path, with WebRTC peer-to-peer if time allows. Turn-based action log so both clients reach the same state.
* **Cartridges**: A versioned, compressed JSON format. Cartridge data lives in a small key-value store (Cloudflare KV, Supabase, or Vercel KV); the share link and QR code point to a short ID. (A full two-bit 160×144 screen is about 5.7 KB, too large to put directly in a QR code.)
* **Hosting**: A deploy target with serverless routes for the AI call and cartridge storage.

### 🧠 Kiro Strategy: One Schema to Rule Them All
A large share of the score is how deeply Kiro is used, so the project is built around one idea: **a single console spec and game schema is the source of truth.** It feeds:
1. Kiro **specs** (requirements reference it).
2. Kiro **steering docs** (Kiro always knows the limits).
3. **Property-based tests** (properties assert it).
4. The in-app **AI interpreter** (the same rules constrain its output).
5. The custom **MCP server** (the validator and boot-tester use it).
6. **Hooks** (they run the validator and tests automatically).

The story for judges: *Kiro built our template library, and our own tools verified every template Kiro made.*

#### Specs (spec-driven development)
Split into several specs, built in dependency order (each with EARS requirements, a design doc, a task list, and correctness properties for PBT):
1. `console-runtime`: display, palette, tiles, sprites, audio channels, limits.
2. `game-schema-and-template-system`: engines, recipe schema, rule vocabulary, win/lose, art and audio slots.
3. `cartridge-format`: schema, versioning, encode and decode, storage, share link, QR, remix lineage.
4. `ai-edit-pipeline`: voice and text to validated edit operations, refusals, fallbacks, three levels of power.
5. `camera-to-sprite`: capture, dither, edit, insert.
6. `link-cable`: session, turn protocol, trade, battle.
7. `studio-ui-and-haunted-skin`: editor, gallery, cartridge shelf, labels, PWA.

**Spec vs vibe-coding experiment:** Build one small feature (for example the dither filter) by vibe coding and a comparable one by spec. Record time, bugs, and rework, then compare. This directly answers one of the judges' questions.

#### Steering Docs
Several focused files rather than one big one:
* `product-overview.md` (always): what RetroGenie is, who it is for.
* `tech-conventions.md` (always): stack, folder structure, naming, testing rules.
* `console-spec.md` (always): resolution, shades, tile size, sprite and audio limits, plus the touch control scheme (D-pad, A, B, Start, Select).
* `template-authoring-guide.md` (file-match on templates): how to write a good template, with one or two finished examples. This lets Kiro produce templates the same way every time.
* `art-style.md` (file-match on asset files): the four-shade look, dithering rules, the haunted aesthetic.
* `ai-edit-rules.md` (file-match on the AI pipeline): allowed edits, how to refuse unsupported ones.
* `haunted-voice.md` (manual): tone for UI copy, genie dialogue, and cartridge labels.

**Creative twist:** reuse `console-spec.md` and `ai-edit-rules.md` as the actual system prompt of the in-app AI interpreter, so the steering docs do double duty.

#### Agent Hooks
* **On save of the cartridge or game schema:** run the property tests and report failures.
* **On save in `assets/`:** validate the four-shade palette, dimensions, and sprite limits.
* **On save in `templates/`:** validate, then boot the cartridge headlessly for N frames.
* **Pre-share check:** a gate that must pass before a cartridge can be published.
* **On task completion:** append an entry to `BUILD_LOG.md` (feeds the write-up and blog post).

#### MCP (the big differentiator)
A **custom MCP server** (`tools/RetroGenie-mcp`) that wraps the console runtime and schema:
* `validate_cartridge(json)`: errors against the schema and limits.
* `boot_cartridge(json, frames)`: runs it headlessly and reports crashes.
* `render_frame(json, frame)`: returns a screenshot so Kiro can *see* its own output.
* `apply_edit(cartridge, edit)`: runs the same edit pipeline as the app.
* `list_vocabulary()`: returns the current triggers and actions so Kiro never invents blocks.

Registered in `.kiro/settings/mcp.json`. Optionally add one off-the-shelf MCP (GitHub, a docs server, or the deploy target's MCP) as a second integration.

#### Property-Based Testing
Properties worth writing (each ties to a real bug class), using a library like fast-check with generators for valid cartridges and for arbitrary, including malformed, edits:
* **Round-trip:** `decode(encode(cartridge)) == cartridge`.
* **Constraint closure:** any edit applied to a valid cartridge yields a valid cartridge.
* **Atomicity:** an invalid or unsupported edit is rejected and leaves the cartridge unchanged.
* **Schema conformance:** voice-to-edit output always conforms to the supported schema or is refused.
* **Dither output:** for any input image, pixels use only four shades and the size is correct.
* **Boot safety:** every valid cartridge boots and runs N frames without throwing.
* **Template health:** every template in the folder boots and runs 600 frames without crashing.
* **Remix lineage:** a remix always keeps a valid chain back to its source.
* **Link Cable determinism:** the same ordered action log gives both clients the same game state.

Document any bug a property caught that unit tests missed. Even one real example makes the write-up concrete.

#### Custom Agents
Narrow agents, not one generic one:
* **Template Smith:** you say "make a ghost-escape template" and it writes it, validates it, boots it, and fixes errors in a loop.
* **Cartridge Doctor:** reads validation and boot failures and proposes fixes.
* **Sprite Smith:** works only on assets and art-style rules.
* **Spec Reviewer:** checks new specs against console limits before implementation.

Note which Kiro app each was used in and how it changed the workflow.

#### IDE, CLI, Headless, Powers, Crew
(Verify current behavior in Kiro's docs before committing to the details here.)
* **IDE vs CLI:** use the IDE for spec and steering work and the CLI or headless mode for batch jobs (generate several templates in one run, fuzz template cartridges, regenerate cartridge labels). Comparing the two answers a judging question directly.
* **Powers:** pick one or two that match the stack (deployment, backend, design) and describe what best practice each bundled.
* **Kiro Crew (bonus prize):** a small, separate Crew app, for example *"give a game idea, get a validated cartridge JSON"* (a Template Smith as a standalone app), with its own public GitHub repo. Build only after the core product is stable.

### 🔭 Risks and How We Handle Them
* **Scope:** many systems at once. Mitigation: priority tiers and weekly milestones below; polish beats breadth.
* **Boring templates:** a bootable game is not always fun. Mitigation: manual play-test gate for every template.
* **Rule vocabulary too big or too small:** Mitigation: start with the small v1 set, extend through specs only.
* **Link Cable fragility:** WebRTC across networks is the shakiest part. Mitigation: PartyKit or WebSocket relay first, test on two real devices early.
* **AI failure or cost during the demo:** Mitigation: server-side key, rate limit, preset-command fallback.
* **Trademark:** Use "Game Boy-inspired" in the UI, avoid Nintendo logos and names, keep all art, sound, and games original. Mention Game Boy only in the pitch as homage.
* **Voice flakiness:** Always offer a text box.
* **iOS Safari quirks:** audio needs a user tap to start, voice recognition is flaky, and PWA install is manual (Share, then Add to Home Screen). Mitigation: a "tap to start" screen, text fallback, a short install hint, and testing on both Android Chrome and iPhone Safari.
* **Touch controls feel:** laggy or cramped buttons ruin a handheld game. Mitigation: multi-touch support, large hit areas, and testing on real phones from the first playable build.

### 🗓️ Build Plan (3–4 Weeks)
**Priority tiers**
* **Must work flawlessly:** installable mobile PWA with touch controls, runtime, template system with 3 engines and 6+ templates, camera-to-sprite, voice and text edit, cartridge share link and remix.
* **Build simply but solid:** Link Cable (turn-based battle and trade), gallery, haunted skin.
* **Stretch:** compose-from-blocks (level 3), Game Boy Printer export, QR polish, Crew app, community gallery.

**Week 1: Foundation**
* Repo, open-source license, `.kiro/` structure (committed, not gitignored), steering docs, `BUILD_LOG.md`.
* Mobile-first PWA shell: manifest, service worker, install prompt, on-screen controls, portrait layout. Test on a real phone from day one.
* `console-runtime` spec, implementation, and PBT. Headless mode working.
* `game-schema-and-template-system` spec with the v1 rule vocabulary.
* `cartridge-format` spec and implementation.
* MCP server and first hooks, so every later step is verified automatically.

**Week 2: Templates and the Genie**
* Build engines (platformer, top-down, then catcher/runner) and the first 3 templates.
* `ai-edit-pipeline` against the schema, with preset fallbacks and honest refusals.
* Template Smith agent. Generate remaining templates in a batch; play-test and prune.
* Spec vs vibe-coding experiment.

**Week 3: Camera, Sharing, Link Cable**
* `camera-to-sprite` with dither options and palettes; sprite editor.
* Storage, share link, QR, remix lineage; cartridge labels.
* Audio synthesis on four channels, sound slots in templates.
* `link-cable` with turn-based battle engine and trade; test on two real phones.

**Week 4: Polish and Submission**
* Haunted skin, gallery, PWA polish (icons, splash, offline cartridges, haptics, wake lock), and a full pass on Android Chrome and iPhone Safari.
* Stretch items if the core is stable (level 3 genie, printer, Crew app).
* Demo rehearsal, backup takes, video recording and edit.
* Write-up answering the Kiro questions, blog post (mention Kiroween Hackathon 2026), social post starting with `#KiroweenHackathon26`.
* Final check of every submission requirement.

### ✅ Submission Checklist
* Public GitHub repo with an open-source license.
* `.kiro/` folder committed (specs, steering, hooks, MCP config, custom agents).
* Write-up covering: IDE/CLI/Web/Crew differences, custom agents, hooks, spec-driven vs vibe coding, steering strategy, MCP, PBT, Powers.
* Demo video (check the length limit), clearly showing end-to-end working.
* Category selected on Devpost.
* Bonus extras: blog post, social post with the required hashtag, Kiro Crew repo link.
* Running `BUILD_LOG.md` of Kiro moments (what was tried, what broke, screenshots) kept from day one.
