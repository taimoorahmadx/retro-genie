// The open-link controller (design C9). It decodes the address fragment once and holds the
// cartridge without booting it. Every effect is injected, so the logic runs in Node.
// Spec: cartridge-format, task 1.7; arcade-shelf, task 4.4. Requirements 3.9, 3.10, 4.6 to 4.9,
// 4.12, 6.2 to 6.5.
import {
  type Cartridge,
  type CartridgeId,
  cartridgeId,
  type DecodeErrorCode,
  type decodeCartridge,
  parseLinkFragment,
} from "@retrogenie/cartridge";
import type { ValidRecipe } from "@retrogenie/schema";
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { DECODE_LINES, SEED_NOT_FOUND } from "./cartridge-lines";

export type OpenLinkState =
  | { readonly kind: "idle" }
  | {
      readonly kind: "preview";
      readonly cartridge: Cartridge<ValidRecipe>;
      readonly id: CartridgeId;
    }
  | { readonly kind: "failed"; readonly line: string };

export interface OpenLinkDeps {
  // location.hash
  readonly hash: string;
  // location.pathname + location.search
  readonly pathAndSearch: string;
  readonly decode: (input: string) => ReturnType<typeof decodeCartridge>;
  // history.replaceState(history.state, "", url)
  readonly replaceUrl: (url: string) => void;
  // Shipped Shelf_Id to recipe. Absent means every #seed= link fails.
  readonly findSeed?: (shelfId: string) => ValidRecipe | null;
}

export interface OpenLink {
  readonly state: OpenLinkState;
  // The cartridge on the first call, null after. A closed preview never boots.
  play(): Cartridge<ValidRecipe> | null;
  // Close: nothing boots or saves afterwards.
  dismiss(): void;
}

export function decodeLine(code: DecodeErrorCode): string {
  return DECODE_LINES[code];
}

export function previewButtons(): readonly ["Play", "Save to shelf", "Close"] {
  return ["Play", "Save to shelf", "Close"];
}

export function failedButtons(): readonly ["Close"] {
  return ["Close"];
}

type SeedOpen =
  | { readonly ok: true; readonly cartridge: Cartridge<ValidRecipe>; readonly id: CartridgeId }
  | { readonly ok: false };

// Total: a length check, a lookup, and a Result from cartridgeId. Nothing throws (R6.4).
// The length check runs first, so an oversized fragment never reaches the lookup.
function openSeed(text: string, findSeed: OpenLinkDeps["findSeed"]): SeedOpen {
  if (text.length === 0 || text.length > SCHEMA_LIMITS.idLengthMax) return { ok: false };
  if (findSeed === undefined) return { ok: false };
  const recipe = findSeed(text);
  if (recipe === null) return { ok: false };
  const cartridge: Cartridge<ValidRecipe> = { recipe };
  const id = cartridgeId(cartridge);
  if (!id.ok) return { ok: false };
  return { ok: true, cartridge, id: id.value };
}

export function openLink(deps: OpenLinkDeps): OpenLink {
  const fragment = parseLinkFragment(deps.hash);
  let state: OpenLinkState = { kind: "idle" };
  let held: Cartridge<ValidRecipe> | null = null;
  let handed = false;

  if (fragment !== null) {
    if (fragment.prefix === "c") {
      const decoded = deps.decode(fragment.text);
      if (decoded.ok) {
        held = decoded.value.cartridge;
        state = { kind: "preview", cartridge: held, id: decoded.value.id };
      } else {
        state = { kind: "failed", line: decodeLine(decoded.error.code) };
      }
    } else {
      const seed = openSeed(fragment.text, deps.findSeed);
      if (seed.ok) {
        held = seed.cartridge;
        state = { kind: "preview", cartridge: held, id: seed.id };
      } else {
        state = { kind: "failed", line: SEED_NOT_FOUND };
      }
    }
    // The fragment is removed in the same tick so a reload or a share does not repeat it.
    try {
      deps.replaceUrl(deps.pathAndSearch);
    } catch {
      // A sandbox may refuse the address change. The preview or line still shows.
    }
  }

  return {
    get state() {
      return state;
    },
    play() {
      if (held === null || handed) return null;
      handed = true;
      return held;
    },
    dismiss() {
      state = { kind: "idle" };
      held = null;
    },
  };
}
