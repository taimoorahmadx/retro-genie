// Records check for the Arcade Shelf spec: the decisions, spec map row, deferrals, and steering
// text must exist before any code changes. Files are read as text only.
// Spec: arcade-shelf, task 1.1. Requirements 10.7, 10.8, 10.9.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), "utf8");
}

function tableRows(text: string): string[] {
  return text.split("\n").filter((line) => line.startsWith("|"));
}

const DECISION_IDS = Array.from({ length: 14 }, (_, i) => `D-${94 + i}`);

describe("decisions register (docs/decisions.md)", () => {
  const rows = tableRows(read("docs/decisions.md"));

  it("has D-94 to D-107 as the first expected ids", () => {
    expect(DECISION_IDS[0]).toBe("D-94");
    expect(DECISION_IDS[DECISION_IDS.length - 1]).toBe("D-107");
    expect(DECISION_IDS).toHaveLength(14);
  });

  for (const id of DECISION_IDS) {
    it(`lists ${id} as exactly one table row`, () => {
      // Any status is accepted, so the test survives the human confirming or changing a row.
      const matching = rows.filter((row) => row.startsWith(`| ${id} |`));
      expect(matching, `${id} rows`).toHaveLength(1);
    });
  }

  for (const id of ["D-58", "D-72"]) {
    it(`${id} points to D-94 as the superseding wording`, () => {
      const row = rows.find((r) => r.startsWith(`| ${id} |`));
      expect(row, `${id} row`).toBeDefined();
      expect(row).toContain("D-94");
    });
  }
});

describe("spec map (.kiro/steering/spec-conventions.md)", () => {
  const rows = tableRows(read(".kiro/steering/spec-conventions.md"));
  const row = rows.find((r) => r.includes("arcade-shelf"));

  it("has a row for arcade-shelf", () => {
    expect(row).toBeDefined();
  });

  it("gives the row the code AS", () => {
    const cells = (row ?? "").split("|").map((c) => c.trim());
    expect(cells).toContain("AS");
  });

  it("names what the spec owns", () => {
    expect(row).toContain("templates/shelf");
    expect(row).toContain("templates/patterns");
    expect(row).toContain("assets/library");
    expect(row).toContain("packages/genie");
  });

  it("lists GS, CF, and AI as dependencies", () => {
    const cells = (row ?? "").split("|").map((c) => c.trim());
    const dependsOn = cells[cells.length - 2] ?? "";
    expect(dependsOn).toContain("GS");
    expect(dependsOn).toContain("CF");
    expect(dependsOn).toContain("AI");
  });
});

describe("deferrals (docs/deferred.md)", () => {
  const text = read("docs/deferred.md");

  it("names Wave 2", () => {
    expect(text).toMatch(/wave 2/i);
  });

  it("names the six Wave 2 games", () => {
    for (const name of [
      "Bat Blaster",
      "Trick-or-Treat Rush",
      "Witch Tower",
      "Graveyard Crossing",
      "Last Lantern",
      "Mansion Mystery",
    ]) {
      expect(text, name).toContain(name);
    }
  });

  it("names the rest of the Asset_Library", () => {
    expect(text).toMatch(/asset[_ ]library/i);
    expect(text).toContain("libraryMenu");
  });

  it("names the compact pattern examples and plural folding", () => {
    expect(text).toContain("PATTERNS");
    expect(text).toMatch(/plural/i);
  });

  it("marks the old other-six-seeds row as partly superseded", () => {
    const row = tableRows(text).find((r) => /other six seed/i.test(r));
    expect(row, "other six seed row").toBeDefined();
    expect(row).toMatch(/superseded/i);
    expect(row).toContain("ghost-flap");
    expect(row).toContain("graveyard-dash");
  });
});

describe("genie rules (.kiro/steering/ai-edit-rules.md)", () => {
  const text = read(".kiro/steering/ai-edit-rules.md");

  it("mentions the PATTERNS block", () => {
    expect(text).toContain("PATTERNS");
  });

  // D-109: level 2 switches to the shelf games, so the steering says "closest game".
  it("has the level 2 wording 'closest game'", () => {
    expect(text).toContain("closest game");
    expect(text).toContain("swap_art");
  });

  it("uses pattern wording for the switch_template line and the fit rule", () => {
    expect(text).toContain("start from a ready-made game");
    expect(text).toContain("When a pattern fits the wish");
    expect(text).not.toContain("start from a seed recipe");
    expect(text).not.toContain("When a seed fits the wish");
  });

  it("has the tags= wording for art menu lines", () => {
    expect(text).toContain("tags=");
  });

  it("has no (proposed) marker, because the release prompt build rejects it", () => {
    expect(text).not.toContain("(proposed)");
  });
});

describe("authoring guide (.kiro/steering/template-authoring-guide.md)", () => {
  const text = read(".kiro/steering/template-authoring-guide.md");

  it("describes the three layers", () => {
    expect(text).toContain("Arcade Shelf");
    expect(text).toMatch(/pattern recipes?/i);
    expect(text).toMatch(/asset[_ ]library/i);
  });

  it("records clock entities and the per-game budgets", () => {
    expect(text).toContain("D-107");
    expect(text).toContain("D-106");
  });
});

describe("product overview (.kiro/steering/product-overview.md)", () => {
  const text = read(".kiro/steering/product-overview.md");

  it("replaces '4 seed recipes' with the Arcade Shelf", () => {
    expect(text).not.toContain("4 seed recipes");
    expect(text).toContain("Arcade Shelf");
  });
});

describe("folder docs", () => {
  it("templates/README.md describes shelf, patterns, the index, legacy fixtures, and PLAYTESTS", () => {
    const text = read("templates/README.md");
    expect(text).toContain("shelf/");
    expect(text).toContain("patterns/");
    expect(text).toContain("_index.json");
    expect(text).toMatch(/frozen/i);
    expect(text).toContain("PLAYTESTS.md");
  });

  it("assets/README.md describes assets/library", () => {
    expect(read("assets/README.md")).toContain("assets/library");
  });

  it("README.md templates row names the shelf and patterns folders", () => {
    const row = tableRows(read("README.md")).find((r) => r.includes("templates/"));
    expect(row, "templates row").toBeDefined();
    expect(row).toMatch(/shelf/i);
    expect(row).toMatch(/pattern/i);
  });

  it("docs/architecture.md mentions the three layers and the seed link", () => {
    const text = read("docs/architecture.md");
    expect(text).toContain("PATTERNS");
    expect(text).toContain("#seed=");
    expect(text).toContain("closest pattern");
  });
});
