import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { selectPatterns, wishWords } from "./pattern-select";
import { arbPatternCatalog, arbWish } from "./test-helpers/pattern-arb";

// Feature: arcade-shelf, Property AS-P1
// For any wish string w and any valid Pattern_Catalog C, selectPatterns(w, C) does not throw and
// returns 1 or 2 distinct ids that are all entry ids of C. A second call returns an equal array.
// When no word of wishWords(w) is a Tag of any entry, the result is exactly [C.defaultId].
// Spec: arcade-shelf, task 2.3. Requirements 9.1, 9.3, 9.4.

const RUNS = { numRuns: 200 } as const;

describe("pattern selection", () => {
  it("AS-P1 never throws, returns 1 or 2 distinct catalog ids, and is deterministic", () => {
    fc.assert(
      fc.property(arbWish, arbPatternCatalog, (wish, catalog) => {
        const first = selectPatterns(wish, catalog);
        const second = selectPatterns(wish, catalog);
        const entryIds = new Set(catalog.entries.map((entry) => entry.id));

        expect(first.length === 1 || first.length === 2).toBe(true);
        expect(new Set(first).size).toBe(first.length);
        for (const id of first) {
          expect(entryIds.has(id)).toBe(true);
        }
        expect(second).toEqual(first);
      }),
      RUNS,
    );
  });

  it("AS-P1 returns exactly the default id when no word of the wish is a Tag of any entry", () => {
    fc.assert(
      fc.property(arbWish, arbPatternCatalog, (wish, catalog) => {
        const words = wishWords(wish);
        const anyTagMatches = catalog.entries.some((entry) =>
          entry.tags.some((tag) => words.has(tag)),
        );
        fc.pre(!anyTagMatches);

        expect(selectPatterns(wish, catalog)).toEqual([catalog.defaultId]);
      }),
      { ...RUNS, numRuns: 200, maxSkipsPerRun: 1_000 },
    );
  });

  it("AS-P1 puts an entry that shares a word with the wish first when any entry does", () => {
    fc.assert(
      fc.property(arbWish, arbPatternCatalog, (wish, catalog) => {
        const words = wishWords(wish);
        const matches = (id: string): boolean =>
          catalog.entries.some((entry) => entry.id === id && entry.tags.some((t) => words.has(t)));
        fc.pre(catalog.entries.some((entry) => entry.tags.some((tag) => words.has(tag))));

        const result = selectPatterns(wish, catalog);
        expect(matches(result[0])).toBe(true);
        if (result.length === 2) {
          expect(matches(result[1])).toBe(true);
        }
      }),
      { ...RUNS, maxSkipsPerRun: 1_000 },
    );
  });
});
