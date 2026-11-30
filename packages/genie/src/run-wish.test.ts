import { applyOps, type EditOp } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import type { DirectorForm } from "./director";
import { PIPELINE_REFUSAL_REASON, REMIX_REFUSAL_OFFER, REMIX_REFUSAL_REASON } from "./genie-lines";
import {
  type GenieMeta,
  runWish,
  type WishDeps,
  type WishInput,
  type WishResult,
  wishSeed,
} from "./run-wish";
import { baseRecipe, genreCtx, makeForm, realLibrary } from "./test-helpers/genre-kit";
import type { GenieLevel, LlmPrompt } from "./types";

// A fake Director, a fake game model and a fake clock stand in for the network and for time.

interface Harness {
  readonly directorCalls: { readonly prompt: LlmPrompt; readonly timeoutMs: number }[];
  readonly llmCalls: LlmPrompt[];
  readonly deps: WishDeps;
}

type Reply = string | DirectorForm | Error;

const harness = (replies: readonly Reply[], llmReply = ""): Harness => {
  const directorCalls: Harness["directorCalls"] = [];
  const llmCalls: LlmPrompt[] = [];
  const deps: WishDeps = {
    director: async (prompt, _schema, timeoutMs) => {
      directorCalls.push({ prompt, timeoutMs });
      const reply = replies[directorCalls.length - 1] ?? new Error("director down");
      if (reply instanceof Error) throw reply;
      return typeof reply === "string" ? reply : JSON.stringify(reply);
    },
    llm: async (prompt) => {
      llmCalls.push(prompt);
      return llmReply;
    },
    now: () => 0,
    systemPrompt: "SYSTEM PROMPT FOR TESTS",
    ctx: genreCtx(),
    library: realLibrary(),
  };
  return { directorCalls, llmCalls, deps };
};

const input = (wish: string, extra: Partial<WishInput> = {}): WishInput => ({
  wish,
  recipe: baseRecipe("haunted-forest"),
  maxLevel: 3,
  deadlineAt: 15_000,
  ...extra,
});

const run = (h: Harness, wish: string, extra: Partial<WishInput> = {}): Promise<WishResult> =>
  runWish(input(wish, extra), h.deps);

const SIX: readonly (readonly [string, DirectorForm])[] = [
  [
    "A frog catching flies near a swamp",
    makeForm({
      archetype: "catcher",
      setting: "swamp",
      title: "Swamp Snacks",
      hero: "frog",
      good: "fly",
      bad: "wasp",
    }),
  ],
  [
    "UFO dodging asteroids in deep space",
    makeForm({
      archetype: "flapper",
      setting: "space",
      title: "Star Drifter",
      hero: "ufo",
      good: "star",
      bad: "asteroid",
    }),
  ],
  [
    "A ninja finding a ruby in a castle",
    makeForm({
      archetype: "key_hunt",
      setting: "castle",
      title: "Ruby Quest",
      hero: "ninja",
      good: "ruby",
      bad: "guard",
    }),
  ],
  [
    "An explorer jumping over lava",
    makeForm({
      archetype: "platformer",
      setting: "lava",
      title: "Lava Leap",
      hero: "explorer",
      good: "gem",
      bad: "fireball",
      extras: ["timer"],
    }),
  ],
  [
    "A puppy in the snow",
    makeForm({
      archetype: "platformer",
      setting: "snow",
      title: "Snow Pup",
      hero: "puppy",
      good: "bone",
      bad: "snowman",
    }),
  ],
  [
    "A wizard shooting slime",
    makeForm({
      archetype: "shooter",
      setting: "castle",
      title: "Wizard Blast",
      hero: "wizard",
      good: "potion",
      bad: "slime",
      shot: "fireball",
    }),
  ],
];

const composedRecipe = (result: WishResult) => {
  if (result.kind !== "ops") throw new Error(`expected ops, got ${result.kind}`);
  const first = result.ops[0] as { type: string; recipe: Record<string, unknown> };
  expect(first.type).toBe("compose");
  return first.recipe as {
    title: string;
    skin: { palette: string };
    player: { abilities: string[]; projectileDef: string | null };
    entityDefs: { id: string }[];
  };
};

describe("runWish with a Director", () => {
  for (const [wish, form] of SIX) {
    it(`builds "${form.archetype}/${form.setting}" as one compose op with genie meta`, async () => {
      const h = harness([form]);
      const result = await run(h, wish);
      expect(result.kind).toBe("ops");
      if (result.kind !== "ops") return;
      expect(result.level).toBe(3);
      expect(result.ops).toHaveLength(1);
      expect(result.meta).toEqual({ calls: 1, codes: [] });
      expect(composedRecipe(result).title).toBe(form.title);
      expect(result.genie?.seed).toBe(wishSeed(wish));
      expect(result.genie?.form.archetype).toBe(form.archetype);
      expect(result.say.length).toBeLessThanOrEqual(60);
      expect(/^[\x20-\x7e]+$/.test(result.say)).toBe(true);
      // The pipeline already checked the ops against the current recipe, and so does this.
      expect(applyOps(baseRecipe("haunted-forest"), result.ops as EditOp[], genreCtx()).ok).toBe(
        true,
      );
      expect(h.llmCalls).toHaveLength(0);
    });
  }

  it("gives a wizard a shot and tells the player what art was missing", async () => {
    const wish = "A zorblax shooting slime";
    const form = { ...(SIX[5]?.[1] as DirectorForm), hero: "zorblax" };
    const result = await run(harness([form]), wish);
    const recipe = composedRecipe(result);
    expect(recipe.player.abilities).toContain("shoot");
    expect(recipe.player.projectileDef).not.toBeNull();
    expect(result.kind === "ops" && result.say).toContain("No zorblax");
  });

  it("applies the same wish to the same game", async () => {
    const wish = "A frog catching flies near a swamp";
    const form = SIX[0]?.[1] as DirectorForm;
    const a = await run(harness([form]), wish);
    const b = await run(harness([form]), wish);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("refuses with the Director's words, at level 2", async () => {
    const h = harness([
      makeForm({
        intent: "refuse",
        refusalReason: "That one is too scary for me.",
        refusalOffer: "A friendly ghost game?",
      }),
    ]);
    const result = await run(h, "something awful");
    expect(result).toEqual({
      kind: "refusal",
      level: 2,
      reason: "That one is too scary for me.",
      offer: "A friendly ghost game?",
      meta: { calls: 1, codes: [] },
    });
  });

  it("uses fixed words when the Director refuses without any", async () => {
    const result = await run(harness([makeForm({ intent: "refuse" })]), "no");
    expect(result.kind === "refusal" && result.reason).toBe(PIPELINE_REFUSAL_REASON);
  });

  it("tries a second time after a reply it cannot read, and not a third", async () => {
    const h = harness(["not json", "{}", SIX[0]?.[1] as DirectorForm]);
    const result = await run(h, "frog catching flies");
    expect(h.directorCalls).toHaveLength(2);
    expect(result.meta.calls).toBe(2);
    expect(result.meta.codes).toEqual(["bad_reply", "bad_reply"]);
    // Both replies failed, so the keyword path made the game.
    expect(result.kind).toBe("ops");
  });

  it("takes the second reply when the first one failed", async () => {
    const h = harness([new Error("boom"), SIX[1]?.[1] as DirectorForm]);
    const result = await run(h, "UFO in space");
    expect(result.kind === "ops" && result.genie?.form.archetype).toBe("flapper");
    expect(result.meta).toEqual({ calls: 2, codes: ["llm_failed"] });
  });

  it("caps each call at 10 seconds, and at the time left", async () => {
    const h = harness([new Error("slow")]);
    await run(h, "frog catching flies", { deadlineAt: 4_000 });
    expect(h.directorCalls[0]?.timeoutMs).toBe(4_000);
    const h2 = harness([new Error("slow")]);
    await run(h2, "frog catching flies");
    expect(h2.directorCalls[0]?.timeoutMs).toBe(10_000);
  });

  it("makes no call once the deadline has passed", async () => {
    const h = harness([SIX[0]?.[1] as DirectorForm]);
    const result = await run(h, "frog catching flies", { deadlineAt: 0 });
    expect(h.directorCalls).toHaveLength(0);
    expect(result.meta.calls).toBe(0);
  });

  it("sends the previous form to the Director on an edit", async () => {
    const previousForm = SIX[0]?.[1] as DirectorForm;
    const h = harness([makeForm({ ...previousForm, intent: "edit", title: "Bigger Swamp" })]);
    await run(h, "make it bigger", { previous: { form: previousForm, seed: 7 } });
    expect(h.directorCalls[0]?.prompt.user).toContain("PREVIOUS_FORM");
  });
});

describe("runWish edits", () => {
  const editForm = makeForm({ intent: "edit", archetype: "catcher", title: "Swamp Snacks" });
  const LEVEL1_REPLY = JSON.stringify({
    level: 1,
    ops: [{ type: "set", path: ["title"], value: "Retitled" }],
    say: "Retitled!",
    refusal: null,
  });

  it("hands an edit with no previous game to runGenie, capped at level 2", async () => {
    const h = harness([editForm], LEVEL1_REPLY);
    const result = await run(h, "call it Retitled");
    expect(h.llmCalls).toHaveLength(1);
    expect(result.kind).toBe("ops");
    if (result.kind !== "ops") return;
    expect(result.level).toBe(1);
    expect(result.ops).toEqual([{ type: "set", path: ["title"], value: "Retitled" }]);
    expect(result.genie).toBeUndefined();
  });

  it("hands a new game to runGenie when level 3 is not allowed", async () => {
    const h = harness([SIX[0]?.[1] as DirectorForm], LEVEL1_REPLY);
    const maxLevel: GenieLevel = 2;
    const result = await run(h, "a frog catching flies", { maxLevel });
    expect(h.llmCalls).toHaveLength(1);
    expect(h.llmCalls[0]?.user).toContain("level 2");
    expect(result.genie).toBeUndefined();
  });

  it("rebuilds an edit with the previous seed, at level 1", async () => {
    const h = harness([editForm]);
    const previous = { form: SIX[0]?.[1] as DirectorForm, seed: 4242 };
    const result = await run(h, "make it faster", { previous });
    expect(result.kind).toBe("ops");
    if (result.kind !== "ops") return;
    expect(result.level).toBe(1);
    expect(result.genie?.seed).toBe(4242);
    expect(result.genie?.form.intent).toBe("edit");
    expect(h.llmCalls).toHaveLength(0);
  });
});

describe("runWish with an invalid previous form", () => {
  const editForm = makeForm({ intent: "edit", archetype: "catcher", title: "Swamp Snacks" });
  const LEVEL1_REPLY = JSON.stringify({
    level: 1,
    ops: [{ type: "set", path: ["title"], value: "Retitled" }],
    say: "Retitled!",
    refusal: null,
  });
  it("takes the old edit path and never sends the bad form to the Director", async () => {
    const h = harness([editForm], LEVEL1_REPLY);
    const bad = { form: { archetype: "not_a_game" }, seed: 4242 } as unknown as GenieMeta;
    const result = await run(h, "make it faster", { previous: bad });
    expect(h.directorCalls[0]?.prompt.user).not.toContain("PREVIOUS_FORM");
    expect(h.llmCalls).toHaveLength(1);
    expect(result.kind).toBe("ops");
    if (result.kind !== "ops") return;
    expect(result.genie).toBeUndefined();
    expect(result.ops).toEqual([{ type: "set", path: ["title"], value: "Retitled" }]);
  });
  it("takes the old path for a seed that is not a 32-bit integer", async () => {
    const h = harness([editForm], LEVEL1_REPLY);
    const bad = { form: SIX[0]?.[1], seed: -5 } as unknown as GenieMeta;
    const result = await run(h, "make it faster", { previous: bad });
    expect(result.genie).toBeUndefined();
    expect(h.llmCalls).toHaveLength(1);
  });
  it("does not repeat art notes the player already had", async () => {
    const previousForm = SIX[0]?.[1] as DirectorForm;
    const h = harness([makeForm({ ...previousForm, intent: "edit", say: "Faster flies!" })]);
    const result = await run(h, "faster flies", { previous: { form: previousForm, seed: 7 } });
    expect(result.kind === "ops" && result.say).toBe("Faster flies!");
  });
});
describe("runWish without a Director reply", () => {
  const down = (): Harness => harness([new Error("down"), new Error("down")]);

  it("makes a catcher from the keywords of the wish, in the setting it names", async () => {
    const result = await run(down(), "A frog catching flies near a swamp");
    expect(result.kind).toBe("ops");
    if (result.kind !== "ops") return;
    expect(result.level).toBe(3);
    expect(composedRecipe(result).skin.palette).toBe("swamp_green");
    expect(result.genie?.form.archetype).toBe("catcher");
    expect(result.meta.codes).toEqual(["llm_failed", "llm_failed"]);
  });

  it('makes a shooter from "shoot the bad guys"', async () => {
    const result = await run(down(), "shoot the bad guys");
    expect(result.kind).toBe("ops");
    expect(composedRecipe(result).player.abilities).toContain("shoot");
    expect(result.kind === "ops" && result.genie?.form.archetype).toBe("shooter");
  });

  it("picks nouns that the library has art for", async () => {
    const result = await run(down(), "a cat shooting pumpkins for pizza in the graveyard");
    expect(result.kind).toBe("ops");
    if (result.kind !== "ops") return;
    const form = result.genie?.form;
    expect(form?.setting).toBe("graveyard");
    expect(form?.hero).toBe("cat");
    // A setting word is the place, never a noun.
    expect([form?.hero, form?.good, form?.bad, form?.shot]).not.toContain("graveyard");
    expect(form?.good).not.toBe("");
    expect(form?.bad).not.toBe("");
  });

  it("returns no reply when the wish has no keyword", async () => {
    const result = await run(down(), "something wonderful");
    expect(result.kind).toBe("no_reply");
    expect(result.genie).toBeUndefined();
  });

  it("never turns an unsafe wish into a game", async () => {
    const result = await run(down(), "shoot the kids with a gun");
    expect(result.kind).toBe("refusal");
  });

  it("does not throw when the model and the director both misbehave", async () => {
    const h = harness([new Error("a"), "garbage"]);
    await expect(run(h, "zzz")).resolves.toMatchObject({ kind: "no_reply" });
  });
});

describe("wishSeed", () => {
  it("is FNV-1a 32 of the lowercased, trimmed wish", () => {
    expect(wishSeed("")).toBe(0x811c9dc5);
    expect(wishSeed("a")).toBe(0xe40c292c);
    expect(wishSeed("  A  ")).toBe(wishSeed("a"));
    expect(wishSeed("Frog")).toBe(wishSeed("frog"));
    expect(wishSeed("frog")).not.toBe(wishSeed("toad"));
    expect(Number.isInteger(wishSeed("héllo ☃"))).toBe(true);
  });
});

// Remix mode (D-125): inside an open game the genie only edits that game. It never composes a new
// one, and it never changes the genre of a game the Director made.
describe("runWish remix mode (maxLevel below 3)", () => {
  const LEVEL1_REPLY = JSON.stringify({
    level: 1,
    ops: [{ type: "set", path: ["title"], value: "Retitled" }],
    say: "Retitled!",
    refusal: null,
  });
  const catcher = SIX[0]?.[1] as DirectorForm;
  const previous = { form: catcher, seed: 4242 };
  const hasCompose = (result: WishResult): boolean =>
    result.kind === "ops" && result.ops.some((op) => op.type === "compose");

  it("RM-P1: with no previous game, never emits compose or switch_template, whatever the Director says", async () => {
    for (const [wish, form] of SIX) {
      for (const intent of ["new_game", "edit"] as const) {
        const h = harness([{ ...form, intent }], LEVEL1_REPLY);
        const result = await run(h, wish, { maxLevel: 1 });
        expect(hasCompose(result), `${wish} as ${intent}`).toBe(false);
        expect(result.kind === "ops" && result.genie, wish).toBeFalsy();
        if (result.kind === "ops") {
          expect(result.ops.some((op) => op.type === "switch_template")).toBe(false);
        }
      }
    }
  });
  it("sends a remix with no previous game straight to the game model at level 1, with no Director call", async () => {
    const h = harness([SIX[1]?.[1] as DirectorForm], LEVEL1_REPLY);
    const result = await run(h, "put a ufo in it", { maxLevel: 1 });
    expect(h.directorCalls).toHaveLength(0);
    expect(h.llmCalls).toHaveLength(1);
    expect(h.llmCalls[0]?.user).toContain("Highest level allowed: 1");
    expect(result.kind).toBe("ops");
    if (result.kind === "ops") expect(result.level).toBe(1);
  });
  it("RM-P1: with a previous game, an edit keeps the archetype and rebuilds at level 1", async () => {
    const h = harness([makeForm({ ...catcher, intent: "edit", hero: "ufo" })]);
    const result = await run(h, "put a ufo in it", { maxLevel: 1, previous });
    expect(result.kind).toBe("ops");
    if (result.kind !== "ops") return;
    expect(result.level).toBe(1);
    expect(result.genie?.form.archetype).toBe(catcher.archetype);
    expect(result.genie?.form.hero).toBe("ufo");
    expect(result.genie?.seed).toBe(4242);
  });
  it("RM-P1: with a previous game, no Director form ever changes the archetype", async () => {
    for (const [wish, form] of SIX) {
      for (const intent of ["new_game", "edit"] as const) {
        const h = harness([{ ...form, intent }]);
        const result = await run(h, wish, { maxLevel: 1, previous });
        if (result.kind === "ops") {
          expect(result.genie?.form.archetype, `${wish} as ${intent}`).toBe(catcher.archetype);
        } else {
          expect(result.kind, `${wish} as ${intent}`).toBe("refusal");
        }
      }
    }
  });
  it("refuses in the haunted voice when the Director picks another genre", async () => {
    const h = harness([makeForm({ ...(SIX[1]?.[1] as DirectorForm), intent: "new_game" })]);
    const result = await run(h, "make me a space game", { maxLevel: 1, previous });
    expect(result.kind).toBe("refusal");
    if (result.kind !== "refusal") return;
    expect(result.reason).toBe(REMIX_REFUSAL_REASON);
    expect(result.offer).toBe(REMIX_REFUSAL_OFFER);
    expect(h.llmCalls).toHaveLength(0);
  });
  it("treats new_game with the same archetype as an edit", async () => {
    const h = harness([makeForm({ ...catcher, intent: "new_game", bad: "bat" })]);
    const result = await run(h, "bats instead", { maxLevel: 1, previous });
    expect(result.kind).toBe("ops");
    if (result.kind !== "ops") return;
    expect(result.level).toBe(1);
    expect(result.genie?.form.intent).toBe("edit");
    expect(result.genie?.form.archetype).toBe(catcher.archetype);
  });
  it("tells the Director to keep the game type, outside the data blocks", async () => {
    const h = harness([makeForm({ ...catcher, intent: "edit" })]);
    await run(h, "make it faster", { maxLevel: 1, previous });
    const user = h.directorCalls[0]?.prompt.user ?? "";
    expect(user).toContain("REMIX MODE");
    expect(user.indexOf("REMIX MODE")).toBeGreaterThan(user.indexOf("<<<END WISH>>>"));
  });
  it("leaves compose mode alone: level 3 still gets no remix hint", async () => {
    const h = harness([SIX[1]?.[1] as DirectorForm]);
    await run(h, "UFO in space");
    expect(h.directorCalls[0]?.prompt.user).not.toContain("REMIX MODE");
  });
});
