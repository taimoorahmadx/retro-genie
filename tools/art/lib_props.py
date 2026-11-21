"""Library pickups and props, 8x8. Strong silhouettes first, then one or two shades of detail.

Pickups are what the player reaches for, so they get shade 3 outlines and a bright shade 1 core.
Hazards (the rotten pumpkin, spikes) are darker and spikier than the things you collect.
"""
from lib_monsters import g8
import art

_coin = lambda name: art.TILES[name][1]  # noqa: E731

PUMPKIN_GOOD = [
    g8("""
    ...33...
    .332233.
    31112113
    31211213
    31211213
    31211213
    .312213.
    ..3333..
    """),
]

# Rotten: slumped, dark, a bent stem, sour glowing eyes and a frown.
PUMPKIN_ROTTEN = [
    g8("""
    ....33..
    .332233.
    32212223
    32122123
    32222223
    32211223
    .312213.
    ..3333..
    """),
]

# Golden: no ribs, a smooth gleam that twinkles in two places.
PUMPKIN_GOLDEN = [
    g8("""
    ...33...
    .332233.
    31211113
    32221113
    31211113
    31111113
    .311113.
    ..3333..
    """),
    g8("""
    ...33...
    .332233.
    31111113
    31111213
    31112223
    31111213
    .311113.
    ..3333..
    """),
]

CANDLE_FLAME = [
    g8("""
    ...3....
    ..313...
    ..313...
    ...3....
    ..3113..
    ..3123..
    ..3123..
    .333333.
    """),
    g8("""
    ....3...
    ...313..
    ..313...
    ...3....
    ..3113..
    ..3123..
    ..3123..
    .333333.
    """),
]

KEY_BRASS = [
    g8("""
    .33.....
    3113....
    31.13333
    31131113
    31133333
    .33..3.3
    .....3.3
    ........
    """),
]

POTION_PHASE = [
    g8("""
    ..3223..
    ..3113..
    ..3113..
    .311113.
    31111113
    32212223
    .322223.
    ..3333..
    """),
]

FEATHER_DOUBLE = [art.TILES["feather_0"][1]]

# A wrapped sweet: twisted ends, a glossy middle.
CANDY_PELLET = [
    g8("""
    ........
    ........
    3.3333.3
    33311333
    33311333
    3.3333.3
    ........
    ........
    """),
]

CANDY_POWER = [
    g8("""
    ..3333..
    .311113.
    31222213
    31211213
    31212213
    31122113
    .311113.
    ..3333..
    """),
    g8("""
    ..3333..
    .311113.
    31122113
    31212213
    31211213
    31222213
    .311113.
    ..3333..
    """),
]

PIZZA_SLICE = [
    g8("""
    33333333
    32222223
    .311113.
    .321123.
    ..3113..
    ..3213..
    ...33...
    ........
    """),
]

DOOR_LOCKED = [
    g8("""
    ..3333..
    .322223.
    32222223
    32211223
    32213223
    32222223
    32222223
    33333333
    """),
]

# The exit glows: a stone arch round a bright doorway.
DOOR_EXIT = [
    g8("""
    ..3333..
    .322223.
    32111123
    32111123
    32111123
    32111123
    32111123
    33333333
    """),
]

SPIKES_FLOOR = [
    g8("""
    ........
    .3...3..
    .3...3..
    313.313.
    313.313.
    31133113
    33333333
    33333333
    """),
]

TOMBSTONE_SMALL = [
    g8("""
    ..3333..
    .311113.
    31122113
    31222213
    31122113
    31122113
    31111113
    33333333
    """),
]

TOMBSTONE_CROSS = [
    g8("""
    ...33...
    ..3113..
    33311333
    31111113
    33311333
    ..3113..
    ..3113..
    .333333.
    """),
]

ALL = {
    "pumpkin.good": PUMPKIN_GOOD,
    "pumpkin.rotten": PUMPKIN_ROTTEN,
    "pumpkin.golden": PUMPKIN_GOLDEN,
    "candle.flame": CANDLE_FLAME,
    "key.brass": KEY_BRASS,
    "potion.phase": POTION_PHASE,
    "feather.double": FEATHER_DOUBLE,
    "candy.pellet": CANDY_PELLET,
    "candy.power": CANDY_POWER,
    "pizza.slice": PIZZA_SLICE,
    "door.locked": DOOR_LOCKED,
    "door.exit": DOOR_EXIT,
    "spikes.floor": SPIKES_FLOOR,
    "tombstone.small": TOMBSTONE_SMALL,
    "tombstone.cross": TOMBSTONE_CROSS,
}
