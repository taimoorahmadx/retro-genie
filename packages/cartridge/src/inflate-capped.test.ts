// Tests for inflateCapped (design C6): a streaming inflate that stops at a byte cap.
// Spec: cartridge-format, task 1.4. Requirements 3.3, 3.7.
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { deflateSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inflateCapped } from "./inflate-capped";
import { DEFLATE_LEVEL, INFLATE_SLICE_BYTES } from "./types";

const MAX = SCHEMA_LIMITS.cartridgeDecompressedMax;
// One 64-byte input slice expands to at most 1,032 times its size (the deflate ratio limit).
const ONE_CHUNK_BOUND = 1032 * INFLATE_SLICE_BYTES;
const BOMB_BYTES = 4_000_000;

// Deterministic, compressible but not trivial: letters from a linear congruential generator.
function sample(length: number): Uint8Array {
  let state = 12_345;
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    out[i] = 97 + ((state >>> 16) % 26);
  }
  return out;
}

function pack(data: Uint8Array): Uint8Array {
  return deflateSync(data, { level: DEFLATE_LEVEL });
}

function sliceCount(payload: Uint8Array): number {
  return Math.ceil(payload.length / INFLATE_SLICE_BYTES);
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

describe("inflateCapped: valid streams", () => {
  it("returns the original bytes for a stream that spans many output chunks", () => {
    const data = sample(300_000);
    const result = inflateCapped(pack(data), MAX);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual(data);
    }
  });

  it("reports chunk lengths through onChunk that add up to the output length", () => {
    const data = sample(200_000);
    const lengths: number[] = [];
    const result = inflateCapped(pack(data), MAX, (length) => {
      lengths.push(length);
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.length).toBe(data.length);
    }
    expect(lengths.length).toBeGreaterThan(0);
    expect(sum(lengths)).toBe(data.length);
  });

  it("works when onChunk is omitted", () => {
    const data = sample(1_000);
    const result = inflateCapped(pack(data), MAX);
    expect(result).toEqual({ ok: true, value: data });
  });

  it("accepts output of exactly maxBytes and rejects one byte more", () => {
    const data = sample(70_000);
    const payload = pack(data);
    const exact = inflateCapped(payload, data.length);
    expect(exact.ok).toBe(true);
    if (exact.ok) {
      expect(exact.value.length).toBe(data.length);
    }
    const over = inflateCapped(payload, data.length - 1);
    expect(over.ok).toBe(false);
    if (!over.ok) {
      expect(over.error.code).toBe("too_large");
    }
  });

  it("does not change the payload it reads", () => {
    const payload = pack(sample(50_000));
    const before = Uint8Array.from(payload);
    inflateCapped(payload, MAX);
    expect(payload).toEqual(before);
  });

  it("works on a payload that is a view into a larger buffer", () => {
    const data = sample(5_000);
    const payload = pack(data);
    const holder = new Uint8Array(payload.length + 10);
    holder.set(payload, 5);
    const result = inflateCapped(holder.subarray(5, 5 + payload.length), MAX);
    expect(result).toEqual({ ok: true, value: data });
  });
});

describe("inflateCapped: a decompression bomb", () => {
  const bomb = pack(new Uint8Array(BOMB_BYTES));

  it("is small on the wire, so the test really is a bomb", () => {
    expect(bomb.length).toBeLessThan(65_536);
    expect(sliceCount(bomb)).toBeGreaterThan(20);
  });

  it("returns too_large and keeps output within the cap while the spied total stays bounded", () => {
    const lengths: number[] = [];
    const result = inflateCapped(bomb, MAX, (length) => {
      lengths.push(length);
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("too_large");
    }
    // The cap was crossed, so inflation really did run into it ...
    expect(sum(lengths)).toBeGreaterThan(MAX);
    // ... and stopped within one chunk of the cap, never near the 4,000,000 bytes.
    expect(sum(lengths)).toBeLessThanOrEqual(MAX + ONE_CHUNK_BOUND);
    for (const length of lengths) {
      expect(length).toBeLessThanOrEqual(ONE_CHUNK_BOUND);
    }
  });

  it("holds no output after too_large", () => {
    const result = inflateCapped(bomb, MAX);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect("value" in result).toBe(false);
    }
  });

  it("retains at most maxBytes when the output just fits", () => {
    const lengths: number[] = [];
    const result = inflateCapped(pack(new Uint8Array(MAX)), MAX, (length) => {
      lengths.push(length);
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.length).toBe(MAX);
    }
    expect(sum(lengths)).toBe(MAX);
  });

  it("returns too_large for output one byte over the cap", () => {
    const result = inflateCapped(pack(new Uint8Array(MAX + 1)), MAX);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("too_large");
    }
  });

  it("honors a small maxBytes passed by the caller", () => {
    const lengths: number[] = [];
    const result = inflateCapped(bomb, 1_000, (length) => {
      lengths.push(length);
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("too_large");
    }
    expect(sum(lengths)).toBeLessThanOrEqual(1_000 + ONE_CHUNK_BOUND);
  });
});

describe("inflateCapped: stops reading input after the cap", () => {
  afterEach(() => {
    vi.doUnmock("fflate");
    vi.resetModules();
  });

  it("pushes fewer slices than the payload holds, each at most INFLATE_SLICE_BYTES long", async () => {
    const pushed: number[] = [];
    vi.resetModules();
    vi.doMock("fflate", async () => {
      const actual = await vi.importActual<typeof import("fflate")>("fflate");
      class CountingInflate extends actual.Inflate {
        override push(chunk: Uint8Array, final?: boolean): void {
          pushed.push(chunk.length);
          super.push(chunk, final);
        }
      }
      return { ...actual, Inflate: CountingInflate };
    });
    const fresh = await import("./inflate-capped");
    const bomb = pack(new Uint8Array(BOMB_BYTES));
    const result = fresh.inflateCapped(bomb, MAX);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("too_large");
    }
    expect(pushed.length).toBeGreaterThan(0);
    expect(pushed.length).toBeLessThan(sliceCount(bomb));
    for (const length of pushed) {
      expect(length).toBeLessThanOrEqual(INFLATE_SLICE_BYTES);
    }
  });

  it("pushes every slice of a payload that fits, the last one as the final push", async () => {
    const pushed: { length: number; final: boolean | undefined }[] = [];
    vi.resetModules();
    vi.doMock("fflate", async () => {
      const actual = await vi.importActual<typeof import("fflate")>("fflate");
      class CountingInflate extends actual.Inflate {
        override push(chunk: Uint8Array, final?: boolean): void {
          pushed.push({ length: chunk.length, final });
          super.push(chunk, final);
        }
      }
      return { ...actual, Inflate: CountingInflate };
    });
    const fresh = await import("./inflate-capped");
    const payload = pack(sample(20_000));
    const result = fresh.inflateCapped(payload, MAX);
    expect(result.ok).toBe(true);
    expect(pushed.length).toBe(sliceCount(payload));
    expect(pushed.reduce((total, push) => total + push.length, 0)).toBe(payload.length);
    expect(pushed.at(-1)?.final).toBe(true);
  });
});

describe("inflateCapped: bad streams", () => {
  it("returns bad_data for a corrupt stream (reserved block type)", () => {
    const result = inflateCapped(new Uint8Array(100).fill(0xff), MAX);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("bad_data");
    }
  });

  it("returns bad_data for a stream cut in half", () => {
    const payload = pack(sample(10_000));
    const result = inflateCapped(payload.subarray(0, Math.floor(payload.length / 2)), MAX);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("bad_data");
    }
  });

  it("returns bad_data for a stream whose last bytes are missing", () => {
    const payload = pack(sample(10_000));
    const result = inflateCapped(payload.subarray(0, payload.length - 8), MAX);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("bad_data");
    }
  });

  it("does not throw for any short garbage payload", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const payload = sample(seed * 3);
      expect(() => inflateCapped(payload, MAX)).not.toThrow();
      const result = inflateCapped(payload, MAX);
      if (!result.ok) {
        expect(["bad_data", "too_large"]).toContain(result.error.code);
      }
    }
  });

  it("accepts and ignores a few bytes after the end of the stream", () => {
    const data = sample(10_000);
    const payload = pack(data);
    const padded = new Uint8Array(payload.length + 5);
    padded.set(payload, 0);
    padded.set([1, 2, 3, 4, 5], payload.length);
    expect(inflateCapped(padded, MAX)).toEqual({ ok: true, value: data });
  });

  it("accepts and ignores more than one slice of bytes after the end of the stream", () => {
    const data = sample(10_000);
    const payload = pack(data);
    const padded = new Uint8Array(payload.length + 300);
    padded.set(payload, 0);
    padded.set(sample(300), payload.length);
    expect(inflateCapped(padded, MAX)).toEqual({ ok: true, value: data });
  });
});
