import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SCHEMA_LIMITS, type ValidRecipe, validateRecipe } from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it } from "vitest";
import { expandCompose } from "./compact-compose";
import { closestId } from "./repair-compose";
import { legacyLibrary } from "./test-helpers/legacy-library";
import { toCompact } from "./test-helpers/to-compact";

// Auto-repair before validation (genie fix 3). Each test breaks one detail the way a small model
// does, and checks that the expanded recipe now passes the full validator.
const CTX = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns } as const;
const LIBRARY = legacyLibrary();
const seed = (): ValidRecipe => {
  const url = new URL("../../../templates/cat-pizza-race.json", import.meta.url);
  const result = validateRecipe(JSON.parse(readFileSync(fileURLToPath(url), "utf8")), CTX);
  if (!result.ok) throw new Error("seed invalid");
  return result.value;
};
// biome-ignore lint/suspicious/noExplicitAny: test-only access to untrusted-shape data
type Any = any;
const compactOf = (): Any => structuredClone(toCompact(seed()));

const expandOk = (compact: unknown): Any => {
  const result = expandCompose(compact, LIBRARY);
  if (!result.ok) throw new Error(`expected ok: ${JSON.stringify(result.error)}`);
  const checked = validateRecipe(result.value.recipe, CTX);
  if (!checked.ok) throw new Error(`validator: ${JSON.stringify(checked.error)}`);
  return result.value.recipe;
};

describe("expandCompose auto-repair", () => {
  it("snaps an entity size to the size of its sprite", () => {
    const compact = compactOf();
    const def = compact.entityDefs[0];
    def.size = def.size === 8 ? 16 : 8;
    expect(expandOk(compact).entityDefs[0].size).toBe(seed().entityDefs[0]?.size);
  });

  it("snaps the player size to the size of the player sprite", () => {
    const compact = compactOf();
    compact.player.size = compact.player.size === 8 ? 16 : 8;
    expect(expandOk(compact).player.size).toBe(seed().player.size);
  });

  it("gives a collectible coin a reward and a hazard none", () => {
    const compact = compactOf();
    const coin = compact.entityDefs.find((d: Any) => d.kind === "coin");
    const hazard = compact.entityDefs.find((d: Any) => d.kind === "enemy");
    hazard.role = "hazard";
    coin.reward = null;
    hazard.reward = { counter: compact.counters[0].id, amount: 1 };
    hazard.damage = 0;
    const out = expandOk(compact);
    expect(out.entityDefs.find((d: Any) => d.id === coin.id).reward).toEqual({
      counter: compact.counters[0].id,
      amount: 1,
    });
    const fixed = out.entityDefs.find((d: Any) => d.id === hazard.id);
    expect(fixed.reward).toBeNull();
    expect(fixed.damage).toBeGreaterThanOrEqual(1);
  });

  it("clears damage and reward on a collectible that is not a coin", () => {
    const compact = compactOf();
    const coin = compact.entityDefs.find((d: Any) => d.kind === "coin");
    coin.kind = "item";
    coin.damage = 2;
    const fixed = expandOk(compact).entityDefs.find((d: Any) => d.id === coin.id);
    expect(fixed.reward).toBeNull();
    expect(fixed.damage).toBe(0);
  });

  it("pads short rows, trims long rows, and adds missing rows", () => {
    const compact = compactOf();
    const level = compact.levels[0];
    level.rows[1] = level.rows[1].slice(0, 5);
    level.rows[2] = `${level.rows[2]}${level.rows[2]}`;
    level.rows = level.rows.slice(0, level.height - 2);
    const out = expandOk(compact).levels[0];
    expect(out.rows).toHaveLength(level.height);
    for (const row of out.rows) expect([...row]).toHaveLength(level.width);
  });

  it("replaces a character that is not in the legend", () => {
    const compact = compactOf();
    const level = compact.levels[0];
    level.rows[1] = `Z${level.rows[1].slice(1)}`;
    const out = expandOk(compact).levels[0];
    expect(out.rows[1]).not.toContain("Z");
  });

  it("adds ids that are missing from placements, and a null condition on rules", () => {
    const compact = compactOf();
    const level = compact.levels[0];
    for (const p of level.placements) delete p.id;
    for (const r of compact.rules) delete r.condition;
    const out = expandOk(compact);
    const ids = out.levels[0].placements.map((p: Any) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(out.rules.every((r: Any) => r.condition === null)).toBe(true);
  });

  it("moves a placement that lies outside the map to the edge", () => {
    const compact = compactOf();
    const level = compact.levels[0];
    level.placements[0].x = 999;
    level.placements[0].y = -4;
    const placed = expandOk(compact).levels[0].placements[0];
    expect(placed.x).toBe(level.width - 1);
    expect(placed.y).toBe(0);
  });

  it("cuts long text to the limits", () => {
    const compact = compactOf();
    compact.title = "A title that is far too long for the cartridge";
    compact.counters[0].label = "ABCDEFGHIJ";
    const out = expandOk(compact);
    expect([...out.title].length).toBeLessThanOrEqual(SCHEMA_LIMITS.titleLengthMax);
    expect([...out.counters[0].label].length).toBeLessThanOrEqual(SCHEMA_LIMITS.counterLabelMax);
  });

  it("snaps an invented sprite id to the closest real one", () => {
    const compact = compactOf();
    const real = compact.art[0].sprite as string;
    compact.art[0].sprite = real.toUpperCase();
    const out = expandOk(compact);
    expect(out.artSlots[0].frames.length).toBeGreaterThan(0);
  });

  it("never changes the object it was given", () => {
    const compact = compactOf();
    compact.entityDefs[0].size = compact.entityDefs[0].size === 8 ? 16 : 8;
    const before = JSON.stringify(compact);
    expandOk(compact);
    expect(JSON.stringify(compact)).toBe(before);
  });
});

describe("closestId", () => {
  const candidates = [
    { id: "ghost.float", tags: ["enemy", "fly", "ghost", "ghosts"] },
    { id: "bat.flap", tags: ["bat", "bats", "enemy", "fly", "night"] },
    { id: "coin.spin", tags: ["coin", "coins", "collect", "score"] },
  ];

  it("returns an exact id, whatever its case", () => {
    expect(closestId("BAT.FLAP", candidates)).toBe("bat.flap");
  });

  it("picks the id that shares the most words", () => {
    expect(closestId("flying_ghost", candidates)).toBe("ghost.float");
    expect(closestId("coins", candidates)).toBe("coin.spin");
  });

  it("returns null when nothing shares a word", () => {
    expect(closestId("qqq.zzz", candidates)).toBeNull();
  });
});
