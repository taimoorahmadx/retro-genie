import type { ValidRecipe } from "@retrogenie/schema";
import {
  artOps,
  counterLabelOp,
  extrasOps,
  type GameTexts,
  paceOps,
  skinOps,
  textOps,
  titleOp,
} from "./common";
import type { GenreDef, GenreInput } from "./types";

// The three genres that keep their base's levels, controls and goals (platformer, runner, flapper).
// They change the art, skin, texts, pace and extras, and may move the start tile of the first level.

export interface StartShift {
  readonly x?: number;
  readonly y?: number;
}

export function reskinOps(
  def: GenreDef,
  input: GenreInput,
  texts: GameTexts,
  starts: readonly StartShift[],
): unknown[] {
  const { form, art, setting, base, variant } = input;
  const ops: unknown[] = [
    ...artOps(def, art),
    ...skinOps(setting),
    titleOp(form.title),
    ...counterLabelOp(base, form.counterLabel),
    ...paceOps(base, form.pace),
    ...extrasOps(base, form.extras),
    ...textOps(base, texts),
  ];
  const level = base.levels[0];
  const shift = starts[variant % Math.max(1, starts.length)];
  if (level !== undefined && shift !== undefined) {
    ops.push({
      type: "set",
      path: ["levels", level.id, "start"],
      value: { x: shift.x ?? level.start.x, y: shift.y ?? level.start.y },
    });
  }
  return ops;
}

// What a reskinned genre must keep from its base: the control style, the size of every level, and
// the kind and role of every entity that the levels place.
export interface Shape {
  readonly control: string;
  readonly levels: readonly {
    readonly id: string;
    readonly width: number;
    readonly height: number;
  }[];
  readonly defs: Readonly<Record<string, { readonly kind: string; readonly role: string }>>;
}

export function checkShape(recipe: ValidRecipe, shape: Shape): string | null {
  if (recipe.player.control !== shape.control) return "the controls changed";
  if (recipe.player.health < 1) return "the hero has no health";
  if (recipe.levels.length !== shape.levels.length) return "the number of levels changed";
  for (const [index, expected] of shape.levels.entries()) {
    const level = recipe.levels[index];
    if (
      level === undefined ||
      level.id !== expected.id ||
      level.width !== expected.width ||
      level.height !== expected.height
    ) {
      return `level ${expected.id} changed shape`;
    }
  }
  for (const level of recipe.levels) {
    for (const placement of level.placements) {
      const def = recipe.entityDefs.find((candidate) => candidate.id === placement.def);
      const expected = shape.defs[placement.def];
      if (def === undefined || expected === undefined) return `${placement.id} has an unknown def`;
      if (def.kind !== expected.kind || def.role !== expected.role) {
        return `${placement.def} changed kind or role`;
      }
    }
  }
  return null;
}
