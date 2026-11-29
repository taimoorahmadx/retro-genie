import {
  type AudioEvent,
  type ButtonName,
  CHANNEL,
  createFramebuffer,
  type Framebuffer,
  fxCos,
  fxSin,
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
import {
  FLAME_FRAMES,
  GEM_FRAMES,
  MOON_TILES,
  ROCK_TILE,
  SHIP_TILES,
  SPACE_TILE,
  STAR_A_TILE,
  STAR_B_TILE,
  TILE_BANK,
} from "./art";

// Positions and velocities are fixed point: 256 units make one pixel (FX_ONE).
// Angles use the console's trig table: 256 steps per turn, 0 is up, 64 is right.
export const FX_ONE = 256;
export const SCREEN_W = LIMITS.screenWidth;
// Rows 0-1 hold the score line and row 17 holds the controls hint, so the sky is between.
export const PLAY_TOP = 16;
export const PLAY_BOTTOM = 136;
export const GEMS_TO_WIN = 10;
export const STARTING_LIVES = 3;

const TURN_STEP = 4;
const THRUST = 20;
const MAX_SPEED = 2 * FX_ONE;
const GRACE_FRAMES = 90;
const START_X = 76 * FX_ONE;
const START_Y = 68 * FX_ONE;
const GEM_PICKUP = 7;
const ROCK_HIT = 6;
const PLAY_SPAN = PLAY_BOTTOM - PLAY_TOP;
const ROCK_STARTS: readonly (readonly [number, number])[] = [
  [16, 24],
  [140, 40],
  [24, 110],
  [128, 100],
];

export type Phase = "play" | "won" | "lost";

export interface Rock {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
}

export interface DrifterState {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly angle: number;
  readonly thrusting: boolean;
  readonly rocks: readonly Rock[];
  readonly gemX: number;
  readonly gemY: number;
  readonly score: number;
  readonly lives: number;
  readonly invuln: number;
  readonly phase: Phase;
  readonly gemTone: number;
  readonly hitTone: number;
  readonly rng: number;
  readonly frame: number;
  readonly prevInput: number;
}

const EMPTY_HUD = new Uint16Array(LIMITS.screenTilesX * LIMITS.screenTilesY).fill(HUD_EMPTY);

// Stars and the moon never move, so the sky is built once and only read afterwards.
const SKY_CELLS = (() => {
  const w = LIMITS.screenTilesX;
  const h = LIMITS.screenTilesY;
  const cells = new Uint8Array(w * h);
  for (let row = 0; row < h; row++) {
    for (let col = 0; col < w; col++) {
      const h11 = (col * 7 + row * 13 + col * row * 3) % 11;
      cells[row * w + col] = h11 === 0 ? STAR_A_TILE : h11 === 5 ? STAR_B_TILE : SPACE_TILE;
    }
  }
  MOON_TILES.forEach((pair, r) => {
    pair.forEach((tile, c) => {
      cells[(4 + r) * w + (15 + c)] = tile;
    });
  });
  return cells;
})();

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// Positive modulo on one axis so the ship and rocks come back on the other side.
function wrap(value: number, min: number, span: number): number {
  const rel = (((value - min) % span) + span) % span;
  return min + rel;
}

function wrapX(x: number): number {
  return wrap(x, 0, SCREEN_W * FX_ONE);
}

function wrapY(y: number): number {
  return wrap(y, PLAY_TOP * FX_ONE, PLAY_SPAN * FX_ONE);
}

// Q8 times a small integer, cut toward zero so left and right feel the same.
function scale(a: number, b: number): number {
  return Math.trunc((a * b) / FX_ONE);
}

// Shortest distance on one wrapped axis, so things on both sides of the seam still touch.
function wrapDelta(a: number, b: number, span: number): number {
  const d = Math.abs(a - b);
  return Math.min(d, span - d);
}

function justPressed(input: number, prevInput: number, button: ButtonName): boolean {
  return isDown(input, button) && !isDown(prevInput, button);
}

function nextGem(rng: number): { readonly x: number; readonly y: number; readonly rng: number } {
  const [v1, s1] = rngNext(rng);
  const [v2, s2] = rngNext(s1);
  return {
    x: 8 + ((v1 >>> 0) % 137),
    y: 20 + ((v2 >>> 0) % 100),
    rng: s2,
  };
}

function newRun(rngIn: number, frame: number, prevInput: number): DrifterState {
  let rng = rngIn;
  const rocks: Rock[] = [];
  for (const [px, py] of ROCK_STARTS) {
    const [v1, s1] = rngNext(rng);
    const [v2, s2] = rngNext(s1);
    rng = s2;
    const sx = (v1 & 1) === 0 ? -1 : 1;
    const sy = (v2 & 1) === 0 ? -1 : 1;
    rocks.push({
      x: px * FX_ONE,
      y: py * FX_ONE,
      vx: sx * (50 + (((v1 >>> 1) >>> 0) % 90)),
      vy: sy * (50 + (((v2 >>> 1) >>> 0) % 90)),
    });
  }
  const gem = nextGem(rng);
  return {
    x: START_X,
    y: START_Y,
    vx: 0,
    vy: 0,
    angle: 0,
    thrusting: false,
    rocks,
    gemX: gem.x,
    gemY: gem.y,
    score: 0,
    lives: STARTING_LIVES,
    invuln: 0,
    phase: "play",
    gemTone: 0,
    hitTone: 0,
    rng: gem.rng,
    frame,
    prevInput,
  };
}

export function initialState(seed: number): DrifterState {
  const normalizedSeed = seed >>> 0 === 0 ? 1 : seed >>> 0;
  return newRun(normalizedSeed, 0, 0);
}

// A tone note is switched off when its timer runs out.
function tickTone(timer: number, channel: 0 | 1, audio: AudioEvent[]): number {
  if (timer <= 0) return 0;
  const left = timer - 1;
  if (left === 0) audio.push({ type: "note_off", channel });
  return left;
}

function step(state: DrifterState, rawInput: number): StepResult<DrifterState> {
  const input = toSimMask(rawInput);
  const audio: AudioEvent[] = [];
  let gemTone = tickTone(state.gemTone, CHANNEL.pulse1, audio);
  let hitTone = tickTone(state.hitTone, CHANNEL.pulse2, audio);

  if (state.phase !== "play") {
    if (state.thrusting) audio.push({ type: "note_off", channel: CHANNEL.noise });
    if (justPressed(input, state.prevInput, "a")) {
      return {
        state: { ...newRun(state.rng, state.frame + 1, input), gemTone, hitTone },
        audio,
      };
    }
    return {
      state: {
        ...state,
        thrusting: false,
        gemTone,
        hitTone,
        frame: state.frame + 1,
        prevInput: input,
      },
      audio,
    };
  }

  let angle = state.angle;
  if (isDown(input, "left")) angle -= TURN_STEP;
  if (isDown(input, "right")) angle += TURN_STEP;
  angle &= 255;

  const thrusting = isDown(input, "a");
  let vx = state.vx;
  let vy = state.vy;
  if (thrusting) {
    vx = clamp(vx + scale(fxSin(angle), THRUST), -MAX_SPEED, MAX_SPEED);
    vy = clamp(vy - scale(fxCos(angle), THRUST), -MAX_SPEED, MAX_SPEED);
  }
  if (thrusting && !state.thrusting) {
    audio.push({ type: "note_on", channel: CHANNEL.noise, pitch: 300, volume: 5 });
  } else if (!thrusting && state.thrusting) {
    audio.push({ type: "note_off", channel: CHANNEL.noise });
  }

  let x = wrapX(state.x + vx);
  let y = wrapY(state.y + vy);
  const rocks = state.rocks.map((r) => ({
    x: wrapX(r.x + r.vx),
    y: wrapY(r.y + r.vy),
    vx: r.vx,
    vy: r.vy,
  }));
  let invuln = Math.max(0, state.invuln - 1);

  let score = state.score;
  let lives = state.lives;
  let phase: Phase = "play";
  let gemX = state.gemX;
  let gemY = state.gemY;
  let rng = state.rng;
  let outVx = vx;
  let outVy = vy;
  let outAngle = angle;

  const px = x >> 8;
  const py = y >> 8;
  if (wrapDelta(px, gemX, SCREEN_W) < GEM_PICKUP && wrapDelta(py, gemY, PLAY_SPAN) < GEM_PICKUP) {
    score += 1;
    const gem = nextGem(rng);
    gemX = gem.x;
    gemY = gem.y;
    rng = gem.rng;
    const won = score >= GEMS_TO_WIN;
    audio.push({
      type: "note_on",
      channel: CHANNEL.pulse1,
      pitch: won ? 1700 : 1408,
      volume: 12,
    });
    gemTone = won ? 40 : 10;
    if (won) phase = "won";
  }

  if (phase === "play" && invuln === 0) {
    const hit = rocks.some(
      (r) =>
        wrapDelta(px, r.x >> 8, SCREEN_W) < ROCK_HIT &&
        wrapDelta(py, r.y >> 8, PLAY_SPAN) < ROCK_HIT,
    );
    if (hit) {
      lives -= 1;
      x = START_X;
      y = START_Y;
      outVx = 0;
      outVy = 0;
      outAngle = 0;
      invuln = GRACE_FRAMES;
      audio.push({ type: "note_on", channel: CHANNEL.pulse2, pitch: 400, volume: 14 });
      hitTone = lives === 0 ? 60 : 24;
      if (lives === 0) phase = "lost";
    }
  }

  const stillThrusting = phase === "play" && thrusting;
  if (!stillThrusting && thrusting) audio.push({ type: "note_off", channel: CHANNEL.noise });

  return {
    state: {
      x,
      y,
      vx: outVx,
      vy: outVy,
      angle: outAngle,
      thrusting: stillThrusting,
      rocks,
      gemX,
      gemY,
      score,
      lives,
      invuln,
      phase,
      gemTone,
      hitTone,
      rng,
      frame: state.frame + 1,
      prevInput: input,
    },
    audio,
  };
}

function render(state: DrifterState, target?: Framebuffer): Framebuffer {
  const fb = target ?? createFramebuffer();
  const sprites: Sprite[] = [];

  const gemTile = GEM_FRAMES[(state.frame >> 3) % GEM_FRAMES.length] ?? 0;
  sprites.push({ x: state.gemX, y: state.gemY, tile: gemTile, flipX: false, flipY: false });
  for (const r of state.rocks) {
    sprites.push({ x: r.x >> 8, y: r.y >> 8, tile: ROCK_TILE, flipX: false, flipY: false });
  }

  const blink = state.invuln > 0 && ((state.frame >> 2) & 1) === 1;
  if (state.phase !== "lost" && !blink) {
    const shipX = state.x >> 8;
    const shipY = state.y >> 8;
    const heading = ((state.angle + 8) >> 4) & 15;
    sprites.push({
      x: shipX,
      y: shipY,
      tile: SHIP_TILES[heading] ?? 0,
      flipX: false,
      flipY: false,
    });
    if (state.thrusting) {
      const flameTile = FLAME_FRAMES[(state.frame >> 1) % FLAME_FRAMES.length] ?? 0;
      sprites.push({
        x: shipX - (scale(fxSin(state.angle), 7 * FX_ONE) >> 8),
        y: shipY + (scale(fxCos(state.angle), 7 * FX_ONE) >> 8),
        tile: flameTile,
        flipX: false,
        flipY: false,
      });
    }
  }

  const gems = String(state.score).padStart(2, "0");
  let hud = withHudText(EMPTY_HUD, 1, 0, `GEMS:${gems}/${GEMS_TO_WIN} LIVES:${state.lives}`);
  hud = withHudText(hud, 1, 17, "<> TURN   A THRUST");
  if (state.phase === "won") {
    hud = withHudText(hud, 3, 7, "ALL GEMS HOME!");
    hud = withHudText(hud, 3, 9, "A: PLAY AGAIN");
  } else if (state.phase === "lost") {
    hud = withHudText(hud, 5, 7, "SHIP LOST");
    hud = withHudText(hud, 3, 9, "A: PLAY AGAIN");
  }

  const scene: Scene = {
    tiles: TILE_BANK,
    backdrop: 3,
    background: {
      widthTiles: LIMITS.screenTilesX,
      heightTiles: LIMITS.screenTilesY,
      cells: SKY_CELLS,
      scrollX: 0,
      scrollY: 0,
    },
    sprites,
    hud,
  };
  renderScene(scene, fb);
  return fb;
}

function hash(state: DrifterState): number {
  const words: number[] = [
    state.x,
    state.y,
    state.vx,
    state.vy,
    state.angle,
    state.thrusting ? 1 : 0,
    state.gemX,
    state.gemY,
    state.score,
    state.lives,
    state.invuln,
    state.phase === "play" ? 0 : state.phase === "won" ? 1 : 2,
    state.gemTone,
    state.hitTone,
    state.rng,
    state.frame,
    state.prevInput,
  ];
  for (const r of state.rocks) words.push(r.x, r.y, r.vx, r.vy);
  return hashWords(words);
}

export const moonDrifterSimulation: Simulation<DrifterState> = {
  step,
  render,
  hash,
};
