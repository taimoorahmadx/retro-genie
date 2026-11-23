import type { DirectorForm, Extra } from "./director";
import { GENIE_DONE_LINE } from "./genie-lines";
import type { ArtNote } from "./genres/types";

// The line the genie says after a wish. The Director may write one, but when the console could not
// give the player exactly what they asked for, the line is written here, in code, so it never
// claims more than the game has (D-111). Printable ASCII only, at most 60 characters.

export const SAY_MAX = 60;

const plain = (text: string): string => {
  let out = "";
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) out += ch;
  }
  return out.replace(/\s+/g, " ").trim();
};

const article = (word: string): string => (/^[aeiou]/i.test(word) ? "an" : "a");

// The same note at two lengths: the full one and a short one for a long noun.
const noteLines = (note: ArtNote): readonly [string, string] => [
  `No ${note.noun} in my lamp, so ${article(note.used)} ${note.used} it is!`,
  `No ${note.noun}, so ${note.used} it is!`,
];

const extraLine = (extra: Extra): string => `No ${extra.replace(/_/g, " ")} this time.`;

export function buildSay(
  form: DirectorForm,
  notes: readonly ArtNote[],
  droppedExtras: readonly Extra[],
): string {
  const note = notes[0];
  const dropped = droppedExtras[0];
  if (note === undefined && dropped === undefined) {
    const say = plain(form.say).slice(0, SAY_MAX).trim();
    return say === "" ? GENIE_DONE_LINE : say;
  }

  const title = plain(form.title);
  const [long, short] = note === undefined ? ["", ""] : noteLines(note);
  const extra = dropped === undefined ? "" : extraLine(dropped);
  const join = (...parts: readonly string[]): string =>
    plain(parts.filter((part) => part !== "").join(" "));
  const withTitle = (text: string): string => (title === "" ? text : join(`${title}!`, text));

  // Best first: the title goes before the extra, and the extra goes before the long note.
  const choices = [
    withTitle(join(long, extra)),
    join(long, extra),
    withTitle(long),
    long,
    withTitle(join(short, extra)),
    join(short, extra),
    withTitle(short),
    short,
    withTitle(extra),
    extra,
  ];
  const fits = choices.find((choice) => choice !== "" && choice.length <= SAY_MAX);
  return (
    fits ??
    plain(choices[1] ?? choices[0] ?? "")
      .slice(0, SAY_MAX)
      .trim()
  );
}
