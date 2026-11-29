import { BUTTON, checkSimulationContract, createFramebuffer, runFrames } from "@retrogenie/console";
import { frozenStep, isCodeCartridge } from "@retrogenie/devkit";
import { lcgLog } from "@retrogenie/devkit/testing";
import { describe, expect, it } from "vitest";
import artSource from "./art.ts?raw";
import { FX_ONE, GEMS_TO_WIN, PLAY_BOTTOM, PLAY_TOP, SCREEN_W, STARTING_LIVES } from "./game";
import gameSource from "./game.ts?raw";
import { cartridge, type DrifterState } from "./index";
import indexSource from "./index.ts?raw";

const sim = cartridge.simulation;

function fresh(): DrifterState {
  return cartridge.initial(1);
}

// A quiet board: no rocks, so only the behavior under test matters.
function empty(overrides: Partial<DrifterState> = {}): DrifterState {
  return { ...fresh(), rocks: [], ...overrides };
}

describe("moon-drifter cartridge", () => {
  it("exports a valid CodeCartridge", () => {
    expect(isCodeCartridge(cartridge)).toBe(true);
  });

  it("initial(1) is deterministic and different seeds differ", () => {
    expect(cartridge.initial(1)).toEqual(cartridge.initial(1));
    expect(cartridge.initial(2)).not.toEqual(cartridge.initial(1));
  });

  it("starts alive and still, with full lives and no score", () => {
    const s = fresh();
    expect(s.phase).toBe("play");
    expect(s.lives).toBe(STARTING_LIVES);
    expect(s.score).toBe(0);
    expect(s.vx).toBe(0);
    expect(s.vy).toBe(0);
  });

  it("left and right rotate the ship in opposite directions", () => {
    const s0 = empty({ angle: 100 });
    expect(sim.step(s0, BUTTON.right).state.angle).toBeGreaterThan(100);
    expect(sim.step(s0, BUTTON.left).state.angle).toBeLessThan(100);
  });

  it("the angle wraps around one turn", () => {
    const s = sim.step(empty({ angle: 0 }), BUTTON.left).state;
    expect(s.angle).toBeGreaterThanOrEqual(0);
    expect(s.angle).toBeLessThan(256);
    expect(s.angle).toBeGreaterThan(128);
  });

  it("thrust pushes along the heading (up at angle 0, right at angle 64)", () => {
    const up = sim.step(empty({ angle: 0 }), BUTTON.a).state;
    expect(up.vy).toBeLessThan(0);
    expect(up.vx).toBe(0);
    const right = sim.step(empty({ angle: 64 }), BUTTON.a).state;
    expect(right.vx).toBeGreaterThan(0);
    expect(Math.abs(right.vy)).toBeLessThanOrEqual(1);
  });

  it("keeps drifting after the thrust stops (inertia)", () => {
    let s = empty({ angle: 64 });
    for (let i = 0; i < 10; i++) s = sim.step(s, BUTTON.a).state;
    const vx = s.vx;
    expect(vx).toBeGreaterThan(0);
    const x0 = s.x;
    s = sim.step(s, 0).state;
    expect(s.vx).toBe(vx);
    expect(s.x).not.toBe(x0);
  });

  it("speed never passes the cap", () => {
    let s = empty({ angle: 64 });
    for (let i = 0; i < 400; i++) s = sim.step(s, BUTTON.a).state;
    expect(s.vx).toBeLessThanOrEqual(2 * FX_ONE);
    expect(s.vx).toBeGreaterThan(0);
  });

  it("flying off the right edge reappears on the left", () => {
    const s0 = empty({ x: (SCREEN_W - 1) * FX_ONE, vx: 2 * FX_ONE, vy: 0 });
    const s1 = sim.step(s0, 0).state;
    expect(s1.x).toBeLessThan(8 * FX_ONE);
    expect(s1.x).toBeGreaterThanOrEqual(0);
  });

  it("flying off the top reappears at the bottom, and the other way round", () => {
    const up = sim.step(empty({ y: PLAY_TOP * FX_ONE, vy: -2 * FX_ONE, vx: 0 }), 0).state;
    expect(up.y).toBeGreaterThan((PLAY_BOTTOM - 8) * FX_ONE);
    expect(up.y).toBeLessThan(PLAY_BOTTOM * FX_ONE);
    const down = sim.step(empty({ y: (PLAY_BOTTOM - 1) * FX_ONE, vy: 2 * FX_ONE, vx: 0 }), 0).state;
    expect(down.y).toBeGreaterThanOrEqual(PLAY_TOP * FX_ONE);
    expect(down.y).toBeLessThan((PLAY_TOP + 8) * FX_ONE);
  });

  it("touching a gem scores, moves the gem, and plays a sound", () => {
    const s0 = empty({ gemX: 76, gemY: 68 });
    const before = s0.score;
    const { state, audio } = sim.step({ ...s0, x: 76 * FX_ONE, y: 68 * FX_ONE }, 0);
    expect(state.score).toBe(before + 1);
    expect([state.gemX, state.gemY]).not.toEqual([76, 68]);
    expect(audio.length).toBeGreaterThan(0);
  });

  it("collecting enough gems wins the game", () => {
    const s0 = empty({ score: GEMS_TO_WIN - 1, gemX: 76, gemY: 68 });
    const { state } = sim.step({ ...s0, x: 76 * FX_ONE, y: 68 * FX_ONE }, 0);
    expect(state.phase).toBe("won");
  });

  it("hitting a rock costs a life, recentres the ship, and gives a short grace period", () => {
    const rock = { x: 76 * FX_ONE, y: 68 * FX_ONE, vx: 0, vy: 0 };
    const s0 = { ...fresh(), rocks: [rock], x: 76 * FX_ONE, y: 68 * FX_ONE, gemX: 8, gemY: 24 };
    const s1 = sim.step(s0, 0).state;
    expect(s1.lives).toBe(STARTING_LIVES - 1);
    expect(s1.invuln).toBeGreaterThan(0);
    expect(s1.vx).toBe(0);
    expect(s1.vy).toBe(0);
    // While the grace period runs, the same rock does no more harm.
    const s2 = sim.step({ ...s1, rocks: [rock], x: rock.x, y: rock.y }, 0).state;
    expect(s2.lives).toBe(s1.lives);
  });

  it("losing the last life ends the game, and A starts a new run", () => {
    const rock = { x: 76 * FX_ONE, y: 68 * FX_ONE, vx: 0, vy: 0 };
    const s0 = { ...fresh(), lives: 1, rocks: [rock], x: rock.x, y: rock.y, gemX: 8, gemY: 24 };
    const lost = sim.step(s0, 0).state;
    expect(lost.phase).toBe("lost");
    expect(lost.lives).toBe(0);
    // Held buttons do nothing on the end screen. A fresh press restarts.
    const idle = sim.step({ ...lost, prevInput: BUTTON.a }, BUTTON.a).state;
    expect(idle.phase).toBe("lost");
    const again = sim.step({ ...lost, prevInput: 0 }, BUTTON.a).state;
    expect(again.phase).toBe("play");
    expect(again.lives).toBe(STARTING_LIVES);
    expect(again.score).toBe(0);
  });

  it("a gem and a rock count as touching across the screen seam", () => {
    const gem = sim.step({ ...empty({ gemX: 2, gemY: 68 }), x: 158 * FX_ONE, y: 68 * FX_ONE }, 0);
    expect(gem.state.score).toBe(1);
    const rock = { x: 2 * FX_ONE, y: 68 * FX_ONE, vx: 0, vy: 0 };
    const hit = sim.step(
      { ...fresh(), rocks: [rock], x: 158 * FX_ONE, y: 68 * FX_ONE, gemX: 60, gemY: 100 },
      0,
    );
    expect(hit.state.lives).toBe(STARTING_LIVES - 1);
  });

  it("rocks drift and wrap too", () => {
    const rock = { x: (SCREEN_W - 1) * FX_ONE, y: 100 * FX_ONE, vx: 2 * FX_ONE, vy: 0 };
    const s = sim.step({ ...fresh(), rocks: [rock], x: 8 * FX_ONE, y: 30 * FX_ONE }, 0).state;
    const moved = s.rocks[0];
    expect(moved).toBeDefined();
    expect(moved?.x ?? SCREEN_W * FX_ONE).toBeLessThan(8 * FX_ONE);
  });

  it("thrust starts and stops an engine sound", () => {
    const start = sim.step(empty(), BUTTON.a);
    expect(start.audio.some((e) => e.type === "note_on")).toBe(true);
    const stop = sim.step(start.state, 0);
    expect(stop.audio.some((e) => e.type === "note_off")).toBe(true);
  });

  it("600 frames of lcgLog give the same hashes twice", () => {
    const log = lcgLog(600, 42);
    const runA = runFrames(sim, cartridge.initial(1), log, { checkpointEvery: 60 });
    const runB = runFrames(sim, cartridge.initial(1), log, { checkpointEvery: 60 });
    expect(runA.checkpoints).toEqual(runB.checkpoints);
  });

  it("passes checkSimulationContract with no violations", () => {
    const violations = checkSimulationContract(sim, () => cartridge.initial(1), lcgLog(120, 7), {
      checkpointEvery: 30,
    });
    expect(violations).toEqual([]);
  });

  it("frozenStep over 600 frames reports no mutation", () => {
    const log = lcgLog(600, 99);
    const frozen = frozenStep(sim);
    let state = cartridge.initial(1);
    for (let i = 0; i < log.length; i++) {
      state = frozen.step(state, log[i] ?? 0).state;
    }
    expect(state.frame).toBe(600);
  });

  it("renders a non-blank frame, and a different one after the ship turns", () => {
    const a = createFramebuffer();
    sim.render(fresh(), a);
    const first = a[0];
    expect(a.some((px) => px !== first)).toBe(true);
    const b = createFramebuffer();
    sim.render({ ...fresh(), angle: 64 }, b);
    expect(Array.from(b)).not.toEqual(Array.from(a));
  });

  it("imports only @retrogenie/console, @retrogenie/devkit, relative cartridge files, and library JSON", () => {
    const importRe = /^\s*import\s+[\s\S]*?from\s+["']([^"']+)["'];?/gm;
    const sources: Record<string, string> = {
      "index.ts": indexSource,
      "game.ts": gameSource,
      "art.ts": artSource,
    };
    for (const [file, src] of Object.entries(sources)) {
      for (const match of src.matchAll(importRe)) {
        const spec = match[1] ?? "";
        const allowed =
          spec === "@retrogenie/console" ||
          spec === "@retrogenie/devkit" ||
          spec.startsWith("./") ||
          (spec.includes("assets/library/") && spec.endsWith(".json"));
        expect(allowed, `Disallowed import '${spec}' in ${file}`).toBe(true);
      }
    }
  });
});
