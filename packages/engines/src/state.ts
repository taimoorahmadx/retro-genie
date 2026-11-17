// Game state as plain data, created from a validated recipe and hashed in a fixed field order.
// Spec: game-schema-and-template-system, task 5.1 (design "Game state" and "Audio and hash").
// Requirements 7.3, 7.4, 7.7.
import {
  type AudioCommand,
  type AudioState,
  hashWords,
  initialAudioState,
  textToGlyphs,
} from "@retrogenie/console";
import { ABILITIES, ENTITY_KINDS, type ValidRecipe } from "@retrogenie/schema";
import { type CompiledGame, compileRecipe } from "./compile";

// Bump when the hashed field list changes. Internal: the public API never exports it.
const HASH_VERSION = 1;

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  airJumpUsed: number;
  facing: 1 | -1;
  dashLeft: number;
  dashCooldown: number;
  shotCooldown: number;
}

export interface Entity {
  index: number;
  def: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  dir: 1 | -1;
  age: number;
  owner: 0 | 1 | 2;
}

// Per-rule memory for rising edges and once-per-level triggers. touchPrev holds, per rule, the
// pair keys (see collide.ts pairKey) that were already touching last frame, because one touch
// rule can match several pairs at once.
export interface TriggerMemory {
  armed: number[];
  touchPrev: number[][];
  areaPrev: number[];
  hpPositive: number[];
  seenKind: number[];
}

// Event kind for an entity that was removed. `a` is its definition index and `b` its spawn index.
export const EVENT_REMOVED = 1;

// Removals that the rules see on the next frame (entity_destroyed).
export interface GameEvent {
  kind: number;
  a: number;
  b: number;
}

// An entity waiting for the spawn queue (phase 7). Created by spawners, spawn actions, the
// player's shot, and shoot behaviors. The queue is empty between steps and is not hashed.
export interface SpawnRequest {
  def: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: 0 | 1 | 2;
  dir: 1 | -1;
}

export interface GameState {
  readonly def: CompiledGame;
  frame: number;
  levelIndex: number;
  levelFrame: number;
  // u32 PRNG state, the only source of randomness in the simulation.
  rng: number;
  prevButtons: number;
  buttons: number;
  // One entry per recipe counter, in recipe order. The first is the score.
  counters: number[];
  playerHealth: number;
  hurtFrames: number;
  // Bit i is set when ABILITIES[i] is on.
  abilityMask: number;
  // World gravity, fixed-point.
  gravity: number;
  player: Body;
  // Ascending spawn index.
  entities: Entity[];
  nextIndex: number;
  inventory: number[];
  // One byte per flag name in def.flagNames.
  flags: Uint8Array;
  // 0 none, 1 win, 2 lose.
  outcome: 0 | 1 | 2;
  // One count per recipe rule, in recipe order. Diagnostic only, but hashed.
  ruleFires: number[];
  memory: TriggerMemory;
  events: GameEvent[];
  // Transient: filled during a step and emptied by phase 7. Not hashed.
  spawnQueue: SpawnRequest[];
  // Spawn indices of entities to remove in phase 7, in the order they were queued.
  destroyQueue: number[];
  hudText: string;
  shake: number;
  // Output only: audio state and queued commands are left out of the hash.
  audio: AudioState;
  audioQueue: AudioCommand[];
}

// Reduces the seed to u32 with `>>> 0`, so NaN and Infinity become 0 and -1 becomes 4294967295.
// Creates the entities the current level places, in recipe order. A level holds at most 64
// placements, which is also the live entity limit, so no cap is needed here.
export function placeEntities(state: GameState): void {
  const level = state.def.levels[state.levelIndex];
  if (!level) return;
  for (const placement of level.placements) {
    const def = state.def.entityDefs[placement.def];
    // A placement whose definition cannot be found is skipped. The validator rejects it first.
    if (!def) continue;
    state.entities.push({
      index: state.nextIndex,
      def: placement.def,
      x: placement.x,
      y: placement.y,
      vx: 0,
      vy: 0,
      hp: def.health,
      dir: 1,
      age: 0,
      owner: 0,
    });
    state.nextIndex += 1;
  }
}
export function createGame(recipe: ValidRecipe, seed: number): GameState {
  const def = compileRecipe(recipe);
  let abilityMask = 0;
  recipe.player.abilities.forEach((ability) => {
    abilityMask |= 1 << ABILITIES.indexOf(ability);
  });
  const start = def.levels[0];
  const inventory = def.startingItems
    .map((id) => def.entityDefIds.indexOf(id))
    .filter((index) => index >= 0);
  // Sized to the recipe up front, so a frame with no rule firing leaves the memory unchanged.
  // Armed rules and health edges start at 1, as the rule interpreter expects.
  const memory: TriggerMemory = {
    armed: recipe.rules.map(() => 1),
    touchPrev: recipe.rules.map(() => []),
    areaPrev: recipe.rules.map(() => 0),
    hpPositive: recipe.rules.map(() => 1),
    seenKind: ENTITY_KINDS.map(() => 0),
  };
  const state: GameState = {
    def,
    frame: 0,
    levelIndex: 0,
    levelFrame: 0,
    rng: seed >>> 0,
    prevButtons: 0,
    buttons: 0,
    counters: recipe.counters.map((counter) => counter.start),
    playerHealth: recipe.player.health,
    hurtFrames: 0,
    abilityMask,
    gravity: recipe.world.gravity,
    player: {
      x: start?.startX ?? 0,
      y: start?.startY ?? 0,
      vx: 0,
      vy: 0,
      airJumpUsed: 0,
      facing: 1,
      dashLeft: 0,
      dashCooldown: 0,
      shotCooldown: 0,
    },
    entities: [],
    nextIndex: 0,
    inventory,
    flags: new Uint8Array(def.flagNames.length),
    outcome: 0,
    ruleFires: recipe.rules.map(() => 0),
    memory,
    events: [],
    spawnQueue: [],
    destroyQueue: [],
    hudText: "",
    shake: 0,
    audio: initialAudioState(),
    audioQueue: [],
  };
  placeEntities(state);
  return state;
}

// Copies every dynamic part of a state, so the copy can change without touching the original.
// The compiled game is shared by reference, and the audio state is replaced, never edited.
export function cloneState(state: GameState): GameState {
  return {
    ...state,
    counters: state.counters.slice(),
    player: { ...state.player },
    entities: state.entities.map((entity) => ({ ...entity })),
    inventory: state.inventory.slice(),
    flags: state.flags.slice(),
    ruleFires: state.ruleFires.slice(),
    memory: {
      armed: state.memory.armed.slice(),
      touchPrev: state.memory.touchPrev.map((keys) => keys.slice()),
      areaPrev: state.memory.areaPrev.slice(),
      hpPositive: state.memory.hpPositive.slice(),
      seenKind: state.memory.seenKind.slice(),
    },
    events: state.events.map((event) => ({ ...event })),
    spawnQueue: state.spawnQueue.map((request) => ({ ...request })),
    destroyQueue: state.destroyQueue.slice(),
    audioQueue: state.audioQueue.slice(),
  };
}

export function hashGameState(state: GameState): number {
  const words: number[] = [];
  const put = (value: number): void => {
    words.push(value);
  };
  const putList = (values: ArrayLike<number>): void => {
    put(values.length);
    for (let i = 0; i < values.length; i++) put(values[i] ?? 0);
  };

  put(HASH_VERSION);
  put(state.def.engineVersion);
  put(state.def.defHash);
  put(state.frame);
  put(state.levelIndex);
  put(state.levelFrame);
  put(state.rng);
  put(state.prevButtons);
  put(state.buttons);
  putList(state.counters);
  put(state.playerHealth);
  put(state.hurtFrames);
  put(state.abilityMask);
  put(state.gravity);
  put(state.outcome);
  put(state.shake);
  putList(textToGlyphs(state.hudText));

  const { player } = state;
  put(player.x);
  put(player.y);
  put(player.vx);
  put(player.vy);
  put(player.airJumpUsed);
  put(player.facing);
  put(player.dashLeft);
  put(player.dashCooldown);
  put(player.shotCooldown);

  put(state.entities.length);
  for (const entity of state.entities) {
    put(entity.index);
    put(entity.def);
    put(entity.x);
    put(entity.y);
    put(entity.vx);
    put(entity.vy);
    put(entity.hp);
    put(entity.dir);
    put(entity.age);
    put(entity.owner);
  }
  put(state.nextIndex);
  putList(state.inventory);
  putList(state.flags);
  putList(state.ruleFires);

  const { memory } = state;
  putList(memory.armed);
  put(memory.touchPrev.length);
  for (const keys of memory.touchPrev) putList(keys);
  putList(memory.areaPrev);
  putList(memory.hpPositive);
  putList(memory.seenKind);

  put(state.events.length);
  for (const event of state.events) {
    put(event.kind);
    put(event.a);
    put(event.b);
  }

  return hashWords(words);
}
