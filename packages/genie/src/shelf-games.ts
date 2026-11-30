import type { Archetype } from "./director";
import { wishWords } from "./pattern-select";

// What the genie knows about the seven Arcade Shelf games it may switch to (level 2). `about` goes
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
  {
    id: "star-blaster",
    about:
      "Space shooter. Fly the ship in four directions, press B to fire up, blast rocks and aliens, beat the Mothership.",
    keywords: [
      "space",
      "spaceship",
      "ship",
      "rocket",
      "star",
      "stars",
      "galaxy",
      "alien",
      "aliens",
      "ufo",
      "asteroid",
      "asteroids",
      "mothership",
      "invader",
      "invaders",
      "galaga",
      "starship",
      "cosmos",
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

// The archetype that each shelf game stands for (D-111). Star Blaster is a shelf game but has no
// archetype here: the shooter keeps its own keywords and the shooter genre builds its games.
const ARCHETYPE_OF: Readonly<Record<string, Archetype>> = {
  "pumpkin-patch": "catcher",
  "graveyard-dash": "runner",
  "ghost-flap": "flapper",
  "haunted-forest": "platformer",
  "candy-muncher": "maze_chase",
  "crypt-crawler": "key_hunt",
};

const SHOOTER_KEYWORDS: readonly string[] = [
  "shoot",
  "shooting",
  "shooter",
  "blast",
  "blaster",
  "fire",
  "fireball",
  "laser",
  "zap",
  "wizard",
  "spell",
];

const keywordScore = (words: readonly string[], keywords: readonly string[]): number =>
  keywords.filter((keyword) => words.some((word) => matches(word, keyword))).length;

// The archetype whose keywords the wish hits most, or null when none matches. A tie keeps the
// shelf game that comes first, except that the shooter wins a tie: "shoot the bats" is a shooter. This is the offline fallback: it never
// reads anything but the wish.
export function archetypeFromWish(wish: string): Archetype | null {
  const words = [...wishWords(wish)];
  let best: Archetype | null = null;
  let bestScore = 0;
  for (const game of SHELF_GAMES) {
    const archetype = ARCHETYPE_OF[game.id];
    if (archetype === undefined) continue;
    const score = keywordScore(words, game.keywords);
    if (score > bestScore) {
      best = archetype;
      bestScore = score;
    }
  }
  const shooterScore = keywordScore(words, SHOOTER_KEYWORDS);
  if (shooterScore > 0 && shooterScore >= bestScore) best = "shooter";
  return best;
}
