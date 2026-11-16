// Keeps the schema vocabulary lists and .kiro/steering/console-spec.md in step: the spec is also
// the genie's prompt, so an id added or renamed in only one place would mislead the genie.
// Ids and their order are compared; prose is not. The comparison function has its own
// self-check, so a broken comparison cannot hide a drift.
// Spec: game-schema-and-template-system, task 2.3 (first written in task 2.2). Requirements 1.8, 1.9.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ABILITIES,
  ACTIONS,
  BEHAVIORS,
  CONDITIONS,
  CONTROL_STYLES,
  ENGINE_IDS,
  ENTITY_KINDS,
  LOSE_GOALS,
  ROLES,
  TRIGGERS,
  WIN_GOALS,
} from "./vocabulary";

const SPEC_URL = new URL("../../../.kiro/steering/console-spec.md", import.meta.url);
const specLines = readFileSync(SPEC_URL, "utf8").split("\n");

/** The id lists and goal-condition counts, in the shape both the schema and the file produce. */
interface VocabularyData {
  engines: string[];
  controlStyles: string[];
  abilities: string[];
  entityKinds: string[];
  roles: string[];
  behaviors: string[];
  triggers: string[];
  conditions: string[];
  actions: string[];
  winConditionCount: number;
  loseConditionCount: number;
}

type ListKey = Exclude<keyof VocabularyData, "winConditionCount" | "loseConditionCount">;

const LIST_KEYS: readonly ListKey[] = [
  "engines",
  "controlStyles",
  "abilities",
  "entityKinds",
  "roles",
  "behaviors",
  "triggers",
  "conditions",
  "actions",
];

// Names used in failure messages, so the reader sees the list as the spec calls it.
const LIST_NAMES: Record<ListKey, string> = {
  engines: "engine ids",
  controlStyles: "control styles",
  abilities: "abilities",
  entityKinds: "entity kinds",
  roles: "roles",
  behaviors: "behaviors",
  triggers: "triggers",
  conditions: "conditions",
  actions: "actions",
};

function backtickIds(text: string): string[] {
  return [...text.matchAll(/`([a-z0-9_]+)`/g)].map((match) => match[1] ?? "");
}

function lineStartingWith(prefix: string): string {
  const line = specLines.find((candidate) => candidate.startsWith(prefix));
  expect(line, `console-spec.md has no line starting with ${JSON.stringify(prefix)}`).toBeDefined();
  return line ?? "";
}

/** First-column ids of the first table that follows the anchor line. */
function tableIds(anchor: string): string[] {
  const start = specLines.indexOf(anchor);
  expect(start, `console-spec.md has no line ${JSON.stringify(anchor)}`).toBeGreaterThanOrEqual(0);
  const ids: string[] = [];
  let inTable = false;
  for (const line of specLines.slice(start + 1)) {
    if (line.startsWith("|")) {
      inTable = true;
      const match = /^\|\s*`([a-z0-9_]+)`\s*\|/.exec(line);
      if (match) {
        ids.push(match[1] ?? "");
      }
    } else if (inTable) {
      break;
    }
  }
  return ids;
}

/** Counts the items of a "- Win: a, b, or c." style line. */
function countConditions(prefix: string): number {
  const text = lineStartingWith(prefix).slice(prefix.length).trim().replace(/\.$/, "");
  return text.split(/,\s*(?:or\s+)?/).filter((part) => part.length > 0).length;
}

function parseSpec(): VocabularyData {
  return {
    engines: tableIds("## Engines (v1)"),
    controlStyles: backtickIds(lineStartingWith("- **Controls:**")),
    abilities: backtickIds(lineStartingWith("- **Player:**")),
    entityKinds: backtickIds(lineStartingWith("- **Entities:**")),
    roles: backtickIds(lineStartingWith("- **Roles:**")),
    behaviors: backtickIds(lineStartingWith("- **Behaviors:**")),
    triggers: tableIds("Triggers:"),
    conditions: backtickIds(lineStartingWith("Conditions")),
    actions: tableIds("Actions:"),
    winConditionCount: countConditions("- Win:"),
    loseConditionCount: countConditions("- Lose:"),
  };
}

function schemaData(): VocabularyData {
  return {
    engines: [...ENGINE_IDS],
    controlStyles: [...CONTROL_STYLES],
    abilities: [...ABILITIES],
    entityKinds: [...ENTITY_KINDS],
    roles: [...ROLES],
    behaviors: [...BEHAVIORS],
    triggers: [...TRIGGERS],
    conditions: [...CONDITIONS],
    actions: [...ACTIONS],
    winConditionCount: WIN_GOALS.length,
    loseConditionCount: LOSE_GOALS.length,
  };
}

/** Compares ids and order of one list. Every message names the list and the id. */
function compareList(name: string, schema: readonly string[], spec: readonly string[]): string[] {
  const errors: string[] = [];
  for (const id of spec) {
    if (!schema.includes(id)) {
      errors.push(`${name}: id "${id}" is in console-spec.md but missing from the schema`);
    }
  }
  for (const id of schema) {
    if (!spec.includes(id)) {
      errors.push(`${name}: id "${id}" is in the schema but not in console-spec.md (extra id)`);
    }
  }
  if (errors.length > 0) {
    return errors;
  }
  const length = Math.max(schema.length, spec.length);
  for (let index = 0; index < length; index += 1) {
    if (schema[index] !== spec[index]) {
      errors.push(
        `${name}: order differs at position ${index + 1}: schema has "${schema[index]}", console-spec.md has "${spec[index]}"`,
      );
      break;
    }
  }
  return errors;
}

function compareCount(name: string, schemaCount: number, specCount: number): string[] {
  if (schemaCount === specCount) {
    return [];
  }
  return [
    `${name}: the schema has ${schemaCount} goal ids, console-spec.md lists ${specCount} conditions (goal count mismatch)`,
  ];
}

function compareVocabulary(schema: VocabularyData, spec: VocabularyData): string[] {
  return [
    ...LIST_KEYS.flatMap((key) => compareList(LIST_NAMES[key], schema[key], spec[key])),
    ...compareCount("win goals", schema.winConditionCount, spec.winConditionCount),
    ...compareCount("lose goals", schema.loseConditionCount, spec.loseConditionCount),
  ];
}

describe("console-spec.md vocabulary matches the schema lists (R1.7)", () => {
  const spec = parseSpec();
  const schema = schemaData();

  it.each(LIST_KEYS)("the parser finds ids for %s", (key) => {
    expect(spec[key].length, `no ids parsed for ${LIST_NAMES[key]}`).toBeGreaterThan(0);
  });

  it("the parser finds 4 win conditions and 3 lose conditions", () => {
    expect(spec.winConditionCount).toBe(4);
    expect(spec.loseConditionCount).toBe(3);
  });

  it("the parser reads only ids from the Player line (abilities, not rule prose)", () => {
    expect(spec.abilities).toEqual(["jump", "double_jump", "dash", "phase", "shoot"]);
  });

  it.each(LIST_KEYS)("%s: same ids in the same order", (key) => {
    expect(compareList(LIST_NAMES[key], schema[key], spec[key])).toEqual([]);
  });

  it("win goal ids: same number as the win conditions", () => {
    expect(compareCount("win goals", schema.winConditionCount, spec.winConditionCount)).toEqual([]);
  });

  it("lose goal ids: same number as the lose conditions", () => {
    expect(compareCount("lose goals", schema.loseConditionCount, spec.loseConditionCount)).toEqual(
      [],
    );
  });

  it("the whole comparison reports no error", () => {
    expect(compareVocabulary(schema, spec)).toEqual([]);
  });
});

describe("the comparison function reports drift (R1.8 self-check)", () => {
  // Treat the parsed file as the drifted side and the schema lists as the reference.
  const schema = schemaData();

  function drifted(mutate: (copy: VocabularyData) => void): string[] {
    const copy = structuredClone(parseSpec());
    mutate(copy);
    return compareVocabulary(schema, copy);
  }

  it("an unchanged copy reports no error", () => {
    expect(drifted(() => {})).toEqual([]);
  });

  it.each(LIST_KEYS)("%s: one id removed is reported with the list and the id", (key) => {
    let removed = "";
    const errors = drifted((copy) => {
      removed = copy[key].splice(0, 1)[0] ?? "";
    });
    expect(removed).not.toBe("");
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.includes(LIST_NAMES[key]) && e.includes(`"${removed}"`))).toBe(
      true,
    );
  });

  it.each(LIST_KEYS)("%s: one id added is reported with the list and the id", (key) => {
    const errors = drifted((copy) => {
      copy[key].push("invented_id");
    });
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.includes(LIST_NAMES[key]) && e.includes('"invented_id"'))).toBe(
      true,
    );
  });

  it.each(LIST_KEYS)("%s: one id renamed is reported with the list and the id", (key) => {
    let original = "";
    const errors = drifted((copy) => {
      original = copy[key][0] ?? "";
      copy[key][0] = "renamed_id";
    });
    expect(errors.some((e) => e.includes(LIST_NAMES[key]) && e.includes(`"${original}"`))).toBe(
      true,
    );
    expect(errors.some((e) => e.includes(LIST_NAMES[key]) && e.includes('"renamed_id"'))).toBe(
      true,
    );
  });

  // A one-id list (engines) cannot have two ids swapped.
  const SWAPPABLE_KEYS = LIST_KEYS.filter((key) => schemaData()[key].length >= 2);

  it.each(SWAPPABLE_KEYS)("%s: two ids swapped are reported with the list and the id", (key) => {
    let first = "";
    const errors = drifted((copy) => {
      const list = copy[key];
      first = list[0] ?? "";
      const second = list[1] ?? "";
      list[0] = second;
      list[1] = first;
    });
    expect(first).not.toBe("");
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.includes(LIST_NAMES[key]) && e.includes(`"${first}"`))).toBe(true);
  });

  it("a drifted list leaves the other lists unreported", () => {
    const errors = drifted((copy) => {
      copy.triggers.pop();
    });
    expect(errors.every((e) => e.startsWith("triggers:"))).toBe(true);
  });

  it("a win goal count mismatch is reported", () => {
    const errors = drifted((copy) => {
      copy.winConditionCount += 1;
    });
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain("win goals");
  });

  it("a lose goal count mismatch is reported", () => {
    const errors = drifted((copy) => {
      copy.loseConditionCount -= 1;
    });
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain("lose goals");
  });
});
