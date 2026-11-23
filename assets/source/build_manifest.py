#!/usr/bin/env python3
"""
build_manifest.py
Builds assets/source/manifest.json from Kenney 1-Bit Pack.
Generates ~60 retro sprites with 2-frame walk/action cycles and 9 complete setting tilesets.
"""

import base64
import json
import os
from PIL import Image

SHEET_PATH = "assets/source/kenney_1-bit-pack/Tilesheet/monochrome-transparent_packed.png"
OUTPUT_PATH = "assets/source/manifest.json"

def encode_rgba(img: Image.Image) -> str:
    """Encode an RGBA PIL image to base64 string."""
    raw = img.tobytes("raw", "RGBA")
    return base64.b64encode(raw).decode("ascii")

def make_walk_cycle(base: Image.Image, kind: str = "walk") -> list[Image.Image]:
    """
    Generate 2-frame animation cycle:
    - Frame 1: Base sprite
    - Frame 2: 1px leg-shift/bounce matching engine 8-tick cycle
    """
    f1 = base.copy()
    f2 = Image.new("RGBA", base.size, (0, 0, 0, 0))
    w, h = base.size
    
    if kind == "bob":
        # Hop/bob 1px up or down
        f2.paste(f1, (0, 1))
    elif kind == "fly":
        # Slight squash/flap
        f2.paste(f1, (0, -1))
    else:  # "walk"
        # Upper body stationary, lower body/feet shifted 1px
        upper = f1.crop((0, 0, w, h - 5))
        lower = f1.crop((0, h - 5, w, h))
        f2.paste(upper, (0, 0))
        # Horizontal alternate step
        f2.paste(lower, (1, h - 5))
    
    return [f1, f2]

def main():
    if not os.path.exists(SHEET_PATH):
        raise FileNotFoundError(f"Missing sheet: {SHEET_PATH}")
    
    sheet = Image.open(SHEET_PATH).convert("RGBA")
    
    def crop_16(col: int, row: int) -> Image.Image:
        return sheet.crop((col * 16, row * 16, (col + 1) * 16, (row + 1) * 16))
    
    def crop_8(col: int, row: int, quadrant: str = "center") -> Image.Image:
        full = crop_16(col, row)
        if quadrant == "top_left":
            return full.crop((0, 0, 8, 8))
        elif quadrant == "top_right":
            return full.crop((8, 0, 16, 8))
        elif quadrant == "bottom_left":
            return full.crop((0, 8, 8, 16))
        elif quadrant == "bottom_right":
            return full.crop((8, 8, 16, 16))
        else:
            return full.crop((4, 4, 12, 12))

    # --- Sprite catalog definitions ---
    # (id, label, roles, size, col, row, cycle_kind, tags)
    SPRITE_DEFS = [
        # Heroes (16x16)
        ("hero.frog", "frog", ["hero"], 16, 24, 7, "bob", ["frog", "toad", "amphibian", "green", "swamp", "jump"]),
        ("hero.ninja", "ninja", ["hero"], 16, 30, 0, "walk", ["ninja", "shinobi", "stealth", "shadow", "castle"]),
        ("hero.wizard", "wizard", ["hero"], 16, 28, 0, "walk", ["wizard", "mage", "sorcerer", "magic", "spell", "castle"]),
        ("hero.knight", "knight", ["hero"], 16, 24, 0, "walk", ["knight", "paladin", "armor", "sword", "shield", "castle"]),
        ("hero.explorer", "explorer", ["hero"], 16, 25, 0, "walk", ["explorer", "adventurer", "kid", "hero", "hat"]),
        ("hero.puppy", "puppy", ["hero"], 16, 30, 7, "walk", ["puppy", "dog", "canine", "pet", "cute", "snow"]),
        ("hero.cat", "cat", ["hero"], 16, 29, 7, "walk", ["cat", "kitty", "feline", "pet", "cute"]),
        ("hero.robot", "robot", ["hero"], 16, 30, 21, "walk", ["robot", "cyborg", "droid", "metal", "city", "future"]),
        ("hero.astronaut", "astronaut", ["hero"], 16, 26, 1, "walk", ["astronaut", "spaceman", "cosmonaut", "space", "suit"]),
        ("hero.ufo", "ufo", ["hero"], 16, 20, 21, "fly", ["ufo", "saucer", "spaceship", "alien", "space", "fly"]),
        ("hero.penguin", "penguin", ["hero"], 16, 25, 7, "walk", ["penguin", "bird", "snow", "ice", "winter"]),
        ("hero.bunny", "bunny", ["hero"], 16, 31, 7, "bob", ["bunny", "rabbit", "hare", "cute", "fast", "carrot"]),
        ("hero.archer", "archer", ["hero"], 16, 27, 0, "walk", ["archer", "ranger", "hunter", "bow", "arrow"]),
        ("hero.warrior", "warrior", ["hero"], 16, 26, 0, "walk", ["warrior", "fighter", "brawler", "combat"]),
        ("hero.cleric", "cleric", ["hero"], 16, 29, 0, "walk", ["cleric", "priest", "healer", "holy"]),
        ("hero.king", "king", ["hero"], 16, 31, 0, "walk", ["king", "queen", "royalty", "crown", "ruler"]),
        
        # 8px Heroes / Mini Heroes
        ("hero.tiny_wizard", "wizard", ["hero"], 8, 28, 0, "bob", ["wizard", "mage", "tiny", "magic", "caster"]),
        ("hero.tiny_frog", "frog", ["hero"], 8, 24, 7, "bob", ["frog", "toad", "tiny", "amphibian", "green"]),
        ("hero.tiny_ufo", "ufo", ["hero"], 8, 20, 21, "fly", ["ufo", "saucer", "tiny", "space", "fly"]),

        # Enemies (16x16)
        ("enemy.slime", "slime", ["enemy"], 16, 24, 10, "bob", ["slime", "blob", "ooze", "jelly", "green", "dungeon"]),
        ("enemy.wasp", "wasp", ["enemy"], 16, 31, 5, "fly", ["wasp", "bee", "hornet", "bug", "insect", "fly", "sting"]),
        ("enemy.bat", "bat", ["enemy"], 16, 25, 5, "fly", ["bat", "vampire", "flying", "cave", "spooky"]),
        ("enemy.guard", "guard", ["enemy"], 16, 24, 1, "walk", ["guard", "soldier", "sentry", "armor", "castle"]),
        ("enemy.ghost", "ghost", ["enemy"], 16, 28, 10, "fly", ["ghost", "phantom", "specter", "spooky", "haunted"]),
        ("enemy.skeleton", "skeleton", ["enemy"], 16, 27, 5, "walk", ["skeleton", "bones", "undead", "skull", "crypt"]),
        ("enemy.spider", "spider", ["enemy"], 16, 30, 8, "walk", ["spider", "arachnid", "bug", "web", "cave"]),
        ("enemy.eyeball", "eyeball", ["enemy"], 16, 26, 5, "fly", ["eyeball", "eye", "beholder", "monster", "stare"]),
        ("enemy.goblin", "goblin", ["enemy"], 16, 28, 5, "walk", ["goblin", "orc", "monster", "cave", "dungeon"]),
        ("enemy.alien", "alien", ["enemy"], 16, 25, 21, "fly", ["alien", "invader", "extraterrestrial", "space", "ship"]),
        ("enemy.shark", "shark", ["enemy"], 16, 26, 7, "fly", ["shark", "predator", "fish", "ocean", "sea", "water"]),
        ("enemy.wolf", "wolf", ["enemy"], 16, 28, 7, "walk", ["wolf", "hound", "beast", "forest", "wild"]),
        ("enemy.mouse", "mouse", ["enemy"], 16, 31, 8, "walk", ["mouse", "rat", "rodent", "rival", "small"]),
        ("enemy.mummy", "mummy", ["enemy"], 16, 27, 1, "walk", ["mummy", "undead", "desert", "pyramid", "ancient"]),
        ("enemy.scarab", "scarab", ["enemy"], 16, 25, 10, "walk", ["scarab", "beetle", "desert", "bug", "egypt"]),
        ("enemy.dragon", "dragon", ["enemy"], 16, 24, 5, "fly", ["dragon", "drake", "fire", "boss", "flying"]),
        ("enemy.fire_demon", "demon", ["enemy"], 16, 29, 2, "walk", ["demon", "fire", "lava", "devil", "hell"]),
        ("enemy.snowman_evil", "snowman", ["enemy"], 16, 26, 4, "bob", ["snowman", "snow", "frost", "ice", "winter"]),

        # Hazards & Props
        ("prop.asteroid", "asteroid", ["enemy", "prop"], 16, 28, 12, None, ["asteroid", "meteor", "rock", "stone", "space"]),
        ("prop.snowman", "snowman", ["prop"], 16, 26, 3, None, ["snowman", "snow", "winter", "cute", "frost"]),
        ("prop.spikes", "spikes", ["enemy", "prop"], 16, 24, 11, None, ["spikes", "trap", "hazard", "sharp", "danger"]),
        ("prop.chest", "chest", ["prop"], 16, 25, 15, None, ["chest", "treasure", "box", "loot", "gold"]),

        # Pickups (16x16 and 8x8)
        ("pickup.fly", "fly", ["pickup"], 8, 31, 5, "fly", ["fly", "bug", "insect", "food", "small"]),
        ("pickup.ruby", "ruby", ["pickup"], 16, 40, 10, None, ["ruby", "gem", "jewel", "red", "treasure", "crystal"]),
        ("pickup.gem", "gem", ["pickup"], 16, 41, 10, None, ["gem", "diamond", "jewel", "treasure", "crystal", "shiny"]),
        ("pickup.bone", "bone", ["pickup"], 16, 38, 11, None, ["bone", "dog", "treat", "skeleton", "white"]),
        ("pickup.star", "star", ["pickup"], 16, 36, 11, None, ["star", "bonus", "gold", "score", "sparkle", "space"]),
        ("pickup.key", "key", ["pickup"], 16, 28, 11, None, ["key", "lock", "door", "gold", "dungeon"]),
        ("pickup.coin", "coin", ["pickup"], 16, 32, 10, None, ["coin", "gold", "money", "score", "treasure"]),
        ("pickup.potion", "potion", ["pickup"], 16, 47, 9, None, ["potion", "flask", "bottle", "health", "magic", "heal"]),
        ("pickup.heart", "heart", ["pickup"], 16, 39, 10, None, ["heart", "life", "health", "love", "vitality"]),
        ("pickup.fish", "fish", ["pickup"], 16, 33, 12, None, ["fish", "seafood", "food", "ocean", "river"]),
        ("pickup.cheese", "cheese", ["pickup"], 16, 34, 12, None, ["cheese", "food", "snack", "mouse", "yellow"]),
        ("pickup.carrot", "carrot", ["pickup"], 16, 45, 9, None, ["carrot", "vegetable", "food", "bunny", "orange"]),
        ("pickup.meat", "meat", ["pickup"], 16, 46, 9, None, ["meat", "ham", "drumstick", "food", "bone"]),
        ("pickup.flower", "flower", ["pickup"], 16, 29, 12, None, ["flower", "blossom", "nature", "plant", "garden"]),
        ("pickup.candlestick", "candlestick", ["pickup"], 16, 39, 11, None, ["candlestick", "candle", "light", "fire", "crypt"]),

        # Projectiles (8x8)
        ("projectile.fireball", "fireball", ["projectile"], 8, 31, 11, "fly", ["fireball", "flame", "fire", "magic", "shot", "burn"]),
        ("projectile.laser", "laser", ["projectile"], 8, 36, 11, "fly", ["laser", "beam", "energy", "shot", "blaster", "space"]),
        ("projectile.arrow", "arrow", ["projectile"], 8, 37, 9, None, ["arrow", "dart", "shot", "flying", "projectile"]),
        ("projectile.magic_missile", "magic_missile", ["projectile"], 8, 43, 6, "fly", ["magic", "missile", "orb", "spark", "shot"])
    ]

    sprites_output = []
    for (sid, label, roles, size, col, row, cycle, tags) in SPRITE_DEFS:
        if size == 8:
            base_img = crop_8(col, row, "center")
        else:
            base_img = crop_16(col, row)
        
        if cycle:
            frame_imgs = make_walk_cycle(base_img, cycle)
        else:
            frame_imgs = [base_img]
        
        frames = [
            {"width": size, "height": size, "rgba": encode_rgba(fimg)}
            for fimg in frame_imgs
        ]
        
        sprites_output.append({
            "id": sid,
            "label": label,
            "roles": roles,
            "size": size,
            "tags": tags,
            "frames": frames
        })

    # --- 9 Setting Tilesets (8x8 base64 RGBA) ---
    # Each tileset requires 5 tiles: sky, ground, platform, wall, hazard
    TILESET_DEFS = [
        ("swamp", ["swamp", "mud", "marsh", "water"], [
            ("ground", "ground", True, 2, 0, "top_left", ["swamp", "ground", "mud"]),
            ("platform", "platform", True, 2, 5, "center", ["swamp", "platform", "wood"]),
            ("wall", "wall", True, 5, 5, "top_left", ["swamp", "wall", "root"]),
            ("hazard", "hazard", False, 10, 5, "center", ["swamp", "hazard", "slime", "water"]),
            ("sky", "sky", False, 0, 0, "center", ["swamp", "sky", "fog"]),
        ]),
        ("space", ["space", "cosmos", "stars", "tech"], [
            ("ground", "ground", True, 15, 10, "top_left", ["space", "ground", "hull", "metal"]),
            ("platform", "platform", True, 18, 10, "center", ["space", "platform", "girder"]),
            ("wall", "wall", True, 16, 10, "top_left", ["space", "wall", "bulkhead"]),
            ("hazard", "hazard", False, 20, 10, "center", ["space", "hazard", "laser", "void"]),
            ("sky", "sky", False, 36, 11, "center", ["space", "sky", "stars"]),
        ]),
        ("lava", ["lava", "volcano", "fire", "magma"], [
            ("ground", "ground", True, 2, 4, "top_left", ["lava", "ground", "basalt", "rock"]),
            ("platform", "platform", True, 4, 4, "center", ["lava", "platform", "stone"]),
            ("wall", "wall", True, 6, 4, "top_left", ["lava", "wall", "magma"]),
            ("hazard", "hazard", False, 10, 4, "center", ["lava", "hazard", "fire", "lava"]),
            ("sky", "sky", False, 0, 0, "center", ["lava", "sky", "ash"]),
        ]),
        ("snow", ["snow", "ice", "winter", "frozen"], [
            ("ground", "ground", True, 2, 2, "top_left", ["snow", "ground", "drift"]),
            ("platform", "platform", True, 4, 2, "center", ["snow", "platform", "ice"]),
            ("wall", "wall", True, 6, 2, "top_left", ["snow", "wall", "glacier"]),
            ("hazard", "hazard", False, 10, 2, "center", ["snow", "hazard", "spikes", "water"]),
            ("sky", "sky", False, 0, 0, "center", ["snow", "sky", "blizzard"]),
        ]),
        ("castle", ["castle", "dungeon", "stone", "crypt"], [
            ("ground", "ground", True, 2, 3, "top_left", ["castle", "ground", "floor"]),
            ("platform", "platform", True, 4, 3, "center", ["castle", "platform", "stone"]),
            ("wall", "wall", True, 6, 3, "top_left", ["castle", "wall", "brick"]),
            ("hazard", "hazard", False, 10, 3, "center", ["castle", "hazard", "spikes"]),
            ("sky", "sky", False, 0, 0, "center", ["castle", "sky", "dark"]),
        ]),
        ("ocean", ["ocean", "sea", "water", "beach"], [
            ("ground", "ground", True, 2, 1, "top_left", ["ocean", "ground", "sand"]),
            ("platform", "platform", True, 4, 1, "center", ["ocean", "platform", "wood"]),
            ("wall", "wall", True, 6, 1, "top_left", ["ocean", "wall", "coral"]),
            ("hazard", "hazard", False, 12, 5, "center", ["ocean", "hazard", "abyss", "water"]),
            ("sky", "sky", False, 0, 0, "center", ["ocean", "sky", "blue"]),
        ]),
        ("desert", ["desert", "sand", "pyramid", "dune"], [
            ("ground", "ground", True, 1, 1, "top_left", ["desert", "ground", "dune"]),
            ("platform", "platform", True, 3, 1, "center", ["desert", "platform", "stone"]),
            ("wall", "wall", True, 5, 1, "top_left", ["desert", "wall", "pyramid"]),
            ("hazard", "hazard", False, 10, 1, "center", ["desert", "hazard", "cactus"]),
            ("sky", "sky", False, 0, 0, "center", ["desert", "sky", "sun"]),
        ]),
        ("candy", ["candy", "sweet", "cake", "sugar"], [
            ("ground", "ground", True, 1, 2, "top_left", ["candy", "ground", "wafer"]),
            ("platform", "platform", True, 3, 2, "center", ["candy", "platform", "cookie"]),
            ("wall", "wall", True, 5, 2, "top_left", ["candy", "wall", "gingerbread"]),
            ("hazard", "hazard", False, 12, 4, "center", ["candy", "hazard", "syrup"]),
            ("sky", "sky", False, 0, 0, "center", ["candy", "sky", "pink"]),
        ]),
        ("city", ["city", "urban", "street", "modern"], [
            ("ground", "ground", True, 2, 8, "top_left", ["city", "ground", "sidewalk"]),
            ("platform", "platform", True, 4, 8, "center", ["city", "platform", "grate"]),
            ("wall", "wall", True, 6, 8, "top_left", ["city", "wall", "concrete"]),
            ("hazard", "hazard", False, 10, 8, "center", ["city", "hazard", "wire"]),
            ("sky", "sky", False, 0, 0, "center", ["city", "sky", "smog"]),
        ]),
    ]

    tilesets_output = []
    for (tid, tags, tiles) in TILESET_DEFS:
        t_list = []
        for (name, role, solid, col, row, quad, ttags) in tiles:
            img8 = crop_8(col, row, quad)
            t_list.append({
                "name": name,
                "role": role,
                "solid": solid,
                "tags": ttags,
                "rgba": encode_rgba(img8)
            })
        tilesets_output.append({
            "id": tid,
            "tags": tags,
            "tiles": t_list
        })

    manifest = {
        "sprites": sprites_output,
        "tilesets": tilesets_output
    }

    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    
    print(f"Successfully generated {OUTPUT_PATH}!")
    print(f"- Sprites: {len(sprites_output)}")
    print(f"- Tilesets: {len(tilesets_output)}")

if __name__ == "__main__":
    main()

