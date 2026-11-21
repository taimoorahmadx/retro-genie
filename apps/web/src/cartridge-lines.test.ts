// Tests for the player-facing lines (design C11, wording per haunted-voice.md).
// Spec: cartridge-format, task 1.7. Requirements 3.9, 4.4, 4.5, 4.13, 5.9.
import type { DecodeErrorCode } from "@retrogenie/cartridge";
import { describe, expect, it } from "vitest";
import * as lines from "./cartridge-lines";
import type { ShelfError } from "./shelf";

const DECODE_CODES: readonly DecodeErrorCode[] = [
  "too_large",
  "bad_encoding",
  "not_a_cartridge",
  "newer_version",
  "bad_data",
  "invalid",
];
const SHELF_CODES: readonly ShelfError[] = ["save_failed", "open_failed", "shelf_full"];
const ENCODE_CODES = ["too_large", "invalid", "not_canonical_value"];
const LINE_MAX = 60;

// Every string the module exports, whether it is a constant or a value of a record.
function allLines(): string[] {
  const found: string[] = [];
  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      found.push(value);
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item);
    } else if (value !== null && typeof value === "object") {
      for (const item of Object.values(value)) visit(item);
    }
  };
  visit(lines);
  return found;
}

describe("DECODE_LINES", () => {
  it.each(DECODE_CODES)("has a non-empty line for %s", (code) => {
    const line = lines.DECODE_LINES[code];
    expect(typeof line).toBe("string");
    expect(line.trim().length).toBeGreaterThan(0);
  });

  it("has no line for any other key", () => {
    expect(Object.keys(lines.DECODE_LINES).sort()).toEqual([...DECODE_CODES].sort());
  });

  it("uses the wording of R3.9", () => {
    const broken = "This cartridge is broken or too big. Try a new link?";
    expect(lines.DECODE_LINES.too_large).toBe(broken);
    expect(lines.DECODE_LINES.bad_encoding).toBe(broken);
    expect(lines.DECODE_LINES.not_a_cartridge).toBe(broken);
    expect(lines.DECODE_LINES.bad_data).toBe(broken);
    expect(lines.DECODE_LINES.newer_version).toBe("Update the app to play this cartridge.");
    expect(lines.DECODE_LINES.invalid).toBe("This cartridge is broken. Try a new link?");
  });
});

describe("SHELF_LINES", () => {
  it.each(SHELF_CODES)("has a non-empty line of at most 60 characters for %s", (code) => {
    const line = lines.SHELF_LINES[code];
    expect(line.trim().length).toBeGreaterThan(0);
    expect(line.length).toBeLessThanOrEqual(LINE_MAX);
  });

  it("has no line for any other key", () => {
    expect(Object.keys(lines.SHELF_LINES).sort()).toEqual([...SHELF_CODES].sort());
  });

  it("uses the wording of the design", () => {
    expect(lines.SHELF_LINES.save_failed).toBe("Could not save this cartridge. Try again?");
    expect(lines.SHELF_LINES.open_failed).toBe("The shelf would not open. Try again later.");
    expect(lines.SHELF_LINES.shelf_full).toBe("Your shelf is full. Remove a cartridge first.");
  });
});

describe("the lines R4 limits to 60 characters", () => {
  it("SHELF_DAMAGED fits and says what is wrong", () => {
    expect(lines.SHELF_DAMAGED).toBe("This cartridge is damaged.");
    expect(lines.SHELF_DAMAGED.length).toBeLessThanOrEqual(LINE_MAX);
  });
});

describe("the other lines", () => {
  it("uses the wording of the design", () => {
    expect(lines.SHELF_SAVED).toBe("Sealed in the cartridge.");
    expect(lines.SHELF_EMPTY).toBe("Your shelf is empty. Spooky. Make your first game!");
    expect(lines.SHELF_KEEP_LINE).toBe("Install the app so your shelf stays safe.");
    expect(lines.SHARE_INTRO).toBe("Pass this cartridge to a friend.");
    expect(lines.TOO_BIG_TO_SHARE).toBe("This game is too big to share by link yet.");
    expect(lines.QR_TOO_LONG).toBe("This link is too long for a QR code. Copy it instead!");
    expect(lines.COPIED).toBe("Link copied!");
    expect(lines.COPY_FAILED).toBe("Could not copy. Select the link and copy it by hand.");
  });
});

describe("every line the module exports", () => {
  it("exports at least the lines named in the design", () => {
    expect(allLines().length).toBeGreaterThanOrEqual(DECODE_CODES.length + SHELF_CODES.length + 9);
  });

  it("holds no empty line", () => {
    for (const line of allLines()) expect(line.trim().length, line).toBeGreaterThan(0);
  });

  it("holds no JSON, schema, error, or code name", () => {
    const banned = ["json", "schema", "error", ...DECODE_CODES, ...SHELF_CODES, ...ENCODE_CODES];
    for (const line of allLines()) {
      const lower = line.toLowerCase();
      for (const word of banned) {
        expect(lower.includes(word.toLowerCase()), `"${line}" holds "${word}"`).toBe(false);
      }
    }
  });
});

// Spec: arcade-shelf, task 4.4. Requirements 5.3, 6.3; design C8, C9. Wording per haunted-voice.md.
describe("the arcade shelf lines", () => {
  const SHELF_LINES_NEW = [
    ["ARCADE_ASLEEP", lines.ARCADE_ASLEEP],
    ["SEED_NOT_FOUND", lines.SEED_NOT_FOUND],
    ["NOT_PLAYTESTED", lines.NOT_PLAYTESTED],
  ] as const;
  // Words haunted-voice.md bans from player-facing text, plus the code names of this module.
  const FORBIDDEN = [
    "json",
    "schema",
    "validation",
    "api",
    "error",
    "nintendo",
    "game boy",
    ...DECODE_CODES,
    ...SHELF_CODES,
    ...ENCODE_CODES,
  ];

  it("uses the wording of the design", () => {
    expect(lines.ARCADE_ASLEEP).toBe("The arcade games are still haunting. Make your own!");
    expect(lines.SEED_NOT_FOUND).toBe("This game is not in the arcade. Try a new link?");
    expect(lines.NOT_PLAYTESTED).toMatch(/^not play-?tested$/i);
  });

  it.each(SHELF_LINES_NEW)(
    "%s is not empty and at most textLengthMax characters",
    (_name, line) => {
      expect(typeof line).toBe("string");
      expect(line.trim().length).toBeGreaterThan(0);
      expect(line.length).toBeLessThanOrEqual(LINE_MAX);
    },
  );

  it.each(SHELF_LINES_NEW)("%s holds no forbidden word", (_name, line) => {
    const lower = line.toLowerCase();
    for (const word of FORBIDDEN) {
      // Whole-word check, so "api" does not match inside "rapid".
      const pattern = new RegExp(`(^|[^a-z])${word.toLowerCase()}([^a-z]|$)`);
      expect(pattern.test(lower), `"${line}" holds "${word}"`).toBe(false);
    }
  });

  it("SEED_NOT_FOUND ends in a next step and does not blame the player", () => {
    expect(lines.SEED_NOT_FOUND).toMatch(/\?$/);
    expect(lines.SEED_NOT_FOUND.toLowerCase()).not.toMatch(/your fault|you (did|made|typed)/);
  });

  it("the new lines are among the exports that the general checks cover", () => {
    const all = allLines();
    for (const [, line] of SHELF_LINES_NEW) expect(all).toContain(line);
  });
});
