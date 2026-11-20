import { afterEach, describe, expect, it, vi } from "vitest";
import { type AvatarDeps, describePhoto } from "./avatar-client";

const IMAGE = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
const reply = (status: number, json: unknown) => async () => ({ status, json: async () => json });
const deps = (post: AvatarDeps["post"], online = true): AvatarDeps => ({
  online: () => online,
  post,
  timeoutMs: 1000,
});

afterEach(() => vi.useRealTimers());

describe("describePhoto", () => {
  it("returns traits, and posts the image as JSON", async () => {
    const post = vi.fn<AvatarDeps["post"]>(
      reply(200, { traits: { subject: "cat", fur: "gray", markings: "spots" } }),
    );
    const r = await describePhoto(IMAGE, deps(post));
    expect(r).toMatchObject({
      ok: true,
      traits: { subject: "cat", fur: "gray", markings: "spots" },
    });
    expect(JSON.parse(post.mock.calls[0]?.[0] as string)).toEqual({ image: IMAGE });
  });

  it("does not trust the server: junk traits are an unclear reading", async () => {
    for (const json of [
      {},
      { traits: null },
      { traits: "cat" },
      { traits: { hair: "short" } },
      null,
    ]) {
      const r = await describePhoto(IMAGE, deps(reply(200, json)));
      expect(r.ok).toBe(false);
    }
  });

  it("clamps unknown values the server sends", async () => {
    const r = await describePhoto(
      IMAGE,
      deps(reply(200, { traits: { subject: "dragon", hair: "afro" } })),
    );
    expect(r).toMatchObject({ ok: true, traits: { subject: "other", hair: "curly" } });
  });

  it("is offline-friendly: no request, and a line that points to the manual controls", async () => {
    const post = vi.fn<AvatarDeps["post"]>(reply(200, {}));
    const r = await describePhoto(IMAGE, deps(post, false));
    expect(post).not.toHaveBeenCalled();
    expect(r).toEqual({ ok: false, say: "The genie is napping. Pick your look below!" });
  });

  it("gives a kind line for each failure status, never a code", async () => {
    const lines = new Map<number, string>();
    for (const status of [400, 413, 429, 500, 502, 504]) {
      const r = await describePhoto(IMAGE, deps(reply(status, { error: { code: "x" } })));
      expect(r.ok).toBe(false);
      if (!r.ok) {
        lines.set(status, r.say);
        expect(r.say).not.toMatch(/\d{3}|code|error/i);
      }
    }
    expect(lines.get(429)).toContain("breather");
    expect(lines.get(413)).toContain("too big");
  });

  it("treats a network failure as an unclear reading", async () => {
    const r = await describePhoto(
      IMAGE,
      deps(async () => {
        throw new Error("offline");
      }),
    );
    expect(r).toEqual({
      ok: false,
      say: "The spirits couldn't see you clearly. Pick your look below!",
    });
  });

  it("times out even when post ignores the abort signal", async () => {
    vi.useFakeTimers();
    const pending = describePhoto(
      IMAGE,
      deps(() => new Promise(() => {})),
    );
    await vi.advanceTimersByTimeAsync(1100);
    expect((await pending).ok).toBe(false);
  });
});
