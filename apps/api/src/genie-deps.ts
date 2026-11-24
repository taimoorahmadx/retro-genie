import type { Embedder, LlmAdapter } from "@retrogenie/genie";
import spriteIndexJson from "@retrogenie/genie/sprite-index.json";
import type { GenieEnv } from "./bindings";
import { createGeminiEmbedder, createGeminiLlm, geminiConfigFromEnv } from "./gemini-adapter";
import { FORMAT_REMINDER } from "./old-path-format";
import { createWorkersAiAdapter } from "./workers-ai-adapter";

// The model side of the genie route, built from the environment (D-111). The dev server and the
// deployed Worker both reach it through handleGenieRequest, so they wire the models the same way.
export interface GenieModelDeps {
  // The old pipeline's model: Gemini in JSON object mode with the format reminder, or Workers AI.
  readonly llm: LlmAdapter;
  // Set only with a Gemini key. Without it the route runs the old pipeline alone.
  readonly director?: LlmAdapter;
  readonly embed?: Embedder;
  readonly spriteIndex?: unknown;
  readonly embedModel?: string;
}

export function genieDepsFromEnv(
  env: Pick<GenieEnv, "AI" | "GEMINI_API_KEY" | "GEMINI_EMBED_MODEL">,
): GenieModelDeps {
  const gemini = geminiConfigFromEnv({
    GEMINI_API_KEY: env.GEMINI_API_KEY,
    GEMINI_EMBED_MODEL: env.GEMINI_EMBED_MODEL,
  });
  if (gemini === null) return { llm: createWorkersAiAdapter(env.AI) };
  return {
    llm: createGeminiLlm({ ...gemini, schemaMode: "json_object", appendToUser: FORMAT_REMINDER }),
    director: createGeminiLlm(gemini),
    embed: createGeminiEmbedder(gemini),
    spriteIndex: spriteIndexJson,
    embedModel: gemini.embedModel,
  };
}
