#!/usr/bin/env python3
"""Renders a level of the real recipe, templates/shelf/haunted-forest.json, to a PNG.
    python3 tools/art/render_level.py 1                  # tools/art/level-1.png, whole level at 2x
    python3 tools/art/render_level.py 4 --scale 1 --out /tmp/l4.png
    python3 tools/art/render_level.py 1 --screen 0       # one 160x144 phone screen from column 0, 3x
Level numbers count from 1. Sprites are drawn at their placements (hero at the start, frame 0 of
each animation, hazards, coins, the feather). Rows 0-1 and 17 are tinted as the HUD zones.
"""
import argparse
import json
from pathlib import Path

from PIL import Image

import art

HERE = Path(__file__).resolve().parent
RECIPE = HERE.parent.parent / "templates" / "shelf" / "haunted-forest.json"
HUD_TINT = (200, 60, 200)


def draw_tile(img, rows, px, py, transparent):
    art.blit(img, rows, px, py, transparent=transparent)


def render(recipe, n, hud=True):
    level = recipe["levels"][n - 1]
    tiles = {a["id"]: a["rows"] for a in recipe["assets"] if a["kind"] == "tile"}
    slots = {s["id"]: s["frames"] for s in recipe["artSlots"]}
    defs = {d["id"]: d for d in recipe["entityDefs"]}
    chars = {e["ch"]: e["tile"] for e in level["legend"]}
    w, h = level["width"] * 8, level["height"] * 8
    img = Image.new("RGB", (w, h))
    for y, row in enumerate(level["rows"]):
        for x, ch in enumerate(row):
            draw_tile(img, tiles[chars[ch]], x * 8, y * 8, False)

    def sprite(slot, size, px, py):
        frame = slots[slot][0]
        if size == 8:
            draw_tile(img, tiles[frame[0]], px, py, True)
        else:
            for i, tid in enumerate(frame):
                draw_tile(img, tiles[tid], px + (i % 2) * 8, py + (i // 2) * 8, True)

    for p in level["placements"]:
        d = defs[p["def"]]
        sprite(d["artSlot"], d["size"], p["x"] * 8, p["y"] * 8)
    player = recipe["player"]
    sprite(player["artSlot"], player["size"], level["start"]["x"] * 8, level["start"]["y"] * 8)
    if hud:
        for y0, y1 in ((0, 16), (136, 144)):
            for y in range(y0, y1):
                for x in range(w):
                    r, g, b = img.getpixel((x, y))
                    img.putpixel((x, y), ((r + HUD_TINT[0]) // 2, (g + HUD_TINT[1]) // 2, (b + HUD_TINT[2]) // 2))
    return img


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("level", type=int)
    p.add_argument("--scale", type=int)
    p.add_argument("--out")
    p.add_argument("--screen", type=int, help="first tile column of a 20-column phone screen")
    p.add_argument("--no-hud", action="store_true")
    a = p.parse_args()
    recipe = json.loads(RECIPE.read_text())
    img = render(recipe, a.level, hud=not a.no_hud)
    scale = a.scale or (3 if a.screen is not None else 2)
    if a.screen is not None:
        img = img.crop((a.screen * 8, 0, a.screen * 8 + 160, 144))
    out = Path(a.out) if a.out else HERE / f"level-{a.level}.png"
    img.resize((img.width * scale, img.height * scale), Image.NEAREST).save(out)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
