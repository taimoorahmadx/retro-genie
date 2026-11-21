#!/usr/bin/env python3
"""Renders the Asset Library (assets/library/**) to PNG, straight from the JSON files.
    python3 tools/art/library_preview.py sprites [--group heroes] [--out PATH]
    python3 tools/art/library_preview.py kit forest [--out PATH]     # one tile set, plus a mock strip
    python3 tools/art/library_preview.py all                         # every preview into tools/art/previews/
Sprites are drawn on three backings, because that is how a hero is actually seen: sky (shade 0),
a dark trunk (shade 2) and the phone-size 1x. Shade 0 is transparent on sprites.
Tile-set tiles are drawn flat (shade 0 is the lightest colour there).
"""
import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
LIB = HERE.parent.parent / "assets" / "library"
PAL = [(0xD8, 0xE8, 0xB0), (0x8C, 0xAA, 0x6A), (0x3E, 0x5C, 0x3E), (0x14, 0x20, 0x14)]
LABEL = (255, 255, 255)
BACK = (70, 70, 90)


def px(img, rows, ox, oy, transparent):
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if transparent and ch == "0":
                continue
            img.putpixel((ox + x, oy + y), PAL[int(ch)])


def sprite_frames(entry):
    """Each frame as a list of pixel rows (8 or 16 wide)."""
    out = []
    for frame in entry["frames"]:
        if entry["size"] == 8:
            out.append(frame[0])
        else:
            tl, tr, bl, br = frame
            out.append([a + b for a, b in zip(tl, tr)] + [a + b for a, b in zip(bl, br)])
    return out


def load_sprites(group=None):
    entries = []
    for f in sorted((LIB / "sprites").glob("*.json")):
        if group and f.stem != group:
            continue
        entries.extend(json.loads(f.read_text())["entries"])
    return entries


def sprite_sheet(entries, scale=5):
    pad = 8
    cell = 16 * scale + pad
    label_h = 14
    # per entry: one row of frames on sky, one on dark, then a 1x strip
    row_w = max(len(e["frames"]) for e in entries) * 2 * cell + 90
    img = Image.new("RGB", (row_w, len(entries) * (16 * scale + label_h + pad)), BACK)
    d = ImageDraw.Draw(img)
    y = 0
    for e in entries:
        size = e["size"]
        d.text((4, y + 2), e["id"], fill=LABEL)
        x = 4
        for rows in sprite_frames(e):
            for backing in (0, 2):
                tile = Image.new("RGB", (size, size), PAL[backing])
                px(tile, rows, 0, 0, True)
                img.paste(tile.resize((size * scale, size * scale), Image.NEAREST), (x, y + label_h))
                x += 16 * scale + pad
        # true size (1x), the phone view, on sky
        for rows in sprite_frames(e):
            tile = Image.new("RGB", (size, size), PAL[0])
            px(tile, rows, 0, 0, True)
            img.paste(tile, (x, y + label_h))
            x += size + 3
        y += 16 * scale + label_h + pad
    return img


def kit_sheet(name, scale=6, cols=8):
    data = json.loads((LIB / "tilesets" / f"{name}.json").read_text())
    tiles = data["tiles"]
    cw, ch = 8 * scale + 10, 8 * scale + 24
    rows = (len(tiles) + cols - 1) // cols
    img = Image.new("RGB", (cols * cw, rows * ch), BACK)
    d = ImageDraw.Draw(img)
    for i, t in enumerate(tiles):
        ox, oy = (i % cols) * cw + 5, (i // cols) * ch + 4
        small = Image.new("RGB", (8, 8))
        px(small, t["rows"], 0, 0, False)
        img.paste(small.resize((8 * scale, 8 * scale), Image.NEAREST), (ox, oy))
        mark = "#" if t["solid"] else " "
        d.text((ox, oy + 8 * scale + 2), (mark + t["name"])[:11], fill=LABEL)
    return img


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("cmd", choices=["sprites", "kit", "all"])
    p.add_argument("name", nargs="?")
    p.add_argument("--group")
    p.add_argument("--out")
    a = p.parse_args()
    if a.cmd == "sprites":
        out = Path(a.out or HERE / "previews" / f"sprites-{a.group or 'all'}.png")
        out.parent.mkdir(parents=True, exist_ok=True)
        sprite_sheet(load_sprites(a.group)).save(out)
        print(f"wrote {out}", file=sys.stderr)
    elif a.cmd == "kit":
        out = Path(a.out or HERE / "previews" / f"kit-{a.name}.png")
        out.parent.mkdir(parents=True, exist_ok=True)
        kit_sheet(a.name).save(out)
        print(f"wrote {out}", file=sys.stderr)
    else:
        outdir = HERE / "previews"
        outdir.mkdir(parents=True, exist_ok=True)
        for g in ("heroes", "monsters", "pickups", "props", "cats"):
            sprite_sheet(load_sprites(g)).save(outdir / f"sprites-{g}.png")
        for k in ("forest", "crypt", "graveyard", "night_sky"):
            kit_sheet(k).save(outdir / f"kit-{k}.png")
        try:
            from library_scenes import render_all  # mock strips, once the kits exist

            render_all(outdir)
        except ImportError:
            pass
        print(f"wrote previews into {outdir}", file=sys.stderr)


if __name__ == "__main__":
    main()
