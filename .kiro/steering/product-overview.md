---
inclusion: always
---

# RetroGenie: Product Overview

RetroGenie is a mobile-first PWA where anyone can make a tiny Game Boy-inspired game by talking or typing to a genie, play it instantly, save it as a cartridge, and share it. A friend can play it, remix it, or battle over a virtual Link Cable.

- **Pitch:** Make a retro game by talking to a genie, then share it like a cartridge.
- **Tagline:** We resurrected the Game Boy. (D-74. The cartridge, the camera, and the genie are what players find inside.)
- **Background:** the original plan is in `ideation/idea.md`. It is historical. Where it disagrees with steering or `docs/decisions.md`, steering and decisions win.

## Who it is for
- Kids and first-time game makers who find real game engines overwhelming.
- Retro gaming fans.
- Friends who want to make, share, and remix small games.

Design for a 10-year-old holding a phone: big touch targets, short words, no setup, nothing that can break.

## The core loop
Say or type a wish to the genie (or start from a seed game) → play instantly → save as a cartridge → share a link or QR code → a friend plays or remixes.

## The key design choice: games are data
- A game is a **recipe**: JSON built only from blocks the console runtime understands (one `arcade` engine, controls, player abilities, entities with roles and behaviors, counters, spawners, rules, win/lose, levels, art slots, audio slots, skin).
- The genie never writes code. It emits **edit operations** on the recipe, including one `compose` operation that builds a whole new game from a wish (D-76). Every edit is schema-validated and applied atomically, or rejected and the cartridge stays unchanged.
- So generated games never break. When a wish is out of reach, the genie says so and offers the nearest thing it can do.

## Product pillars
| Pillar | Resurrects | v1 scope |
|---|---|---|
| Virtual console | the handheld | limits in `console-spec.md`; on-screen D-pad, A, B, Start, Select |
| Genie | (new: the AI brain) | one composable Arcade engine, the Arcade Shelf (six games) with hidden pattern recipes, 3 levels of genie power with composing a whole game as the main one |
| Cartridges | the cartridge | versioned compressed format, share link, QR code of the link, remix lineage |
| Camera-to-sprite | the Game Boy Camera | **UI deferred (D-89)**: photo → hero with a walk animation. The packages and routes are built and tested, only the app button is hidden |
| Link Cable | the Link Cable | **deferred (D-73)**: turn-based battle and item trade between two phones |

The whole app wears a haunted retro skin: cursed templates, eerie cartridge labels. Spooky-cute, never gory.

**Developer tier: the RetroGenie Dev Kit (D-115).** It is separate from the phone app: a Kiro Power plus the `retrogenie-mcp` MCP server that lets developers write TypeScript code cartridges on the same console, so they are not limited to the Arcade engine. Code cartridges are developer-only. They never travel in a share link or QR code and never ship in the phone app. Nothing in the phone app or its genie changes (spec `dev-kit`).

## Priority tiers
- **Must work flawlessly:** installable mobile PWA with touch controls, console runtime, the Arcade engine with the Arcade Shelf, the genie composing a game from a voice or text wish, share link with QR code, and remix.
- **Simple but solid:** gallery, haunted skin.
- **Deferred, not dropped:** the camera hero maker UI (D-89), Link Cable (battle and trade), separate genre engines, golden hashes, migrations (`docs/deferred.md`).
- **Stretch:** genie level 3 (compose from blocks), Game Boy Printer export, QR polish, Kiro Crew app, community gallery.

Polish beats breadth. When time is short, cut from the stretch tier first.

## Non-goals
- Not a Game Boy emulator. We never run, ship, or link to ROMs.
- No Nintendo names, logos, characters, sounds, or art in the product. The UI says "Game Boy-inspired" at most. "Game Boy" appears only in the pitch, as homage.
- The in-app AI never generates code.
- No app store build and no native desktop build. Desktop is the same web app, centered like a handheld on a table.

## Hackathon context
Built for the Kiroween Hackathon 2026, category **Resurrection**, also aiming for Best Demo. Judges score five equal criteria: potential impact, technological implementation (how deeply and skillfully we use Kiro), design, innovation, and presentation. Kiro usage has to be visible and documented as we go: see `kiro-logging.md`.
