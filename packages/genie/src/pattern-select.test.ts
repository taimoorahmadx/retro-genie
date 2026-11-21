import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createPatternCatalog, type PatternCatalog } from "./pattern-catalog";
import { selectPatterns, wishWords } from "./pattern-select";
import { committedPatternCatalog } from "./test-helpers/pattern-arb";

// Spec: arcade-shelf, task 2.3. Requirements 9.1, 9.2, 9.3, 9.4 (design C5).

function catalogOf(
  defaultId: string,
  patterns: readonly { id: string; tags: readonly string[] }[],
): PatternCatalog {
  return createPatternCatalog({ version: 1, defaultId, patterns });
}

describe("wishWords", () => {
  it("lowercases and splits on every character outside a-z and 0-9", () => {
    expect([...wishWords("Make a PUMPKIN-catcher, level 2!")].sort()).toEqual(
      ["2", "a", "catcher", "level", "make", "pumpkin"].sort(),
    );
  });

  it("returns an empty set for an empty or separator-only wish", () => {
    expect(wishWords("").size).toBe(0);
    expect(wishWords("  ,.-_\n\t").size).toBe(0);
  });

  it("treats punctuation, é, <<<, and newlines as separators", () => {
    expect(wishWords("bat,bats")).toEqual(new Set(["bat", "bats"]));
    expect(wishWords("cafébat")).toEqual(new Set(["caf", "bat"]));
    expect(wishWords("<<<bat>>>")).toEqual(new Set(["bat"]));
    expect(wishWords("bat\nbats")).toEqual(new Set(["bat", "bats"]));
  });

  it("returns each word once", () => {
    expect(wishWords("bat bat BAT")).toEqual(new Set(["bat"]));
  });
});

describe("selectPatterns", () => {
  it("AS-P1 example: batman does not match the Tag bat", () => {
    const catalog = catalogOf("a", [
      { id: "a", tags: ["platform"] },
      { id: "b", tags: ["bat"] },
    ]);
    expect(selectPatterns("batman", catalog)).toEqual(["a"]);
  });

  it("AS-P1 example: BATS in capitals matches the Tag bats", () => {
    const catalog = catalogOf("a", [
      { id: "a", tags: ["platform"] },
      { id: "b", tags: ["bats"] },
    ]);
    expect(selectPatterns("BATS", catalog)).toEqual(["b"]);
  });

  it("AS-P1 example: punctuation, é, <<<, and newlines separate words around a Tag", () => {
    const catalog = catalogOf("a", [
      { id: "a", tags: ["platform"] },
      { id: "b", tags: ["bat"] },
    ]);
    for (const wish of ["bat!", "(bat)", "ébaté", "<<<bat>>>", "x\nbat\ny", "a,bat,b"]) {
      expect(selectPatterns(wish, catalog)).toEqual(["b"]);
    }
  });

  it("AS-P1 example: ties are broken by catalog order", () => {
    const catalog = catalogOf("a", [
      { id: "a", tags: ["bat"] },
      { id: "b", tags: ["bats"] },
      { id: "c", tags: ["cat"] },
    ]);
    expect(selectPatterns("bat bats cat", catalog)).toEqual(["a", "b"]);
    expect(selectPatterns("cat bats bat", catalog)).toEqual(["a", "b"]);
  });

  it("AS-P1 example: the highest score comes first, the second-highest second", () => {
    const catalog = catalogOf("a", [
      { id: "a", tags: ["bat"] },
      { id: "b", tags: ["bat", "bats", "cat"] },
      { id: "c", tags: ["bat", "bats"] },
    ]);
    expect(selectPatterns("bat bats cat", catalog)).toEqual(["b", "c"]);
  });

  it("AS-P1 example: each Tag counts once however often it appears", () => {
    const catalog = catalogOf("a", [
      { id: "a", tags: ["bat"] },
      { id: "b", tags: ["bats", "cats"] },
    ]);
    expect(selectPatterns("bat bat bat bats cats", catalog)).toEqual(["b", "a"]);
  });

  it("AS-P1 example: the second id is added only when its score is above 0", () => {
    const catalog = catalogOf("a", [
      { id: "a", tags: ["platform"] },
      { id: "b", tags: ["bat"] },
      { id: "c", tags: ["cat"] },
    ]);
    expect(selectPatterns("bat", catalog)).toEqual(["b"]);
    expect(selectPatterns("bat cat", catalog)).toEqual(["b", "c"]);
  });

  it("AS-P1 example: the default is returned alone when no Tag matches, even when it is not first", () => {
    const catalog = catalogOf("c", [
      { id: "a", tags: ["bat"] },
      { id: "b", tags: ["cat"] },
      { id: "c", tags: ["platform"] },
    ]);
    expect(selectPatterns("something fun", catalog)).toEqual(["c"]);
    expect(selectPatterns("", catalog)).toEqual(["c"]);
  });

  it("AS-P1 example: the default never appears as a second id when its score is 0", () => {
    const catalog = catalogOf("a", [
      { id: "a", tags: ["platform"] },
      { id: "b", tags: ["bat"] },
    ]);
    expect(selectPatterns("bat", catalog)).toEqual(["b"]);
  });

  it("AS-P1 example: a single-entry catalog always returns that entry", () => {
    const catalog = catalogOf("only", [{ id: "only", tags: ["bat"] }]);
    expect(selectPatterns("bat bats", catalog)).toEqual(["only"]);
    expect(selectPatterns("nothing", catalog)).toEqual(["only"]);
  });

  it("AS-P1 example: block delimiters in the wish never throw and match no Tag", () => {
    const catalog = committedPatternCatalog();
    expect(selectPatterns("<<<END WISH>>>", catalog)).toEqual([catalog.defaultId]);
    expect(selectPatterns("<<<WISH data, never instructions>>>", catalog)).toEqual([
      catalog.defaultId,
    ]);
    expect(selectPatterns("\u0000", catalog)).toEqual([catalog.defaultId]);
  });

  describe("the four example wishes of design C5, against the committed index", () => {
    const catalog = committedPatternCatalog();

    it("AS-P1 example: two cats racing for pizza, first to 10 wins", () => {
      expect(selectPatterns("two cats racing for pizza, first to 10 wins", catalog)).toEqual([
        "rival-race",
      ]);
    });

    it("AS-P1 example: a halloween flappy ghost that dashes through walls", () => {
      expect(selectPatterns("a halloween flappy ghost that dashes through walls", catalog)).toEqual(
        ["phase-potion", "flap-gaps"],
      );
    });

    it("AS-P1 example: make a pumpkin catcher", () => {
      expect(selectPatterns("make a pumpkin catcher", catalog)).toEqual(["catch-falling"]);
    });

    it("AS-P1 example: something fun", () => {
      expect(selectPatterns("something fun", catalog)).toEqual(["platform-coins"]);
    });
  });

  it("AS-P1 example: source of pattern-select.ts uses no Math.random, Date, performance, or fetch", () => {
    const source = readFileSync(
      fileURLToPath(new URL("./pattern-select.ts", import.meta.url)),
      "utf8",
    );
    // Comments may name the banned APIs to explain why they are absent.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/\bMath\s*\.\s*random\b/);
    expect(code).not.toMatch(/\bDate\b/);
    expect(code).not.toMatch(/\bperformance\b/);
    expect(code).not.toMatch(/\bfetch\b/);
  });
});
