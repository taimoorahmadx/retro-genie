#!/usr/bin/env python3
"""
polish_art.py
Transforms flat 1-bit binary silhouettes into authentic 4-shade Game Boy pixel art:
1. Interior flood-fill: Fills hollow wireframe cavities with Shade '1' (highlight) and Shade '2' (shadow).
2. Cleans up tileset skies: Wipes noisy dither speckles so backgrounds are crisp and atmospheric.
3. Handcrafted 8x8 micro-sprites for tiny_wizard and slime_8 for crisp shooter combat.
"""

import json
import os
import glob

SPRITES_DIR = "assets/library/sprites"
TILESETS_DIR = "assets/library/tilesets"

WIZARD_8_FRAMES = [
    [
        [
            "00030000",
            "00323000",
            "03222303",
            "03313303",
            "00323003",
            "03222303",
            "03222303",
            "00303000"
        ]
    ],
    [
        [
            "00030000",
            "00323000",
            "03222303",
            "03313303",
            "00323003",
            "03222303",
            "03222300",
            "00033000"
        ]
    ]
]

SLIME_8_FRAMES = [
    [
        [
            "00030000",
            "00313000",
            "03111300",
            "03131300",
            "31111130",
            "31111130",
            "03111300",
            "00333000"
        ]
    ],
    [
        [
            "00000000",
            "00030000",
            "00313000",
            "03131300",
            "31111130",
            "31111130",
            "31111130",
            "03333300"
        ]
    ]
]

def flood_fill_16(frame_tiles):
    # Assemble 16x16 grid from 4 tiles
    grid = [['0'] * 16 for _ in range(16)]
    for r in range(8):
        for c in range(8):
            grid[r][c] = frame_tiles[0][r][c]
            grid[r][c + 8] = frame_tiles[1][r][c]
            grid[r + 8][c] = frame_tiles[2][r][c]
            grid[r + 8][c + 8] = frame_tiles[3][r][c]

    visited = [[False] * 16 for _ in range(16)]
    queue = []
    for c in range(16):
        if grid[0][c] == '0': queue.append((c, 0))
        if grid[15][c] == '0': queue.append((c, 15))
    for r in range(16):
        if grid[r][0] == '0': queue.append((0, r))
        if grid[r][15] == '0': queue.append((15, r))

    while queue:
        cx, cy = queue.pop(0)
        if visited[cy][cx]: continue
        visited[cy][cx] = True
        for nx, ny in [(cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)]:
            if 0 <= nx < 16 and 0 <= ny < 16 and not visited[ny][nx] and grid[ny][nx] == '0':
                queue.append((nx, ny))

    # Fill unvisited cavities with 1 and bottom shadows with 2
    filled = [row[:] for row in grid]
    for r in range(16):
        for c in range(16):
            if not visited[r][c] and grid[r][c] == '0':
                filled[r][c] = '2' if r >= 11 else '1'

    # Split back into 4 tiles
    t0 = ["".join(filled[r][0:8]) for r in range(8)]
    t1 = ["".join(filled[r][8:16]) for r in range(8)]
    t2 = ["".join(filled[r + 8][0:8]) for r in range(8)]
    t3 = ["".join(filled[r + 8][8:16]) for r in range(8)]
    return [t0, t1, t2, t3]

def flood_fill_8(tile):
    grid = [list(row) for row in tile]
    visited = [[False] * 8 for _ in range(8)]
    queue = []
    for c in range(8):
        if grid[0][c] == '0': queue.append((c, 0))
        if grid[7][c] == '0': queue.append((c, 7))
    for r in range(8):
        if grid[r][0] == '0': queue.append((0, r))
        if grid[r][7] == '0': queue.append((7, r))

    while queue:
        cx, cy = queue.pop(0)
        if visited[cy][cx]: continue
        visited[cy][cx] = True
        for nx, ny in [(cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)]:
            if 0 <= nx < 8 and 0 <= ny < 8 and not visited[ny][nx] and grid[ny][nx] == '0':
                queue.append((nx, ny))

    filled = [row[:] for row in grid]
    for r in range(8):
        for c in range(8):
            if not visited[r][c] and grid[r][c] == '0':
                filled[r][c] = '1'

    return ["".join(row) for row in filled]

def polish_sprites():
    for fpath in glob.glob(os.path.join(SPRITES_DIR, "*.json")):
        with open(fpath, "r", encoding="utf-8") as f:
            data = json.load(f)
        
        changed = False
        for entry in data.get("entries", []):
            eid = entry.get("id", "")
            
            # Special handcrafted micro-sprites
            if eid in ("hero.tiny_wizard", "hero.wizard_8"):
                entry["frames"] = WIZARD_8_FRAMES
                changed = True
                continue
            if eid in ("enemy.slime_8", "enemy.slime_micro"):
                entry["frames"] = SLIME_8_FRAMES
                changed = True
                continue
            
            # Skip old hand-made shelf assets if they already have multi-shade depth
            if eid.startswith("hero.forest") or eid.startswith("hero.pumpkin"):
                continue

            size = entry.get("size", 16)
            new_frames = []
            for frame in entry.get("frames", []):
                if size == 16 and len(frame) == 4:
                    new_frames.append(flood_fill_16(frame))
                    changed = True
                elif size == 8 and len(frame) == 1:
                    new_frames.append([flood_fill_8(frame[0])])
                    changed = True
                else:
                    new_frames.append(frame)
            entry["frames"] = new_frames

        if changed:
            with open(fpath, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
            print(f"Polished sprites: {fpath}")

def polish_tilesets():
    for fpath in glob.glob(os.path.join(TILESETS_DIR, "*.json")):
        with open(fpath, "r", encoding="utf-8") as f:
            data = json.load(f)
        
        tid = data.get("id", "")
        changed = False
        for tile in data.get("tiles", []):
            role = tile.get("role", "")
            if role == "sky" or tile.get("name") == "sky":
                if tid == "space":
                    # Clean starry space sky: 2 clean pinprick stars, zero static!
                    tile["rows"] = [
                        "00000000",
                        "00000000",
                        "00100000",
                        "00000000",
                        "00000000",
                        "00000000",
                        "00000100",
                        "00000000"
                    ]
                else:
                    # Clean open atmosphere
                    tile["rows"] = ["00000000"] * 8
                changed = True

        if changed:
            with open(fpath, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=2)
            print(f"Polished tileset: {fpath}")

def main():
    polish_sprites()
    polish_tilesets()
    print("Art polish complete!")

if __name__ == "__main__":
    main()

