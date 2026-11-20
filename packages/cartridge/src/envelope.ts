// The 5-byte header and the raw deflate payload (design C5). Internal to the package.
// Spec: cartridge-format, task 1.3. Requirements 2.1, 2.2, 2.3.
import { deflateSync } from "fflate";
import { DEFLATE_LEVEL, FORMAT_VERSION, HEADER_BYTES, MAGIC } from "./types";

// Raw deflate, never CompressionStream: its output is not the same on every browser (D-26).
export function buildEnvelope(canonical: Uint8Array): Uint8Array {
  const payload = deflateSync(canonical, { level: DEFLATE_LEVEL });
  const out = new Uint8Array(HEADER_BYTES + payload.length);
  out.set(MAGIC, 0);
  out[3] = FORMAT_VERSION;
  out[4] = 0; // flags: none defined in version 1
  out.set(payload, HEADER_BYTES);
  return out;
}
