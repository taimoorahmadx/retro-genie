// Tests for the shelf and pattern catalogs, with injected modules and options (design C7, C8).
// Spec: arcade-shelf, task 4.3. Requirements 4.1, 4.2, 4.4, 7.6, 8.4.
import { describe, expect, it } from "vitest";
import patternIndexText from "../../../templates/patterns/_index.json?raw";
import {
  loadPatternCatalog,
  loadSeedCatalog,
  loadShelfTemplates,
  orderSeeds,
  SHELF_ORDER,
} from "./seed-catalog";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

const base = loadLegacySeeds().seeds[0];
if (!base) throw new Error("legacy fixtures are missing");
const baseRecipe = base.recipe;

const SHELF = "../../../templates/shelf/";
const PATTERNS = "../../../templates/patterns/";

// A valid recipe under a new id, built from a frozen legacy fixture.
function recipeNamed(id: string, title = "Fixture Game"): unknown {
  return { ...baseRecipe, templateId: id, title };
}

function playtests(...rows: [id: string, verdict: string, review: string][]): string {
  const lines = [
    "| Template id | Date (YYYY-MM-DD) | Tester | Verdict (ship, fix, cut) | Fun checklist notes | Content review (pass or fail) |",
    "|---|---|---|---|---|---|",
    ...rows.map(
      ([id, verdict, review]) => `| ${id} | 2026-11-22 | Sam | ${verdict} | ok | ${review} |`,
    ),
  ];
  return lines.join("\n");
}

const PLAYTEST_TEXT = playtests(
  ["ghost-flap", "ship", "pass"],
  ["pumpkin-patch", "fix", "pass"],
  ["candy-muncher", "ship", "fail"],
  ["graveyard-dash", "ship", "pass"],
);

const shelfModules = {
  [`${SHELF}pumpkin-patch.json`]: recipeNamed("pumpkin-patch", "Pumpkin Patch"),
  [`${SHELF}ghost-flap.json`]: recipeNamed("ghost-flap", "Ghost Flap"),
  [`${SHELF}candy-muncher.json`]: recipeNamed("candy-muncher", "Candy Muncher"),
  [`${SHELF}graveyard-dash.json`]: recipeNamed("graveyard-dash", "Graveyard Dash"),
  [`${SHELF}haunted-forest.json`]: recipeNamed("haunted-forest", "Haunted Forest"),
};

describe("loadSeedCatalog (shelf games)", () => {
  it("in production lists only the shipped games, with shipped set to true", () => {
    const { seeds, rejected } = loadSeedCatalog(shelfModules, {
      playtests: PLAYTEST_TEXT,
      dev: false,
    });
    expect(rejected).toEqual([]);
    expect(seeds.map((seed) => seed.id)).toEqual(["ghost-flap", "graveyard-dash"]);
    expect(seeds.every((seed) => seed.shipped)).toBe(true);
  });

  it("in production lists nothing when no game shipped", () => {
    const { seeds } = loadSeedCatalog(shelfModules, { playtests: playtests(), dev: false });
    expect(seeds).toEqual([]);
  });

  it("in production never lists a game that has no row at all", () => {
    const { seeds } = loadSeedCatalog(shelfModules, {
      playtests: playtests(["ghost-flap", "ship", "pass"]),
      dev: false,
    });
    expect(seeds.map((seed) => seed.id)).toEqual(["ghost-flap"]);
  });

  it("in development lists every valid game and sets shipped from the play-test rows", () => {
    const { seeds, rejected } = loadSeedCatalog(shelfModules, {
      playtests: PLAYTEST_TEXT,
      dev: true,
    });
    expect(rejected).toEqual([]);
    const shipped = Object.fromEntries(seeds.map((seed) => [seed.id, seed.shipped]));
    expect(shipped).toEqual({
      "candy-muncher": false,
      "ghost-flap": true,
      "graveyard-dash": true,
      "haunted-forest": false,
      "pumpkin-patch": false,
    });
  });

  it("in development lists every game as not shipped when the play-test text is empty", () => {
    const { seeds } = loadSeedCatalog(shelfModules, { playtests: "", dev: true });
    expect(seeds).toHaveLength(5);
    expect(seeds.every((seed) => !seed.shipped)).toBe(true);
  });

  it("sorts by path, whatever the order of the module keys", () => {
    const reversed = Object.fromEntries(Object.entries(shelfModules).reverse());
    const { seeds } = loadSeedCatalog(reversed, { playtests: PLAYTEST_TEXT, dev: true });
    expect(seeds.map((seed) => seed.id)).toEqual([
      "candy-muncher",
      "ghost-flap",
      "graveyard-dash",
      "haunted-forest",
      "pumpkin-patch",
    ]);
  });

  it("gives each seed its templateId as id and its recipe title as title", () => {
    const { seeds } = loadSeedCatalog(shelfModules, { playtests: PLAYTEST_TEXT, dev: true });
    const flap = seeds.find((seed) => seed.id === "ghost-flap");
    expect(flap?.title).toBe("Ghost Flap");
    expect(flap?.recipe.templateId).toBe("ghost-flap");
  });

  it("puts a file that fails validation into rejected and keeps the others", () => {
    const modules = {
      ...shelfModules,
      [`${SHELF}broken-game.json`]: { templateId: "broken-game", nonsense: true },
    };
    const { seeds, rejected } = loadSeedCatalog(modules, { playtests: PLAYTEST_TEXT, dev: true });
    expect(rejected).toEqual([`${SHELF}broken-game.json`]);
    expect(seeds.map((seed) => seed.id)).not.toContain("broken-game");
    expect(seeds).toHaveLength(5);
  });

  it("treats a non-object module as rejected, without throwing", () => {
    const modules = { [`${SHELF}odd.json`]: null, [`${SHELF}text.json`]: "hello" };
    const { seeds, rejected } = loadSeedCatalog(modules, { playtests: "", dev: true });
    expect(seeds).toEqual([]);
    expect(rejected).toEqual([`${SHELF}odd.json`, `${SHELF}text.json`]);
  });

  it("returns an empty catalog for no modules", () => {
    expect(loadSeedCatalog({}, { playtests: "", dev: true })).toEqual({ seeds: [], rejected: [] });
  });
});

describe("loadSeedCatalog with the real files", () => {
  it("never lists a pattern id among the seeds", () => {
    const index = JSON.parse(patternIndexText) as { patterns: { id: string }[] };
    const patternIds = new Set(index.patterns.map((entry) => entry.id));
    const { seeds } = loadSeedCatalog();
    expect(seeds.filter((seed) => patternIds.has(seed.id))).toEqual([]);
  });

  it("never lists the legacy cat-pizza-race, falling-pumpkins, or haunted-forest-runner", () => {
    const { seeds } = loadSeedCatalog();
    const ids = seeds.map((seed) => seed.id);
    for (const legacy of ["cat-pizza-race", "falling-pumpkins", "haunted-forest-runner"]) {
      expect(ids).not.toContain(legacy);
    }
  });

  it("rejects no real shelf file", () => {
    expect(loadSeedCatalog().rejected).toEqual([]);
  });
});

describe("loadPatternCatalog", () => {
  const ids = ["catch-falling", "platform-coins", "rival-race"];
  const modules = Object.fromEntries(ids.map((id) => [`${PATTERNS}${id}.json`, recipeNamed(id)]));
  // Index order differs from path order, so the test tells the two apart.
  const index = {
    version: 1,
    defaultId: "platform-coins",
    patterns: [
      { id: "rival-race", tags: ["race", "rival"] },
      { id: "platform-coins", tags: ["platform", "jump"] },
      { id: "catch-falling", tags: ["catch", "fall"] },
    ],
  };

  it("follows the order of the index, not the order of the paths", () => {
    const catalog = loadPatternCatalog(modules, index);
    expect(catalog.map((entry) => entry.id)).toEqual([
      "rival-race",
      "platform-coins",
      "catch-falling",
    ]);
  });

  it("gives each entry its validated recipe", () => {
    const catalog = loadPatternCatalog(modules, index);
    for (const entry of catalog) expect(entry.recipe.templateId).toBe(entry.id);
  });

  it("does not depend on the order of the module keys", () => {
    const reversed = Object.fromEntries(Object.entries(modules).reverse());
    const first = loadPatternCatalog(modules, index).map((entry) => entry.id);
    const second = loadPatternCatalog(reversed, index).map((entry) => entry.id);
    expect(second).toEqual(first);
  });

  it("with the real files lists exactly the ids of the real index, in index order", () => {
    const real = JSON.parse(patternIndexText) as { patterns: { id: string }[] };
    const catalog = loadPatternCatalog();
    expect(catalog.map((entry) => entry.id)).toEqual(real.patterns.map((entry) => entry.id));
    expect(catalog.length).toBeGreaterThanOrEqual(8);
    expect(catalog.length).toBeLessThanOrEqual(12);
  });

  it("with the real files shares no id with the shelf games", () => {
    const patternIds = new Set(loadPatternCatalog().map((entry) => entry.id));
    const shelfIds = loadSeedCatalog(undefined, { playtests: "", dev: true }).seeds.map(
      (seed) => seed.id,
    );
    expect(shelfIds.filter((id) => patternIds.has(id))).toEqual([]);
  });
});

describe("loadShelfTemplates (D-109)", () => {
  it("lists every valid shelf file by templateId, shipped or not", () => {
    const catalog = loadShelfTemplates(shelfModules);
    expect(catalog.map((entry) => entry.id)).toEqual([
      "candy-muncher",
      "ghost-flap",
      "graveyard-dash",
      "haunted-forest",
      "pumpkin-patch",
    ]);
  });
  it("leaves out a file that fails validation", () => {
    const catalog = loadShelfTemplates({ ...shelfModules, [`${SHELF}broken.json`]: { nope: 1 } });
    expect(catalog.map((entry) => entry.id)).not.toContain("broken");
    expect(catalog).toHaveLength(5);
  });
  it("loads the seven real shelf games", () => {
    expect(
      loadShelfTemplates()
        .map((entry) => entry.id)
        .sort(),
    ).toEqual([
      "candy-muncher",
      "crypt-crawler",
      "ghost-flap",
      "graveyard-dash",
      "haunted-forest",
      "pumpkin-patch",
      "star-blaster",
    ]);
  });
  it("shares no id with the pattern catalog", () => {
    const patternIds = new Set(loadPatternCatalog().map((entry) => entry.id));
    for (const entry of loadShelfTemplates()) expect(patternIds.has(entry.id)).toBe(false);
  });
});

describe("orderSeeds (rack order)", () => {
  it("shows the seven shipped games best first", () => {
    const { seeds } = loadSeedCatalog();
    expect(orderSeeds(seeds).map((seed) => seed.id)).toEqual([
      "haunted-forest",
      "graveyard-dash",
      "ghost-flap",
      "pumpkin-patch",
      "star-blaster",
      "candy-muncher",
      "crypt-crawler",
    ]);
  });

  it("lists every shelf game exactly once", () => {
    const ids = loadSeedCatalog().seeds.map((seed) => seed.id);
    expect([...SHELF_ORDER].sort()).toEqual([...ids].sort());
  });

  it("puts a game missing from the list after the listed ones, in path order", () => {
    const real = loadSeedCatalog().seeds;
    const extra = { ...(real[0] as (typeof real)[number]), id: "zz-new-game" };
    const extra2 = { ...extra, id: "aa-new-game" };
    const ordered = orderSeeds([extra, extra2, ...real]).map((seed) => seed.id);
    expect(ordered.slice(-2)).toEqual(["zz-new-game", "aa-new-game"]);
  });

  it("does not change the input", () => {
    const real = loadSeedCatalog().seeds;
    const before = real.map((seed) => seed.id);
    orderSeeds(real);
    expect(real.map((seed) => seed.id)).toEqual(before);
  });
});
