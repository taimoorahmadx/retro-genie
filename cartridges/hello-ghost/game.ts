import {
  type ButtonName,
  createFramebuffer,
  type Framebuffer,
  HUD_EMPTY,
  hashWords,
  isDown,
  LIMITS,
  renderScene,
  rngNext,
  type Scene,
  type Simulation,
  type Sprite,
  type StepResult,
  toSimMask,
  withHudText,
} from "@retrogenie/console";
import { drawDialogue, pageText, type WindowRect } from "@retrogenie/devkit";
import {
  CANDLE_FRAMES,
  FLOOR_TILE,
  GHOST_FRAMES,
  TILE_BANK,
  WALL_TILE,
  WINDOW_TILE_BASE,
} from "./art";

export interface GhostState {
  readonly x: number;
  readonly y: number;
  readonly facingLeft: boolean;
  readonly candleX: number;
  readonly candleY: number;
  readonly score: number;
  readonly rng: number;
  readonly frame: number;
  readonly prevInput: number;
  readonly dialogueOpen: boolean;
  readonly dialoguePage: number;
}

const ROOM_MIN_X = 8;
const ROOM_MAX_X = LIMITS.screenWidth - 24;
const ROOM_MIN_Y = 16;
const ROOM_MAX_Y = LIMITS.screenHeight - 24;
const CANDLE_MIN_X = 12;
const CANDLE_MAX_X = LIMITS.screenWidth - 20;
const CANDLE_MIN_Y = 20;
const CANDLE_MAX_Y = LIMITS.screenHeight - 20;
const GHOST_SPEED = 2;
const PICKUP_DIST_X = 10;
const PICKUP_DIST_Y = 10;

const HINT_WINDOW: WindowRect = { x: 2, y: 12, w: 16, h: 5 };
const HINT_TEXT =
  "GATHER CANDLES IN THE CRYPT. USE D-PAD TO FLOAT AROUND. PRESS A FOR NEXT PAGE OR B TO CLOSE.";
const HINT_PAGE_COUNT = pageText(HINT_TEXT, HINT_WINDOW.w - 2, HINT_WINDOW.h - 2).length;

const ROOM_CELLS = (() => {
  const w = LIMITS.screenTilesX;
  const h = LIMITS.screenTilesY;
  const cells = new Uint8Array(w * h);
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const isBorder = row <= 1 || row === h - 1 || col === 0 || col === w - 1;
      cells[row * w + col] = isBorder ? WALL_TILE : FLOOR_TILE;
    }
  }
  return cells;
})();

const EMPTY_HUD = new Uint16Array(LIMITS.screenTilesX * LIMITS.screenTilesY).fill(HUD_EMPTY);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function nextCandlePos(rng: number): {
  readonly x: number;
  readonly y: number;
  readonly rng: number;
} {
  const [v1, s1] = rngNext(rng);
  const [v2, s2] = rngNext(s1);
  const spanX = CANDLE_MAX_X - CANDLE_MIN_X + 1;
  const spanY = CANDLE_MAX_Y - CANDLE_MIN_Y + 1;
  return {
    x: CANDLE_MIN_X + ((v1 >>> 0) % spanX),
    y: CANDLE_MIN_Y + ((v2 >>> 0) % spanY),
    rng: s2,
  };
}

export function initialState(seed: number): GhostState {
  const normalizedSeed = seed >>> 0 === 0 ? 1 : seed >>> 0;
  const candle = nextCandlePos(normalizedSeed);
  return {
    x: 72,
    y: 64,
    facingLeft: false,
    candleX: candle.x,
    candleY: candle.y,
    score: 0,
    rng: candle.rng,
    frame: 0,
    prevInput: 0,
    dialogueOpen: false,
    dialoguePage: 0,
  };
}

function justPressed(input: number, prevInput: number, button: ButtonName): boolean {
  return isDown(input, button) && !isDown(prevInput, button);
}

function step(state: GhostState, rawInput: number): StepResult<GhostState> {
  const input = toSimMask(rawInput);
  const aPressed = justPressed(input, state.prevInput, "a");
  const bPressed = justPressed(input, state.prevInput, "b");

  if (state.dialogueOpen) {
    let dialogueOpen = true;
    let dialoguePage = state.dialoguePage;
    if (bPressed) {
      dialogueOpen = false;
      dialoguePage = 0;
    } else if (aPressed) {
      if (dialoguePage + 1 >= HINT_PAGE_COUNT) {
        dialogueOpen = false;
        dialoguePage = 0;
      } else {
        dialoguePage += 1;
      }
    }

    return {
      state: {
        ...state,
        frame: state.frame + 1,
        prevInput: input,
        dialogueOpen,
        dialoguePage,
      },
      audio: [],
    };
  }

  if (aPressed) {
    return {
      state: {
        ...state,
        frame: state.frame + 1,
        prevInput: input,
        dialogueOpen: true,
        dialoguePage: 0,
      },
      audio: [],
    };
  }

  let dx = 0;
  let dy = 0;
  if (isDown(input, "left")) dx -= GHOST_SPEED;
  if (isDown(input, "right")) dx += GHOST_SPEED;
  if (isDown(input, "up")) dy -= GHOST_SPEED;
  if (isDown(input, "down")) dy += GHOST_SPEED;

  const nx = clamp(state.x + dx, ROOM_MIN_X, ROOM_MAX_X);
  const ny = clamp(state.y + dy, ROOM_MIN_Y, ROOM_MAX_Y);
  const facingLeft = dx < 0 ? true : dx > 0 ? false : state.facingLeft;

  const ghostCenterX = nx + 8;
  const ghostCenterY = ny + 8;
  const candleCenterX = state.candleX + 4;
  const candleCenterY = state.candleY + 4;
  const collected =
    Math.abs(ghostCenterX - candleCenterX) < PICKUP_DIST_X &&
    Math.abs(ghostCenterY - candleCenterY) < PICKUP_DIST_Y;

  let candleX = state.candleX;
  let candleY = state.candleY;
  let score = state.score;
  let rng = state.rng;

  if (collected) {
    score += 1;
    const spawned = nextCandlePos(rng);
    candleX = spawned.x;
    candleY = spawned.y;
    rng = spawned.rng;
  }

  return {
    state: {
      ...state,
      x: nx,
      y: ny,
      facingLeft,
      candleX,
      candleY,
      score,
      rng,
      frame: state.frame + 1,
      prevInput: input,
    },
    audio: [],
  };
}

function buildGhostSprites(state: GhostState): Sprite[] {
  const animIdx = Math.floor(state.frame / 16) % GHOST_FRAMES.length;
  const tiles = GHOST_FRAMES[animIdx] ?? GHOST_FRAMES[0];
  if (!tiles) return [];
  const [tl, tr, bl, br] = tiles;
  const flipX = state.facingLeft;
  const leftTop = flipX ? tr : tl;
  const rightTop = flipX ? tl : tr;
  const leftBot = flipX ? br : bl;
  const rightBot = flipX ? bl : br;

  return [
    { x: state.x, y: state.y, tile: leftTop, flipX, flipY: false },
    { x: state.x + 8, y: state.y, tile: rightTop, flipX, flipY: false },
    { x: state.x, y: state.y + 8, tile: leftBot, flipX, flipY: false },
    { x: state.x + 8, y: state.y + 8, tile: rightBot, flipX, flipY: false },
  ];
}

function render(state: GhostState, target?: Framebuffer): Framebuffer {
  const fb = target ?? createFramebuffer();
  const candleAnimIdx = Math.floor(state.frame / 12) % CANDLE_FRAMES.length;
  const candleTile = CANDLE_FRAMES[candleAnimIdx] ?? CANDLE_FRAMES[0] ?? 0;

  let hud = withHudText(EMPTY_HUD, 1, 0, `SCORE:${String(state.score).padStart(3, "0")}`);
  hud = withHudText(hud, 13, 0, "A:HINT");
  if (state.dialogueOpen) {
    hud = drawDialogue(hud, HINT_WINDOW, WINDOW_TILE_BASE, HINT_TEXT, state.dialoguePage);
  }

  const scene: Scene = {
    tiles: TILE_BANK,
    backdrop: 3,
    background: {
      widthTiles: LIMITS.screenTilesX,
      heightTiles: LIMITS.screenTilesY,
      cells: ROOM_CELLS,
      scrollX: 0,
      scrollY: 0,
    },
    sprites: [
      ...buildGhostSprites(state),
      { x: state.candleX, y: state.candleY, tile: candleTile, flipX: false, flipY: false },
    ],
    hud,
  };

  renderScene(scene, fb);
  return fb;
}

function hash(state: GhostState): number {
  return hashWords([
    state.x,
    state.y,
    state.facingLeft ? 1 : 0,
    state.candleX,
    state.candleY,
    state.score,
    state.rng,
    state.frame,
    state.prevInput,
    state.dialogueOpen ? 1 : 0,
    state.dialoguePage,
  ]);
}

export const helloGhostSimulation: Simulation<GhostState> = {
  step,
  render,
  hash,
};
