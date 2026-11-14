# Requirements Document

**Spec:** console-runtime (CR).
**Status:** approved, 2026-11-13.
**Owns:** `packages/console`.
**Depends on:** no other spec. Follows `docs/architecture.md` sections 5, 7, 17, and 19.
**Decisions used:** L-03, L-04, D-08, D-09, D-10, D-13, D-16, D-22, D-24, D-36.

## Introduction
The console runtime is the virtual handheld that every RetroGenie game runs on. It holds the hardware limits, the data formats for tiles, palettes, and sound, the renderer that turns a scene into a framebuffer of shade indices, the input mask, and the shared simulation services: fixed-point math, the seeded PRNG, and hashing. It also defines the step/render contract that the engines implement, a headless runner, and the bug replay file format (specified, built after the hackathon, D-48).

The console is deterministic and has no DOM access. The web app adapts its framebuffer to a canvas and its audio events to Web Audio. Tests, hooks, and the MCP server run the same code in Node.

## How to read this document
- "The console" means `packages/console`.
- Limits are referred to by name, as they appear in `.kiro/steering/console-spec.md` and `docs/decisions.md`. The numbers live in `console-spec.md` and, once it exists, in the `LIMITS` constant in `packages/console`.
- **(all inputs)** marks a criterion that must hold for every input of the stated type. Each one becomes a correctness property in `design.md`.

## Glossary
| Term | Meaning |
|---|---|
| Shade index | One of the shade values in console-spec.md, from lightest to darkest. |
| Framebuffer | One shade index per screen pixel, row by row. |
| Scene | Everything the renderer needs for one frame: the tile bank, a backdrop shade, an optional background map, a sprite list, and an optional HUD. |
| Tile bank | The packed tiles a scene can reference by index. |
| Hardware sprite | One 8 × 8 tile drawn at a screen position, optionally flipped. |
| Metasprite | A 16 × 16 entity image made of 4 hardware sprites (D-08). |
| HUD | The fixed tile layer drawn on top, used for score, health, and text. |
| Input mask | The 8 button bits sampled once per frame. |
| Input latch | The pure helper that turns button down and up events into one input mask per frame. |
| Fixed-point value | An integer that stands for a fractional number of pixels (D-13). |
| Sound bank | The sound effects and music patterns a game can play. |
| Audio sequencer | The pure, frame-counted function that turns play and stop commands into audio events. |
| Simulation | Any object that implements the step/render contract. The engines provide the real ones (spec GS). |
| Replay file | A cartridge id, engine version, seed, input log, and checkpoint hashes. |

## Requirements

### R1. Hardware constants
**User story:** As a developer of the schema, engines, or camera package, I want every console limit as a named constant in one place, so that no package redefines a limit and copies cannot drift.

1.1 THE console SHALL export every hardware limit in console-spec.md as named, read-only constants: screen size, tile size, shade count, tile bank size, sprites per screen, sprites per line, entity sprite sizes, background map size, frame rate, button count, and audio channel count.
1.2 THE console SHALL also export, as named constants, the limits this spec adds: the glyph set size, the fixed-point format, the angle resolution, the sound data limits, and the replay file limits.
1.3 THE console SHALL be the only place in the repository where these values are defined. Other packages SHALL import them.
1.4 THE console SHALL NOT import any other workspace package.
1.5 THE console SHALL NOT read DOM or browser globals, so that it runs unchanged in Node, browsers, hooks, and the MCP server.

### R2. Framebuffer, shades, and palettes
**User story:** As the web app and the MCP server, I want one fixed framebuffer format and one way to color it, so that every host shows the same pixels.

2.1 WHEN the renderer draws a scene, THE console SHALL return a framebuffer with exactly one entry per screen pixel, in row-major order, where every entry is a valid shade index. **(all inputs)**
2.2 THE renderer SHALL NOT throw for any value that matches the scene type, including scenes with out-of-range tile references, out-of-range coordinates, oversized sprite lists, and malformed HUD cells. **(all inputs)**
2.3 WHEN the renderer is given a target buffer to write into, THE console SHALL produce the same framebuffer as without one, whatever the target held before. **(all inputs)**
2.4 THE renderer SHALL NOT modify the scene it is given. **(all inputs)**
2.5 WHEN a framebuffer is converted to RGBA with a palette, THE console SHALL write, for every pixel, the palette color of that pixel's shade index with full opacity. **(all inputs)**
2.6 THE console SHALL export the built-in palettes from art-style.md, each with a snake_case id, and SHALL name Graveyard Green as the default (D-16).
2.7 THE renderer SHALL NOT take a palette as input, so that changing the palette never changes the framebuffer (console-spec.md).

### R3. Tile format
**User story:** As the camera, schema, and asset tooling, I want one exact tile byte format, so that tiles made anywhere render the same everywhere.

3.1 THE console SHALL define the tile format: an 8 × 8 tile at 2 bits per pixel with a fixed byte layout.
3.2 WHEN a tile's pixels are packed and then unpacked, THE console SHALL return the original pixels. WHEN a tile's bytes are unpacked and then packed, THE console SHALL return the original bytes. **(all inputs)**
3.3 THE console SHALL provide horizontal and vertical flips of a tile's pixels.

### R4. Layers and the background
**User story:** As an engine developer, I want a fixed layer order and a scrollable background, so that the scene builder only has to describe what is visible.

4.1 THE renderer SHALL draw the background layer first, then sprites, then the HUD.
4.2 WHILE the background map has a scroll offset, THE renderer SHALL show the map pixel at the screen position plus the scroll offset. **(all inputs)**
4.3 WHEN a screen pixel falls outside the background map, or the scene has no background map, THE renderer SHALL show the scene's backdrop shade at that pixel.
4.4 IF a background cell references a tile that is not in the tile bank, THEN THE renderer SHALL draw that cell as a blank tile, and the scene checker SHALL report the cell.
4.5 THE background map SHALL accept any width and height from one tile up to the background map size limit.
4.6 WHEN a HUD cell is empty, THE renderer SHALL leave the pixels below it unchanged. WHEN a HUD cell holds a tile or a glyph, THE renderer SHALL draw that tile or glyph opaquely over everything below. **(all inputs)**
4.7 IF a HUD cell holds a value that is neither empty, a valid tile reference, nor a valid glyph reference, THEN THE renderer SHALL treat the cell as empty, and the scene checker SHALL report it.

### R5. Sprites
**User story:** As an engine developer, I want sprites to follow the hardware rules exactly, so that games look the same on every phone and stay within the Game Boy-inspired limits.

5.1 WHEN a sprite pixel has shade index 0, THE renderer SHALL show the pixel below it (D-09). WHEN a sprite pixel has any other shade, THE renderer SHALL show that shade. **(all inputs)**
5.2 WHEN a sprite has its horizontal or vertical flip set, THE renderer SHALL draw its tile mirrored on that axis. **(all inputs)**
5.3 IF a scene lists more sprites than the per-screen sprite limit (D-08), THEN THE renderer SHALL consider only the first sprites in list order up to that limit. **(all inputs)**
5.4 IF more sprites cover one screen line than the per-line sprite limit (D-08), THEN THE renderer SHALL draw on that line only the first sprites in list order up to that limit. **(all inputs)**
5.5 WHEN two sprites overlap, THE renderer SHALL show the visible pixel of the sprite that comes earlier in the list. **(all inputs)**
5.6 WHEN a sprite is partly or fully off screen, THE renderer SHALL draw only its on-screen pixels and SHALL NOT throw. **(all inputs)**
5.7 THE console SHALL provide a helper that builds a 16 × 16 metasprite from 4 tiles, and WHEN the metasprite is flipped, THE rendered result SHALL equal the whole 16 × 16 image mirrored on that axis. **(all inputs)**
5.8 IF a sprite references a tile that is not in the tile bank, THEN THE renderer SHALL draw nothing for that sprite, and the scene checker SHALL report it.

### R6. Font and text
**User story:** As a player, I want titles, signs, and scores to show up as readable text, and as the schema, I want to know exactly which characters the console can draw.

6.1 THE console SHALL include a built-in 8 × 8 font with an exported glyph set and one fallback glyph. The font SHALL start from a public-domain 8 × 8 font that never came from a Nintendo product or other console ROM, credited in `NOTICE.md` (D-44, L-06 note).
6.2 THE font SHALL be a separate built-in bank that does not count against a cartridge's tile bank limit.
6.3 WHEN text is converted to glyphs, THE console SHALL return one glyph index per character, using the fallback glyph for any character outside the glyph set. **(all inputs)**
6.4 THE console SHALL provide a check that tells whether a string uses only characters in the glyph set, so that the schema can limit user text to it.
6.5 THE console SHALL treat text as data only. Nothing in a string is ever interpreted as a command or markup.

### R7. Input
**User story:** As a player on a phone or a keyboard, I want every press to register exactly once per frame, even a very short tap, so that controls feel reliable.

7.1 THE console SHALL define the input mask as 8 bits with a fixed bit for each button in console-spec.md.
7.2 WHEN any number is used as an input mask, THE console SHALL keep only the 8 button bits. **(all inputs)**
7.3 WHEN given the previous and current masks, THE console SHALL report the buttons newly pressed and newly released in this frame. **(all inputs)**
7.4 WHEN a button goes down and comes back up between two samples of the input latch, THE console SHALL report it as held in exactly the next sample. **(all inputs)**
7.5 WHILE any input source holds a button, THE input latch SHALL report the button as held in every sample. Repeated down events from the same source SHALL have no further effect. **(all inputs)**
7.6 WHEN the host releases all sources (for example, when the page is hidden), THE input latch SHALL report no held buttons from the next sample on, except presses latched since the last sample.
7.7 THE console SHALL export the keyboard map from console-spec.md as data, keyed by physical key code, so that the web app's keyboard adapter has no copy of it.
7.8 THE console SHALL export which buttons are reserved for the host (the pause menu) and a function that removes them from a mask before it reaches a simulation.

### R8. Fixed-point math
**User story:** As an engine developer, I want integer math that gives the same answer on every browser, so that the Link Cable never desyncs (D-13).

8.1 THE console SHALL define one fixed-point format: a 32-bit signed integer with a fixed number of fractional bits.
8.2 WHEN fixed-point values are added, subtracted, multiplied, or divided, THE console SHALL return the exact mathematical result rounded toward negative infinity and clamped to the 32-bit signed range. **(all inputs)**
8.3 IF a fixed-point division has a zero divisor, THEN THE console SHALL return the largest value for a positive dividend, the smallest value for a negative dividend, and zero for a zero dividend. **(all inputs)**
8.4 WHEN sine or cosine is requested for an integer angle, THE console SHALL return a fixed-point value from a built-in table, with the angle taken modulo one full turn. **(all inputs)**
8.5 THE console SHALL NOT call `Math.sin`, `Math.cos`, `Math.pow`, `Math.exp`, or any other floating-point function whose result can differ between JavaScript engines.

### R9. Seeded PRNG
**User story:** As an engine developer, I want randomness that is fully decided by the seed in the game state, so that the same seed always gives the same game.

9.1 WHEN the PRNG is advanced from a seed, THE console SHALL return a 32-bit unsigned value and the next 32-bit unsigned seed, and the same seed SHALL always give the same pair. **(all inputs)**
9.2 WHEN a random integer below a bound is requested, THE console SHALL return an integer from zero up to but not including the bound, for any bound within the supported range. **(all inputs)**
9.3 IF the requested bound is outside the supported range, THEN THE console SHALL clamp it to that range instead of throwing.
9.4 THE PRNG algorithm SHALL be frozen. Known-answer test vectors SHALL fail if its output ever changes.

### R10. Hashing
**User story:** As the engines, the Link Cable, and the golden tests, I want one fast 32-bit hash, so that two phones and a test can compare states and frames cheaply.

10.1 WHEN bytes or 32-bit words are hashed, THE console SHALL return a 32-bit unsigned integer, and the same input and seed SHALL always give the same hash. **(all inputs)**
10.2 THE word hash SHALL equal the byte hash of the same words in little-endian byte order. **(all inputs)**
10.3 WHEN exactly one word of a word list changes, THE word hash SHALL change. **(all inputs)**
10.4 THE hash SHALL match the published known-answer vectors of the chosen algorithm.

### R11. Audio
**User story:** As a player, I want music and sound effects that sound the same on every phone, and as an engine developer, I want audio that can never change the game.

11.1 THE console SHALL define the 4 audio channels of D-10 and an audio event type for note on, note off, and channel parameter changes, with every field an integer in a defined range.
11.2 THE console SHALL define the sound data formats: instruments, sound effects, music patterns, and a sound bank, with named limits.
11.3 WHEN the audio sequencer runs one frame, THE console SHALL return the next audio state and that frame's audio events, and the same state, commands, and sound bank SHALL always give the same result. **(all inputs)**
11.4 WHEN a sound effect plays, THE sequencer SHALL give it the effect's channel until the effect ends. WHEN the effect ends, THE channel SHALL return to exactly the state it would have had if the effect had never played. **(all inputs)**
11.5 WHILE a sound effect holds a channel, THE music SHALL keep advancing, so that music timing never depends on sound effects. **(all inputs)**
11.6 IF a command names a sound effect or music pattern that is not in the sound bank, THEN THE sequencer SHALL ignore the command and SHALL NOT throw. **(all inputs)**
11.7 THE sequencer SHALL emit only events whose fields are within their defined ranges, and at most a fixed number of events per channel per frame, for any sound bank and commands. **(all inputs)**
11.8 THE console SHALL provide a pure function that applies audio events to channel states, so that the web app's synth adapter and the tests read events the same way.
11.9 THE audio state SHALL be output only: the step/render contract SHALL NOT give game logic a way to read it.
11.10 THE console SHALL export a list of named sound effect presets in the sound effect format, so that templates and the genie can pick a sound by name (D-43). Every preset SHALL be within the sound data limits.

### R12. Step/render contract and headless runner
**User story:** As the engines, tests, hooks, and MCP server, I want one contract for a simulation and one way to run it headless, so that boot tests, golden tests, and replays all work the same way.

12.1 THE console SHALL define the step/render contract: a step from a state and an input mask to the next state and audio events, a render from a state to a framebuffer, and a hash of a state.
12.2 WHEN a simulation is run headless over an input log, THE console SHALL step once per input byte, record checkpoint hashes at a fixed interval and at the last frame, and return the final state. Two runs with the same simulation, initial state, and input log SHALL give the same checkpoints. **(all inputs)**
12.3 THE console SHALL provide a contract check that reports when a simulation is not deterministic, changes its input state, or renders differently for the same state.
12.4 THE runner SHALL NOT read the clock, and SHALL NOT depend on how fast the host runs.

### R13. Replay files (deferred to post-hackathon, D-48)
**Status:** specified, not built for the hackathon. Task group 11 is deferred and CR-P22 and CR-P23 are not run until it is scheduled. The replay limits stay in `LIMITS` (task 2.1 already added them).
**User story:** As a developer chasing a bug, I want to save a replay and run it in Node, so that a bug seen on a phone can be reproduced exactly.

13.1 THE console SHALL define the replay file format: format id, format version, cartridge id, engine version, seed, input log, checkpoint interval, and checkpoint hashes.
13.2 WHEN a valid replay file is encoded and then decoded, THE console SHALL return an equal replay file. **(all inputs)**
13.3 IF the text given to the replay decoder is too large, is not JSON, has a missing or invalid field, or has an unsupported version, THEN THE console SHALL return an error result with a reason and SHALL NOT throw. **(all inputs)**
13.4 WHEN a replay is verified against a simulation, THE console SHALL report success if every checkpoint hash matches, or else the first checkpoint whose hash differs. **(all inputs)**
13.5 THE console SHALL treat a replay file as untrusted input.

### R14. Determinism guard
**User story:** As the team, I want a machine check that stops non-deterministic code from entering simulation packages, so that we do not depend on reviewers spotting it.

14.1 THE lint step SHALL fail WHEN source code in `packages/console`, `packages/engines`, or `packages/link` uses the wall clock, `Math.random`, an engine-dependent floating-point `Math` function, the `**` operator, or timers.
14.2 THE lint step SHALL fail WHEN source code in `packages/console` uses a DOM or browser global.
14.3 THE guard SHALL be shown to work by a fixture that breaks each rule and is reported.

### R15. Performance
**User story:** As a player on a mid-range phone, I want smooth play, so that the game never stutters.

15.1 THE renderer SHALL draw a worst-case scene (full background, the per-screen sprite limit, full HUD) within its share of the frame budget in `docs/architecture.md` section 20. The time is measured by hand or in a later spec, not by a committed benchmark (D-49). It is a report, not a test gate.
15.2 THE renderer SHALL allocate nothing per frame WHEN the caller supplies a target buffer.

## Out of scope
- The canvas blitter, Web Audio synth adapter, touch and keyboard DOM adapters, host loop, snapshots, wake lock, and vibration. They live in `apps/web` (PWA shell spec and spec UI). This spec gives them pure helpers and data only.
- Engines, `GameState`, the scene builder, `hashGameState` serialization, rule evaluation, and collision (spec GS).
- Zod schemas for tiles, sound data, palettes, and text inside cartridges. Spec GS writes them from this spec's types and limits.
- Level size limits for recipes (spec GS). This spec only sets the background map ceiling the renderer accepts.
- Cartridge encoding, ids, and compression (spec CF). A replay file holds the cartridge id as an opaque string.
- Camera dithering and the camera portrait size (spec CS).
- The replay codec and verifier (R13), deferred to post-hackathon (D-48).
- Running the render determinism check in Chromium and WebKit. This spec produces the scene corpus and Node hashes; the Playwright cross-engine layer runs them later.
- The `console-spec.md` sync hook (planned separately).
- Hardware features this console does not have: a window layer, sprites drawn behind the background, per-sprite palettes, mid-frame (raster) effects, sprite scaling or rotation, recorded samples, stereo panning, and music made of several chained patterns.
