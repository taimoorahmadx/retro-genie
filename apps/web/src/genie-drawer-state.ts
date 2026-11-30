import type { WishOutcome } from "./genie-client";

// A wish that never reached the genie (offline, signal lost, second send refused) goes back into
// the box so the player does not retype it. A wish the genie answered stays cleared.
export function shouldRestoreWish(outcome: WishOutcome | null): boolean {
  if (outcome === null) return true;
  return !outcome.changed && (outcome.reason === "failed" || outcome.reason === "offline");
}
