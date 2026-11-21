import { describe, expect, it } from "vitest";
import { isTag, TAG_VOCABULARY } from "./tags";

// Spec: arcade-shelf, task 2.1. Requirements 10.1 and 9 (design C3, Tag_Vocabulary).

describe("TAG_VOCABULARY", () => {
  it("holds only lowercase words that start with a letter", () => {
    for (const tag of TAG_VOCABULARY) expect(tag).toMatch(/^[a-z][a-z0-9]*$/);
  });

  it("holds words of at most 12 characters", () => {
    for (const tag of TAG_VOCABULARY) expect(tag.length).toBeLessThanOrEqual(12);
  });

  it("has no duplicate", () => {
    expect(new Set(TAG_VOCABULARY).size).toBe(TAG_VOCABULARY.length);
  });

  it("is not empty and lists the common plurals as their own Tags", () => {
    expect(TAG_VOCABULARY.length).toBeGreaterThan(0);
    for (const tag of ["bat", "bats", "ghost", "ghosts", "coin", "coins", "witch"]) {
      expect(TAG_VOCABULARY).toContain(tag);
    }
  });
});

describe("isTag", () => {
  it("accepts every word of the vocabulary", () => {
    for (const tag of TAG_VOCABULARY) expect(isTag(tag)).toBe(true);
  });

  it("rejects words outside the vocabulary", () => {
    for (const word of ["banana", "batman", "ghostly", "flappyy", "x"]) {
      expect(isTag(word)).toBe(false);
    }
  });

  it("rejects the empty string, other casing, and padded words", () => {
    for (const word of ["", "Bat", "BATS", " bat", "bat ", "bat\n"]) {
      expect(isTag(word)).toBe(false);
    }
  });

  it("rejects names that exist on every object", () => {
    for (const word of ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf"]) {
      expect(isTag(word)).toBe(false);
    }
  });
});
