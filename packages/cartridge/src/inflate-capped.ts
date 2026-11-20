// Streaming inflate that stops at a byte cap (design C6). Pushes the input in 64-byte slices so a
// decompression bomb is cut off after about one output chunk, not after the whole expansion.
// Spec: cartridge-format, task 1.4. Requirements 3.3, 3.7.
import { Inflate } from "fflate";
import { INFLATE_SLICE_BYTES, type Result } from "./types";

export interface InflateError {
  readonly code: "too_large" | "bad_data";
}

// onChunk is for tests: it sees every output chunk, including one that is then dropped.
export function inflateCapped(
  payload: Uint8Array,
  maxBytes: number,
  onChunk?: (length: number) => void,
): Result<Uint8Array, InflateError> {
  const chunks: Uint8Array[] = [];
  let total = 0;
  let overflow = false;
  const inflate = new Inflate((chunk) => {
    onChunk?.(chunk.length);
    total += chunk.length;
    // The chunk that crosses the cap is dropped, so retained output never exceeds maxBytes.
    if (total > maxBytes) {
      overflow = true;
      return;
    }
    chunks.push(chunk);
  });
  try {
    for (let start = 0; start < payload.length; start += INFLATE_SLICE_BYTES) {
      const end = Math.min(start + INFLATE_SLICE_BYTES, payload.length);
      // fflate throws on corrupt data and on a stream cut short by the final push.
      inflate.push(payload.subarray(start, end), end === payload.length);
      if (overflow) {
        return { ok: false, error: { code: "too_large" } };
      }
    }
  } catch {
    return { ok: false, error: { code: "bad_data" } };
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return { ok: true, value: out };
}
