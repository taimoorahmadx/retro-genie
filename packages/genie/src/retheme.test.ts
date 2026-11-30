import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  applyOps,
  type EditContext,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it } from "vitest";
import { createAssetLibrary, isBlankSprite, promptMenu } from "./asset-library";
import { SHELF_PICK_LINE } from "./genie-lines";
import { reTheme, startBase } from "./retheme";
import { runGenie } from "./run-genie";
import { SHELF_GAMES } from "./shelf-games";
import { DEFAULT_LIMITS, type GenieDeps } from "./types";

// Genie fix 2: level 2 switches to the seven Arcade Shelf games, and swap_art rethemes them with
// library sprites. These tests use the real shelf files and the real generated library.
const fromHere = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const readJson = (path: string): unknown => JSON.parse(readFileSync(fromHere(path), "utf8"));
const BASE_CTX = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns } as const;
const LIBRARY = createAssetLibrary(readJson("../generated/asset-library.json"));

const loadShelf = (id: string): ValidRecipe => {
  const result = validateRecipe(readJson(`../../../templates/shelf/${id}.json`), BASE_CTX);
  if (!result.ok) throw new Error(`shelf ${id} invalid: ${JSON.stringify(result.error)}`);
  return result.value;
};
const SHELF_IDS = SHELF_GAMES.map((game) => game.id);
const CTX: EditContext = {
  ...BASE_CTX,
  catalog: SHELF_IDS.map((id) => ({ id, recipe: loadShelf(id) })),
};
const FOREST = loadShelf("haunted-forest");
const MUNCHER = loadShelf("candy-muncher");

// biome-ignore lint/suspicious/noExplicitAny: test-only access to op values
type Any = any;

const applyAll = (current: ValidRecipe, ops: readonly unknown[]): ValidRecipe => {
  const applied = applyOps(current, ops, CTX);
  if (!applied.ok) throw new Error(`applyOps: ${JSON.stringify(applied.error)}`);
  return applied.value;
};

describe("shelf games known to the genie", () => {
  it("has a blurb for each of the seven shelf files, and no other id", () => {
    expect([...SHELF_IDS].sort()).toEqual(
      [
        "candy-muncher",
        "crypt-crawler",
        "ghost-flap",
        "graveyard-dash",
        "haunted-forest",
        "pumpkin-patch",
        "star-blaster",
      ].sort(),
    );
  });
});

describe("reTheme: swap_art", () => {
  const swap = (slot: string, sprite: string) => ({ type: "swap_art", slot, sprite });

  it("replaces a slot's frames with the library sprite and keeps the recipe valid", () => {
    const ops = reTheme(
      [{ type: "switch_template", templateId: "candy-muncher" }, swap("muncher_art", "cat.hero")],
      { base: MUNCHER, library: LIBRARY },
      { newTitle: null },
    ) as Any[];
    expect(ops.map((op) => op.type)).toEqual(["switch_template", "set", "set"]);
    const out = applyAll(FOREST, ops);
    const slot = out.artSlots.find((candidate) => candidate.id === "muncher_art");
    const sprite = LIBRARY.sprites.get("cat.hero");
    expect(slot?.frames).toHaveLength(sprite?.frames.length ?? -1);
    expect(slot?.frames.flat().every((id) => id.startsWith("lib_"))).toBe(true);
    // The tiles of the old hero art are gone, and every tile left is used.
    const used = new Set<string>([
      ...out.artSlots.flatMap((s) => s.frames.flat()),
      ...out.levels.flatMap((l) => [...l.legend.map((e) => e.tile), ...l.solidTiles]),
    ]);
    for (const asset of out.assets)
      if (asset.kind === "tile") expect(used.has(asset.id)).toBe(true);
  });

  it("drops a 16 px swap for the hero of a maze, where a big hero would be stuck", () => {
    const ops = reTheme(
      [swap("muncher_art", "bat.flap")],
      { base: MUNCHER, library: LIBRARY },
      { newTitle: null },
    );
    expect(ops).toEqual([]);
  });

  it("drops a swap with an unknown slot or an unknown sprite", () => {
    const ops = reTheme(
      [swap("no_such_art", "cat.hero"), swap("muncher_art", "no.such")],
      { base: MUNCHER, library: LIBRARY },
      { newTitle: null },
    );
    expect(ops).toEqual([]);
  });

  it("lets two slots share one sprite without a duplicate asset", () => {
    const ops = reTheme(
      [swap("muncher_art", "cat.hero"), swap("wisp_art", "cat.hero")],
      { base: MUNCHER, library: LIBRARY },
      { newTitle: null },
    );
    const out = applyAll(MUNCHER, ops);
    const ids = out.assets.map((asset) => asset.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps a tile that another slot or the level still uses", () => {
    const ops = reTheme(
      [swap("candy_art", "coin.spin")],
      { base: MUNCHER, library: LIBRARY },
      { newTitle: null },
    );
    const out = applyAll(MUNCHER, ops);
    expect(out.levels[0]?.legend.every((e) => out.assets.some((a) => a.id === e.tile))).toBe(true);
  });

  it("works on the current recipe when there is no start op", () => {
    const hero = FOREST.player.artSlot;
    const ops = reTheme(
      [swap(hero, "hero.forest_kid")],
      { base: FOREST, library: LIBRARY },
      { newTitle: null },
    );
    expect(() => applyAll(FOREST, ops)).not.toThrow();
  });

  it("does not change the recipe it reads", () => {
    const snapshot = structuredClone(MUNCHER);
    reTheme(
      [swap("muncher_art", "cat.hero")],
      { base: MUNCHER, library: LIBRARY },
      { newTitle: null },
    );
    expect(MUNCHER).toEqual(snapshot);
  });
});

describe("reTheme: title of a switched game", () => {
  it("sets the game's own title when the reply sets none", () => {
    const ops = reTheme(
      [{ type: "switch_template", templateId: "candy-muncher" }],
      { base: MUNCHER, library: LIBRARY },
      { newTitle: MUNCHER.title },
    ) as Any[];
    expect(ops.at(-1)).toEqual({ type: "set", path: ["title"], value: MUNCHER.title });
  });

  it("keeps the title the reply sets itself", () => {
    const own = { type: "set", path: ["title"], value: "Sweet Tooth" };
    const ops = reTheme(
      [{ type: "switch_template", templateId: "candy-muncher" }, own],
      { base: MUNCHER, library: LIBRARY },
      { newTitle: MUNCHER.title },
    );
    expect(ops.filter((op) => (op as Any).path?.[0] === "title")).toEqual([own]);
  });
});

describe("startBase", () => {
  const switchable = new Set(SHELF_IDS);

  it("uses the named game as the base", () => {
    const start = startBase(
      [{ type: "switch_template", templateId: "candy-muncher" }],
      FOREST,
      CTX.catalog,
      switchable,
    );
    expect(start.ok && start.base.templateId).toBe("candy-muncher");
  });

  it("uses the current recipe when there is no switch", () => {
    const start = startBase(
      [{ type: "set", path: ["title"], value: "x" }],
      FOREST,
      CTX.catalog,
      switchable,
    );
    expect(start.ok && start.base).toBe(FOREST);
  });

  it("rejects a game that is not switchable, with op_unknown_template", () => {
    const start = startBase(
      [{ type: "switch_template", templateId: "platform-coins" }],
      FOREST,
      CTX.catalog,
      new Set(["haunted-forest"]),
    );
    expect(start.ok).toBe(false);
  });
});

// ----- the whole pipeline -----

const envelope = (ops: unknown[], say = "Done!"): string =>
  JSON.stringify({ level: 2, ops, say, refusal: null });

const depsWith = (
  replies: string[],
  extra: Partial<GenieDeps> = {},
  seen: string[] = [],
): GenieDeps => {
  let call = 0;
  return {
    llm: async (prompt) => {
      seen.push(prompt.user);
      const reply = replies[Math.min(call, replies.length - 1)];
      call += 1;
      if (reply === undefined) throw new Error("no reply");
      return reply;
    },
    now: () => 0,
    systemPrompt: "system",
    ctx: CTX,
    library: LIBRARY,
    limits: DEFAULT_LIMITS,
    ...extra,
  };
};
const input = (wish: string) => ({
  wish,
  recipe: FOREST,
  maxLevel: 2 as const,
  deadlineAt: 60_000,
});

describe("runGenie: level 2 on the shelf", () => {
  it("switches to a shelf game, swaps its art, and gives a valid recipe", async () => {
    const ops = [
      { type: "switch_template", templateId: "candy-muncher" },
      { type: "swap_art", slot: "muncher_art", sprite: "cat.hero" },
      { type: "set", path: ["skin", "palette"], value: "bone_white" },
    ];
    const result = await runGenie(input("a cat eating candy"), depsWith([envelope(ops)]));
    expect(result.kind).toBe("ops");
    if (result.kind !== "ops") return;
    const out = applyAll(FOREST, result.ops);
    expect(out.templateId).toBe("candy-muncher");
    expect(out.title).toBe(MUNCHER.title);
    expect(out.entityDefs.length).toBe(MUNCHER.entityDefs.length);
  });

  it("leaves the shelf game itself untouched", async () => {
    const snapshot = structuredClone(MUNCHER);
    await runGenie(
      input("a cat eating candy"),
      depsWith([
        envelope([
          { type: "switch_template", templateId: "candy-muncher" },
          { type: "swap_art", slot: "muncher_art", sprite: "cat.hero" },
        ]),
      ]),
    );
    expect(loadShelf("candy-muncher")).toEqual(snapshot);
    expect(CTX.catalog.find((entry) => entry.id === "candy-muncher")?.recipe).toEqual(snapshot);
  });
});

describe("runGenie: shelf fallback", () => {
  const broken = ["not json", "not json", "not json"];

  it("is off unless the deployment turns it on", async () => {
    const result = await runGenie(input("Pac-Man in a haunted mansion"), depsWith(broken));
    expect(result.kind).toBe("refusal");
  });

  it("switches to the shelf game whose keywords match the wish", async () => {
    const deps = depsWith(broken, { shelfFallback: true });
    const result = await runGenie(input("Eat all the candy, avoid ghosts"), deps);
    expect(result.kind).toBe("ops");
    if (result.kind !== "ops") return;
    expect(result.level).toBe(2);
    expect(result.say).toBe(SHELF_PICK_LINE);
    expect(applyAll(FOREST, result.ops).templateId).toBe("candy-muncher");
  });

  it("picks the graveyard runner for a skeleton jumping over tombstones", async () => {
    const deps = depsWith(broken, { shelfFallback: true });
    const result = await runGenie(input("Skeleton jumping over tombstones"), deps);
    expect(result.kind).toBe("ops");
    if (result.kind !== "ops") return;
    expect(applyAll(FOREST, result.ops).templateId).toBe("graveyard-dash");
  });

  it("still answers with a game when the model never replies", async () => {
    const deps = depsWith([], { shelfFallback: true });
    const result = await runGenie(input("Bat dodging falling pumpkins"), deps);
    expect(result.kind).toBe("ops");
  });

  it("gives the fizzle line when no keyword matches, so a wish never turns into a game by luck", async () => {
    const deps = depsWith(broken, { shelfFallback: true });
    const result = await runGenie(input("zxcv qwerty"), deps);
    expect(result.kind).toBe("refusal");
  });

  it("keeps a refusal the model gave itself", async () => {
    const refusal = JSON.stringify({
      level: 2,
      ops: [],
      say: "",
      refusal: { reason: "Too scary for me.", offer: "How about a friendly ghost?" },
    });
    const deps = depsWith([refusal], { shelfFallback: true });
    const result = await runGenie(input("candy"), deps);
    expect(result.kind).toBe("refusal");
    if (result.kind === "refusal") expect(result.reason).toBe("Too scary for me.");
  });
});

describe("sprites that draw nothing", () => {
  it("finds the blank clock and no other sprite of the library", () => {
    const blank = [...LIBRARY.sprites.keys()].filter((id) => isBlankSprite(LIBRARY, id));
    expect(blank).toEqual(["clock.blank"]);
  });

  it("drops a swap_art to a blank sprite", () => {
    const ops = reTheme(
      [{ type: "swap_art", slot: "clock_art", sprite: "clock.blank" }],
      { base: MUNCHER, library: LIBRARY },
      { newTitle: null },
    );
    expect(ops).toEqual([]);
  });

  it("keeps blank sprites out of the menu the model reads", () => {
    expect(promptMenu(LIBRARY, true)).not.toContain("clock.blank");
    expect(promptMenu(LIBRARY, false)).not.toContain("clock.blank");
    expect(promptMenu(LIBRARY, false)).not.toContain(" tile");
    expect(promptMenu(LIBRARY, true)).toContain(" tile");
  });
});

describe("runGenie: steering toward the shelf", () => {
  const good = envelope([{ type: "switch_template", templateId: "graveyard-dash" }]);

  it("tells the model the nearest game when two keywords of the wish match it", async () => {
    const seen: string[] = [];
    await runGenie(input("Skeleton jumping over tombstones"), depsWith([good], {}, seen));
    expect(seen[0]).toContain("match the ready-made game graveyard-dash");
  });

  it("gives no hint when one keyword or none matches", async () => {
    const seen: string[] = [];
    await runGenie(input("a cat chasing lasers"), depsWith([good], {}, seen));
    expect(seen[0]).not.toContain("ready-made game");
  });

  it("gives no hint at level 1", async () => {
    const seen: string[] = [];
    await runGenie(
      { ...input("Skeleton jumping over tombstones"), maxLevel: 1 as const },
      depsWith([envelope([{ type: "set", path: ["title"], value: "X" }])], {}, seen),
    );
    expect(seen[0]).not.toContain("ready-made game");
  });

  it("does not accept a reply whose only op is a swap that does not fit, and says why on the retry", async () => {
    const seen: string[] = [];
    const levelOne = (ops: unknown[]): string =>
      JSON.stringify({ level: 1, ops, say: "Done!", refusal: null });
    const wrongSize = levelOne([
      { type: "swap_art", slot: FOREST.player.artSlot, sprite: "no.such_sprite" },
    ]);
    const fixed = levelOne([
      { type: "swap_art", slot: FOREST.player.artSlot, sprite: "hero.pumpkin_kid" },
    ]);
    const result = await runGenie(
      { ...input("make the hero a kid"), maxLevel: 1 as const },
      depsWith([wrongSize, fixed], {}, seen),
    );
    expect(seen).toHaveLength(2);
    expect(seen[1]).toContain("empty_reply");
    expect(seen[1]).toContain("not in the menu");
    expect(result.kind).toBe("ops");
    if (result.kind === "ops") expect(result.ops.length).toBeGreaterThan(0);
  });
});
