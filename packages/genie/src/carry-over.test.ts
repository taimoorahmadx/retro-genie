import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  applyOps,
  deepFreeze,
  type EditOp,
  type Recipe,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it } from "vitest";
import { createAssetLibrary } from "./asset-library";
import { CARRIED_OPS, carryOver } from "./carry-over";
import { expandCompose } from "./compact-compose";
import { toCompact } from "./test-helpers/to-compact";

// Spec: ai-edit-pipeline, task 1.4. Requirements 3.8, 3.9 (design C5).
// After switch_template, carryOver inserts two `set` ops right after the start op: the title, then
// skin.labelStyle, both from the current recipe. After compose it inserts nothing. It writes the
// current title and skin.labelStyle into the compose op's recipe, because a `set` needs its path to
// exist and a compose recipe without them would fail with op_bad_path. A field the composed recipe
// sets itself is kept. Later ops of the reply run after the carried values, so they win by order.

const CTX_BASE = { limits: SCHEMA_LIMITS, sizeFns: standInSizeFns } as const;
const fromHere = (relative: string): URL => new URL(relative, import.meta.url);
const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(fromHere(path)), "utf8"));

const loadSeed = (id: string): ValidRecipe => {
  const result = validateRecipe(readJson(`../../../templates/${id}.json`), {
    catalog: [],
    ...CTX_BASE,
  });
  if (!result.ok) throw new Error(`template ${id} is not valid: ${JSON.stringify(result.error)}`);
  return result.value;
};
const FOREST = loadSeed("haunted-forest-runner");
const CATS = loadSeed("cat-pizza-race");
const CTX = {
  catalog: [
    { id: "haunted-forest-runner", recipe: FOREST },
    { id: "cat-pizza-race", recipe: CATS },
  ],
  ...CTX_BASE,
};
const LIBRARY = createAssetLibrary(readJson("../generated/asset-library.json"));

const setTitle = (value: unknown): EditOp => ({ type: "set", path: ["title"], value });
const setLabel = (value: unknown): EditOp => ({
  type: "set",
  path: ["skin", "labelStyle"],
  value,
});
const switchOp: EditOp = { type: "switch_template", templateId: "cat-pizza-race" };
const composeOp = (recipe: Record<string, unknown>) =>
  ({ type: "compose", recipe }) as const satisfies EditOp;

const carriedTitle = setTitle(FOREST.title);
const carriedLabel = setLabel(FOREST.skin.labelStyle);

// The compose op as carryOver must return it: the same recipe, plus the fields it was missing.
const withCarried = (
  recipe: Record<string, unknown> & { skin: Record<string, unknown> },
  fields: { title?: boolean; labelStyle?: boolean },
): EditOp =>
  composeOp({
    ...recipe,
    ...(fields.title ? { title: FOREST.title } : {}),
    skin: {
      ...recipe.skin,
      ...(fields.labelStyle ? { labelStyle: FOREST.skin.labelStyle } : {}),
    },
  });

describe("CARRIED_OPS", () => {
  it("is 2", () => {
    expect(CARRIED_OPS).toBe(2);
  });
});

describe("carryOver without a start op", () => {
  it("returns an empty list unchanged", () => {
    expect(carryOver(FOREST, [], null)).toEqual([]);
  });

  it("leaves a list that starts with set unchanged", () => {
    const ops: EditOp[] = [setTitle("Boo"), setLabel("plain_cart")];
    expect(carryOver(FOREST, ops, null)).toEqual(ops);
  });

  it("leaves a list that starts with add or remove unchanged", () => {
    const add: EditOp = { type: "add", path: ["rules"], entry: { id: "r1" } };
    const remove: EditOp = { type: "remove", path: ["rules"], id: "r1" };
    expect(carryOver(FOREST, [add, remove], null)).toEqual([add, remove]);
    expect(carryOver(FOREST, [remove, add], null)).toEqual([remove, add]);
  });
});

describe("carryOver after switch_template", () => {
  it("inserts the title and the label style right after the start op", () => {
    expect(carryOver(FOREST, [switchOp], null)).toEqual([switchOp, carriedTitle, carriedLabel]);
  });

  it("keeps the ops after the start op, in order, after the inserted ones", () => {
    const later: EditOp[] = [
      { type: "set", path: ["world", "gravity"], value: 10 },
      { type: "set", path: ["player", "health"], value: 3 },
    ];
    expect(carryOver(FOREST, [switchOp, ...later], null)).toEqual([
      switchOp,
      carriedTitle,
      carriedLabel,
      ...later,
    ]);
  });

  it("puts a later set of the same path after the inserted op, so it wins", () => {
    const own = setTitle("My Game");
    const out = carryOver(FOREST, [switchOp, own], null);
    expect(out).toEqual([switchOp, carriedTitle, carriedLabel, own]);
    expect(out.lastIndexOf(own)).toBeGreaterThan(out.indexOf(carriedTitle));
  });

  it("returns a list of length ops.length + CARRIED_OPS", () => {
    const ops: EditOp[] = [switchOp, setLabel("plain_cart")];
    expect(carryOver(FOREST, ops, null)).toHaveLength(ops.length + CARRIED_OPS);
  });
});

describe("carryOver after compose", () => {
  it("writes the title and label style into the recipe when the composed recipe sets neither", () => {
    const composed = composeOp({ world: {}, skin: { palette: "bone_white" } });
    const out = carryOver(FOREST, [composed], composed);
    expect(out).toEqual([
      withCarried(
        { world: {}, skin: { palette: "bone_white" } },
        { title: true, labelStyle: true },
      ),
    ]);
    expect(out).toHaveLength(1);
  });

  it("uses the first op when no composed op is passed", () => {
    const op = composeOp({ world: {}, skin: { palette: "bone_white" } });
    expect(carryOver(FOREST, [op], null)).toEqual([
      withCarried(
        { world: {}, skin: { palette: "bone_white" } },
        { title: true, labelStyle: true },
      ),
    ]);
  });

  it("keeps the composed title and fills only the label style", () => {
    const composed = composeOp({ title: "Cat Race", skin: { palette: "bone_white" } });
    expect(carryOver(FOREST, [composed], composed)).toEqual([
      withCarried({ title: "Cat Race", skin: { palette: "bone_white" } }, { labelStyle: true }),
    ]);
  });

  it("keeps the composed label style and fills only the title", () => {
    const composed = composeOp({ skin: { palette: "bone_white", labelStyle: "plain_cart" } });
    expect(carryOver(FOREST, [composed], composed)).toEqual([
      withCarried({ skin: { palette: "bone_white", labelStyle: "plain_cart" } }, { title: true }),
    ]);
  });

  it("changes nothing when the composed recipe sets both", () => {
    const composed = composeOp({
      title: "Cat Race",
      skin: { palette: "bone_white", labelStyle: "plain_cart" },
    });
    const later = setTitle("Later");
    expect(carryOver(FOREST, [composed, later], composed)).toEqual([composed, later]);
  });

  it("never inserts a set op: the list keeps its length", () => {
    const composed = composeOp({ skin: { palette: "bone_white" } });
    const later = setLabel("candle_glow");
    const out = carryOver(FOREST, [composed, later], composed);
    expect(out).toHaveLength(2);
    expect(out[1]).toEqual(later);
    expect(out.filter((op) => op.type === "set")).toEqual([later]);
  });

  it("keeps later ops after the compose op, unchanged and in order", () => {
    const composed = composeOp({ skin: { palette: "bone_white" } });
    const later: EditOp[] = [setLabel("candle_glow"), setTitle("Later")];
    expect(carryOver(FOREST, [composed, ...later], composed)).toEqual([
      withCarried({ skin: { palette: "bone_white" } }, { title: true, labelStyle: true }),
      ...later,
    ]);
  });
});

describe("carryOver purity", () => {
  it("does not change its inputs and returns equal output twice", () => {
    const composed = composeOp({ skin: { palette: "bone_white" } });
    const ops = deepFreeze([composed, setTitle("Later")] as EditOp[]);
    const current = deepFreeze(structuredClone(FOREST) as Recipe);
    const before = JSON.stringify({ ops, current });
    const a = carryOver(current, ops, composed);
    const b = carryOver(current, ops, composed);
    expect(a).toEqual(b);
    expect(JSON.stringify({ ops, current })).toBe(before);
    expect(a).not.toBe(ops);
  });
});

describe("carryOver with applyOps", () => {
  const compactWithout = (...fields: ("title" | "labelStyle")[]) => {
    const compact = structuredClone(toCompact(CATS)) as unknown as Record<string, unknown> & {
      skin: Record<string, unknown>;
    };
    if (fields.includes("title")) delete compact.title;
    if (fields.includes("labelStyle")) delete compact.skin.labelStyle;
    return compact;
  };
  const composeFrom = (compact: unknown) => {
    const result = expandCompose(compact, LIBRARY);
    if (!result.ok) throw new Error(`expand failed: ${JSON.stringify(result.error)}`);
    return result.value;
  };

  it("carries the current title and label style into a composed recipe that has none", () => {
    const composed = composeFrom(compactWithout("title", "labelStyle"));
    const ops = carryOver(FOREST, [composed], composed);
    expect(ops).toHaveLength(1);
    const applied = applyOps(FOREST, ops, CTX);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(validateRecipe(applied.value, { catalog: [], ...CTX_BASE }).ok).toBe(true);
    expect(applied.value.title).toBe(FOREST.title);
    expect(applied.value.skin.labelStyle).toBe(FOREST.skin.labelStyle);
    expect(applied.value.templateId).toBe("composed");
  });

  it("keeps the composed title and label style when it sets them", () => {
    const composed = composeFrom(compactWithout());
    const ops = carryOver(FOREST, [composed], composed);
    expect(ops).toEqual([composed]);
    const applied = applyOps(FOREST, ops, CTX);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(validateRecipe(applied.value, { catalog: [], ...CTX_BASE }).ok).toBe(true);
    expect(applied.value.title).toBe(CATS.title);
    expect(applied.value.skin.labelStyle).toBe(CATS.skin.labelStyle);
  });

  it("lets a later set of the title win over the carried title", () => {
    const composed = composeFrom(compactWithout("title", "labelStyle"));
    const ops = carryOver(FOREST, [composed, setTitle("Mine"), setLabel("plain_cart")], composed);
    const applied = applyOps(FOREST, ops, CTX);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.value.title).toBe("Mine");
    expect(applied.value.skin.labelStyle).toBe("plain_cart");
  });

  it("carries the title and label style over a switch_template start", () => {
    const ops = carryOver(FOREST, [switchOp], null);
    const applied = applyOps(FOREST, ops, CTX);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.value.title).toBe(FOREST.title);
    expect(applied.value.skin.labelStyle).toBe(FOREST.skin.labelStyle);
    expect(applied.value.templateId).toBe("cat-pizza-race");
  });
});
