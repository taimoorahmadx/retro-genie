import {
  createAssetLibrary,
  type DirectorForm,
  GenieHttpResponse,
  type LlmAdapter,
  wishSeed,
} from "@retrogenie/genie";
import assetLibraryJson from "@retrogenie/genie/asset-library.json";
import { describe, expect, it, vi } from "vitest";
import { createGenieHandler, type LogEntry, type RouteDeps } from "./genie-route";
import { checkPlayable } from "./play-check";
import { seedEditContext } from "./seeds";

// The route with a Director (D-111). Fakes stand in for the model, the limiter and the clock.

const CTX = seedEditContext();
const FOREST = CTX.catalog.find((entry) => entry.id === "haunted-forest")?.recipe;
if (FOREST === undefined) throw new Error("the haunted-forest template must be in the seeds");

const FORM: DirectorForm = {
  intent: "new_game",
  archetype: "shooter",
  setting: "castle",
  title: "Wizard Blast",
  hero: "wizard",
  good: "potion",
  bad: "slime",
  shot: "fireball",
  counterLabel: "slimes",
  extras: [],
  pace: "normal",
  goalCount: 15,
  say: "Fireballs ready!",
  refusalReason: "",
  refusalOffer: "",
};

const GOOD_LLM_REPLY = JSON.stringify({
  level: 1,
  ops: [{ type: "set", path: ["title"], value: "Old Way" }],
  say: "Retitled!",
  refusal: null,
});

const makeHandler = (director?: DirectorForm | Error) => {
  const llm = vi.fn<LlmAdapter>(async () => GOOD_LLM_REPLY);
  const directorFn = vi.fn<LlmAdapter>(async () => {
    if (director instanceof Error) throw director;
    return JSON.stringify(director);
  });
  const entries: LogEntry[] = [];
  const deps: RouteDeps = {
    llm,
    limiter: async () => true,
    now: () => 1_000,
    log: (entry) => {
      entries.push(entry);
    },
    systemPrompt: "SYSTEM PROMPT FOR TESTS",
    library: createAssetLibrary(assetLibraryJson),
    ctx: () => CTX,
    playCheck: checkPlayable,
    ...(director === undefined ? {} : { director: directorFn }),
  };
  return { handler: createGenieHandler(deps), llm, directorFn, entries };
};

const post = (body: Record<string, unknown>): Request =>
  new Request("https://genie.test/api/genie", {
    method: "POST",
    body: JSON.stringify({ wish: "a wizard shooting slime", recipe: FOREST, maxLevel: 3, ...body }),
  });

describe("the genie route with a director", () => {
  it("builds the game from the form and returns the genie meta", async () => {
    const { handler, llm, directorFn } = makeHandler(FORM);
    const response = await handler(post({}));
    expect(response.status).toBe(200);
    const json: unknown = await response.json();
    const parsed = GenieHttpResponse.safeParse(json);
    expect(parsed.success).toBe(true);
    const body = json as {
      ops: { type: string }[];
      genie: { form: DirectorForm; seed: number };
    };
    expect(body.ops[0]?.type).toBe("compose");
    expect(body.genie.form.archetype).toBe("shooter");
    expect(body.genie.seed).toBe(wishSeed("a wizard shooting slime"));
    expect(directorFn).toHaveBeenCalledTimes(1);
    expect(llm).not.toHaveBeenCalled();
  });

  it("keeps the seed of the game that the request names, on an edit", async () => {
    const { handler } = makeHandler({ ...FORM, intent: "edit", title: "Wizard Blaster" });
    const response = await handler(post({ genie: { form: FORM, seed: 1234 } }));
    const body = (await response.json()) as { level: number; genie: { seed: number } };
    expect(body.level).toBe(1);
    expect(body.genie.seed).toBe(1234);
  });

  it("treats an invalid genie field as absent, without refusing the request", async () => {
    for (const genie of [{ form: FORM, seed: -1 }, { form: { nope: 1 }, seed: 5 }, "junk", 42]) {
      const { handler } = makeHandler(FORM);
      const response = await handler(post({ genie }));
      expect(response.status).toBe(200);
      const body = (await response.json()) as { genie: { seed: number } };
      expect(body.genie.seed).toBe(wishSeed("a wizard shooting slime"));
    }
  });

  it("falls back to the keywords of the wish when the director fails", async () => {
    const { handler } = makeHandler(new Error("down"));
    const response = await handler(post({ wish: "shoot the bad guys" }));
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      ops: { type: string }[];
      genie: { form: DirectorForm };
    };
    expect(body.ops[0]?.type).toBe("compose");
    expect(body.genie.form.archetype).toBe("shooter");
  });
});

describe("the genie route without a director", () => {
  it("runs the model pipeline as before and sends no genie field", async () => {
    const { handler, llm } = makeHandler();
    const response = await handler(post({ maxLevel: 1, genie: { form: FORM, seed: 3 } }));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(llm).toHaveBeenCalledTimes(1);
    expect(Object.keys(body).sort()).toEqual(["level", "ops", "refusal", "say"]);
  });
});
