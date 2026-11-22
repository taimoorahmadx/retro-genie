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
// With `wrap`, X always wraps. Y wraps only while gravity is 0: under gravity the top is a ceiling
// and the bottom stays a pit, so a falling player dies instead of dropping in from the top (D-108).
export function wrapsY(state: GameState): boolean {
  return state.def.wrap && state.gravity === 0;
}

function cellSolid(state: GameState, tx: number, ty: number): boolean {
  const level = state.def.levels[state.levelIndex];
  if (!level) return false;
  let x = tx;
  let y = ty;
  if (state.def.wrap) x = wrapIndex(tx, level.width);
  if (wrapsY(state)) y = wrapIndex(ty, level.height);
  if (x < 0 || y < 0 || x >= level.width || y >= level.height) return false;
  return level.solid[y * level.width + x] === 1;
}

// Blocker spans along one axis for a box whose other-axis range is [q, q + qSize). `lo` and `hi`
// bound the along-axis pixels the move can reach. Tile spans and entity spans come first, then
// the level edges (only when `edges` is set; a wrapping axis has no edges).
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
  if (options.edges) {
    const bottomSolid = state.gravity === 0;
    if (axis === "x") {
      if (!state.def.wrap) spans.push({ a: -FAR, b: 0 }, { a: level.width * TILE_PX, b: FAR });
    } else if (!wrapsY(state)) {
      spans.push({ a: -FAR, b: 0 });
      if (bottomSolid) spans.push({ a: level.height * TILE_PX, b: FAR });
    }
  }
  return spans;
}

// Which way a move was stopped on one axis: -1 or 1 for the direction of travel, 0 when free.
export type BlockDir = -1 | 0 | 1;

// Moves one coordinate by `delta` units, stopping flush at the nearest span the box would cross.
// Returns the new position and the direction of travel when a span stopped it.
function sweep(
  spans: Span[],
  pos: number,
  delta: number,
  size: number,
): { pos: number; blocked: BlockDir } {
  if (delta === 0) return { pos, blocked: 0 };
  const p0 = fxFloor(pos);
  const p1 = fxFloor(fxAdd(pos, delta));
  // A blocker the box reaches exactly at its end counts as hit: the box lands flush, so a fall that
  // stops against a tile never rests a fraction of a pixel off it.
  if (delta > 0) {
    let best = Number.POSITIVE_INFINITY;
    for (const span of spans) {
      if (span.a >= p0 + size && span.a <= p1 + size && span.a < best) best = span.a;
    }
    if (best === Number.POSITIVE_INFINITY) return { pos: fxAdd(pos, delta), blocked: 0 };
    return { pos: fxFromInt(best - size), blocked: 1 };
  }
  let best = Number.NEGATIVE_INFINITY;
  for (const span of spans) {
    if (span.b <= p0 && span.b >= p1 && span.b > best) best = span.b;
  }
  if (best === Number.NEGATIVE_INFINITY) return { pos: fxAdd(pos, delta), blocked: 0 };
  return { pos: fxFromInt(best), blocked: -1 };
}

// Moves a box by its velocity: X first, then Y. A blocked axis stops and its velocity becomes 0.
// Returns the direction each axis was stopped in, so callers can turn a patrol or bounce around.
export function moveBox(
  state: GameState,
  box: { x: number; y: number; vx: number; vy: number },
  size: number,
  options: MoveOptions,
): { x: BlockDir; y: BlockDir } {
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
  if (x.blocked !== 0) box.vx = 0;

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
  if (y.blocked !== 0) box.vy = 0;
  return { x: x.blocked, y: y.blocked };
}

// Pairs of things that touch. The player is PLAYER (-1) and entities use their spawn index. A pair
// is always stored low first, so the same two things give the same pair in any call.
export const PLAYER = -1;

export interface Pair {
  readonly a: number;
  readonly b: number;
  // A solid entity the player is pushing against: it touches but does not overlap.
  readonly contact: boolean;
}

// The key of a pair, as the design gives it: (low + 1) * 4096 + (high + 1), so the player is 0.
export function pairKey(a: number, b: number): number {
  const low = Math.min(a, b);
  const high = Math.max(a, b);
  return (low + 1) * 4096 + (high + 1);
}

// True when a touch rule compares two things that are both entities, or a projectile exists.
// Only then do entity pairs need testing; player pairs are always tested.
export function needsEntityPairs(state: GameState): boolean {
  const twoEntities = state.def.rules.some(
    (rule) =>
      rule.trigger.type === "touch" &&
      rule.trigger.a.match !== "player" &&
      rule.trigger.b.match !== "player",
  );
  if (twoEntities) return true;
  return state.entities.some((entity) => state.def.entityKinds[entity.def] === "projectile");
}

function boxesOverlap(
  ax: number,
  ay: number,
  asize: number,
  bx: number,
  by: number,
  bsize: number,
): boolean {
  return ax < bx + bsize && bx < ax + asize && ay < by + bsize && by < ay + asize;
}

// True when the solid box (sx, sy, ssize) is flush with the player box in the direction the player
// was stopped, and the two share at least one pixel on the other axis.
function pushingInto(
  push: { x: BlockDir; y: BlockDir },
  player: { x: number; y: number; size: number },
  sx: number,
  sy: number,
  ssize: number,
): boolean {
  const overlapY = sy < player.y + player.size && player.y < sy + ssize;
  const overlapX = sx < player.x + player.size && player.x < sx + ssize;
  if (push.x > 0 && sx === player.x + player.size && overlapY) return true;
  if (push.x < 0 && sx + ssize === player.x && overlapY) return true;
  if (push.y > 0 && sy === player.y + player.size && overlapX) return true;
  if (push.y < 0 && sy + ssize === player.y && overlapX) return true;
  return false;
}

// Finds the touching pairs of this frame. The order is part of the contract: player pairs by
// ascending spawn index, then entity pairs by the lower index and then the higher. `push` is the
// player's blocked directions this frame, used for contact with solid entities.
export function findPairs(
  state: GameState,
  entityPairs: boolean,
  push: { x: BlockDir; y: BlockDir },
): Pair[] {
  const pairs: Pair[] = [];
  const player = {
    x: fxFloor(state.player.x),
    y: fxFloor(state.player.y),
    size: state.def.playerSize,
  };
  const sizeOf = (entity: Entity) => state.def.entitySizes[entity.def] ?? 0;
  for (const entity of state.entities) {
    const size = sizeOf(entity);
    const ex = fxFloor(entity.x);
    const ey = fxFloor(entity.y);
    if (boxesOverlap(player.x, player.y, player.size, ex, ey, size)) {
      pairs.push({ a: PLAYER, b: entity.index, contact: false });
    } else if (
      state.def.entityRoles[entity.def] === "solid" &&
      pushingInto(push, player, ex, ey, size)
    ) {
      pairs.push({ a: PLAYER, b: entity.index, contact: true });
    }
  }
  if (entityPairs) {
    // Entities are in ascending spawn index, so the outer entity always has the lower index.
    const list = state.entities;
    for (let i = 0; i < list.length; i++) {
      const low = list[i];
      if (!low) continue;
      for (let j = i + 1; j < list.length; j++) {
        const high = list[j];
        if (!high) continue;
        if (
          boxesOverlap(
            fxFloor(low.x),
            fxFloor(low.y),
            sizeOf(low),
            fxFloor(high.x),
            fxFloor(high.y),
            sizeOf(high),
          )
        ) {
          pairs.push({ a: low.index, b: high.index, contact: false });
        }
      }
    }
  }
  return pairs;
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
