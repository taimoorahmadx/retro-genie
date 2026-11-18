import type { JsonSchema, LlmAdapter, LlmPrompt } from "@retrogenie/genie";
import type { AiBinding } from "./bindings";

// Spec: ai-edit-pipeline, task 1.6 (design C8, "Workers AI adapter"). The only file that names
// the model. The binding cannot be cancelled, so a late result is dropped after the timeout.
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const MAX_TOKENS = 2048;

export interface TimeoutError extends Error {
  readonly kind: "timeout";
}

const timeoutError = (timeoutMs: number): TimeoutError => {
  const error = new Error(`model call timed out after ${timeoutMs} ms`) as TimeoutError;
  return Object.assign(error, { kind: "timeout" as const });
};

// JSON mode may return the reply as an object. Either form becomes a string for the pipeline.
const replyText = (value: unknown): string => {
  if (typeof value !== "object" || value === null || !("response" in value)) {
    throw new Error("model binding returned no response");
  }
  const response = (value as { response: unknown }).response;
  if (typeof response === "string") return response;
  if (typeof response === "object" && response !== null) return JSON.stringify(response);
  throw new Error("model binding returned an unusable response");
};

export function createWorkersAiAdapter(binding: AiBinding): LlmAdapter {
  return (prompt: LlmPrompt, schema: JsonSchema, timeoutMs: number): Promise<string> => {
    const call = (async (): Promise<string> =>
      replyText(
        await binding.run(MODEL, {
          messages: [
            { role: "system", content: prompt.system },
            { role: "user", content: prompt.user },
          ],
          response_format: { type: "json_schema", json_schema: schema },
          max_tokens: MAX_TOKENS,
        }),
      ))();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(timeoutError(timeoutMs)), timeoutMs);
    });
    return Promise.race([call, timeout]).finally(() => clearTimeout(timer));
  };
}
