import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { JsonSchema, LlmPrompt } from "@retrogenie/genie";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiBinding } from "./bindings";
import { createWorkersAiAdapter } from "./workers-ai-adapter";

// Spec: ai-edit-pipeline, task 1.6. Requirements 4.1, 4.10 (design C8, "Workers AI adapter").
// A fake AI binding records what it was asked and answers on demand.

const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const PROMPT: LlmPrompt = { system: "SYSTEM TEXT", user: "USER TEXT" };
const SCHEMA: JsonSchema = { type: "object", properties: { level: { type: "number" } } };

const makeBinding = (
  impl: (model: string, input: unknown) => Promise<unknown>,
): { binding: AiBinding; run: ReturnType<typeof vi.fn<AiBinding["run"]>> } => {
  const run = vi.fn<AiBinding["run"]>(impl);
  return { binding: { run }, run };
};

describe("request shape", () => {
  it("calls AI.run once with the model, both messages, the JSON schema and max_tokens 2048", async () => {
    const { binding, run } = makeBinding(async () => ({ response: "{}" }));
    await createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 8_000);
    expect(run).toHaveBeenCalledTimes(1);
    const [model, input] = run.mock.calls[0] ?? [];
    expect(model).toBe(MODEL);
    expect(input).toEqual({
      messages: [
        { role: "system", content: "SYSTEM TEXT" },
        { role: "user", content: "USER TEXT" },
      ],
      response_format: { type: "json_schema", json_schema: SCHEMA },
      max_tokens: 2048,
    });
  });

  it("puts the system message first and the user message second", async () => {
    const { binding, run } = makeBinding(async () => ({ response: "{}" }));
    await createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 8_000);
    const input = run.mock.calls[0]?.[1] as { messages: { role: string }[] };
    expect(input.messages.map((message) => message.role)).toEqual(["system", "user"]);
  });
});

describe("reply handling", () => {
  it("returns a string response as is", async () => {
    const { binding } = makeBinding(async () => ({ response: '{"level":1}' }));
    expect(await createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 8_000)).toBe('{"level":1}');
  });

  it("returns JSON.stringify of an object response (JSON mode)", async () => {
    const reply = { level: 1, ops: [], say: "Hi", refusal: null };
    const { binding } = makeBinding(async () => ({ response: reply }));
    const text = await createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 8_000);
    expect(typeof text).toBe("string");
    expect(JSON.parse(text)).toEqual(reply);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["an object with no response", {}],
    ["a null response", { response: null }],
  ])("rejects when the binding returns %s", async (_name, value) => {
    const { binding } = makeBinding(async () => value);
    await expect(createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 8_000)).rejects.toBeDefined();
  });

  it("rejects when the binding rejects", async () => {
    const { binding } = makeBinding(async () => {
      throw new Error("binding failed");
    });
    await expect(createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 8_000)).rejects.toBeDefined();
  });

  it("does not report a binding failure as a timeout", async () => {
    const { binding } = makeBinding(async () => {
      throw new Error("binding failed");
    });
    const error = await createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 8_000).catch(
      (caught: unknown) => caught,
    );
    expect((error as { kind?: unknown }).kind).not.toBe("timeout");
  });
});

describe("timeout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects with kind timeout once timeoutMs has passed, and not before", async () => {
    const { binding } = makeBinding(() => new Promise<unknown>(() => {}));
    const settled = createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 5_000).then(
      () => "resolved",
      (error: unknown) => error,
    );
    let early = false;
    void settled.then(() => {
      early = true;
    });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(early).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const error = await settled;
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ kind: "timeout" });
  });

  it("uses the timeoutMs the caller passes", async () => {
    const { binding } = makeBinding(() => new Promise<unknown>(() => {}));
    const settled = createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 250).then(
      () => "resolved",
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(250);
    expect(await settled).toMatchObject({ kind: "timeout" });
  });

  it("drops a late result: the timeout rejection stands", async () => {
    let finish: (value: unknown) => void = () => {};
    const { binding } = makeBinding(
      () =>
        new Promise<unknown>((resolve) => {
          finish = resolve;
        }),
    );
    const settled = createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 100).then(
      () => "resolved",
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(100);
    finish({ response: '{"late":true}' });
    await vi.advanceTimersByTimeAsync(10);
    expect(await settled).toMatchObject({ kind: "timeout" });
  });

  it("a reply that arrives before the timeout wins", async () => {
    const { binding } = makeBinding(async () => ({ response: "ok" }));
    const result = createWorkersAiAdapter(binding)(PROMPT, SCHEMA, 100);
    await vi.advanceTimersByTimeAsync(0);
    expect(await result).toBe("ok");
  });
});

describe("the model name stays inside the adapter (R4.1)", () => {
  const SKIP = new Set(["node_modules", "dist", "generated"]);
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      if (SKIP.has(name)) return [];
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    });
  const root = fileURLToPath(new URL("../../../", import.meta.url));

  it("no other source file in apps/api or packages/genie names the model", () => {
    const files = [...walk(join(root, "apps/api/src")), ...walk(join(root, "packages/genie/src"))]
      .filter((path) => /\.(ts|tsx)$/.test(path))
      .filter((path) => !/\.test\.(ts|tsx)$/.test(path))
      .filter((path) => !path.endsWith("workers-ai-adapter.ts"));
    const offenders = files.filter((path) => readFileSync(path, "utf8").includes("llama-3.3"));
    expect(offenders).toEqual([]);
  });
});
