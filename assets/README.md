# assets
Original source art and sound data. Art uses four shades only and stores shade indices, not final colors. Rules are in `.kiro/steering/art-style.md`.

## Asset Library (`assets/library/`, D-101)
Tagged, reusable art and sound that recipe authors and the genie share:
- `assets/library/sprites/*.json`: sprites, each with an id and Tags.
- `assets/library/tilesets/{forest,crypt,graveyard,night_sky}.json`: tile sets, each with tagged tiles.
- `assets/library/sounds/{sfx,music}.json`: sound effects and music patterns.

Library ids are `<group>.<name>` in snake_case, for example `ghost.float` or `crypt.wall`. `packages/genie/scripts/build-generated.ts` reads this folder and writes `packages/genie/generated/asset-library.json`.
- **Status:** the Wave 1 slice is being authored by spec arcade-shelf. The rest of the library is deferred (`docs/deferred.md`).
