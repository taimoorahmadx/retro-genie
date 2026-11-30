// Pins player control and abilities: the four control styles, jump, double jump, dash, phase,
// shoot, toggle_ability and set_gravity timing, level edges, wrap, the pit, and swept moves.
// Hand-built recipes only; entity behaviors, roles, and collision events arrive with task 5.4.
// Positions are fixed-point (256 units per pixel). Where a blocked move ends is checked in whole
// pixels (flush against the blocker), because the design words the last sub-pixel unit two ways.
// Spec: game-schema-and-template-system, task 5.3. Requirements 9.1 to 9.10.
import { BUTTON, type ButtonName, fxFloor } from "@retrogenie/console";
import { PALETTE_IDS, type ValidRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { createGame, type Entity, type GameState, hashGameState } from "./state";
import { stepGame } from "./step";

// ----- fixture: a 16 x 24 tile level, a floor, an optional wall column, and a configurable player -----
// The engine trusts the ValidRecipe brand, so the fixture is cast. Every field follows the schema.
const PX = 256;
const WIDTH = 16;
const HEIGHT = 24;
const WIDTH_PX = WIDTH * 8;
const HEIGHT_PX = HEIGHT * 8;
// First floor row. A player of size 8 standing on it has its top at pixel 152.
const FLOOR_ROW = 20;
const FLOOR_TOP_PX = FLOOR_ROW * 8;
const STAND_Y = (FLOOR_ROW - 1) * 8;

const tileRows = (shade: string): string[] => Array.from({ length: 8 }, () => shade.repeat(8));

type Control = "platform" | "auto_run" | "flap" | "four_way";

interface Options {
  control?: Control;
  abilities?: string[];
  gravity?: number;
  wrap?: boolean;
  size?: 8 | 16;
  walkSpeed?: number;
  runSpeed?: number;
  jumpStrength?: number;
  flapStrength?: number;
  dashSpeed?: number;
  dashFrames?: number;
  projectileSpeed?: number;
  projectile?: boolean;
  aim?: "facing" | "up";
  start?: { x: number; y: number };
  // thick: every row from FLOOR_ROW down; thin: only FLOOR_ROW; none: no floor.
  floor?: "thick" | "thin" | "none";
  // A solid column from the top down to the floor, at this tile column.
  wallColumn?: number | null;
  rules?: unknown[];
  health?: number;
}

function build(options: Options = {}): ValidRecipe {
  const floor = options.floor ?? "thick";
  const wallColumn = options.wallColumn ?? null;
  const solid = (col: number, row: number): boolean => {
    if (floor === "thick" && row >= FLOOR_ROW) return true;
    if (floor === "thin" && row === FLOOR_ROW) return true;
    return wallColumn !== null && col === wallColumn && row < FLOOR_ROW;
  };
  const rows = Array.from({ length: HEIGHT }, (_, row) =>
    Array.from({ length: WIDTH }, (_, col) => (solid(col, row) ? "#" : ".")).join(""),
  );
  const raw = {
    schemaVersion: 1,
    engine: "arcade",
    engineVersion: 1,
    templateId: "test-recipe",
    title: "PLAYER TEST",
    world: { gravity: options.gravity ?? 0, wrap: options.wrap ?? false },
    player: {
      control: options.control ?? "platform",
      abilities: options.abilities ?? [],
      health: options.health ?? 3,
      size: options.size ?? 8,
      artSlot: "blob_art",
      walkSpeed: options.walkSpeed ?? 256,
      runSpeed: options.runSpeed ?? 384,
      jumpStrength: options.jumpStrength ?? 768,
      flapStrength: options.flapStrength ?? 512,
      dashSpeed: options.dashSpeed ?? 768,
      dashFrames: options.dashFrames ?? 4,
      projectileSpeed: options.projectileSpeed ?? 512,
      projectileDef: options.projectile ? "bolt" : null,
      ...(options.aim === undefined ? {} : { aim: options.aim }),
    },
    counters: [{ id: "score", label: "SCORE", start: 0, max: 100 }],
    entityDefs: [
      {
        id: "wall_block",
        kind: "wall",
        role: "solid",
        size: 8,
        artSlot: "blob_art",
        gravity: false,
        health: 1,
        damage: 0,
        reward: null,
        behaviors: [],
      },
      {
        id: "bolt",
        kind: "projectile",
        role: "neutral",
        size: 8,
        artSlot: "blob_art",
        gravity: false,
        health: 1,
        damage: 0,
        reward: null,
        behaviors: [],
      },
    ],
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
        start: options.start ?? { x: 1, y: FLOOR_ROW - 1 },
        areas: [],
        placements: [],
        spawners: [],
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
    startingItems: [],
  };
  return raw as unknown as ValidRecipe;
}

const fresh = (options: Options = {}): GameState => createGame(build(options), 1);

// ----- helpers -----
const mask = (...names: ButtonName[]): number => names.reduce((acc, name) => acc | BUTTON[name], 0);
const hold = (value: number, frames: number): number[] =>
  Array.from({ length: frames }, () => value);
const idle = (frames: number): number[] => hold(0, frames);
// Presses on frames 1, 3, 5, ... and releases on frames 2, 4, 6, ..., so every odd frame is a new press.
const pulse = (value: number, frames: number): number[] =>
  Array.from({ length: frames }, (_, i) => (i % 2 === 0 ? value : 0));

// Index n is the state after n steps; index 0 is the start state.
function trace(start: GameState, masks: readonly number[]): GameState[] {
  const states: GameState[] = [start];
  let current = start;
  for (const frame of masks) {
    current = stepGame(current, frame).state;
    states.push(current);
  }
  return states;
}

function at(states: readonly GameState[], n: number): GameState {
  const state = states[n];
  if (!state) throw new Error(`no state after step ${n}`);
  return state;
}

const lastOf = (states: readonly GameState[]): GameState => at(states, states.length - 1);
const pxX = (s: GameState): number => fxFloor(s.player.x);
const pxY = (s: GameState): number => fxFloor(s.player.y);

// Horizontal change per frame: entry i is the move made by step i + 1.
const dxs = (states: readonly GameState[]): number[] =>
  states.slice(1).map((state, i) => state.player.x - at(states, i).player.x);

const count = (values: readonly number[], target: number, frames: number): number =>
  values.slice(0, frames).filter((value) => value === target).length;

function placeWall(state: GameState, xPx: number, yPx: number): void {
  const wall: Entity = {
    index: 0,
    def: 0,
    x: xPx * PX,
    y: yPx * PX,
    vx: 0,
    vy: 0,
    hp: 1,
    dir: 1,
    age: 0,
    owner: 0,
  };
  state.entities.push(wall);
  state.nextIndex = 1;
}

// ===================================================================================
describe("platform control (R9.1)", () => {
  it("walks by exactly walkSpeed per frame toward the held direction and stays on the floor", () => {
    const start = fresh({ control: "platform", gravity: 32, walkSpeed: 300 });
    const states = trace(start, hold(mask("right"), 10));
    for (let n = 1; n <= 10; n++) {
      expect(at(states, n).player.x).toBe(start.player.x + 300 * n);
      expect(pxY(at(states, n))).toBe(STAND_Y);
    }
    const back = trace(lastOf(states), hold(mask("left"), 4));
    expect(lastOf(back).player.x).toBe(start.player.x + 300 * 6);
  });

  it("does not move horizontally when Left and Right are both held or neither is held", () => {
    const start = fresh({ control: "platform", gravity: 32, walkSpeed: 300 });
    const both = trace(start, hold(mask("left", "right"), 5));
    const none = trace(start, idle(5));
    expect(lastOf(both).player.x).toBe(start.player.x);
    expect(lastOf(none).player.x).toBe(start.player.x);
  });

  it("faces right at the start and follows the last horizontal move", () => {
    const start = fresh({ control: "platform", gravity: 32 });
    expect(start.player.facing).toBe(1);
    const left = trace(start, hold(mask("left"), 2));
    expect(lastOf(left).player.facing).toBe(-1);
    const stopped = trace(lastOf(left), idle(3));
    expect(lastOf(stopped).player.facing).toBe(-1);
    const right = trace(lastOf(stopped), hold(mask("right"), 1));
    expect(lastOf(right).player.facing).toBe(1);
  });

  it("adds gravity to vy every frame in the air and moves by the new vy", () => {
    const start = fresh({ control: "platform", gravity: 32, start: { x: 4, y: 1 } });
    const states = trace(start, idle(10));
    for (let n = 1; n <= 10; n++) {
      expect(at(states, n).player.vy).toBe(32 * n);
      expect(at(states, n).player.y).toBe(start.player.y + 16 * n * (n + 1));
    }
  });

  it("does not fall when world gravity is 0", () => {
    const start = fresh({ control: "platform", gravity: 0, start: { x: 4, y: 5 } });
    const states = trace(start, idle(20));
    expect(lastOf(states).player.y).toBe(start.player.y);
  });

  it("lands flush on a solid tile and stops there", () => {
    const start = fresh({ control: "platform", gravity: 32, start: { x: 4, y: 1 } });
    const states = trace(start, idle(120));
    for (const state of states) expect(pxY(state) + 8).toBeLessThanOrEqual(FLOOR_TOP_PX);
    expect(pxY(lastOf(states)) + 8).toBe(FLOOR_TOP_PX);
  });

  it("is stopped flush by a solid column and loses its horizontal velocity", () => {
    const start = fresh({ control: "platform", gravity: 32, wallColumn: 8 });
    const states = trace(start, hold(mask("right"), 80));
    for (const state of states) expect(pxX(state) + 8).toBeLessThanOrEqual(8 * 8);
    expect(pxX(lastOf(states)) + 8).toBe(8 * 8);
    expect(lastOf(states).player.vx).toBe(0);
  });
});

// ===================================================================================
describe("auto_run control (R9.2)", () => {
  it("moves right by runSpeed every frame and ignores Left and Right", () => {
    const start = fresh({ control: "auto_run", gravity: 32, runSpeed: 384 });
    const plain = trace(start, idle(10));
    const left = trace(start, hold(mask("left"), 10));
    const right = trace(start, hold(mask("right"), 10));
    for (const states of [plain, left, right]) {
      for (let n = 1; n <= 10; n++) {
        expect(at(states, n).player.x).toBe(start.player.x + 384 * n);
      }
    }
  });

  it("is stopped flush by a blocker", () => {
    const start = fresh({ control: "auto_run", gravity: 32, wallColumn: 8 });
    const states = trace(start, idle(80));
    for (const state of states) expect(pxX(state) + 8).toBeLessThanOrEqual(8 * 8);
    expect(pxX(lastOf(states)) + 8).toBe(8 * 8);
  });

  it("jumps when A is newly pressed on the ground", () => {
    const start = fresh({
      control: "auto_run",
      gravity: 32,
      abilities: ["jump"],
      start: { x: 1, y: FLOOR_ROW - 1 },
    });
    const states = trace(start, [mask("a"), 0]);
    expect([-768, -736]).toContain(at(states, 1).player.vy);
    expect(at(states, 2).player.vy).toBe(at(states, 1).player.vy + 32);
  });
});

// ===================================================================================
describe("flap control (R9.3)", () => {
  it("sets vy to -flapStrength in each frame A is newly pressed, otherwise adds gravity", () => {
    const start = fresh({ control: "flap", gravity: 32, start: { x: 4, y: 10 } });
    const states = trace(start, hold(mask("a"), 3));
    expect(at(states, 1).player.vy).toBe(-512);
    expect(at(states, 2).player.vy).toBe(-480);
    expect(at(states, 3).player.vy).toBe(-448);
    expect(at(states, 1).player.y).toBe(start.player.y - 512);
    expect(at(states, 2).player.y).toBe(start.player.y - 512 - 480);
    expect(at(states, 3).player.y).toBe(start.player.y - 512 - 480 - 448);
    // A second press after a release flaps again from whatever velocity it had.
    const more = trace(at(states, 3), [0, mask("a")]);
    expect(at(more, 1).player.vy).toBe(-416);
    expect(at(more, 2).player.vy).toBe(-512);
  });

  it("falls under gravity when A is never pressed", () => {
    const start = fresh({ control: "flap", gravity: 32, start: { x: 4, y: 2 } });
    const states = trace(start, idle(5));
    expect(at(states, 5).player.vy).toBe(160);
  });

  it("flies forward by walkSpeed each frame by itself, whatever the D-pad holds (D-108)", () => {
    const start = fresh({ control: "flap", gravity: 0, walkSpeed: 300, start: { x: 4, y: 10 } });
    for (const buttons of [0, mask("right"), mask("left"), mask("left", "right")]) {
      const end = lastOf(trace(start, hold(buttons, 5)));
      expect(end.player.x).toBe(start.player.x + 1500);
      expect(end.player.facing).toBe(1);
    }
  });
});

// ===================================================================================
describe("four_way control (R9.4)", () => {
  const options: Options = { control: "four_way", gravity: 0, walkSpeed: 300, floor: "none" };
  const origin = { x: 4, y: 10 };

  it("moves by walkSpeed per frame along each axis, with no gravity", () => {
    const start = fresh({ ...options, start: origin });
    const right = lastOf(trace(start, hold(mask("right"), 6)));
    expect(right.player.x).toBe(start.player.x + 1800);
    expect(right.player.y).toBe(start.player.y);
    const left = lastOf(trace(start, hold(mask("left"), 6)));
    expect(left.player.x).toBe(start.player.x - 1800);
    const up = lastOf(trace(start, hold(mask("up"), 6)));
    expect(up.player.y).toBe(start.player.y - 1800);
    expect(up.player.x).toBe(start.player.x);
    const down = lastOf(trace(start, hold(mask("down"), 6)));
    expect(down.player.y).toBe(start.player.y + 1800);
    // Even with a world gravity above 0, four_way keeps no gravity.
    const heavy = fresh({ ...options, gravity: 64, start: origin });
    expect(lastOf(trace(heavy, idle(10))).player.y).toBe(heavy.player.y);
  });

  it("moves along one axis only, the first held of Up, Down, Left, Right", () => {
    const start = fresh({ ...options, start: origin });
    const upLeft = lastOf(trace(start, hold(mask("up", "left"), 4)));
    expect(upLeft.player.x).toBe(start.player.x);
    expect(upLeft.player.y).toBe(start.player.y - 1200);
    const downRight = lastOf(trace(start, hold(mask("down", "right"), 4)));
    expect(downRight.player.x).toBe(start.player.x);
    expect(downRight.player.y).toBe(start.player.y + 1200);
    const upDown = lastOf(trace(start, hold(mask("up", "down"), 4)));
    expect(upDown.player.y).toBe(start.player.y - 1200);
    const leftRight = lastOf(trace(start, hold(mask("left", "right"), 4)));
    expect(leftRight.player.x).toBe(start.player.x - 1200);
    expect(leftRight.player.y).toBe(start.player.y);
  });

  it("keeps no velocity between frames", () => {
    const start = fresh({ ...options, start: origin });
    const states = trace(start, [...hold(mask("right"), 3), ...idle(3)]);
    expect(at(states, 3).player.x).toBe(start.player.x + 900);
    expect(lastOf(states).player.x).toBe(start.player.x + 900);
  });

  it("is stopped flush by a solid tile and by a solid entity", () => {
    const tile = fresh({ ...options, walkSpeed: 256, start: { x: 2, y: 10 }, wallColumn: 8 });
    expect(pxX(lastOf(trace(tile, hold(mask("right"), 100)))) + 8).toBe(8 * 8);
    const entity = fresh({ ...options, walkSpeed: 256, start: { x: 2, y: 10 } });
    placeWall(entity, 40, 80);
    expect(pxX(lastOf(trace(entity, hold(mask("right"), 100)))) + 8).toBe(40);
  });
});

// ===================================================================================
describe("jump and double jump (R9.5)", () => {
  const jumper = (abilities: string[]): GameState =>
    fresh({
      control: "platform",
      gravity: 32,
      abilities,
      start: { x: 4, y: FLOOR_ROW - 1 },
    });

  it("jumps once from the ground with jump, then adds gravity again", () => {
    const states = trace(jumper(["jump"]), [mask("a"), 0, 0]);
    const v1 = at(states, 1).player.vy;
    expect([-768, -736]).toContain(v1);
    expect(at(states, 2).player.vy).toBe(v1 + 32);
    expect(at(states, 3).player.vy).toBe(v1 + 64);
  });

  it("does nothing on a press in the air without double_jump", () => {
    const states = trace(jumper(["jump"]), [mask("a"), 0, mask("a")]);
    expect(at(states, 3).player.vy).toBe(at(states, 2).player.vy + 32);
  });

  it("does nothing on the ground without the jump ability", () => {
    const states = trace(jumper([]), [mask("a"), 0, mask("a"), 0, mask("a")]);
    for (const state of states) {
      expect(state.player.vy).toBeGreaterThanOrEqual(0);
      expect(pxY(state)).toBe(STAND_Y);
    }
  });

  it("jumps on a new press only, not while A stays held", () => {
    const states = trace(jumper(["jump", "double_jump"]), hold(mask("a"), 5));
    const v1 = at(states, 1).player.vy;
    expect([-768, -736]).toContain(v1);
    for (let n = 2; n <= 5; n++) expect(at(states, n).player.vy).toBe(v1 + 32 * (n - 1));
  });

  it("allows exactly one air jump, and the third press does nothing", () => {
    const states = trace(jumper(["jump", "double_jump"]), [mask("a"), 0, mask("a"), 0, mask("a")]);
    const v1 = at(states, 1).player.vy;
    expect([-768, -736]).toContain(v1);
    expect(at(states, 1).player.airJumpUsed).toBe(0);
    expect(at(states, 2).player.vy).toBe(v1 + 32);
    const v3 = at(states, 3).player.vy;
    expect([-768, -736]).toContain(v3);
    expect(at(states, 3).player.airJumpUsed).toBe(1);
    expect(at(states, 4).player.vy).toBe(v3 + 32);
    expect(at(states, 5).player.vy).toBe(v3 + 64);
  });

  it("gives the air jump back after landing", () => {
    const first = trace(jumper(["jump", "double_jump"]), [mask("a"), 0, mask("a"), ...idle(150)]);
    const landed = lastOf(first);
    expect(pxY(landed)).toBe(STAND_Y);
    const again = trace(landed, [mask("a"), 0, mask("a"), 0, mask("a")]);
    expect([-768, -736]).toContain(at(again, 1).player.vy);
    expect([-768, -736]).toContain(at(again, 3).player.vy);
    expect(at(again, 5).player.vy).toBe(at(again, 3).player.vy + 64);
  });
});

// ===================================================================================
describe("dash (R9.6)", () => {
  const dasher = (control: Control): GameState =>
    fresh({
      control,
      gravity: 0,
      abilities: ["dash"],
      dashSpeed: 768,
      dashFrames: 4,
      start: { x: 8, y: 10 },
      floor: "none",
    });

  it.each(["platform", "four_way"] as const)(
    "%s: dashes right for dashFrames frames",
    (control) => {
      const states = trace(dasher(control), [mask("b"), ...idle(12)]);
      const moves = dxs(states);
      expect(count(moves, 768, 13)).toBe(4);
      expect(moves.filter((move) => move !== 0 && move !== 768)).toEqual([]);
      expect(lastOf(states).player.x - at(states, 0).player.x).toBe(4 * 768);
    },
  );

  it.each(["platform", "four_way"] as const)(
    "%s: dashes toward the facing direction",
    (control) => {
      const states = trace(dasher(control), [...hold(mask("left"), 2), mask("b"), ...idle(12)]);
      const moves = dxs(states);
      expect(count(moves, -768, 15)).toBe(4);
      expect(count(moves, 768, 15)).toBe(0);
    },
  );

  it("cools down after the dash, so presses during the cooldown do nothing", () => {
    const states = trace(dasher("platform"), pulse(mask("b"), 44));
    const moves = dxs(states);
    // The cooldown is 20 frames: one dash in the first 20 frames, a second one before frame 44.
    expect(count(moves, 768, 20)).toBe(4);
    expect(count(moves, 768, 44)).toBe(8);
  });

  it("does not dash without the dash ability", () => {
    const start = fresh({ control: "platform", gravity: 0, abilities: [], floor: "none" });
    const states = trace(start, pulse(mask("b"), 10));
    expect(lastOf(states).player.x).toBe(start.player.x);
  });
});

// ===================================================================================
describe("shoot (R9.8)", () => {
  const shooter = (abilities: string[] = ["shoot"], extra: Options = {}): GameState =>
    fresh({
      control: "four_way",
      gravity: 0,
      abilities,
      projectile: true,
      projectileSpeed: 512,
      start: { x: 8, y: 10 },
      floor: "none",
      ...extra,
    });

  it("spawns a projectile ahead of the player at projectileSpeed, owned by the player", () => {
    const start = shooter();
    expect(start.entities).toHaveLength(0);
    const after = at(trace(start, [mask("b")]), 1);
    expect(after.entities).toHaveLength(1);
    const bolt = after.entities[0];
    expect(bolt).toBeDefined();
    expect(bolt?.index).toBe(0);
    expect(bolt?.def).toBe(1);
    expect(bolt?.owner).toBe(1);
    expect(bolt?.vx).toBe(512);
    expect(bolt?.vy).toBe(0);
    expect(bolt?.x).toBe(after.player.x + 8 * PX);
    expect(bolt?.y).toBe(after.player.y);
    expect(after.nextIndex).toBe(1);
  });

  it("shoots toward the facing direction", () => {
    const after = lastOf(trace(shooter(), [...hold(mask("left"), 2), mask("b")]));
    const bolt = after.entities[0];
    expect(bolt?.vx).toBe(-512);
    expect(bolt?.x).toBe(after.player.x - 8 * PX);
    expect(bolt?.owner).toBe(1);
  });

  it("aim up: the shot starts above the ship, centered, and flies straight up on the first frame (SB-R1)", () => {
    const start = shooter(["shoot"], { aim: "up", size: 16 });
    const after = at(trace(start, [mask("b")]), 1);
    const bolt = after.entities[0];
    expect(bolt?.owner).toBe(1);
    expect(bolt?.vx).toBe(0);
    expect(bolt?.vy).toBe(-512);
    // Bolt is 8 px, the ship 16 px: centered is 4 px in. Its bottom edge touches the ship's top edge.
    expect(bolt?.x).toBe(after.player.x + 4 * PX);
    expect(bolt?.y).toBe(after.player.y - 8 * PX);
    expect(bolt?.age).toBe(0);
  });
  it("aim up ignores the way the ship faces", () => {
    const after = lastOf(
      trace(shooter(["shoot"], { aim: "up" }), [...hold(mask("left"), 2), mask("b")]),
    );
    expect(after.entities[0]?.vx).toBe(0);
    expect(after.entities[0]?.vy).toBe(-512);
  });
  it("aim facing, or no aim, matches the old horizontal shot", () => {
    const plain = lastOf(trace(shooter(), [mask("b")]));
    const facing = lastOf(trace(shooter(["shoot"], { aim: "facing" }), [mask("b")]));
    expect(facing.entities[0]).toEqual(plain.entities[0]);
    expect(facing.entities[0]?.vy).toBe(0);
  });
  it("needs a new press: holding B shoots once", () => {
    const states = trace(shooter(), hold(mask("b"), 40));
    expect(lastOf(states).nextIndex).toBe(1);
  });

  it("cools down between shots", () => {
    const states = trace(shooter(), pulse(mask("b"), 40));
    // The cooldown is 15 frames: one shot in the first 13 frames, three in the first 40.
    expect(at(states, 13).nextIndex).toBe(1);
    expect(at(states, 40).nextIndex).toBe(3);
  });

  it("does not shoot without the shoot ability", () => {
    const states = trace(shooter([]), pulse(mask("b"), 10));
    expect(lastOf(states).nextIndex).toBe(0);
    expect(lastOf(states).entities).toHaveLength(0);
  });
});

// ===================================================================================
describe("phase (R9.7)", () => {
  const phaser = (abilities: string[], extra: Options = {}): GameState =>
    fresh({
      control: "four_way",
      gravity: 0,
      abilities,
      walkSpeed: 256,
      start: { x: 2, y: 10 },
      floor: "none",
      wallColumn: 8,
      ...extra,
    });

  it("blocks the player at a solid tile, and at a solid entity first, without phase", () => {
    const tileOnly = phaser([]);
    expect(pxX(lastOf(trace(tileOnly, hold(mask("right"), 100)))) + 8).toBe(8 * 8);
    const withEntity = phaser([]);
    placeWall(withEntity, 40, 80);
    expect(pxX(lastOf(trace(withEntity, hold(mask("right"), 100)))) + 8).toBe(40);
  });

  it("passes a solid tile and a wall entity with phase", () => {
    const start = phaser(["phase"]);
    placeWall(start, 40, 80);
    const states = trace(start, hold(mask("right"), 100));
    expect(lastOf(states).player.x).toBe(start.player.x + 100 * PX);
  });

  it("does not let a phasing player leave the level", () => {
    const start = phaser(["phase"]);
    const right = trace(start, hold(mask("right"), 300));
    const left = trace(start, hold(mask("left"), 300));
    const up = trace(start, hold(mask("up"), 300));
    const down = trace(start, hold(mask("down"), 300));
    for (const state of right) expect(pxX(state) + 8).toBeLessThanOrEqual(WIDTH_PX);
    for (const state of left) expect(state.player.x).toBeGreaterThanOrEqual(0);
    for (const state of up) expect(state.player.y).toBeGreaterThanOrEqual(0);
    for (const state of down) expect(pxY(state) + 8).toBeLessThanOrEqual(HEIGHT_PX);
    expect(pxX(lastOf(right)) + 8).toBe(WIDTH_PX);
    expect(pxX(lastOf(left))).toBe(0);
    expect(pxY(lastOf(up))).toBe(0);
    expect(pxY(lastOf(down)) + 8).toBe(HEIGHT_PX);
  });
});

// ===================================================================================
describe("level edges, wrap, and the pit (R9.7, R9.10)", () => {
  it("stops a four_way player at every edge of the level when gravity is 0", () => {
    const base: Options = {
      control: "four_way",
      gravity: 0,
      floor: "none",
      start: { x: 8, y: 10 },
    };
    const right = lastOf(trace(fresh(base), hold(mask("right"), 300)));
    const left = lastOf(trace(fresh(base), hold(mask("left"), 300)));
    const up = lastOf(trace(fresh(base), hold(mask("up"), 300)));
    const down = lastOf(trace(fresh(base), hold(mask("down"), 300)));
    expect(pxX(right) + 8).toBe(WIDTH_PX);
    expect(pxX(left)).toBe(0);
    expect(pxY(up)).toBe(0);
    expect(pxY(down) + 8).toBe(HEIGHT_PX);
    expect(down.playerHealth).toBe(3);
  });

  it("sets health to 0 when a falling player passes the bottom with gravity above 0 and no wrap", () => {
    const start = fresh({ control: "platform", gravity: 32, floor: "none", start: { x: 4, y: 1 } });
    const states = trace(start, idle(200));
    const death = states.findIndex((state) => state.playerHealth === 0);
    expect(death).toBeGreaterThan(0);
    expect(pxY(at(states, death))).toBeGreaterThanOrEqual(HEIGHT_PX);
    for (let n = 0; n < death; n++) {
      expect(at(states, n).playerHealth).toBe(3);
      expect(pxY(at(states, n))).toBeLessThanOrEqual(HEIGHT_PX + 8);
    }
    expect(lastOf(states).playerHealth).toBe(0);
  });

  it("does not run the pit when the level has a floor", () => {
    const start = fresh({ control: "platform", gravity: 32, start: { x: 4, y: 1 } });
    expect(lastOf(trace(start, idle(300))).playerHealth).toBe(3);
  });

  it("wraps a player across the right edge", () => {
    const start = fresh({
      control: "platform",
      gravity: 32,
      wrap: true,
      start: { x: 14, y: FLOOR_ROW - 1 },
    });
    const after = lastOf(trace(start, hold(mask("right"), 20)));
    expect(after.player.x).toBe(((14 * 8 + 20) % WIDTH_PX) * PX);
    expect(after.playerHealth).toBe(3);
  });

  it("wraps a player across the left edge", () => {
    const start = fresh({
      control: "platform",
      gravity: 32,
      wrap: true,
      start: { x: 0, y: FLOOR_ROW - 1 },
    });
    const after = lastOf(trace(start, hold(mask("left"), 20)));
    expect(after.player.x).toBe((WIDTH_PX - 20) * PX);
  });

  it("with wrap and gravity, still uses the pit: Y does not wrap (D-108)", () => {
    const start = fresh({
      control: "platform",
      gravity: 32,
      wrap: true,
      floor: "none",
      start: { x: 4, y: 1 },
    });
    const states = trace(start, idle(200));
    const death = states.findIndex((state) => state.playerHealth === 0);
    expect(death).toBeGreaterThan(0);
    expect(pxY(at(states, death))).toBeGreaterThanOrEqual(HEIGHT_PX);
    for (let n = 0; n < death; n++) expect(pxY(at(states, n))).toBeGreaterThanOrEqual(0);
  });
  it("with wrap and gravity, the level top is a ceiling for a flapper (D-108)", () => {
    const start = fresh({
      control: "flap",
      gravity: 32,
      wrap: true,
      floor: "none",
      flapStrength: 1536,
      walkSpeed: 0,
      start: { x: 4, y: 2 },
    });
    const states = trace(start, [mask("a"), 0, mask("a"), 0, mask("a"), 0]);
    for (const state of states) expect(pxY(state)).toBeGreaterThanOrEqual(0);
    expect(states.some((state) => pxY(state) === 0)).toBe(true);
  });
  it("with wrap and gravity 0, wraps a player across the bottom and top", () => {
    const base: Options = {
      control: "four_way",
      gravity: 0,
      wrap: true,
      floor: "none",
      walkSpeed: 256,
    };
    const down = lastOf(
      trace(fresh({ ...base, start: { x: 4, y: HEIGHT - 1 } }), hold(mask("down"), 20)),
    );
    expect(down.player.y).toBe(((HEIGHT_PX - 8 + 20) % HEIGHT_PX) * PX);
    const up = lastOf(trace(fresh({ ...base, start: { x: 4, y: 0 } }), hold(mask("up"), 20)));
    expect(up.player.y).toBe((HEIGHT_PX - 20) * PX);
  });
});

// ===================================================================================
describe("swept moves never skip a one-tile blocker (R9.10)", () => {
  it.each([8, 16] as const)(
    "a size %i player dashing at the largest speed stops at a one-tile wall",
    (size) => {
      const start = fresh({
        control: "platform",
        gravity: 0,
        abilities: ["dash"],
        size,
        dashSpeed: 2048,
        dashFrames: 10,
        wallColumn: 8,
        start: { x: 1, y: FLOOR_ROW - size / 8 },
      });
      const states = trace(start, [mask("b"), ...idle(14)]);
      for (const state of states) expect(pxX(state) + size).toBeLessThanOrEqual(8 * 8);
      expect(pxX(lastOf(states)) + size).toBe(8 * 8);
    },
  );

  it.each([8, 16] as const)(
    "a size %i player falling at the largest speed lands on a one-tile floor",
    (size) => {
      const start = fresh({
        control: "platform",
        gravity: 128,
        size,
        floor: "thin",
        start: { x: 4, y: 1 },
      });
      const states = trace(start, idle(200));
      for (const state of states) {
        expect(pxY(state) + size).toBeLessThanOrEqual(FLOOR_TOP_PX);
        expect(state.playerHealth).toBe(3);
      }
      expect(pxY(lastOf(states)) + size).toBe(FLOOR_TOP_PX);
    },
  );

  it("a flap player rising at its largest strength stops flush at the level top", () => {
    const start = fresh({
      control: "flap",
      gravity: 0,
      flapStrength: 1536,
      start: { x: 4, y: 4 },
    });
    const states = trace(start, [mask("a"), ...idle(40)]);
    for (const state of states) expect(state.player.y).toBeGreaterThanOrEqual(0);
    expect(pxY(lastOf(states))).toBe(0);
  });
});

// ===================================================================================
describe("toggle_ability and set_gravity apply from the next frame (R9.9)", () => {
  const toggle = (id: string, trigger: unknown, on: boolean) => ({
    id,
    trigger,
    condition: null,
    actions: [{ type: "toggle_ability", ability: "shoot", on }],
  });

  it("an ability toggled on by a rule works from the next frame", () => {
    const start = fresh({
      control: "four_way",
      abilities: [],
      projectile: true,
      floor: "none",
      start: { x: 8, y: 10 },
      rules: [toggle("shoot_on", { type: "timer", frames: 2, repeat: false }, true)],
    });
    const states = trace(start, [0, mask("b"), 0, mask("b")]);
    // Frame 2 presses B in the same frame the rule fires: still off.
    expect(at(states, 2).nextIndex).toBe(0);
    expect(at(states, 4).nextIndex).toBe(1);
  });

  it("an ability toggled off by a rule stops working from the next frame", () => {
    const start = fresh({
      control: "four_way",
      abilities: ["shoot"],
      projectile: true,
      floor: "none",
      start: { x: 8, y: 10 },
      rules: [toggle("shoot_off", { type: "button_pressed", button: "select" }, false)],
    });
    const states = trace(start, [0, mask("b", "select"), ...idle(30), mask("b")]);
    // The press that comes with the toggle still shoots; the press 30 frames later does not.
    expect(at(states, 2).nextIndex).toBe(1);
    expect(lastOf(states).nextIndex).toBe(1);
  });

  it("set_gravity changes the world gravity from the next frame", () => {
    const start = fresh({
      control: "platform",
      gravity: 0,
      floor: "none",
      start: { x: 4, y: 5 },
      rules: [
        {
          id: "heavier",
          trigger: { type: "game_start" },
          condition: null,
          actions: [{ type: "set_gravity", gravity: 64 }],
        },
      ],
    });
    const states = trace(start, idle(3));
    expect(at(states, 1).gravity).toBe(64);
    expect(at(states, 1).player.vy).toBe(0);
    expect(at(states, 1).player.y).toBe(start.player.y);
    expect(at(states, 2).player.vy).toBe(64);
    expect(at(states, 2).player.y).toBe(start.player.y + 64);
    expect(at(states, 3).player.vy).toBe(128);
  });
});

// ===================================================================================
describe("player movement stays pure", () => {
  it("stepGame leaves the state it was given unchanged", () => {
    const start = fresh({
      control: "platform",
      gravity: 32,
      abilities: ["jump", "dash"],
      start: { x: 4, y: 5 },
    });
    const before = hashGameState(start);
    const copy = structuredClone({ ...start, def: undefined });
    stepGame(start, mask("a", "right"));
    expect(hashGameState(start)).toBe(before);
    expect({ ...start, def: undefined }).toEqual(copy);
  });
});
