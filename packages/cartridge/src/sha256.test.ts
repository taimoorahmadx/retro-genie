// Example tests for sha256 (design C2): NIST vectors and a loop against node:crypto.
// Spec: cartridge-format, task 1.2. Requirements 1.4, 1.7.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sha256 } from "./sha256";

const hex = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const ascii = (text: string): Uint8Array => new TextEncoder().encode(text);

describe("sha256, NIST vectors", () => {
  it("hashes the empty input", () => {
    expect(hex(sha256(new Uint8Array(0)))).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("hashes abc", () => {
    expect(hex(sha256(ascii("abc")))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("hashes the 56-byte two-block message", () => {
    expect(hex(sha256(ascii("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")))).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    );
  });

  it("hashes one million letters a", () => {
    expect(hex(sha256(new Uint8Array(1_000_000).fill(0x61)))).toBe(
      "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0",
    );
  });
});

describe("sha256, shape", () => {
  it("returns 32 bytes", () => {
    expect(sha256(ascii("abc"))).toBeInstanceOf(Uint8Array);
    expect(sha256(ascii("abc")).length).toBe(32);
  });

  it("does not change its input", () => {
    const input = Uint8Array.from({ length: 100 }, (_, i) => i);
    const copy = Uint8Array.from(input);
    sha256(input);
    expect(Array.from(input)).toEqual(Array.from(copy));
  });

  it("hashes a subarray view by its own bytes, not by the whole buffer", () => {
    const whole = Uint8Array.from({ length: 64 }, (_, i) => i);
    const view = whole.subarray(10, 40);
    expect(hex(sha256(view))).toBe(
      createHash("sha256").update(Uint8Array.from(view)).digest("hex"),
    );
  });

  it("gives the same output on repeated calls", () => {
    const input = ascii("repeat me");
    expect(hex(sha256(input))).toBe(hex(sha256(input)));
  });
});

describe("sha256, against node:crypto", () => {
  it("matches for every length from 0 to 300 (covers the 55, 56, 63, 64 byte padding edges)", () => {
    for (let length = 0; length <= 300; length++) {
      const input = Uint8Array.from({ length }, (_, i) => (i * 31 + length * 7 + 3) & 0xff);
      const expected = createHash("sha256").update(input).digest("hex");
      expect(hex(sha256(input)), `length ${length}`).toBe(expected);
    }
  });

  it("matches for all-zero and all-0xff inputs around the block edges", () => {
    for (const length of [55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129]) {
      for (const fill of [0x00, 0xff]) {
        const input = new Uint8Array(length).fill(fill);
        expect(hex(sha256(input)), `length ${length} fill ${fill}`).toBe(
          createHash("sha256").update(input).digest("hex"),
        );
      }
    }
  });
});
