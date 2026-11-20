// Example tests for toShareText and fromShareText (design C2).
// Spec: cartridge-format, task 1.2. Requirements 2.6, 2.11.
import { describe, expect, it } from "vitest";
import { fromShareText, toShareText } from "./base64url";

const ascii = (text: string): Uint8Array => new TextEncoder().encode(text);

const BAD_ENCODING = { ok: false, error: { code: "bad_encoding" } };

describe("toShareText", () => {
  it("writes the empty byte array as the empty string", () => {
    expect(toShareText(new Uint8Array(0))).toBe("");
  });

  it.each([
    ["f", "Zg"],
    ["fo", "Zm8"],
    ["foo", "Zm9v"],
    ["foob", "Zm9vYg"],
    ["fooba", "Zm9vYmE"],
    ["foobar", "Zm9vYmFy"],
  ])("writes the RFC 4648 vector %s as %s, with no padding", (plain, expected) => {
    expect(toShareText(ascii(plain))).toBe(expected);
  });

  it("uses - and _ in place of + and /", () => {
    expect(toShareText(Uint8Array.of(0xfb, 0xff, 0xfe))).toBe("-__-");
    expect(toShareText(Uint8Array.of(0xfb, 0xff))).toBe("-_8");
    expect(toShareText(Uint8Array.of(0xff))).toBe("_w");
  });

  it("never writes =, +, /, a space, or a line break", () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    for (let length = 0; length <= 256; length++) {
      expect(toShareText(all.subarray(0, length))).toMatch(/^[A-Za-z0-9_-]*$/);
    }
  });

  it("writes 4 characters for every 3 bytes, rounded up without padding", () => {
    for (let length = 0; length <= 30; length++) {
      expect(toShareText(new Uint8Array(length)).length).toBe(Math.ceil((length * 4) / 3));
    }
  });
});

describe("fromShareText", () => {
  it("reads the empty string as zero bytes", () => {
    const result = fromShareText("");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.length).toBe(0);
    }
  });

  it.each([
    ["Zg", "f"],
    ["Zm8", "fo"],
    ["Zm9v", "foo"],
    ["Zm9vYg", "foob"],
    ["Zm9vYmE", "fooba"],
    ["Zm9vYmFy", "foobar"],
  ])("reads %s as %s", (text, plain) => {
    const result = fromShareText(text);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Array.from(result.value)).toEqual(Array.from(ascii(plain)));
    }
  });

  it("reads the whole alphabet: A-Z, a-z, 0-9, - and _", () => {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const result = fromShareText(alphabet);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.length).toBe(48);
      expect(toShareText(result.value)).toBe(alphabet);
    }
  });

  it("reads - and _ as the last two alphabet values", () => {
    const result = fromShareText("-__-");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Array.from(result.value)).toEqual([0xfb, 0xff, 0xfe]);
    }
  });

  it("round-trips every byte value and every length from 0 to 20", () => {
    for (let length = 0; length <= 20; length++) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 37 + length * 11) & 0xff);
      const back = fromShareText(toShareText(bytes));
      expect(back.ok).toBe(true);
      if (back.ok) {
        expect(Array.from(back.value)).toEqual(Array.from(bytes));
      }
    }
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    const back = fromShareText(toShareText(all));
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(Array.from(back.value)).toEqual(Array.from(all));
    }
  });

  it.each([
    ["padding", "Zg=="],
    ["a single padding character", "Zm8="],
    ["a plus sign", "Zm9v+A"],
    ["a slash", "Zm9v/A"],
    ["a space", "Zm9v Zm9v"],
    ["a trailing space", "Zm9v "],
    ["a leading space", " Zm9v"],
    ["a line feed", "Zm9v\nZm9v"],
    ["a trailing line break", "Zm9v\r\n"],
    ["a tab", "Zm9v\tZm9v"],
    ["a non-ASCII letter", "Zm9é"],
    ["an emoji", "Zm9\u{1f600}"],
    ["a null character", "Zm9v\u0000"],
  ])("rejects %s with bad_encoding", (_label, text) => {
    expect(fromShareText(text)).toEqual(BAD_ENCODING);
  });

  it.each([
    ["1", "A"],
    ["5", "AAAAA"],
    ["9", "AAAAAAAAA"],
    ["13", "Zm9vYmFyZm9vY"],
  ])("rejects a length of %s (length modulo 4 is 1) with bad_encoding", (_length, text) => {
    expect(text.length % 4).toBe(1);
    expect(fromShareText(text)).toEqual(BAD_ENCODING);
  });

  it("accepts lengths with modulo 0, 2, and 3", () => {
    expect(fromShareText("AAAA").ok).toBe(true);
    expect(fromShareText("AAAAAA").ok).toBe(true);
    expect(fromShareText("AAAAAAA").ok).toBe(true);
  });

  it("does not throw for hostile strings", () => {
    const hostile = ["\u0000", "\ud800", "=", "====", "\uffff".repeat(1000), "A".repeat(100_001)];
    for (const text of hostile) {
      expect(() => fromShareText(text)).not.toThrow();
    }
  });
});
