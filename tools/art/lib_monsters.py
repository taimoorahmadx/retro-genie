"""Library monsters: dark bodies with lit eyes, so enemies never read like heroes (light bodies).

ghost.chaser and bat.flap are 16x16 (a 16x16 costs 4 tiles per frame in a recipe, an 8x8 costs 1);
wisp.glow and ghost.scared stay 8x8 for swarms and ambient hazards.
"""
from lib_heroes import g


def mirror(text, width=16):
    """Draw the left half only; the right half is its mirror image. Returns full rows."""
    half = width // 2
    rows = [r.strip().replace(".", "0") for r in text.strip().splitlines() if r.strip()]
    assert all(len(r) == half for r in rows), [(i, len(r)) for i, r in enumerate(rows) if len(r) != half]
    assert len(rows) == 16, len(rows)
    return [r + r[::-1] for r in rows]


def g8(text):
    rows = [r.strip().replace(".", "0") for r in text.strip().splitlines() if r.strip()]
    assert len(rows) == 8 and all(len(r) == 8 for r in rows), [(i, len(r)) for i, r in enumerate(rows)]
    return rows


# ---- ghost.chaser: a hooded wraith, dark cloak, two lit angry eyes, a ragged hem ------------------
_CHASER_TOP = """
........
.......3
......32
.....322
....3222
...32222
..322332
..322111
..322131
..322222
..322222
.3222222
.3222222
.3222222
""".strip().splitlines()
_CHASER_HEM_A = [".32223222232223.", "..333.3333.333.."]
_CHASER_HEM_B = [".32232232223223.", "..33.33.333.33.."]


def _chaser(hem):
    rows = mirror("\n".join(_CHASER_TOP) + "\n........\n........")
    rows = rows[:14] + g("\n".join(hem))
    assert len(rows) == 16
    return rows


CHASER = [_chaser(_CHASER_HEM_A), _chaser(_CHASER_HEM_B)]

# ---- bat.flap: wings up, wings down; the head, ears and fangs are the same ------------------------
# Layers: wing first, head painted over it. Left half only, mirrored.
_BAT_WING_UP = """
......
3.....
33....
3233..
322233
322223
322223
332323
..3333
......
......
......
......
......
......
......
""".strip().splitlines()
_BAT_WING_DOWN = """
......
......
......
......
...333
.33223
322223
322223
322233
3223..
323...
33....
......
......
......
......
""".strip().splitlines()
_BAT_HEAD = """
...
3..
33.
333
321
312
322
322
323
.31
.33
...
...
...
...
...
""".strip().splitlines()


def _bat(wing):
    half = []
    for w, h in zip(wing, _BAT_HEAD):
        row = list(w + "...")
        for i, ch in enumerate(h):
            if ch != ".":
                row[5 + i] = ch
        half.append("".join(row[:8]))
    return mirror("\n".join(half))


BAT = [_bat(_BAT_WING_UP), _bat(_BAT_WING_DOWN)]

# ---- wisp.glow (8x8): a flame with a face; the tip flickers ----------------------------------------
WISP = [
    g8("""
    ...3....
    ..323...
    ..3213..
    .321123.
    31111113
    31311313
    31111113
    .333333.
    """),
    g8("""
    ....3...
    ...323..
    ..3213..
    .321123.
    31111113
    31311313
    31111113
    .333333.
    """),
]

# ---- ghost.scared (8x8): the frightened ghost of the candy chase, an "O" mouth, wobbling hem -------
SCARED = [
    g8("""
    ..3333..
    .311113.
    31311313
    31111113
    31122113
    .312213.
    .311113.
    .333333.
    """),
    g8("""
    ..3333..
    .311113.
    31311313
    31111113
    31122113
    .312213.
    .313313.
    .33..33.
    """),
]

ALL = {
    "ghost.chaser": CHASER,
    "bat.flap": BAT,
    "wisp.glow": WISP,
    "ghost.scared": SCARED,
}
