import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { createPatternCatalog, PATTERN_BYTES_MAX } from "./pattern-catalog";
import { TAG_VOCABULARY } from "./tags";

// Spec: arcade-shelf, task 2.2. Requirements 7.1, 7.3, 9.1 (design C2 index, C5 catalog).
// The 8-to-12 entry count of R7.1 is a Health_Suite check (task 3.2), so it is not tested here.

const INDEX_URL = new URL("../../../templates/patterns/_index.json", import.meta.url);
const readCommitted = (): unknown => JSON.parse(readFileSync(fileURLToPath(INDEX_URL), "utf8"));

// The 11 rows of the design C2 table, in table order, with exactly the listed Tags.
const C2_ROWS: readonly { readonly id: string; readonly tags: readonly string[] }[] = [
  {
    id: "platform-coins",
    tags: ["platform", "jump", "coin", "coins", "enemy", "exit", "forest"],
  },
  {
    id: "feather-double-jump",
    tags: ["platform", "double", "jump", "feather", "power", "sky"],
  },
  {
    id: "auto-run-spikes",
    tags: ["run", "runner", "spike", "spikes", "gap", "gaps", "coin", "graveyard"],
  },
  {
    id: "flap-gaps",
    tags: ["flap", "flappy", "fly", "bat", "bats", "candle", "tombstone", "gap"],
  },
  {
    id: "catch-falling",
    tags: ["catch", "fall", "falling", "pumpkin", "pumpkins", "score", "timer"],
  },
  {
    id: "key-door-maze",
    tags: ["maze", "key", "door", "ghost", "ghosts", "crypt", "exit"],
  },
  {
    id: "dash-escape",
    tags: ["dash", "chase", "dodge", "ghost", "ghosts", "survive"],
  },
  {
    id: "phase-potion",
    tags: ["phase", "potion", "wall", "walls", "ghost", "timer"],
  },
  {
    id: "shoot-bats",
    tags: ["shoot", "blast", "bat", "bats", "wisp", "score"],
  },
  {
    id: "rival-race",
    tags: ["race", "rival", "versus", "cat", "cats", "pizza", "score"],
  },
  {
    id: "power-candy-chase",
    tags: ["maze", "candy", "power", "chase", "eat", "ghost", "ghosts"],
  },
];

// Builds a raw index value; every field can be overridden to make one thing wrong.
const rawIndex = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  version: 1,
  defaultId: "alpha",
  patterns: [
    { id: "alpha", tags: ["ghost", "coin"] },
    { id: "beta-two", tags: ["bat"] },
  ],
  ...over,
});

const rejects = (raw: unknown): void => {
  expect(() => createPatternCatalog(raw)).toThrow();
};

describe("PATTERN_BYTES_MAX", () => {
  it("is 3,000 bytes (D-99)", () => {
    expect(PATTERN_BYTES_MAX).toBe(3_000);
  });
});

describe("createPatternCatalog: accepted input", () => {
  it("turns the index into a catalog with defaultId and entries in file order", () => {
    const catalog = createPatternCatalog(rawIndex());
    expect(catalog.defaultId).toBe("alpha");
    expect(catalog.entries).toEqual([
      { id: "alpha", tags: ["ghost", "coin"] },
      { id: "beta-two", tags: ["bat"] },
    ]);
  });

  it("accepts 1 Tag and 8 Tags on an entry", () => {
    const eight = TAG_VOCABULARY.slice(0, 8);
    const catalog = createPatternCatalog(
      rawIndex({
        patterns: [
          { id: "alpha", tags: [TAG_VOCABULARY[0]] },
          { id: "beta", tags: eight },
        ],
      }),
    );
    expect(catalog.entries[0]?.tags).toHaveLength(1);
    expect(catalog.entries[1]?.tags).toEqual(eight);
  });

  it("accepts an id of exactly idLengthMax characters", () => {
    const id = "a".repeat(SCHEMA_LIMITS.idLengthMax);
    const catalog = createPatternCatalog(
      rawIndex({ defaultId: id, patterns: [{ id, tags: ["ghost"] }] }),
    );
    expect(catalog.entries[0]?.id).toBe(id);
  });

  it("accepts kebab-case ids with digits and several hyphens", () => {
    const ids = ["alpha", "feather-double-jump", "level-2-run", "a1"];
    const catalog = createPatternCatalog(
      rawIndex({
        defaultId: "alpha",
        patterns: ids.map((id) => ({ id, tags: ["ghost"] })),
      }),
    );
    expect(catalog.entries.map((e) => e.id)).toEqual(ids);
  });

  it("accepts a defaultId that is not the first entry", () => {
    const catalog = createPatternCatalog(rawIndex({ defaultId: "beta-two" }));
    expect(catalog.defaultId).toBe("beta-two");
  });

  it("does not change its input", () => {
    const raw = rawIndex();
    const before = JSON.stringify(raw);
    createPatternCatalog(raw);
    expect(JSON.stringify(raw)).toBe(before);
  });
});

describe("createPatternCatalog: version and shape", () => {
  it.each([0, 2, "1", null, undefined])("rejects version %s", (version) => {
    rejects(rawIndex({ version }));
  });

  it("rejects an index with no version field", () => {
    const { version: _version, ...rest } = rawIndex();
    rejects(rest);
  });

  it.each([null, undefined, [], "index", 7, true])("rejects the non-object %s", (raw) => {
    rejects(raw);
  });

  it("rejects an unknown top-level key (strict parse)", () => {
    rejects(rawIndex({ extra: true }));
  });

  it("rejects an unknown key on an entry (strict parse)", () => {
    rejects(
      rawIndex({
        patterns: [{ id: "alpha", tags: ["ghost"], title: "Alpha" }],
        defaultId: "alpha",
      }),
    );
  });

  it("rejects a missing patterns list and a patterns value that is not a list", () => {
    const { patterns: _patterns, ...rest } = rawIndex();
    rejects(rest);
    rejects(rawIndex({ patterns: { alpha: ["ghost"] } }));
  });

  it("rejects an entry with no tags field or with tags that is not a list", () => {
    rejects(rawIndex({ patterns: [{ id: "alpha" }], defaultId: "alpha" }));
    rejects(rawIndex({ patterns: [{ id: "alpha", tags: "ghost" }], defaultId: "alpha" }));
  });
});

describe("createPatternCatalog: entries", () => {
  it("rejects an index with no entries", () => {
    rejects(rawIndex({ patterns: [] }));
  });

  it.each([
    "Platform",
    "platform_coins",
    "has space",
    "UPPER-CASE",
    "-leading",
    "trailing-",
    "double--hyphen",
    "caf\u00e9",
    "",
  ])("rejects the non-kebab id %j", (id) => {
    rejects(rawIndex({ defaultId: id, patterns: [{ id, tags: ["ghost"] }] }));
  });

  it("rejects an id longer than idLengthMax", () => {
    const id = "a".repeat(SCHEMA_LIMITS.idLengthMax + 1);
    rejects(rawIndex({ defaultId: id, patterns: [{ id, tags: ["ghost"] }] }));
  });

  it("rejects a duplicate id", () => {
    rejects(
      rawIndex({
        patterns: [
          { id: "alpha", tags: ["ghost"] },
          { id: "beta", tags: ["bat"] },
          { id: "alpha", tags: ["coin"] },
        ],
      }),
    );
  });

  it("rejects an entry with 0 Tags", () => {
    rejects(
      rawIndex({
        patterns: [
          { id: "alpha", tags: ["ghost"] },
          { id: "beta", tags: [] },
        ],
      }),
    );
  });

  it("rejects an entry with 9 Tags", () => {
    const nine = TAG_VOCABULARY.slice(0, 9);
    rejects(
      rawIndex({
        patterns: [
          { id: "alpha", tags: ["ghost"] },
          { id: "beta", tags: nine },
        ],
      }),
    );
  });

  it("rejects a duplicate Tag inside one entry", () => {
    rejects(
      rawIndex({
        patterns: [{ id: "alpha", tags: ["ghost", "coin", "ghost"] }],
        defaultId: "alpha",
      }),
    );
  });

  it("accepts the same Tag on two different entries", () => {
    const catalog = createPatternCatalog(
      rawIndex({
        patterns: [
          { id: "alpha", tags: ["ghost"] },
          { id: "beta", tags: ["ghost"] },
        ],
      }),
    );
    expect(catalog.entries).toHaveLength(2);
  });

  it.each(["banana", "Ghost", "GHOSTS", "batman", "", "__proto__", "constructor"])(
    "rejects the Tag %j that is not in TAG_VOCABULARY",
    (tag) => {
      rejects(
        rawIndex({
          patterns: [{ id: "alpha", tags: ["ghost", tag] }],
          defaultId: "alpha",
        }),
      );
    },
  );

  it("rejects a Tag that is not a string", () => {
    rejects(rawIndex({ patterns: [{ id: "alpha", tags: [1] }], defaultId: "alpha" }));
  });
});

describe("createPatternCatalog: defaultId", () => {
  it("rejects a defaultId that is not an entry id", () => {
    rejects(rawIndex({ defaultId: "gamma" }));
  });

  it("rejects a missing defaultId and one that is not a string", () => {
    const { defaultId: _defaultId, ...rest } = rawIndex();
    rejects(rest);
    rejects(rawIndex({ defaultId: 1 }));
    rejects(rawIndex({ defaultId: null }));
  });

  it("rejects a defaultId that matches an entry id only by case or padding", () => {
    rejects(rawIndex({ defaultId: "Alpha" }));
    rejects(rawIndex({ defaultId: "alpha " }));
  });
});

describe("createPatternCatalog: the committed templates/patterns/_index.json", () => {
  it("is accepted by the parser", () => {
    expect(() => createPatternCatalog(readCommitted())).not.toThrow();
  });

  it("has version 1 and the default platform-coins", () => {
    const raw = readCommitted() as { version: unknown; defaultId: unknown };
    expect(raw.version).toBe(1);
    expect(raw.defaultId).toBe("platform-coins");
    expect(createPatternCatalog(readCommitted()).defaultId).toBe("platform-coins");
  });

  it("lists the 11 patterns of the design C2 table, in table order", () => {
    const catalog = createPatternCatalog(readCommitted());
    expect(catalog.entries.map((e) => e.id)).toEqual(C2_ROWS.map((row) => row.id));
  });

  it("gives every pattern exactly the Tags of its design C2 row", () => {
    const catalog = createPatternCatalog(readCommitted());
    for (const [index, row] of C2_ROWS.entries()) {
      expect(catalog.entries[index]?.tags, row.id).toEqual(row.tags);
    }
  });

  it("only lists Tags from TAG_VOCABULARY", () => {
    const catalog = createPatternCatalog(readCommitted());
    const vocabulary: ReadonlySet<string> = new Set(TAG_VOCABULARY);
    for (const entry of catalog.entries) {
      for (const tag of entry.tags) expect(vocabulary.has(tag), `${entry.id}: ${tag}`).toBe(true);
    }
  });
});
