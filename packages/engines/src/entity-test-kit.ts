// Shared fixture for the entity tests of task 5.4: a hand-built recipe with a configurable level,
// entity definitions, rules, and spawners, plus helpers that place entities straight into a state.
// It is test support only and holds no assertions. The engine trusts the ValidRecipe brand, so the
// recipe is cast. Every field follows the schema.
// Spec: game-schema-and-template-system, task 5.4.
import { BUTTON, type ButtonName } from "@retrogenie/console";
import { PALETTE_IDS, type ValidRecipe } from "@retrogenie/schema";
import { createGame, type Entity, type GameState } from "./state";
import { stepGame } from "./step";

// Fixed point: 256 units are 1 pixel, and a tile is 8 pixels.
export const PX = 256;
export const WIDTH = 16;
export const HEIGHT = 24;
export const WIDTH_PX = WIDTH * 8;
export const HEIGHT_PX = HEIGHT * 8;
// First floor row. An 8 pixel box standing on it has its top at pixel 152.
export const FLOOR_ROW = 20;

const tileRows = (shade: string): string[] => Array.from({ length: 8 }, () => shade.repeat(8));

// ----- recipe pieces -----
export function def(
  id: string,
  kind: string,
  role: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    kind,
    role,
    size: 8,
    artSlot: "blob_art",
    gravity: false,
    health: 1,
    damage: 0,
    reward: null,
    behaviors: [],
    ...extra,
  };
}

export const rule = (
  id: string,
  trigger: Record<string, unknown>,
  actions: Record<string, unknown>[],
  condition: Record<string, unknown> | null = null,
) => ({ id, trigger, condition, actions });

export const addCounter = (counter: string, amount: number) => ({
  type: "add_counter",
  counter,
  amount,
});
export const setCounter = (counter: string, value: number) => ({
  type: "set_counter",
  counter,
  value,
});
export const gameStart = { type: "game_start" } as const;
export const pressed = (button: string) => ({ type: "button_pressed", button });
export const touch = (a: Record<string, unknown>, b: Record<string, unknown>) => ({
  type: "touch",
  a,
  b,
});
export const destroyed = (who: Record<string, unknown>) => ({ type: "entity_destroyed", who });
export const areaEntered = (area: string) => ({ type: "area_entered", area });

export const matchPlayer = { match: "player" } as const;
export const matchKind = (kind: string) => ({ match: "kind", kind });
export const matchDef = (defId: string) => ({ match: "def", def: defId });
export const selPlayer = { ref: "player" } as const;
export const selEvent = { ref: "event_entity" } as const;
export const selDef = (defId: string) => ({ ref: "def", def: defId });

// Tile cells as [column, row] pairs.
export const column = (col: number, fromRow: number, toRow: number): [number, number][] =>
  Array.from({ length: toRow - fromRow + 1 }, (_, i) => [col, fromRow + i] as [number, number]);
export const row = (r: number, fromCol: number, toCol: number): [number, number][] =>
  Array.from({ length: toCol - fromCol + 1 }, (_, i) => [fromCol + i, r] as [number, number]);
// Rows FLOOR_ROW to the bottom, over the whole width.
export const thickFloor = (): [number, number][] =>
  Array.from({ length: HEIGHT - FLOOR_ROW }, (_, i) => row(FLOOR_ROW + i, 0, WIDTH - 1)).flat();

export interface Options {
  defs?: Record<string, unknown>[];
  rules?: unknown[];
  gravity?: number;
  wrap?: boolean;
  solid?: [number, number][];
  areas?: { id: string; x: number; y: number; w: number; h: number }[];
  spawners?: Record<string, unknown>[];
  startingItems?: string[];
  health?: number;
  control?: "platform" | "auto_run" | "flap" | "four_way";
  walkSpeed?: number;
  start?: { x: number; y: number };
  counterScoreMax?: number;
  counterAuxMax?: number;
}

export function build(options: Options = {}): ValidRecipe {
  const solid = new Set((options.solid ?? []).map(([col, r]) => `${col},${r}`));
  const rows = Array.from({ length: HEIGHT }, (_, r) =>
    Array.from({ length: WIDTH }, (_, col) => (solid.has(`${col},${r}`) ? "#" : ".")).join(""),
  );
  const raw = {
    schemaVersion: 1,
    engine: "arcade",
    engineVersion: 1,
    templateId: "test-recipe",
    title: "ENTITY TEST",
    world: { gravity: options.gravity ?? 0, wrap: options.wrap ?? false },
    player: {
      control: options.control ?? "four_way",
      abilities: [],
      health: options.health ?? 5,
      size: 8,
      artSlot: "blob_art",
      walkSpeed: options.walkSpeed ?? 256,
      runSpeed: 384,
      jumpStrength: 768,
      flapStrength: 512,
      dashSpeed: 768,
      dashFrames: 4,
      projectileSpeed: 512,
      projectileDef: null,
    },
    counters: [
      { id: "score", label: "SCORE", start: 0, max: options.counterScoreMax ?? 100 },
      { id: "aux", label: "AUX", start: 0, max: options.counterAuxMax ?? 50 },
    ],
    entityDefs: options.defs ?? [],
    rules: options.rules ?? [],
    winGoals: [],
    loseGoals: [],
    levels: [
      {
        id: "level_one",
        width: WIDTH,
        height: HEIGHT,
        legend: [
          { ch: ".", tile: "floor" },
          { ch: "#", tile: "brick" },
        ],
        rows,
        solidTiles: ["brick"],
        start: options.start ?? { x: 1, y: 1 },
        areas: options.areas ?? [],
        placements: [],
        spawners: options.spawners ?? [],
      },
    ],
    assets: [
      { id: "floor", kind: "tile", rows: tileRows("1") },
      { id: "brick", kind: "tile", rows: tileRows("3") },
      { id: "blob", kind: "tile", rows: tileRows("2") },
    ],
    artSlots: [{ id: "blob_art", frames: [["blob"]] }],
    audioSlots: [],
    skin: { palette: PALETTE_IDS[0], labelStyle: "plain_cart" },
    startingItems: options.startingItems ?? [],
  };
  return raw as unknown as ValidRecipe;
}

export const fresh = (options: Options = {}, seed = 1): GameState =>
  createGame(build(options), seed);

// ----- state helpers -----
export function defIndex(state: GameState, defId: string): number {
  const index = state.def.entityDefIds.indexOf(defId);
  if (index < 0) throw new Error(`unknown def ${defId}`);
  return index;
}

// Puts an entity of a definition at a pixel position, with the next spawn index.
export function put(
  state: GameState,
  defId: string,
  xPx: number,
  yPx: number,
  extra: Partial<Entity> = {},
): Entity {
  const entity: Entity = {
    index: state.nextIndex,
    def: defIndex(state, defId),
    x: xPx * PX,
    y: yPx * PX,
    vx: 0,
    vy: 0,
    hp: 1,
    dir: 1,
    age: 0,
    owner: 0,
    ...extra,
  };
  state.entities.push(entity);
  state.nextIndex += 1;
  return entity;
}

export function placePlayer(state: GameState, xPx: number, yPx: number): void {
  state.player.x = xPx * PX;
  state.player.y = yPx * PX;
}

// Live entities of one definition, in ascending spawn index.
export function ofDef(state: GameState, defId: string): Entity[] {
  const index = defIndex(state, defId);
  return state.entities.filter((entity) => entity.def === index);
}

// The only live entity with this spawn index, or undefined.
export function byIndex(state: GameState, index: number): Entity | undefined {
  return state.entities.find((entity) => entity.index === index);
}

export function mustHave(state: GameState, index: number): Entity {
  const entity = byIndex(state, index);
  if (!entity) throw new Error(`no entity with spawn index ${index}`);
  return entity;
}

// ----- stepping helpers -----
export const mask = (...names: ButtonName[]): number =>
  names.reduce((acc, name) => acc | BUTTON[name], 0);
export const hold = (value: number, frames: number): number[] =>
  Array.from({ length: frames }, () => value);
export const idle = (frames: number): number[] => hold(0, frames);

// Index n is the state after n steps; index 0 is the start state.
export function trace(start: GameState, masks: readonly number[]): GameState[] {
  const states: GameState[] = [start];
  let current = start;
  for (const frame of masks) {
    current = stepGame(current, frame).state;
    states.push(current);
  }
  return states;
}

export function at(states: readonly GameState[], n: number): GameState {
  const state = states[n];
  if (!state) throw new Error(`no state after step ${n}`);
  return state;
}

export const lastOf = (states: readonly GameState[]): GameState => at(states, states.length - 1);

export const score = (state: GameState): number => state.counters[0] ?? -1;
export const aux = (state: GameState): number => state.counters[1] ?? -1;
