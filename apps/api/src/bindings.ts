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
  // A server secret, never in client code. When set, Gemini is the Director and the route builds
  // games from a form (D-111). A comma separates several keys. Absent: the route is unchanged.
  readonly GEMINI_API_KEY?: string;
  readonly GEMINI_EMBED_MODEL?: string;
  // Set only by the local dev proxy. Not declared in wrangler.toml, so it is absent in production.
  readonly GENIE_TUNING?: {
    readonly limits: {
      readonly maxCalls: number;
      readonly callTimeoutMs: number;
      readonly minRetryMs: number;
    };
    readonly deadlineMs: number;
  };
}
// The avatar route has its own limiter: a vision call costs more than a text call, and the two
// routes should not use up each other's allowance.
export interface AvatarEnv {
  readonly AI: AiBinding;
  readonly AVATAR_LIMITER: RateLimitBinding;
}
export type WorkerEnv = GenieEnv & AvatarEnv;
