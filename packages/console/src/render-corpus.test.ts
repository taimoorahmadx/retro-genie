// Cross-engine render corpus check: Node must reproduce every hash stored in
// test-fixtures/render-corpus.json. The same file is meant to be replayed later in
// Chromium and WebKit (open point O-9), so a mismatch here means renderScene or hashBytes
// changed behavior, which the frozen-behavior rule forbids (design, "Frozen behavior").
// Spec: console-runtime, task 8.6. Requirement 15.1 is not a test gate here (D-49).
//
// Contract pinned by this test, which scripts/render-corpus.ts must follow:
//  - scenes are `fc.sample(arbAnyScene, { seed: 42, numRuns: 200 })`, in that order;
//  - the file is JSON `{ "seed": 42, "count": 200, "hashes": [...] }`;
//  - `hashes[i]` is `hashBytes(renderScene(scenes[i]))` as a plain number (uint32).
import { readFileSync } from "node:fs";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { hashBytes } from "./hash";
import { renderScene } from "./render";
import { arbAnyScene } from "./testing";

const CORPUS_SEED = 42;
const CORPUS_COUNT = 200;
const CORPUS_URL = new URL("../test-fixtures/render-corpus.json", import.meta.url);

interface Corpus {
  seed: number;
  count: number;
  hashes: number[];
}

function loadCorpus(): Corpus {
  return JSON.parse(readFileSync(CORPUS_URL, "utf8")) as Corpus;
}

describe("render corpus fixture", () => {
  it("records seed 42 and a count of 200", () => {
    const corpus = loadCorpus();
    expect(corpus.seed).toBe(CORPUS_SEED);
    expect(corpus.count).toBe(CORPUS_COUNT);
  });

  it("holds exactly one unsigned 32-bit integer hash per scene", () => {
    const corpus = loadCorpus();
    expect(Array.isArray(corpus.hashes)).toBe(true);
    expect(corpus.hashes).toHaveLength(CORPUS_COUNT);
    expect(corpus.hashes).toHaveLength(corpus.count);
    for (const hash of corpus.hashes) {
      expect(Number.isInteger(hash)).toBe(true);
      expect(hash).toBeGreaterThanOrEqual(0);
      expect(hash).toBeLessThanOrEqual(0xffff_ffff);
    }
  });

  it("is not degenerate: scenes do not all render to the same hash", () => {
    const corpus = loadCorpus();
    expect(new Set(corpus.hashes).size).toBeGreaterThan(1);
  });
});

describe("render corpus reproduction in Node", () => {
  it("regenerates the same 200 scenes from seed 42 on every call", () => {
    const first = fc.sample(arbAnyScene, { seed: CORPUS_SEED, numRuns: CORPUS_COUNT });
    const second = fc.sample(arbAnyScene, { seed: CORPUS_SEED, numRuns: CORPUS_COUNT });
    expect(first).toHaveLength(CORPUS_COUNT);
    const firstHashes = first.map((scene) => hashBytes(renderScene(scene)));
    const secondHashes = second.map((scene) => hashBytes(renderScene(scene)));
    expect(secondHashes).toEqual(firstHashes);
  });

  it("reproduces every stored hash", () => {
    const corpus = loadCorpus();
    const scenes = fc.sample(arbAnyScene, { seed: corpus.seed, numRuns: corpus.count });
    expect(scenes).toHaveLength(corpus.hashes.length);
    // Collect mismatches so a failure names scene indexes instead of stopping at the first.
    const mismatches: string[] = [];
    scenes.forEach((scene, index) => {
      const actual = hashBytes(renderScene(scene));
      const expected = corpus.hashes[index];
      if (actual !== expected) {
        mismatches.push(`scene ${index}: stored ${expected}, got ${actual}`);
      }
    });
    expect(mismatches).toEqual([]);
  });
});
