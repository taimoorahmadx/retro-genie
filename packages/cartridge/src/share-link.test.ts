// Tests for the share-link helpers (design C7).
// Spec: cartridge-format, task 1.4. Requirements 5.1, 5.2, 5.5, 5.6.
import { describe, expect, it } from "vitest";
import {
  buildFragmentLink,
  FRAGMENT_LINK_MAX_CHARS,
  parseFragmentHash,
  QR_MAX_LINK_CHARS,
  shareDecision,
} from "./share-link";
import { SHARE_TEXT_MAX_CHARS } from "./types";

const BASE = "https://example.com/";
const PREFIX = "#c=";

// Share_Text of the length that makes the whole link exactly `linkLength` characters long.
function textForLink(base: string, linkLength: number): string {
  return "A".repeat(linkLength - base.length - PREFIX.length);
}

describe("link constants", () => {
  it("pins the caps from D-27 and D-90", () => {
    expect(FRAGMENT_LINK_MAX_CHARS).toBe(8_000);
    expect(QR_MAX_LINK_CHARS).toBe(1_800);
  });

  it("keeps the link cap below the longest legal Share_Text", () => {
    expect(SHARE_TEXT_MAX_CHARS).toBe(87_382);
    expect(FRAGMENT_LINK_MAX_CHARS).toBeLessThan(SHARE_TEXT_MAX_CHARS);
    expect(QR_MAX_LINK_CHARS).toBeLessThan(FRAGMENT_LINK_MAX_CHARS);
  });
});

describe("buildFragmentLink", () => {
  it("appends #c= and the Share_Text to a base without a fragment", () => {
    expect(buildFragmentLink("https://example.com/play", "abc")).toBe(
      "https://example.com/play#c=abc",
    );
    expect(buildFragmentLink("https://example.com", "abc")).toBe("https://example.com#c=abc");
    expect(buildFragmentLink("https://example.com/play?x=1&y=2", "abc")).toBe(
      "https://example.com/play?x=1&y=2#c=abc",
    );
  });

  it("replaces an existing fragment", () => {
    expect(buildFragmentLink("https://example.com/play#old", "abc")).toBe(
      "https://example.com/play#c=abc",
    );
    expect(buildFragmentLink("https://example.com/play#c=zzz", "abc")).toBe(
      "https://example.com/play#c=abc",
    );
  });

  it("cuts the base at its first #, so a second # goes too", () => {
    expect(buildFragmentLink("https://example.com/#a#b", "abc")).toBe("https://example.com/#c=abc");
  });

  it("handles an empty fragment marker and an empty Share_Text", () => {
    expect(buildFragmentLink("https://example.com/#", "abc")).toBe("https://example.com/#c=abc");
    expect(buildFragmentLink("https://example.com/", "")).toBe("https://example.com/#c=");
  });

  it("keeps the Share_Text byte for byte", () => {
    const text = "Aa0-_Zz9";
    expect(buildFragmentLink(BASE, text).endsWith(`#c=${text}`)).toBe(true);
  });

  it("round-trips through a URL: parseFragmentHash of the link's hash gives the Share_Text back", () => {
    const text = "UkdDAQB42u3-_x";
    const link = buildFragmentLink("https://example.com/play?x=1#old", text);
    expect(parseFragmentHash(new URL(link).hash)).toBe(text);
  });
});

describe("parseFragmentHash", () => {
  it("returns the text after #c=", () => {
    expect(parseFragmentHash("#c=abc")).toBe("abc");
    expect(parseFragmentHash("#c=Aa0-_")).toBe("Aa0-_");
  });

  it("returns the empty string for #c= with nothing after it", () => {
    expect(parseFragmentHash("#c=")).toBe("");
  });

  it("returns everything after #c=, even characters that a later guard will reject", () => {
    expect(parseFragmentHash("#c=a=b")).toBe("a=b");
    expect(parseFragmentHash("#c=abc#d")).toBe("abc#d");
    expect(parseFragmentHash("#c=a b")).toBe("a b");
  });

  it("returns null for any hash that does not start with #c=", () => {
    for (const hash of [
      "",
      "#",
      "c=abc",
      "#x=abc",
      "#C=abc",
      " #c=abc",
      "#/c=abc",
      "#c",
      "#cc=abc",
      "#share=abc",
      "?c=abc",
      "abc",
    ]) {
      expect(parseFragmentHash(hash)).toBeNull();
    }
  });
});

describe("shareDecision: the Share_Text cap", () => {
  it("gives a link for a Share_Text of 8,000 characters", () => {
    const text = "A".repeat(8_000);
    const decision = shareDecision(text, BASE);
    expect(decision.link).toBe(buildFragmentLink(BASE, text));
    expect(decision.reason).not.toBe("too_big");
  });

  it("gives too_big, with no link and no QR, for 8,001 characters", () => {
    expect(shareDecision("A".repeat(8_001), BASE)).toEqual({
      link: null,
      qr: false,
      reason: "too_big",
    });
  });

  it("counts only the Share_Text for the 8,000 cap, not the base", () => {
    const longBase = `https://example.com/${"p".repeat(500)}`;
    const decision = shareDecision("A".repeat(8_000), longBase);
    expect(decision.link).toBe(buildFragmentLink(longBase, "A".repeat(8_000)));
  });

  it("gives too_big for the longest legal Share_Text", () => {
    expect(shareDecision("A".repeat(SHARE_TEXT_MAX_CHARS), BASE).reason).toBe("too_big");
  });

  it("gives a link and a QR for a short Share_Text", () => {
    expect(shareDecision("abc", BASE)).toEqual({
      link: "https://example.com/#c=abc",
      qr: true,
      reason: null,
    });
  });

  it("gives a link and a QR for an empty Share_Text", () => {
    expect(shareDecision("", BASE)).toEqual({ link: `${BASE}#c=`, qr: true, reason: null });
  });
});

describe("shareDecision: the QR cap on the whole link", () => {
  it("gives a QR for a link of exactly 1,800 characters", () => {
    const text = textForLink(BASE, 1_800);
    const decision = shareDecision(text, BASE);
    expect(decision.link?.length).toBe(1_800);
    expect(decision).toEqual({ link: buildFragmentLink(BASE, text), qr: true, reason: null });
  });

  it("gives the link but no QR for a link of 1,801 characters", () => {
    const text = textForLink(BASE, 1_801);
    const decision = shareDecision(text, BASE);
    expect(decision.link?.length).toBe(1_801);
    expect(decision).toEqual({
      link: buildFragmentLink(BASE, text),
      qr: false,
      reason: "qr_too_long",
    });
  });

  it("gives the link but no QR at 8,000 Share_Text characters", () => {
    const text = "A".repeat(8_000);
    expect(shareDecision(text, BASE)).toEqual({
      link: buildFragmentLink(BASE, text),
      qr: false,
      reason: "qr_too_long",
    });
  });

  it("measures the link built from the base without its old fragment", () => {
    const base = "https://example.com/#a-very-long-old-fragment-that-is-cut-away";
    const text = textForLink("https://example.com/", 1_800);
    expect(shareDecision(text, base).qr).toBe(true);
    expect(shareDecision(`${text}A`, base).qr).toBe(false);
  });

  it("moves the QR boundary with the length of the base", () => {
    const longBase = `https://example.com/${"p".repeat(30)}`;
    expect(shareDecision(textForLink(longBase, 1_800), longBase).qr).toBe(true);
    expect(shareDecision(textForLink(longBase, 1_801), longBase).qr).toBe(false);
  });
});

describe("shareDecision: a base that is not printable ASCII", () => {
  it("gives the link but no QR for a non-ASCII base, even for a short Share_Text", () => {
    for (const base of ["https://exämple.com/", "https://例え.jp/", "https://example.com/é"]) {
      const decision = shareDecision("abc", base);
      expect(decision).toEqual({
        link: buildFragmentLink(base, "abc"),
        qr: false,
        reason: "qr_too_long",
      });
    }
  });

  it("gives no QR for a control character in the base", () => {
    expect(shareDecision("abc", "https://example.com/\t").qr).toBe(false);
    expect(shareDecision("abc", "https://example.com/\u007f").qr).toBe(false);
  });

  it("still gives too_big before it looks at the base", () => {
    expect(shareDecision("A".repeat(8_001), "https://exämple.com/")).toEqual({
      link: null,
      qr: false,
      reason: "too_big",
    });
  });

  it("gives a QR for a base of plain printable ASCII with a query and a port", () => {
    expect(shareDecision("abc", "http://localhost:5173/play?a=1&b=2").qr).toBe(true);
  });
});
