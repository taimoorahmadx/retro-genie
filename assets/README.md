# assets
Original source art and sound data. Art uses four shades only and stores shade indices, not final colors. Rules are in `.kiro/steering/art-style.md`.

## Asset Library (`assets/library/`, D-101)
Tagged, reusable art and sound that recipe authors and the genie share:
- `assets/library/sprites/*.json`: sprites, each with an id and Tags.
- `assets/library/tilesets/*.json`: 13 tile sets (candy, castle, city, crypt, desert, forest, graveyard, lava, night_sky, ocean, snow, space, swamp), each with tagged tiles.
- `assets/library/sounds/{sfx,music}.json`: sound effects and music patterns.

Library ids are `<group>.<name>` in snake_case, for example `ghost.float` or `crypt.wall`. `packages/genie/scripts/build-generated.ts` reads this folder and writes `packages/genie/generated/asset-library.json`.
- **Status:** the generated library holds 226 sprites and 1,736 tiles. Sprite files named `vault_*.json` come from the CC0 import (`tools/import-sprites`, sources in `assets/source/`). Sound entries are stored but not yet in the genie menu (`docs/deferred.md`). Sprite embeddings for matching come from `tools/embed-library`.
