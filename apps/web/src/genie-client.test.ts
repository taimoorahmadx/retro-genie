// Spec: ai-edit-pipeline, task 1.7. Requirements 4.11, 7.1, 7.3 to 7.7 (design C9).
// handleWish and createWishRunner run in Node with an injected post, online, and fake timers.
import { matchPreset } from "@retrogenie/genie";
import { SCHEMA_LIMITS, type ValidRecipe } from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canSend,
  createWishRunner,
  handleWish,
  type WishDeps,
  type WishOutcome,
} from "./genie-client";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

// The real matcher stays in place. The spy only records calls, and one test overrides one return.
vi.mock("@retrogenie/genie", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@retrogenie/genie")>();
  return { ...actual, matchPreset: vi.fn(actual.matchPreset) };
});

const OFFLINE_LINE = "The genie is napping. Try a quick wish below!";
const SIGNAL_LINE = "The spirits lost the signal. Try again?";
const FIZZLED_LINE = "My magic fizzled. Try wishing another way?";
const RATE_LINE = "The genie needs a breather. Try again soon.";
const TOO_BIG_LINE = "That wish is too big for me. Try a smaller one?";
const EMPTY_LINE = "Whisper me a wish first!";
const DONE_LINE = "Wish granted! Take a look.";
const SPOOKY_PALETTE_LINE = "The colors went spooky. Lovely!";
const TIMEOUT_MS = 15_000;

const { seeds } = loadLegacySeeds();
const catalog = seeds.map((seed) => ({ id: seed.id, recipe: seed.recipe }));
const seed = seeds.find((entry) => entry.id === "haunted-forest-runner");
if (!seed) throw new Error("seed haunted-forest-runner is missing");
const recipe: ValidRecipe = seed.recipe;

type Post = WishDeps["post"];
type PostReply = Awaited<ReturnType<Post>>;

const reply = (status: number, body: unknown): PostReply => ({
  status,
  json: () => Promise.resolve(body),
});

const okBody = (ops: unknown[], say = "Done!", level: 1 | 2 | 3 = 1) => ({
  level,
  ops,
  say,
  refusal: null,
});

const goodOps = [{ type: "set", path: ["world", "gravity"], value: 24 }];
// An op that parses but points at a path the recipe does not have, so applyOps rejects it.
const badOps = [{ type: "set", path: ["world", "nope"], value: 1 }];

function makeDeps(post: Post, online = true): WishDeps {
  return {
    ctx: { catalog, limits: SCHEMA_LIMITS, sizeFns: standInSizeFns },
    online: () => online,
    post,
    timeoutMs: TIMEOUT_MS,
  };
}

function expectUnchanged(
  outcome: WishOutcome | null,
  reason: "empty" | "offline" | "refused" | "failed",
  say: string,
): void {
  expect(outcome).not.toBeNull();
  expect(outcome).toMatchObject({ changed: false, reason, say });
  expect(outcome?.recipe).toBe(recipe);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(matchPreset).mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("handleWish: empty wish and presets", () => {
  it("returns reason empty for an empty or whitespace-only wish, with no matcher and no post", async () => {
    const post = vi.fn<Post>();
    for (const wish of ["", "   ", "\n\t "]) {
      const outcome = await handleWish(wish, recipe, makeDeps(post));
      expectUnchanged(outcome, "empty", EMPTY_LINE);
    }
    expect(post).not.toHaveBeenCalled();
    expect(vi.mocked(matchPreset)).not.toHaveBeenCalled();
  });

  it("applies a preset on the device with no post call", async () => {
    const post = vi.fn<Post>();
    const outcome = await handleWish("spooky palette", recipe, makeDeps(post));
    expect(post).not.toHaveBeenCalled();
    expect(outcome.changed).toBe(true);
    if (!outcome.changed) return;
    expect(outcome.source).toBe("preset");
    expect(outcome.say).toBe(SPOOKY_PALETTE_LINE);
    expect(outcome.recipe.skin.palette).toBe("haunted_purple");
    // The input recipe is never edited in place.
    expect(recipe.skin.palette).toBe("graveyard_green");
  });

  it("applies a preset while offline", async () => {
    const post = vi.fn<Post>();
    const outcome = await handleWish("Low  Gravity", recipe, makeDeps(post, false));
    expect(post).not.toHaveBeenCalled();
    expect(outcome).toMatchObject({ changed: true, source: "preset" });
  });

  it("returns failed, and does not fall through to post, when preset ops are rejected", async () => {
    vi.mocked(matchPreset).mockReturnValueOnce([
      { type: "set", path: ["world", "nope"], value: 1 },
    ]);
    const post = vi.fn<Post>();
    const outcome = await handleWish("low gravity", recipe, makeDeps(post));
    expectUnchanged(outcome, "failed", FIZZLED_LINE);
    expect(post).not.toHaveBeenCalled();
  });
});

describe("handleWish: offline", () => {
  it("makes no post call when offline and no preset matches", async () => {
    const post = vi.fn<Post>();
    const outcome = await handleWish("a castle in the sky", recipe, makeDeps(post, false));
    expectUnchanged(outcome, "offline", OFFLINE_LINE);
    expect(post).not.toHaveBeenCalled();
  });
});

describe("handleWish: request", () => {
  it("posts the wish, the recipe, and maxLevel 3 in compose mode, with an abort signal", async () => {
    const post = vi.fn<Post>().mockResolvedValue(reply(200, okBody(goodOps)));
    await handleWish("make it floaty please", recipe, makeDeps(post), undefined, "compose");
    expect(post).toHaveBeenCalledTimes(1);
    const [body, signal] = post.mock.calls[0] ?? [];
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(body))).toEqual({
      wish: "make it floaty please",
      recipe: JSON.parse(JSON.stringify(recipe)),
      maxLevel: 3,
    });
  });
});

describe("handleWish: remix mode (D-125)", () => {
  it("posts maxLevel 1 by default and in edit mode, so a wish never composes a new game", async () => {
    for (const mode of [undefined, "edit" as const]) {
      const post = vi.fn<Post>().mockResolvedValue(reply(200, okBody(goodOps)));
      await handleWish("put a ufo in it", recipe, makeDeps(post), undefined, mode);
      const [body] = post.mock.calls[0] ?? [];
      expect(JSON.parse(String(body)).maxLevel).toBe(1);
    }
  });
  it("passes the mode through the runner", async () => {
    const post = vi.fn<Post>().mockResolvedValue(reply(200, okBody(goodOps)));
    const runner = createWishRunner(makeDeps(post));
    await runner.run("a castle in the sky", recipe, undefined, "compose");
    const [body] = post.mock.calls[0] ?? [];
    expect(JSON.parse(String(body)).maxLevel).toBe(3);
  });
});
describe("handleWish: status codes", () => {
  it.each([
    [429, RATE_LINE],
    [400, TOO_BIG_LINE],
    [413, TOO_BIG_LINE],
    [500, SIGNAL_LINE],
    [504, SIGNAL_LINE],
  ])("maps status %i to its genie line and leaves the recipe unchanged", async (status, line) => {
    const post = vi
      .fn<Post>()
      .mockResolvedValue(reply(status, { error: { code: "internal_error" } }));
    const outcome = await handleWish("a castle in the sky", recipe, makeDeps(post));
    expectUnchanged(outcome, "failed", line);
  });

  it("gives the signal line when post throws", async () => {
    const post = vi.fn<Post>().mockRejectedValue(new Error("network down"));
    const outcome = await handleWish("a castle in the sky", recipe, makeDeps(post));
    expectUnchanged(outcome, "failed", SIGNAL_LINE);
  });
});

describe("handleWish: 15 s abort", () => {
  it("aborts the call at 15 s and gives the signal line", async () => {
    let seen: AbortSignal | undefined;
    const post = vi.fn<Post>(
      (_body, signal) =>
        new Promise<PostReply>((_resolve, reject) => {
          seen = signal;
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const pending = handleWish("a castle in the sky", recipe, makeDeps(post));
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);
    expect(seen?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen?.aborted).toBe(true);
    expectUnchanged(await pending, "failed", SIGNAL_LINE);
  });
});

describe("handleWish: reply body", () => {
  it.each([
    ["an unknown shape", { hello: "world" }],
    ["a missing refusal key", { level: 1, ops: [], say: "hi" }],
    ["a level out of range", { level: 9, ops: [], say: "hi", refusal: null }],
    ["a non-object body", "nope"],
    ["null", null],
  ])("gives failed for an invalid body: %s", async (_name, body) => {
    const post = vi.fn<Post>().mockResolvedValue(reply(200, body));
    const outcome = await handleWish("a castle in the sky", recipe, makeDeps(post));
    expectUnchanged(outcome, "failed", SIGNAL_LINE);
  });

  it("gives failed when the body is not JSON", async () => {
    const post = vi.fn<Post>().mockResolvedValue({
      status: 200,
      json: () => Promise.reject(new SyntaxError("bad json")),
    });
    const outcome = await handleWish("a castle in the sky", recipe, makeDeps(post));
    expectUnchanged(outcome, "failed", SIGNAL_LINE);
  });

  it("shows the reason and the offer for a refusal", async () => {
    const body = {
      level: 1,
      ops: [],
      say: "",
      refusal: { reason: "I cannot build that one.", offer: "Want a spooky palette instead?" },
    };
    const post = vi.fn<Post>().mockResolvedValue(reply(200, body));
    const outcome = await handleWish("a scary thing", recipe, makeDeps(post));
    expectUnchanged(outcome, "refused", "I cannot build that one.");
    expect(outcome).toMatchObject({ offer: "Want a spooky palette instead?" });
  });
});

describe("handleWish: device applyOps", () => {
  it("applies valid ops and returns the new recipe with the model line and level", async () => {
    const post = vi
      .fn<Post>()
      .mockResolvedValue(reply(200, okBody(goodOps, "Whoosh, so floaty!", 2)));
    const outcome = await handleWish("make me floaty", recipe, makeDeps(post));
    expect(outcome.changed).toBe(true);
    if (!outcome.changed) return;
    expect(outcome.source).toBe("genie");
    expect(outcome.level).toBe(2);
    expect(outcome.say).toBe("Whoosh, so floaty!");
    expect(outcome.recipe.world.gravity).toBe(24);
    expect(recipe.world.gravity).toBe(48);
  });

  it("uses the done line when the model say line is empty", async () => {
    const post = vi.fn<Post>().mockResolvedValue(reply(200, okBody(goodOps, "")));
    const outcome = await handleWish("make me floaty", recipe, makeDeps(post));
    expect(outcome).toMatchObject({ changed: true, source: "genie", say: DONE_LINE });
  });

  it("clips a long model line to textLengthMax", async () => {
    const long = "x".repeat(SCHEMA_LIMITS.textLengthMax + 40);
    const post = vi.fn<Post>().mockResolvedValue(reply(200, okBody(goodOps, long)));
    const outcome = await handleWish("make me floaty", recipe, makeDeps(post));
    expect(outcome.changed).toBe(true);
    expect(outcome.say.length).toBeLessThanOrEqual(SCHEMA_LIMITS.textLengthMax);
  });

  it("leaves the recipe unchanged, with no reboot outcome, when applyOps rejects the ops", async () => {
    const post = vi.fn<Post>().mockResolvedValue(reply(200, okBody(badOps)));
    const outcome = await handleWish("make me floaty", recipe, makeDeps(post));
    expectUnchanged(outcome, "failed", FIZZLED_LINE);
    expect(outcome.changed).toBe(false);
  });

  it("discards all ops when one op of several is rejected", async () => {
    const post = vi.fn<Post>().mockResolvedValue(reply(200, okBody([...goodOps, ...badOps])));
    const outcome = await handleWish("make me floaty", recipe, makeDeps(post));
    expectUnchanged(outcome, "failed", FIZZLED_LINE);
    expect(recipe.world.gravity).toBe(48);
  });
});

describe("createWishRunner", () => {
  it("returns null for a second run in the same tick and calls neither matchPreset nor post for it", async () => {
    let release: (value: PostReply) => void = () => {};
    const post = vi.fn<Post>(
      () =>
        new Promise<PostReply>((resolve) => {
          release = resolve;
        }),
    );
    const runner = createWishRunner(makeDeps(post));
    expect(runner.isPending()).toBe(false);

    const first = runner.run("a castle in the sky", recipe);
    const second = runner.run("low gravity", recipe);
    expect(runner.isPending()).toBe(true);
    expect(await second).toBeNull();

    await vi.advanceTimersByTimeAsync(0);
    // Only the first wish reached the matcher and the route.
    expect(vi.mocked(matchPreset)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(matchPreset)).toHaveBeenCalledWith("a castle in the sky", recipe);
    expect(post).toHaveBeenCalledTimes(1);

    release(reply(200, okBody(goodOps)));
    expect(await first).toMatchObject({ changed: true, source: "genie" });
    expect(vi.mocked(matchPreset)).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("returns null for a run started later while one is still pending", async () => {
    let release: (value: PostReply) => void = () => {};
    const post = vi.fn<Post>(
      () =>
        new Promise<PostReply>((resolve) => {
          release = resolve;
        }),
    );
    const runner = createWishRunner(makeDeps(post));
    const first = runner.run("a castle in the sky", recipe);
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(matchPreset).mockClear();

    expect(await runner.run("low gravity", recipe)).toBeNull();
    expect(vi.mocked(matchPreset)).not.toHaveBeenCalled();
    expect(post).toHaveBeenCalledTimes(1);

    release(reply(200, okBody(goodOps)));
    await first;
  });

  it("clears the pending flag after a finished wish, so the next run works", async () => {
    const post = vi.fn<Post>().mockResolvedValue(reply(200, okBody(goodOps)));
    const runner = createWishRunner(makeDeps(post));
    await runner.run("a castle in the sky", recipe);
    expect(runner.isPending()).toBe(false);
    const next = await runner.run("another wish", recipe);
    expect(next).not.toBeNull();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("clears the pending flag after a failed wish", async () => {
    const post = vi.fn<Post>().mockRejectedValue(new Error("network down"));
    const runner = createWishRunner(makeDeps(post));
    expectUnchanged(await runner.run("a castle in the sky", recipe), "failed", SIGNAL_LINE);
    expect(runner.isPending()).toBe(false);
    expect(await runner.run("a castle in the sky", recipe)).not.toBeNull();
  });

  it("clears the pending flag after an aborted wish", async () => {
    const post = vi.fn<Post>(
      (_body, signal) =>
        new Promise<PostReply>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const runner = createWishRunner(makeDeps(post));
    const pending = runner.run("a castle in the sky", recipe);
    expect(runner.isPending()).toBe(true);
    await vi.advanceTimersByTimeAsync(TIMEOUT_MS);
    expectUnchanged(await pending, "failed", SIGNAL_LINE);
    expect(runner.isPending()).toBe(false);
  });

  it("returns an empty outcome, not null, for an empty wish when idle", async () => {
    const post = vi.fn<Post>();
    const runner = createWishRunner(makeDeps(post));
    expectUnchanged(await runner.run("  ", recipe), "empty", EMPTY_LINE);
    expect(runner.isPending()).toBe(false);
  });
});

describe("canSend", () => {
  it("is false for empty and whitespace-only text", () => {
    expect(canSend("", false)).toBe(false);
    expect(canSend("   ", false)).toBe(false);
    expect(canSend("\n\t ", false)).toBe(false);
  });

  it("is false while pending, even with text", () => {
    expect(canSend("low gravity", true)).toBe(false);
    expect(canSend("", true)).toBe(false);
  });

  it("is true for non-blank text when nothing is pending", () => {
    expect(canSend("low gravity", false)).toBe(true);
    expect(canSend("  a  ", false)).toBe(true);
  });
});
