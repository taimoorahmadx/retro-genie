// D-112: the genie field in the request body and in the reply.
import { SCHEMA_LIMITS, type ValidRecipe } from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it } from "vitest";
import { handleWish, type WishDeps } from "./genie-client";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

const { seeds } = loadLegacySeeds();
const catalog = seeds.map((seed) => ({ id: seed.id, recipe: seed.recipe }));
const recipe: ValidRecipe = (seeds[0] as { recipe: ValidRecipe }).recipe;
const form = {
  intent: "new_game",
  archetype: "shooter",
  setting: "forest",
  title: "Slime Zap",
  hero: "wizard",
  good: "",
  bad: "slime",
  shot: "fireball",
  counterLabel: "score",
  extras: [],
  pace: "normal",
  goalCount: 15,
  say: "Zap them!",
  refusalReason: "",
  refusalOffer: "",
};
const goodOps = [{ type: "set", path: ["world", "gravity"], value: 24 }];

function harness(body: unknown) {
  const sent: unknown[] = [];
  const deps: WishDeps = {
    ctx: { catalog, limits: SCHEMA_LIMITS, sizeFns: standInSizeFns },
    online: () => true,
    post: async (text) => {
      sent.push(JSON.parse(text));
      return { status: 200, json: async () => body };
    },
    timeoutMs: 1000,
  };
  return { deps, sent };
}

describe("genie field", () => {
  it("is stored from a reply that has it", async () => {
    const h = harness({
      level: 3,
      ops: goodOps,
      say: "Done!",
      refusal: null,
      genie: { form, seed: 9 },
    });
    const outcome = await handleWish("a wizard shooting slimes", recipe, h.deps);
    expect(outcome.changed && outcome.genie?.seed).toBe(9);
    expect(outcome.changed && outcome.genie?.form).toMatchObject({ archetype: "shooter" });
  });
  it("is absent from an old-path reply", async () => {
    const h = harness({ level: 1, ops: goodOps, say: "Done!", refusal: null });
    const outcome = await handleWish("a wizard shooting slimes", recipe, h.deps);
    expect(outcome.changed && outcome.genie).toBeFalsy();
  });
  it("is sent with the next wish only when given", async () => {
    const h = harness({ level: 1, ops: goodOps, say: "Done!", refusal: null });
    await handleWish("make the slimes faster", recipe, h.deps, { form, seed: 9 });
    await handleWish("make the slimes faster", recipe, h.deps);
    expect(h.sent[0]).toMatchObject({ genie: { seed: 9 } });
    expect(h.sent[1]).not.toHaveProperty("genie");
  });
});
