import { describe, expect, it } from "vitest";
import { GENIE_DONE_LINE } from "./genie-lines";
import type { ArtNote } from "./genres/types";
import { buildSay, SAY_MAX } from "./say-line";
import { makeForm } from "./test-helpers/genre-kit";

const note = (overrides: Partial<ArtNote> = {}): ArtNote => ({
  slot: "hero",
  noun: "frog",
  used: "pumpkin kid",
  ...overrides,
});

describe("buildSay", () => {
  it("returns the Director's line when nothing was swapped or dropped", () => {
    expect(buildSay(makeForm({ say: "Ribbit! Catch the flies." }), [], [])).toBe(
      "Ribbit! Catch the flies.",
    );
  });

  it("falls back to a default line when the Director said nothing", () => {
    expect(buildSay(makeForm({ say: "" }), [], [])).toBe(GENIE_DONE_LINE);
  });

  it("writes the note in code, with the title in front", () => {
    const say = buildSay(makeForm({ title: "Swamp Snacks" }), [note()], []);
    expect(say).toBe("Swamp Snacks! No frog in my lamp, so a pumpkin kid it is!");
  });

  it("ignores what the Director said once a note is needed", () => {
    const say = buildSay(makeForm({ say: "Your amazing frog is ready!" }), [note()], []);
    expect(say).not.toContain("amazing");
  });

  it("says an before a vowel", () => {
    expect(buildSay(makeForm({ title: "" }), [note({ used: "owl" })], [])).toContain("an owl");
  });

  it("names a dropped extra when there is room", () => {
    const say = buildSay(makeForm({ title: "Flap" }), [], ["dash"]);
    expect(say).toBe("Flap! No dash this time.");
    const both = buildSay(
      makeForm({ title: "" }),
      [note({ noun: "ox", used: "owl" })],
      ["double_jump"],
    );
    expect(both).toContain("No ox");
    expect(both).toContain("No double jump this time.");
  });

  it("cuts the title first, then the extra, then the long note", () => {
    const title = "A".repeat(20);
    const withoutTitle = buildSay(makeForm({ title }), [note()], []);
    expect(withoutTitle).toBe("No frog in my lamp, so a pumpkin kid it is!");

    const noun = "w".repeat(24);
    const long = buildSay(makeForm({ title }), [note({ noun })], ["double_jump"]);
    expect(long.length).toBeLessThanOrEqual(SAY_MAX);
    expect(long).toContain(noun);
    expect(long).not.toContain(title);
  });

  it("never passes 60 characters and stays printable ASCII", () => {
    const nouns = ["", "x", "frog", "w".repeat(24), "dragon of the deep"];
    const titles = ["", "Hi", "Café Ünïcode ☃", "T".repeat(20)];
    for (const noun of nouns) {
      for (const title of titles) {
        for (const extras of [[], ["double_jump" as const], ["low_gravity" as const]]) {
          const notes = noun === "" ? [] : [note({ noun, used: "p".repeat(20) })];
          const say = buildSay(makeForm({ title, say: "z".repeat(80) }), notes, extras);
          expect(say.length).toBeLessThanOrEqual(SAY_MAX);
          expect(/^[\x20-\x7e]*$/.test(say)).toBe(true);
          expect(say).not.toBe("");
        }
      }
    }
  });

  it("cuts a very long Director line to 60 characters", () => {
    expect(buildSay(makeForm({ say: "z".repeat(80) }), [], []).length).toBe(SAY_MAX);
  });
});
