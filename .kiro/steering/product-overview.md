---
inclusion: always
---

# RetroGenie: Product Overview

RetroGenie is a mobile-first PWA where anyone can make a tiny Game Boy-inspired game by talking or typing to a genie, play it instantly, save it as a cartridge, and share it. A friend can play it, remix it, or battle over a virtual Link Cable.

- **Pitch:** Make a retro game by talking to a genie, then share it like a cartridge.
- **Tagline:** We resurrected the cartridge, the Link Cable, and the Game Boy Camera, and gave them an AI brain.
- **Background:** the original plan is in `ideation/idea.md`. It is historical. Where it disagrees with steering or `docs/decisions.md`, steering and decisions win.

## Who it is for
- Kids and first-time game makers who find real game engines overwhelming.
- Retro gaming fans.
- Friends who want to make, trade, and battle with small games.

Design for a 10-year-old holding a phone: big touch targets, short words, no setup, nothing that can break.

## The core loop
Pick a template → say or type a wish to the genie → play instantly → save as a cartridge → share a link → a friend plays, remixes, or battles.

## The key design choice: games are data
- A game is a **recipe**: JSON built only from blocks the console runtime understands (engine, player, entities, rules, win/lose, levels, art slots, audio slots, skin).
- The genie never writes code. It emits **edit operations** on the recipe. Every edit is schema-validated and applied atomically, or rejected and the cartridge stays unchanged.
- So generated games never break. When a wish is out of reach, the genie says so and offers the nearest thing it can do.

## Product pillars
| Pillar | Resurrects | v1 scope |
|---|---|---|
| Virtual console | the handheld | limits in `console-spec.md`; on-screen D-pad, A, B, Start, Select |
| Templates + genie | (new: the AI brain) | 4 engines, 8–10 play-tested templates, 3 levels of genie power |
| Cartridges | the cartridge | versioned compressed format, share link, QR, remix lineage |
| Camera-to-sprite | the Game Boy Camera | photo → dithered 4-shade sprite → into the game |
| Link Cable | the Link Cable | turn-based battle and item trade between two phones |

The whole app wears a haunted retro skin: cursed templates, eerie cartridge labels. Spooky-cute, never gory.

## Priority tiers
- **Must work flawlessly:** installable mobile PWA with touch controls, console runtime, template system (3 engines, 6+ templates), camera-to-sprite, voice and text edits, share link and remix.
- **Simple but solid:** Link Cable (battle and trade), gallery, haunted skin.
- **Stretch:** genie level 3 (compose from blocks), Game Boy Printer export, QR polish, Kiro Crew app, community gallery.

Polish beats breadth. When time is short, cut from the stretch tier first.

## Non-goals
- Not a Game Boy emulator. We never run, ship, or link to ROMs.
- No Nintendo names, logos, characters, sounds, or art in the product. The UI says "Game Boy-inspired" at most. "Game Boy" appears only in the pitch, as homage.
- The in-app AI never generates code.
- No app store build and no native desktop build. Desktop is the same web app, centered like a handheld on a table.

## Hackathon context
Built for the Kiroween Hackathon 2026, category **Resurrection**, also aiming for Best Demo. Judges score five equal criteria: potential impact, technological implementation (how deeply and skillfully we use Kiro), design, innovation, and presentation. Kiro usage has to be visible and documented as we go: see `kiro-logging.md`.
