import type { Archetype } from "../director";
import { CATCHER } from "./catcher";
import { FLAPPER } from "./flapper";
import { PLATFORMER } from "./platformer";
import { RUNNER } from "./runner";
import { SHOOTER } from "./shooter";
import type { GenreDef } from "./types";

export const GENRES: Readonly<Partial<Record<Archetype, GenreDef>>> = Object.freeze({
  catcher: CATCHER,
  shooter: SHOOTER,
  platformer: PLATFORMER,
  runner: RUNNER,
  flapper: FLAPPER,
});

// Phase 2 only: maze_chase and key_hunt use platformer, dodger uses flapper, race uses runner.
// Phase 3 removes these.
const PHASE_2_STAND_INS: Readonly<Partial<Record<Archetype, Archetype>>> = {
  maze_chase: "platformer",
  key_hunt: "platformer",
  dodger: "flapper",
  race: "runner",
};

export function genreFor(archetype: Archetype): GenreDef {
  const own = GENRES[archetype];
  if (own !== undefined) return own;
  const standIn = PHASE_2_STAND_INS[archetype];
  const genre = standIn === undefined ? undefined : GENRES[standIn];
  // Every archetype has a genre or a stand-in, so this only guards a future archetype.
  return genre ?? CATCHER;
}
