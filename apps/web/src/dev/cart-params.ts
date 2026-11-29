import { SCHEMA_LIMITS } from "@retrogenie/schema";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEED_RE = /^(?:0|[1-9]\d*)$/;
const SEED_MAX = 4_294_967_295;
const DEFAULT_SEED = 1;

export type CartParamsResult =
  | { readonly ok: true; readonly slug: string; readonly seed: number }
  | { readonly ok: false; readonly error: string };

/** Parses `?cart=<slug>&seed=<u32>` from a URL search string, returning `null` when `?cart` is absent. */
export function parseCartParams(search: string): CartParamsResult | null {
  try {
    const params = new URLSearchParams(search);
    if (!params.has("cart")) {
      return null;
    }

    const slug = params.get("cart") ?? "";
    if (slug.length === 0 || slug.length > SCHEMA_LIMITS.idLengthMax || !SLUG_RE.test(slug)) {
      return {
        ok: false,
        error: `Invalid cartridge slug '${slug}'. Expected kebab-case up to ${SCHEMA_LIMITS.idLengthMax} chars.`,
      };
    }

    if (!params.has("seed")) {
      return { ok: true, slug, seed: DEFAULT_SEED };
    }

    const rawSeed = params.get("seed") ?? "";
    if (!SEED_RE.test(rawSeed)) {
      return {
        ok: false,
        error: `Invalid seed '${rawSeed}'. Expected an integer from 0 to ${SEED_MAX}.`,
      };
    }

    const seed = Number(rawSeed);
    if (!Number.isSafeInteger(seed) || seed < 0 || seed > SEED_MAX) {
      return {
        ok: false,
        error: `Seed '${rawSeed}' out of range (0..${SEED_MAX}).`,
      };
    }

    return { ok: true, slug, seed };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to parse cartridge parameters.",
    };
  }
}

