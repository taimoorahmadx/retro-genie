import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { importManifest } from "./import-manifest";

// Reads assets/source/manifest.json and writes assets/library/sprites/<group>.json and
// assets/library/tilesets/<id>.json. Run it from tools/import-sprites:
//   pnpm import-sprites                    (nearest shade, the default)
//   pnpm import-sprites -- --dither=atkinson
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const manifestPath = resolve(root, "assets/source/manifest.json");
const libraryDir = resolve(root, "assets/library");

const dither = process.argv.includes("--dither=atkinson") ? "atkinson" : "none";
const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
const result = importManifest(manifest, { dither });
if ("error" in result) {
  process.stderr.write(`import-sprites: ${result.error}\n`);
  process.exit(1);
}
const write = (folder: string, name: string, value: unknown): void => {
  const dir = resolve(libraryDir, folder);
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, `${name}.json`), `${JSON.stringify(value, null, 2)}\n`);
};
for (const [group, file] of Object.entries(result.sprites)) write("sprites", group, file);
for (const [id, file] of Object.entries(result.tilesets)) write("tilesets", id, file);
process.stdout.write(
  `import-sprites: wrote ${Object.keys(result.sprites).length} sprite files and ${Object.keys(result.tilesets).length} tilesets (dither: ${dither})\n`,
);
process.stdout.write(
  "next: node_modules/.bin/biome format --write assets/library, then: cd packages/genie && ../../tests/node_modules/.bin/tsx scripts/build-generated.ts --dev\n",
);
