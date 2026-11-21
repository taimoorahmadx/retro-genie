import type { PatternCatalog } from "./pattern-catalog";

// Spec: arcade-shelf, task 2.3. Requirements 9.1 to 9.4 (design C5, AS-P1).
// Pure and deterministic: no clock, no randomness, no network. A Tag counts for a wish only when
// it is a whole word of the wish, so "batman" does not match the Tag "bat".

function isWordCharacter(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9");
}

// The words of a wish: wish.toLowerCase(), then every maximal run of a-z and 0-9. Any other
// character, including non-ASCII letters and block delimiters, separates words. A character loop
// keeps the rule visible; a regex would hide the same rule behind a pattern.
export function wishWords(wish: string): ReadonlySet<string> {
  const lowered = wish.toLowerCase();
  const words = new Set<string>();
  let current = "";
  for (const ch of lowered) {
    if (isWordCharacter(ch)) {
      current += ch;
    } else if (current !== "") {
      words.add(current);
      current = "";
    }
  }
  if (current !== "") {
    words.add(current);
  }
  return words;
}

// One pass over the catalog. Each Tag counts once per entry. The best and second scores are kept
// as they come, and a tie keeps the entry that comes first in the catalog. No sort, so the result
// depends only on catalog order. The second id is added only when its score is above 0. With no
// matching Tag, the default id is returned alone.
export function selectPatterns(
  wish: string,
  catalog: PatternCatalog,
): readonly [string] | readonly [string, string] {
  const words = wishWords(wish);
  let bestId: string | undefined;
  let bestScore = 0;
  let secondId: string | undefined;
  let secondScore = 0;

  for (const entry of catalog.entries) {
    let score = 0;
    for (const tag of entry.tags) {
      if (words.has(tag)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      secondId = bestId;
      secondScore = bestScore;
      bestId = entry.id;
      bestScore = score;
    } else if (score > secondScore) {
      secondId = entry.id;
      secondScore = score;
    }
  }

  if (bestId === undefined) {
    return [catalog.defaultId];
  }
  if (secondId === undefined) {
    return [bestId];
  }
  return [bestId, secondId];
}
