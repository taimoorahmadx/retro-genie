// Feature: ai-edit-pipeline, Property AI-P1
// For any model reply or sequence of up to three replies and failures, any seed recipe, and any
// allowed level, runGenie resolves without throwing and returns ops that applyOps accepts, a
// refusal with no ops, or no_reply with no ops. It calls the model at most 3 times and leaves the
// input recipe deep-equal to its value before the call.
// Spec: ai-edit-pipeline, task 1.5. Requirements 3.11, 4.7, 5.6, 5.8, 5.9.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  applyOps,
  type EditContext,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { arbEditOps, arbHostile, arbMalformedOps } from "@retrogenie/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createAssetLibrary } from "./asset-library";
import { runGenie } from "./run-genie";
import { toCompact } from "./test-helpers/to-compact";
import type { GenieDeps, GenieLevel, GenieResult } from "./types";

const RUNS = { numRuns: 200 } as const;
const TEMPLATE_IDS = [
  "haunted-forest-runner",
  "crypt-crawler",
  "falling-pumpkins",
  "cat-pizza-race",
] as const;
type TemplateId = (typeof TEMPLATE_IDS)[number];

const fromHere = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));
const readJson = (path: string): unknown => JSON.parse(readFileSync(fromHere(path), "utf8"));
const BASE_CTX = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns } as const;

const loadSeed = (id: string): ValidRecipe => {
  const result = validateRecipe(readJson(`../../../templates/${id}.json`), BASE_CTX);
  if (!result.ok) throw new Error(`template ${id} is not valid: ${JSON.stringify(result.error)}`);
  return result.value;
};
const SEEDS = new Map<TemplateId, ValidRecipe>(TEMPLATE_IDS.map((id) => [id, loadSeed(id)]));
const seedOf = (id: TemplateId): ValidRecipe => {
  const seed = SEEDS.get(id);
  if (seed === undefined) throw new Error(`no seed ${id}`);
  return seed;
};
const CTX: EditContext = {
  catalog: TEMPLATE_IDS.map((id) => ({ id, recipe: seedOf(id) })),
  limits: SCHEMA_LIMITS,
  sizeFns: standInSizeFns,
};
const LIBRARY = createAssetLibrary(readJson("../generated/asset-library.json"));
const DEADLINE = 15_000;

// One scripted model call: a text reply, or a model failure.
type Item = string | { readonly fail: "throw" | "timeout" };

// Hostile values can hold a bigint, which JSON.stringify rejects. A reply that cannot be written as
// JSON becomes broken text, which the model could send just as well.
const safeStringify = (value: unknown): string => {
  try {
    return JSON.stringify(value) ?? "undefined";
  } catch {
    return "{unserializable";
  }
};

const envelope = (level: unknown, ops: unknown, say: unknown, refusal: unknown): string =>
  safeStringify({ level, ops, say, refusal });

const arbLevel = fc.constantFrom<GenieLevel>(1, 2, 3);
const arbShortText = fc.string({ minLength: 1, maxLength: 60 });
const arbLongText = fc.string({ minLength: 61, maxLength: 90 });
const arbValidRefusal = fc.record({ reason: arbShortText, offer: arbShortText });
const arbInvalidRefusal = fc.oneof(
  fc.record({ reason: fc.constant(""), offer: arbShortText }),
  fc.record({ reason: arbShortText, offer: fc.constant("") }),
  fc.record({ reason: arbLongText, offer: arbShortText }),
  fc.record({ reason: arbShortText, offer: arbLongText }),
  fc.record({ reason: fc.integer(), offer: arbShortText }),
  fc.record({ reason: arbShortText }),
);

const composeEnvelope = (level: number, compact: unknown, say = "A new game!"): string =>
  envelope(level, [{ type: "compose", recipe: compact }], say, null);

// Level 3 replies built from the seed: valid, and with one fault each.
const arbLevel3 = (seed: ValidRecipe): fc.Arbitrary<string> => {
  const valid = (): Record<string, unknown> => structuredClone(toCompact(seed)) as never;
  const unknownId = (): string => {
    const compact = valid() as { art: { sprite: string }[] };
    if (compact.art[0] !== undefined) compact.art[0].sprite = "no-such-seed.no_such_sprite";
    return composeEnvelope(3, compact);
  };
  const reservedId = (): string => {
    const compact = valid() as { art: { id: string }[] };
    if (compact.art[0] !== undefined) compact.art[0].id = "t001";
    return composeEnvelope(3, compact);
  };
  const withoutTitle = (): string => {
    const compact = valid() as { title?: string; skin: { labelStyle?: string } };
    delete compact.title;
    delete compact.skin.labelStyle;
    return composeEnvelope(3, compact);
  };
  return fc.oneof(
    fc.constant(composeEnvelope(3, valid())),
    fc.constant(withoutTitle()),
    fc.constant(unknownId()),
    fc.constant(reservedId()),
    fc.constant(composeEnvelope(3, structuredClone(seed))), // full recipe with assets
    fc.constant(composeEnvelope(3, { __proto__: null, title: 1 })),
    fc.constant(composeEnvelope(3, null)),
    fc.constant(composeEnvelope(2, valid())), // compose at the wrong level
    fc.constant(composeEnvelope(1, valid())),
  );
};

const arbItem = (seed: ValidRecipe): fc.Arbitrary<Item> => {
  const validReply = fc
    .tuple(arbLevel, arbEditOps(seed), fc.string())
    .map(([level, ops, say]) => envelope(level, ops, say, null));
  return fc.oneof(
    // 1. arbitrary text, and a valid reply cut at a random index
    fc.string(),
    fc
      .tuple(validReply, fc.nat(400))
      .map(([text, cut]) => text.slice(0, Math.min(cut, Math.max(0, text.length - 1)))),
    // 2. valid JSON of the wrong shape
    fc.json(),
    // 3. an envelope filled from the hostile generator
    fc
      .record({ level: arbHostile, ops: arbHostile, say: arbHostile, refusal: arbHostile })
      .map(({ level, ops, say, refusal }) => envelope(level, ops, say, refusal)),
    fc
      .record({ level: arbLevel, ops: arbHostile, say: fc.string(), refusal: arbHostile })
      .map(({ level, ops, say, refusal }) => envelope(level, ops, say, refusal)),
    // 4. valid ops at any declared level, so level and op-type mismatches occur
    validReply,
    // 5. malformed ops from the shared generator
    fc
      .tuple(arbLevel, arbMalformedOps(seed), fc.string())
      .map(([level, malformed, say]) => envelope(level, malformed.ops, say, null)),
    // more than opsPerEditMax ops
    fc
      .tuple(arbLevel, fc.integer({ min: SCHEMA_LIMITS.opsPerEditMax + 1, max: 80 }))
      .map(([level, count]) =>
        envelope(
          level,
          Array.from({ length: count }, () => ({ type: "set", path: ["title"], value: "Boo" })),
          "many",
          null,
        ),
      ),
    // 6. level 3 replies built from the seed, valid and mutated
    arbLevel3(seed),
    // 7. refusals: valid, invalid, and a valid one that also carries valid ops
    fc.tuple(arbLevel, arbValidRefusal).map(([level, refusal]) => envelope(level, [], "", refusal)),
    fc
      .tuple(arbLevel, arbInvalidRefusal)
      .map(([level, refusal]) => envelope(level, [], "", refusal)),
    fc
      .tuple(arbLevel, arbEditOps(seed), arbValidRefusal)
      .map(([level, ops, refusal]) => envelope(level, ops, "also ops", refusal)),
    // 8. model failures
    fc.constantFrom<Item>({ fail: "throw" }, { fail: "timeout" }),
  );
};

interface Case {
  readonly id: TemplateId;
  readonly maxLevel: GenieLevel;
  readonly script: readonly Item[];
  readonly steps: readonly number[];
}

const arbCase: fc.Arbitrary<Case> = fc.constantFrom(...TEMPLATE_IDS).chain((id) =>
  fc.record({
    id: fc.constant(id),
    maxLevel: arbLevel,
    script: fc.array(arbItem(seedOf(id)), { minLength: 1, maxLength: 3 }),
    // How far the fake clock moves during each call, so deadline cutoffs and the 1,000 ms retry
    // rule are reached.
    steps: fc.array(fc.integer({ min: 0, max: 9_000 }), { minLength: 3, maxLength: 3 }),
  }),
);

const runCase = async (
  testCase: Case,
  input: ValidRecipe,
): Promise<{ result: GenieResult; calls: number }> => {
  let time = 0;
  let calls = 0;
  const llm: GenieDeps["llm"] = async () => {
    const index = calls;
    calls += 1;
    time += testCase.steps[index] ?? 0;
    const item = testCase.script[index];
    if (item === undefined) throw new Error("script exhausted");
    if (typeof item === "string") return item;
    throw Object.assign(new Error(item.fail), { kind: item.fail });
  };
  const deps: GenieDeps = {
    llm,
    now: () => time,
    systemPrompt: "SYSTEM PROMPT FOR TESTS",
    ctx: CTX,
    library: LIBRARY,
  };
  const result = await runGenie(
    { wish: "make it spooky", recipe: input, maxLevel: testCase.maxLevel, deadlineAt: DEADLINE },
    deps,
  );
  return { result, calls };
};

describe("run-genie property", () => {
  it("AI-P1: a model reply can never break the game", async () => {
    await fc.assert(
      fc.asyncProperty(arbCase, async (testCase) => {
        const seed = seedOf(testCase.id);
        const input = structuredClone(seed);
        const snapshot = structuredClone(seed);

        // Resolves without throwing, whatever the replies are.
        const { result, calls } = await runCase(testCase, input);

        expect(calls).toBeLessThanOrEqual(3);
        expect(result.meta.calls).toBe(calls);
        expect(input).toEqual(snapshot);

        switch (result.kind) {
          case "ops": {
            expect(result.ops.length).toBeGreaterThanOrEqual(1);
            expect(result.level).toBeGreaterThanOrEqual(1);
            expect(result.level).toBeLessThanOrEqual(testCase.maxLevel);
            expect(typeof result.say).toBe("string");
            expect([...result.say].length).toBeLessThanOrEqual(SCHEMA_LIMITS.textLengthMax);
            expect(applyOps(seed, result.ops, CTX).ok).toBe(true);
            break;
          }
          case "refusal": {
            expect(result).not.toHaveProperty("ops");
            expect(result.reason.length).toBeGreaterThan(0);
            expect(result.offer.length).toBeGreaterThan(0);
            expect([...result.reason].length).toBeLessThanOrEqual(SCHEMA_LIMITS.textLengthMax);
            expect([...result.offer].length).toBeLessThanOrEqual(SCHEMA_LIMITS.textLengthMax);
            break;
          }
          case "no_reply": {
            expect(result).not.toHaveProperty("ops");
            break;
          }
        }
      }),
      RUNS,
    );
  }, 120_000);
});
