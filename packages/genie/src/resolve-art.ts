import { type AssetLibrary, isBlankSprite, type LibrarySprite } from "./asset-library";
import type { DirectorForm } from "./director";
import type { ArtNote, GenreDef, ResolvedArt, SlotName } from "./genres/types";
import { ART_MATCH_MIN, cosine } from "./sprite-index";
import type { Embedder } from "./types";

// Which library sprite shows each noun of the form (D-111). A name match comes first. A noun with
// no name match is embedded and matched to the nearest sprite by meaning (phase 3). The tag-only
// path stays as the offline path. Deterministic: the same inputs always give the same art.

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

// What a sprite shows, in words, for the lines the genie says.
export const labelOf = (library: AssetLibrary, id: string): string =>
  library.sprites.get(id)?.label ?? spriteWord(id);
interface Candidate {
  readonly id: string;
  readonly sprite: LibrarySprite;
}

const matchFor = (phrase: string, candidates: readonly Candidate[]): string | null => {
  const byLabel = candidates.find((candidate) => sameWord(candidate.sprite.label, phrase));
  if (byLabel !== undefined) return byLabel.id;
  const byName = candidates.find((candidate) => sameWord(idWords(candidate.id), phrase));
  if (byName !== undefined) return byName.id;
  const byTag = candidates.find((candidate) =>
    candidate.sprite.tags.some((tag) => sameWord(tag, phrase)),
  );
  return byTag === undefined ? null : byTag.id;
};

type Nouns = Readonly<Record<SlotName, string>>;
const nounsOf = (form: DirectorForm): Nouns => ({
  hero: normalizeNoun(form.hero),
  good: normalizeNoun(form.good),
  bad: normalizeNoun(form.bad),
  shot: normalizeNoun(form.shot),
});
const compareId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
interface Pass {
  readonly nouns: Nouns;
  readonly genre: GenreDef;
  readonly library: AssetLibrary;
  readonly sorted: readonly Candidate[];
  readonly used: Set<string>;
  readonly chosen: Map<SlotName, string>;
}
const startPass = (form: DirectorForm, genre: GenreDef, library: AssetLibrary): Pass => ({
  nouns: nounsOf(form),
  genre,
  library,
  sorted: [...library.sprites]
    .sort(([a], [b]) => compareId(a, b))
    .map(([id, sprite]): Candidate => ({ id, sprite })),
  used: new Set<string>(),
  chosen: new Map<SlotName, string>(),
});
// A sprite fits a slot when it has one of the slot's sizes, draws something, is not another slot's
// art, and (when `byRole`) shares a role with the slot. A sprite with no roles fits any slot. The
// slot's own size comes first, so a noun that both an 8 and a 16 sprite match takes the size the
// game was tuned for; a noun that only a sprite of the other size matches still gets it.
const freeFor = (pass: Pass, name: SlotName, byRole: boolean): Candidate[] => {
  const spec = pass.genre.slots[name];
  if (spec === undefined) return [];
  const fits = pass.sorted.filter(
    (candidate) =>
      spec.sizes.includes(candidate.sprite.size) &&
      !pass.used.has(candidate.id) &&
      !isBlankSprite(pass.library, candidate.id) &&
      (!byRole ||
        candidate.sprite.roles.length === 0 ||
        candidate.sprite.roles.some((role) => spec.roles.includes(role))),
  );
  const rank = (candidate: Candidate): number => spec.sizes.indexOf(candidate.sprite.size);
  return fits.sort((a, b) => rank(a) - rank(b));
};
// First every slot that has a noun, so a match is never taken away by a fallback.
function namePass(pass: Pass, byRole: boolean): void {
  for (const name of SLOT_ORDER) {
    if (pass.genre.slots[name] === undefined || pass.chosen.has(name)) continue;
    const noun = pass.nouns[name];
    if (noun === "") continue;
    const candidates = freeFor(pass, name, byRole);
    for (const phrase of phrasesOf(noun)) {
      const id = matchFor(phrase, candidates);
      if (id === null) continue;
      pass.chosen.set(name, id);
      pass.used.add(id);
      break;
    }
  }
}
const SLOT_FALLBACK_NOTE = (pass: Pass, name: SlotName, id: string): ArtNote => ({
  slot: name,
  noun: pass.nouns[name],
  used: labelOf(pass.library, id),
});
function finish(pass: Pass, exact: ReadonlySet<SlotName>): ResolveResult {
  const { genre, chosen, used } = pass;
  const notes: ArtNote[] = [];
  // The art of a slot with no match: its fallback, unless another slot took it. Then the first
  // sprite of the size that is free.
  for (const name of SLOT_ORDER) {
    const spec = genre.slots[name];
    if (spec === undefined || chosen.has(name)) continue;
    let id = spec.fallback;
    if (used.has(id)) id = freeFor(pass, name, false)[0]?.id ?? spec.fallback;
    chosen.set(name, id);
    used.add(id);
    if (pass.nouns[name] !== "") notes.push(SLOT_FALLBACK_NOTE(pass, name, id));
  }
  // A noun that took a sprite by meaning, not by name, says so.
  const sloppy = SLOT_ORDER.filter(
    (name) => genre.slots[name] !== undefined && pass.nouns[name] !== "" && !exact.has(name),
  ).filter((name) => !notes.some((note) => note.slot === name));
  for (const name of sloppy) {
    notes.push(SLOT_FALLBACK_NOTE(pass, name, chosen.get(name) ?? ""));
  }
  notes.sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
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
// The offline path: names and tags only, no roles (the library of phase 2 had none).
export function resolveArtByTags(
  form: DirectorForm,
  genre: GenreDef,
  library: AssetLibrary,
): ResolveResult {
  const pass = startPass(form, genre, library);
  namePass(pass, false);
  return finish(pass, new Set(pass.chosen.keys()));
}
export interface ResolveDeps {
  readonly embed?: Embedder;
  readonly index?: ReadonlyMap<string, Float32Array>;
  readonly timeoutMs: number;
}
// Rejects when the promise does not settle in time, and always clears its timer.
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("embed timeout")), Math.max(0, ms));
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
// Picks the best sprite by cosine for each slot, a slot at a time in SLOT_ORDER, so a sprite one
// slot took is not offered to the next.
function embeddingPass(
  pass: Pass,
  slots: readonly SlotName[],
  vectors: readonly (readonly number[])[],
  index: ReadonlyMap<string, Float32Array>,
): void {
  slots.forEach((name, i) => {
    const query = vectors[i];
    if (query === undefined) return;
    let best: { id: string; score: number } | null = null;
    for (const candidate of freeFor(pass, name, true)) {
      const vector = index.get(candidate.id);
      if (vector === undefined) continue;
      const score = cosine(vector, query);
      if (best === null || score > best.score) best = { id: candidate.id, score };
    }
    if (best !== null && best.score >= ART_MATCH_MIN) {
      pass.chosen.set(name, best.id);
      pass.used.add(best.id);
    }
  });
}
export async function resolveArt(
  form: DirectorForm,
  genre: GenreDef,
  library: AssetLibrary,
  deps: ResolveDeps,
): Promise<ResolveResult> {
  const pass = startPass(form, genre, library);
  namePass(pass, true);
  const exact = new Set(pass.chosen.keys());
  const open = SLOT_ORDER.filter(
    (name) => genre.slots[name] !== undefined && pass.nouns[name] !== "" && !pass.chosen.has(name),
  );
  if (open.length > 0 && deps.embed !== undefined && deps.index !== undefined) {
    try {
      const vectors = await withTimeout(
        deps.embed(
          open.map((name) => pass.nouns[name]),
          deps.timeoutMs,
        ),
        deps.timeoutMs,
      );
      if (vectors.length !== open.length) throw new Error("embed returned the wrong count");
      embeddingPass(pass, open, vectors, deps.index);
    } catch {
      // No embedding, so the tag match has the last word. It never throws.
      namePass(pass, false);
    }
  } else if (open.length > 0) {
    namePass(pass, false);
  }
  // A name match of the tag path counts as exact. A pick by meaning does not.
  const byName = new Set<SlotName>(exact);
  for (const name of open) {
    const id = pass.chosen.get(name);
    if (id !== undefined && taggedAs(pass, id, pass.nouns[name])) byName.add(name);
  }
  return finish(pass, byName);
}
// Whether the sprite matches the noun by its label, id part or a tag, as the tag path would.
function taggedAs(pass: Pass, id: string, noun: string): boolean {
  const sprite = pass.library.sprites.get(id);
  if (sprite === undefined) return false;
  const candidate: Candidate = { id, sprite };
  return phrasesOf(noun).some((phrase) => matchFor(phrase, [candidate]) !== null);
}
// The first of `words` that the library has a sprite of one of these sizes for, or null. The
// offline path uses it to pick nouns out of a wish.
export function findNounFor(
  words: readonly string[],
  sizes: readonly (8 | 16)[],
  library: AssetLibrary,
): string | null {
  const sprites = [...library.sprites].filter(
    ([id, sprite]) => sizes.includes(sprite.size) && !isBlankSprite(library, id),
  );
  for (const word of words) {
    const hit = sprites.some(
      ([id, sprite]) =>
        sameWord(sprite.label, word) ||
        sameWord(idWords(id), word) ||
        sprite.tags.some((tag) => sameWord(tag, word)),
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
