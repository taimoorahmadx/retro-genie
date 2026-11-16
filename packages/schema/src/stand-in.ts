// Stand-in size functions, used until the cartridge format (spec CF) ships real ones. Both return
// the UTF-8 byte length of the recipe's JSON text. Compressed size is at most that, so the
// encoded check is an upper bound, not a measurement.
// Spec: game-schema-and-template-system, task 3.2. Requirements 4.16.
import type { Recipe } from "./recipe";
import type { SizeFns } from "./validate";

const utf8Length = (recipe: Recipe): number =>
  new TextEncoder().encode(JSON.stringify(recipe)).length;

export const standInSizeFns: SizeFns = {
  decompressed: utf8Length,
  encoded: utf8Length,
};
