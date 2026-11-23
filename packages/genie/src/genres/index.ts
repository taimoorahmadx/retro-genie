import type { Archetype } from "../director";
import { CATCHER } from "./catcher";
import { DODGER } from "./dodger";
import { FLAPPER } from "./flapper";
import { KEY_HUNT } from "./key-hunt";
import { MAZE_CHASE } from "./maze-chase";
import { PLATFORMER } from "./platformer";
import { RACE } from "./race";
import { RUNNER } from "./runner";
import { SHOOTER } from "./shooter";
import type { GenreDef } from "./types";

export const GENRES: Readonly<Partial<Record<Archetype, GenreDef>>> = Object.freeze({
  catcher: CATCHER,
  shooter: SHOOTER,
  platformer: PLATFORMER,
  runner: RUNNER,
  flapper: FLAPPER,
  maze_chase: MAZE_CHASE,
  key_hunt: KEY_HUNT,
  dodger: DODGER,
  race: RACE,
});

export function genreFor(archetype: Archetype): GenreDef {
  // Every archetype has a genre. The catcher only guards an archetype added without one.
  return GENRES[archetype] ?? CATCHER;
}
