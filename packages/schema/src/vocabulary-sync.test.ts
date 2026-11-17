// Keeps the schema vocabulary lists and .kiro/steering/console-spec.md in step: the spec is also
// the genie's prompt, so an id added or renamed in only one place would mislead the genie.
// Ids and their order are compared; prose is not. The comparison function has its own
// self-check, so a broken comparison cannot hide a drift.
// Spec: game-schema-and-template-system, task 2.3 (first written in task 2.2), extended in task 6.2.
// Requirements 1.8, 1.9, 1.10.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SCHEMA_LIMITS } from "./limits";
import {
  ABILITIES,
  ACTIONS,
  BEHAVIORS,
  CONDITIONS,
  CONTROL_STYLES,
  ENGINE_IDS,
  ENTITY_KINDS,
  LABEL_STYLE_IDS,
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

// Goal ids, label style ids, and recipe limits (task 6.2, R1.10). console-spec.md and
// ai-edit-rules.md both carry them, in the same shape, so one parser reads either file:
//   - Win goal ids: `collect_all`, `reach_exit`, ...        (one line, ids in backticks, schema order)
//   - Lose goal ids: `health_zero`, ...                     (same)
//   - Label style ids: `haunted_manor`, ...                 (same)
//   ## Recipe limits                                         (a heading, then one table)
//   | `levelsMax` | 8 | prose |                              (name in backticks, then a plain integer;
//                                                             a thousands comma is allowed)
// The limits table is compared as a set of name and value pairs, goals and styles in order.
const RULES_URL = new URL("../../../.kiro/steering/ai-edit-rules.md", import.meta.url);
const rulesLines = readFileSync(RULES_URL, "utf8").split("\n");

interface SyncData {
  winGoalIds: string[];
  loseGoalIds: string[];
  labelStyleIds: string[];
  limits: Record<string, number>;
}

function firstLineStartingWith(lines: readonly string[], file: string, prefix: string): string {
  const line = lines.find((candidate) => candidate.startsWith(prefix));
  expect(line, `${file} has no line starting with ${JSON.stringify(prefix)}`).toBeDefined();
  return line ?? "";
}

function limitsFrom(lines: readonly string[], file: string): Record<string, number> {
  const anchor = "## Recipe limits";
  const start = lines.indexOf(anchor);
  expect(start, `${file} has no line ${JSON.stringify(anchor)}`).toBeGreaterThanOrEqual(0);
  const limits: Record<string, number> = {};
  let inTable = false;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("|")) {
      inTable = true;
      const match = /^\|\s*`([A-Za-z0-9]+)`\s*\|\s*([0-9][0-9,]*)\s*\|/.exec(line);
      if (match) {
        limits[match[1] ?? ""] = Number((match[2] ?? "").replaceAll(",", ""));
      }
    } else if (inTable) {
      break;
    }
  }
  return limits;
}

function syncDataFrom(lines: readonly string[], file: string): SyncData {
  const ids = (prefix: string) => backtickIds(firstLineStartingWith(lines, file, prefix));
  return {
    winGoalIds: ids("- Win goal ids:"),
    loseGoalIds: ids("- Lose goal ids:"),
    labelStyleIds: ids("- Label style ids:"),
    limits: limitsFrom(lines, file),
  };
}

function schemaSyncData(): SyncData {
  return {
    winGoalIds: [...WIN_GOALS],
    loseGoalIds: [...LOSE_GOALS],
    labelStyleIds: [...LABEL_STYLE_IDS],
    limits: { ...SCHEMA_LIMITS },
  };
}

function compareLimits(
  file: string,
  schema: Record<string, number>,
  spec: Record<string, number>,
): string[] {
  const errors: string[] = [];
  for (const name of Object.keys(spec)) {
    if (!(name in schema)) {
      errors.push(`limits: "${name}" is in ${file} but missing from the schema`);
    }
  }
  for (const [name, value] of Object.entries(schema)) {
    if (!(name in spec)) {
      errors.push(`limits: "${name}" is in the schema but missing from ${file}`);
    } else if (spec[name] !== value) {
      errors.push(
        `limits: "${name}" is ${value} in the schema but ${spec[name]} in ${file} (value mismatch)`,
      );
    }
  }
  return errors;
}

function compareSync(file: string, schema: SyncData, spec: SyncData): string[] {
  return [
    ...compareList("win goal ids", schema.winGoalIds, spec.winGoalIds),
    ...compareList("lose goal ids", schema.loseGoalIds, spec.loseGoalIds),
    ...compareList("label style ids", schema.labelStyleIds, spec.labelStyleIds),
    ...compareLimits(file, schema.limits, spec.limits),
  ];
}

const SYNC_FILES = [
  { file: "console-spec.md", lines: specLines },
  { file: "ai-edit-rules.md", lines: rulesLines },
] as const;

describe.each(SYNC_FILES)(
  "goal ids, label styles, and limits in $file match the schema (R1.10)",
  ({ file, lines }) => {
    const schema = schemaSyncData();
    const spec = syncDataFrom(lines, file);

    it("the parser finds the goal ids, the label style ids, and every limit row", () => {
      expect(spec.winGoalIds.length, "win goal ids").toBeGreaterThan(0);
      expect(spec.loseGoalIds.length, "lose goal ids").toBeGreaterThan(0);
      expect(spec.labelStyleIds.length, "label style ids").toBeGreaterThan(0);
      expect(Object.keys(spec.limits).length, "limit rows").toBeGreaterThan(0);
    });

    it("win goal ids: same ids in the same order", () => {
      expect(compareList("win goal ids", schema.winGoalIds, spec.winGoalIds)).toEqual([]);
    });

    it("lose goal ids: same ids in the same order", () => {
      expect(compareList("lose goal ids", schema.loseGoalIds, spec.loseGoalIds)).toEqual([]);
    });

    it("label style ids: same ids in the same order", () => {
      expect(compareList("label style ids", schema.labelStyleIds, spec.labelStyleIds)).toEqual([]);
    });

    it("limits: same names and the same values as SCHEMA_LIMITS", () => {
      expect(compareLimits(file, schema.limits, spec.limits)).toEqual([]);
    });

    it("the whole comparison reports no error", () => {
      expect(compareSync(file, schema, spec)).toEqual([]);
    });
  },
);

describe("console-spec.md goal ids agree with its win and lose condition lines", () => {
  it("the number of goal ids equals the number of conditions on the Win and Lose lines", () => {
    const spec = syncDataFrom(specLines, "console-spec.md");
    expect(spec.winGoalIds.length).toBe(countConditions("- Win:"));
    expect(spec.loseGoalIds.length).toBe(countConditions("- Lose:"));
  });
});

describe("the goal, label style, and limit comparison reports drift (R1.10 self-check)", () => {
  const schema = schemaSyncData();

  function drifted(mutate: (copy: SyncData) => void): string[] {
    const copy = structuredClone(syncDataFrom(specLines, "console-spec.md"));
    mutate(copy);
    return compareSync("console-spec.md", schema, copy);
  }

  it("an unchanged copy reports no error", () => {
    expect(drifted(() => {})).toEqual([]);
  });

  it.each([
    ["winGoalIds", "win goal ids"],
    ["loseGoalIds", "lose goal ids"],
    ["labelStyleIds", "label style ids"],
  ] as const)("%s: a removed, an added, and a renamed id are each reported", (key, name) => {
    let removed = "";
    const removeErrors = drifted((copy) => {
      removed = copy[key].splice(0, 1)[0] ?? "";
    });
    expect(removed).not.toBe("");
    expect(removeErrors.some((e) => e.includes(name) && e.includes(`"${removed}"`))).toBe(true);

    const addErrors = drifted((copy) => {
      copy[key].push("invented_id");
    });
    expect(addErrors.some((e) => e.includes(name) && e.includes('"invented_id"'))).toBe(true);

    let original = "";
    const renameErrors = drifted((copy) => {
      original = copy[key][0] ?? "";
      copy[key][0] = "renamed_id";
    });
    expect(renameErrors.some((e) => e.includes(name) && e.includes(`"${original}"`))).toBe(true);
    expect(renameErrors.some((e) => e.includes(name) && e.includes('"renamed_id"'))).toBe(true);
  });

  it("a label style order swap is reported", () => {
    const errors = drifted((copy) => {
      const first = copy.labelStyleIds[0] ?? "";
      copy.labelStyleIds[0] = copy.labelStyleIds[1] ?? "";
      copy.labelStyleIds[1] = first;
    });
    expect(errors.some((e) => e.includes("label style ids"))).toBe(true);
  });

  it("a changed limit value is reported with the name and both values", () => {
    const errors = drifted((copy) => {
      copy.limits.levelsMax = SCHEMA_LIMITS.levelsMax + 1;
    });
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain('"levelsMax"');
    expect(errors[0]).toContain(String(SCHEMA_LIMITS.levelsMax));
    expect(errors[0]).toContain(String(SCHEMA_LIMITS.levelsMax + 1));
  });

  it("a removed limit row is reported with its name", () => {
    const errors = drifted((copy) => {
      delete copy.limits.rulesMax;
    });
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain('"rulesMax"');
  });

  it("an extra limit row is reported with its name", () => {
    const errors = drifted((copy) => {
      copy.limits.inventedMax = 3;
    });
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain('"inventedMax"');
  });

  it("a limit drift leaves the id lists unreported", () => {
    const errors = drifted((copy) => {
      copy.limits.healthMax = 1;
    });
    expect(errors.every((e) => e.startsWith("limits:"))).toBe(true);
  });
});
