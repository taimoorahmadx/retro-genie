#!/usr/bin/env python3
"""Mock phone-screen scenes (160x144) built from the tiles in art.py.

    python3 tools/art/scene.py                  # tools/art/scene-art.png, 3x, two screens
    python3 tools/art/scene.py --scale 1 --out /tmp/s1.png   # true size, to judge legibility
    python3 tools/art/scene.py --hero-feather   # tools/art/hero-feather.png close-up

Rows 0-1 and row 17 are the HUD in the game: keep the scenery clear of them.
"""
import argparse
from pathlib import Path

from PIL import Image

import art

HERE = Path(__file__).resolve().parent

LEGEND = {
    ".": "f_sky", "G": "f_grass_top", "#": "f_dirt", "=": "f_log_platform",
    "a": "pine_t", "b": "pine_b", "h": "hill", "m": "decor",
    "F": "can_f", "T": "can_t", "U": "can_b", "l": "can_l", "r": "can_r",
    "x": "trk_l", "y": "trk_r", "p": "root_l", "q": "root_r", "n": "lean",
    "v": "vine", "D": "door_exit",
}

SCREEN_A = [
    "....................",
    "....................",
    ".TTTTTT.......TTTT..",
    "lFFFFFFr.....lFFFFr.",
    "lFFFFFFr.....lFFFFr.",
    ".UUUUUU.......UUUU..",
    ".v....v.......v..v..",
    "...xy.........xy....",
    "...xy..a......xy....",
    "..nxy..b..a...xy....",
    "...xy..b..b...xy.=..",
    "...xy..b..b...xy....",
    "...xy..b..b...xy....",
    "...xy.ab..b..nxy....",
    "...xy.bb.bb...xy....",
    "..pqhhhhhhhhhhpqhhm.",
    "GGGGGGGGGGGGGGGGGGGG",
    "####################",
]
# (tile or 16x16 prefix, x, y, is16)
SPRITES_A = [
    ("hero_a", 40, 112, True),
    ("hero_b", 104, 112, True),
    ("feather", 72, 56, True),
    ("wisp_0", 76, 120, False),
    ("gloom_0", 128, 120, False),
    ("coin_0", 60, 92, False),
    ("coin_1", 68, 92, False),
]

SCREEN_B = [
    "....................",
    "....................",
    "..TTTTTTTTTTTT......",
    ".lFFFFFFFFFFFFr.....",
    "lFFFFFFFFFFFFFFr....",
    ".UUUUUUUUUUUUUU.....",
    "..v...v....v..v.....",
    "..v....a..........aa",
    ".......b.....a....bb",
    "....===.b....b..=...",
    ".........b...b......",
    "......aa.b...b......",
    ".....=...b...b..====",
    "..........b.hb......",
    "...a....bhhhhb......",
    "..hhhhhhhhhhhhhhhhm.",
    "GGGGGGGGGGGGGG..GGGG",
    "##############..####",
]
SPRITES_B = [
    ("hero_b", 24, 112, True),
    ("gloom_1", 90, 120, False),
    ("wisp_1", 56, 120, False),
    ("coin_2", 40, 72, False),
    ("coin_3", 128, 88, False),
    ("door", 152, 120, False),
]


def draw_screen(rows, sprites):
    img = Image.new("RGB", (160, 144))
    for ry, line in enumerate(rows):
        for cx, ch in enumerate(line):
            art.blit(img, art.TILES[LEGEND[ch]][1], cx * 8, ry * 8)
    for name, x, y, is16 in sprites:
        if name == "door":
            art.blit(img, art.TILES["door_exit"][1], x, y)
        elif is16:
            kind = name.split("_")
            if kind[0] == "hero":
                f = kind[1]
                parts = [(f"hero_tl", 0, 0), (f"hero_tr", 8, 0), (f"hero_bl_{f}", 0, 8), (f"hero_br_{f}", 8, 8)]
            else:
                parts = [(f"feather_{p}", dx, dy) for p, dx, dy in (("tl", 0, 0), ("tr", 8, 0), ("bl", 0, 8), ("br", 8, 8))]
            for tname, dx, dy in parts:
                art.blit(img, art.TILES[tname][1], x + dx, y + dy, transparent=True)
        else:
            art.blit(img, art.TILES[name][1], x, y, transparent=True)
    return img


def hero_feather(scale=14):
    img = Image.new("RGB", (16 * 4 + 8 * 3, 16), art.PAL[0])
    x = 0
    for f in ("a", "b"):
        for tname, dx, dy in ((f"hero_tl", 0, 0), (f"hero_tr", 8, 0), (f"hero_bl_{f}", 0, 8), (f"hero_br_{f}", 8, 8)):
            art.blit(img, art.TILES[tname][1], x + dx, dy, transparent=True)
        x += 20
    for tname, dx, dy in (("feather_tl", 0, 0), ("feather_tr", 8, 0), ("feather_bl", 0, 8), ("feather_br", 8, 8)):
        art.blit(img, art.TILES[tname][1], x + dx, dy, transparent=True)
    x += 20
    for tname in ("wisp_0", "gloom_0", "coin_0"):
        art.blit(img, art.TILES[tname][1], x, 4, transparent=True)
        x += 10
    return img.resize((img.width * scale, img.height * scale), Image.NEAREST)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--scale", type=int, default=3)
    p.add_argument("--out")
    p.add_argument("--hero-feather", action="store_true")
    a = p.parse_args()
    if a.hero_feather:
        out = Path(a.out) if a.out else HERE / "hero-feather.png"
        hero_feather().save(out)
        return
    s = a.scale
    one = draw_screen(SCREEN_A, SPRITES_A)
    two = draw_screen(SCREEN_B, SPRITES_B)
    both = Image.new("RGB", (160 * 2 + 8, 144), (200, 60, 200))
    both.paste(one, (0, 0))
    both.paste(two, (168, 0))
    out = Path(a.out) if a.out else HERE / "scene-art.png"
    both.resize((both.width * s, both.height * s), Image.NEAREST).save(out)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
