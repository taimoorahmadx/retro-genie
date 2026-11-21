// Every player-facing line of the cartridge screens (design C11), worded per haunted-voice.md.
// Plain constants so the tests can check length and vocabulary without a DOM.
// Spec: cartridge-format, task 1.7. Requirements 3.9, 4.4, 4.5, 4.13, 5.9.
import type { DecodeErrorCode } from "@retrogenie/cartridge";
import type { ShelfError } from "./shelf";

const BROKEN = "This cartridge is broken or too big. Try a new link?";

export const DECODE_LINES: Record<DecodeErrorCode, string> = {
  too_large: BROKEN,
  bad_encoding: BROKEN,
  not_a_cartridge: BROKEN,
  bad_data: BROKEN,
  newer_version: "Update the app to play this cartridge.",
  invalid: "This cartridge is broken. Try a new link?",
};

// At most 60 characters each, so each fits on one line of a phone sheet.
export const SHELF_LINES: Record<ShelfError, string> = {
  save_failed: "Could not save this cartridge. Try again?",
  open_failed: "The shelf would not open. Try again later.",
  shelf_full: "Your shelf is full. Remove a cartridge first.",
};

export const SHELF_DAMAGED = "This cartridge is damaged.";
export const SHELF_SAVED = "Sealed in the cartridge.";
export const SHELF_EMPTY = "Your shelf is empty. Spooky. Make your first game!";
export const SHELF_KEEP_LINE = "Install the app so your shelf stays safe.";
export const SHARE_INTRO = "Pass this cartridge to a friend.";
export const TOO_BIG_TO_SHARE = "This game is too big to share by link yet.";
export const QR_TOO_LONG = "This link is too long for a QR code. Copy it instead!";
export const COPIED = "Link copied!";
export const COPY_FAILED = "Could not copy. Select the link and copy it by hand.";

// Spec: arcade-shelf, task 4.4. Requirements 5.3, 6.3; design C8, C9.
export const ARCADE_ASLEEP = "The arcade games are still haunting. Make your own!";
export const SEED_NOT_FOUND = "This game is not in the arcade. Try a new link?";
export const NOT_PLAYTESTED = "Not play-tested";
