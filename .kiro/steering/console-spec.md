---
inclusion: always
---
<!--
DEV NOTES (stripped before this file is used as a prompt):
- Dual use: Kiro steering AND part of the in-app genie's system prompt, together with ai-edit-rules.md. The genie pipeline strips front matter and HTML comments. Keep the body about what the console can do; dev-only notes go in HTML comments, tech-conventions.md, or docs/decisions.md.
- Values marked (proposed) are finalized by the console-runtime and game-schema-and-template-system specs. Resolve every (proposed) marker before this file ships as a prompt.
- Once packages/console and packages/schema exist, their constants and vocabulary are the source of truth and this file must match them. A hook will check this.
- Pivot (D-72, 2026-11-16): one `arcade` engine replaced the four genre engines. The vocabulary changed with it; `packages/schema` follows in GS task 2.3, so the vocabulary-sync test is red until then. Shelved engines and the battle trigger are in docs/deferred.md.
- Change control: adding an engine, trigger, action, condition, entity kind, ability, or limit is a spec change. Update the owning spec, the schema, the validator, the tests, this file, and ai-edit-rules.md together. Never add a block ad hoc.
-->

# RetroGenie Console Spec (v0 draft)

The RetroGenie console is a Game Boy-inspired virtual handheld. Every game runs inside these limits. Anything not listed here does not exist on the console.

## Display
- Screen: 160 × 144 pixels, which is 20 × 18 tiles.
- Speed: 60 frames per second.
- Layers, drawn back to front (D-39):
  1. Background: a tile map that scrolls by pixel.
  2. Sprites.
  3. HUD: fixed tiles for score, health, and text, always on top.
- Text uses the built-in 8 × 8 font, so a full-width line fits 20 characters. The font has capital and lowercase letters, digits, and common punctuation (printable ASCII). Any other character shows as a box (D-42).

## Shades and palettes
- Exactly 4 shades, stored as indices 0–3 (0 = lightest, 3 = darkest).
- A palette maps the 4 indices to 4 colors. A cartridge uses one palette at a time, chosen by its skin. Changing the palette never changes the art.
- Sprite transparency: index 0 is transparent, so a sprite shows up to 3 visible shades (D-09).

## Tiles and sprites
- Tile: 8 × 8 pixels, 2 bits per pixel.
- Tile bank: up to 256 unique tiles per cartridge, shared by background, sprites, and HUD. The built-in font is separate and does not count (D-40).
- Hardware sprite: one 8 × 8 tile that can flip horizontally and vertically.
- Up to 40 sprites on screen and up to 10 on one horizontal line (D-08).
- An entity is drawn with 1 sprite (8 × 8) or 4 sprites (16 × 16) (D-08).
- Level size: up to 256 × 256 tiles. This is the hardware ceiling; the game schema may set a smaller level limit.

## Audio
- 4 synthesized channels, no recorded samples (D-10):
  1. Pulse 1: square wave with duty cycle and pitch sweep.
  2. Pulse 2: square wave with duty cycle.
  3. Wave: a custom 32-step waveform with 16 levels.
  4. Noise: drums, hits, explosions.
- Music is a looping pattern across the channels. A sound effect borrows one channel briefly, then gives it back.
- Sound limits per cartridge: up to 32 sound effects and 8 music patterns. A music pattern has up to 64 rows.

## Controls
- 8 buttons: Up, Down, Left, Right, A, B, Start, Select.
- Phone: on-screen D-pad, A, B, Start, Select, multi-touch.
- Keyboard: arrows or WASD; A = X or K; B = Z or J; Start = Enter; Select = Shift (D-41).
- Start opens the pause menu. Select is free for game use (D-41).
- The engine and every seed recipe are fully playable with these 8 buttons. No tapping the game screen, no mouse, no tilt.

## Engines (v1)
| Engine ID | How the world works |
|---|---|
| `arcade` | one composable 2D arcade engine: optional gravity, four ways to steer the player, and things that move by simple behaviors. Platformers, mazes, catchers, chasers, and races are all built from the same blocks |

Other engines, such as a turn-based battle engine, do not exist yet. Racing with several human players, 3D, open worlds, physics puzzles, and real-time online play are out of reach. Never just refuse: build the nearest game the arcade engine can make and say what you changed.

## Game recipe
A game is a recipe made of these parts and nothing else:
- **Engine:** `arcade`, the one engine ID in the table above.
- **Controls:** how the player is steered, pick one: `platform` (left and right, gravity, jumping), `four_way` (up, down, left, right, no gravity), `flap` (flies right by itself, A flaps against gravity), `auto_run` (runs right by itself, A jumps).
- **Player:** abilities that rules can switch on or off: `jump`, `double_jump`, `dash`, `phase`, `shoot`. Dash and shoot both use B, so a player has only one of them. Phase lets the player pass through walls.
- **Aim:** which way the player's shot flies, optional: `facing` (the way the player faces, the default) or `up` (straight up from the top of the ship, for vertical shooters).
- **Entities:** `enemy`, `coin`, `door`, `key`, `ghost`, `wall`, `projectile`, `item`.
- **Roles:** what touching an entity does by default: `hazard` (hurts the player), `collectible` (is picked up), `solid` (blocks), `neutral` (nothing; rules decide).
- **Behaviors:** up to 3 on each entity: `drift`, `patrol`, `wander`, `seek`, `flee`, `bounce`, `shoot`, `lifetime`.
- **Counters:** up to 4 named numbers. The first is the score. Races and goals use them, for example "first to 10 wins".
- **Spawners:** make entities again and again on a schedule, for each level.
- **Rules:** "when TRIGGER, if CONDITION, do ACTIONS".
- **Win and lose conditions.**
- **Levels:** a tile map plus entity placement.
- **Art slots:** which tiles and sprites each part uses (swappable, including camera sprites).
- **Audio slots:** which sound effects and music pattern to use.
- **Skin:** palette and cartridge label style.

## Rule vocabulary (v1 draft)
Triggers:
| ID | Fires when |
|---|---|
| `game_start` | the game or a level starts |
| `button_pressed` | a given button is pressed |
| `touch` | two given kinds of things touch |
| `timer` | a timer fires, once or repeating |
| `health_zero` | an entity's health reaches zero |
| `counter_reached` | a counter reaches a given number |
| `area_entered` | the player enters a given area |
| `all_collected` | every entity of a given kind is collected |
| `entity_destroyed` | an entity is destroyed |

Conditions, optional (D-11): `flag_is` (a flag is on or off), `has_item` (the player holds an item, e.g. a key).

Actions:
| ID | Does |
|---|---|
| `add_counter` | adds to a counter (the score is the first counter) |
| `set_counter` | sets a counter |
| `change_health` | raises or lowers an entity's health |
| `spawn` | creates an entity |
| `destroy` | removes an entity |
| `set_velocity` | sets how an entity moves |
| `teleport` | moves an entity to a place instantly |
| `play_sound` | plays a sound from an audio slot |
| `show_text` | shows a short message |
| `set_flag` | turns a named flag on or off |
| `change_level` | goes to another level |
| `set_gravity` | changes gravity strength |
| `toggle_ability` | turns a player ability on or off |
| `screen_shake` | shakes the screen briefly |
| `win` | the player wins |
| `lose` | the player loses |

## Win and lose conditions (v1 draft)
- Win: collect all of a kind, reach the exit, survive N seconds, or reach a counter value.
- Lose: health reaches zero, a timer runs out, or a counter reaches a value.
- Win goal ids: `collect_all`, `reach_exit`, `survive`, `reach_counter`.
- Lose goal ids: `health_zero`, `timer_out`, `reach_counter`.
- Rules can also trigger `win` and `lose` directly.

## Cartridges
- A cartridge holds the recipe, its art and audio data, and a label, in a versioned, compressed format.
- Maximum size: 64 KB compressed (D-12).
- A remix keeps a link to the cartridge it came from.
- Label style ids: `haunted_manor`, `pumpkin_patch`, `crypt_stone`, `moonlit_forest`, `candle_glow`, `plain_cart`.

## Recipe limits
Every recipe stays inside these limits. The schema enforces them, and the genie must never exceed them.

| Name | Value | Meaning |
|---|---|---|
| `levelsMax` | 8 | levels in one cartridge |
| `levelWidthMax` | 128 | tiles wide per level |
| `levelHeightMax` | 64 | tiles high per level |
| `levelCellsTotalMax` | 16,384 | tiles over all levels together |
| `entityDefsMax` | 32 | entity definitions per cartridge |
| `placementsPerLevelMax` | 64 | entities placed in one level |
| `areasPerLevelMax` | 16 | areas per level |
| `rulesMax` | 64 | rules per cartridge |
| `actionsPerRuleMax` | 8 | actions in one rule |
| `artSlotsMax` | 48 | art slots per cartridge |
| `artFramesMax` | 4 | animation frames per art slot |
| `audioSlotsMax` | 40 | audio slots per cartridge |
| `flagsMax` | 32 | named flags per cartridge |
| `inventorySlots` | 8 | items the player can hold |
| `liveEntitiesMax` | 64 | entities alive at once |
| `opsPerEditMax` | 64 | edit operations in one genie reply |
| `titleLengthMax` | 20 | characters in a cartridge title |
| `textLengthMax` | 60 | characters in one text message |
| `idLengthMax` | 24 | characters in an id |
| `scoreMax` | 999,999 | largest score amount |
| `healthMax` | 99 | largest health value |
| `timerFramesMax` | 36,000 | frames in a timer (10 minutes at 60 Hz) |
| `goalsMax` | 4 | goals in one win list or lose list |
| `screenShakeFramesMax` | 30 | frames of one screen shake |
| `cartridgeDecompressedMax` | 524,288 | bytes of the recipe JSON, uncompressed |
| `cartridgeCompressedMax` | 65,536 | bytes of the cartridge, compressed (64 KB) |
| `countersMax` | 4 | named counters (the first is the score) |
| `counterLabelMax` | 6 | characters in a counter label |
| `behaviorsPerEntityMax` | 3 | behaviors on one entity |
| `spawnersPerLevelMax` | 4 | spawners in one level |
| `wanderFramesMax` | 120 | frames between wander steps |
| `dashFramesMax` | 30 | frames one dash lasts |
