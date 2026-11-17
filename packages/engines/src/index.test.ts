// Pins the public entry: the named exports, the `simulation` object, the rngNext re-export, and the
// rule that createGame takes only a validated recipe.
// Spec: game-schema-and-template-system, task 5.1. Requirements 7.1, 7.2, 7.3, 7.4.
import { checkSimulationContract, rngNext as consoleRngNext } from "@retrogenie/console";
import { arbRecipe } from "@retrogenie/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import * as engines from "./index";
import { renderGame } from "./scene";
import { createGame, hashGameState } from "./state";
import { stepGame } from "./step";

function sampleRecipe() {
  const [recipe] = fc.sample(arbRecipe, { numRuns: 1, seed: 7 });
  if (!recipe) throw new Error("arbRecipe produced no sample");
  return recipe;
}

describe("@retrogenie/engines entry", () => {
  it("exports the engine functions", () => {
    expect(engines.createGame).toBe(createGame);
    expect(engines.stepGame).toBe(stepGame);
    expect(engines.renderGame).toBe(renderGame);
    expect(engines.hashGameState).toBe(hashGameState);
    expect(typeof engines.compileRecipe).toBe("function");
  });

  it("builds `simulation` from step, render, and hash", () => {
    expect(engines.simulation.step).toBe(stepGame);
    expect(engines.simulation.render).toBe(renderGame);
    expect(engines.simulation.hash).toBe(hashGameState);
  });

  it("re-exports the console's rngNext unchanged", () => {
    expect(engines.rngNext).toBe(consoleRngNext);
    expect(engines.rngNext(12345)).toStrictEqual(consoleRngNext(12345));
  });

  it("does not export the hash version or the engine version word", () => {
    const names = Object.keys(engines);
    expect(names.some((name) => /hash_?version|engine_?version/i.test(name))).toBe(false);
  });

  it("passes the console's simulation contract check", () => {
    const recipe = sampleRecipe();
    const inputs = Uint8Array.from({ length: 40 }, (_, i) => (i * 37) & 0xff);
    const violations = checkSimulationContract(
      engines.simulation,
      () => createGame(recipe, 11),
      inputs,
      { checkpointEvery: 5 },
    );
    expect(violations).toEqual([]);
  });
});

describe("createGame typing", () => {
  it("rejects a plain object that was not validated", () => {
    // Never called: this pins the typecheck only.
    const rejectsPlainObject = () => {
      // @ts-expect-error a plain object is not a ValidRecipe
      return createGame({}, 1);
    };
    expect(typeof rejectsPlainObject).toBe("function");
  });
});
