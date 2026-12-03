import type { RateLimitBinding } from "./bindings";

// A fixed-window limiter held in memory, the same shape as the Cloudflare rate limit binding.
// It is per function instance, so it is looser than a shared limiter: a burst that lands on
// several instances gets several allowances. The Gemini quota is the backstop.
const PRUNE_ABOVE_KEYS = 1_000;
export function createMemoryLimiter(
  { limit, periodMs }: { readonly limit: number; readonly periodMs: number },
  now: () => number = () => Date.now(),
): RateLimitBinding {
  const hits = new Map<string, number[]>();
  return {
    async limit({ key }) {
      const at = now();
      // Keys that stopped calling would otherwise stay for the life of the instance.
      if (hits.size > PRUNE_ABOVE_KEYS) {
        for (const [name, times] of hits) {
          if (times.every((time) => at - time >= periodMs)) hits.delete(name);
        }
      }
      const recent = (hits.get(key) ?? []).filter((time) => at - time < periodMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return { success: false };
      }
      recent.push(at);
      hits.set(key, recent);
      return { success: true };
    },
  };
}
