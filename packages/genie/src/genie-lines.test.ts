import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import * as lines from "./genie-lines";
import * as pkg from "./index";

// Spec: ai-edit-pipeline, task 1.5. Fixed genie lines of design C9 and the pipeline refusal lines.

// Collects every string the module exports, whether as a constant, in an array, or in a record, so
// the test does not depend on how the preset lines are grouped.
const collect = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) collect(item, out);
  else if (typeof value === "object" && value !== null) {
    for (const item of Object.values(value)) collect(item, out);
  }
  return out;
};

const ALL = collect({ ...lines });

const DESIGN_TABLE = [
  "Summoning…",
  "Boo! The forest feels haunted now.",
  "Done! Your hero can double jump now.",
  "Whoosh! Everything floats a little more.",
  "Eek! The baddies zoom faster now.",
  "Ooh, shiny! More coins are on the way.",
  "The colors went spooky. Lovely!",
  "Wish granted! Take a look.",
  "I built it from a ready-made game.",
  "The genie is napping. Try a quick wish below!",
  "The spirits lost the signal. Try again?",
  "My magic fizzled. Try wishing another way?",
  "The genie needs a breather. Try again soon.",
  "That wish is too big for me. Try a smaller one?",
  "Whisper me a wish first!",
  "My powers fizzled on that one.",
  "Try asking in a different way?",
  "That's a whole new game! I only remix in here.",
  "Wish a new one from the home screen.",
] as const;

const codePoints = (text: string): number => [...text].length;

describe("genie-lines: named constants", () => {
  it("GENIE_DONE_LINE is the line for an empty model line", () => {
    expect(lines.GENIE_DONE_LINE).toBe("Wish granted! Take a look.");
  });

  it("SEED_FALLBACK_LINE is the line for a level 3 fallback", () => {
    expect(lines.SEED_FALLBACK_LINE).toBe("I built it from a ready-made game.");
  });

  it("the pipeline refusal reason and offer are the fixed texts", () => {
    expect(lines.PIPELINE_REFUSAL_REASON).toBe("My powers fizzled on that one.");
    expect(lines.PIPELINE_REFUSAL_OFFER).toBe("Try asking in a different way?");
  });

  it("the pipeline refusal texts fit the refusal bounds (1 to textLengthMax characters)", () => {
    for (const text of [lines.PIPELINE_REFUSAL_REASON, lines.PIPELINE_REFUSAL_OFFER]) {
      expect(codePoints(text)).toBeGreaterThanOrEqual(1);
      expect(codePoints(text)).toBeLessThanOrEqual(SCHEMA_LIMITS.textLengthMax);
    }
  });
});

describe("genie-lines: remix refusal", () => {
  it("the remix refusal tells the player to wish a new game from home", () => {
    expect(lines.REMIX_REFUSAL_REASON).toBe("That's a whole new game! I only remix in here.");
    expect(lines.REMIX_REFUSAL_OFFER).toBe("Wish a new one from the home screen.");
    expect(pkg.REMIX_REFUSAL_REASON).toBe(lines.REMIX_REFUSAL_REASON);
    expect(pkg.REMIX_REFUSAL_OFFER).toBe(lines.REMIX_REFUSAL_OFFER);
  });
});
describe("genie-lines: the fixed line table", () => {
  it("exports every line of the design table", () => {
    for (const line of DESIGN_TABLE) expect(ALL).toContain(line);
  });

  it("every exported line has at most textLengthMax characters", () => {
    expect(ALL.length).toBeGreaterThanOrEqual(DESIGN_TABLE.length);
    for (const line of ALL) {
      expect(codePoints(line), line).toBeLessThanOrEqual(SCHEMA_LIMITS.textLengthMax);
    }
  });

  it("every exported line is non-empty, trimmed, and has at most 2 sentences", () => {
    for (const line of ALL) {
      expect(line.length, line).toBeGreaterThan(0);
      expect(line, line).toBe(line.trim());
      const sentences = line.split(/(?<=[.!?…])\s+/).filter((part) => part.length > 0);
      expect(sentences.length, line).toBeLessThanOrEqual(2);
    }
  });
});

describe("package entry point", () => {
  it("exports checkReply and runGenie", () => {
    expect(typeof pkg.checkReply).toBe("function");
    expect(typeof pkg.runGenie).toBe("function");
  });

  it("exports the fixed line constants", () => {
    expect(pkg.GENIE_DONE_LINE).toBe(lines.GENIE_DONE_LINE);
    expect(pkg.SEED_FALLBACK_LINE).toBe(lines.SEED_FALLBACK_LINE);
    expect(pkg.PIPELINE_REFUSAL_REASON).toBe(lines.PIPELINE_REFUSAL_REASON);
    expect(pkg.PIPELINE_REFUSAL_OFFER).toBe(lines.PIPELINE_REFUSAL_OFFER);
  });
});
