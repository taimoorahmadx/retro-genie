// The play-test gate (design C8, D-102). Pure: the text comes in as a string, so tests and the
// app read it the same way. Humans own templates/PLAYTESTS.md; agents never edit it.
// Spec: arcade-shelf, task 4.3. Requirements 4.1, 4.2, 4.4.

export interface PlaytestRow {
  readonly id: string;
  readonly verdict: string;
  readonly review: string;
}

const ID_CELL = 0;
const VERDICT_CELL = 3;
const REVIEW_CELL = 5;
const MIN_CELLS = 6;
const HEADER_FIRST_CELL = "Template id";

// A pipe that is not escaped as "\|" separates cells.
const CELL_SEPARATOR = /(?<!\\)\|/;
const SEPARATOR_CELL = /^:?-+:?$/;

function splitCells(line: string): string[] {
  const inner = line.slice(1).replace(/\|\s*$/, "");
  return inner.split(CELL_SEPARATOR).map((cell) => cell.trim());
}

// Markdown rows only. A malformed row is dropped, so it can only hide a game, never ship one.
export function parsePlaytests(text: string): readonly PlaytestRow[] {
  const rows: PlaytestRow[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("|")) continue;
    const cells = splitCells(line);
    if (cells.length < MIN_CELLS) continue;
    if (cells[ID_CELL] === HEADER_FIRST_CELL) continue;
    if (cells.every((cell) => cell === "" || SEPARATOR_CELL.test(cell))) continue;
    rows.push({
      id: cells[ID_CELL] ?? "",
      verdict: (cells[VERDICT_CELL] ?? "").toLowerCase(),
      review: (cells[REVIEW_CELL] ?? "").toLowerCase(),
    });
  }
  return rows;
}

// The last row of each id, in file order, decides. A game ships only with verdict "ship" and
// review "pass" (R4.4).
export function shippedIds(rows: readonly PlaytestRow[]): ReadonlySet<string> {
  const latest = new Map<string, PlaytestRow>();
  for (const row of rows) latest.set(row.id, row);
  const shipped = new Set<string>();
  for (const [id, row] of latest) {
    if (row.verdict === "ship" && row.review === "pass") shipped.add(id);
  }
  return shipped;
}
