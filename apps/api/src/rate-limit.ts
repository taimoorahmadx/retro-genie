import type { RateLimitBinding } from "./bindings";

// Spec: ai-edit-pipeline, task 1.6 (design C8, guard 3). A binding error counts as exceeded,
// because failing open would spend model budget on abusive traffic.
export function createRateLimiter(binding: RateLimitBinding): (key: string) => Promise<boolean> {
  return async (key: string): Promise<boolean> => {
    try {
      const outcome = await binding.limit({ key });
      return outcome.success === true;
    } catch {
      return false;
    }
  };
}
