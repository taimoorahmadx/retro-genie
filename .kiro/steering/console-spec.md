---
inclusion: always
---
<!--
DEV NOTES (stripped before this file is used as a prompt):
- Dual use: Kiro steering AND part of the in-app genie's system prompt, together with ai-edit-rules.md. The genie pipeline strips front matter and HTML comments. Keep the body about what the console can do; dev-only notes go in HTML comments, tech-conventions.md, or docs/decisions.md.
- Values marked (proposed) are finalized by the console-runtime and game-schema-and-template-system specs. Resolve every (proposed) marker before this file ships as a prompt.
- Once packages/console and packages/schema exist, their constants and vocabulary are the source of truth and this file must match them. A hook will check this.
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
- Every engine and template is fully playable with these 8 buttons. No tapping the game screen, no mouse, no tilt.

## Engines (v1)
| Engine ID | How the world works |
|---|---|
| `platformer` | gravity and jumping; side-scrolling or single-screen levels |
| `top_down` | 4-direction movement; rooms, doors, keys, mazes |
| `catcher_runner` | simple arcade play: falling objects, auto-run, flap |
| `battle` | turn-based duel, single player or over the Link Cable |

Anything else (racing, 3D, open worlds, physics puzzles, real-time online play) is out of reach. Offer the nearest engine instead.

## Game recipe
A game is a recipe made of these parts and nothing else:
- **Engine:** one engine ID from the table above.
- **Player:** movement and abilities: `jump`, `double_jump`, `walk_4way`, `flap`, `auto_run`.
- **Entities:** `enemy`, `coin`, `door`, `key`, `ghost`, `wall`, `projectile`, `item`.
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
| `score_reached` | the score reaches a given number |
| `area_entered` | the player enters a given area |
| `all_collected` | every entity of a given kind is collected |
| `entity_destroyed` | an entity is destroyed |
| `turn_start` | a battle turn starts |

Conditions, optional (D-11): `flag_is` (a flag is on or off), `has_item` (the player holds an item, e.g. a key).

Actions:
| ID | Does |
|---|---|
| `add_score` | adds to the score |
| `set_score` | sets the score |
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
- Win: collect all of a kind, reach the exit, survive N seconds, or reach score N.
- Lose: health reaches zero, or a timer runs out.
- Rules can also trigger `win` and `lose` directly.

## Cartridges
- A cartridge holds the recipe, its art and audio data, and a label, in a versioned, compressed format.
- Maximum size: 64 KB compressed (D-12).
- A remix keeps a link to the cartridge it came from.
