import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type AssetLibrary,
  createAssetLibrary,
  encodeVector,
  isBlankSprite,
  type SpriteIndex,
  spriteEmbedText,
} from "@retrogenie/genie";
import { createGeminiEmbedder, geminiConfigFromEnv } from "../../../apps/api/src/gemini-adapter";

// Embeds `${label}. ${tags}` of every library sprite and writes packages/genie/src/sprite-index.json.
// It calls Gemini, so the human runs it with GEMINI_API_KEY set (never the agent):
//   GEMINI_API_KEY=... pnpm --filter @retrogenie/embed-library run embed-library
// The index records the embed model. The route only uses it with the same model.
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const CHUNK = 50;
const CALL_MS = 30_000;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const config = geminiConfigFromEnv(process.env);
if (config === null) {
  process.stderr.write("embed-library: set GEMINI_API_KEY first\n");
  process.exit(1);
}
const library: AssetLibrary = createAssetLibrary(
  JSON.parse(readFileSync(resolve(root, "packages/genie/generated/asset-library.json"), "utf8")),
);
const embed = createGeminiEmbedder(config);
const ids = [...library.sprites.keys()].filter((id) => !isBlankSprite(library, id)).sort();
const entries: { id: string; vector: string }[] = [];
for (let start = 0; start < ids.length; start += CHUNK) {
  if (start > 0) {
    process.stdout.write("Waiting 5s to stay under rate limit...\n");
    await sleep(5_000);
  }
  const chunk = ids.slice(start, start + CHUNK);
  const texts = chunk.map((id) => {
    const sprite = library.sprites.get(id);
    return sprite === undefined ? id : spriteEmbedText(sprite);
  });
  let vectors: readonly (readonly number[])[] | undefined;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      vectors = await embed(texts, CALL_MS);
      break;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("429") && attempt < 3) {
        process.stdout.write("Hit 429 rate limit, waiting 65s for quota reset before retry...\n");
        await sleep(65_000);
        continue;
      }
      throw err;
    }
  }
  if (!vectors) throw new Error("Failed to obtain embeddings");
  chunk.forEach((id, i) => {
    entries.push({ id, vector: encodeVector(vectors[i] ?? []) });
  });
  process.stdout.write(`embed-library: ${Math.min(start + CHUNK, ids.length)}/${ids.length}\n`);
}
const index: SpriteIndex = { model: config.embedModel, dims: config.embedDims, entries };
writeFileSync(
  resolve(root, "packages/genie/src/sprite-index.json"),
  `${JSON.stringify(index, null, 2)}\n`,
);
process.stdout.write(
  `embed-library: wrote sprite-index.json (${config.embedModel}, ${config.embedDims} dims)\n`,
);
