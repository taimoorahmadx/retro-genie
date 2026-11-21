#!/usr/bin/env python3
"""Pixel art for the haunted-forest shelf template.

Every tile is 8 rows of 8 shade digits (0-3), the same shape the recipe stores
in `assets[].rows`. Shade 0 is transparent on sprites and the lightest colour on
background tiles.

    python3 tools/art/art.py sheet           # write tools/art/sheet.png
    python3 tools/art/art.py emit            # print recipe-ready JSON
    python3 tools/art/art.py emit --out tools/art/tiles.json
    python3 tools/art/art.py list            # one line per tile with its role

Shade discipline (one background layer, no parallax):
  far scenery        shade 1 only
  mid scenery        shades 2 and 1, shade 3 only for small clumps
  gameplay objects   shade 3 outline (hero, enemies, coins, feather, ground)
"""
import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent

# graveyard_green, shade 0 (lightest) to 3 (darkest)
PAL = [(0xD8, 0xE8, 0xB0), (0x8C, 0xAA, 0x6A), (0x3E, 0x5C, 0x3E), (0x14, 0x20, 0x14)]


def R(start, s, width=16):
    """A row of `width` shade digits with `s` placed at column `start`."""
    right = width - start - len(s)
    assert start >= 0 and right >= 0, (start, s)
    return "0" * start + s + "0" * right


def split16(rows):
    assert len(rows) == 16 and all(len(r) == 16 for r in rows), [len(r) for r in rows]

    def quad(r0, c0):
        return [r[c0 : c0 + 8] for r in rows[r0 : r0 + 8]]

    return {"tl": quad(0, 0), "tr": quad(0, 8), "bl": quad(8, 0), "br": quad(8, 8)}


# ---- hero 16x16, spooky-cute kid in a floppy pointed hat --------------------
# Rows 0-7 (the hat) become hero_tl / hero_tr and are shared by both frames.
# Rows 8-15 differ per frame: same face and body, different legs.
HERO_HAT = [
    R(8, "33"),
    R(7, "3223"),
    R(6, "322223"),
    R(5, "32122223"),
    R(4, "3211222223"),
    R(3, "321122222223"),
    R(3, "322222222223"),
    R(1, "33333333333333"),
]
HERO_FACE = [
    R(3, "3111111113"),
    R(3, "3131111313"),  # eyes, 2 rows tall
    R(3, "3131111313"),
    R(3, "3211331123"),  # cheeks and mouth
    R(4, "33333333"),  # chin
    R(3, "3211111123"),  # tunic
]
HERO_A = HERO_HAT + HERO_FACE + [R(4, "32300323"), R(3, "3333003333")]
HERO_B = HERO_HAT + HERO_FACE + [R(3, "3230000323"), R(2, "333300003333")]


# name -> (role, rows)
TILES = {}


def add(name, role, rows):
    assert len(rows) == 8 and all(len(r) == 8 and set(r) <= set("0123") for r in rows), name
    assert name not in TILES, name
    TILES[name] = (role, rows)


def add16(prefix, role, rows16, suffix=""):
    q = split16(rows16)
    for part in ("tl", "tr", "bl", "br"):
        add(f"{prefix}_{part}{suffix}", role, q[part])


_hero_a = split16(HERO_A)
_hero_b = split16(HERO_B)
assert _hero_a["tl"] == _hero_b["tl"] and _hero_a["tr"] == _hero_b["tr"], "head must be shared"
add("hero_tl", "hero head, shared by both frames", _hero_a["tl"])
add("hero_tr", "hero head, shared by both frames", _hero_a["tr"])
add("hero_bl_a", "hero frame A, bottom left", _hero_a["bl"])
add("hero_br_a", "hero frame A, bottom right", _hero_a["br"])
add("hero_bl_b", "hero frame B, bottom left", _hero_b["bl"])
add("hero_br_b", "hero frame B, bottom right", _hero_b["br"])
# ---- feather item, 8x8: a diagonal plume with a vein, barbs on the lower edge and a quill --------
add("feather_0", "feather item 8x8", [
    "00003330",
    "00031113",
    "00311123",
    "03112133",
    "31121330",
    "32123300",
    "32330000",
    "33300000",
])

# ---- enemies and coins (8x8 sprites) ---------------------------------------
add("wisp_0", "wisp enemy frame 0", [
    "00003300",
    "00033000",
    "00311300",
    "03111130",
    "31311313",
    "31311313",
    "03211230",
    "00303030",
])
add("wisp_1", "wisp enemy frame 1", [
    "00330000",
    "00033000",
    "00311300",
    "03111130",
    "31311313",
    "31311313",
    "03211230",
    "00030300",
])
add("gloom_0", "gloom enemy frame 0", [
    "03000030",
    "03300330",
    "03333330",
    "32122123",
    "32122123",
    "32233223",
    "32222223",
    "03303300",
])
add("gloom_1", "gloom enemy frame 1", [
    "03000030",
    "03300330",
    "03333330",
    "32122123",
    "32122123",
    "32233223",
    "32222223",
    "03033030",
])
# coins, door, log and the ground are unchanged from the current recipe
add("coin_0", "coin frame 0 (unchanged)", ["00333300", "03111130", "31122113", "31122113", "31122113", "31122113", "03111130", "00333300"])
add("coin_1", "coin frame 1 (unchanged)", ["00033000", "00311300", "00311300", "00311300", "00311300", "00311300", "00311300", "00033000"])
add("coin_2", "coin frame 2 (unchanged)", ["00033000"] * 8)
add("coin_3", "coin frame 3 (unchanged)", ["00033000", "00311300", "00311300", "00311300", "00311300", "00311300", "00311300", "00033000"])
add("door_exit", "exit door (unchanged)", ["03333330", "32222223", "32111123", "32111123", "32111123", "32111123", "32111123", "33333333"])
add("f_sky", "sky (unchanged)", ["00000000"] * 8)
add("f_grass_top", "solid ground, grass (unchanged)", ["01010010", "11111111", "21212121", "22222222", "22232222", "22222232", "22322222", "22222222"])
add("f_dirt", "solid ground, dirt (unchanged)", ["21212121", "22222222", "22232222", "22222232", "22322222", "22222222", "23222322", "22222222"])
add("f_log_platform", "solid log platform (unchanged)", ["33333333", "32222223", "32232223", "33333333", "00000000", "00000000", "00000000", "00000000"])

# ---- canopy kit: shade 2 mass, shade 1 leaf light, a few shade 3 clumps -----
add("can_f", "canopy fill", [
    "22122212",
    "21222122",
    "22232222",
    "12221222",
    "22212232",
    "21222122",
    "22122212",
    "22222122",
])
add("can_t", "canopy top edge (repeat across)", [
    "00000000",
    "00111100",
    "01122211",
    "12221222",
    "22212222",
    "22222122",
    "21222122",
    "22122212",
])
add("can_b", "canopy bottom, hanging leaves (repeat across)", [
    "22122212",
    "21222122",
    "22222322",
    "02222220",
    "02202220",
    "00200200",
    "00000000",
    "00000000",
])
# The bottom row of a canopy over its trunk: the bough runs straight down into trk_l / trk_r, so
# there is no gap between the leaves and the wood. The last row of each matches row 0 of the trunk.
add("can_bl", "canopy bottom over the trunk, left half", [
    "22122212",
    "21222122",
    "22222322",
    "02222222",
    "02212222",
    "00221222",
    "00222122",
    "00221222",
])
add("can_br", "canopy bottom over the trunk, right half", [
    "22122212",
    "21222122",
    "22222322",
    "22222220",
    "22212220",
    "22122220",
    "22212220",
    "22122220",
])
add("can_l", "canopy left edge", [
    "00122222",
    "01222122",
    "12212222",
    "12222212",
    "12221222",
    "01222222",
    "00122212",
    "00022222",
])
add("can_r", "canopy right edge", [
    "22222100",
    "22122210",
    "22222221",
    "21222221",
    "22212221",
    "22222210",
    "21222100",
    "22222000",
])

# ---- gnarled trunk, 2 tiles wide, plus root flare and a branch --------------
add("trk_l", "trunk left half (sways 2 px, repeats down)", [
    "00221222",
    "02212222",
    "22212222",
    "22221322",
    "22221222",
    "02212222",
    "00222122",
    "00221222",
])
add("trk_r", "trunk right half (sways 2 px, repeats down)", [
    "22122220",
    "22212200",
    "22212000",
    "22232000",
    "22122000",
    "22122200",
    "22122220",
    "22212220",
])
add("root_l", "root flare, left base", [
    "00221222",
    "02212222",
    "02222122",
    "22212222",
    "22222222",
    "22221222",
    "22222222",
    "23222222",
])
add("root_r", "root flare, right base", [
    "22122220",
    "22222220",
    "22212222",
    "22222222",
    "22122222",
    "22222222",
    "22222122",
    "22222232",
])
add("lean", "branch (bough) out of the left of the trunk, joins at rows 2-4", [
    "22200000",
    "12222000",
    "01222222",
    "00122222",
    "00012222",
    "00000000",
    "00000000",
    "00000000",
])
add("vine", "hanging vine", [
    "00220000",
    "00220000",
    "00221100",
    "00220000",
    "01122000",
    "00220000",
    "00022000",
    "00033000",
])

# ---- far scenery: shade 1 only, so it recedes -------------------------------
add("pine_t", "far pine, top (stack pine_b under it): dithered edge, so it reads soft", [
    "00011000",
    "00011000",
    "00111100",
    "00111100",
    "01011010",
    "01111110",
    "10111101",
    "11111111",
])
add("pine_b", "far pine, body (repeat to grow taller): dithered edge", [
    "01111110",
    "01111110",
    "10111101",
    "11111111",
    "01111110",
    "01111110",
    "10111101",
    "11111111",
])
add("hill", "far hill (repeat across, one row above the grass)", [
    "00000000",
    "00000000",
    "00000000",
    "00011000",
    "00111100",
    "01111110",
    "11111111",
    "11111111",
])

# ---- ground decor: one tile, a tuft on the left and a mushroom on the right -
add("decor", "ground decor: mushroom on the left, tuft on the right", [
    "00000000",
    "02222000",
    "22122000",
    "22222002",
    "01100202",
    "01100222",
    "01102222",
    "01122222",
])

# ids of the current recipe tiles this art replaces or removes
REMOVED_IDS = ["f_tree_trunk", "f_leaves", "hero_0", "hero_1"]
# ids already in the current recipe (redrawn ones count as replaced, not new)
CURRENT_IDS = [
    "f_sky", "f_grass_top", "f_dirt", "f_tree_trunk", "f_leaves", "f_log_platform",
    "hero_0", "hero_1", "wisp_0", "wisp_1", "gloom_0", "gloom_1",
    "coin_0", "coin_1", "coin_2", "coin_3", "feather_0", "door_exit",
]

ART_SLOTS = [
    {"id": "hero_art", "frames": [
        ["hero_tl", "hero_tr", "hero_bl_a", "hero_br_a"],
        ["hero_tl", "hero_tr", "hero_bl_b", "hero_br_b"],
    ]},
    {"id": "feather_art", "frames": [["feather_0"]]},
]


def assets():
    return [{"id": n, "kind": "tile", "rows": rows} for n, (_, rows) in TILES.items()]


def blit(img, tile, px, py, transparent=False):
    for y, row in enumerate(tile):
        for x, ch in enumerate(row):
            if transparent and ch == "0":
                continue
            img.putpixel((px + x, py + y), PAL[int(ch)])


def sheet(scale=8, cols=10):
    from PIL import Image, ImageDraw

    cell_w, cell_h = 8 * scale + 18, 8 * scale + 22
    n = len(TILES)
    rows = (n + cols - 1) // cols
    img = Image.new("RGB", (cols * cell_w, rows * cell_h), (200, 60, 200))
    draw = ImageDraw.Draw(img)
    for i, (name, (_, tile)) in enumerate(TILES.items()):
        ox, oy = (i % cols) * cell_w + 5, (i // cols) * cell_h + 4
        small = Image.new("RGB", (8, 8))
        blit(small, tile, 0, 0)
        img.paste(small.resize((8 * scale, 8 * scale), Image.NEAREST), (ox, oy))
        draw.text((ox, oy + 8 * scale + 3), name[:12], fill=(255, 255, 255))
    return img


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("cmd", choices=["sheet", "emit", "list"])
    p.add_argument("--out", help="output path (sheet: png, emit: json)")
    a = p.parse_args(argv)
    if a.cmd == "sheet":
        out = Path(a.out) if a.out else HERE / "sheet.png"
        sheet().save(out)
        print(f"wrote {out}", file=sys.stderr)
    elif a.cmd == "emit":
        new = [n for n in TILES if n not in CURRENT_IDS]
        doc = {
            "assets": assets(),
            "artSlots": ART_SLOTS,
            "removedAssetIds": REMOVED_IDS,
            "counts": {
                "tiles": len(TILES),
                "currentTiles": len(CURRENT_IDS),
                "newIds": len(new),
                "removedIds": len(REMOVED_IDS),
                "net": len(TILES) - len(CURRENT_IDS),
                "newTileBytes": len(json.dumps([a for a in assets() if a["id"] not in CURRENT_IDS], separators=(",", ":"))),
            },
        }
        text = json.dumps(doc, indent=1)
        if a.out:
            Path(a.out).write_text(text + "\n")
            print(f"wrote {a.out}", file=sys.stderr)
        else:
            print(text)
    else:
        for n, (role, _) in TILES.items():
            print(f"{n:16} {role}")
        new = [n for n in TILES if n not in CURRENT_IDS]
        print(f"\n{len(TILES)} tiles, {len(new)} new ids, {len(REMOVED_IDS)} removed, net {len(TILES) - len(CURRENT_IDS):+d}")


if __name__ == "__main__":
    main()
