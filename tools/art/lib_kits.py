"""Library kits: four small tile sets, one per biome. A game picks a kit instead of inventing tiles.

Tile name prefixes carry the depth layer, and the library tests read them:
  far_*    far scenery. Shades 0 and 1 only, so it recedes. Never solid.
  mid_*    mid scenery (trees, pillars, tombstones). Shades 1-3, shade 3 only in small clumps. Never solid.
  top_*    solid ground with a walkable top (2 to 3 variants), fill_* the earth under it.
  deco_*   things that sit on the ground (one tile, background shade 0 around them).
  sky*     plain sky.
Joint tiles are named after the pair they close (mid_canopy_bl over mid_trunk_l). JOINTS lists every
pair that has to meet without a gap; the same list is checked in packages/genie/src/library-art.test.ts.
"""
import art

KITS = {}
SET_TAGS = {
    "forest": ["forest"],
    "crypt": ["crypt", "stone"],
    "graveyard": ["graveyard"],
    "night_sky": ["night", "sky"],
}
# (kit, upper-or-left tile, lower-or-right tile, "v" for stacked, "h" for side by side). Only rigid parts
# (trunks, pillars, towers, arches): the edge where two tiles meet must be solid on both sides in the same
# places. The far pines are soft and dithered on purpose, so they are not listed.
JOINTS = []


def g8(text):
    rows = [r.strip().replace(".", "0") for r in text.strip().splitlines() if r.strip()]
    assert len(rows) == 8 and all(len(r) == 8 and set(r) <= set("0123") for r in rows), rows
    return rows


def split16(rows):
    assert len(rows) == 16 and all(len(r) == 16 for r in rows)
    quad = lambda r0, c0: [r[c0 : c0 + 8] for r in rows[r0 : r0 + 8]]  # noqa: E731
    return {"tl": quad(0, 0), "tr": quad(0, 8), "bl": quad(8, 0), "br": quad(8, 8)}


def kit(name):
    KITS[name] = []
    return KITS[name]


def tile(tiles, name, rows, solid=False, tags=()):
    assert all(t["name"] != name for t in tiles), name
    entry = {"name": name, "solid": solid, "rows": rows}
    if tags:
        entry["tags"] = list(tags)
    tiles.append(entry)


def joint(kit_name, first, second, axis):
    JOINTS.append((kit_name, first, second, axis))


FOREST_TILES = lambda n: art.TILES[n][1]  # noqa: E731

# =============================== forest: the haunted-forest set, ported as it is ===============================
F = kit("forest")
tile(F, "sky", g8("........\n" * 8), tags=["sky"])
tile(F, "far_pine_top", FOREST_TILES("pine_t"))
tile(F, "far_pine_body", FOREST_TILES("pine_b"))
tile(F, "far_hill", FOREST_TILES("hill"))
for lib_name, art_name in [
    ("mid_canopy_fill", "can_f"), ("mid_canopy_top", "can_t"), ("mid_canopy_bottom", "can_b"),
    ("mid_canopy_left", "can_l"), ("mid_canopy_right", "can_r"),
    ("mid_canopy_bl", "can_bl"), ("mid_canopy_br", "can_br"),
    ("mid_trunk_l", "trk_l"), ("mid_trunk_r", "trk_r"),
    ("mid_root_l", "root_l"), ("mid_root_r", "root_r"),
    ("mid_bough", "lean"), ("mid_vine", "vine"),
]:
    tile(F, lib_name, FOREST_TILES(art_name), tags=["tree"])
tile(F, "top_grass", FOREST_TILES("f_grass_top"), True, ["grass", "ground", "floor"])
tile(F, "top_grass_b", g8("""
    10010100
    11111111
    21212121
    22222222
    22222222
    23222222
    22222322
    22222222"""), True, ["grass", "ground", "floor"])
tile(F, "fill_dirt", g8("""
    21212121
    22222222
    22232222
    22222232
    22322222
    22222222
    23222322
    22222222"""), True, ["ground"])
tile(F, "fill_dirt_b", g8("""
    21212121
    22222222
    22222222
    22233222
    22222232
    23222222
    22222222
    22222322"""), True, ["ground"])
tile(F, "platform_log", FOREST_TILES("f_log_platform"), True, ["platform"])
tile(F, "deco_mushroom", FOREST_TILES("decor"))
for a, b in [("mid_canopy_bl", "mid_trunk_l"), ("mid_canopy_br", "mid_trunk_r"),
             ("mid_trunk_l", "mid_trunk_l"), ("mid_trunk_r", "mid_trunk_r"),
             ("mid_trunk_l", "mid_root_l"), ("mid_trunk_r", "mid_root_r"),
             ]:
    joint("forest", a, b, "v")
joint("forest", "mid_trunk_l", "mid_trunk_r", "h")
joint("forest", "mid_canopy_bl", "mid_canopy_br", "h")
joint("forest", "mid_canopy_fill", "mid_canopy_fill", "h")

# =============================== crypt: pale flagstones, dark brick, torchlight ===============================
C = kit("crypt")
# Floors stay pale and quiet (dotted grout, no solid lines), so a hero and an enemy always stand out.
tile(C, "floor", g8("""
    .......1
    ........
    .......1
    ........
    .......1
    ........
    .......1
    1.1.1.11"""), tags=["floor"])
tile(C, "floor_b", g8("""
    .......1
    ..1.....
    ...1...1
    ....1...
    .......1
    ........
    .......1
    1.1.1.11"""), tags=["floor"])
tile(C, "floor_c", g8("""
    .......1
    ........
    .2.....1
    ........
    .......1
    ....2...
    .......1
    1.1.1.11"""), tags=["floor"])
tile(C, "wall", g8("""
    22222322
    21222322
    22222322
    33333333
    23222222
    23222122
    23222222
    33333333"""), True, ["wall", "walls"])
tile(C, "wall_top", g8("""
    11111111
    11111111
    22222222
    33333333
    23222222
    23222122
    23222222
    33333333"""), True, ["wall", "walls"])
tile(C, "wall_dark", g8("""
    33333233
    33333233
    33333233
    22222222
    32333333
    32333333
    32333333
    22222222"""), True, ["wall", "walls"])
tile(C, "wall_torch", g8("""
    22222322
    22221222
    22210122
    22100122
    22100122
    22233322
    22223222
    33333333"""), True, ["wall", "walls"])
tile(C, "mid_pillar_top", g8("""
    ........
    .222222.
    .211112.
    .222222.
    ..2112..
    ..2112..
    ..2112..
    ..2112.."""), tags=["stone"])
tile(C, "mid_pillar_shaft", g8("""
    ..2112..
    ..2112..
    ..2122..
    ..2112..
    ..2112..
    ..2112..
    ..2122..
    ..2112.."""), tags=["stone"])
tile(C, "mid_pillar_base", g8("""
    ..2112..
    ..2112..
    ..2122..
    .222222.
    .211112.
    .211112.
    .222222.
    ........"""), tags=["stone"])
# a lancet window, 2x2 tiles, drawn once so its joints cannot drift (shade 1 only, soft sides)
ARCH = [
    "......1111......",
    ".....111111.....",
    "....11111111....",
    "....11111111....",
    "...1111..1111...",
    "...111....111...",
    "...111....111...",
    "...111....111...",
    "...111....111...",
    "...111....111...",
    "...111....111...",
    "...111....111...",
    "..11111111111...",
    "..11111111111...",
    "..11111111111...",
    "................",
]
ARCH = [r.replace(".", "0") for r in ARCH]
for part, rows in split16(ARCH).items():
    tile(C, f"far_arch_{part}", rows)
tile(C, "far_wall", g8("""
    11101111
    11101111
    11101111
    ........
    11111011
    11111011
    11111011
    ........"""))
tile(C, "bones", g8("""
    ........
    ..3333..
    .311113.
    31311313
    31111113
    .311113.
    ..31313.
    ..3333.."""))
_web = [list("00000000") for _ in range(8)]
for i in range(7):
    _web[0][i] = _web[i][0] = _web[i][i] = "2"
for r, c in [(1, 3), (2, 3), (3, 1), (3, 2), (1, 5), (2, 5), (3, 5), (4, 5), (5, 1), (5, 2), (5, 3), (5, 4)]:
    _web[r][c] = "1"
tile(C, "cobweb", ["".join(r) for r in _web])
tile(C, "rubble", g8("""
    ........
    ........
    ....33..
    ..33223.
    .3222223
    32222233
    33322333
    .333333."""), tags=["floor"])
for a, b in [("mid_pillar_top", "mid_pillar_shaft"), ("mid_pillar_shaft", "mid_pillar_shaft"),
             ("mid_pillar_shaft", "mid_pillar_base"),
             ("far_arch_tl", "far_arch_bl"), ("far_arch_tr", "far_arch_br")]:
    joint("crypt", a, b, "v")
for a, b in [("far_arch_tl", "far_arch_tr"), ("far_arch_bl", "far_arch_br")]:
    joint("crypt", a, b, "h")

# =============================== graveyard: iron, bone-white stone, a crooked tree ===============================
G = kit("graveyard")
tile(G, "sky", g8("........\n" * 8), tags=["sky"])
tile(G, "far_spire_top", g8("""
    ...11...
    ...11...
    ..1111..
    ..1111..
    .111111.
    .111111.
    01111110
    01111110"""))
tile(G, "far_spire_body", g8("""
    01111110
    01100110
    01100110
    01100110
    01111110
    01111110
    01111110
    01111110"""))
tile(G, "far_hill", g8("""
    ........
    ........
    ....1...
    ..11111.
    .1111111
    11111111
    10111101
    11111111"""))
tile(G, "mid_fence", g8("""
    ..3...3.
    .222.222
    ..2...2.
    22222222
    ..2...2.
    ..2...2.
    ..2...2.
    ..2...2."""), tags=["wall"])
tile(G, "mid_fence_post", g8("""
    ...11...
    ..1221..
    ...22...
    22222222
    ..2122..
    ..2122..
    ..2122..
    ..2122.."""), tags=["wall"])
tile(G, "mid_tree_fork", g8("""
    2......2
    22....22
    .22..22.
    .222222.
    ..2122..
    ..2212..
    ..2122..
    ..2122.."""), tags=["tree"])
tile(G, "mid_tree_trunk", g8("""
    ..2122..
    ..2212..
    ..2123..
    ..2122..
    ..2212..
    ..2122..
    ..2132..
    ..2122.."""), tags=["tree"])
tile(G, "mid_tree_base", g8("""
    ..2122..
    ..2212..
    ..2122..
    ..2122..
    .22122..
    22221222
    22222222
    22222222"""), tags=["tree"])
tile(G, "mid_tomb_round", g8("""
    ..2222..
    .211112.
    .211312.
    .213332.
    .211312.
    .211112.
    .211112.
    .222222."""), tags=["tombstone", "stone"])
tile(G, "mid_tomb_cross", g8("""
    ...21...
    ...21...
    .222122.
    .222122.
    ...21...
    ...21...
    ...21...
    ..2221.."""), tags=["tombstone", "stone"])
tile(G, "mid_tomb_slab", g8("""
    ........
    ........
    ........
    ........
    .222222.
    21111112
    21111112
    22222222"""), tags=["tombstone", "stone"])
tile(G, "top_bare", g8("""
    ...1....
    11111111
    22222222
    22122222
    22222232
    23222222
    22222122
    22222222"""), True, ["ground", "floor"])
tile(G, "top_grass", g8("""
    10101001
    11111111
    21212121
    22222222
    22232222
    22222232
    22322222
    22222222"""), True, ["grass", "ground", "floor"])
tile(G, "top_roots", g8("""
    .....1..
    11111111
    21212121
    23222322
    22322232
    22232222
    22222222
    22222222"""), True, ["ground", "floor"])
tile(G, "fill_dirt", g8("""
    22222222
    22232222
    22222222
    22222322
    23222222
    22222222
    22222232
    22222222"""), True, ["ground"])
tile(G, "fill_stones", g8("""
    22222222
    21122222
    21112222
    22222222
    22222112
    22222112
    22222222
    22222222"""), True, ["ground", "stone"])
tile(G, "deco_pumpkin", g8("""
    ........
    ........
    ...3....
    ..2222..
    .222222.
    .223232.
    .232232.
    ..2222.."""))
tile(G, "deco_bones", g8("""
    ........
    ........
    ........
    ........
    ........
    .1...11.
    1.1.1..1
    .1..1.1."""))
for a, b in [("far_spire_top", "far_spire_body"), ("far_spire_body", "far_spire_body"),
             ("mid_tree_fork", "mid_tree_trunk"), ("mid_tree_trunk", "mid_tree_trunk"),
             ("mid_tree_trunk", "mid_tree_base")]:
    joint("graveyard", a, b, "v")

# =============================== night_sky: dusk bands, a crescent moon, belfry towers ===============================
N = kit("night_sky")
tile(N, "sky", g8("........\n" * 8), tags=["sky"])
tile(N, "sky_dusk", g8("11111111\n" * 8), tags=["sky"])
tile(N, "sky_haze", g8("""
    10101010
    01010101
    10101010
    01010101
    10101010
    01010101
    10101010
    01010101"""), tags=["sky"])
tile(N, "far_star_a", g8("""
    11111111
    11111111
    11101111
    11000111
    11101111
    11111111
    11111011
    11111111"""), tags=["sky"])
tile(N, "far_star_b", g8("""
    11111111
    11110111
    11110111
    11000011
    11110111
    11110111
    11111111
    11111111"""), tags=["sky"])
# crescent moon: the lit disc minus a shifted disc, drawn by integer maths so it is exact
_moon = []
for y in range(16):
    row = ""
    for x in range(16):
        lit = (2 * x - 15) ** 2 + (2 * y - 15) ** 2 <= 12 * 12
        bite = (2 * x - 21) ** 2 + (2 * y - 11) ** 2 <= 10 * 10
        row += "0" if lit and not bite else "1"
    _moon.append(row)
for part, rows in split16(_moon).items():
    tile(N, f"far_moon_{part}", rows, tags=["moon"])
tile(N, "far_cloud_l", g8("""
    ........
    ......11
    ....1111
    ..111111
    .1111111
    11111111
    10101011
    ........"""), tags=["cloud"])
tile(N, "far_cloud_m", g8("""
    ........
    11..1100
    111.1110
    11111111
    11111111
    11111111
    11010101
    ........"""), tags=["cloud"])
tile(N, "far_cloud_r", g8("""
    ........
    1.......
    111.....
    11111...
    111111..
    11111111
    11010100
    ........"""), tags=["cloud"])
tile(N, "far_hills", g8("""
    ........
    ........
    ..1.....
    .111..1.
    11111111
    11111111
    11111111
    11111111"""))
tile(N, "tower_body", g8("""
    32222223
    32122223
    32222223
    33333333
    32222223
    32222213
    32222223
    33333333"""), True, ["wall", "stone"])
tile(N, "tower_window", g8("""
    32222223
    32211223
    32200223
    32200223
    32200223
    32333323
    32222223
    33333333"""), True, ["wall", "stone"])
tile(N, "tower_up", g8("""
    ...33...
    ..3223..
    ..3223..
    .322223.
    .322223.
    32222223
    33333333
    32222223"""), True, ["wall", "stone"])
tile(N, "tower_down", g8("""
    32222223
    33333333
    32222223
    .322223.
    .322223.
    ..3223..
    ..3223..
    ...33..."""), True, ["wall", "stone"])
_graves = {t["name"]: t["rows"] for t in G}
tile(N, "top_ground", _graves["top_bare"], True, ["ground", "floor"])
tile(N, "top_ground_b", _graves["top_roots"], True, ["ground", "floor"])
tile(N, "fill_ground", _graves["fill_stones"], True, ["ground"])
for a, b in [("tower_up", "tower_body"), ("tower_body", "tower_body"), ("tower_body", "tower_window"),
             ("tower_window", "tower_body"), ("tower_body", "tower_down")]:
    joint("night_sky", a, b, "v")
# The moon is cut from one 16x16 drawing, so its tiles cannot drift; shade 0 is its light, not empty space.
