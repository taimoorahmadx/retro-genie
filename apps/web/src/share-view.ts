// The share view model (design C10): what the share sheet shows for one cartridge.
// Pure, so the QR and the too-big rule are tested in Node.
// Spec: cartridge-format, task 1.7. Requirements 5.1, 5.2, 5.5, 5.6.
import { type Cartridge, encodeCartridge, shareDecision, toShareText } from "@retrogenie/cartridge";
import { QR_TOO_LONG, TOO_BIG_TO_SHARE } from "./cartridge-lines";

export interface ShareView {
  readonly link: string | null;
  readonly showQr: boolean;
  readonly line: string | null;
  readonly title: string;
}

export function buildShareView(cartridge: Cartridge, base: string): ShareView {
  // The title is plain text. The view never turns it into markup.
  const title = cartridge.recipe.title;
  const encoded = encodeCartridge(cartridge);
  if (!encoded.ok) return { link: null, showQr: false, line: TOO_BIG_TO_SHARE, title };
  const decision = shareDecision(toShareText(encoded.value.bytes), base);
  if (decision.link === null) return { link: null, showQr: false, line: TOO_BIG_TO_SHARE, title };
  if (!decision.qr) return { link: decision.link, showQr: false, line: QR_TOO_LONG, title };
  return { link: decision.link, showQr: true, line: null, title };
}
