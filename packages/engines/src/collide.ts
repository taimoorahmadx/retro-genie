// Boxes, swept axis moves, and level edges, shared by the player and (task 5.4) entities. A move
// works in whole pixels for blockers: the box stops flush against the nearest blocker edge it
// would cross, and that edge is found from the box's floored position. Positions stay fixed-point.
// Spec: game-schema-and-template-system, task 5.3 (design "Entity movement, roles, and collision").
// Requirements 9.7, 9.10.
import { fxAdd, fxFloor, fxFromInt } from "@retrogenie/console";
import type { Entity, GameState } from "./state";

const TILE_PX = 8;
const UNITS_PER_PX = 256;
// Velocity limit from the schema's velocity range (-2048 to 2048 units, 8 pixels per frame).
export const VELOCITY_MAX = 2048;
// Beyond any level, and inside int32 so a comparison never overflows.
const FAR = 1 << 30;

// One blocker's edges along the move axis, in whole pixels: it covers [a, b).
interface Span {
  a: number;
  b: number;
}

export interface MoveOptions {
  // Solid tiles and solid-role entities are ignored (the player with phase).
  ignoreBlockers: boolean;
  // Level edges are solid. The player uses them; entities do not.
  edges: boolean;
  // An entity that must not block itself.
  self?: Entity;
}

function wrapIndex(value: number, size: number): number {
  return ((value % size) + size) % size;
}

function cellSolid(state: GameState, tx: number, ty: number): boolean {
  const level = state.def.levels[state.levelIndex];
  if (!level) return false;
  let x = tx;
  let y = ty;
  if (state.def.wrap) {
    x = wrapIndex(tx, level.width);
    y = wrapIndex(ty, level.height);
  } else if (x < 0 || y < 0 || x >= level.width || y >= level.height) {
    return false;
  }
  return level.solid[y * level.width + x] === 1;
}

// Blocker spans along one axis for a box whose other-axis range is [q, q + qSize). `lo` and `hi`
// bound the along-axis pixels the move can reach. Tile spans and entity spans come first, then
// the level edges (only when `edges` is set and the level does not wrap).
function collectSpans(
  state: GameState,
  axis: "x" | "y",
  q: number,
  qSize: number,
  lo: number,
  hi: number,
  options: MoveOptions,
): Span[] {
  const level = state.def.levels[state.levelIndex];
  const spans: Span[] = [];
  if (!level) return spans;
  if (!options.ignoreBlockers) {
    const first = Math.floor(lo / TILE_PX) - 1;
    const last = Math.floor(hi / TILE_PX) + 1;
    const crossFirst = Math.floor(q / TILE_PX);
    const crossLast = Math.floor((q + qSize - 1) / TILE_PX);
    for (let t = first; t <= last; t++) {
      for (let c = crossFirst; c <= crossLast; c++) {
        const tx = axis === "x" ? t : c;
        const ty = axis === "x" ? c : t;
        if (cellSolid(state, tx, ty)) spans.push({ a: t * TILE_PX, b: t * TILE_PX + TILE_PX });
      }
    }
    state.entities.forEach((entity) => {
      if (entity === options.self) return;
      if (state.def.entityRoles[entity.def] !== "solid") return;
      const size = state.def.entitySizes[entity.def] ?? 0;
      const along = fxFloor(axis === "x" ? entity.x : entity.y);
      const cross = fxFloor(axis === "x" ? entity.y : entity.x);
      if (cross < q + qSize && q < cross + size) spans.push({ a: along, b: along + size });
    });
  }
  if (options.edges && !state.def.wrap) {
    const bottomSolid = state.gravity === 0;
    if (axis === "x") {
      spans.push({ a: -FAR, b: 0 }, { a: level.width * TILE_PX, b: FAR });
    } else {
      spans.push({ a: -FAR, b: 0 });
      if (bottomSolid) spans.push({ a: level.height * TILE_PX, b: FAR });
    }
  }
  return spans;
}

// Moves one coordinate by `delta` units, stopping flush at the nearest span the box would cross.
// Returns the new position and whether a span stopped it.
function sweep(
  spans: Span[],
  pos: number,
  delta: number,
  size: number,
): { pos: number; blocked: boolean } {
  if (delta === 0) return { pos, blocked: false };
  const p0 = fxFloor(pos);
  const p1 = fxFloor(fxAdd(pos, delta));
  if (delta > 0) {
    let best = Number.POSITIVE_INFINITY;
    for (const span of spans) {
      if (span.a >= p0 + size && span.a < p1 + size && span.a < best) best = span.a;
    }
    if (best === Number.POSITIVE_INFINITY) return { pos: fxAdd(pos, delta), blocked: false };
    return { pos: fxFromInt(best - size), blocked: true };
  }
  let best = Number.NEGATIVE_INFINITY;
  for (const span of spans) {
    if (span.b <= p0 && span.b > p1 && span.b > best) best = span.b;
  }
  if (best === Number.NEGATIVE_INFINITY) return { pos: fxAdd(pos, delta), blocked: false };
  return { pos: fxFromInt(best), blocked: true };
}

// Moves a box by its velocity: X first, then Y. A blocked axis stops and its velocity becomes 0.
export function moveBox(
  state: GameState,
  box: { x: number; y: number; vx: number; vy: number },
  size: number,
  options: MoveOptions,
): void {
  const xStart = fxFloor(box.x);
  const xEnd = fxFloor(fxAdd(box.x, box.vx));
  const xSpans = collectSpans(
    state,
    "x",
    fxFloor(box.y),
    size,
    Math.min(xStart, xEnd),
    Math.max(xStart, xEnd) + size,
    options,
  );
  const x = sweep(xSpans, box.x, box.vx, size);
  box.x = x.pos;
  if (x.blocked) box.vx = 0;

  const yStart = fxFloor(box.y);
  const yEnd = fxFloor(fxAdd(box.y, box.vy));
  const ySpans = collectSpans(
    state,
    "y",
    fxFloor(box.x),
    size,
    Math.min(yStart, yEnd),
    Math.max(yStart, yEnd) + size,
    options,
  );
  const y = sweep(ySpans, box.y, box.vy, size);
  box.y = y.pos;
  if (y.blocked) box.vy = 0;
}

// True when the box rests on something: a blocker or the level bottom starts exactly under it.
export function isGrounded(
  state: GameState,
  box: { x: number; y: number },
  size: number,
  options: MoveOptions,
): boolean {
  const top = fxFloor(box.y);
  const spans = collectSpans(state, "y", fxFloor(box.x), size, top + size, top + size + 1, options);
  return spans.some((span) => span.a === top + size);
}

// Wraps a fixed-point position into [0, span) units.
export function wrapUnits(value: number, spanPx: number): number {
  return wrapIndex(value, spanPx * UNITS_PER_PX);
}
