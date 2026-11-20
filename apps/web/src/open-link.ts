// The open-link controller (design C9). It decodes the address fragment once and holds the
// cartridge without booting it. Every effect is injected, so the logic runs in Node.
// Spec: cartridge-format, task 1.7. Requirements 3.9, 3.10, 4.6 to 4.9, 4.12.
import {
  type Cartridge,
  type CartridgeId,
  type DecodeErrorCode,
  type decodeCartridge,
  parseFragmentHash,
} from "@retrogenie/cartridge";
import type { ValidRecipe } from "@retrogenie/schema";
import { DECODE_LINES } from "./cartridge-lines";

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

export function openLink(deps: OpenLinkDeps): OpenLink {
  const fragment = parseFragmentHash(deps.hash);
  let state: OpenLinkState = { kind: "idle" };
  let held: Cartridge<ValidRecipe> | null = null;
  let handed = false;

  if (fragment !== null) {
    const decoded = deps.decode(fragment);
    if (decoded.ok) {
      held = decoded.value.cartridge;
      state = { kind: "preview", cartridge: held, id: decoded.value.id };
    } else {
      state = { kind: "failed", line: decodeLine(decoded.error.code) };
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
