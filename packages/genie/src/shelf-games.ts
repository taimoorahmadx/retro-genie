import { wishWords } from "./pattern-select";

// What the genie knows about the six Arcade Shelf games it may switch to (level 2). `about` goes
// to the model in the TEMPLATES block, so it can pick the nearest game for a wish. `keywords` let
// plain code pick one when the model gives no usable reply. A game with no entry here still works
// as a switch target: it just has no blurb and is never picked by the fallback.
export interface ShelfGameInfo {
  readonly id: string;
  readonly about: string;
  readonly keywords: readonly string[];
}

export const SHELF_GAMES: readonly ShelfGameInfo[] = [
  {
    id: "candy-muncher",
    about: "Maze. Eat every candy while ghosts chase you. A power candy scares the ghosts.",
    keywords: [
      "candy",
      "candies",
      "sweet",
      "sweets",
      "eat",
      "eating",
      "munch",
      "muncher",
      "pac",
      "pacman",
      "maze",
      "chomp",
      "treat",
      "treats",
      "chase",
      "chasing",
      "chaser",
      "lollipop",
    ],
  },
  {
    id: "crypt-crawler",
    about: "Crypt maze. Find keys, open doors, grab candles, reach the exit. Ghosts haunt it.",
    keywords: [
      "crypt",
      "dungeon",
      "key",
      "keys",
      "door",
      "doors",
      "mansion",
      "castle",
      "explore",
      "treasure",
      "escape",
      "tomb",
      "lock",
      "locked",
    ],
  },
  {
    id: "ghost-flap",
    about: "Endless flyer. Press A to flap past bats and grab candles. No goal: survive.",
    keywords: [
      "flap",
      "flappy",
      "fly",
      "flying",
      "flies",
      "bird",
      "wings",
      "sky",
      "float",
      "floating",
      "bat",
      "bats",
      "glide",
      "soar",
    ],
  },
  {
    id: "graveyard-dash",
    about: "Endless runner. Press A to jump over spikes, dodge bats, grab coins.",
    keywords: [
      "run",
      "runs",
      "running",
      "runner",
      "jump",
      "jumping",
      "jumps",
      "skeleton",
      "tombstone",
      "tombstones",
      "graveyard",
      "dash",
      "endless",
      "spike",
      "spikes",
      "hurdle",
      "grave",
      "bones",
    ],
  },
  {
    id: "haunted-forest",
    about: "Platformer. Run and jump through forest levels, grab coins, reach the door.",
    keywords: [
      "platform",
      "platformer",
      "forest",
      "tree",
      "trees",
      "adventure",
      "mario",
      "climb",
      "woods",
      "level",
      "levels",
      "coin",
      "coins",
    ],
  },
  {
    id: "pumpkin-patch",
    about: "Catcher. Slide left and right to catch falling pumpkins and dodge the rotten ones.",
    keywords: [
      "pumpkin",
      "pumpkins",
      "catch",
      "catching",
      "fall",
      "falling",
      "falls",
      "dodge",
      "dodging",
      "basket",
      "rain",
      "fruit",
      "drop",
      "dropping",
      "apples",
    ],
  },
];

const infoOf = (id: string): ShelfGameInfo | undefined =>
  SHELF_GAMES.find((game) => game.id === id);

export const shelfAbout = (id: string): string | null => infoOf(id)?.about ?? null;

// A wish word and a keyword match when they are equal, or when one starts with the other and
// both have at least 4 letters ("jumping" and "jump"). There is no stemming beyond that.
const matches = (word: string, keyword: string): boolean => {
  if (word === keyword) return true;
  if (word.length < 4 || keyword.length < 4) return false;
  return word.startsWith(keyword) || keyword.startsWith(word);
};

// The shelf game a wish is closest to and how many of its keywords the wish hits, or null when no
// keyword matches. `ids` limits the choice to games the app can really load, in the order a tie keeps.
export function rankShelfGame(
  wish: string,
  ids: readonly string[],
): { readonly id: string; readonly score: number } | null {
  const words = [...wishWords(wish)];
  let best: string | null = null;
  let bestScore = 0;
  for (const id of ids) {
    const info = infoOf(id);
    if (info === undefined) continue;
    let score = 0;
    for (const keyword of info.keywords) {
      if (words.some((word) => matches(word, keyword))) score += 1;
    }
    if (score > bestScore) {
      best = id;
      bestScore = score;
    }
  }
  return best === null ? null : { id: best, score: bestScore };
}

export function pickShelfGame(wish: string, ids: readonly string[]): string | null {
  return rankShelfGame(wish, ids)?.id ?? null;
}
