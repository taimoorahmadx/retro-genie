import { toSimMask } from "@retrogenie/console";
import fc from "fast-check";

const DEFAULT_MAX_LOG_FRAMES = 600;
const LCG_MULTIPLIER = 1664525;
const LCG_INCREMENT = 1013904223;

/** Generates `Uint8Array` input logs of length 0..`maxFrames` with Start always cleared. */
export function arbInputLog(maxFrames = DEFAULT_MAX_LOG_FRAMES): fc.Arbitrary<Uint8Array> {
  return fc.uint8Array({ minLength: 0, maxLength: maxFrames }).map((raw) => {
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      out[i] = toSimMask(raw[i] ?? 0);
    }
    return out;
  });
}

/** Deterministic linear-congruential input log with Start cleared (`tests/health-kit.ts` LCG). */
export function lcgLog(frames: number, seed = 12345): Uint8Array {
  const count = Math.max(0, frames | 0);
  const log = new Uint8Array(count);
  let state = seed >>> 0;
  for (let i = 0; i < count; i++) {
    state = (Math.imul(state, LCG_MULTIPLIER) + LCG_INCREMENT) >>> 0;
    log[i] = toSimMask(state >>> 24);
  }
  return log;
}
