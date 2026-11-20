// Share_Text codec: base64url without padding (design C2). Pure, no btoa or Buffer, so it runs
// the same on every host. Spec: cartridge-format, task 1.2. Requirements 2.6, 2.11.
import type { Result } from "./types";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// Index by char code; -1 marks a character outside the alphabet.
const VALUE_OF = new Int8Array(128).fill(-1);
for (let i = 0; i < ALPHABET.length; i++) {
  VALUE_OF[ALPHABET.charCodeAt(i)] = i;
}

export function toShareText(bytes: Uint8Array): string {
  const out: string[] = [];
  let i = 0;
  for (; i + 3 <= bytes.length; i += 3) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out.push(
      ALPHABET[(n >> 18) & 63] ?? "",
      ALPHABET[(n >> 12) & 63] ?? "",
      ALPHABET[(n >> 6) & 63] ?? "",
      ALPHABET[n & 63] ?? "",
    );
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = (bytes[i] ?? 0) << 16;
    out.push(ALPHABET[(n >> 18) & 63] ?? "", ALPHABET[(n >> 12) & 63] ?? "");
  } else if (rest === 2) {
    const n = ((bytes[i] ?? 0) << 16) | ((bytes[i + 1] ?? 0) << 8);
    out.push(
      ALPHABET[(n >> 18) & 63] ?? "",
      ALPHABET[(n >> 12) & 63] ?? "",
      ALPHABET[(n >> 6) & 63] ?? "",
    );
  }
  return out.join("");
}

export function fromShareText(text: string): Result<Uint8Array, { readonly code: "bad_encoding" }> {
  // A length of 4k + 1 cannot hold whole bytes.
  if (text.length % 4 === 1) {
    return { ok: false, error: { code: "bad_encoding" } };
  }
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const value = code < 128 ? (VALUE_OF[code] ?? -1) : -1;
    if (value < 0) {
      return { ok: false, error: { code: "bad_encoding" } };
    }
    // Keep only the bits still needed: at most 13 survive a step, so 16 bits is enough.
    acc = ((acc << 6) | value) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
  }
  return { ok: true, value: Uint8Array.from(out) };
}
