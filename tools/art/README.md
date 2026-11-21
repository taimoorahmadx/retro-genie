# Art tooling

Pixel art for the haunted-forest shelf template, drawn as 8x8 tiles of shade digits (0-3).
Needs Python 3 and Pillow (`pip install pillow`). Run everything from the repo root.

```
python3 tools/art/art.py list                  # every tile with its role, and the tile count
python3 tools/art/art.py sheet                 # tools/art/sheet.png, all tiles at 8x
python3 tools/art/scene.py                     # tools/art/scene-art.png, two mock 160x144 screens at 3x
python3 tools/art/scene.py --scale 1 --out /tmp/s1.png   # true phone size, to judge legibility
python3 tools/art/scene.py --hero-feather      # tools/art/hero-feather.png close-up
python3 tools/art/art.py emit --out tools/art/tiles.json  # recipe-ready tile assets and art slots
```

`tiles.json` (run `node_modules/.bin/biome format --write tools/art/tiles.json` after emitting) holds `assets` (the exact `{id, kind: "tile", rows}` objects the recipe stores),
`artSlots` (hero and feather frames), `removedAssetIds` (current recipe tiles this art replaces)
and `counts`. Edit the tiles in `art.py`, then re-run the commands above and commit the PNGs.

Shade rules: far scenery is shade 1 only, mid scenery (trees) is shades 2 and 1, and the shade 3
outline belongs to gameplay objects. Shade 0 is transparent on sprites.

## Level previews and the level builder
```
python3 tools/art/build_forest.py            # rewrite templates/shelf/haunted-forest.json from tiles.json and the level data in the script
node_modules/.bin/biome format --write templates/shelf/haunted-forest.json
python3 tools/art/build_forest.py --print    # print the six level maps only
python3 tools/art/render_level.py 4          # tools/art/level-4.png, the real recipe at 2x (HUD rows tinted)
python3 tools/art/render_level.py 1 --screen 28   # one 160x144 phone screen from column 28, 3x
```
`build_forest.py` checks its own layout rules (pit width 3-5, no log in the take-off or landing zone of a
pit, trunks on ground, scenery clear of HUD rows, scenery in rows 2-9). Recipe tile ids for the ground and
scenery are short (`RENAME` in the script) because every level legend repeats them. The 16 px hero jumps
about 40 px high and 42 px far, so a pit of 3-5 tiles needs a take-off within about 17-33 px of the edge.
