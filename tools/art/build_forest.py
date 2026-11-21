#!/usr/bin/env python3
"""Builds the art and level parts of templates/shelf/haunted-forest.json.
    python3 tools/art/build_forest.py            # rewrite the recipe (then run biome format)
    python3 tools/art/build_forest.py --print    # print the six level maps only
Reads tiles.json (the art kit) and the current recipe, keeps rules, audio, counters and the story
flags, and replaces the tile assets, art slots, player size, feather size and the six levels.
Level layout is data below: pits, trees, pines, hills, vines, logs, coins and hazards per level.
"""
import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
RECIPE = HERE.parent.parent / "templates" / "shelf" / "haunted-forest.json"
W, H = 96, 18
GROUND, DIRT = 16, 17

# map character -> tile id
CH = {
    ".": "sky", "G": "grs", "#": "dirt", "=": "log", "D": "door",
    "a": "pnt", "b": "pnb", "h": "hl", "m": "dc",
    "F": "cf", "T": "ct", "U": "cb", "l": "cl", "r": "cr",
    "A": "cjl", "B": "cjr", "x": "tkl", "y": "tkr", "p": "rtl", "q": "rtr", "n": "ln", "v": "vn",
}
SOLID = ["grs", "dirt", "log"]
PINE_TOP, PINE_GAP = 9, 4
# The recipe repeats tile ids in every level legend, so they are short there. tiles.json keeps the
# art kit names; this table maps them (the pixels are copied unchanged).
RENAME = {
    "f_sky": "sky", "f_grass_top": "grs", "f_dirt": "dirt", "f_log_platform": "log",
    "door_exit": "door", "pine_t": "pnt", "pine_b": "pnb", "hill": "hl", "decor": "dc",
    "can_bl": "cjl", "can_br": "cjr", "can_f": "cf", "can_t": "ct", "can_b": "cb", "can_l": "cl", "can_r": "cr",
    "trk_l": "tkl", "trk_r": "tkr", "root_l": "rtl", "root_r": "rtr", "lean": "ln", "vine": "vn",
}


class Level:
    def __init__(self, spec):
        self.spec = spec
        self.g = [["."] * W for _ in range(H)]
        self.clash = []

    def put(self, x, y, c, only_sky=False):
        if 0 <= x < W and 2 <= y <= 15:
            if not only_sky or self.g[y][x] in ".h":
                self.g[y][x] = c

    def tree(self, tx, w, top, hh, lean=None, vines=()):
        x0 = tx + 1 - w // 2
        bottom = top + hh - 1
        for i in range(w):
            x = x0 + i
            if 0 < i < w - 1:
                self.put(x, top, "T")
                self.put(x, bottom, "U")
            for y in range(top + 1, bottom):
                self.put(x, y, "l" if i == 0 else "r" if i == w - 1 else "F")
        # the canopy's last row at the trunk joins the wood with no gap
        self.put(tx, bottom, "A")
        self.put(tx + 1, bottom, "B")
        for y in range(bottom + 1, 15):
            self.put(tx, y, "x")
            self.put(tx + 1, y, "y")
        self.put(tx, 15, "p")
        self.put(tx + 1, 15, "q")
        if lean is not None:
            self.put(tx - 1, lean, "n", only_sky=True)
        for dx, ln in vines:
            for k in range(ln):
                self.put(x0 + dx, bottom + 1 + k, "v")

    def pine(self, x, top):
        self.put(x, top, "a", only_sky=True)
        for y in range(top + 1, 15):
            self.put(x, y, "b", only_sky=True)
        self.put(x, 15, "h", only_sky=True)

    def build(self):
        s = self.spec
        pits = set()
        for p, w in s["pits"]:
            pits.update(range(p, p + w))
        rng = random.Random(s["seed"])
        ground = [x for x in range(W) if x not in pits]
        # far hills: runs of 6-12 tiles on the ground, with gaps, so the band is never uniform
        x = 0
        while x < W:
            run = rng.randint(6, 12)
            for hx in range(x, min(W, x + run)):
                self.put(hx, 15, "h")
            x += run + rng.randint(2, 5)
        # far pines are a soft treeline: low (top row 9 or lower), and at least 4 columns apart
        last = -99
        for x, top in sorted(s["pines"]):
            if x not in pits and x - last >= PINE_GAP:
                self.pine(x, max(top, PINE_TOP))
                last = x
        for t in s["trees"]:
            self.tree(*t[:4], lean=t[4] if len(t) > 4 else None, vines=t[5] if len(t) > 5 else ())
        # ground decor: mushrooms and tufts, never on a trunk, a hazard or a pit
        spots = [x for x in ground if self.g[15][x] in ".h" and x > 1 and x < 90
                 and all(abs(x - hx) > 1 for _, hx in s["hazards"])]
        rng.shuffle(spots)
        placed = []
        for x in spots:
            if len(placed) < 10 and all(abs(x - o) > 5 for o in placed):
                placed.append(x)
                self.put(x, 15, "m")
        for x, y, n in s["logs"]:
            for i in range(n):
                if self.g[y][x + i] in "xynpqTUFlrAB":
                    self.clash.append(f"{s['id']}: log at {x + i},{y} overlaps a tree")
                self.g[y][x + i] = "="
        for x in range(W):
            self.g[GROUND][x] = "." if x in pits else "G"
            self.g[DIRT][x] = "." if x in pits else "#"
        self.g[15][93] = "D"
        return ["".join(r) for r in self.g]


def coins_for(spec):
    """Two coins in the jump arc over each pit, one over each log of 4 or more tiles."""
    out = []
    for p, w in spec["pits"]:
        out += [(p + 1, 11), (p + w - 2, 11)]
    for x, y, n in spec["logs"]:
        if n >= 4:
            out += [(x + 1, y - 2)]
    out += spec.get("coins", [])
    fx, fy = spec.get("feather", (-9, -9))
    return [(x, y) for x, y in out if not (fx <= x < fx + 2 and fy <= y < fy + 2)]


# ---------------------------------------------------------------------------------------------
# Trees are (trunk x, canopy width, canopy top row, canopy rows, lean row, [(vine dx, length)]).
# Pines are (x, top row). Logs are (x, row, length). Hazards are (def, x).
LEVELS = [
    dict(  # 1: the edge of the wood, a few big trees, wide sky between
        id="forest_1", seed=11,
        pits=[(26, 3), (60, 3)],
        trees=[
            (5, 7, 2, 4, 9, [(1, 1), (4, 2)]),
            (19, 5, 3, 3, None, [(2, 1)]),
            (44, 9, 2, 4, 10, [(5, 2), (7, 1)]),
            (70, 6, 3, 4, 9, [(1, 1)]),
            (87, 5, 3, 4, None, [(3, 2)]),
        ],
        pines=[(11, 7), (12, 9), (31, 6), (33, 8), (55, 7), (59, 7), (64, 8), (66, 6), (79, 7), (81, 9)],
        logs=[(34, 12, 4), (40, 9, 4), (14, 12, 3), (67, 12, 3)],
        coins=[(15, 10), (68, 10), (80, 14), (20, 14), (48, 14)],
        feather=(41, 7),
        hazards=[("wisp", 13), ("wisp", 36), ("wisp", 48), ("wisp", 77)],
    ),
    dict(  # 2: more trees, pines start to crowd, tall vines
        id="forest_2", seed=22,
        pits=[(23, 3), (42, 3), (66, 4)],
        trees=[
            (8, 6, 2, 4, 9, [(1, 2), (4, 1)]),
            (16, 8, 3, 3, None, [(3, 2)]),
            (33, 5, 2, 4, 9, [(2, 1)]),
            (52, 8, 3, 4, 10, [(1, 1), (5, 2)]),
            (78, 7, 2, 4, 9, [(2, 2)]),
            (88, 5, 4, 3, None, []),
        ],
        pines=[(3, 8), (13, 9), (28, 6), (29, 8), (46, 7), (47, 9), (61, 6), (68, 7), (71, 7), (72, 6), (92, 8)],
        logs=[(11, 12, 4), (30, 12, 3), (54, 12, 4), (56, 9, 3), (82, 12, 3)],
        coins=[(12, 10), (46, 14), (75, 14), (20, 14)],
        hazards=[("wisp", 11), ("wisp", 31), ("wisp", 52), ("wisp", 59), ("wisp", 82)],
    ),
    dict(  # 3: a near-solid canopy in the middle, shorter pines
        id="forest_3", seed=33,
        pits=[(21, 3), (36, 4), (54, 4), (75, 4)],
        trees=[
            (6, 6, 3, 3, 8, [(1, 1), (3, 2)]),
            (14, 7, 2, 4, None, [(2, 2)]),
            (28, 9, 3, 4, 10, [(1, 1), (5, 1), (7, 2)]),
            (45, 10, 2, 4, 9, [(2, 2), (6, 1)]),
            (62, 8, 3, 3, None, [(3, 1)]),
            (68, 6, 2, 4, 9, [(1, 2)]),
            (86, 7, 3, 4, 10, [(2, 1), (5, 2)]),
        ],
        pines=[(2, 9), (10, 8), (24, 7), (32, 9), (40, 8), (58, 7), (59, 9), (72, 8), (82, 7), (92, 9)],
        logs=[(10, 12, 4), (64, 12, 4), (64, 9, 3), (83, 12, 3)],
        coins=[(11, 10), (30, 14), (46, 14), (70, 14)],
        hazards=[("wisp", 12), ("wisp", 29), ("wisp", 46), ("wisp", 50), ("wisp", 67), ("wisp", 84)],
    ),
    dict(  # 4: gloom enters, tall pines, hanging vines
        id="forest_4", seed=44,
        pits=[(20, 4), (42, 4), (64, 4), (82, 4)],
        trees=[
            (4, 7, 2, 4, 9, [(2, 2)]),
            (13, 6, 3, 4, None, [(1, 1)]),
            (36, 8, 3, 4, None, [(1, 2), (5, 1)]),
            (56, 9, 3, 4, 10, [(2, 1), (6, 2)]),
            (76, 6, 2, 4, None, [(1, 1)]),
            (91, 4, 4, 3, None, []),
        ],
        pines=[(8, 5), (10, 7), (26, 6), (28, 8), (32, 5), (47, 7), (49, 6), (60, 5), (70, 7), (72, 6), (86, 6), (88, 8)],
        logs=[(9, 12, 4), (29, 12, 4), (31, 9, 3), (52, 12, 4), (72, 12, 3)],
        coins=[(15, 14), (60, 14), (78, 14)],
        hazards=[("wisp", 11), ("gloom", 30), ("wisp", 38), ("gloom", 52), ("wisp", 58), ("gloom", 74), ("wisp", 89)],
    ),
    dict(  # 5: dark trees close in
        id="forest_5", seed=55,
        pits=[(17, 4), (37, 4), (57, 4), (77, 5)],
        trees=[
            (4, 8, 2, 4, 9, [(1, 2), (5, 1)]),
            (33, 10, 2, 4, 10, [(2, 1), (4, 2), (8, 1)]),
            (53, 8, 3, 4, None, [(2, 2), (5, 1)]),
            (72, 10, 2, 4, 9, [(1, 2), (6, 2)]),
            (90, 7, 2, 4, None, [(2, 2)]),
        ],
        pines=[(9, 6), (11, 8), (14, 6), (15, 8), (24, 5), (28, 7), (29, 9), (42, 6), (48, 7), (62, 5), (66, 7), (80, 6), (84, 8), (85, 6)],
        logs=[(6, 12, 3), (26, 12, 4), (28, 9, 3), (46, 12, 4), (66, 12, 4), (86, 12, 3)],
        coins=[(13, 14), (42, 14), (63, 14), (84, 14)],
        hazards=[("wisp", 12), ("gloom", 25), ("wisp", 31), ("gloom", 44), ("wisp", 52), ("wisp", 65), ("gloom", 71), ("gloom", 89)],
    ),
    dict(  # 6: the moonlit end, a roof of leaves and the longest jumps
        id="forest_6", seed=66,
        pits=[(16, 4), (36, 4), (58, 5), (78, 5)],
        trees=[
            (3, 9, 2, 4, 9, [(2, 2), (6, 1)]),
            (31, 11, 2, 4, 10, [(1, 1), (4, 2), (8, 1)]),
            (54, 11, 2, 4, 9, [(2, 2), (7, 1)]),
            (74, 9, 2, 4, 10, [(1, 2), (5, 1)]),
            (90, 8, 3, 4, None, [(2, 2), (5, 1)]),
        ],
        pines=[(8, 6), (10, 8), (22, 7), (24, 5), (44, 6), (46, 8), (62, 7), (65, 5), (68, 7), (82, 6), (84, 8)],
        logs=[(6, 12, 3), (25, 12, 4), (26, 9, 3), (46, 12, 4), (48, 9, 3), (67, 12, 4)],
        coins=[(13, 14), (43, 14), (64, 14), (85, 14)],
        hazards=[("wisp", 12), ("gloom", 25), ("wisp", 31), ("gloom", 46), ("wisp", 53), ("wisp", 67), ("gloom", 73), ("gloom", 87), ("wisp", 91)],
    ),
]


def check(levels, maps):
    problems = []
    for spec, rows in zip(levels, maps):
        lid = spec["id"]
        widths = [w for _, w in spec["pits"]]
        if any(w < 3 or w > 5 for w in widths):
            problems.append(f"{lid}: pit width outside 3-5 {widths}")
        solid_ok = {"G", "#", "="}
        for y, row in enumerate(rows):
            if y in (0, 1, 17) and set(row) - {".", "#"}:
                if y < 17:
                    problems.append(f"{lid}: scenery under HUD row {y}")
            if y >= 13 and y <= 15 and "=" in row:
                problems.append(f"{lid}: log in row {y}")
        # a log in the take-off or landing zone of a pit would stop the jump (head or side bump)
        for p, w in spec["pits"]:
            for x, y, n in spec["logs"]:
                cols = range(x, x + n)
                if any(p - 6 <= c <= p + 1 or p + w - 2 <= c <= p + w + 3 for c in cols):
                    problems.append(f"{lid}: log at {x} is in a jump zone of the pit at {p}")
        # trunk bases on ground, scenery tiles never solid
        for x in range(W):
            if rows[15][x] in "pqx" and rows[16][x] != "G":
                problems.append(f"{lid}: trunk floats at col {x}")
        # no empty top: every 12-column window has scenery in rows 2-7
        for x0 in range(0, W - 11, 4):
            if not any(rows[y][x] not in ".=" for y in range(2, 10) for x in range(x0, x0 + 12)):
                problems.append(f"{lid}: empty sky rows 2-9 near col {x0}")
        # hazards on ground, away from the start, and not under a log's feet
        for d, x in spec["hazards"]:
            if rows[GROUND][x] != "G":
                problems.append(f"{lid}: {d} at {x} not on ground")
            if x < 8:
                problems.append(f"{lid}: {d} too near the start")
        # exits clear
        if rows[GROUND][92:96] != "GGGG":
            problems.append(f"{lid}: ground missing under the exit")
        # coins not in solid cells or HUD rows
        for x, y in coins_for(spec):
            if not (2 <= y <= 15) or rows[y][x] in "G#=":
                problems.append(f"{lid}: coin at {x},{y} inside solid")
    return problems


def build():
    tiles = json.loads((HERE / "tiles.json").read_text())
    recipe = json.loads(RECIPE.read_text())
    built = [Level(s) for s in LEVELS]
    maps = [lv.build() for lv in built]
    probs = check(LEVELS, maps) + [c for lv in built for c in lv.clash]
    if probs:
        print("\n".join(probs), file=sys.stderr)
        raise SystemExit("layout problems")
    if "--print" in sys.argv:
        for s, m in zip(LEVELS, maps):
            print(s["id"])
            for y, r in enumerate(m):
                print(f"{y:2d} {r}")
        return
    # assets: new tiles replace every old tile, audio assets stay
    keep = [a for a in recipe["assets"] if a["kind"] != "tile"]
    new_tiles = [{**a, "id": RENAME.get(a["id"], a["id"])} for a in tiles["assets"]]
    recipe["assets"] = new_tiles + keep
    slots = {s["id"]: s for s in recipe["artSlots"]}
    for s in tiles["artSlots"]:
        slots[s["id"]] = s
    recipe["artSlots"] = [slots[k] for k in ("hero_art", "wisp_art", "gloom_art", "coin_art", "feather_art")]
    recipe["player"]["size"] = 16
    for d in recipe["entityDefs"]:
        if d["id"] == "feather":
            d["size"] = 8
    levels = []
    for spec, rows in zip(LEVELS, maps):
        used = [c for c in CH if any(c in r for r in rows)]
        placements = []
        n = {"wisp": 0, "gloom": 0, "coin": 0}
        short = {"wisp": "w", "gloom": "g", "coin": "c"}
        for d, x in spec["hazards"]:
            n[d] += 1
            placements.append({"id": f"{short[d]}{n[d]}", "def": d, "x": x, "y": 15})
        for x, y in coins_for(spec):
            n["coin"] += 1
            placements.append({"id": f"c{n['coin']}", "def": "coin", "x": x, "y": y})
        if "feather" in spec:
            fx, fy = spec["feather"]
            placements.append({"id": "f1", "def": "feather", "x": fx, "y": fy + 1})  # fy was the top of a 16 px item; 8 px rests one row lower
        levels.append({
            "id": spec["id"], "width": W, "height": H,
            "legend": [{"ch": c, "tile": CH[c]} for c in used],
            "rows": rows, "solidTiles": SOLID,
            "start": {"x": 2, "y": 14},
            "areas": [{"id": f"exit_{spec['id'][-1]}", "x": 92, "y": 14, "w": 4, "h": 3}],
            "placements": placements, "spawners": [],
        })
    recipe["levels"] = levels
    RECIPE.write_text(json.dumps(recipe, indent=2) + "\n")
    print("wrote", RECIPE)


if __name__ == "__main__":
    build()
