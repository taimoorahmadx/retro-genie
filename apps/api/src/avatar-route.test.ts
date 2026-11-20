import { describe, expect, it, vi } from "vitest";
import {
  AVATAR_BODY_LIMIT_BYTES,
  type AvatarDeps,
  createAvatarHandler,
  handleAvatarRequest,
} from "./avatar-route";
import type { AvatarEnv } from "./bindings";
import type { LogEntry } from "./log";
import { createVisionAdapter, VISION_MODEL } from "./workers-ai-vision";

// The vision adapter, limiter, clock and log are fakes, so nothing here touches a network.
const URL_AVATAR = "https://avatar.test/api/avatar";
// A real JPEG header (FF D8 FF E0) followed by filler, as base64.
const JPEG_B64 = btoa(
  String.fromCharCode(
    0xff,
    0xd8,
    0xff,
    0xe0,
    0,
    0x10,
    0x4a,
    0x46,
    0x49,
    0x46,
    0,
    1,
    1,
    0,
    0,
    1,
    0,
    1,
  ),
);
const PNG_B64 = btoa(
  String.fromCharCode(
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    0,
    0,
    0,
    0x0d,
    0x49,
    0x48,
    0x44,
    0x52,
  ),
);
const GOOD_IMAGE = `data:image/jpeg;base64,${JPEG_B64}`;
const GOOD_REPLY = '{"subject":"cat","fur":"orange","markings":"stripes"}';
const body = (image: unknown = GOOD_IMAGE): string => JSON.stringify({ image });

interface Harness {
  readonly handler: (request: Request) => Promise<Response>;
  readonly vision: ReturnType<typeof vi.fn<AvatarDeps["vision"]>>;
  readonly limiter: ReturnType<typeof vi.fn<AvatarDeps["limiter"]>>;
  readonly entries: LogEntry[];
}
const makeHarness = (
  options: { reply?: string | Error; limiter?: AvatarDeps["limiter"] } = {},
): Harness => {
  const vision = vi.fn<AvatarDeps["vision"]>(async () => {
    const reply = options.reply ?? GOOD_REPLY;
    if (reply instanceof Error) throw reply;
    return reply;
  });
  const limiter = vi.fn<AvatarDeps["limiter"]>(options.limiter ?? (async () => true));
  const entries: LogEntry[] = [];
  const handler = createAvatarHandler({
    vision,
    limiter,
    now: () => 1_000,
    log: (e) => entries.push(e),
  });
  return { handler, vision, limiter, entries };
};
const post = (payload: BodyInit | null, headers: Record<string, string> = {}): Request =>
  new Request(URL_AVATAR, { method: "POST", headers, body: payload });
const errorBody = (code: string): unknown => ({ error: { code } });

describe("avatar route guards (the model is never called)", () => {
  it.each(["GET", "PUT", "DELETE"])("%s gives 405", async (method) => {
    const h = makeHarness();
    const res = await h.handler(
      new Request(URL_AVATAR, { method, body: method === "GET" ? null : body() }),
    );
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
    expect(await res.json()).toEqual(errorBody("method_not_allowed"));
    expect(h.vision).not.toHaveBeenCalled();
  });

  it("a body over the limit gives 413, before the limiter", async () => {
    const h = makeHarness();
    const res = await h.handler(post("x".repeat(AVATAR_BODY_LIMIT_BYTES + 1)));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual(errorBody("body_too_large"));
    expect(h.limiter).not.toHaveBeenCalled();
    expect(h.vision).not.toHaveBeenCalled();
  });

  it("an exceeded limit gives 429, and a limiter that throws counts as exceeded", async () => {
    const denied = makeHarness({ limiter: async () => false });
    expect((await denied.handler(post(body()))).status).toBe(429);
    const broken = makeHarness({
      limiter: async () => {
        throw new Error("binding down");
      },
    });
    expect((await broken.handler(post(body()))).status).toBe(429);
    expect(denied.vision).not.toHaveBeenCalled();
    expect(broken.vision).not.toHaveBeenCalled();
  });

  it.each([
    ["not json", "{nope"],
    ["not an object", "[]"],
    ["no image", JSON.stringify({})],
    ["image is a number", body(5)],
    ["not a data url", body("https://evil.test/a.jpg")],
    [
      "a script labeled as an image",
      body(`data:image/jpeg;base64,${btoa("<script>alert(1)</script>")}`),
    ],
    ["a png label on jpeg bytes", body(`data:image/png;base64,${JPEG_B64}`)],
    ["a gif label", body(`data:image/gif;base64,${JPEG_B64}`)],
    ["bad base64 length", body(`data:image/jpeg;base64,${JPEG_B64}A`)],
    ["svg", body(`data:image/svg+xml;base64,${JPEG_B64}`)],
  ])("%s gives 400 bad_image", async (_name, payload) => {
    const h = makeHarness();
    const res = await h.handler(post(payload));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(errorBody("bad_image"));
    expect(h.vision).not.toHaveBeenCalled();
  });

  it("invalid UTF-8 gives 400 bad_request", async () => {
    const h = makeHarness();
    const res = await h.handler(post(new Uint8Array([0xff, 0xfe, 0xfd])));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(errorBody("bad_request"));
  });
});

describe("avatar route results", () => {
  it("returns traits for a good photo, with no-store, and sends the data URL to the model", async () => {
    const h = makeHarness();
    const res = await h.handler(post(body()));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = (await res.json()) as { traits: Record<string, unknown> };
    expect(json.traits).toMatchObject({ subject: "cat", fur: "orange", markings: "stripes" });
    expect(h.vision).toHaveBeenCalledWith(GOOD_IMAGE, expect.any(Number));
  });

  it("accepts png", async () => {
    const h = makeHarness();
    expect((await h.handler(post(body(`data:image/png;base64,${PNG_B64}`)))).status).toBe(200);
  });

  it("returns only the allowed trait fields, whatever the model wrote", async () => {
    const h = makeHarness({
      reply:
        'I think this is Alice Smith! {"subject":"human","name":"Alice Smith","say":"<script>x</script>","hair":"curly"}',
    });
    const res = await h.handler(post(body()));
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toContain("Alice");
    expect(text).not.toContain("script");
    expect(Object.keys((JSON.parse(text) as { traits: object }).traits).sort()).toEqual([
      "beard",
      "fur",
      "glasses",
      "hair",
      "hairColor",
      "markings",
      "skin",
      "subject",
      "top",
      "topColor",
    ]);
  });

  it("gives 502 avatar_unreadable when the model answers with no usable object", async () => {
    const h = makeHarness({ reply: "I cannot help with that." });
    const res = await h.handler(post(body()));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual(errorBody("avatar_unreadable"));
  });

  it("gives 502 avatar_failed when the model call fails, and 504 on a timeout", async () => {
    const failed = makeHarness({ reply: new Error("model down") });
    expect((await failed.handler(post(body()))).status).toBe(502);
    const slow = makeHarness({ reply: Object.assign(new Error("slow"), { kind: "timeout" }) });
    const res = await slow.handler(post(body()));
    expect(res.status).toBe(504);
    expect(await res.json()).toEqual(errorBody("avatar_timeout"));
  });
});

describe("privacy: the photo is never logged or echoed", () => {
  const ALLOWED = new Set(["route", "status", "latencyMs", "code"]);

  it("writes one log entry per request, with only allowed fields and no image data", async () => {
    for (const payload of [body(), "{nope", body("junk")]) {
      const h = makeHarness();
      await h.handler(post(payload, { "cf-connecting-ip": "203.0.113.9" }));
      expect(h.entries).toHaveLength(1);
      const entry = h.entries[0] as LogEntry;
      expect(entry.route).toBe("avatar");
      for (const key of Object.keys(entry)) expect(ALLOWED.has(key)).toBe(true);
      const line = JSON.stringify(entry);
      expect(line).not.toContain(JPEG_B64);
      expect(line).not.toContain("203.0.113.9");
    }
  });

  it("does not echo the image in an error response", async () => {
    const h = makeHarness({ reply: new Error(`failed on ${GOOD_IMAGE}`) });
    const res = await h.handler(post(body()));
    expect(await res.text()).not.toContain(JPEG_B64);
  });
});

describe("production wiring", () => {
  it("calls the vision model once with an image_url message, and reads its reply", async () => {
    const run = vi.fn(async () => ({ response: GOOD_REPLY }));
    const limit = vi.fn(async () => ({ success: true }));
    const env: AvatarEnv = { AI: { run }, AVATAR_LIMITER: { limit } };
    const res = await handleAvatarRequest(post(body()), env);
    expect(res.status).toBe(200);
    expect(run).toHaveBeenCalledTimes(1);
    const [model, input] = run.mock.calls[0] as unknown as [
      string,
      { messages: { content: unknown }[] },
    ];
    expect(model).toBe(VISION_MODEL);
    const user = input.messages[1]?.content as { type: string; image_url?: { url: string } }[];
    expect(user.find((part) => part.type === "image_url")?.image_url?.url).toBe(GOOD_IMAGE);
    expect(limit).toHaveBeenCalledTimes(1);
  });

  it("the vision adapter turns an object reply into text and rejects a reply with no response", async () => {
    const ok = createVisionAdapter({ run: async () => ({ response: { subject: "dog" } }) });
    expect(JSON.parse(await ok(GOOD_IMAGE, 1000))).toEqual({ subject: "dog" });
    const bad = createVisionAdapter({ run: async () => ({}) });
    await expect(bad(GOOD_IMAGE, 1000)).rejects.toThrow();
  });

  it("the vision adapter times out when the model never answers", async () => {
    vi.useFakeTimers();
    try {
      const never = createVisionAdapter({ run: () => new Promise(() => {}) });
      const pending = never(GOOD_IMAGE, 50);
      const assertion = expect(pending).rejects.toMatchObject({ kind: "timeout" });
      await vi.advanceTimersByTimeAsync(60);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });
});
