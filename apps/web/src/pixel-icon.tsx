// Small pixel-art icons drawn as SVG squares, so they stay sharp at any size and need no image files.
// Each grid is rows of "#" (filled) and "." (empty). The fill follows the CSS color.
const GRIDS = {
  home: [
    "...##...",
    "..####..",
    ".######.",
    "########",
    ".##..##.",
    ".##..##.",
    ".##..##.",
    ".##..##.",
  ],
  soundOn: [
    "...#.....",
    "..##..#..",
    "####...#.",
    "####.#.#.",
    "####...#.",
    "..##..#..",
    "...#.....",
  ],
  soundOff: [
    "...#.....",
    "..##.#..#",
    "####..##.",
    "####..##.",
    "####.#..#",
    "..##.....",
    "...#.....",
  ],
  lamp: [
    "....##....",
    "....##....",
    "..######.#",
    "##########",
    ".########.",
    "..######..",
    "...####...",
  ],
  share: [
    "....#....",
    "...###...",
    "..#####..",
    "....#....",
    "....#....",
    "#.......#",
    "#.......#",
    "#########",
  ],
  // A pixel painter's palette with four paint dots and a thumb hole.
  palette: [
    "...######...",
    ".##RR##YY##.",
    "###RR##YY###",
    "#CC######GG#",
    "#CC######GG#",
    "############",
    "#######..###",
    ".######..##.",
    "..#########.",
    "...######...",
  ],
  play: ["##.....", "####...", "######.", "#######", "######.", "####...", "##....."],
  plus: [
    "...##...",
    "...##...",
    "...##...",
    "########",
    "########",
    "...##...",
    "...##...",
    "...##...",
  ],
  cart: [
    "..#####..",
    ".#######.",
    ".#.....#.",
    ".#.....#.",
    ".#.###.#.",
    ".#######.",
    ".#######.",
    ".#.#.#.#.",
  ],
  close: [
    "##....##",
    "###..###",
    ".##..##.",
    "..####..",
    "..####..",
    ".##..##.",
    "###..###",
    "##....##",
  ],
  send: ["....#...", "....##..", "#######.", "########", "#######.", "....##..", "....#..."],
} as const;
const ICON_COLORS: Readonly<Record<string, string>> = {
  R: "#ff5a5f",
  Y: "#f6c02a",
  C: "#38bdf8",
  G: "#22c55e",
};

export type PixelIconName = keyof typeof GRIDS;
export function PixelIcon({ name, size = 24 }: { name: PixelIconName; size?: number }) {
  const rows: readonly string[] = GRIDS[name];
  const width = Math.max(...rows.map((r) => r.length));
  const cells: { x: number; y: number; fill?: string }[] = [];
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === "#") cells.push({ x, y });
      else {
        const fill = ICON_COLORS[ch];
        if (fill) cells.push({ x, y, fill });
      }
    });
  });
  return (
    <svg
      width={size}
      height={(size * rows.length) / width}
      viewBox={`0 0 ${width} ${rows.length}`}
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {cells.map((c) => (
        <rect key={`${c.x}:${c.y}`} x={c.x} y={c.y} width="1" height="1" fill={c.fill} />
      ))}
    </svg>
  );
}

// The genie mascot: a jolly blue genie with a topknot, a big dark beard and a grin, gold cuffs,
// a red sash, and a smoky S-tail. Arms folded.
// Letters map to colours in MASCOT_COLORS. A dot is empty.
const MASCOT_COLORS: Readonly<Record<string, string>> = {
  O: "#14216b",
  b: "#6cc0f5",
  B: "#3d8ede",
  w: "#eaf8ff",
  g: "#f6c02a",
  G: "#b87a10",
  R: "#d9323f",
  r: "#8f1f30",
  N: "#1c2250",
  n: "#3b4a9a",
  K: "#1a1426",
  k: "#4a3d66",
  W: "#ffffff",
};
const MASCOT = [
  "..........................OOOO..................",
  "........................OONnNNOO................",
  ".......................ONNNnNnNNO...............",
  "......................ONNNNOOONNNO..............",
  ".....................ONNnNO...ONNNO.............",
  ".....................ONNNO.....ONNO.............",
  ".....................ONnNO......OO..............",
  ".....................ONNNO......................",
  "....................OgNNNO......................",
  "...................OOgGNgbOO....................",
  "..................ObbgGGGGbbO...................",
  ".................ObbbbbbbbbbbO..................",
  "................ObbwwbbbbbbbbbO.................",
  "................ObwwbbbbbbbbbbO.................",
  "...............ObKKKKKbbbbKKKKKO................",
  "..............OOKbbbbbbbbbbbbbbKOO..............",
  ".............ObObbKKKbbbbbbKKKbOOBO.............",
  "............ObbBbKbbbKbbbbKbbbKOBBBO............",
  ".............ObBbbbbbbbBBbbbbbbOBBO.............",
  "..............ObbbbbbbbBBbbbbbbOBO..............",
  "...............ObbbbbbBBBBbbbbbOO...............",
  "...............ObbKKKKKKKKKKKbbO................",
  "................ObKKKKKKKKKKKbO.................",
  "................ObKKKWWWWWWKKBO.................",
  ".................OKKKKWWWWKKKO..................",
  ".................OKKKKKKKKKKKO..................",
  ".................OKKKKKKKKKKKO..................",
  "..............OO.OKKKKKKKKKkKOOOO...............",
  ".............ObbObKkKKKKKKKKKbbbbOO.............",
  "............ObbbbbbKKKKKKKKKbbbbbbbO............",
  "...........ObbbbbbbbKKKKKKKbbbbbbbbbO...........",
  "..........ObbbbbbbwwKKKkKKKbbbbbbbbbBO..........",
  ".........ObbbbbbbbwwbKKKKKbbbbbBbbbbbBO.........",
  "........ObbbbbbbbbwbbbKKKbbbbbbBbbbbbbBO........",
  "........ObbbbbbOOOOOOOOOOOOOOObbbbbbbbBO........",
  "........ObbbbbbbbbbbbbbbbbggbbObbbbbbbBO........",
  "........ObbbbbbbbbbbbbbbbbGGbbObbbbbbBBO........",
  ".........ObbbbOOOOOOOOOOOOOOOOObbbbbBBO.........",
  "..........OOOObbggBBBBBBBBBBBBObbbbBBO..........",
  "..............ObGGBBBBBBBBBBBBOOOOOOO...........",
  "..............ObbbbbbbbbbbbbbbBO................",
  "..............ORRRRRRRRRRRRRRRRO................",
  "..............ORRRRRRRRggRRRRRRO................",
  "..............ORRRRRRRRggRRRROO.................",
  "..............ORRRrrrrrrrrrrrO..................",
  "..............ORRRRObbbbbbbbbBBO................",
  "...............OrrOObbbbbbbbbBBO................",
  "................OOObbbbbbbbbbBBO................",
  ".................ObbbbbbbbbbbBBO................",
  "................ObbbbbbbbbbbbBBO................",
  "................ObbbbbbbbbbbBBO.................",
  "................ObbbbbbbbbbbBBO.................",
  ".................ObbbbbbbbbbbBBO................",
  "..................ObbbbbbbbbbBBO................",
  "...................ObbbbbbbbbbBBO...............",
  "....................ObbbbbbbbbBBO...............",
  "....................OObbbbbbbbBBO...............",
  ".....................OObbbbbbbBBO...............",
  "......................OObbbbbbBBO...............",
  ".......................OObbbbbBBO...............",
  "........................ObbbbBBO................",
  "......................OObbbbBBO.................",
  "....................OObbbbbBBO..................",
  "...................ObbbbbbBBO...................",
  "..................ObbbbbBBBO....................",
  ".................ObbbbBBBOO.....................",
  ".................ObbBBBOO.......................",
  "..................ObbBBO........................",
  "...................ObbBBOO......................",
  "....................OObbBBOO....................",
  "......................OOObbBBO..................",
  ".........................OOOOO..................",
];
// Neighbouring pixels of one colour merge into one rectangle, so the SVG stays small.
function mascotRects(): { x: number; y: number; w: number; color: string }[] {
  const rects: { x: number; y: number; w: number; color: string }[] = [];
  MASCOT.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row.charAt(x);
      const color = MASCOT_COLORS[ch];
      if (!color) {
        x += 1;
        continue;
      }
      let end = x + 1;
      while (end < row.length && row.charAt(end) === ch) end += 1;
      rects.push({ x, y, w: end - x, color });
      x = end;
    }
  });
  return rects;
}
const MASCOT_RECTS = mascotRects();
export function GenieMascot({ size = 88 }: { size?: number }) {
  const width = Math.max(...MASCOT.map((r) => r.length));
  return (
    <svg
      className="genie-mascot"
      width={(size * width) / MASCOT.length}
      height={size}
      viewBox={`0 0 ${width} ${MASCOT.length}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {MASCOT_RECTS.map((r) => (
        <rect key={`${r.x}:${r.y}`} x={r.x} y={r.y} width={r.w} height="1" fill={r.color} />
      ))}
    </svg>
  );
}

// One side of the stepped pixel-art spiral that frames the floating genie at the top of the drawer.
// The right side mirrors it horizontally, leaving an open gap in the middle.
const SWIRL_LEFT = [
  "....########...",
  "...#........#..",
  "..#...#####.#..",
  "..#..#....#.#..",
  "..#..##...#.#..",
  "..#.......#.#..",
  "...#######..#..",
  "...........#...",
  "........###....",
  ".....###.......",
  "#####..........",
] as const;

function swirlCells(rows: readonly string[], mirror: boolean): { x: number; y: number }[] {
  const width = rows[0]?.length ?? 0;
  const cells: { x: number; y: number }[] = [];
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === "#") cells.push({ x: mirror ? width - 1 - x : x, y });
    });
  });
  return cells;
}

const SWIRL_LEFT_CELLS = swirlCells(SWIRL_LEFT, false);
const SWIRL_RIGHT_CELLS = swirlCells(SWIRL_LEFT, true);

export function GenieBorderSwirl({ side }: { side: "left" | "right" }) {
  const width = SWIRL_LEFT[0].length;
  const height = SWIRL_LEFT.length;
  const cells = side === "left" ? SWIRL_LEFT_CELLS : SWIRL_RIGHT_CELLS;
  return (
    <svg
      className={`genie-swirl genie-swirl-${side}`}
      width={width * 2}
      height={height * 2}
      viewBox={`0 0 ${width} ${height}`}
      shapeRendering="crispEdges"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {cells.map((c) => (
        <rect key={`${c.x}:${c.y}`} x={c.x} y={c.y} width="1" height="1" />
      ))}
    </svg>
  );
}

// A chunky 5 x 7 pixel font, just the letters the wordmark needs.
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
};
const GLYPH_ROWS = 7;
// The title in pixel letters: pale top half, pink bottom half, and a hard dark drop shadow.
export function PixelWordmark({ text, pixel = 3 }: { text: string; pixel?: number }) {
  const cells: { x: number; y: number; color: string }[] = [];
  let cursor = 0;
  for (const ch of text) {
    const glyph = GLYPHS[ch];
    if (!glyph) continue;
    glyph.forEach((row, y) => {
      [...row].forEach((c, x) => {
        if (c === "#")
          cells.push({
            x: cursor + x,
            y,
            color: y < 4 ? "#fff4fc" : "color-mix(in srgb, var(--wish-btn-bg), white 30%)",
          });
      });
    });
    cursor += (glyph[0]?.length ?? 0) + 1;
  }
  const width = cursor;
  return (
    <svg
      width={(width + 1) * pixel}
      height={(GLYPH_ROWS + 1) * pixel}
      viewBox={`0 0 ${width + 1} ${GLYPH_ROWS + 1}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={text}
    >
      {cells.map((c) => (
        <rect
          key={`s${c.x}:${c.y}`}
          x={c.x + 1}
          y={c.y + 1}
          width="1"
          height="1"
          style={{ fill: "var(--bg)" }}
        />
      ))}
      {cells.map((c) => (
        <rect
          key={`f${c.x}:${c.y}`}
          x={c.x}
          y={c.y}
          width="1"
          height="1"
          style={{ fill: c.color }}
        />
      ))}
    </svg>
  );
}

// Three four-point stars: one large with long rays, one medium top-right, one small bottom-right.
const SPARKLES_GRID = [
  "...........#..",
  "..........###.",
  "....#......#..",
  "....#.........",
  "...###........",
  ".#######......",
  "...###........",
  "....#.........",
  "....#.....#...",
  ".........###..",
  "..........#...",
];
export function SparklesIcon({ size = 18 }: { size?: number }) {
  const height = SPARKLES_GRID.length;
  const width = Math.max(...SPARKLES_GRID.map((r) => r.length));
  const cells: { x: number; y: number }[] = [];
  SPARKLES_GRID.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      if (ch === "#") cells.push({ x, y });
    });
  });
  // One extra unit on the right and bottom leaves room for the drop shadow.
  return (
    <svg
      width={(size * (width + 1)) / width}
      height={(size * (height + 1)) / width}
      viewBox={`0 0 ${width + 1} ${height + 1}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      {cells.map((c) => (
        <rect
          key={`s${c.x}:${c.y}`}
          x={c.x + 0.6}
          y={c.y + 0.6}
          width="1"
          height="1"
          style={{ fill: "color-mix(in srgb, var(--wish-btn-bg), black 45%)" }}
        />
      ))}
      {cells.map((c) => (
        <rect
          key={`f${c.x}:${c.y}`}
          x={c.x}
          y={c.y}
          width="1"
          height="1"
          style={{ fill: "var(--wish-btn-ink)" }}
        />
      ))}
    </svg>
  );
}
