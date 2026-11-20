// Draws a two-frame walking sprite from traits. All art is original and drawn here as shade
// numbers: 0 transparent, 1 light, 2 middle, 3 dark. Palettes recolor it at runtime.
// The sprite faces front (people) or sideways to the right (pets). The engine mirrors a sprite
// when the hero turns, so one drawing covers both directions.
// Pure and integer-only: the same traits always give the same sprite.
import {
  type AvatarTraits,
  type ColorWord,
  cleanTraits,
  type Skin,
  shadeOfColor,
} from "./avatar-traits";
import { splitTiles } from "./photo-to-sprite";
import type { SpriteSize, SpriteTiles } from "./types";

type Shade = 0 | 1 | 2 | 3;

class Grid {
  readonly cells: Uint8Array;
  constructor(readonly side: number) {
    this.cells = new Uint8Array(side * side);
  }
  put(x: number, y: number, shade: Shade): void {
    if (x < 0 || y < 0 || x >= this.side || y >= this.side) return;
    this.cells[y * this.side + x] = shade;
  }
  get(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.side || y >= this.side) return 0;
    return this.cells[y * this.side + x] as number;
  }
  rect(x0: number, y0: number, x1: number, y1: number, shade: Shade): void {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.put(x, y, shade);
  }
  // A template row is drawn at (x0, y); '.' leaves the cell alone, a letter looks up its shade.
  stamp(
    x0: number,
    y0: number,
    rows: readonly string[],
    key: Readonly<Record<string, Shade>>,
  ): void {
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r] as string;
      for (let c = 0; c < row.length; c++) {
        const shade = key[row[c] as string];
        if (shade !== undefined) this.put(x0 + c, y0 + r, shade);
      }
    }
  }
  // A 1 pixel dark edge around the whole figure, so it stands out on any background.
  outline(shade: Shade): void {
    const edge: number[] = [];
    for (let y = 0; y < this.side; y++) {
      for (let x = 0; x < this.side; x++) {
        if (this.get(x, y) !== 0) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) {
          edge.push(y * this.side + x);
        }
      }
    }
    for (const i of edge) this.cells[i] = shade;
  }
}

const skinShade = (skin: Skin): Shade => (skin === "light" ? 1 : 2);
const colorShade = (word: ColorWord): Shade => shadeOfColor(word);

// Eyes and mouth must show on the skin or fur they sit on. On a light base they are dark. On a
// middle or dark base they are light, because dark on middle is too faint in every palette.
const featureOn = (base: Shade): Shade => (base === 1 ? 3 : 1);

// Hair must not melt into the face. When the two shades are equal, the hair moves one step.
const hairAgainst = (hair: Shade, skin: Shade): Shade => {
  if (hair !== skin) return hair;
  return skin === 1 ? 2 : 3;
};
// Trousers must not melt into the shirt.
const pantsAgainst = (top: Shade): Shade => (top === 3 ? 2 : 3);
// A second tone for details (pocket, stripes, spots) that always differs from the base.
const accentOf = (base: Shade): Shade => (base === 3 ? 2 : base === 2 ? 3 : 2);

// ---------- people, 16 x 16 ----------
// Frame 0 and frame 1 swap which leg is lifted, so the walk reads as a step with either foot.
function human16(t: AvatarTraits, frame: 0 | 1): Grid {
  const g = new Grid(16);
  const skin = skinShade(t.skin);
  const hair = hairAgainst(colorShade(t.hairColor), skin);
  const top = colorShade(t.topColor);
  const pants = pantsAgainst(top);
  const key = { S: skin, H: hair, T: top, t: accentOf(top), P: pants, D: 3 as Shade };

  // Legs and shoes first, so the shirt hangs over them.
  const downX = frame === 0 ? 5 : 9;
  const upX = frame === 0 ? 9 : 5;
  g.rect(downX, 13, downX + 1, 14, pants);
  g.rect(downX - 1, 15, downX + 1, 15, 3);
  g.rect(upX, 13, upX + 1, 13, pants);
  g.rect(upX, 14, upX + 2, 14, 3);
  if (t.top === "dress") {
    // Bare legs under a skirt.
    g.rect(downX, 13, downX + 1, 14, skin);
    g.rect(upX, 13, upX + 1, 13, skin);
  }

  // Body.
  if (t.top === "dress") {
    g.rect(5, 8, 10, 9, top);
    g.rect(4, 10, 11, 10, top);
    g.rect(3, 11, 12, 12, top);
    g.rect(4, 9, 4, 9, skin);
    g.rect(11, 9, 11, 9, skin);
    g.put(3, 10, skin);
    g.put(12, 10, skin);
    g.rect(5, 12, 10, 12, accentOf(top));
  } else {
    g.rect(4, 8, 11, 12, top);
    g.rect(3, 9, 3, 11, top);
    g.rect(12, 9, 12, 11, top);
    if (t.top === "tee") {
      g.rect(3, 10, 3, 11, skin);
      g.rect(12, 10, 12, 11, skin);
    } else {
      // Hoodie: hood around the neck, pocket, drawstrings.
      g.rect(3, 8, 4, 8, top);
      g.rect(11, 8, 12, 8, top);
      g.rect(6, 11, 9, 12, accentOf(top));
      g.put(6, 9, accentOf(top));
      g.put(9, 9, accentOf(top));
    }
  }
  g.rect(7, 8, 8, 8, skin);

  // Head.
  g.rect(5, 2, 10, 2, skin);
  g.rect(4, 3, 11, 6, skin);
  g.rect(5, 7, 10, 7, skin);
  const eye = featureOn(skin);
  g.put(6, 4, eye);
  g.put(9, 4, eye);
  g.rect(7, 6, 8, 6, skin === 1 ? 2 : eye);

  if (t.beard) {
    g.rect(4, 5, 5, 6, hair);
    g.rect(10, 5, 11, 6, hair);
    g.rect(5, 7, 10, 7, hair);
    g.rect(6, 6, 6, 6, hair);
    g.rect(9, 6, 9, 6, hair);
    g.rect(7, 5, 8, 5, skin);
    g.rect(7, 6, 8, 6, skin === 1 ? 2 : eye);
    g.put(6, 4, eye);
    g.put(9, 4, eye);
  }

  if (t.hair === "short") {
    g.stamp(4, 1, ["..HHHHHH..", ".HHHHHHHH.", ".HH....HH."], key);
  } else if (t.hair === "curly") {
    g.stamp(3, 0, [".HHHHHHHH.", "HHHHHHHHHH", "HHHHHHHHHH", "HHH....HHH", "HH......HH"], key);
  } else if (t.hair === "long") {
    g.stamp(
      3,
      1,
      [
        "..HHHHHH..",
        ".HHHHHHHH.",
        "HHH....HHH",
        "HH......HH",
        "HH......HH",
        "HH......HH",
        "HH......HH",
      ],
      key,
    );
  }

  if (t.glasses) {
    // Two dark frames with the eye showing as a light dot, and a bridge between them.
    g.rect(5, 3, 10, 5, 3);
    g.rect(6, 4, 6, 4, 1);
    g.rect(9, 4, 9, 4, 1);
    g.rect(5, 3, 5, 3, skin);
    g.rect(10, 3, 10, 3, skin);
    g.rect(5, 5, 5, 5, skin);
    g.rect(10, 5, 10, 5, skin);
    g.rect(7, 4, 8, 4, 3);
    g.rect(7, 3, 8, 3, skin);
    g.rect(7, 5, 8, 5, skin);
  }

  g.outline(3);
  return g;
}

// ---------- people, 8 x 8 ----------
function human8(t: AvatarTraits, frame: 0 | 1): Grid {
  const g = new Grid(8);
  const skin = skinShade(t.skin);
  const hair = hairAgainst(colorShade(t.hairColor), skin);
  const top = colorShade(t.topColor);
  const pants = pantsAgainst(top);
  // Head: 4 wide, 3 tall.
  g.rect(2, 1, 5, 3, skin);
  g.put(2, 2, featureOn(skin));
  g.put(5, 2, featureOn(skin));
  // Body and arms.
  g.rect(2, 4, 5, 5, top);
  g.put(1, 4, top);
  g.put(6, 4, top);
  if (t.top === "dress") g.rect(1, 5, 6, 5, top);
  if (t.top === "tee") {
    g.put(1, 5, skin);
    g.put(6, 5, skin);
  }
  // Legs swap each frame.
  const down = frame === 0 ? 2 : 5;
  const up = frame === 0 ? 5 : 2;
  const legShade = t.top === "dress" ? skin : pants;
  g.put(down, 6, legShade);
  g.put(down, 7, 3);
  g.put(up, 6, legShade);
  if (t.beard) {
    g.rect(2, 3, 5, 3, hair);
    g.rect(3, 3, 4, 3, skin);
  }
  if (t.hair === "short") g.rect(2, 0, 5, 1, hair);
  else if (t.hair === "curly") {
    g.rect(1, 0, 6, 1, hair);
    g.put(1, 2, hair);
    g.put(6, 2, hair);
  } else if (t.hair === "long") {
    g.rect(2, 0, 5, 1, hair);
    g.rect(1, 1, 1, 4, hair);
    g.rect(6, 1, 6, 4, hair);
  }
  if (t.glasses) g.rect(2, 2, 5, 2, 3);
  return g;
}

// ---------- pets, 16 x 16, facing right ----------
function pet16(t: AvatarTraits, frame: 0 | 1): Grid {
  const g = new Grid(16);
  const fur = colorShade(t.fur);
  const dark = accentOf(fur);
  const light: Shade = fur === 1 ? 2 : 1;
  const mark: Shade = t.markings === "none" ? fur : dark;
  const isDog = t.subject === "dog";
  const key = { F: fur, M: mark, L: light, D: 3 as Shade, E: dark };

  // Tail, wagging between two heights.
  const tailUp = frame === 0;
  g.stamp(0, tailUp ? 3 : 5, isDog ? ["F.", "F.", "FF"] : ["FF", ".F", ".F"], key);
  if (!isDog) g.stamp(0, tailUp ? 6 : 8, [".F", ".F"], key);
  else g.stamp(1, tailUp ? 6 : 8, ["F", "F"], key);

  // Body.
  g.rect(2, 8, 11, 12, fur);
  g.rect(3, 12, 10, 12, light);
  if (t.markings === "stripes") {
    for (const x of [4, 6, 8]) g.rect(x, 8, x, 10, mark);
  } else if (t.markings === "spots") {
    for (const [x, y] of [
      [4, 9],
      [7, 10],
      [9, 8],
    ] as const)
      g.put(x, y, mark);
  }

  // Legs: the front pair and the back pair swap which one is lifted.
  const lift = frame === 0 ? 1 : 0;
  g.rect(3, 13, 4, 15 - lift, fur);
  g.rect(9, 13, 10, 14 + lift, fur);
  g.put(3, 15 - lift, light);
  g.put(4, 15 - lift, light);
  g.put(9, 14 + lift, light);
  g.put(10, 14 + lift, light);
  g.rect(5, 13, 6, 14 + lift, fur);
  g.rect(11, 13, 12, 15 - lift, fur);
  g.put(11, 15 - lift, light);
  g.put(12, 15 - lift, light);

  // Head.
  g.rect(9, 3, 14, 8, fur);
  g.rect(10, 9, 13, 9, fur);
  if (isDog) {
    g.rect(14, 6, 15, 8, fur);
    g.rect(14, 6, 15, 6, light);
    g.put(15, 6, 3);
    g.rect(8, 3, 9, 7, dark);
    g.rect(14, 3, 14, 5, dark);
    g.put(11, 5, featureOn(fur));
    g.put(13, 5, featureOn(fur));
  } else {
    g.put(9, 2, fur);
    g.put(10, 2, fur);
    g.put(9, 1, fur);
    g.put(13, 2, fur);
    g.put(14, 2, fur);
    g.put(14, 1, fur);
    g.put(10, 2, dark);
    g.put(13, 2, dark);
    g.put(10, 4, featureOn(fur));
    g.put(13, 4, featureOn(fur));
    g.rect(11, 6, 12, 7, light);
    g.put(11, 6, 3);
    g.put(12, 6, 3);
    if (t.markings === "stripes") {
      g.rect(11, 3, 12, 3, mark);
    }
  }
  g.outline(3);
  return g;
}

// ---------- pets, 8 x 8, facing right ----------
// F fur, D darker fur, E eye, N nose, L light belly or paw.
const CAT8: readonly (readonly string[])[] = [
  [".....F.F", ".....FFF", "..FFFFEF", "FFFFFFFF", ".FFFFFFN", ".FFFFFF.", ".L.LL.L.", ".3.33.3."],
  [".....F.F", ".....FFF", "..FFFFEF", ".FFFFFFF", "FFFFFFFN", ".FFFFFF.", "..LL.L.L", "..33.3.3"],
];
const DOG8: readonly (readonly string[])[] = [
  ["........", ".....FFF", "F...DFEN", "FFFFFFFF", ".FFFFFF.", ".FFFFFF.", ".L.LL.L.", ".3.33.3."],
  ["........", ".....FFF", "....DFEN", "FFFFFFFF", ".FFFFFF.", ".FFFFFF.", "..LL.L.L", "..33.3.3"],
];
function pet8(t: AvatarTraits, frame: 0 | 1): Grid {
  const g = new Grid(8);
  const fur = colorShade(t.fur);
  const dark = accentOf(fur);
  const light: Shade = fur === 1 ? 2 : 1;
  const template = (t.subject === "dog" ? DOG8 : CAT8)[frame] as readonly string[];
  g.stamp(0, 0, template, { F: fur, D: dark, E: featureOn(fur), N: 3, L: light, "3": 3 });
  if (t.markings === "stripes") {
    g.put(2, 3, dark);
    g.put(4, 3, dark);
  } else if (t.markings === "spots") {
    g.put(2, 4, dark);
    g.put(4, 3, dark);
  }
  return g;
}

// ---------- anything else: a friendly ghost ----------
function ghost16(t: AvatarTraits, frame: 0 | 1): Grid {
  const g = new Grid(16);
  const body = colorShade(t.fur) === 3 ? 2 : colorShade(t.fur);
  const bob = frame === 0 ? 0 : 1;
  g.stamp(
    3,
    1 + bob,
    [
      "....SSSSSS....",
      "..SSSSSSSSSS..",
      ".SSSSSSSSSSSS.",
      ".SSSSSSSSSSSS.",
      ".SSDDSSSSDDSS.",
      ".SSDDSSSSDDSS.",
      ".SSSSSSSSSSSS.",
      ".SSSSSDDSSSSS.",
      ".SSSSSSSSSSSS.",
      ".SSSSSSSSSSSS.",
      ".SSSSSSSSSSSS.",
    ],
    { S: body as Shade, D: 3 },
  );
  // A wavy hem that shifts each frame.
  const hem = frame === 0 ? ["SS.SS.SS.SS.SS"] : ["S.SS.SS.SS.SS."];
  g.stamp(3, 12 + bob, hem, { S: body as Shade });
  g.outline(3);
  return g;
}

function ghost8(t: AvatarTraits, frame: 0 | 1): Grid {
  const g = new Grid(8);
  const body = (colorShade(t.fur) === 3 ? 2 : colorShade(t.fur)) as Shade;
  const bob = frame === 0 ? 0 : 1;
  g.stamp(1, bob, ["..SSSS..", ".SSSSSS.", ".SDSSDS.", ".SSSSSS.", ".SSSSSS.", ".SSSSSS."], {
    S: body,
    D: 3,
  });
  g.stamp(1, 6 + bob, [frame === 0 ? ".S.SS.S." : "..S..S.."], { S: body });
  return g;
}

function draw(traits: AvatarTraits, size: SpriteSize, frame: 0 | 1): Grid {
  const sixteen = size === 16;
  switch (traits.subject) {
    case "human":
      return sixteen ? human16(traits, frame) : human8(traits, frame);
    case "cat":
    case "dog":
      return sixteen ? pet16(traits, frame) : pet8(traits, frame);
    default:
      return sixteen ? ghost16(traits, frame) : ghost8(traits, frame);
  }
}

// Two frames of a walk. Every shade is 0 to 3, and the result is valid for spriteToEditOps.
// Shade 0 is transparent, so a drawn pixel is always 1 to 3 and the background shows through.
export function avatarFrames(
  traits: unknown,
  size: SpriteSize,
): readonly [SpriteTiles, SpriteTiles] {
  const clean = cleanTraits(traits);
  const make = (frame: 0 | 1): SpriteTiles => ({
    size,
    tiles: splitTiles(draw(clean, size, frame).cells, size),
  });
  return [make(0), make(1)];
}
