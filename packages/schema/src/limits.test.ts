// Pins SCHEMA_LIMITS (32 rows of the design "Limits" table), the limit codes, and the
// fixed-point ranges (D-60).
// Spec: game-schema-and-template-system, task 2.4. Requirements 3.1, 3.2, 3.4, 3.5.
import { describe, expect, expectTypeOf, it } from "vitest";
import { FIXED_RANGES, LIMIT_CODES, type LimitName, SCHEMA_LIMITS } from "./limits";

const EXPECTED_LIMITS: Readonly<Record<string, number>> = {
  levelsMax: 8,
  levelWidthMax: 128,
  levelHeightMax: 64,
  levelCellsTotalMax: 16_384,
  entityDefsMax: 32,
  placementsPerLevelMax: 64,
  areasPerLevelMax: 16,
  rulesMax: 64,
  actionsPerRuleMax: 8,
  artSlotsMax: 48,
  artFramesMax: 4,
  audioSlotsMax: 40,
  flagsMax: 32,
  inventorySlots: 8,
  liveEntitiesMax: 64,
  opsPerEditMax: 64,
  titleLengthMax: 20,
  textLengthMax: 60,
  idLengthMax: 24,
  scoreMax: 999_999,
  healthMax: 99,
  timerFramesMax: 36_000,
  goalsMax: 4,
  screenShakeFramesMax: 30,
  cartridgeDecompressedMax: 524_288,
  cartridgeCompressedMax: 65_536,
  countersMax: 4,
  counterLabelMax: 6,
  behaviorsPerEntityMax: 3,
  spawnersPerLevelMax: 4,
  wanderFramesMax: 120,
  dashFramesMax: 30,
};

function toSnake(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

describe("SCHEMA_LIMITS", () => {
  it("holds exactly the 32 rows of the design table with the design values", () => {
    expect(Object.keys(SCHEMA_LIMITS).sort()).toEqual(Object.keys(EXPECTED_LIMITS).sort());
    expect(Object.keys(SCHEMA_LIMITS)).toHaveLength(32);
    for (const [name, value] of Object.entries(EXPECTED_LIMITS)) {
      expect(SCHEMA_LIMITS[name as LimitName], name).toBe(value);
    }
  });

  it("holds plain numbers only", () => {
    for (const value of Object.values(SCHEMA_LIMITS)) {
      expect(typeof value).toBe("number");
      expect(Number.isInteger(value)).toBe(true);
    }
  });

  it("is frozen and a strict-mode write throws", () => {
    expect(Object.isFrozen(SCHEMA_LIMITS)).toBe(true);
    expect(() => {
      (SCHEMA_LIMITS as Record<string, number>).levelsMax = 99;
    }).toThrow(TypeError);
    expect(() => {
      (SCHEMA_LIMITS as Record<string, number>).brandNewLimit = 1;
    }).toThrow(TypeError);
    expect(() => {
      delete (SCHEMA_LIMITS as Record<string, number>).levelsMax;
    }).toThrow(TypeError);
    expect(SCHEMA_LIMITS.levelsMax).toBe(8);
  });

  it("placementsPerLevelMax equals liveEntitiesMax", () => {
    expect(SCHEMA_LIMITS.placementsPerLevelMax).toBe(SCHEMA_LIMITS.liveEntitiesMax);
  });

  it("does not hold console limits or the archived battle limits", () => {
    const keys = Object.keys(SCHEMA_LIMITS);
    for (const name of ["tileBankMax", "movesPerFighterMax", "nameLengthMax"]) {
      expect(keys).not.toContain(name);
    }
  });

  it("LimitName is the key union of SCHEMA_LIMITS", () => {
    expectTypeOf<LimitName>().toEqualTypeOf<keyof typeof SCHEMA_LIMITS>();
  });
});

describe("LIMIT_CODES", () => {
  it("keys equal the SCHEMA_LIMITS keys", () => {
    expect(Object.keys(LIMIT_CODES).sort()).toEqual(Object.keys(SCHEMA_LIMITS).sort());
  });

  it("every limit has code limit_ plus its name in snake_case", () => {
    for (const name of Object.keys(SCHEMA_LIMITS)) {
      expect(LIMIT_CODES[name as LimitName], name).toBe(`limit_${toSnake(name)}`);
    }
  });

  it("pins sample codes", () => {
    expect(LIMIT_CODES.idLengthMax).toBe("limit_id_length_max");
    expect(LIMIT_CODES.levelCellsTotalMax).toBe("limit_level_cells_total_max");
    expect(LIMIT_CODES.inventorySlots).toBe("limit_inventory_slots");
    expect(LIMIT_CODES.textLengthMax).toBe("limit_text_length_max");
  });

  it("codes are unique and lower snake_case", () => {
    const codes = Object.values(LIMIT_CODES);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) {
      expect(code).toMatch(/^limit_[a-z]+(_[a-z]+)*$/);
    }
  });
});

describe("FIXED_RANGES", () => {
  it("has exactly four entries with the D-60 ranges", () => {
    expect(Object.keys(FIXED_RANGES).sort()).toEqual(["gravity", "speed", "strength", "velocity"]);
    expect(FIXED_RANGES.speed).toEqual({ min: 0, max: 1024 });
    expect(FIXED_RANGES.velocity).toEqual({ min: -2048, max: 2048 });
    expect(FIXED_RANGES.gravity).toEqual({ min: 0, max: 128 });
    expect(FIXED_RANGES.strength).toEqual({ min: 0, max: 1536 });
  });

  it("has no projectileSpeed entry", () => {
    expect(Object.keys(FIXED_RANGES)).not.toContain("projectileSpeed");
  });

  it("is deep frozen: writes throw in strict mode at both levels", () => {
    expect(Object.isFrozen(FIXED_RANGES)).toBe(true);
    for (const range of Object.values(FIXED_RANGES)) {
      expect(Object.isFrozen(range)).toBe(true);
    }
    expect(() => {
      (FIXED_RANGES as Record<string, unknown>).speed = { min: 0, max: 1 };
    }).toThrow(TypeError);
    expect(() => {
      (FIXED_RANGES.speed as { max: number }).max = 1;
    }).toThrow(TypeError);
    expect(() => {
      (FIXED_RANGES.velocity as { min: number }).min = 0;
    }).toThrow(TypeError);
    expect(FIXED_RANGES.speed.max).toBe(1024);
  });
});
