import { createGame, stepGame } from "@retrogenie/engines";
import {
  type Archetype,
  type AssetLibrary,
  assemble,
  createAssetLibrary,
  GENRES,
  isBlankSprite,
  resolveArtByTags,
} from "@retrogenie/genie";
import assetLibraryJson from "@retrogenie/genie/asset-library.json";
import type { ValidRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { checkPlayable } from "./play-check";
import { seedEditContext } from "./seeds";

// The genres take 16 px library art for the hero, the bad things and the pickups (D-113). Entity
// size follows the art, so these runs build every genre with big art in every slot that allows it,
// check the game is still a game, and play it for 20 seconds counting sprites per scanline: the
// console draws ten per line, and an entity that does not fit is dropped along with every entity
// after it, so a crowded line makes things blink out.
const LIBRARY: AssetLibrary = createAssetLibrary(assetLibraryJson);
const FX_ONE = 256;
const FRAMES = 1200;
const SCREEN = { w: 160, h: 144 } as const;
const LINE_MAX = 10;

type Slot = "hero" | "good" | "bad";
const ROLE: Readonly<Record<Slot, string>> = { hero: "hero", good: "pickup", bad: "enemy" };

const bigSprite = (slot: Slot, taken: ReadonlySet<string>): string => {
  const ids = [...LIBRARY.sprites.keys()].sort();
  const id = ids.find((candidate) => {
    const sprite = LIBRARY.sprites.get(candidate);
    return (
      sprite !== undefined &&
      sprite.size === 16 &&
      sprite.roles.includes(ROLE[slot] as never) &&
      !taken.has(candidate) &&
      !isBlankSprite(LIBRARY, candidate)
    );
  });
  if (id === undefined) throw new Error(`no 16 px ${slot} sprite in the library`);
  return id;
};

const bigArt = (archetype: Archetype) => {
  const genre = GENRES[archetype];
  if (genre === undefined) throw new Error(archetype);
  const art = {
    hero: genre.slots.hero.fallback,
    good: genre.slots.good.fallback,
    bad: genre.slots.bad.fallback,
    shot: genre.slots.shot?.fallback ?? null,
  };
  const taken = new Set<string>([art.shot ?? ""]);
  for (const slot of ["hero", "good", "bad"] as const) {
    if (!genre.slots[slot].sizes.includes(16)) continue;
    const id = bigSprite(slot, taken);
    taken.add(id);
    art[slot] = id;
  }
  return { genre, art };
};

const form = (archetype: Archetype) => ({
  intent: "new_game" as const,
  archetype,
  setting: "forest" as const,
  title: "Big Art",
  hero: "",
  good: "",
  bad: "",
  shot: "",
  counterLabel: "score",
  extras: [],
  pace: "normal" as const,
  goalCount: 15,
  say: "Done.",
  refusalReason: "",
  refusalOffer: "",
});

const BUTTON = { right: 0x01, left: 0x02, up: 0x04, down: 0x08, a: 0x10, b: 0x20 } as const;
const mask = (frame: number): number => {
  const sweep = Math.floor(frame / 90) % 4;
  const dir = [BUTTON.right, BUTTON.up, BUTTON.left, BUTTON.down][sweep] ?? 0;
  return dir | (frame % 24 < 12 ? BUTTON.a : 0) | (frame % 20 < 10 ? BUTTON.b : 0);
};

// The most sprites any scanline holds at once, for a level that fits on one screen.
function busiestLine(recipe: ValidRecipe): number | null {
  const level = recipe.levels[0];
  if (level === undefined || level.width > 20 || level.height > 18) return null;
  let state = createGame(recipe, 1);
  let worst = 0;
  for (let frame = 0; frame < FRAMES && state.outcome === 0; frame += 1) {
    state = stepGame(state, mask(frame)).state;
    if (state.levelIndex !== 0) break;
    const lines = new Array<number>(SCREEN.h).fill(0);
    const bodies: { x: number; y: number; size: number }[] = [
      {
        x: Math.floor(state.player.x / FX_ONE),
        y: Math.floor(state.player.y / FX_ONE),
        size: state.def.playerSize,
      },
      ...state.entities.map((entity) => ({
        x: Math.floor(entity.x / FX_ONE),
        y: Math.floor(entity.y / FX_ONE),
        size: state.def.entityDefs[entity.def]?.size ?? 8,
      })),
    ];
    for (const body of bodies) {
      for (let dy = 0; dy < body.size; dy += 8) {
        for (let dx = 0; dx < body.size; dx += 8) {
          const x = body.x + dx;
          const y = body.y + dy;
          if (x >= SCREEN.w || x + 8 <= 0 || y >= SCREEN.h || y + 8 <= 0) continue;
          for (let row = Math.max(0, y); row < Math.min(SCREEN.h, y + 8); row += 1) {
            lines[row] = (lines[row] ?? 0) + 1;
          }
        }
      }
    }
    worst = Math.max(worst, ...lines);
  }
  return worst;
}

const ARCHETYPES: readonly Archetype[] = [
  "catcher",
  "dodger",
  "flapper",
  "key_hunt",
  "maze_chase",
  "platformer",
  "race",
  "runner",
  "shooter",
];

describe("every genre with 16 px art", () => {
  for (const archetype of ARCHETYPES) {
    it(`${archetype}: big art makes a playable game, entity sizes follow the art`, () => {
      const { genre, art } = bigArt(archetype);
      for (let seed = 0; seed < genre.variants; seed += 1) {
        const result = assemble({
          form: form(archetype),
          art,
          seed,
          ctx: seedEditContext(),
          library: LIBRARY,
          playCheck: checkPlayable,
        });
        if (!result.ok) throw new Error(`${archetype}: ${result.reason}`);
        // The big art is used as it is: no retry with the genre's own art.
        expect(result.usedFallback).toBe(false);
        const recipe = result.recipe;
        const heroWants = genre.slots.hero.sizes.includes(16) ? 16 : 8;
        expect(recipe.player.size).toBe(heroWants);
        for (const def of recipe.entityDefs) {
          const slot = recipe.artSlots.find((candidate) => candidate.id === def.artSlot);
          expect(slot?.frames.every((frame) => frame.length === (def.size === 8 ? 1 : 4))).toBe(
            true,
          );
          if (def.kind === "projectile") expect(def.size).toBe(8);
        }
        expect(genre.invariants(recipe)).toBeNull();
        const worst = busiestLine(recipe);
        if (worst !== null) expect(worst).toBeLessThanOrEqual(LINE_MAX);
      }
    });
  }

  it('the wish "ufo shooting aliens" picks the UFO and an alien, not the cat and the blob', () => {
    const { art, notes } = resolveArtByTags(
      { ...form("shooter"), hero: "ufo", bad: "alien" },
      GENRES.shooter ??
        (() => {
          throw new Error("no shooter");
        })(),
      LIBRARY,
    );
    expect(art.hero).toBe("hero.retro_ufo");
    expect(art.bad).toMatch(/alien/);
    expect(notes).toEqual([]);
  });

  it("builds the UFO shooter from the wish: a 16 px UFO hero, aliens, a playable game", () => {
    const shooter = GENRES.shooter;
    if (shooter === undefined) throw new Error("no shooter");
    const wished = { ...form("shooter"), hero: "ufo", bad: "alien" };
    const { art } = resolveArtByTags(wished, shooter, LIBRARY);
    const result = assemble({
      form: wished,
      art,
      seed: 0,
      ctx: seedEditContext(),
      library: LIBRARY,
      playCheck: checkPlayable,
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.usedFallback).toBe(false);
    expect(result.recipe.player.size).toBe(16);
    expect(result.recipe.entityDefs.find((def) => def.id === "bad_walk")?.size).toBe(16);
    const ufo = LIBRARY.sprites.get("hero.retro_ufo");
    expect(ufo?.size).toBe(16);
  });
});
