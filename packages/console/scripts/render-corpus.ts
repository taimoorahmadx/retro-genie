// Writes test-fixtures/render-corpus.json: one hashBytes(renderScene(scene)) per scene from
// arbAnyScene, sampled with fixed fast-check seed 42. src/render-corpus.test.ts replays the
// same scenes in Node and compares. Spec: console-runtime, task 8.6.
//
// Run from packages/console: node --experimental-strip-types scripts/render-corpus.ts
// Node's ESM loader does not add ".ts" to the extensionless imports that src uses, so a
// resolve hook is registered before any src module is imported. Hence the dynamic imports.
import { mkdirSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";

const extensionlessTs = `
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (!specifier.startsWith(".")) throw error;
    for (const candidate of [specifier + ".ts", specifier + "/index.ts"]) {
      try {
        return await nextResolve(candidate, context);
      } catch {}
    }
    throw error;
  }
}`;
register(`data:text/javascript,${encodeURIComponent(extensionlessTs)}`, import.meta.url);

const CORPUS_SEED = 42;
const CORPUS_COUNT = 200;

const { hashBytes } = await import("../src/hash");
const { renderScene } = await import("../src/render");
const { arbAnyScene } = await import("../src/testing/index");

const scenes = fc.sample(arbAnyScene, { seed: CORPUS_SEED, numRuns: CORPUS_COUNT });
const hashes = scenes.map((scene) => hashBytes(renderScene(scene)));

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(packageRoot, "test-fixtures");
mkdirSync(outDir, { recursive: true });
writeFileSync(
  resolve(outDir, "render-corpus.json"),
  `${JSON.stringify({ seed: CORPUS_SEED, count: CORPUS_COUNT, hashes }, null, 2)}\n`,
);
console.log(`wrote ${hashes.length} hashes to test-fixtures/render-corpus.json`);
