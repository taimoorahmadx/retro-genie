---
inclusion: fileMatch
fileMatchPattern: ["assets/**/*", "packages/camera/**/*"]
---

# Art Style

## The look
- Four shades only. Flat pixels, no anti-aliasing, no gradients except dithering.
- Everything sits on the 8 × 8 grid. Entity sprites are 8 × 8 or 16 × 16.
- Readable at 160 × 144 on a phone: strong silhouettes, and the player must stand out from the background through shade contrast.
- Haunted and spooky-cute: ghosts, pumpkins, crypts, candles, bats, moons, graveyards, friendly faces. Never gore, blood, or real horror. The audience includes kids.
- All art is original. No Nintendo characters or lookalikes, no sprites from existing games.

## Source files (proposed)
- PNG, drawn with exactly these 4 reference grays. Transparent pixels use alpha 0.

  | Index | Role | Reference color |
  |---|---|---|
  | 0 | lightest | `#FFFFFF` |
  | 1 | light | `#AAAAAA` |
  | 2 | dark | `#555555` |
  | 3 | darkest | `#000000` |

- Assets store shade indices, never final colors. Palettes recolor them at runtime.
- How transparent pixels map to shade indices on sprites depends on D-09.
- Width and height are multiples of 8. Tile sheets are grids of 8 × 8 tiles.
- Layout: `assets/sprites/`, `assets/tiles/`, `assets/labels/`, `assets/ui/`, `assets/audio/` (synthesized sound and music definitions). File names are kebab-case.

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
