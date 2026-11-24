// Reads the optional genie metadata of a cartridge (D-112). Pure, never throws.
// No Zod here: this package depends only on schema and fflate, and a new dependency was ruled
// out, so the shape is checked by hand against the same rules a Zod object would state.
import { canonicalize } from "./canonicalize";
import { isPlainObject } from "./cartridge-id";
import { type CartridgeGenieMeta, GENIE_FORM_MAX_BYTES } from "./types";

const KEYS: ReadonlySet<string> = new Set(["origin", "seed", "form"]);
const SEED_MAX = 0xffff_ffff;

// Returns a fresh, checked meta, or null. A value that is not meta at all is null, and the caller
// drops it. A form that is too large or not an object is dropped alone, and origin and seed stay:
// the badge is still true, and the genie re-validates any form it is given.
export function readGenieMeta(value: unknown): CartridgeGenieMeta | null {
  try {
    // One canonical round trip makes the value plain JSON: no getters, no cycles, no odd numbers.
    const canonical = canonicalize(value);
    if (!canonical.ok) return null;
    const plain: unknown = JSON.parse(new TextDecoder().decode(canonical.value));
    if (!isPlainObject(plain)) return null;
    for (const key of Object.keys(plain)) {
      if (!KEYS.has(key)) return null;
    }
    const seed = plain.seed;
    if (plain.origin !== "genie") return null;
    if (typeof seed !== "number" || !Number.isSafeInteger(seed) || seed < 0 || seed > SEED_MAX) {
      return null;
    }
    const form = plain.form;
    if (!isPlainObject(form)) return { origin: "genie", seed };
    const size = canonicalize(form);
    if (!size.ok || size.value.length > GENIE_FORM_MAX_BYTES) return { origin: "genie", seed };
    return { origin: "genie", seed, form };
  } catch {
    return null;
  }
}
