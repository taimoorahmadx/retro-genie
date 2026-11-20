// One-off writer for fixtures/golden.json (design C5, task 1.3). Run once, then a human reviews
// the diff. It refuses to overwrite an existing file, so the golden bytes cannot change silently.
// Usage, from packages/cartridge: node <tsx-cli> scripts/write-golden.ts
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeCartridge, toShareText } from "../src/index";
import type { Cartridge } from "../src/types";

const inputPath = fileURLToPath(new URL("../fixtures/golden-cartridge.json", import.meta.url));
const outputPath = fileURLToPath(new URL("../fixtures/golden.json", import.meta.url));

const input = JSON.parse(readFileSync(inputPath, "utf8")) as Cartridge;
const encoded = encodeCartridge(input);
if (!encoded.ok) {
  throw new Error(`golden input does not encode: ${encoded.error.code}`);
}

const golden = { shareText: toShareText(encoded.value.bytes), id: encoded.value.id };
// flag "wx" fails if the file already exists.
writeFileSync(outputPath, `${JSON.stringify(golden, null, 2)}\n`, { flag: "wx" });
process.stdout.write(`wrote ${outputPath}\n`);
