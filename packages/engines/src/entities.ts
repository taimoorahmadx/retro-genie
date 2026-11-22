// Entity movement (phase 3) and the spawn and destroy queues (phase 7). Behaviors run in spawn
// order. Each one sets the velocity on the axes it owns, then the box moves against the blockers.
// Spec: game-schema-and-template-system, task 5.4 (design "Entity movement, roles, and collision").
// Requirements 8.5, 10.1 to 10.7, 11.2.
import { fxAdd, fxFloor, rngInt } from "@retrogenie/console";
import {
  type BlockDir,
  isGrounded,
  type MoveOptions,
  moveBox,
  VELOCITY_MAX,
  wrapsY,
  wrapUnits,
} from "./collide";
import type { CompiledBehavior, CompiledEntityDef, CompiledLevel, CompiledMatch } from "./compile";
import { type Entity, EVENT_REMOVED, type GameState } from "./state";

const TILE_PX = 8;
// The schema's liveEntitiesMax. The schema index does not export SCHEMA_LIMITS, so the value is
// repeated here, as rules.ts repeats its limits. Changing it is a spec change.
export const LIVE_ENTITIES_MAX = 64;

// `0 + x` turns -0 into +0. A sign times a zero speed would otherwise store -0 in the state.
const scale = (sign: number, amount: number): number => sign * amount + 0;
const signOf = (value: number): -1 | 0 | 1 => (value > 0 ? 1 : value < 0 ? -1 : 0);
const flip = (dir: 1 | -1): 1 | -1 => (dir === 1 ? -1 : 1);
const clampVelocity = (value: number): number =>
  Math.min(VELOCITY_MAX, Math.max(-VELOCITY_MAX, value));

// True when a box at `pos` with `size` sticks out past the far edge moving outward, or the near
// edge moving outward. A box that starts partly outside and moves inward is not turned around.
function outward(pos: number, size: number, span: number, dir: number): boolean {
  return (pos + size > span && dir > 0) || (pos < 0 && dir < 0);
}

// Phase 3: moves every entity and removes the ones that leave the level or run out of lifetime.
// Each removal records an entity_destroyed event for the next frame.
export function moveEntities(state: GameState): void {
  const level = state.def.levels[state.levelIndex];
  if (!level) return;
  const survivors: Entity[] = [];
  for (const entity of state.entities) {
    if (updateEntity(state, level, entity)) {
      survivors.push(entity);
    } else {
      state.events.push({ kind: EVENT_REMOVED, a: entity.def, b: entity.index });
    }
  }
  state.entities = survivors;
}

// Returns false when the entity is removed this frame.
function updateEntity(state: GameState, level: CompiledLevel, e: Entity): boolean {
  const def = state.def.entityDefs[e.def];
  if (!def) return false;
  e.age += 1;
  for (const b of def.behaviors) {
    if (b.type === "lifetime" && e.age >= b.frames) return false;
  }

  // Ghosts ignore tiles and solid entities, so they are never grounded and always fall.
  const opts: MoveOptions = { ignoreBlockers: def.kind === "ghost", edges: false, self: e };
  for (const b of def.behaviors) applyBehavior(state, e, def, b, opts);
  if (def.gravity) {
    // Gravity only builds speed while falling. A resting entity stays exactly on its tile.
    e.vy = isGrounded(state, e, def.size, opts) ? 0 : clampVelocity(e.vy + state.gravity);
  }

  const vxBefore = e.vx;
  const vyBefore = e.vy;
  const hit = moveBox(state, e, def.size, opts);
  // A projectile ends on the first blocker it meets.
  if (def.kind === "projectile" && (hit.x !== 0 || hit.y !== 0)) return false;
  turnAtBlocks(e, def, hit, vxBefore, vyBefore);

  const W = level.width * TILE_PX;
  const H = level.height * TILE_PX;
  const wrapX = state.def.wrap;
  if (wrapX) e.x = wrapUnits(e.x, W);
  if (wrapsY(state)) {
    e.y = wrapUnits(e.y, H);
    return true;
  }
  // Patrol and bounce turn around at the level edge before they are wholly outside it, so they
  // are never removed by the edge. Other entities leave and are removed once wholly outside.
  // A wrapping X axis has no edge to turn at.
  const fx = fxFloor(e.x);
  const fy = fxFloor(e.y);
  for (const b of def.behaviors) {
    if (b.type === "patrol") {
      if (!wrapX && b.axis === "x" && outward(fx, def.size, W, e.dir)) e.dir = flip(e.dir);
      if (b.axis === "y" && outward(fy, def.size, H, e.dir)) e.dir = flip(e.dir);
    }
    if (b.type === "bounce") {
      if (!wrapX && outward(fx, def.size, W, signOf(e.vx))) e.vx = 0 - e.vx;
      if (outward(fy, def.size, H, signOf(e.vy))) e.vy = 0 - e.vy;
    }
  }
  return !(fx >= W || fx + def.size <= 0 || fy >= H || fy + def.size <= 0);
}

// Patrol turns around when it is stopped on its axis. Bounce keeps its speed and turns the
// velocity around, because the move itself zeroed it.
function turnAtBlocks(
  e: Entity,
  def: CompiledEntityDef,
  hit: { x: BlockDir; y: BlockDir },
  vxBefore: number,
  vyBefore: number,
): void {
  for (const b of def.behaviors) {
    if (b.type === "patrol" && hit[b.axis] !== 0) e.dir = flip(e.dir);
    if (b.type === "bounce") {
      if (hit.x !== 0) e.vx = 0 - vxBefore;
      if (hit.y !== 0) e.vy = 0 - vyBefore;
    }
  }
}

function applyBehavior(
  state: GameState,
  e: Entity,
  def: CompiledEntityDef,
  b: CompiledBehavior,
  opts: MoveOptions,
): void {
  switch (b.type) {
    case "drift":
      e.vx = b.vx;
      e.vy = b.vy;
      return;
    case "patrol": {
      if (b.axis === "x") e.vx = scale(e.dir, b.speed);
      else e.vy = scale(e.dir, b.speed);
      // Turn at a ledge: the next position has no ground under it, so the walk stops before it.
      const ahead = { x: fxAdd(e.x, e.vx), y: e.y };
      if (
        b.ledgeTurn &&
        b.axis === "x" &&
        isGrounded(state, e, def.size, opts) &&
        !isGrounded(state, ahead, def.size, opts)
      ) {
        e.dir = flip(e.dir);
        e.vx = scale(e.dir, b.speed);
      }
      return;
    }
    case "wander": {
      if (e.age % b.everyFrames !== 0) return;
      const [draw, next] = rngInt(state.rng, 5);
      state.rng = next;
      // 0 stands, 1 left, 2 right, 3 up, 4 down. Up and down are stand for gravity entities.
      const dx = draw === 1 ? -1 : draw === 2 ? 1 : 0;
      const dy = draw === 3 ? -1 : draw === 4 ? 1 : 0;
      e.vx = scale(dx, b.speed);
      e.vy = def.gravity ? 0 : scale(dy, b.speed);
      return;
    }
    case "seek":
    case "flee": {
      const target = nearestTarget(state, e, b.target);
      if (!target) {
        e.vx = 0;
        e.vy = 0;
        return;
      }
      const dx = target.x - e.x;
      const dy = target.y - e.y;
      // Gravity entities move on x only. Otherwise the axis with the larger distance wins, and a
      // tie goes to x.
      const alongX = def.gravity || Math.abs(dx) >= Math.abs(dy);
      const delta = alongX ? dx : dy;
      const toward = signOf(delta);
      const step = b.type === "seek" ? Math.min(b.speed, Math.abs(delta)) : b.speed;
      const velocity = scale(b.type === "flee" ? 0 - toward : toward, step);
      if (alongX) {
        e.vx = velocity;
        if (!def.gravity) e.vy = 0;
      } else {
        e.vy = velocity;
        e.vx = 0;
      }
      return;
    }
    case "bounce":
      // The speed is set once, on the first frame. Later frames keep it, and turn it at blocks.
      if (e.age === 1) {
        e.vx = b.vx;
        e.vy = b.vy;
      }
      return;
    case "shoot": {
      if (b.def < 0 || e.age % b.everyFrames !== 0) return;
      const [vx, vy] = shotVelocity(state, e, b.dir, b.speed);
      state.spawnQueue.push({
        def: b.def,
        x: e.x,
        y: e.y,
        vx,
        vy,
        owner: 2,
        dir: vx < 0 ? -1 : 1,
      });
      return;
    }
    case "lifetime":
      return;
  }
}

function shotVelocity(
  state: GameState,
  e: Entity,
  dir: "left" | "right" | "up" | "down" | "toward_player",
  speed: number,
): [number, number] {
  switch (dir) {
    case "left":
      return [0 - speed, 0];
    case "right":
      return [speed, 0];
    case "up":
      return [0, 0 - speed];
    case "down":
      return [0, speed];
    case "toward_player": {
      const dx = state.player.x - e.x;
      const dy = state.player.y - e.y;
      if (Math.abs(dx) >= Math.abs(dy)) return [scale(dx < 0 ? -1 : 1, speed), 0];
      return [0, scale(dy < 0 ? -1 : 1, speed)];
    }
  }
}

function matchesDef(state: GameState, match: CompiledMatch, defIndex: number): boolean {
  if (match.match === "kind") return state.def.entityKinds[defIndex] === match.kind;
  if (match.match === "def") return defIndex === match.index;
  return false;
}

// The nearest live thing that matches, by Manhattan distance between box corners. Ties go to the
// lowest spawn index, and the player counts as the lowest.
function nearestTarget(
  state: GameState,
  self: Entity,
  match: CompiledMatch,
): { x: number; y: number } | undefined {
  const candidates: { x: number; y: number }[] = [];
  if (match.match === "player") candidates.push({ x: state.player.x, y: state.player.y });
  for (const other of state.entities) {
    if (other !== self && matchesDef(state, match, other.def)) {
      candidates.push({ x: other.x, y: other.y });
    }
  }
  let best: { x: number; y: number } | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const distance = Math.abs(candidate.x - self.x) + Math.abs(candidate.y - self.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = candidate;
    }
  }
  return best;
}

// True when a box at fixed-point (x, y) with `size` pixels touches no pixel of the level. Same
// edges as phase 3 uses to remove a leaving entity.
function whollyOutside(x: number, y: number, size: number, level: CompiledLevel): boolean {
  const fx = fxFloor(x);
  const fy = fxFloor(y);
  const W = level.width * TILE_PX;
  const H = level.height * TILE_PX;
  return fx >= W || fx + size <= 0 || fy >= H || fy + size <= 0;
}

// Phase 7: removes the entities queued for removal, then creates the queued spawns in order.
// Spawns past the live limit are skipped. Spawn indices only grow.
export function applySpawnsAndDestroys(state: GameState): void {
  const doomed = state.destroyQueue;
  state.destroyQueue = [];
  for (const index of doomed) {
    const at = state.entities.findIndex((entity) => entity.index === index);
    if (at < 0) continue;
    const [gone] = state.entities.splice(at, 1);
    if (gone) state.events.push({ kind: EVENT_REMOVED, a: gone.def, b: gone.index });
  }

  const requests = state.spawnQueue;
  state.spawnQueue = [];
  const level = state.def.levels[state.levelIndex];
  for (const request of requests) {
    const def = state.def.entityDefs[request.def];
    if (!def || state.entities.length >= LIVE_ENTITIES_MAX) continue;
    // Spawns get the same level rule as phase 3, applied in this frame instead of the next one, so
    // no frame ends with a spawn outside the level. A wrapping axis wraps the position. Any other
    // level drops a spawn that is wholly outside it, with no entity_destroyed event. The index is
    // still used, as if the entity had been created, so later spawn indices do not change.
    let x = request.x;
    let y = request.y;
    if (level) {
      if (state.def.wrap) x = wrapUnits(x, level.width * TILE_PX);
      if (wrapsY(state)) y = wrapUnits(y, level.height * TILE_PX);
      if (!wrapsY(state) && whollyOutside(x, y, def.size, level)) {
        state.nextIndex += 1;
        continue;
      }
    }
    state.entities.push({
      index: state.nextIndex,
      def: request.def,
      x,
      y,
      vx: request.vx,
      vy: request.vy,
      hp: def.health,
      dir: request.dir,
      age: 0,
      owner: request.owner,
    });
    state.nextIndex += 1;
  }
}
