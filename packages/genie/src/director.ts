import { z } from "zod";
import type { JsonSchema } from "./types";

// The Director form (D-111). Gemini fills this small form; code does the rest. Nothing here is
// trusted until it has passed DirectorFormSchema and sanitizeForm.

export const ARCHETYPES = [
  "catcher",
  "shooter",
  "platformer",
  "runner",
  "flapper",
  "maze_chase",
  "key_hunt",
  "dodger",
  "race",
] as const;
export const SETTINGS = [
  "swamp",
  "space",
  "lava",
  "snow",
  "castle",
  "forest",
  "graveyard",
  "ocean",
  "desert",
  "candy",
  "city",
  "night",
] as const;
export const EXTRAS = ["double_jump", "dash", "low_gravity", "timer"] as const;
export const PACES = ["calm", "normal", "wild"] as const;
export const INTENTS = ["new_game", "edit", "refuse"] as const;

export type Archetype = (typeof ARCHETYPES)[number];
export type Setting = (typeof SETTINGS)[number];
export type Extra = (typeof EXTRAS)[number];
export type Pace = (typeof PACES)[number];
export type Intent = (typeof INTENTS)[number];

export const EXTRAS_BY_ARCHETYPE: Readonly<Record<Archetype, readonly Extra[]>> = {
  catcher: ["timer"],
  shooter: ["double_jump", "low_gravity", "timer"],
  platformer: ["double_jump", "dash", "low_gravity", "timer"],
  runner: ["double_jump", "low_gravity"],
  flapper: ["low_gravity"],
  maze_chase: ["dash", "timer"],
  key_hunt: ["dash", "timer"],
  dodger: ["dash"],
  race: ["dash"],
};

// Archetypes whose win goal is "reach goalCount points".
export const COUNTED_ARCHETYPES: readonly Archetype[] = ["catcher", "shooter", "race"];

export interface DirectorForm {
  readonly intent: Intent;
  readonly archetype: Archetype;
  readonly setting: Setting;
  readonly title: string; // 1..20 chars
  readonly hero: string; // noun, 0..24 chars, "" = genre default
  readonly good: string; // noun, 0..24
  readonly bad: string; // noun, 0..24
  readonly shot: string; // noun, "" unless archetype is shooter
  readonly counterLabel: string; // 1..6 chars, HUD label of the score
  readonly extras: readonly Extra[]; // at most 2
  readonly pace: Pace;
  readonly goalCount: number; // integer 5..50, used by COUNTED_ARCHETYPES
  readonly say: string; // 0..60 chars, genie line
  readonly refusalReason: string; // "" unless intent is refuse, else 1..60
  readonly refusalOffer: string; // "" unless intent is refuse, else 1..60
}

// Lenient on size and range on purpose: a long title or goalCount 80 is fixed by sanitizeForm
// and must not cost the player a whole reply. Unknown enum values and missing fields are rejected.
export const DirectorFormSchema: z.ZodType<DirectorForm> = z.object({
  intent: z.enum(INTENTS),
  archetype: z.enum(ARCHETYPES),
  setting: z.enum(SETTINGS),
  title: z.string(),
  hero: z.string(),
  good: z.string(),
  bad: z.string(),
  shot: z.string(),
  counterLabel: z.string(),
  extras: z.array(z.enum(EXTRAS)),
  pace: z.enum(PACES),
  goalCount: z.number(),
  say: z.string(),
  refusalReason: z.string(),
  refusalOffer: z.string(),
});

const str = (description: string, maxLength: number, minLength = 0): JsonSchema => ({
  type: "string",
  description,
  minLength,
  maxLength,
});

// Hand-written, not generated: Gemini accepts only a small keyword set, and every field is
// required with no null.
export function directorJsonSchema(): JsonSchema {
  return {
    type: "object",
    properties: {
      intent: {
        type: "string",
        enum: [...INTENTS],
        description:
          "new_game for a new game, edit to change the current game, refuse if not allowed.",
      },
      archetype: {
        type: "string",
        enum: [...ARCHETYPES],
        description: "The kind of game, the nearest one to the wish.",
      },
      setting: {
        type: "string",
        enum: [...SETTINGS],
        description: "The look and colors of the world.",
      },
      title: str("Game title, 1 to 20 characters, letters and digits.", 20, 1),
      hero: str("One concrete singular noun for the hero, or empty for the default.", 24),
      good: str("One concrete singular noun for the good thing to collect or catch.", 24),
      bad: str("One concrete singular noun for the bad thing to avoid or fight.", 24),
      shot: str("Noun for what the hero fires. Empty unless archetype is shooter.", 24),
      counterLabel: str("Score label on the screen, 1 to 6 lowercase letters or digits.", 6, 1),
      extras: {
        type: "array",
        description: "Up to 2 extras that the archetype allows, or an empty list.",
        items: { type: "string", enum: [...EXTRAS] },
        minItems: 0,
        maxItems: 2,
      },
      pace: {
        type: "string",
        enum: [...PACES],
        description: "How fast the game feels: calm, normal or wild.",
      },
      goalCount: {
        type: "integer",
        description: "Points needed to win, from 5 to 50. Used by catcher, shooter and race.",
        minimum: 5,
        maximum: 50,
      },
      say: str("One short line the genie says to the player, up to 60 characters.", 60),
      refusalReason: str("Why the wish is refused. Empty unless intent is refuse.", 60),
      refusalOffer: str("A fun game offered instead. Empty unless intent is refuse.", 60),
    },
    required: [
      "intent",
      "archetype",
      "setting",
      "title",
      "hero",
      "good",
      "bad",
      "shot",
      "counterLabel",
      "extras",
      "pace",
      "goalCount",
      "say",
      "refusalReason",
      "refusalOffer",
    ],
  };
}

// Never throws: a reply that is not JSON, or not a form, is null.
export function parseDirectorReply(text: string): DirectorForm | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const parsed = DirectorFormSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export interface SanitizedForm {
  readonly form: DirectorForm;
  readonly droppedExtras: readonly Extra[];
}

export const NOUN_BLOCKLIST: readonly string[] = [
  "gun",
  "guns",
  "rifle",
  "pistol",
  "knife",
  "blood",
  "gore",
  "corpse",
];

const TITLE_FALLBACK = "Genie Game";
const LABEL_FALLBACK = "score";
const GOAL_FALLBACK = 15;

// The console font draws printable ASCII only (D-42). Anything else would show as a box.
const plain = (text: string): string => {
  let out = "";
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    const isSpace = code === 0x09 || code === 0x0a || code === 0x0d;
    if (isSpace || (code >= 0x20 && code <= 0x7e)) out += ch;
  }
  return out.replace(/\s+/g, " ").trim();
};

const noun = (text: string): string => {
  const cleaned = plain(text).toLowerCase();
  const words = cleaned.split(/[^a-z0-9]+/);
  if (words.some((word) => NOUN_BLOCKLIST.includes(word))) return "";
  return cleaned.slice(0, 24).trim();
};

const clampGoal = (value: number): number => {
  if (!Number.isFinite(value)) return GOAL_FALLBACK;
  return Math.min(50, Math.max(5, Math.round(value)));
};

export function sanitizeForm(form: DirectorForm): SanitizedForm {
  const allowed = EXTRAS_BY_ARCHETYPE[form.archetype];
  const kept: Extra[] = [];
  const dropped: Extra[] = [];
  for (const extra of form.extras) {
    if (kept.includes(extra) || dropped.includes(extra)) continue;
    if (allowed.includes(extra) && kept.length < 2) kept.push(extra);
    else dropped.push(extra);
  }

  const title = plain(form.title);
  const label = plain(form.counterLabel).toLowerCase();
  return {
    form: {
      intent: form.intent,
      archetype: form.archetype,
      setting: form.setting,
      title: title.length >= 1 && title.length <= 20 ? title : TITLE_FALLBACK,
      hero: noun(form.hero),
      good: noun(form.good),
      bad: noun(form.bad),
      shot: form.archetype === "shooter" ? noun(form.shot) : "",
      counterLabel: /^[a-z0-9]{1,6}$/.test(label) ? label : LABEL_FALLBACK,
      extras: kept,
      pace: form.pace,
      goalCount: clampGoal(form.goalCount),
      say: plain(form.say).slice(0, 60).trim(),
      refusalReason: plain(form.refusalReason).slice(0, 60).trim(),
      refusalOffer: plain(form.refusalOffer).slice(0, 60).trim(),
    },
    droppedExtras: dropped,
  };
}
