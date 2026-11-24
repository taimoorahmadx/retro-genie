// The "Genie-made" badge (D-112). A label, not a button: it takes no taps and sits above the
// cartridge name so a small thumb never hits it by mistake.
import type { CartridgeGenieMeta } from "@retrogenie/cartridge";
import { PixelIcon } from "./pixel-icon";

export const GENIE_MADE_LINE = "Genie-made";

// The line to show, or null. Only meta whose origin is "genie" earns the badge.
export function genieBadgeLine(
  genie: Pick<CartridgeGenieMeta, "origin"> | null | undefined,
): string | null {
  return genie?.origin === "genie" ? GENIE_MADE_LINE : null;
}

export function GenieBadge({
  genie,
}: {
  readonly genie: Pick<CartridgeGenieMeta, "origin"> | null | undefined;
}) {
  const line = genieBadgeLine(genie);
  if (line === null) return null;
  return (
    <span className="genie-badge">
      <PixelIcon name="lamp" size={14} />
      {line}
    </span>
  );
}
