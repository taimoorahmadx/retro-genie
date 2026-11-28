import { BUTTON, checkSimulationContract, createFramebuffer, runFrames } from "@retrogenie/console";
import { frozenStep, isCodeCartridge } from "@retrogenie/devkit";
import { lcgLog } from "@retrogenie/devkit/testing";
import { describe, expect, it } from "vitest";
import artSource from "./art.ts?raw";
import gameSource from "./game.ts?raw";
import { cartridge } from "./index";
import indexSource from "./index.ts?raw";

describe("hello-ghost cartridge", () => {
  it("exports a valid CodeCartridge", () => {
    expect(isCodeCartridge(cartridge)).toBe(true);
  });

  it("initial(1) is deterministic", () => {
    expect(cartridge.initial(1)).toEqual(cartridge.initial(1));
  });

  it("moving with the D-pad changes the ghost position", () => {
    const s0 = cartridge.initial(1);
    const { state: s1 } = cartridge.simulation.step(s0, BUTTON.right);
    expect(s1.x).toBeGreaterThan(s0.x);

    const { state: s2 } = cartridge.simulation.step(s0, BUTTON.down);
    expect(s2.y).toBeGreaterThan(s0.y);
  });

  it("collecting a candle raises the score", () => {
    let state = cartridge.initial(1);
    const startScore = state.score;

    for (let i = 0; i < 200 && state.score === startScore; i++) {
      let mask = 0;
      const ghostCenterX = state.x + 8;
      const ghostCenterY = state.y + 8;
      const candleCenterX = state.candleX + 4;
      const candleCenterY = state.candleY + 4;
      if (ghostCenterX < candleCenterX) mask |= BUTTON.right;
      if (ghostCenterX > candleCenterX) mask |= BUTTON.left;
      if (ghostCenterY < candleCenterY) mask |= BUTTON.down;
      if (ghostCenterY > candleCenterY) mask |= BUTTON.up;
      state = cartridge.simulation.step(state, mask).state;
    }

    expect(state.score).toBeGreaterThan(startScore);
  });

  it("pages the hint dialogue by state", () => {
    const s0 = cartridge.initial(1);
    expect(s0.dialogueOpen).toBe(false);

    // Press A to open dialogue at page 0.
    const s1 = cartridge.simulation.step(s0, BUTTON.a).state;
    expect(s1.dialogueOpen).toBe(true);
    expect(s1.dialoguePage).toBe(0);

    // Release A, then press A again to advance to page 1.
    const s2 = cartridge.simulation.step(s1, 0).state;
    const s3 = cartridge.simulation.step(s2, BUTTON.a).state;
    expect(s3.dialogueOpen).toBe(true);
    expect(s3.dialoguePage).toBe(1);

    // Press B to close dialogue.
    const s4 = cartridge.simulation.step(s3, BUTTON.b).state;
    expect(s4.dialogueOpen).toBe(false);
  });

  it("600 frames of lcgLog give the same hashes twice", () => {
    const log = lcgLog(600, 42);
    const runA = runFrames(cartridge.simulation, cartridge.initial(1), log, {
      checkpointEvery: 60,
    });
    const runB = runFrames(cartridge.simulation, cartridge.initial(1), log, {
      checkpointEvery: 60,
    });
    expect(runA.checkpoints).toEqual(runB.checkpoints);
  });

  it("passes checkSimulationContract with no violations", () => {
    const violations = checkSimulationContract(
      cartridge.simulation,
      () => cartridge.initial(1),
      lcgLog(120, 7),
      { checkpointEvery: 30 },
    );
    expect(violations).toEqual([]);
  });

  it("frozenStep over 600 frames reports no mutation", () => {
    const log = lcgLog(600, 99);
    const sim = frozenStep(cartridge.simulation);
    let state = cartridge.initial(1);
    for (let i = 0; i < log.length; i++) {
      state = sim.step(state, log[i] ?? 0).state;
    }
    expect(state.frame).toBe(600);
  });

  it("renders a non-blank frame", () => {
    const fb = createFramebuffer();
    cartridge.simulation.render(cartridge.initial(1), fb);
    const first = fb[0];
    expect(fb.some((px) => px !== first)).toBe(true);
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
