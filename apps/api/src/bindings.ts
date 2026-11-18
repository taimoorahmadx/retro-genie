// Cloudflare bindings the genie route uses. Declared in wrangler.toml; no secret lives in the Worker.
// Spec: ai-edit-pipeline, task 1.6 (design C8).

export interface AiBinding {
  run(model: string, input: unknown): Promise<unknown>;
}

export interface RateLimitBinding {
  limit(options: { readonly key: string }): Promise<{ readonly success: boolean }>;
}

export interface GenieEnv {
  readonly AI: AiBinding;
  readonly GENIE_LIMITER: RateLimitBinding;
}
