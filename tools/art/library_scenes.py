#!/usr/bin/env python3
"""Mock phone screens for each library kit: the real tiles, laid out the way a level would, with a hero
and an enemy standing in. Use them to judge seams, depth and contrast before a game uses a kit.
    python3 tools/art/library_scenes.py forest --scale 1 --out /tmp/s1.png   # true phone size
    python3 tools/art/library_scenes.py all                                  # tools/art/previews/scene-*.png at 4x
Rows 0-1 and 17 of a real level are the opaque HUD, so these scenes are 20 x 12 tiles of playfield.
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image

import library_preview as lp

LIB = lp.LIB

SCENES = {
    "forest": dict(
        legend={
            ".": "sky", "p": "far_pine_top", "q": "far_pine_body", "h": "far_hill",
            "T": "mid_canopy_top", "F": "mid_canopy_fill", "B": "mid_canopy_bottom",
            "L": "mid_canopy_left", "R": "mid_canopy_right", "[": "mid_canopy_bl", "]": "mid_canopy_br",
            "l": "mid_trunk_l", "r": "mid_trunk_r", "<": "mid_root_l", ">": "mid_root_r",
            "v": "mid_vine", "g": "top_grass", "G": "top_grass_b", "d": "fill_dirt", "D": "fill_dirt_b",
            "m": "deco_mushroom", "=": "platform_log",
        },
        rows=[
            "........................",
            "..TTTT.........TTTT.....",
            ".LFFFFR.......LFFFFR....",
            ".FFFFFF.......FFFFFF....",
            "..B[]B.v.......B[]B..v..",
            "....lr.....p.....lr.....",
            "....lr....pqp....lr..===",
            "....lr...pqqqp...lr.....",
            "hh..lr.hhqqqqqhh.lrmh...",
            "...<lr>..........<lr>...",
            "gGggggGgggGgggggGggGgggg",
            "dDdddDdddDdddDdddDddDddd",
        ],
        sprites=[("hero.forest_kid", 5, 8), ("ghost.chaser", 14, 8), ("coin.spin", 9, 9)],
        sprite_px=[("hero.forest_kid", 52, 64), ("bat.flap", 96, 24), ("wisp.glow", 140, 72)],
    ),
    "crypt": dict(
        legend={
            ".": "floor", "b": "floor_b", "c": "floor_c", "W": "wall", "t": "wall_top", "k": "wall_dark",
            "*": "wall_torch", "P": "mid_pillar_top", "|": "mid_pillar_shaft", "J": "mid_pillar_base",
            "a": "far_arch_tl", "e": "far_arch_tr", "x": "far_arch_bl", "y": "far_arch_br",
            "w": "far_wall", "o": "bones", "s": "cobweb", "u": "rubble",
        },
        rows=[
            "tttttttttttttttttttt",
            "W*WWWWWW*WWWWWWWW*WW",
            "ws.ww.aewwwww.wwwwsw",
            "w.w.wwxywwwww.ww.w.w",
            ".b.c.P..wwwwwP....b.",
            "..b..|.....b.|.c....",
            "c....|.o...c.|......",
            ".b.cu.J.b....J.b..uc",
            "tttttttt....tttttttt",
            "kkkkkkkk....kkkkkkkk",
            "...b...c....b...c..b",
            "c...b...b.c...b.c...",
        ],
        sprite_px=[("hero.crypt_explorer", 60, 56), ("ghost.chaser", 100, 56), ("candle.flame", 28, 72)],
    ),
    "graveyard": dict(
        legend={
            ".": "sky", "S": "far_spire_top", "s": "far_spire_body", "h": "far_hill",
            "f": "mid_fence", "P": "mid_fence_post", "Y": "mid_tree_fork", "y": "mid_tree_trunk",
            "Z": "mid_tree_base", "o": "mid_tomb_round", "x": "mid_tomb_cross", "_": "mid_tomb_slab",
            "g": "top_bare", "G": "top_grass", "r": "top_roots", "d": "fill_dirt", "n": "fill_stones",
            "k": "deco_pumpkin", "b": "deco_bones",
        },
        rows=[
            "........................",
            "....S...........S.......",
            "....s....Y......s.......",
            "....s....y......s.......",
            "hh..s...hyhh....s.hh....",
            "hhhh....hyhhh...shhhh...",
            "fPfffPff.y.fPfffPffffPff",
            "..o.x..._Z.o....x...o.x.",
            "...b..k...b......k...b..",
            "gGgrgGggGgrgGggGgrggGgGg",
            "dndddddndddndddddnddddnd",
            "dddndddddndddndddddndddd",
        ],
        sprite_px=[("hero.dash_runner", 40, 56), ("spikes.floor", 96, 72), ("bat.flap", 110, 20)],
    ),
    "night_sky": dict(
        legend={
            ".": "sky", "~": "sky_haze", "u": "sky_dusk", "a": "far_star_a", "b": "far_star_b",
            "1": "far_moon_tl", "2": "far_moon_tr", "3": "far_moon_bl", "4": "far_moon_br",
            "l": "far_cloud_l", "m": "far_cloud_m", "r": "far_cloud_r", "h": "far_hills",
            "U": "tower_up", "B": "tower_body", "W": "tower_window", "D": "tower_down",
            "g": "top_ground", "d": "fill_ground",
        },
        rows=[
            "uuuuuaauuuuuuuuBBuuu",
            "uuuuuuuuuuuuuuuBWuuu",
            "uauu12uuuuuuuuuBBuuu",
            "uuuu34uuuuuubuuDDuuu",
            "~~~~~~~~~~~~~~~~~~~~",
            "....................",
            "..lmmr..........lmr.",
            "....................",
            "..hh...........UU...",
            "hhhhhh..hhhhhhhBWhh.",
            "hhhhhh..hhhhhhhBBhhh",
            "gggggggggggggggggggg",
        ],
        sprite_px=[("hero.flap_ghost", 40, 44), ("bat.flap", 90, 60)],
    ),
}


def load_tiles(kit):
    doc = json.loads((LIB / "tilesets" / f"{kit}.json").read_text())
    return {t["name"]: t["rows"] for t in doc["tiles"]}


def load_sprite(sprite_id):
    for entry in lp.load_sprites():
        if entry["id"] == sprite_id:
            return entry["size"], lp.sprite_frames(entry)[0]
    raise KeyError(sprite_id)


def render(kit, scale=4):
    spec = SCENES[kit]
    tiles = load_tiles(kit)
    rows = spec["rows"]
    width = max(len(r) for r in rows)
    img = Image.new("RGB", (160, len(rows) * 8), lp.PAL[0])
    for y, row in enumerate(rows):
        for x, ch in enumerate(row[:20]):
            lp.px(img, tiles[spec["legend"][ch]], x * 8, y * 8, False)
    for sprite_id, x, y in spec["sprite_px"]:
        size, frame = load_sprite(sprite_id)
        lp.px(img, frame, x, y, True)
    return img.resize((img.width * scale, img.height * scale), Image.NEAREST)


def render_all(outdir):
    for kit in SCENES:
        render(kit).save(Path(outdir) / f"scene-{kit}.png")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("kit", choices=list(SCENES) + ["all"])
    p.add_argument("--scale", type=int, default=4)
    p.add_argument("--out")
    a = p.parse_args()
    if a.kit == "all":
        out = lp.HERE / "previews"
        out.mkdir(exist_ok=True)
        render_all(out)
    else:
        out = Path(a.out or lp.HERE / "previews" / f"scene-{a.kit}.png")
        render(a.kit, a.scale).save(out)
    print(f"wrote {out}", file=sys.stderr)


if __name__ == "__main__":
    main()
