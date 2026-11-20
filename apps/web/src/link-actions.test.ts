// Tests for the copy and share helpers (design C10). Every effect is injected, no DOM.
// Spec: cartridge-format, task 1.7. Requirements 5.3, 5.4, 5.7, 5.10.
import { describe, expect, it, vi } from "vitest";
import { COPY_CONFIRM_MS, type CopyEnv, copyLink, shareLink } from "./link-actions";

const LINK = "https://example.com/#c=abc";
const DATA = { title: "Cart", url: LINK };

// A stand-in for the browser's AbortError, so the test needs no DOM types.
class DOMExceptionLike extends Error {
  constructor(name: string) {
    super("share cancelled");
    this.name = name;
  }
}

describe("COPY_CONFIRM_MS", () => {
  it("is 3 seconds (R5.3)", () => {
    expect(COPY_CONFIRM_MS).toBe(3_000);
  });
});

describe("copyLink", () => {
  it("copies with the Clipboard API and skips the fallback", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    const selectAndCopy = vi.fn(() => true);
    const env: CopyEnv = { writeText, selectAndCopy };
    await expect(copyLink(LINK, env)).resolves.toBe("copied");
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(selectAndCopy).not.toHaveBeenCalled();
  });

  it("falls back to select-and-copy when the clipboard rejects", async () => {
    const writeText = vi.fn(() => Promise.reject(new Error("denied")));
    const selectAndCopy = vi.fn(() => true);
    await expect(copyLink(LINK, { writeText, selectAndCopy })).resolves.toBe("copied");
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(selectAndCopy).toHaveBeenCalledTimes(1);
  });

  it("falls back when writeText throws before it returns a promise", async () => {
    const writeText = vi.fn((): Promise<void> => {
      throw new Error("not allowed");
    });
    const selectAndCopy = vi.fn(() => true);
    await expect(copyLink(LINK, { writeText, selectAndCopy })).resolves.toBe("copied");
    expect(selectAndCopy).toHaveBeenCalledTimes(1);
  });

  it("uses the fallback when writeText is null", async () => {
    const selectAndCopy = vi.fn(() => true);
    await expect(copyLink(LINK, { writeText: null, selectAndCopy })).resolves.toBe("copied");
    expect(selectAndCopy).toHaveBeenCalledTimes(1);
  });

  it("fails when the clipboard rejects and the fallback returns false (R5.10)", async () => {
    const writeText = vi.fn(() => Promise.reject(new Error("denied")));
    const selectAndCopy = vi.fn(() => false);
    await expect(copyLink(LINK, { writeText, selectAndCopy })).resolves.toBe("failed");
    expect(selectAndCopy).toHaveBeenCalledTimes(1);
  });

  it("fails when the clipboard rejects and the fallback throws", async () => {
    const writeText = vi.fn(() => Promise.reject(new Error("denied")));
    const selectAndCopy = vi.fn((): boolean => {
      throw new Error("no execCommand");
    });
    await expect(copyLink(LINK, { writeText, selectAndCopy })).resolves.toBe("failed");
  });

  it("fails when writeText is null and the fallback returns false", async () => {
    await expect(copyLink(LINK, { writeText: null, selectAndCopy: () => false })).resolves.toBe(
      "failed",
    );
  });

  it("fails when writeText is null and the fallback throws", async () => {
    const selectAndCopy = (): boolean => {
      throw new Error("no execCommand");
    };
    await expect(copyLink(LINK, { writeText: null, selectAndCopy })).resolves.toBe("failed");
  });
});

describe("shareLink", () => {
  it("passes the title and link to the share function", async () => {
    const share = vi.fn(() => Promise.resolve());
    await expect(shareLink(share, DATA)).resolves.toBeUndefined();
    expect(share).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledWith(DATA);
  });

  it("does nothing when sharing is missing (R5.7)", async () => {
    await expect(shareLink(null, DATA)).resolves.toBeUndefined();
  });

  it("swallows a rejected or cancelled share (R5.4)", async () => {
    const share = vi.fn(() => Promise.reject(new DOMExceptionLike("AbortError")));
    await expect(shareLink(share, DATA)).resolves.toBeUndefined();
    expect(share).toHaveBeenCalledTimes(1);
  });

  it("swallows a share that throws before it returns a promise", async () => {
    const share = vi.fn((): Promise<void> => {
      throw new Error("not allowed");
    });
    await expect(shareLink(share, DATA)).resolves.toBeUndefined();
  });
});
