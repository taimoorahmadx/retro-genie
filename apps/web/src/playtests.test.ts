// Tests for the play-test gate parser (design C8, D-102).
// Spec: arcade-shelf, task 4.3. Requirements 4.1, 4.2, 4.4.
import { describe, expect, it } from "vitest";
import realPlaytests from "../../../templates/PLAYTESTS.md?raw";
import { type PlaytestRow, parsePlaytests, shippedIds } from "./playtests";

const HEADER = [
  "| Template id | Date (YYYY-MM-DD) | Tester | Verdict (ship, fix, cut) | Fun checklist notes | Content review (pass or fail) |",
  "|---|---|---|---|---|---|",
];

function table(...rows: string[]): string {
  return [...HEADER, ...rows].join("\n");
}

function row(id: string, verdict: string, review: string, notes = "ok"): string {
  return `| ${id} | 2026-11-22 | Sam | ${verdict} | ${notes} | ${review} |`;
}

describe("parsePlaytests", () => {
  it("reads id, verdict, and review from cells 1, 4, and 6", () => {
    const rows = parsePlaytests(table(row("ghost-flap", "ship", "pass")));
    expect(rows).toEqual([{ id: "ghost-flap", verdict: "ship", review: "pass" }]);
  });

  it("skips the header row and the separator row", () => {
    expect(parsePlaytests(table())).toEqual([]);
  });

  it("skips separator rows with colons and spaces", () => {
    const text = [
      "| Template id | b | c | d | e | f |",
      "| :--- | :-: | ---: | --- | - | --- |",
    ].join("\n");
    expect(parsePlaytests(text)).toEqual([]);
  });

  it("ignores lines that do not start with a pipe", () => {
    const text = [
      "# Play tests",
      "One row per human play test. The verdict is `ship`, `fix`, or `cut`.",
      row("ghost-flap", "ship", "pass"),
      "trailing prose | with | pipes | in | it | here |",
    ].join("\n");
    const rows = parsePlaytests(text);
    expect(rows.map((r) => r.id)).toEqual(["ghost-flap"]);
  });

  it("ignores rows with fewer than 6 cells", () => {
    const text = table(
      "| ghost-flap | 2026-11-22 | Sam | ship | ok |",
      "| ghost-flap | 2026-11-22 | Sam | ship |",
      "| ghost-flap |",
    );
    expect(parsePlaytests(text)).toEqual([]);
  });

  it("keeps rows whose cells are empty, and counts empty cells", () => {
    const rows = parsePlaytests(table("| crypt-crawler |  |  | pending |  |  |"));
    expect(rows).toEqual([{ id: "crypt-crawler", verdict: "pending", review: "" }]);
  });

  it("lowercases verdict and review and trims whitespace", () => {
    const rows = parsePlaytests(table("|   ghost-flap   |  d  |  t  |   SHIP  |  n  |   Pass   |"));
    expect(rows).toEqual([{ id: "ghost-flap", verdict: "ship", review: "pass" }]);
  });

  it("treats an escaped pipe as text inside a cell, not as a cell break", () => {
    const rows = parsePlaytests(
      table(row("ghost-flap", "ship", "pass", "jumps felt good \\| great")),
    );
    expect(rows).toEqual([{ id: "ghost-flap", verdict: "ship", review: "pass" }]);
  });

  it("keeps row order", () => {
    const rows = parsePlaytests(
      table(
        row("a-game", "fix", "pass"),
        row("b-game", "ship", "pass"),
        row("a-game", "ship", "pass"),
      ),
    );
    expect(rows.map((r) => `${r.id}:${r.verdict}`)).toEqual([
      "a-game:fix",
      "b-game:ship",
      "a-game:ship",
    ]);
  });

  it("returns an empty list for empty text", () => {
    expect(parsePlaytests("")).toEqual([]);
  });
});

describe("shippedIds", () => {
  const r = (id: string, verdict: string, review: string): PlaytestRow => ({ id, verdict, review });

  it("ships a game whose latest row is ship with review pass", () => {
    expect([...shippedIds([r("ghost-flap", "ship", "pass")])]).toEqual(["ghost-flap"]);
  });

  it("does not ship fix, cut, or pending, even with review pass", () => {
    for (const verdict of ["fix", "cut", "pending"]) {
      expect(shippedIds([r("ghost-flap", verdict, "pass")]).size).toBe(0);
    }
  });

  it("does not ship a ship verdict whose review is fail or empty", () => {
    expect(shippedIds([r("ghost-flap", "ship", "fail")]).size).toBe(0);
    expect(shippedIds([r("ghost-flap", "ship", "")]).size).toBe(0);
  });

  it("lets the last row of an id win: ship then fix hides the game", () => {
    const rows = [r("ghost-flap", "ship", "pass"), r("ghost-flap", "fix", "pass")];
    expect(shippedIds(rows).has("ghost-flap")).toBe(false);
  });

  it("lets the last row of an id win: fix then ship shows the game", () => {
    const rows = [r("ghost-flap", "fix", "pass"), r("ghost-flap", "ship", "pass")];
    expect(shippedIds(rows).has("ghost-flap")).toBe(true);
  });

  it("lets a later failed review hide a game that shipped before", () => {
    const rows = [r("ghost-flap", "ship", "pass"), r("ghost-flap", "ship", "fail")];
    expect(shippedIds(rows).has("ghost-flap")).toBe(false);
  });

  it("decides each id on its own rows", () => {
    const rows = [
      r("a-game", "ship", "pass"),
      r("b-game", "fix", "pass"),
      r("a-game", "ship", "pass"),
      r("c-game", "ship", "pass"),
    ];
    expect([...shippedIds(rows)].sort()).toEqual(["a-game", "c-game"]);
  });

  it("works end to end on parsed text", () => {
    const text = table(
      row("a-game", "ship", "pass"),
      row("b-game", "ship", "fail"),
      row("c-game", "pending", ""),
      row("d-game", "cut", "pass"),
      row("a-game", "SHIP", " PASS "),
    );
    expect([...shippedIds(parsePlaytests(text))]).toEqual(["a-game"]);
  });

  it("returns an empty set for no rows", () => {
    expect(shippedIds([]).size).toBe(0);
  });
});

describe("templates/PLAYTESTS.md (the real file)", () => {
  // Same cell split as the parser: strip the outer pipes, split on a pipe that is not escaped.
  const dataLines = realPlaytests
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split(/(?<!\\)\|/),
    )
    .filter((cells) => cells[0]?.trim() !== "Template id")
    .filter((cells) => !cells.every((cell) => /^[\s:-]*$/.test(cell)));

  it("has at least one data row", () => {
    expect(dataLines.length).toBeGreaterThan(0);
  });

  it("has at least 6 cells in every data row", () => {
    for (const cells of dataLines) {
      expect(cells.length, `row of ${cells[0]?.trim()}`).toBeGreaterThanOrEqual(6);
    }
  });

  it("parses every data row, so none is dropped", () => {
    expect(parsePlaytests(realPlaytests)).toHaveLength(dataLines.length);
  });

  it("uses only the verdicts ship, fix, cut, and pending", () => {
    for (const parsed of parsePlaytests(realPlaytests)) {
      expect(["ship", "fix", "cut", "pending"], `verdict of ${parsed.id}`).toContain(
        parsed.verdict,
      );
    }
  });
});
