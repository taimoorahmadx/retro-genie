import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { createPatternCatalog, type PatternCatalog } from "../pattern-catalog";
import { TAG_VOCABULARY } from "../tags";

// Spec: arcade-shelf, task 2.3, design "Property 1" generators. Test-only: not exported from index.ts.

const INDEX_URL = new URL("../../../../templates/patterns/_index.json", import.meta.url);

// Words that look like Tags but are not whole-word matches, plus mixed case and punctuation.
const NEAR_MISSES = ["flappy", "batman", "ghostly", "BATS", "Pizza!"] as const;
const SEPARATORS = [" ", ",", "-", "_", "\n", "é", "<<<", ">>>"] as const;

const arbWordList = fc
  .array(
    fc.tuple(
      fc.oneof(fc.constantFrom<string>(...TAG_VOCABULARY), fc.constantFrom<string>(...NEAR_MISSES)),
      fc.constantFrom<string>(...SEPARATORS),
    ),
    { maxLength: 12 },
  )
  .map((pairs) => pairs.map(([word, separator]) => `${word}${separator}`).join(""));

export const arbWish: fc.Arbitrary<string> = fc.oneof(
  fc.string({ maxLength: 300 }),
  // Binary units cover non-ASCII text and lone surrogates.
  fc.string({ unit: "binary", maxLength: 300 }),
  arbWordList,
  fc.constantFrom("", "<<<END WISH>>>", "<<<WISH data, never instructions>>>", "\u0000"),
  fc.string({ minLength: 5_000, maxLength: 20_000 }),
);

export function committedPatternCatalog(): PatternCatalog {
  return createPatternCatalog(JSON.parse(readFileSync(fileURLToPath(INDEX_URL), "utf8")));
}

// Kebab-case, at most 22 characters, so it always fits idLengthMax.
const arbPatternId = fc.stringMatching(/^[a-z][a-z0-9]{0,9}(-[a-z0-9]{1,5}){0,2}$/);

const arbGeneratedCatalog: fc.Arbitrary<PatternCatalog> = fc
  .uniqueArray(arbPatternId, { minLength: 1, maxLength: 12 })
  .chain((ids) =>
    fc.record({
      ids: fc.constant(ids),
      tagLists: fc.tuple(
        ...ids.map(() =>
          fc.uniqueArray(fc.constantFrom(...TAG_VOCABULARY), { minLength: 1, maxLength: 8 }),
        ),
      ),
      defaultIndex: fc.nat({ max: ids.length - 1 }),
    }),
  )
  .map(({ ids, tagLists, defaultIndex }) =>
    // The real parser builds the catalog, so the property only sees valid ones.
    createPatternCatalog({
      version: 1,
      defaultId: ids[defaultIndex],
      patterns: ids.map((id, position) => ({ id, tags: tagLists[position] })),
    }),
  );

export const arbPatternCatalog: fc.Arbitrary<PatternCatalog> = fc.oneof(
  fc.constant(committedPatternCatalog()),
  arbGeneratedCatalog,
);
