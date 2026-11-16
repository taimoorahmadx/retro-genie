// The schema limits (design "Limits") and the fixed-point ranges (D-60). Frozen plain data.
// Spec: game-schema-and-template-system, task 2.4. Requirements 3.1, 3.2, 3.4, 3.5.
import { deepFreeze } from "./vocabulary";

// Every value of the design table, in the design's order. Changing one is a spec change.
export const SCHEMA_LIMITS = Object.freeze({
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
} as const);

export type LimitName = keyof typeof SCHEMA_LIMITS;

// Turns a camelCase name into snake_case, one underscore before each capital.
type SnakeCase<S extends string> = S extends `${infer Head}${infer Rest}`
  ? `${Head extends Lowercase<Head> ? Head : `_${Lowercase<Head>}`}${SnakeCase<Rest>}`
  : S;

export type LimitCode = `limit_${SnakeCase<LimitName>}`;

function toSnakeCase(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

// Built from the names so a new limit gets its code without a second list to keep in sync.
export const LIMIT_CODES: { readonly [K in LimitName]: `limit_${SnakeCase<K>}` } = Object.freeze(
  Object.fromEntries(
    Object.keys(SCHEMA_LIMITS).map((name) => [name, `limit_${toSnakeCase(name)}`]),
  ) as { readonly [K in LimitName]: `limit_${SnakeCase<K>}` },
);

export interface FixedRange {
  readonly min: number;
  readonly max: number;
}

// Q23.8 per frame: 256 units is 1 pixel. Used by walk and run speeds, velocities, gravity,
// and jump strength.
export const FIXED_RANGES = deepFreeze({
  speed: { min: 0, max: 1024 },
  velocity: { min: -2048, max: 2048 },
  gravity: { min: 0, max: 128 },
  strength: { min: 0, max: 1536 },
} satisfies Record<string, FixedRange>);
