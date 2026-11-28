import { LIMITS, PALETTES, type Simulation } from "@retrogenie/console";

/** Marker string identifying a TypeScript code cartridge. */
export const CODE_CARTRIDGE_KIND = "retrogenie.code_cartridge.v1";

const TITLE_LENGTH_MAX = LIMITS.screenTilesX;
const VALID_PALETTE_IDS = new Set<string>(PALETTES.map((p) => p.id));

/** A developer-authored TypeScript cartridge exported as `cartridge`. */
export interface CodeCartridge<S> {
  readonly kind: typeof CODE_CARTRIDGE_KIND;
  readonly title: string;
  readonly paletteId: string;
  readonly simulation: Simulation<S>;
  readonly initial: (seed: number) => S;
}

/** Stamps a cartridge definition with `CODE_CARTRIDGE_KIND`. */
export function defineCartridge<S>(c: Omit<CodeCartridge<S>, "kind">): CodeCartridge<S> {
  return {
    kind: CODE_CARTRIDGE_KIND,
    ...c,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Pure shape check for a `CodeCartridge`; never invokes any function it inspects. */
export function isCodeCartridge(x: unknown): x is CodeCartridge<unknown> {
  if (!isRecord(x)) return false;
  if (x.kind !== CODE_CARTRIDGE_KIND) return false;
  if (typeof x.title !== "string" || x.title.length === 0 || x.title.length > TITLE_LENGTH_MAX) {
    return false;
  }
  if (typeof x.paletteId !== "string" || !VALID_PALETTE_IDS.has(x.paletteId)) {
    return false;
  }
  if (typeof x.initial !== "function") return false;
  if (!isRecord(x.simulation)) return false;
  return (
    typeof x.simulation.step === "function" &&
    typeof x.simulation.render === "function" &&
    typeof x.simulation.hash === "function"
  );
}

