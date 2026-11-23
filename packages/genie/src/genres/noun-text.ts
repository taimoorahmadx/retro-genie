import { TEXT_MAX } from "./common";

// A game text that names one of the player's nouns, or the fallback when the noun is empty or the
// whole text would not fit on the screen.
export function withNoun(prefix: string, noun: string, suffix: string, fallback: string): string {
  if (noun === "") return fallback;
  const text = `${prefix}${noun}${suffix}`;
  return text.length <= TEXT_MAX ? text : fallback;
}
