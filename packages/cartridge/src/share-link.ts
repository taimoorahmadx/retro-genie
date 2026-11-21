// Share-link rules (design C7): the fragment form of a link, its parsing, and the share decision.
// Pure, so the same rules run in the app, in tests, and in the MCP server.
// Spec: cartridge-format, task 1.4. Requirements 5.1, 5.2, 5.5, 5.6.

// Counts the Share_Text only (D-27).
export const FRAGMENT_LINK_MAX_CHARS = 8_000;
// Counts the whole link. D-90 as amended; confirm by scanning on a real phone.
export const QR_MAX_LINK_CHARS = 1_800;

const FRAGMENT_PREFIX = "#c=";

export type ShareDecision =
  | { readonly link: string; readonly qr: boolean; readonly reason: "qr_too_long" | null }
  | { readonly link: null; readonly qr: false; readonly reason: "too_big" };

export function buildFragmentLink(base: string, shareText: string): string {
  const hash = base.indexOf("#");
  const cut = hash === -1 ? base : base.slice(0, hash);
  return `${cut}${FRAGMENT_PREFIX}${shareText}`;
}

// Everything after #c=, including an empty string. decodeCartridge rejects what is not valid.
export function parseFragmentHash(hash: string): string | null {
  return hash.startsWith(FRAGMENT_PREFIX) ? hash.slice(FRAGMENT_PREFIX.length) : null;
}

// qrcode-generator encodes each char code & 0xff, so a non-ASCII link would encode wrong bytes.
function isPrintableAscii(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      return false;
    }
  }
  return true;
}

// Seed links (D-104): #seed=<Shelf_Id> sits beside #c=. parseFragmentHash keeps ignoring #seed=.
export type LinkFragment = { readonly prefix: "c" | "seed"; readonly text: string };

const SEED_PREFIX = "#seed=";

export function parseLinkFragment(hash: string): LinkFragment | null {
  if (hash.startsWith(SEED_PREFIX)) {
    return { prefix: "seed", text: hash.slice(SEED_PREFIX.length) };
  }
  if (hash.startsWith(FRAGMENT_PREFIX)) {
    return { prefix: "c", text: hash.slice(FRAGMENT_PREFIX.length) };
  }
  return null;
}

export function buildSeedLink(base: string, shelfId: string): string {
  const hash = base.indexOf("#");
  const cut = hash === -1 ? base : base.slice(0, hash);
  return `${cut}${SEED_PREFIX}${shelfId}`;
}

export function shareDecision(shareText: string, base: string): ShareDecision {
  if (shareText.length > FRAGMENT_LINK_MAX_CHARS) {
    return { link: null, qr: false, reason: "too_big" };
  }
  const link = buildFragmentLink(base, shareText);
  const qr = link.length <= QR_MAX_LINK_CHARS && isPrintableAscii(link);
  return { link, qr, reason: qr ? null : "qr_too_long" };
}
