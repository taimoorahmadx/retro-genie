import {
  buildDirectorUser,
  DIRECTOR_SYSTEM_PROMPT,
  directorJsonSchema,
  parseDirectorReply,
  sanitizeForm,
} from "@retrogenie/genie";
import { describe, expect, it } from "vitest";
import { createGeminiLlm, geminiConfigFromEnv } from "./gemini-adapter";

// Live try, run by hand (it calls Gemini):
//   DIRECTOR_TRY=1 GEMINI_API_KEY=... npx vitest run src/director-try.live.test.ts
// Expected archetypes: catcher, flapper, key_hunt, platformer, platformer, shooter.
const WISHES = [
  "A frog catching flies near a swamp",
  "UFO dodging asteroids in deep space",
  "A sneaky ninja stealing rubies from a castle",
  "Lava is rising! Jump across platforms to escape",
  "Puppy collecting bones in the snow",
  "Wizard shooting fireballs at marching slimes",
];

describe.skipIf(!process.env.DIRECTOR_TRY || !process.env.GEMINI_API_KEY)(
  "director live try",
  () => {
    const config = geminiConfigFromEnv(process.env);
    for (const wish of WISHES) {
      it(wish, async () => {
        if (config === null) throw new Error("GEMINI_API_KEY is missing");
        const llm = createGeminiLlm(config);
        const started = Date.now();
        const reply = await llm(
          {
            system: DIRECTOR_SYSTEM_PROMPT,
            user: buildDirectorUser({ wish, previousForm: null }),
          },
          directorJsonSchema(),
          30_000,
        );
        const latency = Date.now() - started;
        const form = parseDirectorReply(reply);
        console.log(
          `\nWISH: ${wish}\nLATENCY: ${latency} ms\nFORM: ${JSON.stringify(form)}\nSANITIZED: ${JSON.stringify(form === null ? null : sanitizeForm(form))}`,
        );
        expect(form).not.toBeNull();
      }, 40_000);
    }
  },
);
