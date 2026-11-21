// The share view model (design C10): what the share sheet shows for one cartridge.
// Pure, so the QR and the too-big rule are tested in Node.
// Spec: cartridge-format, task 1.7; arcade-shelf, task 4.4. Requirements 5.1, 5.2, 5.3, 5.4,
// 5.5, 5.6.
import {
  buildSeedLink,
  type Cartridge,
  canonicalize,
  encodeCartridge,
  QR_MAX_LINK_CHARS,
  shareDecision,
  toShareText,
} from "@retrogenie/cartridge";
import type { Recipe } from "@retrogenie/schema";
import { QR_TOO_LONG, TOO_BIG_TO_SHARE } from "./cartridge-lines";
import type { Seed } from "./seed-catalog";

export interface ShareView {
  readonly link: string | null;
  readonly showQr: boolean;
  readonly line: string | null;
  readonly title: string;
}

// Returns the Shelf_Id of the shipped game whose canonical bytes equal the recipe's, else null.
// The shipped bytes are computed once, here, not on every call.
export function createSeedMatcher(shipped: readonly Seed[]): (recipe: Recipe) => string | null {
  const known: { readonly id: string; readonly bytes: Uint8Array }[] = [];
  for (const seed of shipped) {
    const bytes = canonicalize(seed.recipe);
    if (bytes.ok) known.push({ id: seed.id, bytes: bytes.value });
  }
  return (recipe) => {
    const bytes = canonicalize(recipe);
    if (!bytes.ok) return null;
    for (const entry of known) {
      if (sameBytes(entry.bytes, bytes.value)) return entry.id;
    }
    return null;
  };
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

// qrcode-generator encodes each char code & 0xff, so a non-ASCII link would encode wrong bytes.
function isPrintableAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return false;
  }
  return true;
}

export function buildShareView(
  cartridge: Cartridge,
  base: string,
  seedId?: string | null,
): ShareView {
  // The title is plain text. The view never turns it into markup.
  const title = cartridge.recipe.title;

  // A shipped game shares as its short seed link. Nothing is encoded, and the D-90 QR check
  // still applies to the whole link (R5.3).
  if (seedId !== undefined && seedId !== null) {
    const link = buildSeedLink(base, seedId);
    const qr = link.length <= QR_MAX_LINK_CHARS && isPrintableAscii(link);
    return qr
      ? { link, showQr: true, line: null, title }
      : { link, showQr: false, line: QR_TOO_LONG, title };
  }

  const encoded = encodeCartridge(cartridge);
  if (!encoded.ok) return { link: null, showQr: false, line: TOO_BIG_TO_SHARE, title };
  const decision = shareDecision(toShareText(encoded.value.bytes), base);
  if (decision.link === null) return { link: null, showQr: false, line: TOO_BIG_TO_SHARE, title };
  if (!decision.qr) return { link: decision.link, showQr: false, line: QR_TOO_LONG, title };
  return { link: decision.link, showQr: true, line: null, title };
}
