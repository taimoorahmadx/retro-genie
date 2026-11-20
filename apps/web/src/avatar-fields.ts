// The look controls under the preview. A table, so the modal has no per-subject branches and a
// test can prove every option the package knows has a label.
import {
  type AvatarTraits,
  COLOR_WORDS,
  HAIR_STYLES,
  MARKINGS,
  SKINS,
  SUBJECTS,
  TOPS,
} from "@retrogenie/camera";

type Choice<K extends keyof AvatarTraits> = {
  readonly kind: "choice";
  readonly key: K;
  readonly label: string;
  readonly options: readonly { readonly value: AvatarTraits[K]; readonly label: string }[];
};
type Toggle = {
  readonly kind: "toggle";
  readonly key: "beard" | "glasses";
  readonly label: string;
};
export type Field =
  | Choice<"subject">
  | Choice<"hair">
  | Choice<"hairColor">
  | Choice<"skin">
  | Choice<"top">
  | Choice<"topColor">
  | Choice<"fur">
  | Choice<"markings">
  | Toggle;

const COLOR_LABELS: Readonly<Record<(typeof COLOR_WORDS)[number], string>> = {
  black: "Black",
  brown: "Brown",
  red: "Red",
  orange: "Orange",
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
  purple: "Purple",
  pink: "Pink",
  gray: "Gray",
  white: "White",
};
const colors = COLOR_WORDS.map((value) => ({ value, label: COLOR_LABELS[value] }));

const SUBJECT_LABELS: Readonly<Record<(typeof SUBJECTS)[number], string>> = {
  human: "Person",
  cat: "Cat",
  dog: "Dog",
  other: "Ghost",
};
const HAIR_LABELS: Readonly<Record<(typeof HAIR_STYLES)[number], string>> = {
  bald: "None",
  short: "Short",
  curly: "Curly",
  long: "Long",
};
const SKIN_LABELS: Readonly<Record<(typeof SKINS)[number], string>> = {
  light: "Light",
  dark: "Dark",
};
const TOP_LABELS: Readonly<Record<(typeof TOPS)[number], string>> = {
  tee: "T-shirt",
  hoodie: "Hoodie",
  dress: "Dress",
};
const MARKING_LABELS: Readonly<Record<(typeof MARKINGS)[number], string>> = {
  none: "Plain",
  stripes: "Stripes",
  spots: "Spots",
};

const FIELDS = {
  subject: {
    kind: "choice",
    key: "subject",
    label: "I am a",
    options: SUBJECTS.map((value) => ({ value, label: SUBJECT_LABELS[value] })),
  },
  hair: {
    kind: "choice",
    key: "hair",
    label: "Hair",
    options: HAIR_STYLES.map((value) => ({ value, label: HAIR_LABELS[value] })),
  },
  hairColor: { kind: "choice", key: "hairColor", label: "Hair color", options: colors },
  skin: {
    kind: "choice",
    key: "skin",
    label: "Skin",
    options: SKINS.map((value) => ({ value, label: SKIN_LABELS[value] })),
  },
  top: {
    kind: "choice",
    key: "top",
    label: "Top",
    options: TOPS.map((value) => ({ value, label: TOP_LABELS[value] })),
  },
  topColor: { kind: "choice", key: "topColor", label: "Top color", options: colors },
  fur: { kind: "choice", key: "fur", label: "Color", options: colors },
  markings: {
    kind: "choice",
    key: "markings",
    label: "Markings",
    options: MARKINGS.map((value) => ({ value, label: MARKING_LABELS[value] })),
  },
  beard: { kind: "toggle", key: "beard", label: "Beard" },
  glasses: { kind: "toggle", key: "glasses", label: "Glasses" },
} as const satisfies Record<string, Field>;

// The controls that change the picture for this subject. Others would do nothing, so they are hidden.
export function fieldsFor(subject: AvatarTraits["subject"]): readonly Field[] {
  switch (subject) {
    case "human":
      return [
        FIELDS.subject,
        FIELDS.hair,
        FIELDS.hairColor,
        FIELDS.skin,
        FIELDS.top,
        FIELDS.topColor,
        FIELDS.beard,
        FIELDS.glasses,
      ];
    case "cat":
    case "dog":
      return [FIELDS.subject, FIELDS.fur, FIELDS.markings];
    default:
      return [FIELDS.subject, FIELDS.fur];
  }
}
