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
