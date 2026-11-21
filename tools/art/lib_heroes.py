"""Library heroes: six 16x16 chibi characters, 2 frames, the top 8 rows (tiles tl, tr) shared.

Shade 0 is transparent on sprites, so the face and eyes use shade 1 and the pupils and the
outline use shade 3. Every hero is outlined in shade 3 all the way round, which is what keeps
it readable on the sky (shade 0) and on a dark trunk (shade 2).
"""
import art


def g(text):
    """A grid from a block of text: '.' is shade 0. Blank lines are ignored."""
    rows = [r.strip().replace(".", "0") for r in text.strip().splitlines() if r.strip()]
    assert all(len(r) == 16 for r in rows), [(i, len(r)) for i, r in enumerate(rows) if len(r) != 16]
    return rows


def hero(top, a_low, b_low):
    """Frames A and B share rows 0-7 (the head tiles); only rows 8-15 differ."""
    top, a_low, b_low = g(top), g(a_low), g(b_low)
    assert len(top) == 8 and len(a_low) == 8 and len(b_low) == 8, (len(top), len(a_low), len(b_low))
    return [top + a_low, top + b_low]


# ---- forest_kid: the haunted-forest hero, with the one open outline pixel pair closed -----------
def _close_crotch(rows):
    """The shelf hero leaves the tunic open between the legs; the library closes that outline."""
    out = list(rows)
    out[13] = "".join("3" if c not in "03" and rows[14][i] == "0" else c for i, c in enumerate(rows[13]))
    return out


FOREST_KID = [_close_crotch(art.HERO_A), _close_crotch(art.HERO_B)]

# ---- crypt_explorer: hooded, one lantern held out to the right (lopsided on purpose) ----------
CRYPT_EXPLORER = hero(
    """
    ................
    .....333333.....
    ....32222223....
    ...3222222223...
    ..322222222223..
    ..322333333223..
    ..323111111323..
    ..323131131323..
    """,
    """
    ..323131131323..
    ..323211112323..
    ...3223333223...
    ...3222223333...
    ...322223..333..
    ...322223.31113.
    ...322223.31113.
    ...333333.33333.
    """,
    """
    ..323131131323..
    ..323211112323..
    ...3223333223...
    ...3222223333...
    ...322223..333..
    ...322223.32223.
    ...322223.31113.
    ...333333.33333.
    """,
)

# ---- pumpkin_kid: a grinning pumpkin for a head, a tiny body underneath ------------------------
PUMPKIN_KID = hero(
    """
    .......33.......
    ......3223......
    ...3333333333...
    ..312112211213..
    .31211122111213.
    .31213111131213.
    .31233311333213.
    .31211133111213.
    """,
    """
    .31231111113213.
    .31213313331213.
    .31211122111213.
    ..321112211123..
    ...3333333333...
    ....32222223....
    ....32333323....
    ....33.33.33....
    """,
    """
    .31231111113213.
    .31213313331213.
    .31211122111213.
    ..321112211123..
    ...3333333333...
    ....32222223....
    ....32333323....
    .....33..33.....
    """,
)

# ---- flap_ghost: a bedsheet ghost with flippers and a wavy hem ---------------------------------
FLAP_GHOST = hero(
    """
    .....333333.....
    ...3311111133...
    ..311111111113..
    ..311111111123..
    ..311331133123..
    ..311331133123..
    ..311331133123..
    ..311111111123..
    """,
    """
    ..311113311123..
    3331111111112333
    3131111111112313
    .33111111111233.
    ..311111111123..
    ..311111111123..
    ..311131131123..
    ...333.33.333...
    """,
    """
    ..311113311123..
    ..311111111123..
    ..311111111123..
    ..311111111123..
    .33111111111233.
    3131111111112313
    3331131111312333
    ...33.3333.33...
    """,
)

# ---- dash_runner: lean runner in a beanie, a long scarf streaming behind -----------------------
def _overlay(rows, at_row, at_col, patch):
    """Paint `patch` (rows of digits, '.' = leave alone) onto `rows` at (at_row, at_col)."""
    out = [list(r) for r in rows]
    for dy, prow in enumerate(patch):
        for dx, ch in enumerate(prow):
            if ch != ".":
                out[at_row + dy][at_col + dx] = ch
    return ["".join(r) for r in out]


_RUNNER_HEAD = """
........33......
.......3223.....
.....33333333...
....3222222223..
....3222222223..
....3333333333..
....3111111113..
....3111311313..
"""
_RUNNER_BODY = """
....3111311313..
....3111331113..
.....33333333...
....3222222223..
....3111111113..
.....33333333...
"""
# Two stride poses. The scarf (shade 2, outlined) streams out of the neck and flicks in frame B.
_RUNNER_LEGS_A = [".....33...33....", "....33......33.."]
_RUNNER_LEGS_B = [".....33..33.....", ".....33..33....."]
_SCARF_A = ["..3333", ".32222", ".33333"]
_SCARF_B = ["...333", "..3222", ".33333", ".3...."]


def _runner(legs, scarf):
    rows = g(_RUNNER_HEAD) + g(_RUNNER_BODY) + g("\n".join(legs))
    return _overlay(rows, 10, 0, scarf)


_rn_a = _runner(_RUNNER_LEGS_A, _SCARF_A)
_rn_b = _runner(_RUNNER_LEGS_B, _SCARF_B)
DASH_RUNNER = [_rn_a, _rn_b]

# ---- muncher: a shaggy round chomper, big eyes up top, the jaw does the work -------------------
MUNCHER = hero(
    """
    ....3..33..3....
    ...3333333333...
    ..322122221223..
    .32333322333323.
    .32311322311323.
    .32313322331323.
    .32333322333323.
    .32212222221223.
    """,
    """
    .32222122221223.
    .32233333333223.
    .32313333331323.
    .32332222223323.
    .32223333332223.
    ..322222222223..
    ...3223333223...
    ..3333....3333..
    """,
    """
    .32222122221223.
    .32222222222223.
    .32233122133223.
    .32223333332223.
    .32222222222223.
    ..322222222223..
    ...3223333223...
    ...3333..3333...
    """,
)


ALL = {
    "hero.forest_kid": FOREST_KID,
    "hero.crypt_explorer": CRYPT_EXPLORER,
    "hero.pumpkin_kid": PUMPKIN_KID,
    "hero.flap_ghost": FLAP_GHOST,
    "hero.dash_runner": DASH_RUNNER,
    "hero.muncher": MUNCHER,
}
