// Copy and share helpers (design C10). Every browser effect is injected, so no DOM types appear.
// Spec: cartridge-format, task 1.7. Requirements 5.3, 5.4, 5.7, 5.10.

// How long the "Link copied!" line stays on screen.
export const COPY_CONFIRM_MS = 3_000;

export interface CopyEnv {
  // null when the Clipboard API is missing, for example on plain http.
  readonly writeText: ((text: string) => Promise<void>) | null;
  // Selects the link text box and runs the copy command. The player can still copy by hand on false.
  readonly selectAndCopy: () => boolean;
}

export type CopyOutcome = "copied" | "failed";

export async function copyLink(text: string, env: CopyEnv): Promise<CopyOutcome> {
  if (env.writeText !== null) {
    try {
      await env.writeText(text);
      return "copied";
    } catch {
      // Fall through to the selection fallback.
    }
  }
  try {
    return env.selectAndCopy() ? "copied" : "failed";
  } catch {
    return "failed";
  }
}

export async function shareLink(
  share: ((data: { title: string; url: string }) => Promise<void>) | null,
  data: { title: string; url: string },
): Promise<void> {
  if (share === null) return;
  try {
    await share(data);
  } catch {
    // A cancelled or refused share is not an error the player needs to see.
  }
}
