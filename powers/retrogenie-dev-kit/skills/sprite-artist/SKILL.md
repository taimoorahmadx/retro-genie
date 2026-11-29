---
name: sprite-artist
description: Design tasteful 16x16 2-frame Game Boy sprites in RetroGenie's 4-shade palette, validate silhouette/padding/grounding/tags, inject into assets/library/sprites/vault_*.json, and rebuild the Genie library. Use when asked to draw, add, or redraw sprites for RetroGenie.
---

# RetroGenie Sprite Artist (Kiro)

Design 16×16 2-frame Game Boy sprites directly into `assets/library/sprites/vault_*.json` and rebuild `packages/genie/generated/asset-library.json`.

## 1. Read First
- `packages/genie/src/tags.ts`: closed `TAG_VOCABULARY` (every tag MUST exist here; never edit `tags.ts`).
- `packages/genie/src/library-build.ts`: entry schema, limits (`TAGS_PER_ENTRY_MAX = 8`, `LABEL_MAX = 24`, `TILE_ORDER_MAX = 9999`).
- `assets/library/sprites/vault_*.json`: existing vault entries and taken IDs.

## 2. Taste, Silhouette & Grounding Rules
1. **Format**: 16×16 per frame, 2 frames (`[tl, tr, bl, br]` 8×8 tiles of `"0"-"3"`).
   - `0` transparent, `1` highlight/fuselage/face/white eyes, `2` midtone/glass/fur/shading, `3` dark outline/pupils/metal.
   - Always use all four shades with real `2` midtone shading and closed `3` outer outlines.
2. **Distinct silhouettes (no cookie-cutter blobs)**:
   - Never reuse the same symmetrical front-facing potato body across sprites.
   - Use **3/4 or side profiles** for anything with a snout, mane, trunk, horn, tail, wheels, or wings (lions, wolves, dinos, cars). Reserve front-facing poses only for front-iconic subjects (owls, frogs, skulls, bots).
3. **Padding & bounds**:
   - **Width**: 10–13 px (`≥ 2` px empty on left and right) in BOTH frames.
   - **Top padding**: `≥ 2` px empty at the top in BOTH frames.
   - **Grounded sprites** (walkers, pets, beasts, dinos, heroes, land vehicles, floor props): feet/wheels/base MUST touch **row 15** (`0` empty bottom rows) in Frame 0 so they never float over platforms.
   - **Flying, swimming, hovering & pickup sprites** (birds, bats, fish, ships, UFOs, gems, food): leave **2–3 empty rows at the bottom** so they hover naturally.
4. **Lighting**: top-left light source with diagonal specular glints (`211` or `11`) on helmets, domes, glass, fur, or shoulders.
5. **Anatomy**:
   - Friendly creatures/heroes: light or patterned `1`/`2` body, continuous `3` border, `1×2` vertical pill pupils `3` (spaced 3–4 px front, shifted 1–2 px toward facing in 3/4, single eye `3` in side profile).
   - Shadow monsters: dark `3`/`2` body with glowing `1` eyes.
   - Vehicles: toy-like rounded profile, glass canopy with glint, pods/wheels/thrusters.
6. **Real 2-frame animation**: Frame 1 must differ by `≥ 12` pixels from Frame 0 and move the **torso/head by 1 px plus a secondary trait** (tail swing, roar, ear flop, wing flap, thruster flare). Never animate only the bottom row of feet.

## 3. Golden References
```python
duck_f0 = [  # grounded 3/4 side-profile hero: distinct silhouette, touches row 15
 "0000000000000000","0000000000000000","0000000000000000","0000000000000000",
 "0000003300000000","0000031130000000","0000311113000000","0000313111300000",
 "0033311111300000","0032221113000000","0003331111330000","0000311221113000",
 "0000311222113000","0000031111130000","0000033232330000","0000032303230000"]
duck_f1 = [
 "0000000000000000","0000000000000000","0000000000000000","0000003300000000",
 "0000031130000000","0000311113000000","0000313111300000","0033311111300000",
 "0032221113000000","0003331111330000","0000311221113000","0000311122113000",
 "0000031111130000","0000033232330000","0000003233230000","0000000000000000"]
starfighter_f0 = [  # flying craft: bottom rows left blank to hover
 "0000000000000000","0000000330000000","0000003113000000","0000032112300000",
 "0000321111230000","0000322222230000","0003333333333000","0031111111112300",
 "0313112222113130","0313333333333130","0033033003303300","0000031331300000",
 "0000003003000000","0000000000000000","0000000000000000","0000000000000000"]
starfighter_f1 = [
 "0000000000000000","0000000330000000","0000003113000000","0000032112300000",
 "0000321111230000","0000322222230000","0003333333333000","0031111111112300",
 "0313112222113130","0313333333333130","0033033003303300","0000331331330000",
 "0000031331300000","0000003003000000","0000000000000000","0000000000000000"]
```

## 4. Validate, Write & Build
1. Check/preview with the bundled script (or `sprite-smith` MCP `check_sprites` / `save_and_build`):
   ```bash
   python3 .kiro/skills/sprite-artist/scripts/check_sprites.py assets/library/sprites/vault_<category>.json --floating <comma-ids>
   ```
   Fix any entry that fails bounds, grounding, midtone, tag, or pixel-diff checks and inspect the ASCII output.
2. Format, rebuild, and test:
   ```bash
   pnpm biome format --write assets/library
   node node_modules/.pnpm/tsx@4.23.15/node_modules/tsx/dist/cli.mjs packages/genie/scripts/build-generated.ts --dev
   pnpm --filter @retrogenie/genie exec vitest run
   ```
3. **Never** run `embed-library` or edit `packages/genie/src/sprite-index.json` unless explicitly asked with a key. Print the user command `GEMINI_API_KEY=... pnpm --filter @retrogenie/embed-library run embed-library` at the end.

