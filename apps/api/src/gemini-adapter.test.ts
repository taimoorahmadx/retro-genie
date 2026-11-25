import { describe, expect, it } from "vitest";
import {
  createGeminiEmbedder,
  createGeminiLlm,
  type GeminiConfig,
  geminiConfigFromEnv,
} from "./gemini-adapter";

interface Call {
  readonly url: string;
  readonly key: string | null;
  readonly body: Record<string, unknown>;
}

type Reply = { status: number; json: unknown } | "hang";

// Replies in order; the last one repeats. "hang" never answers until the request is aborted.
function fakeFetch(replies: readonly Reply[]): { fetchFn: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchFn = ((url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    calls.push({
      url,
      key: headers.get("x-goog-api-key"),
      body: JSON.parse(String(init.body)) as Record<string, unknown>,
    });
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)] as Reply;
    if (reply === "hang") {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    }
    return Promise.resolve(new Response(JSON.stringify(reply.json), { status: reply.status }));
  }) as typeof fetch;
  return { fetchFn, calls };
}

const text = (value: string): Reply => ({
  status: 200,
  json: { candidates: [{ content: { parts: [{ text: value }] } }] },
});
const failure = (status: number, message = "nope"): Reply => ({
  status,
  json: { error: { message } },
});

const PROMPT = { system: "SYS", user: "USER" };
const SCHEMA = { type: "object" };

const config = (replies: readonly Reply[], patch: Partial<GeminiConfig> = {}) => {
  const fake = fakeFetch(replies);
  const cfg: GeminiConfig = {
    apiKeys: ["k1", "k2"],
    models: ["m1", "m2"],
    embedModel: "embed-x",
    embedDims: 256,
    fetchFn: fake.fetchFn,
    sleepFn: () => Promise.resolve(),
    ...patch,
  };
  return { cfg, calls: fake.calls };
};

const genConfigOf = (call: Call): Record<string, unknown> =>
  call.body.generationConfig as Record<string, unknown>;

describe("geminiConfigFromEnv", () => {
  it("is null without a key", () => {
    expect(geminiConfigFromEnv({})).toBeNull();
    expect(geminiConfigFromEnv({ GEMINI_API_KEY: " , " })).toBeNull();
  });
  it("splits comma-separated keys and applies defaults", () => {
    const cfg = geminiConfigFromEnv({ GEMINI_API_KEY: "a, b" });
    expect(cfg?.apiKeys).toEqual(["a", "b"]);
    expect(cfg?.embedModel).toBe("gemini-embedding-001");
    expect(cfg?.embedDims).toBe(256);
    expect(cfg?.models.length).toBeGreaterThan(0);
  });
  it("reads GEMINI_EMBED_MODEL", () => {
    expect(
      geminiConfigFromEnv({ GEMINI_API_KEY: "a", GEMINI_EMBED_MODEL: "other" })?.embedModel,
    ).toBe("other");
  });
});

describe("createGeminiLlm request", () => {
  it("posts the URL, key header and body shape", async () => {
    const { cfg, calls } = config([text('{"a":1}')]);
    const reply = await createGeminiLlm(cfg)(PROMPT, SCHEMA, 5_000);
    expect(reply).toBe('{"a":1}');
    const call = calls[0] as Call;
    expect(call.url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/m1:generateContent",
    );
    expect(call.key).toBe("k1");
    expect(call.body.systemInstruction).toEqual({ parts: [{ text: "SYS" }] });
    expect(call.body.contents).toEqual([{ role: "user", parts: [{ text: "USER" }] }]);
    expect(genConfigOf(call)).toEqual({
      responseMimeType: "application/json",
      responseJsonSchema: SCHEMA,
      temperature: 0.7,
      maxOutputTokens: 1024,
      thinkingConfig: { thinkingBudget: 0 },
    });
  });
  it("leaves out the schema in json_object mode and appends text to the user prompt", async () => {
    const { cfg, calls } = config([text("{}")], {
      schemaMode: "json_object",
      appendToUser: "TAIL",
    });
    await createGeminiLlm(cfg)(PROMPT, SCHEMA, 5_000);
    const call = calls[0] as Call;
    expect("responseJsonSchema" in genConfigOf(call)).toBe(false);
    expect(call.body.contents).toEqual([{ role: "user", parts: [{ text: "USER\n\nTAIL" }] }]);
  });
  it("joins the text of every part of the first candidate", async () => {
    const { cfg } = config([
      {
        status: 200,
        json: { candidates: [{ content: { parts: [{ text: "{" }, { text: "}" }] } }] },
      },
    ]);
    expect(await createGeminiLlm(cfg)(PROMPT, SCHEMA, 5_000)).toBe("{}");
  });
});

describe("createGeminiLlm retries", () => {
  it("moves to the next model after a 503", async () => {
    const { cfg, calls } = config([failure(503), text("ok")]);
    expect(await createGeminiLlm(cfg)(PROMPT, SCHEMA, 5_000)).toBe("ok");
    expect(calls.map((c) => c.url.split("/models/")[1])).toEqual([
      "m1:generateContent",
      "m2:generateContent",
    ]);
  });
  it("rotates to the next key after a 429 and keeps it for the next call", async () => {
    const { cfg, calls } = config([failure(429), text("ok")]);
    const llm = createGeminiLlm(cfg);
    expect(await llm(PROMPT, SCHEMA, 5_000)).toBe("ok");
    expect(calls.map((c) => c.key)).toEqual(["k1", "k2"]);
    await llm(PROMPT, SCHEMA, 5_000);
    expect(calls[2]?.key).toBe("k2");
  });
  it("fails when every key is used up", async () => {
    const { cfg } = config([failure(429)]);
    await expect(createGeminiLlm(cfg)(PROMPT, SCHEMA, 5_000)).rejects.toThrow("HTTP 429");
  });
  it("does not retry a 401", async () => {
    const { cfg, calls } = config([failure(401), text("ok")]);
    await expect(createGeminiLlm(cfg)(PROMPT, SCHEMA, 5_000)).rejects.toThrow("HTTP 401");
    expect(calls.length).toBe(1);
  });
  it("retries the same model without thinkingConfig after a thinking 400, and remembers it", async () => {
    const { cfg, calls } = config([failure(400, "Thinking is not supported"), text("ok")]);
    const llm = createGeminiLlm(cfg);
    expect(await llm(PROMPT, SCHEMA, 5_000)).toBe("ok");
    expect(calls[1]?.url).toContain("/m1:");
    expect("thinkingConfig" in genConfigOf(calls[0] as Call)).toBe(true);
    expect("thinkingConfig" in genConfigOf(calls[1] as Call)).toBe(false);
    await llm(PROMPT, SCHEMA, 5_000);
    expect("thinkingConfig" in genConfigOf(calls[2] as Call)).toBe(false);
  });
  it("retries once with responseSchema after a responseJsonSchema 400", async () => {
    const { cfg, calls } = config([failure(400, "Unknown name responseJsonSchema"), text("ok")]);
    expect(await createGeminiLlm(cfg)(PROMPT, SCHEMA, 5_000)).toBe("ok");
    const retry = genConfigOf(calls[1] as Call);
    expect("responseJsonSchema" in retry).toBe(false);
    expect(retry.responseSchema).toEqual(SCHEMA);
    expect(calls[1]?.url).toContain("/m1:");
  });
  it("does not loop on a repeated schema 400", async () => {
    const { cfg, calls } = config([failure(400, "bad responseJsonSchema")]);
    await expect(createGeminiLlm(cfg)(PROMPT, SCHEMA, 5_000)).rejects.toThrow("HTTP 400");
    expect(calls.length).toBe(2);
  });
  it("rejects with kind timeout when the call does not answer in time", async () => {
    const { cfg } = config(["hang"]);
    await expect(createGeminiLlm(cfg)(PROMPT, SCHEMA, 30)).rejects.toMatchObject({
      kind: "timeout",
    });
  });
});

describe("createGeminiEmbedder", () => {
  const embedReply = (vectors: number[][]): Reply => ({
    status: 200,
    json: { embeddings: vectors.map((values) => ({ values })) },
  });
  it("posts the batch body and returns unit-length vectors in order", async () => {
    const { cfg, calls } = config([
      embedReply([
        [3, 4],
        [0, 2],
      ]),
    ]);
    const out = await createGeminiEmbedder(cfg)(["a", "b"], 5_000);
    expect(out).toEqual([
      [0.6, 0.8],
      [0, 1],
    ]);
    const call = calls[0] as Call;
    expect(call.url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/embed-x:batchEmbedContents",
    );
    expect(call.key).toBe("k1");
    expect(call.body).toEqual({
      requests: ["a", "b"].map((t) => ({
        model: "models/embed-x",
        content: { parts: [{ text: t }] },
        taskType: "SEMANTIC_SIMILARITY",
        outputDimensionality: 256,
      })),
    });
  });
  it("rotates keys on 429", async () => {
    const { cfg, calls } = config([failure(429), embedReply([[1, 0]])]);
    await createGeminiEmbedder(cfg)(["a"], 5_000);
    expect(calls.map((c) => c.key)).toEqual(["k1", "k2"]);
  });
  it("can retry a single key after 429 on a subsequent call", async () => {
    const { cfg, calls } = config([failure(429), embedReply([[1, 0]])], { apiKeys: ["k1"] });
    const embed = createGeminiEmbedder(cfg);
    await expect(embed(["a"], 5_000)).rejects.toThrow("HTTP 429");
    const out = await embed(["a"], 5_000);
    expect(out).toEqual([[1, 0]]);
    expect(calls.map((c) => c.key)).toEqual(["k1", "k1"]);
  });
  it("skips a 403 key so a working key can retry after 429, and includes error detail", async () => {
    const { cfg, calls } = config([
      failure(429, "rate limit"),
      failure(403, "free tier unavailable"),
      embedReply([[1, 0]]),
    ]);
    const embed = createGeminiEmbedder(cfg);
    await expect(embed(["a"], 5_000)).rejects.toThrow("HTTP 429: free tier unavailable");
    const out = await embed(["a"], 5_000);
    expect(out).toEqual([[1, 0]]);
    expect(calls.map((c) => c.key)).toEqual(["k1", "k2", "k1"]);
  });
  it("rejects with kind timeout on a hang", async () => {
    const { cfg } = config(["hang"]);
    await expect(createGeminiEmbedder(cfg)(["a"], 30)).rejects.toMatchObject({ kind: "timeout" });
  });
  it("rejects when the vector count does not match", async () => {
    const { cfg } = config([embedReply([[1, 0]])]);
    await expect(createGeminiEmbedder(cfg)(["a", "b"], 5_000)).rejects.toThrow();
  });
});
