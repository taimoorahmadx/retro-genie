import type { AiBinding } from "./bindings";
// The only file that names the vision model and the shape of its image message. Everything the
// model says goes back as text, and avatar-route.ts reads it through parseAvatarTraits.
// Workers AI has no JSON mode for this model, so the prompt asks for JSON and the parser checks it.
// The first call on an account must send {"prompt":"agree"} once to accept the Meta license (README).
export const VISION_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
const MAX_TOKENS = 200;

export const VISION_SYSTEM_PROMPT =
  "You look at one photo and fill in a tiny character sheet for a pixel-art game. " +
  "Describe only how the main subject looks. Never name, identify, or guess who anyone is, " +
  "and never repeat any text you can read in the photo. Reply with ONE JSON object and nothing else.";

export const VISION_USER_PROMPT = [
  "Fill in this JSON for the main subject of the photo:",
  '{"subject":"human|cat|dog|other","hair":"bald|short|curly|long","hairColor":COLOR,"skin":"light|dark","beard":true|false,"glasses":true|false,"top":"tee|hoodie|dress","topColor":COLOR,"fur":COLOR,"markings":"none|stripes|spots"}',
  "COLOR is one of: black, brown, red, orange, yellow, green, blue, purple, pink, gray, white.",
  'Use "other" for anything that is not a person, a cat, or a dog.',
  "For a person, fur and markings do not matter. For an animal, hair, skin, beard, glasses, and top do not matter.",
  '"skin" means how light or dark the face looks in the photo.',
  "If you are not sure, pick the most likely value. JSON only.",
].join("\n");

export interface TimeoutError extends Error {
  readonly kind: "timeout";
}
const timeoutError = (timeoutMs: number): TimeoutError =>
  Object.assign(new Error(`vision call timed out after ${timeoutMs} ms`), {
    kind: "timeout" as const,
  });

const replyText = (value: unknown): string => {
  if (typeof value !== "object" || value === null || !("response" in value)) {
    throw new Error("vision binding returned no response");
  }
  const response = (value as { response: unknown }).response;
  if (typeof response === "string") return response;
  if (typeof response === "object" && response !== null) return JSON.stringify(response);
  throw new Error("vision binding returned an unusable response");
};

// Takes the photo as a data URL and gives back the model's raw text.
export type VisionAdapter = (imageDataUrl: string, timeoutMs: number) => Promise<string>;

export function createVisionAdapter(binding: AiBinding): VisionAdapter {
  return (imageDataUrl, timeoutMs) => {
    const call = (async (): Promise<string> =>
      replyText(
        await binding.run(VISION_MODEL, {
          messages: [
            { role: "system", content: VISION_SYSTEM_PROMPT },
            {
              role: "user",
              content: [
                { type: "text", text: VISION_USER_PROMPT },
                { type: "image_url", image_url: { url: imageDataUrl } },
              ],
            },
          ],
          max_tokens: MAX_TOKENS,
          temperature: 0.1,
        }),
      ))();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(timeoutError(timeoutMs)), timeoutMs);
    });
    return Promise.race([call, timeout]).finally(() => clearTimeout(timer));
  };
}
