---
inclusion: fileMatch
fileMatchPattern: ["assets/**/*", "packages/camera/**/*", "tools/art/**/*", "templates/shelf/**/*"]
---

# Art Style

## The look
- Four shades only. Flat pixels, no anti-aliasing, no gradients except dithering.
- Everything sits on the 8 × 8 grid. Entity sprites are 8 × 8 or 16 × 16.
- Readable at 160 × 144 on a phone: strong silhouettes, and the player must stand out from the background through shade contrast.
- Haunted and spooky-cute: ghosts, pumpkins, crypts, candles, bats, moons, graveyards, friendly faces. Never gore, blood, or real horror. The audience includes kids.
- All art is original. No Nintendo characters or lookalikes, no sprites from existing games.

## How art is made (real workflow, task 5.2)
Art is JSON, not PNG. Nothing is drawn in an image editor.
- A tile is 8 rows of 8 shade digits `0`-`3`. A 16 × 16 sprite frame is 4 tiles (tl, tr, bl, br). Shade 0 is transparent on sprites and the lightest colour on tiles. Assets store shade indices, never colours; palettes recolour them at runtime.
- The pictures live in Python under `tools/art/`: `lib_heroes.py`, `lib_monsters.py`, `lib_props.py` (pickups and props) and `lib_kits.py` (tile kits). They are drawn as text grids, with `.` for shade 0. `haunted-forest` has its own set in `art.py` and `build_forest.py`.
- `python3 tools/art/library_art.py build` checks them and writes `assets/library/{sprites,tilesets}/*.json` and `assets/library/joints.json`. Then run `biome format --write assets/library` and regenerate `packages/genie/generated/asset-library.json` with `scripts/build-generated.ts` (the R10.5 test compares the two byte for byte).
- Reviewing means looking, never reading digits. `library_preview.py all` writes sheets and mock phone screens to `tools/art/previews/`. Commit the PNGs. The image viewer caches by path, so copy a re-render to a new path before you open it.
- Library ids and Tags never change in a redraw. A change to a size, an id or a Tag is a library change: update every user in the same commit.
- Layout: `assets/library/` (sprites, tilesets, sounds), `tools/art/` (drawing and preview scripts, `previews/`), `templates/shelf/` (the games). Library ids are `group.name` in snake_case.
- Details of the tools are in `tools/art/README.md`.

## Polish bar
A game that ships from the library has to look made, not generated. These rules come from `haunted-forest` (the worked example, `templates/shelf/haunted-forest.json`) and are checked by `packages/genie/src/library-art.test.ts`.

**Size**
- A hero is 16 × 16: chibi, with a big head, 2 frames, and a silhouette no other hero shares. The head tiles (tl, tr) are identical in both frames; only the lower tiles change, so a recipe stores the head once.
- The two main enemies are 16 × 16 too (`ghost.chaser`, `bat.flap`). Swarm and ambient enemies stay 8 × 8 (`wisp.glow`, `ghost.scared`). A 16 × 16 frame costs 4 tile assets in a recipe and an 8 × 8 costs 1, at about 129 canonical bytes a tile. Use 16 × 16 for the one or two things the player watches, not for every enemy.
- Pickups, props and ground tiles are 8 × 8.

**Shade discipline** (one background layer, no parallax; depth comes from shade)
- Far scenery: shade 1 only, with dithered edges so it reads soft. Never solid.
- Mid scenery (trees, pillars, tombstones): shades 2 and 1, shade 3 only for small clumps (at most 40% of a tile's pixels). Never solid.
- Gameplay objects carry the shade 3 outline: heroes, enemies, pickups, doors, spikes, ground. Every hero and enemy is outlined in shade 3 all the way round, so it reads on sky and on a dark trunk.
- Heroes have light bodies (mostly shade 1). Enemies have dark bodies (shade 2) with lit eyes. A player never mistakes one for the other.
- Floors that characters walk on stay pale and quiet (dotted grout, not solid lines).

**Three depth layers, in every kit:** far (`far_*`), mid (`mid_*`), and ground (`top_*` with 2 to 3 variants, `fill_*`, plus solid walls). Decor that sits on the ground is `deco_*`. A kit keeps 12 to 24 tiles, because a game holds 64 tile assets in all.

**Joints.** Where two tiles of one rigid object meet (canopy over trunk, pillar capital over shaft, tower roof over body), the edges must be filled in the same places. Draw a dedicated joint tile (`mid_canopy_bl`), or cut the object from one drawing. List the pair in `assets/library/joints.json` (`library_art.py` writes it from `lib_kits.py`); the test fails on any seam.

**Animation.** A frame is `frames[floor(frame / 8) % frames.length]`. It cycles all the time, whether or not the entity moves. There is no idle or jump pose. Draw 2-frame cycles that look fine standing and walking, up to 4 frames (`artFramesMax`). Flipping mirrors the whole body, so an asymmetric part (a lantern, a scarf) flips with it.

**HUD rows.** The HUD is opaque: rows 0 and 1 (score, health) and row 17 (the story caption). Keep scenery out of them. A level is 18 rows tall, as tall as the screen.

**Hitboxes.** The player's hitbox is `player.size`. A 16 × 16 hero needs 3 clear rows above walked ground, pits of 3 to 5 tiles, and a start `y` of 14.

**Budgets per shelf game** (`SHELF_BUDGET` in `tests/health-kit.ts`): 32,768 canonical bytes, 5,600 encoded bytes, 64 tile assets, 12,288 cells. `haunted-forest` sits near 32,440 canonical bytes. A game picks a kit and a cast from the library; it does not invent tiles when one fits.

**Review checklist** (before a sprite or kit is done)
1. Render it (`library_preview.py`, `library_scenes.py`) and look at the PNG.
2. View it at 1x, the true phone size. If a face or a spike is mush at 1x, redraw it.
3. Check every seam in the mock scene, not only the pairs in `joints.json`.
4. Check contrast on sky (shade 0) and on a dark trunk (shade 2): the outline must stay closed.
5. Check that the hero, the enemy and the pickup are told apart by silhouette alone.
6. Run `npx vitest run` in `packages/genie` and in `tests`, then `biome check` on the changed paths.

## Palettes (proposed originals)
| Name | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| Graveyard Green | `#D8E8B0` | `#8CAA6A` | `#3E5C3E` | `#142014` |
| Haunted Purple | `#E8DEF2` | `#A48AC6` | `#5A4078` | `#1C1028` |
| Pumpkin Dusk | `#F6E2B4` | `#E08A42` | `#7C3A2A` | `#201010` |
| Bone White | `#ECECE4` | `#A8A8A0` | `#58584F` | `#181818` |

The default palette is open (D-16). Every palette must keep shades 0 and 3 far apart in brightness so games stay readable in sunlight.

## Camera-to-sprite pipeline
1. Capture from the front or back camera (webcam on desktop).
2. Crop to a square around the subject.
3. Convert to grayscale and stretch the contrast. This step matters most at tiny sizes.
4. Downscale to the target slot: a 16 × 16 sprite (player, enemy, item), or a larger tile-based portrait for battle screens and cartridge labels (size proposed in the CS spec).
5. Dither to 4 shades: ordered (Bayer 4 × 4) or error diffusion (Floyd–Steinberg, Atkinson). Bayer reads cleanest at tiny sizes; Atkinson keeps highlights bright.
6. Handle transparency and background per D-09.
7. Let the player touch it up in the sprite editor before it goes into the game.

Output must contain only indices 0–3 at exactly the target size, for any input image.

## Vault Sprites & Grounding Rules (Genie Library Expansion)
New Genie sprites live in `assets/library/sprites/vault_<category>.json` (`vault_animals`, `vault_characters`, `vault_fantasy`, `vault_monsters`, `vault_scifi`, `vault_vehicles`, `vault_pickups`, `vault_props`), never editing the legacy shelf files (`heroes.json`, `pickups.json`, `props.json`).

- **Unique silhouettes:** Never repeat one front-facing potato body across creatures. Use 3/4 or side profiles for anything defined by a snout, mane, trunk, horn, tail, wheels, or wings.
- **Bounds & padding:** 10–13 px wide (`≥ 2` px empty on left/right) and 10–14 px tall (`≥ 2` px empty at top) in both frames. Use all four digits (`0–3`) with a real `2` midtone and top-left specular gleam (`211`/`11`).
- **Grounding (critical for platformers):** Grounded walkers, pets, dinosaurs, heroes, land vehicles, and floor props MUST rest their feet/wheels/base flush on **row 15** (`0` empty rows below) in Frame 0. Flying, swimming, hovering, and pickup sprites leave 2–3 empty rows at the bottom.
- **Animation juice:** Frame 1 must change `≥ 12` pixels and move torso/head + a secondary trait (tail, mouth, wing, thruster). Never shift only the bottom row of feet.
- **Tags & validation:** Every tag must come from `TAG_VOCABULARY` in `packages/genie/src/tags.ts` (1–8 tags per sprite). Validate with `.kiro/skills/sprite-artist/scripts/check_sprites.py` (or the `sprite-smith` MCP tools), format with `biome`, rebuild `packages/genie/generated/asset-library.json`, and run `pnpm --filter @retrogenie/genie exec vitest run`. Do not run `embed-library` without an explicit API key.
