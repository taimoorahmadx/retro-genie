import { type AssetLibrary, isBlankSprite, type LibrarySprite } from "./asset-library";
import type { DirectorForm } from "./director";
import type { ArtNote, GenreDef, ResolvedArt, SlotName } from "./genres/types";

// Which library sprite shows each noun of the form (D-111, phase 2: tag match only). Pure and
// deterministic: the same form and library always give the same art.

export interface ResolveResult {
  readonly art: ResolvedArt;
  readonly notes: readonly ArtNote[];
}

const SLOT_ORDER: readonly SlotName[] = ["hero", "good", "bad", "shot"];

// "bats" and "bat" are the same noun. Both a trailing "s" and a trailing "es" are tried.
const forms = (word: string): string[] => {
  const out = [word];
  if (word.length > 3 && word.endsWith("es")) out.push(word.slice(0, -2));
  if (word.length > 2 && word.endsWith("s")) out.push(word.slice(0, -1));
  return out;
};

const sameWord = (a: string, b: string): boolean => {
  const right = forms(b);
  return forms(a).some((form) => right.includes(form));
};

export const normalizeNoun = (noun: string): string =>
  noun.toLowerCase().replace(/\s+/g, " ").trim();

// The noun as a whole first, then its words from the last one back: "evil bat" is a bat.
const phrasesOf = (noun: string): string[] => {
  const words = noun.split(" ").filter((word) => word !== "");
  const phrases = [noun, ...[...words].reverse()];
  return phrases.filter((phrase, index) => phrases.indexOf(phrase) === index);
};

// The part of a sprite id after the dot, read as words: "hero.pumpkin_kid" is "pumpkin kid".
const idWords = (id: string): string => {
  const dot = id.indexOf(".");
  return (dot < 0 ? id : id.slice(dot + 1)).replace(/_/g, " ");
};

// A sprite in words, for the line the genie says. "cat.hero" is "cat"; a hero sprite takes the
// words after the dot, because its name before the dot is only "hero".
export function spriteWord(id: string): string {
  const dot = id.indexOf(".");
  if (dot < 0) return id.replace(/_/g, " ");
  const head = id.slice(0, dot);
  return head === "hero" ? idWords(id) : head.replace(/_/g, " ");
}

interface Candidate {
  readonly id: string;
  readonly sprite: LibrarySprite;
}

const matchFor = (phrase: string, candidates: readonly Candidate[]): string | null => {
  const byName = candidates.find((candidate) => sameWord(idWords(candidate.id), phrase));
  if (byName !== undefined) return byName.id;
  const byTag = candidates.find((candidate) =>
    candidate.sprite.tags.some((tag) => sameWord(tag, phrase)),
  );
  return byTag === undefined ? null : byTag.id;
};

export function resolveArtByTags(
  form: DirectorForm,
  genre: GenreDef,
  library: AssetLibrary,
): ResolveResult {
  const nouns: Readonly<Record<SlotName, string>> = {
    hero: normalizeNoun(form.hero),
    good: normalizeNoun(form.good),
    bad: normalizeNoun(form.bad),
    shot: normalizeNoun(form.shot),
  };
  const sorted = [...library.sprites]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, sprite]): Candidate => ({ id, sprite }));
  const used = new Set<string>();
  const chosen = new Map<SlotName, string>();

  const free = (size: 8 | 16): Candidate[] =>
    sorted.filter(
      (candidate) =>
        candidate.sprite.size === size &&
        !used.has(candidate.id) &&
        !isBlankSprite(library, candidate.id),
    );

  // First every slot that has a noun, so a match is never taken away by a fallback.
  for (const name of SLOT_ORDER) {
    const spec = genre.slots[name];
    if (spec === undefined || nouns[name] === "") continue;
    const candidates = free(spec.size);
    for (const phrase of phrasesOf(nouns[name])) {
      const id = matchFor(phrase, candidates);
      if (id === null) continue;
      chosen.set(name, id);
      used.add(id);
      break;
    }
  }

  const notes: ArtNote[] = [];
  for (const name of SLOT_ORDER) {
    const spec = genre.slots[name];
    if (spec === undefined || chosen.has(name)) continue;
    // The fallback, unless another slot took it. Then the first sprite of the size that is free.
    let id = spec.fallback;
    if (used.has(id)) id = free(spec.size)[0]?.id ?? spec.fallback;
    chosen.set(name, id);
    used.add(id);
    if (nouns[name] !== "") notes.push({ slot: name, noun: nouns[name], used: spriteWord(id) });
  }

  const pick = (name: SlotName): string => chosen.get(name) ?? genre.slots[name]?.fallback ?? "";
  return {
    art: {
      hero: pick("hero"),
      good: pick("good"),
      bad: pick("bad"),
      shot: genre.slots.shot === undefined ? null : pick("shot"),
    },
    notes,
  };
}

// The first of `words` that the library has a sprite of this size for, or null. The offline path
// uses it to pick nouns out of a wish.
export function findNounFor(
  words: readonly string[],
  size: 8 | 16,
  library: AssetLibrary,
): string | null {
  const sprites = [...library.sprites].filter(
    ([id, sprite]) => sprite.size === size && !isBlankSprite(library, id),
  );
  for (const word of words) {
    const hit = sprites.some(
      ([id, sprite]) =>
        sameWord(idWords(id), word) || sprite.tags.some((tag) => sameWord(tag, word)),
    );
    if (hit) return word;
  }
  return null;
}

// The art of every slot at its fallback, for the last try of the assembler.
export function fallbackArt(genre: GenreDef): ResolvedArt {
  return {
    hero: genre.slots.hero.fallback,
    good: genre.slots.good.fallback,
    bad: genre.slots.bad.fallback,
    shot: genre.slots.shot?.fallback ?? null,
  };
}
