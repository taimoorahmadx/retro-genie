// The rule phase of one frame: triggers, conditions, the action queue, and the win and lose goals.
// Triggers and conditions read a snapshot of the state at the start of the phase, so an action's
// effect is first seen in the next frame and rule order never changes which rules fire. Entity
// triggers and actions (touch, area, entity_destroyed, spawn, destroy, set_velocity, teleport) are
// added by task 5.4. play_sound is added by task 5.5.
// Spec: game-schema-and-template-system, task 5.2. Requirements 8.2, 8.3, 8.4, 8.6, 8.7, 8.8,
// 8.11, 8.12, 11.1, 11.6, 11.7.
import { BUTTON, type ButtonName, fxFloor } from "@retrogenie/console";
import { ABILITIES, ENTITY_KINDS, type ValidRecipe } from "@retrogenie/schema";
import { cloneState, type GameState } from "./state";

type Rule = ValidRecipe["rules"][number];
type Action = Rule["actions"][number];
type Goal = ValidRecipe["winGoals"][number] | ValidRecipe["loseGoals"][number];

// The schema's healthMax (SCHEMA_LIMITS). The schema index does not export SCHEMA_LIMITS, so the
// value is repeated here. Changing it is a spec change.
const HEALTH_MAX = 99;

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
  fillTo(memory.touchPrev, def.rules.length, 0);
  fillTo(memory.areaPrev, def.rules.length, 0);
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
      // Only the player is supported until entities arrive in 5.4. The edge is kept in memory,
      // so the event comes one frame after the health action that zeroed it.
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
      // touch, area_entered, and entity_destroyed need collisions (task 5.4).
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

function applyAction(next: GameState, action: Action, pending: { level: number }): void {
  switch (action.type) {
    case "add_counter": {
      const counter = counterIndex(next, action.counter);
      if (counter < 0) return;
      const max = next.def.counterMax[counter] ?? 0;
      next.counters[counter] = clamp((next.counters[counter] ?? 0) + action.amount, 0, max);
      return;
    }
    case "set_counter": {
      const counter = counterIndex(next, action.counter);
      if (counter < 0) return;
      next.counters[counter] = clamp(action.value, 0, next.def.counterMax[counter] ?? 0);
      return;
    }
    case "change_health":
      // Entity targets need entities (task 5.4), so only the player is changed here.
      if (action.target.ref !== "player") return;
      next.playerHealth = clamp(next.playerHealth + action.amount, 0, HEALTH_MAX);
      return;
    case "set_flag": {
      const flag = next.def.flagNames.indexOf(action.flag);
      if (flag >= 0) next.flags[flag] = action.value ? 1 : 0;
      return;
    }
    case "show_text":
      next.hudText = action.text;
      return;
    case "change_level":
      // Only the first change_level of a frame applies; later ones are ignored.
      if (pending.level < 0) {
        const level = levelIndexOf(next, action.level);
        if (level >= 0) pending.level = level;
      }
      return;
    case "set_gravity":
      next.gravity = action.gravity;
      return;
    case "toggle_ability": {
      const bit = 1 << ABILITIES.indexOf(action.ability);
      if (bit === 0) return;
      next.abilityMask = action.on ? next.abilityMask | bit : next.abilityMask & ~bit;
      return;
    }
    case "screen_shake":
      next.shake = action.frames;
      return;
    case "win":
      if (next.outcome === OUTCOME_NONE) next.outcome = OUTCOME_WIN;
      return;
    case "lose":
      if (next.outcome === OUTCOME_NONE) next.outcome = OUTCOME_LOSE;
      return;
    default:
      // spawn, destroy, set_velocity, and teleport need entities (task 5.4). play_sound is task 5.5.
      return;
  }
}

// Runs the rule phase for one frame and returns the index of the level to enter, or -1. Every
// trigger and condition reads `snap`, a copy taken before any action runs.
export function runRules(next: GameState): number {
  ensureMemory(next);
  updateSeenKinds(next);
  const snap = cloneState(next);
  const queue: Action[] = [];
  snap.def.rules.forEach((rule, index) => {
    if (!triggerFires(index, rule, snap, next)) return;
    next.ruleFires[index] = (next.ruleFires[index] ?? 0) + 1;
    if (conditionHolds(rule, snap)) queue.push(...rule.actions);
  });
  const pending = { level: -1 };
  for (const action of queue) applyAction(next, action, pending);
  return pending.level;
}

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

// Starts a level: the player goes to its start, the entities of the old level are cleared, and
// the per-level memory is rearmed. Counters, flags, inventory, health, abilities, and gravity stay.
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
  state.memory.armed.fill(1);
  state.memory.seenKind.fill(0);
  state.memory.touchPrev.fill(0);
  state.memory.areaPrev.fill(0);
}
