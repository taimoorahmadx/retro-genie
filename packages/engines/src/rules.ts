// The rule phase of one frame, and the entity parts of the frame that the rules and the spawner
// tick touch: the built-in role reactions (before the recipe rules), the touch, area_entered, and
// entity_destroyed triggers, the entity actions (spawn, destroy, set_velocity, teleport), and the
// spawner tick (phase 4). Triggers and conditions read a snapshot of the state taken at the start
// of the phase, so an action's effect is first seen in the next frame and rule order never changes
// which rules fire. play_sound queues a console command, which stepGame plays (task 5.5).
// Spec: game-schema-and-template-system, tasks 5.2 and 5.4. Requirements 8.2 to 8.12, 10.8, 10.9,
// 11.1, 11.2, 11.6, 11.7.
import { BUTTON, type ButtonName, fxFloor, rngInt } from "@retrogenie/console";
import { ABILITIES, ENTITY_KINDS, type ValidRecipe } from "@retrogenie/schema";
import { type Pair, PLAYER, pairKey, wrapsY } from "./collide";
import type { CompiledEntityDef } from "./compile";
import {
  cloneState,
  EVENT_REMOVED,
  type GameEvent,
  type GameState,
  placeEntities,
  type SpawnRequest,
} from "./state";

type Rule = ValidRecipe["rules"][number];
type Action = Rule["actions"][number];
type Goal = ValidRecipe["winGoals"][number] | ValidRecipe["loseGoals"][number];
type Match = Extract<Rule["trigger"], { type: "touch" }>["a"];
type Selector = Extract<Action, { type: "destroy" }>["target"];

// The schema's healthMax and inventorySlots (SCHEMA_LIMITS and LIMITS). The schema index does not
// export them, so the values are repeated here. Changing one is a spec change.
const HEALTH_MAX = 99;
const INVENTORY_SLOTS = 8;
// Frames of invulnerability after a hazard hits the player (engine version 1).
const HURT_FRAMES = 60;
// Tile and fixed-point sizes: 8 pixels per tile, 256 units per pixel.
const TILE_UNITS = 8 * 256;

const OUTCOME_NONE = 0;
const OUTCOME_WIN = 1;
const OUTCOME_LOSE = 2;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function fillTo(list: number[], length: number, value: number): void {
  while (list.length < length) list.push(value);
}

function counterIndex(state: GameState, id: string): number {
  return state.def.counterIds.indexOf(id);
}

function levelIndexOf(state: GameState, id: string): number {
  return state.def.levelIds.indexOf(id);
}

// Sizes the memory arrays to this recipe, filling new slots with their starting values. Called at
// the start of the rule phase, so every array is full-length before any trigger reads it.
function ensureMemory(state: GameState): void {
  const { memory, def } = state;
  fillTo(memory.armed, def.rules.length, 1);
  fillTo(memory.hpPositive, def.rules.length, 1);
  fillTo(memory.areaPrev, def.rules.length, 0);
  while (memory.touchPrev.length < def.rules.length) memory.touchPrev.push([]);
  fillTo(memory.seenKind, ENTITY_KINDS.length, 0);
}

// A kind that has a live entity in this level counts as seen. Once seen, it stays seen until the
// level changes, so all_collected and collect_all know the level ever had one.
function updateSeenKinds(state: GameState): void {
  for (const entity of state.entities) {
    const kind = ENTITY_KINDS.indexOf(
      state.def.entityKinds[entity.def] as (typeof ENTITY_KINDS)[number],
    );
    if (kind >= 0) state.memory.seenKind[kind] = 1;
  }
}

function hasLiveKind(state: GameState, kind: string): boolean {
  return state.entities.some((entity) => state.def.entityKinds[entity.def] === kind);
}

// Fires once per level, and only while the rule is armed. A trigger that fires disarms itself
// and records the change in `next`, so the snapshot stays unchanged.
function isArmed(snap: GameState, index: number): boolean {
  return snap.memory.armed[index] !== 0;
}

// The triggers that fire at most once (or on a level value) and never name an entity.
function triggerFires(index: number, rule: Rule, snap: GameState, next: GameState): boolean {
  const { trigger } = rule;
  switch (trigger.type) {
    case "game_start":
      if (snap.levelFrame !== 1 || !isArmed(snap, index)) return false;
      next.memory.armed[index] = 0;
      return true;
    case "button_pressed": {
      const bit = BUTTON[trigger.button as ButtonName];
      if (bit === undefined) return false;
      return (snap.buttons & ~snap.prevButtons & bit) !== 0;
    }
    case "timer":
      return trigger.repeat
        ? snap.levelFrame % trigger.frames === 0
        : snap.levelFrame === trigger.frames;
    case "counter_reached": {
      const counter = counterIndex(snap, trigger.counter);
      if (counter < 0 || !isArmed(snap, index)) return false;
      if ((snap.counters[counter] ?? 0) < trigger.value) return false;
      next.memory.armed[index] = 0;
      return true;
    }
    case "health_zero": {
      // Only the player is supported. The edge is kept in memory, so the event comes one frame
      // after the health action that zeroed it.
      if (trigger.who.match !== "player") return false;
      const wasPositive = snap.memory.hpPositive[index] !== 0;
      const isPositive = snap.playerHealth > 0;
      next.memory.hpPositive[index] = isPositive ? 1 : 0;
      return wasPositive && !isPositive;
    }
    case "all_collected": {
      const kind = ENTITY_KINDS.indexOf(trigger.kind as (typeof ENTITY_KINDS)[number]);
      if (kind < 0 || !isArmed(snap, index) || snap.memory.seenKind[kind] !== 1) return false;
      if (hasLiveKind(snap, trigger.kind)) return false;
      next.memory.armed[index] = 0;
      return true;
    }
    default:
      return false;
  }
}

function conditionHolds(rule: Rule, snap: GameState): boolean {
  const { condition } = rule;
  if (condition === null) return true;
  if (condition.type === "flag_is") {
    const flag = snap.def.flagNames.indexOf(condition.flag);
    const isOn = flag >= 0 && snap.flags[flag] === 1;
    return isOn === condition.value;
  }
  const item = snap.def.entityDefIds.indexOf(condition.item);
  return item >= 0 && snap.inventory.includes(item);
}

// A thing in a pair: the player (id PLAYER) or an entity with its definition index.
interface Part {
  readonly id: number;
  readonly def: number;
}

function partOf(state: GameState, id: number): Part {
  if (id === PLAYER) return { id, def: -1 };
  const entity = state.entities.find((candidate) => candidate.index === id);
  return { id, def: entity?.def ?? -1 };
}

function matchesPart(state: GameState, match: Match, part: Part): boolean {
  if (match.match === "player") return part.id === PLAYER;
  if (part.id === PLAYER || part.def < 0) return false;
  if (match.match === "kind") return state.def.entityKinds[part.def] === match.kind;
  return state.def.entityDefIds[part.def] === match.def;
}

// The event entity of a touch between two things, or undefined when the pair does not match the
// rule in either order. It is the entity that matched side b; a player on side b means the other
// thing is the event entity.
function touchEvent(
  state: GameState,
  trigger: Extract<Rule["trigger"], { type: "touch" }>,
  pair: Pair,
): number | undefined {
  const p = partOf(state, pair.a);
  const q = partOf(state, pair.b);
  if (matchesPart(state, trigger.a, p) && matchesPart(state, trigger.b, q)) {
    return q.id === PLAYER ? p.id : q.id;
  }
  if (matchesPart(state, trigger.a, q) && matchesPart(state, trigger.b, p)) {
    return p.id === PLAYER ? q.id : p.id;
  }
  return undefined;
}

// Every firing of one rule this frame, as the event entity it fired for (-1 for none). Most
// triggers fire at most once. touch and entity_destroyed fire once per matching pair or removal.
function triggerFirings(
  index: number,
  rule: Rule,
  snap: GameState,
  next: GameState,
  pairs: readonly Pair[],
  carried: readonly GameEvent[],
): number[] {
  const { trigger } = rule;
  switch (trigger.type) {
    case "touch": {
      // A pair fires only when it was not touching last frame, so each overlap fires once.
      const previous = snap.memory.touchPrev[index] ?? [];
      const keys: number[] = [];
      const fires: number[] = [];
      for (const pair of pairs) {
        const event = touchEvent(snap, trigger, pair);
        if (event === undefined) continue;
        const key = pairKey(pair.a, pair.b);
        keys.push(key);
        if (!previous.includes(key)) fires.push(event);
      }
      next.memory.touchPrev[index] = keys;
      return fires;
    }
    case "area_entered": {
      const level = snap.def.levels[snap.levelIndex];
      const area = level?.areas.find((candidate) => candidate.id === trigger.area);
      const inside = area !== undefined && playerInside(snap, area);
      next.memory.areaPrev[index] = inside ? 1 : 0;
      const wasInside = snap.memory.areaPrev[index] === 1;
      return inside && !wasInside ? [-1] : [];
    }
    case "entity_destroyed":
      return carried
        .filter(
          (event) =>
            event.kind === EVENT_REMOVED &&
            matchesPart(snap, trigger.who, { id: event.b, def: event.a }),
        )
        .map((event) => event.b);
    default:
      return triggerFires(index, rule, snap, next) ? [-1] : [];
  }
}

// Runs the rule phase for one frame. `pairs` are this frame's touching pairs and `carried` are the
// removals recorded last frame. Returns the index of the level to enter, or -1.
export function runRules(
  next: GameState,
  carried: readonly GameEvent[],
  pairs: readonly Pair[],
): number {
  ensureMemory(next);
  updateSeenKinds(next);
  const snap = cloneState(next);
  applyRoleReactions(next, pairs);
  const queue: { action: Action; event: number }[] = [];
  snap.def.rules.forEach((rule, index) => {
    for (const event of triggerFirings(index, rule, snap, next, pairs, carried)) {
      next.ruleFires[index] = (next.ruleFires[index] ?? 0) + 1;
      if (conditionHolds(rule, snap)) {
        for (const action of rule.actions) queue.push({ action, event });
      }
    }
  });
  const pending = { level: -1 };
  for (const item of queue) applyAction(next, item.action, item.event, pending);
  return pending.level;
}

// ----- built-in role reactions (phase 6, before the recipe rules) -----

function findEntity(state: GameState, index: number) {
  return state.entities.find((entity) => entity.index === index);
}

// A teleported entity that lands wholly outside a non-wrapping level is removed this frame, the
// same rule spawns follow. Without it the frame would end with an entity outside the level.
function teleportLandsOutside(state: GameState, def: number, tx: number, ty: number): boolean {
  const level = state.def.levels[state.levelIndex];
  const size = state.def.entityDefs[def]?.size;
  if (!level || size === undefined) return false;
  const px = tx * 8;
  const py = ty * 8;
  const outX = !state.def.wrap && (px >= level.width * 8 || px + size <= 0);
  const outY = !wrapsY(state) && (py >= level.height * 8 || py + size <= 0);
  return outX || outY;
}
function queueDestroy(state: GameState, index: number): void {
  if (!state.destroyQueue.includes(index)) state.destroyQueue.push(index);
}

// A hazard hurts the player once per hurt window. The window is set on a hit and counts down.
function hurtPlayer(state: GameState, def: CompiledEntityDef): void {
  if (state.hurtFrames !== 0) return;
  state.playerHealth = clamp(state.playerHealth - def.damage, 0, HEALTH_MAX);
  state.hurtFrames = HURT_FRAMES;
}

// A coin pays its reward to its counter. Any other collectible goes to the inventory when there
// is room; otherwise it stays in the level.
function pickUp(state: GameState, index: number, def: CompiledEntityDef, defIndex: number): void {
  if (def.reward !== null) {
    const counter = def.reward.counter;
    if (counter >= 0) {
      const max = state.def.counterMax[counter] ?? 0;
      state.counters[counter] = clamp((state.counters[counter] ?? 0) + def.reward.amount, 0, max);
    }
    queueDestroy(state, index);
  } else if (state.inventory.length < INVENTORY_SLOTS) {
    state.inventory.push(defIndex);
    queueDestroy(state, index);
  }
}

// Applies the reactions for this frame's overlaps, in pair order. Contact with a solid entity does
// nothing by itself; only recipe rules react to it.
function applyRoleReactions(state: GameState, pairs: readonly Pair[]): void {
  for (const pair of pairs) {
    if (pair.contact) continue;
    if (pair.a === PLAYER || pair.b === PLAYER) {
      const id = pair.a === PLAYER ? pair.b : pair.a;
      const entity = findEntity(state, id);
      if (!entity || state.destroyQueue.includes(id)) continue;
      const def = state.def.entityDefs[entity.def];
      if (!def) continue;
      if (entity.owner === 2) {
        // An enemy shot hurts as a hazard, then disappears.
        hurtPlayer(state, def);
        queueDestroy(state, id);
      } else if (def.role === "hazard") {
        hurtPlayer(state, def);
      } else if (def.role === "collectible") {
        pickUp(state, id, def, entity.def);
      }
      continue;
    }
    const first = findEntity(state, pair.a);
    const second = findEntity(state, pair.b);
    if (!first || !second) continue;
    if (state.destroyQueue.includes(first.index) || state.destroyQueue.includes(second.index)) {
      continue;
    }
    const firstDef = state.def.entityDefs[first.def];
    const secondDef = state.def.entityDefs[second.def];
    if (!firstDef || !secondDef) continue;
    // A player shot against a hazard: the shot is used up and the hazard loses 1 health.
    let shot: typeof first | undefined;
    let target: typeof first | undefined;
    if (first.owner === 1 && secondDef.role === "hazard") {
      shot = first;
      target = second;
    } else if (second.owner === 1 && firstDef.role === "hazard") {
      shot = second;
      target = first;
    }
    if (!shot || !target) continue;
    queueDestroy(state, shot.index);
    target.hp -= 1;
    if (target.hp <= 0) queueDestroy(state, target.index);
  }
}

// ----- spawner tick (phase 4) -----

// A random whole-tile offset from 0 to spreadX, drawn from the PRNG only when spreadX is above 0.
function drawOffset(state: GameState, spreadX: number): number {
  if (spreadX <= 0) return 0;
  const [value, next] = rngInt(state.rng, spreadX + 1);
  state.rng = next;
  return value;
}

// Queues a spawn for each spawner whose timer fires and whose definition has room under maxAlive.
export function tickSpawners(state: GameState): void {
  const level = state.def.levels[state.levelIndex];
  if (!level) return;
  for (const spawner of level.spawners) {
    if (spawner.def < 0) continue;
    if (state.levelFrame < spawner.startFrames) continue;
    if ((state.levelFrame - spawner.startFrames) % spawner.everyFrames !== 0) continue;
    const alive =
      state.entities.filter((entity) => entity.def === spawner.def).length +
      state.spawnQueue.filter((request) => request.def === spawner.def).length;
    if (alive >= spawner.maxAlive) continue;
    const offset = drawOffset(state, spawner.spreadX);
    state.spawnQueue.push({
      def: spawner.def,
      x: (spawner.x + offset) * TILE_UNITS,
      y: spawner.y * TILE_UNITS,
      vx: 0,
      vy: 0,
      owner: 0,
      dir: 1,
    });
  }
}

// ----- entity actions -----

// The entity spawn indices a selector names. The player is not an entity, so it gives none.
function entityTargets(state: GameState, selector: Selector, event: number): number[] {
  switch (selector.ref) {
    case "player":
      return [];
    case "event_entity":
      return event >= 0 && findEntity(state, event) ? [event] : [];
    case "def": {
      const index = state.def.entityDefIds.indexOf(selector.def);
      if (index < 0) return [];
      return state.entities.filter((entity) => entity.def === index).map((entity) => entity.index);
    }
  }
}

function applyAction(
  state: GameState,
  action: Action,
  event: number,
  pending: { level: number },
): void {
  switch (action.type) {
    case "add_counter": {
      const counter = counterIndex(state, action.counter);
      if (counter < 0) return;
      const max = state.def.counterMax[counter] ?? 0;
      state.counters[counter] = clamp((state.counters[counter] ?? 0) + action.amount, 0, max);
      return;
    }
    case "set_counter": {
      const counter = counterIndex(state, action.counter);
      if (counter < 0) return;
      state.counters[counter] = clamp(action.value, 0, state.def.counterMax[counter] ?? 0);
      return;
    }
    case "change_health":
      // Entity health is not changed by this action yet; only the player is.
      if (action.target.ref !== "player") return;
      state.playerHealth = clamp(state.playerHealth + action.amount, 0, HEALTH_MAX);
      return;
    case "spawn": {
      const index = state.def.entityDefIds.indexOf(action.def);
      if (index < 0) return;
      const offset = drawOffset(state, action.spreadX);
      const request: SpawnRequest = {
        def: index,
        x: (action.x + offset) * TILE_UNITS,
        y: action.y * TILE_UNITS,
        vx: 0,
        vy: 0,
        owner: 0,
        dir: 1,
      };
      state.spawnQueue.push(request);
      return;
    }
    case "destroy":
      for (const id of entityTargets(state, action.target, event)) queueDestroy(state, id);
      return;
    case "set_velocity":
      if (action.target.ref === "player") {
        state.player.vx = action.vx;
        state.player.vy = action.vy;
        return;
      }
      for (const id of entityTargets(state, action.target, event)) {
        const entity = findEntity(state, id);
        if (!entity) continue;
        entity.vx = action.vx;
        entity.vy = action.vy;
      }
      return;
    case "teleport":
      if (action.target.ref === "player") {
        state.player.x = action.x * TILE_UNITS;
        state.player.y = action.y * TILE_UNITS;
        return;
      }
      for (const id of entityTargets(state, action.target, event)) {
        const entity = findEntity(state, id);
        if (!entity) continue;
        entity.x = action.x * TILE_UNITS;
        entity.y = action.y * TILE_UNITS;
        if (teleportLandsOutside(state, entity.def, action.x, action.y)) {
          queueDestroy(state, entity.index);
        }
      }
      return;
    case "show_text":
      state.hudText = action.text;
      return;
    case "set_flag": {
      const flag = state.def.flagNames.indexOf(action.flag);
      if (flag >= 0) state.flags[flag] = action.value ? 1 : 0;
      return;
    }
    case "change_level":
      // Only the first change_level of a frame applies; later ones are ignored.
      if (pending.level < 0) {
        const level = levelIndexOf(state, action.level);
        if (level >= 0) pending.level = level;
      }
      return;
    case "set_gravity":
      state.gravity = action.gravity;
      return;
    case "toggle_ability": {
      const bit = 1 << ABILITIES.indexOf(action.ability);
      if (bit === 0) return;
      state.abilityMask = action.on ? state.abilityMask | bit : state.abilityMask & ~bit;
      return;
    }
    case "screen_shake":
      state.shake = action.frames;
      return;
    case "win":
      if (state.outcome === OUTCOME_NONE) state.outcome = OUTCOME_WIN;
      return;
    case "lose":
      if (state.outcome === OUTCOME_NONE) state.outcome = OUTCOME_LOSE;
      return;
    case "play_sound": {
      // A slot with no command (its asset is missing from the bank) plays nothing.
      const slot = state.def.audioSlots.find((candidate) => candidate.id === action.slot);
      if (slot?.command) state.audioQueue.push({ ...slot.command });
      return;
    }
    default:
      return;
  }
}

// ----- goals -----

function playerInside(state: GameState, area: { x: number; y: number; w: number; h: number }) {
  const px = fxFloor(state.player.x);
  const py = fxFloor(state.player.y);
  const size = state.def.playerSize;
  const left = area.x * 8;
  const top = area.y * 8;
  return px < left + area.w * 8 && px + size > left && py < top + area.h * 8 && py + size > top;
}

function goalMet(goal: Goal, state: GameState): boolean {
  switch (goal.type) {
    case "collect_all": {
      const kind = ENTITY_KINDS.indexOf(goal.kind as (typeof ENTITY_KINDS)[number]);
      return kind >= 0 && state.memory.seenKind[kind] === 1 && !hasLiveKind(state, goal.kind);
    }
    case "reach_exit": {
      const level = state.def.levels[state.levelIndex];
      const area = level?.areas.find((candidate) => candidate.id === goal.area);
      return area !== undefined && playerInside(state, area);
    }
    case "survive":
    case "timer_out":
      return state.levelFrame >= goal.frames;
    case "reach_counter": {
      const counter = counterIndex(state, goal.counter);
      return counter >= 0 && (state.counters[counter] ?? 0) >= goal.value;
    }
    case "health_zero":
      return state.playerHealth <= 0;
    default:
      return false;
  }
}

// Win goals are checked before lose goals, in recipe order. An outcome already set by a win or
// lose action in this frame stays, so the goals are skipped.
export function checkGoals(state: GameState): void {
  if (state.outcome !== OUTCOME_NONE) return;
  for (const goal of state.def.winGoals) {
    if (goalMet(goal, state)) {
      state.outcome = OUTCOME_WIN;
      return;
    }
  }
  for (const goal of state.def.loseGoals) {
    if (goalMet(goal, state)) {
      state.outcome = OUTCOME_LOSE;
      return;
    }
  }
}

// Starts a level: the player goes to its start, the entities and queues of the old level are
// cleared, and the per-level memory is rearmed. Counters, flags, inventory, health, abilities, and
// gravity stay.
export function enterLevel(state: GameState, index: number): void {
  const level = state.def.levels[index];
  if (level === undefined) return;
  state.levelIndex = index;
  state.levelFrame = 0;
  state.player.x = level.startX;
  state.player.y = level.startY;
  state.player.vx = 0;
  state.player.vy = 0;
  state.entities = [];
  state.spawnQueue = [];
  state.destroyQueue = [];
  state.memory.armed.fill(1);
  state.memory.seenKind.fill(0);
  state.memory.touchPrev = state.def.rules.map(() => []);
  state.memory.areaPrev.fill(0);
  placeEntities(state);
}
