import { describe, expect, it } from "vitest";
import type { AiBinding } from "./bindings";
import { genieDepsFromEnv } from "./genie-deps";

const AI: AiBinding = { run: async () => ({}) };

describe("genieDepsFromEnv", () => {
  it("has no director and no embedder without a key", () => {
    const deps = genieDepsFromEnv({ AI });
    expect(deps.director).toBeUndefined();
    expect(deps.embed).toBeUndefined();
    expect(deps.spriteIndex).toBeUndefined();
    expect(typeof deps.llm).toBe("function");
  });
  it("treats a blank key as no key", () => {
    expect(genieDepsFromEnv({ AI, GEMINI_API_KEY: " , " }).director).toBeUndefined();
  });
  it("has a director, an embedder and the sprite index with a key", () => {
    const deps = genieDepsFromEnv({ AI, GEMINI_API_KEY: "test-key" });
    expect(typeof deps.director).toBe("function");
    expect(typeof deps.embed).toBe("function");
    expect(deps.spriteIndex).toBeDefined();
    expect(deps.embedModel).toBe("gemini-embedding-001");
  });
  it("needs no Workers AI binding when a key is set", () => {
    const deps = genieDepsFromEnv({ GEMINI_API_KEY: "test-key" } as never);
    expect(typeof deps.llm).toBe("function");
  });
});
