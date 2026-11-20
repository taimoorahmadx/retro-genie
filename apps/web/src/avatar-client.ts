// Pure request handler for /api/avatar: no DOM access, no throw. The app passes in the post
// function, the online check, and the timeout, so Node tests can drive every branch.
import { type AvatarTraits, parseAvatarTraits } from "@retrogenie/camera";

const OFFLINE_LINE = "The genie is napping. Pick your look below!";
const UNCLEAR_LINE = "The spirits couldn't see you clearly. Pick your look below!";
const BREATHER_LINE = "The genie needs a breather. Pick your look below, or try again soon.";
const TOO_BIG_LINE = "That photo is too big for me. Try another one?";

export interface AvatarDeps {
  readonly online: () => boolean;
  readonly post: (
    body: string,
    signal: AbortSignal,
  ) => Promise<{ status: number; json(): Promise<unknown> }>;
  readonly timeoutMs: number;
}

export type AvatarOutcome =
  | { readonly ok: true; readonly traits: AvatarTraits }
  | { readonly ok: false; readonly say: string };

export async function describePhoto(
  imageDataUrl: string,
  deps: AvatarDeps,
): Promise<AvatarOutcome> {
  if (!deps.online()) return { ok: false, say: OFFLINE_LINE };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs);
  // Racing against the abort makes the timeout work even if post ignores the signal.
  const timedOut = new Promise<never>((_resolve, reject) => {
    controller.signal.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
  });
  try {
    const response = await Promise.race([
      deps.post(JSON.stringify({ image: imageDataUrl }), controller.signal),
      timedOut,
    ]);
    if (response.status === 429) return { ok: false, say: BREATHER_LINE };
    if (response.status === 400 || response.status === 413) {
      return { ok: false, say: TOO_BIG_LINE };
    }
    if (response.status !== 200) return { ok: false, say: UNCLEAR_LINE };
    const json: unknown = await response.json();
    const traits =
      typeof json === "object" && json !== null && "traits" in json
        ? parseAvatarTraits((json as { traits: unknown }).traits)
        : null;
    return traits === null ? { ok: false, say: UNCLEAR_LINE } : { ok: true, traits };
  } catch {
    return { ok: false, say: UNCLEAR_LINE };
  } finally {
    clearTimeout(timer);
  }
}
