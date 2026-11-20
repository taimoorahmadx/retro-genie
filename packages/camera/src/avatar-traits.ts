// The traits a vision model reads off a photo, and the strict reading of its reply. The model
// answers in plain words from closed lists. Everything else it says is dropped, so nothing it
// writes can reach a sprite, a recipe, or a screen except as one of these values.
// The model has no JSON mode on Workers AI, so the parser is forgiving about shape and strict
// about content: any unknown or missing field falls back to a default instead of failing.

export const SUBJECTS = ["human", "cat", "dog", "other"] as const;
export const HAIR_STYLES = ["bald", "short", "curly", "long"] as const;
export const SKINS = ["light", "dark"] as const;
export const TOPS = ["tee", "hoodie", "dress"] as const;
export const MARKINGS = ["none", "stripes", "spots"] as const;
export const COLOR_WORDS = [
  "black",
  "brown",
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "gray",
  "white",
] as const;

export type Subject = (typeof SUBJECTS)[number];
export type HairStyle = (typeof HAIR_STYLES)[number];
export type Skin = (typeof SKINS)[number];
export type Top = (typeof TOPS)[number];
export type Markings = (typeof MARKINGS)[number];
export type ColorWord = (typeof COLOR_WORDS)[number];

// One flat shape for every subject. A cat ignores `hair`, a person ignores `fur`. Keeping one
// shape means the tweak controls and the parser need no per-subject branches.
export interface AvatarTraits {
  readonly subject: Subject;
  readonly hair: HairStyle;
  readonly hairColor: ColorWord;
  readonly skin: Skin;
  readonly beard: boolean;
  readonly glasses: boolean;
  readonly top: Top;
  readonly topColor: ColorWord;
  readonly fur: ColorWord;
  readonly markings: Markings;
}

export const DEFAULT_TRAITS: AvatarTraits = Object.freeze({
  subject: "human",
  hair: "short",
  hairColor: "brown",
  skin: "light",
  beard: false,
  glasses: false,
  top: "tee",
  topColor: "blue",
  fur: "orange",
  markings: "stripes",
});

// The console has 4 shades and shade 0 is transparent, so every color word lands on 1, 2, or 3
// by how light it looks. Light colors are 1, middle colors 2, dark colors 3.
const SHADE_OF: Readonly<Record<ColorWord, 1 | 2 | 3>> = {
  black: 3,
  purple: 3,
  brown: 2,
  red: 2,
  orange: 2,
  green: 2,
  blue: 2,
  gray: 2,
  yellow: 1,
  pink: 1,
  white: 1,
};
export const shadeOfColor = (word: ColorWord): 1 | 2 | 3 => SHADE_OF[word];

// Words a model is likely to use instead of the listed ones. Anything not found here is matched
// by looking for a listed word inside the value ("dark brown" finds "brown").
const SYNONYMS: Readonly<Record<string, string>> = {
  grey: "gray",
  silver: "gray",
  blonde: "yellow",
  blond: "yellow",
  golden: "yellow",
  ginger: "orange",
  auburn: "red",
  navy: "blue",
  teal: "blue",
  violet: "purple",
  tan: "brown",
  beige: "white",
  cream: "white",
  kitten: "cat",
  kitty: "cat",
  tabby: "cat",
  puppy: "dog",
  person: "human",
  man: "human",
  woman: "human",
  boy: "human",
  girl: "human",
  child: "human",
  kid: "human",
  afro: "curly",
  wavy: "curly",
  ponytail: "long",
  braids: "long",
  buzz: "short",
  hairless: "bald",
  spotted: "spots",
  striped: "stripes",
  sweatshirt: "hoodie",
  shirt: "tee",
  tshirt: "tee",
};

const norm = (value: unknown): string =>
  typeof value === "string" ? value.toLowerCase().trim().replace(/\s+/g, " ") : "";

// Exact match first, then a synonym, then a listed word found inside the text, else the fallback.
function pick<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  const text = norm(value);
  if (text === "") return fallback;
  const exact = options.find((option) => option === text);
  if (exact !== undefined) return exact;
  const synonym = SYNONYMS[text];
  const mapped = options.find((option) => option === synonym);
  if (mapped !== undefined) return mapped;
  const words = text.split(/[^a-z]+/).filter((word) => word !== "");
  for (const word of words) {
    const direct = options.find((option) => option === word);
    if (direct !== undefined) return direct;
    const viaSynonym = options.find((option) => option === SYNONYMS[word]);
    if (viaSynonym !== undefined) return viaSynonym;
  }
  return fallback;
}

function flag(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  const text = norm(value);
  if (text === "true" || text === "yes") return true;
  if (text === "false" || text === "no" || text === "none") return false;
  return fallback;
}

// Keys are compared without case, spaces, or underscores: "hair_color" and "hairColor" match.
function canonicalKeys(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(raw)) {
    out[key.toLowerCase().replace(/[^a-z]/g, "")] = raw[key];
  }
  return out;
}

// The first balanced { ... } in the text, which may be wrapped in prose or a code fence.
function firstJsonObject(text: string): unknown {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

// Returns null when the reply holds no object at all. Otherwise every field is a valid value.
// `subject` has no default of its own: a reply that names no subject is not a reading of a photo.
export function parseAvatarTraits(reply: unknown): AvatarTraits | null {
  try {
    const value = typeof reply === "string" ? firstJsonObject(reply) : reply;
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const raw = canonicalKeys(value as Record<string, unknown>);
    if (raw.subject === undefined && raw.type === undefined) return null;
    const d = DEFAULT_TRAITS;
    return {
      subject: pick(raw.subject ?? raw.type, SUBJECTS, "other"),
      hair: pick(raw.hair ?? raw.hairstyle, HAIR_STYLES, d.hair),
      hairColor: pick(raw.haircolor, COLOR_WORDS, d.hairColor),
      skin: pick(raw.skin ?? raw.skintone, SKINS, d.skin),
      beard: flag(raw.beard, d.beard),
      glasses: flag(raw.glasses, d.glasses),
      top: pick(raw.top ?? raw.clothing, TOPS, d.top),
      topColor: pick(raw.topcolor, COLOR_WORDS, d.topColor),
      fur: pick(raw.fur ?? raw.furcolor ?? raw.color, COLOR_WORDS, d.fur),
      markings: pick(raw.markings ?? raw.pattern, MARKINGS, d.markings),
    };
  } catch {
    return null;
  }
}

// Clamps anything to a valid trait set, for values that came from a network reply or a form.
// A traits object that is already valid comes back equal. Anything unreadable gives the defaults.
export function cleanTraits(value: unknown): AvatarTraits {
  if (typeof value !== "object" || value === null) return DEFAULT_TRAITS;
  try {
    const parsed = parseAvatarTraits({ subject: "human", ...(value as Record<string, unknown>) });
    return parsed ?? DEFAULT_TRAITS;
  } catch {
    return DEFAULT_TRAITS;
  }
}
