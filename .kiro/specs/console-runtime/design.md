# Design: console-runtime (CR)

**Status:** approved, 2026-11-13.
**Requirements:** [requirements.md](requirements.md).
**Follows:** `docs/architecture.md` sections 5 (package exports, D-24), 7 (runtime and frame loop), 17 (testing), 19 (versioning), and 20 (budgets). This design keeps the shapes in those sections. It adds detail and no new package edges, so the architecture doc needs no change before implementation. This spec closes architecture section 23 rows 5 and 18. `console-spec.md` was updated on 2026-11-13, before the build, to match D-39 to D-42.

## Overview
`packages/console` is a dependency-free TypeScript package. Every export is either a constant, a type, or a pure function. Nothing in it reads the clock, the DOM, or `Math.random`, and nothing in it allocates per frame when the caller passes buffers in.

## Architecture

The console is one dependency-free package. Its modules are pure functions and data, so the same code runs in the browser, in Node tests, in hooks, and in the MCP server.

```
packages/console/
  package.json            name @retrogenie/console; exports "." and "./testing"
  src/
    limits.ts             LIMITS and other constants
    result.ts             Result<T, E>
    framebuffer.ts        Shade, Framebuffer, createFramebuffer, toRgba
    palette.ts            Palette, PALETTES, DEFAULT_PALETTE_ID
    tile.ts               packTile, unpackTile, tilePixel, flipPixelsX, flipPixelsY
    font.ts               GLYPHS, FALLBACK_GLYPH, textToGlyphs, isRenderableText
    font-data.ts          the 96 glyphs as readable row strings
    scene.ts              Scene, Sprite, BackgroundMap, HUD helpers, metaSprite, checkScene
    render.ts             renderScene
    input.ts              BUTTON, mask helpers, KEY_MAP, host-reserved buttons
    input-latch.ts        InputLatch and its reducer functions
    fx.ts                 fixed-point arithmetic
    fx-trig.ts            fxSin, fxCos, SIN_TABLE
    rng.ts                rngNext, rngInt
    hash.ts               hashBytes, hashWords
    audio/types.ts        channels, AudioEvent, ChannelState, sound data types
    audio/channel-state.ts  initialChannelStates, applyAudioEvents
    audio/sequencer.ts    AudioState, initialAudioState, audioStep
    audio/presets.ts      SFX_PRESETS, named sound effect presets (D-43)
    sim.ts                Simulation, StepResult, runFrames, checkSimulationContract
    replay.ts             (deferred, D-48) ReplayFile, encodeReplay, decodeReplay, verifyReplay
    base64url.ts          (deferred, D-48) internal codec for replay inputs (not exported)
    index.ts              named re-exports
    testing/              fast-check arbitraries and fixture simulations
  scripts/
    gen-sin-table.ts      one-off generator for SIN_TABLE (not simulation code)
    font-preview.ts       prints the font as text for human review
    render-corpus.ts      writes the cross-engine render corpus (task 8.6)
```

**Dependencies.** No runtime dependencies. Dev dependencies: TypeScript, Vitest, fast-check, Biome, `tsx` for scripts. `fast-check` is also an optional peer dependency, because only the `./testing` entry imports it. Other packages' tests (GS, CS) import `@retrogenie/console/testing`.

**Consumers** (from architecture section 5): `schema` imports constants and data-format types only. `engines`, `camera`, `apps/web`, the MCP server, and `tests/` import anything. `engines` re-exports `rngNext` and builds `hashGameState` on `hashWords` for `link` (D-24).

## Components and Interfaces

### Constants (R1)
One frozen object, `LIMITS`, with camelCase keys. Values marked "console-spec" come from `console-spec.md` and `decisions.md`. Values marked "new" are set by this spec and were added to `console-spec.md` on 2026-11-13 (O-7).

| Key | Value | Source |
|---|---|---|
| `screenWidth`, `screenHeight` | 160, 144 | console-spec, L-03 |
| `framebufferSize` | 23,040 | derived |
| `tileSize` | 8 | console-spec |
| `screenTilesX`, `screenTilesY` | 20, 18 | derived |
| `shadeCount` | 4 | console-spec, L-03 |
| `tileBytes` | 16 | derived (64 pixels × 2 bits) |
| `tileBankMax` | 256 | console-spec (proposed there; settled here, D-40, decided) |
| `spritesPerScreen`, `spritesPerLine` | 40, 10 | D-08 |
| `entitySpriteSizes` | [8, 16] | D-08 |
| `mapMaxTiles` | 256 per axis | console-spec "level size" (proposed there; see O-8) |
| `fps` | 60 | console-spec |
| `buttonCount` | 8 | console-spec, L-03 |
| `audioChannels` | 4 | D-10 |
| `glyphCount` | 96 (95 printable ASCII plus a fallback) | new, D-42 below |
| `fxFractionBits` | 8 | new (D-13 picked fixed-point; this spec picks the format) |
| `angleSteps` | 256 per full turn | new |
| Sound data limits | see section 9 | new |
| Replay limits | see section 12 | new |

Other constants: `BUTTON` bit values, `BUTTON_ORDER`, `HOST_RESERVED_BUTTONS`, `KEY_MAP`, `PALETTES`, `DEFAULT_PALETTE_ID`, `HUD_EMPTY`, `HUD_TILE_BASE`, `HUD_GLYPH_BASE`, `FX_ONE`, `FX_MAX`, `FX_MIN`, `CHANNEL`.

`Result<T, E>` is `{ ok: true; value: T } | { ok: false; error: E }`. It lives here because console has no dependencies; `schema` can reuse it instead of declaring its own.

### Framebuffer, shades, palettes (R2)
```ts
type Shade = 0 | 1 | 2 | 3;               // 0 lightest, 3 darkest
type Framebuffer = Uint8Array;            // length LIMITS.framebufferSize, index y * 160 + x
type Rgb = number;                        // 0xRRGGBB
type Palette = readonly [Rgb, Rgb, Rgb, Rgb];
interface PaletteDef { readonly id: string; readonly name: string; readonly colors: Palette }

createFramebuffer(): Framebuffer
toRgba(fb: Framebuffer, palette: Palette, out?: Uint8ClampedArray): Uint8ClampedArray
```
- `toRgba` writes 4 bytes per pixel (R, G, B, 255). Entries above 3 cannot come from `renderScene`; if a hand-made buffer has one, `toRgba` uses `value & 3` so it stays total. The web blitter may use its own `Uint32Array` lookup for speed, but the MCP server's `render_frame` and the tests use `toRgba`, so there is one reference.
- `PALETTES` is an array, in this order, with the colors from `art-style.md`: `graveyard_green` (default, D-16), `haunted_purple`, `pumpkin_dusk`, `bone_white`. Skins (spec GS) pick a palette by id (open point O-5).
- `renderScene` has no palette parameter (R2.7).

### Tile format (R3)
- A tile is 16 bytes. Pixels are in row-major order, 4 pixels per byte, and the first pixel of each group sits in the high 2 bits. Pixel `i` (0 to 63) is `(bytes[i >> 2] >> (6 - 2 * (i & 3))) & 3`. Each row is 2 bytes.
- This is a simple linear layout, not the planar layout of real handhelds. The project is not an emulator, and the linear layout is easier for the camera and asset tools to write.
- `packTile(pixels: ArrayLike<number>) -> Uint8Array(16)` uses `pixels[i] & 3`, so it is total. `unpackTile(bytes, offset = 0) -> Uint8Array(64)`. `tilePixel(bank, tile, px, py) -> Shade` reads one pixel without unpacking.
- A tile bank is a `Uint8Array` of packed tiles back to back. Tile `t` starts at byte `16 * t`.
- `flipPixelsX` and `flipPixelsY` mirror a 64-pixel array. The renderer flips by index arithmetic and does not call them; they exist for tools and tests.

### Scene and layers (R4, R5)
```ts
interface Sprite {
  readonly x: number; readonly y: number;   // top-left, screen pixels
  readonly tile: number;                    // index into the tile bank
  readonly flipX: boolean; readonly flipY: boolean;
}
interface BackgroundMap {
  readonly widthTiles: number; readonly heightTiles: number;  // 1 to LIMITS.mapMaxTiles
  readonly cells: Uint8Array;               // widthTiles * heightTiles tile indices, row-major
  readonly scrollX: number; readonly scrollY: number;         // pixels, any integer
}
interface Scene {
  readonly tiles: Uint8Array;               // tile bank
  readonly backdrop: Shade;
  readonly background?: BackgroundMap;
  readonly sprites: readonly Sprite[];
  readonly hud?: Uint16Array;               // LIMITS.screenTilesX * screenTilesY cells
}
renderScene(scene: Scene, target?: Framebuffer): Framebuffer
```

**Number handling.** Every numeric field is read with ToInt32 (`| 0`), so fractions, `NaN`, and huge values map to one defined integer on every engine. Engines should pass integers from `fxFloor`; `checkScene` reports anything else.

**Layer order (D-39, decided).** For each pixel, back to front:
1. **Backdrop and background.** The map pixel at `(x + scrollX, y + scrollY)` is shown if it falls inside `[0, widthTiles * 8) × [0, heightTiles * 8)`. Otherwise the backdrop shade is shown. No wrap-around: engines clamp their camera. A background with a size outside 1 to `mapMaxTiles`, or with a `cells` array of the wrong length, is ignored and reported. A cell whose tile is not in the bank draws as shade 0 (a blank tile).
2. **Sprites.**
   - Only `sprites[0 .. spritesPerScreen - 1]` are considered (R5.3).
   - A sprite is *eligible on line y* when `sy <= y < sy + 8` and its box overlaps the screen horizontally (`sx < 160` and `sx + 8 > 0`). On each line, only the first `spritesPerLine` eligible sprites in list order are drawn (R5.4). Sprites that are fully off screen horizontally do not use up the line budget.
   - A sprite pixel with shade 0 is transparent (D-09).
   - Where sprites overlap, the earlier one in the list wins (R5.5).
   - A sprite whose tile is not in the bank draws nothing.
   - The engine's scene builder decides which entities to drop or flicker when it is over budget (architecture section 8). The renderer's caps are the hardware backstop.
3. **HUD.** A grid of `screenTilesX × screenTilesY` cells over the whole screen. Cell values:
   - `HUD_EMPTY` (0): transparent.
   - `HUD_TILE_BASE + t` (0x100 + t, t from 0 to 255): an opaque tile from the bank.
   - `HUD_GLYPH_BASE + g` (0x200 + g, g from 0 to 95): an opaque font glyph.

   Any other value is treated as empty and reported. A non-empty HUD cell covers all 64 of its pixels, including shade 0 (open point O-4), so text stays readable over busy backgrounds. A HUD tile cell whose tile is not in the bank draws as an opaque blank tile (shade 0), the same as a background cell; this is not reported by `checkScene` in v1. A HUD array of the wrong length is ignored and reported.

**Helpers.**
- `hudTile(t)`, `hudGlyph(g)`, and `withHudText(hud, col, row, text) -> Uint16Array` (returns a copy; text clips at the row end and never wraps).
- `metaSprite(x, y, tiles: readonly [tl, tr, bl, br], flipX, flipY) -> Sprite[]` returns 4 sprites in screen order: top-left, top-right, bottom-left, bottom-right. With `flipX`, the left and right tiles swap and each sprite sets `flipX`. `flipY` works the same way for rows. A 16 × 16 entity uses 2 of the per-line budget on each line it covers.
- `checkScene(scene) -> SceneIssue[]` is for engine tests and the MCP server, not for players. Issue codes:

  | Code | Meaning |
  |---|---|
  | `tile_bank_partial` | bank length not a multiple of 16 |
  | `tile_bank_too_large` | more than `tileBankMax` tiles |
  | `background_size` | map size out of range |
  | `background_cells_length` | `cells` length does not match the map size |
  | `background_tile_missing` | a cell names a tile that is not in the bank |
  | `sprite_tile_missing` | a sprite names a tile that is not in the bank |
  | `not_integer` | a coordinate or scroll value is not an integer |
  | `sprites_over_screen_limit` | more sprites than `spritesPerScreen` (warning) |
  | `sprites_over_line_limit` | more eligible sprites than `spritesPerLine` on a line, with the line number (warning) |
  | `hud_length` | HUD array has the wrong length |
  | `hud_cell_invalid` | a HUD cell value is not empty, a tile, or a glyph |

**Algorithm.** A scanline renderer: for each line, fill from the background or backdrop, select that line's eligible sprites, draw them from last to first so earlier sprites end on top, then overwrite HUD cells. It writes into `target` if given (R15.2), or else into a new buffer. Every pixel is written on every call, so the old contents of `target` never show through (R2.3).

### Font and text (R6)
- `GLYPHS` is the string of the 95 printable ASCII characters, U+0020 to U+007E, in code order. Glyph `g` is the character `0x20 + g`. Glyph 95 is `FALLBACK_GLYPH`, a small hollow box. That gives 96 glyphs (D-42, decided).
- The font is a separate built-in bank (D-40, decided). It never counts against `tileBankMax`.
- Source (D-44): glyphs 0 to 94 start from `font8x8_basic` by Daniel Hepper (public domain), converted once to row strings and retouched where a glyph reads poorly at 160 × 144. The fallback box is drawn by us. `NOTICE.md` credits the source.
- `font-data.ts` stores each glyph as 8 strings of 8 characters (`.` for shade 0, `#` for shade 3), so a reviewer can read the art in the diff. It is packed into a 1,536-byte tile bank once, at module load, by a pure function. Ink is shade 3 on shade 0.
- `textToGlyphs(text) -> Uint8Array` gives one glyph per Unicode code point (iterated with `for...of`). Any code point outside `GLYPHS`, including newlines, control characters, and emoji, becomes the fallback glyph.
- `isRenderableText(text) -> boolean` is true when no code point needs the fallback. Spec GS uses it in the Zod schema for titles, signs, and dialogue.
- Text is never parsed. There is no markup, and there are no escape codes.

### Input (R7)
```ts
const BUTTON = { right: 0x01, left: 0x02, up: 0x04, down: 0x08, a: 0x10, b: 0x20, select: 0x40, start: 0x80 } as const;
const BUTTON_ORDER = ["right", "left", "up", "down", "a", "b", "select", "start"] as const;
toMask(n) = (n | 0) & 0xff
pressedEdges(prev, cur) = toMask(cur) & ~toMask(prev) & 0xff
releasedEdges(prev, cur) = toMask(prev) & ~toMask(cur) & 0xff
isDown(mask, button) -> boolean
HOST_RESERVED_BUTTONS = BUTTON.start
toSimMask(mask) = toMask(mask) & ~HOST_RESERVED_BUTTONS & 0xff
```
- **Start and Select (D-41, decided).** Start opens the host's pause menu. The host passes every sampled mask through `toSimMask` before it logs the mask and steps, so simulations never see Start. Select reaches the game and is free for game use. The input log stores the masks the simulation actually received, so replays are exact.
- **Keyboard map (D-41, decided).** `KEY_MAP` is an array of `[code, buttonName]` pairs, using `KeyboardEvent.code` values so the physical layout is the same on QWERTY and AZERTY:

  | Button | Codes |
  |---|---|
  | `up` | `ArrowUp`, `KeyW` |
  | `down` | `ArrowDown`, `KeyS` |
  | `left` | `ArrowLeft`, `KeyA` |
  | `right` | `ArrowRight`, `KeyD` |
  | `a` | `KeyX`, `KeyK` |
  | `b` | `KeyZ`, `KeyJ` |
  | `start` | `Enter`, `NumpadEnter` |
  | `select` | `ShiftLeft`, `ShiftRight` |

  `buttonForKeyCode(code) -> ButtonName | undefined` looks a code up.
- **Input latch** (`input-latch.ts`). This is a pure state machine that the web adapter drives from pointer and key events:
  ```ts
  interface InputLatch { readonly sources: readonly (readonly [string, ButtonName])[]; readonly latched: number }
  emptyLatch: InputLatch
  latchDown(latch, sourceId, button) -> InputLatch   // e.g. "key:KeyW", "pointer:17"
  latchUp(latch, sourceId) -> InputLatch
  latchReleaseAll(latch) -> InputLatch
  latchSample(latch) -> readonly [mask: number, next: InputLatch]
  ```
  - Held buttons are the OR of all active sources.
  - `latchDown` adds the source, or changes its button if the source already exists (a finger sliding to another button). It also ORs the button into `latched`. A repeated down from the same source on the same button changes nothing, so key auto-repeat is harmless.
  - `latchSample` returns `held | latched` and clears `latched`. A tap that starts and ends between two samples therefore shows up in exactly one frame.

### Fixed-point math (R8)
- **Format.** Q23.8 in an int32: `FX_ONE = 256`, `FX_MAX = 2^31 - 1`, `FX_MIN = -2^31`. One unit is 1/256 pixel, and the range is about ±8.4 million pixels, far beyond the largest map (2,048 pixels).
- **Semantics.** All arguments are read with ToInt32. Results are exact, rounded toward negative infinity, then clamped to `[FX_MIN, FX_MAX]`. Saturating instead of wrapping means a runaway velocity pins an entity at the edge instead of teleporting it to the far side.

  | Function | Result |
  |---|---|
  | `fxFromInt(n)` | `clamp(n * 256)` |
  | `fxFloor(a)` | `a >> 8` (an integer, floored) |
  | `fxAdd(a, b)`, `fxSub(a, b)` | `clamp(a ± b)` |
  | `fxMul(a, b)` | `clamp(floorDiv(a * b, 256))` |
  | `fxDiv(a, b)` | `clamp(floorDiv(a * 256, b))`; if `b = 0`: `FX_MAX` for `a > 0`, `FX_MIN` for `a < 0`, `0` for `a = 0` |

- **Exactness.** `a * b` can reach 2^62, beyond the 2^53 range where doubles are exact. `fxMul` uses a fast path when both values are below 2^26 in magnitude, and otherwise an exact path (BigInt, or splitting into 16-bit halves). `fxDiv` corrects the floating-point quotient with an exact remainder check. CR-P15 compares both against a BigInt reference over the full int32 range. A slip here is exactly the kind of bug the property test should catch.
- **Trig.** Angles are integers with 256 steps per turn, reduced with `& 255`. `fxSin(angle)` reads `SIN_TABLE`, 256 Q8 entries in [-256, 256]. `fxCos(a) = fxSin(a + 64)`. The table is a literal in `fx-trig.ts`, generated once by `scripts/gen-sin-table.ts` from the first quarter (0 to 64, `Math.round(256 * sin)`) by mirroring, so `sin(128 - a) = sin(a)` and `sin(a + 128) = -sin(a)` hold exactly. `Math.sin` runs only in that script and in a test, never at runtime.
- **Not provided:** square root, atan2, and exponentials. Engines compare squared distances. Adding a helper is a change to this spec.

### Audio (R11)

#### Channels and events
`CHANNEL = { pulse1: 0, pulse2: 1, wave: 2, noise: 3 }` (D-10). Pitch is in 1/16 semitone units from 0 to 2047, so `pitch / 16` is a MIDI note number. The web adapter converts pitch to Hz (it may use `Math.pow`, because it is not simulation code). For the noise channel, pitch sets the noise clock.

```ts
type AudioEvent =
  | { type: "note_on"; channel: Channel; pitch: number; volume: number }   // starts or restarts a note
  | { type: "note_off"; channel: Channel }
  | { type: "set_pitch"; channel: Channel; pitch: number }                // sweeps and slides
  | { type: "set_volume"; channel: Channel; volume: number }              // envelopes, 0 to 15
  | { type: "set_duty"; channel: 0 | 1; duty: 0 | 1 | 2 | 3 }             // 12.5, 25, 50, 75 %
  | { type: "set_wave"; samples: readonly number[] }                      // channel 2; 32 values, 0 to 15
  | { type: "set_noise_mode"; mode: 0 | 1 };                              // channel 3; long or short noise
```
- **Timing.** All events returned by one step belong to that step's frame, in array order. The adapter plays them at the audio-clock time of that frame plus a fixed latency (the latency value is set by spec UI). Audio never feeds back into the simulation (R11.9).
- **Channel state.** `ChannelState = { on, pitch, volume, duty, wave, noiseMode }`. `initialChannelStates()` returns 4 silent channels (off, pitch 0, volume 0, duty 2, flat wave of 8s, mode 0). `applyAudioEvents(states, events) -> states` folds events into channel states. It is the reference the adapter and the tests share (R11.8).
- **Events per frame.** At most `audioEventsPerChannelMax = 4` per channel per frame.

#### Sound data (types here; Zod schemas in spec GS)
```ts
interface Instrument {
  volume: number;                                   // 0..15, start volume
  envelope: { dir: -1 | 0 | 1; period: number };    // volume ±1 every `period` frames; 0 = constant
  duty: 0 | 1 | 2 | 3;                              // pulse channels
  wave: readonly number[];                          // wave channel: 32 samples, 0..15
  noiseMode: 0 | 1;                                 // noise channel
  sweep: { delta: number; period: number };         // pulse 1 only: pitch ± delta every `period` frames
}
interface Sfx { channel: Channel; instrument: Instrument; steps: readonly { pitch: number; frames: number }[] }
interface MusicTrack { instrument: Instrument; cells: readonly number[] }  // pitch, CELL_HOLD (-1), or CELL_REST (-2)
interface MusicPattern { rowFrames: number; rows: number; tracks: readonly [MusicTrack, MusicTrack, MusicTrack, MusicTrack] }
interface SoundBank { sfx: readonly Sfx[]; music: readonly MusicPattern[] }
```
In an `Sfx` step, `pitch` is a pitch or `CELL_REST`. Recipe audio slots (spec GS) refer to sound effects and patterns by index into the bank.

**Presets (R11.10, D-43).** `SFX_PRESETS: readonly { id: string; sfx: Sfx }[]` is an array, so order is fixed. Ids are snake_case: `pickup_coin`, `jump`, `laser`, `explosion`, `hit`, `power_up`, `blip`, named after the classic sfxr categories. They are our own data, tuned by ear in our format; no sfxr code or parameters are used, because sfxr renders samples outside the 4 channels. Spec GS decides how a recipe copies a preset into its bank, and spec AI lets the genie pick one by id.

| Limit | Value |
|---|---|
| `sfxPerBankMax`, `musicPerBankMax` | 32, 8 |
| `sfxStepsMax`, `sfxStepFramesMax` | 32 steps, 1 to 255 frames each |
| `musicRowsMax`, `rowFramesMax` | 64 rows, 1 to 60 frames per row |
| `pitchMax`, `volumeMax` | 2047, 15 |
| `envelopePeriodMax`, `sweepPeriodMax` | 15 frames each |
| `sweepDeltaMax` | ±64 pitch units |
| `waveSamples`, `waveLevels` | 32, 16 |

The sequencer is total: any number outside a range is clamped (fields read with ToInt32), missing track cells count as `CELL_HOLD`, and a wave with the wrong length is padded or cut to 32 samples. Rejecting bad data is the schema's job at the cartridge boundary.

#### Sequencer
```ts
type AudioCommand =
  | { type: "play_sfx"; sfx: number }
  | { type: "play_music"; music: number }
  | { type: "stop_music" }
  | { type: "silence" };                          // stops music and every sound effect
audioStep(state: AudioState, commands: readonly AudioCommand[], bank: SoundBank)
  -> { state: AudioState; events: readonly AudioEvent[] }
```
Each frame, in this order:
1. Apply the commands in array order.
   - `play_music` starts the pattern from row 0, even if it is already playing.
   - `play_sfx` takes the effect's channel and replaces any effect already on that channel.
   - An unknown index is ignored (R11.6).
2. Advance the music by one frame, whether or not its channels are borrowed (R11.5). A row starts every `rowFrames` frames. A pitch cell is a note-on with the track instrument's start volume, and it restarts the envelope and sweep. `CELL_REST` is a note-off. `CELL_HOLD` continues. The pattern loops after `rows` rows.
3. Advance each sound effect by one frame. An effect started in frame `f` with total length `L` (the sum of its step frames) holds its channel in frames `f` to `f + L - 1`. On its first frame it emits a full channel setup (parameters, then a note-on or note-off), so its channel state does not depend on what played before.
4. In frame `f + L`, the channel goes back to the music voice. The sequencer emits a full resync to the music voice's current state: parameters, pitch, volume, and on or off. If no music is playing, it emits a note-off (R11.4).
5. For each channel, emit only the events needed to move the channel's last emitted state to the owner's current state, plus a note-on when a note restarts.

`AudioState` sits inside each engine's `GameState`, so it is part of the deterministic state, and spec GS decides whether `hashGameState` includes it. Engines must never branch on it; spec GS adds a check for that. The console exposes no read accessors on it (R11.9).

### Seeded PRNG and hashing (R9, R10)
- **PRNG: mulberry32.** It has one 32-bit state, so the seed is a plain number in `GameState`; any seed works, including 0; the period is 2^32; and it uses only `Math.imul`, shifts, and xor, which are exact on every engine.
  ```
  rngNext(seed): s = (seed + 0x6D2B79F5) | 0
                 t = Math.imul(s ^ (s >>> 15), 1 | s)
                 t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
                 return [(t ^ (t >>> 14)) >>> 0, s >>> 0]
  rngInt(seed, n): n' = clamp(n | 0, 1, 65536); [v, s] = rngNext(seed)
                   return [Math.floor((v * n') / 4294967296), s]   // exact: v * n' < 2^48
  ```
  The bias of `rngInt` is below n'/2^32, which is fine for games. The next seed always differs from the seed, because the increment is odd. Known-answer vectors are frozen in a unit test (R9.4).
- **Hash: MurmurHash3 x86 32-bit.** It is well known, uses only `Math.imul` and shifts, and has published test vectors (R10.4). `hashBytes(bytes, seed = 0)` is the standard algorithm. `hashWords(words, seed = 0)` reads each word with ToUint32 and hashes its little-endian bytes, without allocating. For a fixed length, each block step of MurmurHash3 is a bijection of the running hash, so changing exactly one word always changes the result (R10.3, CR-P18). Golden framebuffer tests use `hashBytes(framebuffer)`.

### Step/render contract and runner (R12)
```ts
interface StepResult<S> { readonly state: S; readonly audio: readonly AudioEvent[] }
interface Simulation<S> {
  step(state: S, buttons: number): StepResult<S>;   // pure; must not modify `state`
  render(state: S, target?: Framebuffer): Framebuffer;
  hash(state: S): number;                           // u32, fixed-order serialization
}
interface Checkpoint { readonly frame: number; readonly hash: number }

runFrames<S>(sim, initial: S, inputs: Uint8Array, opts: { checkpointEvery: number })
  -> { final: S; frames: number; checkpoints: readonly Checkpoint[] }
checkSimulationContract<S>(sim, makeInitial: () => S, inputs, opts) -> readonly ContractViolation[]
```
- **Contract rules.**
  - One step is one frame of 1/60 s.
  - `buttons` is the 8-bit mask the simulation receives, already passed through `toSimMask` by the host.
  - `step` must not modify its input, so the host can keep snapshots and tests can re-run a step.
  - `render` depends only on the state.
  - Engines implement this as `stepGame`, `renderGame`, and `hashGameState` (architecture section 5).
- **Frame numbering.** Frame `k` is the state after `k` steps, so frame 0 is the initial state. Checkpoints are taken at every `k` from 0 to `n` with `k % checkpointEvery === 0`, plus `k = n` if it is not already one. `checkpointEvery` is clamped to 1 to 65,535.
- **`checkSimulationContract`** runs the log twice from two fresh initial states and reports:
  - `nondeterministic`: checkpoint hashes differ between the runs;
  - `mutated_input`: the hash of a state changed after `step` was called on it;
  - `render_unstable`: rendering the same checkpoint state twice gave different framebuffers.

  Spec GS runs it on every engine and template.
- **Fixtures** (in `./testing`):
  - `chainSim`: the state is one word, and `step` returns `hashWords([state, buttons, rngValue])`, so any input change changes every later state;
  - `mutatingSim` and `flakySim`: broken on purpose, to prove the checker catches them.

### Replay files (R13) (deferred to post-hackathon, D-48)
Specified here and not built for the hackathon. No task builds `replay.ts`, CR-P22, or CR-P23 until it is scheduled. The replay limits are already in `LIMITS`.
```ts
interface ReplayFile {
  readonly kind: "retrogenie_replay";
  readonly version: 1;
  readonly cartridgeId: string;      // 1..64 chars of [A-Za-z0-9_-]; a CF id or a template id
  readonly engineVersion: number;    // integer >= 1 (D-36)
  readonly seed: number;             // u32
  readonly inputs: Uint8Array;       // one mask per frame, length <= replayFramesMax
  readonly checkpointEvery: number;  // 1..65535
  readonly checkpoints: readonly Checkpoint[];  // frames strictly increasing, each <= inputs.length
}
encodeReplay(r: ReplayFile) -> string                       // JSON, fixed key order, inputs as base64url
decodeReplay(text: unknown) -> Result<ReplayFile, ReplayError>
verifyReplay<S>(sim, initial: S, r: ReplayFile)
  -> { ok: true } | { ok: false; frame: number; expected: number; actual: number }
```
- **Limits.** `replayTextMax` is 1,048,576 characters, `replayFramesMax` is 216,000 frames (one hour), and `replayCheckpointsMax` is 4,096.
- **Decoding.** `decodeReplay` checks the size before parsing. It catches `JSON.parse` errors, accepts only plain objects, rejects unknown keys, and checks every field. Error codes: `too_large`, `not_json`, `bad_shape`, `bad_field` (with the field name), `unsupported_version`. It never throws (R13.3).
- **Caller's job.** The caller builds `initial` from the cartridge and seed through `engines` and `cartridge`. Console cannot import those, and does not need to.
- **Validator.** The validator is hand-written, about 60 lines, because console has no runtime dependencies (open point O-6). CR-P22 covers it.

### Determinism guard (R14)
- Biome `style/noRestrictedGlobals`, in an override scoped to `packages/{console,engines,link}/src/**`, bans `Date`, `performance`, `setTimeout`, `setInterval`, `requestAnimationFrame`, and `crypto`. For `packages/console/src/**` it also bans `window`, `document`, `navigator`, `self`, and `localStorage`.
- A Biome GritQL plugin (`biome-plugins/determinism.grit`) reports:
  - `Math.random`;
  - `Math.{sin, cos, tan, asin, acos, atan, atan2, sinh, cosh, tanh, asinh, acosh, atanh, pow, exp, expm1, log, log1p, log2, log10, cbrt, hypot, sqrt}`;
  - the `**` operator.
- `Math.sqrt` is banned as well, to keep the rule simple. The allowed `Math` functions are `floor`, `ceil`, `trunc`, `round`, `abs`, `min`, `max`, `sign`, `imul`, and `clz32`.
- **Fallback.** If the pinned Biome version cannot scope plugins by path, a Vitest test in `tests/determinism-guard.test.ts` scans the same paths for the same tokens (open point O-11).
- **Self-test.** `lint-fixtures/determinism-bad.ts` breaks each rule, and a script asserts that each break is reported (R14.3).
- **Limit.** The check is syntactic, so aliasing (`const m = Math; m.sin(x)`) can slip past. Code review and the golden and replay tests are the second line.

## Data Models

The main data types, with the section that defines each one. Every type is plain data: typed arrays for pixels and tiles, integers for fixed-point and masks, and frozen constants for limits. Zod schemas for recipe-side data live in `packages/schema` (spec GS).

| Type | Shape | Defined in |
|---|---|---|
| `Framebuffer` | `Uint8Array` of 23,040 shade indices, row-major | Components: Framebuffer |
| `Palette`, `PaletteDef` | 4 colors as `0xRRGGBB`, plus a snake_case id | Components: Framebuffer |
| `Tile bank` | `Uint8Array`, 16 bytes per tile, up to 256 tiles | Components: Tile format |
| `Scene`, `Sprite`, `BackgroundMap` | Tile bank, backdrop shade, optional map and scroll, sprite list, optional HUD | Components: Scene and layers |
| `HUD cell` | `Uint16`: 0 empty, `0x100 + t` tile, `0x200 + g` glyph | Components: Scene and layers |
| `SceneIssue` | `{ code, detail }` from `checkScene` | Components: Scene and layers |
| `ButtonMask`, `InputLatch` | 8-bit mask; sources and latched bits | Components: Input |
| Fixed-point value | int32 with 8 fractional bits (Q23.8) | Components: Fixed-point math |
| `AudioEvent`, `ChannelState`, `AudioState` | Event union; per-channel state; sequencer state | Components: Audio |
| `Instrument`, `Sfx`, `MusicPattern`, `SoundBank` | Sound data with named limits | Components: Audio |
| `Simulation<S>`, `StepResult<S>`, `Checkpoint` | Step, render, and hash contract; checkpoint frame and hash | Components: Step/render contract |
| `ReplayFile` | Cartridge id, engine version, seed, input bytes, checkpoints | Components: Replay files |
| `Result<T, E>` | Tagged union for rejected input | Components: Constants |

## Error Handling
The console never shows anything to players. It has no UI. Its rule is: be total inside the simulation, and reject only at trust boundaries.

| Input | What happens | What stays unchanged | Who sees it |
|---|---|---|---|
| Scene with bad references, sizes, or numbers | Renders with blanks or the backdrop; `checkScene` lists the issues | The scene object | Engine tests and the MCP server read `checkScene`. Players see a blank tile, never a crash. |
| Fixed-point overflow, divide by zero | Saturates; defined results | Inputs | Nobody; game logic stays in range by design |
| `rngInt` bound out of range | Clamped to 1 to 65,536 | Seed semantics | Nobody |
| Input numbers outside 8 bits | Reduced with `& 0xff` | n/a | Nobody |
| Unknown sound effect or music index, out-of-range sound data | Command ignored, values clamped | Audio state apart from valid commands | Nobody; the schema rejects bad sound data before it gets here |
| Malformed, oversized, or future-version replay text | `Result` error with a code | Nothing is created | The developer or tool that loaded it. Bug replay UX belongs to spec LC and spec UI. |
| Simulation that breaks the contract | `checkSimulationContract` lists violations | n/a | Spec GS tests, which fail |

## Versioning (architecture section 19)
The renderer, fixed-point functions, `SIN_TABLE`, the PRNG, the hash, the audio sequencer, and the replay format are frozen once spec GS ships golden hashes. A change that alters any output for an existing input must ship as a new, separately named behavior that engines select by `engineVersion` (D-36). Old behavior stays, so old cartridges and replays keep their hashes. Known-answer tests (PRNG, hash, sine table, golden scene hashes, render corpus) fail on any accidental change. A replay `version` above 1 is rejected as `unsupported_version`.

## Performance (R15)
- **Budget.** `stepGame` plus `renderGame` get 4 ms per frame on a mid-range phone (architecture section 20). This design budgets `renderScene` at 1 ms median in Node on a dev laptop for the worst-case scene: a full background, 40 sprites, a full HUD, and every line at the sprite limit. That leaves headroom on a phone 2 to 3 times slower.
- **Measurement.** No committed benchmark (D-49). Measure by hand with a worst-case scene when needed. It is not a gate.
- **Allocations.** Per call there is one small array of selected sprite indices for each line, reused across lines; with a `target` given, there are no typed-array allocations (R15.2).

## Correctness Properties
All property tests are `*.prop.test.ts` in `packages/console/src`, run once with `vitest run`, headless in Node. Each test name starts with its ID. Default 100 runs; the renderer tests use 200.

| ID | Property (for all ...) | Validates | Generators |
|---|---|---|---|
| CR-P1 | For any scene, including broken references, extreme integers, non-integers, oversized sprite lists, and malformed HUD and background, `renderScene` does not throw and returns 23,040 entries, each from 0 to 3. | R2.1, R2.2, R4.4, R4.7, R5.6, R5.8 | `arbAnyScene` |
| CR-P2 | For any scene and any prior contents of a target buffer, `renderScene(scene, target)` equals `renderScene(scene)`, and the scene is deep-equal before and after. | R2.3, R2.4 | `arbAnyScene`, `arbBytes(23040)` |
| CR-P3 | For any framebuffer of shades and any palette, each pixel of `toRgba` is the palette color of its shade with alpha 255. | R2.5, R2.7 | `arbFramebuffer`, `arbPalette` |
| CR-P4 | For any 64 shades p, `unpackTile(packTile(p))` equals p; for any 16 bytes b, `packTile(unpackTile(b))` equals b. | R3.2 | `arbTilePixels`, `arbTileBytes` |
| CR-P5 | For any tile, position near or across the screen edges, flip flags, and backdrop, a one-sprite scene shows the flipped tile's non-zero pixels inside the sprite box and the backdrop everywhere else. | R3.3, R5.1, R5.2, R5.6 | `arbTileBytes`, `arbSpritePos`, `fc.boolean`, `arbShade` |
| CR-P6 | For any two overlapping sprites, every pixel where the earlier sprite is non-zero shows the earlier sprite's pixel. | R5.5 | `arbOverlappingPair` |
| CR-P7 | For any scene, rendering it equals rendering it with `sprites` cut to the first `spritesPerScreen`. | R5.3 | `arbCrowdedScene` |
| CR-P8 | For any scene and line y, row y of the frame equals row y of the frame whose sprite list holds only the first `spritesPerLine` sprites eligible on y. | R5.4 | `arbCrowdedScene`, `fc.integer(0..143)` |
| CR-P9 | For any 4 tiles, position, and flips, the rendered flipped metasprite equals the rendered unflipped metasprite with its 16 × 16 area mirrored on the same axes. | R5.7 | `arbTileBank(4)`, `arbOnScreenPos16`, `fc.boolean` |
| CR-P10 | For any background-only scene, scroll s, and offset d, pixel (x, y) at scroll s + d equals pixel (x + dx, y + dy) at scroll s whenever both are on screen; pixels whose map position falls outside the map show the backdrop. | R4.2, R4.3, R4.5 | `arbBackgroundScene`, `arbScroll`, `arbOffset` |
| CR-P11 | For any scene, an all-empty HUD renders the same as no HUD, and every non-empty HUD cell's 8 × 8 area shows exactly that tile's or glyph's pixels, whatever lies below. | R4.1, R4.6 | `arbAnyScene`, `arbHud` |
| CR-P12 | For any string, `textToGlyphs` returns one index per code point, each below `glyphCount`; an index is the fallback exactly when its code point is outside `GLYPHS`; `isRenderableText` is true exactly when no fallback appears. | R6.3, R6.4 | `fc.string({ unit: "binary" })`, `arbGlyphText` |
| CR-P13 | For any number n, `toMask(n)` is in 0 to 255 and idempotent; for any masks prev and cur, `pressedEdges` is `cur & ~prev`, `releasedEdges` is `prev & ~cur`, the two never overlap, and `toSimMask` never contains a host-reserved button. | R7.2, R7.3, R7.8 | `fc.double`, `fc.integer`, `arbButtons` |
| CR-P14 | For any sequence of down, up, release-all, and sample events, each sample contains button b exactly when some source holds b at sample time or a down for b happened since the previous sample; repeated downs from one source change nothing. | R7.4, R7.5, R7.6 | `arbLatchScript` |
| CR-P15 | For any int32 a and b, `fxAdd`, `fxSub`, `fxMul`, and `fxDiv` equal the BigInt reference (floor, then clamp), including the divide-by-zero rule; `fxFloor(fxFromInt(n))` equals n for n in the representable range. | R8.1, R8.2, R8.3 | `arbInt32` (biased to edges and 2^26 boundaries) |
| CR-P16 | For any integer angle a: `fxSin(a) = fxSin(a & 255)`, `fxCos(a) = fxSin(a + 64)`, `fxSin(a + 128) = -fxSin(a)`, `fxSin(128 - a) = fxSin(a)`, `abs(fxSin(a)) <= 256`, and `abs(sin² + cos² - 65536) <= 363`. | R8.4 | `fc.integer` |
| CR-P17 | For any seed s: `rngNext(s)` gives the same pair on repeated calls, both are u32, and the next seed differs from s; for any s and any integer n, `rngInt(s, n)` is from 0 up to, but not including, `clamp(n, 1, 65536)`. | R9.1, R9.2, R9.3 | `arbU32`, `fc.integer` |
| CR-P18 | For any word list w, `hashWords(w)` equals `hashBytes` of w's little-endian bytes and is a u32; for any w, index i, and value v other than `w[i]` (as u32), changing `w[i]` to v changes `hashWords(w)`. | R10.1, R10.2, R10.3 | `fc.array(arbU32)`, `arbU32` |
| CR-P19 | For any sound bank, including out-of-range values and missing items, and any per-frame command log, `audioStep` never throws, every event field is in range, and each channel gets at most `audioEventsPerChannelMax` events per frame. | R11.3, R11.6, R11.7 | `arbAnySoundBank`, `arbAudioCommandLog` |
| CR-P20 | For any valid sound bank, music pattern started at frame 0, and log of `play_sfx` commands: on every frame where no effect holds channel c, the audible state of c equals that of the music-only run; on every frame where effect e holds c, it equals that of e played alone from the same start frame. Audible state: `on` always; `pitch`, `volume`, and the channel's own parameter (`duty`, `wave`, or `noiseMode`) only while `on` is true. The effect holding c is the latest `play_sfx` whose effect uses channel c. | R11.3, R11.4, R11.5 | `arbSoundBank`, `arbSfxLog` |
| CR-P21 | For any seed, input log, and checkpoint interval, two `runFrames` runs of `chainSim` give identical checkpoints, the checkpoint frames are exactly the multiples of the interval up to n plus n, and `frames` equals the log length. | R12.2, R12.4 | `arbU32`, `arbButtonLog`, `fc.integer(1..600)` |
| CR-P22 (deferred, D-48) | For any valid replay r, `decodeReplay(encodeReplay(r))` is ok and deep-equals r; for any string or value t (random, truncated, or field-mutated valid encodings, oversized text), `decodeReplay(t)` does not throw, and when it returns ok, the result re-encodes and decodes to itself. | R13.2, R13.3, R13.5 | `arbReplayFile`, `arbReplayText` |
| CR-P23 (deferred, D-48) | For any seed and input log, a replay recorded from `chainSim` verifies ok; after flipping any input byte at frame k, verification reports the first checkpoint whose frame is greater than k. | R13.4 | `arbU32`, `arbButtonLog`, `fc.nat` |

### Property 1: Framebuffer totality

**Validates: Requirements 2.1, 2.2, 4.4, 4.7, 5.6, 5.8**

ID: CR-P1

For any scene, including broken references, extreme values, and malformed HUD and background, `renderScene` does not throw and returns 23,040 shade indices, each from 0 to 3.

Validates R2.1, R2.2, R4.4, R4.7, R5.6, R5.8. Generator: `arbAnyScene`.

### Property 2: Render purity

**Validates: Requirements 2.3, 2.4**

ID: CR-P2

For any scene and any prior contents of a target buffer, rendering into the target equals rendering without one, and the scene is unchanged.

Validates R2.3, R2.4. Generators: `arbAnyScene`, `arbBytes(23040)`.

### Property 3: Palette mapping

**Validates: Requirements 2.5, 2.7**

ID: CR-P3

For any framebuffer and palette, each `toRgba` pixel is the palette color of its shade, with alpha 255.

Validates R2.5, R2.7. Generators: `arbFramebuffer`, `arbPalette`.

### Property 4: Tile pack round trip

**Validates: Requirements 3.2**

ID: CR-P4

Unpacking then packing a tile's bytes returns the same bytes, and packing then unpacking a tile's pixels returns the same pixels.

Validates R3.2. Generators: `arbTilePixels`, `arbTileBytes`.

### Property 5: Single-sprite placement, flips, and transparency

**Validates: Requirements 3.3, 5.1, 5.2, 5.6**

ID: CR-P5

For any tile, position near or across the screen edge, and flip flags, a one-sprite scene shows the flipped tile's non-zero pixels inside the sprite box and the backdrop everywhere else.

Validates R3.3, R5.1, R5.2, R5.6. Generators: `arbTileBytes`, `arbSpritePos`, `fc.boolean`, `arbShade`.

### Property 6: Sprite priority

**Validates: Requirements 5.5**

ID: CR-P6

For any two overlapping sprites, every pixel where the earlier sprite is non-zero shows the earlier sprite's pixel.

Validates R5.5. Generator: `arbOverlappingPair`.

### Property 7: Per-screen sprite cap

**Validates: Requirements 5.3**

ID: CR-P7

For any scene, rendering it equals rendering it with the sprite list cut to the first `spritesPerScreen` entries.

Validates R5.3. Generator: `arbCrowdedScene`.

### Property 8: Per-line sprite cap

**Validates: Requirements 5.4**

ID: CR-P8

For any scene and screen line, that line matches the same line rendered with only the first `spritesPerLine` sprites eligible on it.

Validates R5.4. Generators: `arbCrowdedScene`, `fc.integer(0..143)`.

### Property 9: Metasprite flip

**Validates: Requirements 5.7**

ID: CR-P9

For any four tiles, position, and flips, the flipped 16 × 16 metasprite equals the unflipped one with its area mirrored on the same axes.

Validates R5.7. Generators: `arbTileBank(4)`, `arbOnScreenPos16`, `fc.boolean`.

### Property 10: Background scroll translation

**Validates: Requirements 4.2, 4.3, 4.5**

ID: CR-P10

For any background-only scene, scroll, and offset, a pixel at scroll plus offset equals the pixel shifted by the offset at scroll, whenever both are on screen. Pixels that map outside the background show the backdrop.

Validates R4.2, R4.3, R4.5. Generators: `arbBackgroundScene`, `arbScroll`, `arbOffset`.

### Property 11: HUD layering

**Validates: Requirements 4.1, 4.6**

ID: CR-P11

For any scene, an empty HUD renders the same as no HUD. Each non-empty HUD cell shows exactly its tile or glyph pixels over whatever lies below.

Validates R4.1, R4.6. Generators: `arbAnyScene`, `arbHud`.

### Property 12: Text to glyphs

**Validates: Requirements 6.3, 6.4**

ID: CR-P12

For any string, `textToGlyphs` returns one glyph index per code point, using the fallback exactly for characters outside `GLYPHS`. `isRenderableText` is true exactly when no fallback appears.

Validates R6.3, R6.4. Generators: `fc.string({ unit: "binary" })`, `arbGlyphText`.

### Property 13: Input mask reduction and edges

**Validates: Requirements 7.2, 7.3, 7.8**

ID: CR-P13

For any number, `toMask` gives a value from 0 to 255 and is idempotent. For any previous and current masks, the pressed and released edges are exact set differences that never overlap, and `toSimMask` never contains a host-reserved button.

Validates R7.2, R7.3, R7.8. Generators: `fc.double`, `fc.integer`, `arbButtons`.

### Property 14: Input latch model

**Validates: Requirements 7.4, 7.5, 7.6**

ID: CR-P14

For any script of down, up, release-all, and sample events, a sample holds a button exactly when a source holds it or a press for it arrived since the previous sample. Repeated downs from one source change nothing.

Validates R7.4, R7.5, R7.6. Generator: `arbLatchScript`.

### Property 15: Fixed-point matches the BigInt reference

**Validates: Requirements 8.1, 8.2, 8.3**

ID: CR-P15

For any pair of int32 values, `fxAdd`, `fxSub`, `fxMul`, and `fxDiv` equal a BigInt reference (floor, then clamp), including the divide-by-zero rule. `fxFloor(fxFromInt(n))` equals n across the representable range.

Validates R8.1, R8.2, R8.3. Generator: `arbInt32`, biased to edges and the 2^26 boundaries.

### Property 16: Trig identities

**Validates: Requirements 8.4**

ID: CR-P16

For any integer angle, `fxSin` and `fxCos` satisfy the table's period, symmetry, and quarter-turn identities. Values stay within ±256, and sin² + cos² stays within the stated tolerance of one.

Validates R8.4. Generator: `fc.integer`.

### Property 17: PRNG determinism and range

**Validates: Requirements 9.1, 9.2, 9.3**

ID: CR-P17

For any seed, `rngNext` returns the same pair on repeated calls, both values are u32, and the next seed differs. For any seed and bound, `rngInt` returns a value from 0 up to, but not including, the clamped bound.

Validates R9.1, R9.2, R9.3. Generators: `arbU32`, `fc.integer`.

### Property 18: Word hash equals byte hash

**Validates: Requirements 10.1, 10.2, 10.3**

ID: CR-P18

For any word list, `hashWords` equals `hashBytes` of its little-endian bytes and is a u32. Changing any single word to a different value changes the hash.

Validates R10.1, R10.2, R10.3. Generators: `fc.array(arbU32)`, `arbU32`.

### Property 19: Audio totality and event ranges

**Validates: Requirements 11.3, 11.6, 11.7**

ID: CR-P19

For any sound bank, including out-of-range values and missing items, and any command log, `audioStep` never throws. Every event field is in range, and each channel gets at most `audioEventsPerChannelMax` events per frame.

Validates R11.3, R11.6, R11.7. Generators: `arbAnySoundBank`, `arbAudioCommandLog`.

### Property 20: Borrow and give back

**Validates: Requirements 11.3, 11.4, 11.5**

ID: CR-P20

For any valid sound bank, music started at frame 0, and log of effect commands, a channel that no effect holds matches the music-only run. A channel that an effect holds matches that effect played alone from its start frame.

"Matches" means equal audible state. `on` must always be equal. While `on` is true in both runs, `pitch`, `volume`, and the channel's own parameter must also be equal: `duty` for pulse 1 and 2, `wave` for the wave channel, `noiseMode` for noise. While `on` is false, nothing else is compared, because a silent channel never reaches the speaker and every later note-on is preceded by a parameter setup. This also matches the hand-back rule, where a note-off changes only `on`.

The effect that holds channel c on a frame is the latest `play_sfx` (last in array order within a frame) whose effect uses channel c and whose frames have not run out. A replaced effect never resumes. The hand-back frame (start plus the effect's length) counts as not held. Indexes outside the bank are ignored (R11.6).

Validates R11.3, R11.4, R11.5. Generators: `arbSoundBank`, `arbSfxLog`.

### Property 21: Runner determinism and checkpoint frames

**Validates: Requirements 12.2, 12.4**

ID: CR-P21

For any seed, input log, and checkpoint interval, two runs of the fixture simulation give identical checkpoints. The checkpoint frames are the multiples of the interval up to the log length, plus the log length itself, and `frames` equals the log length.

Validates R12.2, R12.4. Generators: `arbU32`, `arbButtonLog`, `fc.integer(1..600)`.

### Property 22: Replay round trip and total decoding (deferred, D-48)

**Validates: Requirements 13.2, 13.3, 13.5**

ID: CR-P22

For any valid replay, decoding its encoding succeeds and returns an equal replay. For any text, including truncated, mutated, and oversized encodings, `decodeReplay` does not throw, and any successful result round-trips again.

Validates R13.2, R13.3, R13.5. Generators: `arbReplayFile`, `arbReplayText`.

### Property 23: Replay verification finds the first divergence (deferred, D-48)

**Validates: Requirements 13.4**

ID: CR-P23

For any seed and input log, a replay recorded from the fixture simulation verifies. After flipping an input byte at frame k, verification reports the first checkpoint whose frame is greater than k.

Validates R13.4. Generators: `arbU32`, `arbButtonLog`, `fc.nat`.

Not properties, but unit tests: `LIMITS` values (R1.1, R1.2), known-answer vectors for the PRNG, hash, and sine table (R9.4, R10.4), golden hashes for a few hand-made scenes, `checkScene` issue codes, `checkSimulationContract` catching `mutatingSim` and `flakySim` (R12.3), the keyboard map (R7.7), the font glyph count and art preview (R6.1), and the guard self-test (R14).

**Generators** live in `src/testing/arbitraries.ts`, exported from `@retrogenie/console/testing`. Spec GS re-exports `arbButtons` and `arbButtonLog` from `packages/schema`, so the shared generator list in architecture section 17 stays true. Scenes keep maps small by default (1 to 32 tiles per axis) with occasional full-size maps, so 200 runs stay fast.

**Cross-engine corpus.** `scripts/render-corpus.ts` builds 200 scenes from `arbAnyScene` with a fixed fast-check seed and writes `test-fixtures/render-corpus.json` (the seed, the count, and one `hashBytes` per scene). A unit test checks that Node reproduces every hash. The Playwright cross-engine layer later runs the same corpus in Chromium and WebKit (out of scope, open point O-9).

## Testing Strategy

Every test runs once, headless in Node, through Vitest. None runs in watch mode.

| Layer | Files | What it covers | Tasks |
|---|---|---|---|
| Unit tests | `*.test.ts`, next to the code | Known-answer vectors, one hand-made case per rule, every `checkScene` issue code, the keyboard map | Each module's task |
| Property tests | `*.prop.test.ts`, next to the code | CR-P1 to CR-P21 (CR-P22 and CR-P23 deferred, D-48), with generators from `src/testing/` | One task per property, except Group 8: `render-framebuffer.prop.test.ts` (CR-P1, P2, P10, P11, task 8.4) and `render-sprites.prop.test.ts` (CR-P5 to P9, task 8.5), D-50. Test names still start with the property ID |
| Shrunk regressions | Unit tests, named after the property | Each counterexample a property test finds, logged in `docs/kiro/pbt-catches.md` | Added when found |
| Corpus check | `render-corpus.test.ts` | Node reproduces the 200 stored scene hashes | 8.6 |
| Benchmark | none (cut, D-49) | Worst-case `renderScene` time is measured by hand if needed, never gated | n/a |
| Determinism guard | Lint rules plus a self-test fixture | Banned globals and `Math` functions are reported in simulation packages | 1.3 |

The generators are shared: `@retrogenie/console/testing` exports them, and spec GS reuses `arbButtons` and `arbButtonLog` from `packages/schema`. The browser run (Chromium and WebKit) for the corpus waits for Playwright (open point O-9).

## Decisions

### Existing decisions this design depends on (all decided)
| ID | Option assumed |
|---|---|
| L-03, L-04 | Console core limits; deterministic simulation |
| D-08 | 40 sprites per screen, 10 per line, entities 8 × 8 or 16 × 16 |
| D-09 | Sprite index 0 is transparent |
| D-10 | 2 pulse, 1 wave, 1 noise |
| D-13 | Fixed-point integers |
| D-14 | Biome for lint |
| D-16 | Graveyard Green is the default palette |
| D-22 | Main-thread game loop; the console stays DOM-free so it can move later |
| D-24 | Fixed-point helpers, PRNG, and hashing live in `packages/console` |
| D-36 | `engineVersion` selects frozen behavior |

### New decisions settled by this spec (decided 2026-11-13, recorded in `docs/decisions.md`)
These resolve the `(proposed)` markers in `console-spec.md` that architecture section 23 row 18 assigns to CR, plus the glyph set from row 5.

| ID | Question | Decided |
|---|---|---|
| D-39 | Layer order and HUD opacity | Background, then sprites, then HUD. Non-empty HUD cells are opaque. |
| D-40 | Tile bank | 256 tiles per cartridge, shared by background, sprites, and HUD. The font is a separate built-in bank that does not count. |
| D-41 | Keyboard map, Start, Select | The keyboard map in section 7. Start is reserved for the host pause menu and removed before the simulation sees it. Select is free for game use. |
| D-42 | Font glyph set | Printable ASCII (95 glyphs) plus one fallback glyph. User text in cartridges is limited to the glyph set. |
| D-43 | Sound effect source | No `jsfxr`. Named presets in our `Sfx` format (`SFX_PRESETS`, section Audio). |
| D-44 | Font source | Start from the public-domain `font8x8_basic`, retouch, credit in `NOTICE.md`. |

### Review points (all approved 2026-11-13)
| # | Point | Decided |
|---|---|---|
| O-1 | Should games ever see Start (for example, a "press Start" title screen)? | No. Start always opens the pause menu. Games use A to begin. |
| O-2 | Lowercase letters in the font? | Yes, full printable ASCII. |
| O-3 | Font outside the cartridge tile bank? | Yes (D-40). |
| O-4 | HUD cells opaque, including shade 0? | Yes, for readable text. |
| O-5 | Do the 4 built-in palettes live in console or in schema? | Console, as fixed hardware data that skins pick by id. |
| O-6 | Replay validation: hand-written in console, or Zod? | Hand-written, so console keeps zero runtime dependencies. |
| O-7 | Should the new sound data limits, glyph set, and fixed-point format go into `console-spec.md`, which is also the genie's prompt? | Add the glyph set and a one-line summary of the sound data limits. Leave the fixed-point format out. |
| O-8 | Background map ceiling of 256 × 256 tiles in console, while spec GS owns the recipe level size. | Console sets the hardware ceiling; spec GS may choose a smaller level limit. |
| O-9 | The cross-engine (Chromium, WebKit) render check needs Playwright, which tech-conventions plans for later. | CR ships the corpus and the Node check; the browser run comes with the Playwright layer. |
| O-10 | Workspace package scope | `@retrogenie/<package>`. |
| O-11 | Biome GritQL plugin scoping | Resolved in task 1.3. Biome 2.6.7 accepts `plugins` inside `overrides`, so `biome-plugins/determinism.grit` loads only for `packages/{console,engines,link}/src/**` and the fixture. The scan fallback (`tests/determinism-guard.test.ts`) was not needed. Verified by `pnpm lint:guard-selftest` (36 of 36 breaks reported) and by probe files inside and outside the scope. |
