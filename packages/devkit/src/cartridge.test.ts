import { createFramebuffer, DEFAULT_PALETTE_ID, type Simulation } from "@retrogenie/console";
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { describe, expect, it, vi } from "vitest";
import {
  CODE_CARTRIDGE_KIND,
  type CodeCartridge,
  defineCartridge,
  isCodeCartridge,
} from "./cartridge";

interface TestState {
  readonly frame: number;
}

function makeSimulation(): Simulation<TestState> {
  return {
    step: (state) => ({ state: { frame: state.frame + 1 }, audio: [] }),
    render: (_state, target) => target ?? createFramebuffer(),
    hash: (state) => state.frame,
  };
}

function makeValidCartridge(): CodeCartridge<TestState> {
  return defineCartridge({
    title: "TEST CART",
    paletteId: DEFAULT_PALETTE_ID,
    simulation: makeSimulation(),
    initial: () => ({ frame: 0 }),
  });
}

describe("CodeCartridge", () => {
  it("defineCartridge sets kind to CODE_CARTRIDGE_KIND", () => {
    const sim = makeSimulation();
    const initial = () => ({ frame: 0 });
    const cart = defineCartridge({
      title: "TEST CART",
      paletteId: DEFAULT_PALETTE_ID,
      simulation: sim,
      initial,
    });
    expect(cart.kind).toBe(CODE_CARTRIDGE_KIND);
    expect(cart.title).toBe("TEST CART");
    expect(cart.paletteId).toBe(DEFAULT_PALETTE_ID);
    expect(cart.simulation).toBe(sim);
    expect(cart.initial).toBe(initial);
  });

  it("isCodeCartridge accepts a valid cartridge including max-length title", () => {
    expect(isCodeCartridge(makeValidCartridge())).toBe(true);
    const maxTitleCart = defineCartridge({
      title: "A".repeat(SCHEMA_LIMITS.titleLengthMax),
      paletteId: DEFAULT_PALETTE_ID,
      simulation: makeSimulation(),
      initial: () => ({ frame: 0 }),
    });
    expect(isCodeCartridge(maxTitleCart)).toBe(true);
  });

  it.each([null, undefined, 42, "cartridge", true])(
    "isCodeCartridge rejects non-object %s",
    (value) => {
      expect(isCodeCartridge(value)).toBe(false);
    },
  );

  it("isCodeCartridge rejects missing or wrong kind", () => {
    const valid = makeValidCartridge();
    const { kind: _kind, ...withoutKind } = valid;
    expect(isCodeCartridge(withoutKind)).toBe(false);
    expect(isCodeCartridge({ ...valid, kind: "wrong.kind" })).toBe(false);
  });

  it.each(["step", "render", "hash"] as const)(
    "isCodeCartridge rejects simulation without %s",
    (missingKey) => {
      const valid = makeValidCartridge();
      const sim = { ...valid.simulation } as Record<string, unknown>;
      delete sim[missingKey];
      expect(isCodeCartridge({ ...valid, simulation: sim })).toBe(false);
    },
  );

  it("isCodeCartridge rejects non-function initial", () => {
    const valid = makeValidCartridge();
    expect(isCodeCartridge({ ...valid, initial: { frame: 0 } })).toBe(false);
  });

  it("isCodeCartridge rejects empty title or title over titleLengthMax", () => {
    const valid = makeValidCartridge();
    expect(isCodeCartridge({ ...valid, title: "" })).toBe(false);
    expect(isCodeCartridge({ ...valid, title: "A".repeat(SCHEMA_LIMITS.titleLengthMax + 1) })).toBe(
      false,
    );
  });

  it("isCodeCartridge rejects unknown paletteId", () => {
    const valid = makeValidCartridge();
    expect(isCodeCartridge({ ...valid, paletteId: "nonexistent_palette" })).toBe(false);
  });

  it("isCodeCartridge never calls any function it inspects", () => {
    const step = vi.fn(() => {
      throw new Error("step should not be called");
    });
    const render = vi.fn(() => {
      throw new Error("render should not be called");
    });
    const hash = vi.fn(() => {
      throw new Error("hash should not be called");
    });
    const initial = vi.fn(() => {
      throw new Error("initial should not be called");
    });

    const cart = defineCartridge({
      title: "SPY CART",
      paletteId: DEFAULT_PALETTE_ID,
      simulation: { step, render, hash },
      initial,
    });

    expect(isCodeCartridge(cart)).toBe(true);
    expect(step).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
    expect(hash).not.toHaveBeenCalled();
    expect(initial).not.toHaveBeenCalled();
  });
});
