#!/usr/bin/env python3
"""Draws the Asset Library: rewrites the frames of sprites and the tiles of tile sets under assets/library.
    python3 tools/art/library_art.py build       # update assets/library/sprites/*.json and tilesets/*.json
    python3 tools/art/library_art.py check       # run the art rules only, write nothing
    node_modules/.bin/biome format --write assets/library
    pnpm -C packages/genie exec tsx scripts/build-generated.ts   # regenerate generated/asset-library.json
The pictures live in lib_heroes.py, lib_monsters.py, lib_props.py and lib_kits.py. This script only
checks them and stores them. Entry ids, sizes and Tags are kept from the JSON that is already there, so
a redraw never renames anything. Shade 0 is transparent on sprites and the lightest colour on tiles.
"""
import json
import sys
from pathlib import Path

import lib_heroes
import lib_kits
import lib_monsters
import lib_props

LIB = Path(__file__).resolve().parent.parent.parent / "assets" / "library"
SPRITES = {}
SPRITES.update({k: v for k, v in lib_heroes.ALL.items()})
SPRITES.update(lib_monsters.ALL)
SPRITES.update(lib_props.ALL)


def tiles_of(rows16):
    assert len(rows16) == 16 and all(len(r) == 16 for r in rows16)
    quad = lambda r0, c0: [r[c0 : c0 + 8] for r in rows16[r0 : r0 + 8]]  # noqa: E731
    return [quad(0, 0), quad(0, 8), quad(8, 0), quad(8, 8)]


def frames_for(frames):
    first = frames[0]
    if len(first) == 16:
        return 16, [tiles_of(f) for f in frames]
    assert len(first) == 8 and all(len(r) == 8 for r in first), first
    return 8, [[f] for f in frames]


def build(write=True):
    seen = set()
    for path in sorted((LIB / "sprites").glob("*.json")):
        doc = json.loads(path.read_text())
        for entry in doc["entries"]:
            if entry["id"] not in SPRITES:
                continue
            size, frames = frames_for(SPRITES[entry["id"]])
            entry["size"], entry["frames"] = size, frames
            seen.add(entry["id"])
        if write:
            path.write_text(json.dumps(doc, indent=2) + "\n")
    missing = set(SPRITES) - seen
    assert not missing, f"sprite ids not in the library JSON: {sorted(missing)}"
    for name, tiles in lib_kits.KITS.items():
        path = LIB / "tilesets" / f"{name}.json"
        doc = json.loads(path.read_text()) if path.exists() else {"id": name, "kind": "tileset", "tags": lib_kits.SET_TAGS[name]}
        doc["tags"] = lib_kits.SET_TAGS[name]
        doc["tiles"] = tiles
        if write:
            path.write_text(json.dumps(doc, indent=2) + "\n")
    joints = [{"kit": k, "first": f, "second": s, "axis": ax} for k, f, s, ax in lib_kits.JOINTS]
    if write:
        (LIB / "joints.json").write_text(json.dumps({"joints": joints}, indent=2) + "\n")
    print(f"{'wrote' if write else 'checked'} {len(seen)} sprites and {len(lib_kits.KITS)} kits", file=sys.stderr)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "build"
    build(write=(cmd == "build"))
