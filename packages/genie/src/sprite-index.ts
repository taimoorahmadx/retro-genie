import { z } from "zod";
import type { LibrarySprite } from "./asset-library";

// The sprite index (D-111, phase 3): one embedding per library sprite, made offline by
// tools/embed-library and shipped as sprite-index.json. At run time the wish nouns are embedded by
// the same model, and the nearest sprite wins. A vector from another model means nothing next to
// this one, so the file records its model and decodeSpriteIndex refuses a mismatch.

export interface SpriteIndexEntry {
  readonly id: string;
  // Base64 of one signed byte per dimension: the unit vector times 127, rounded.
  readonly vector: string;
}

export interface SpriteIndex {
  readonly model: string;
  readonly dims: number;
  readonly entries: readonly SpriteIndexEntry[];
}

// The lowest cosine at which a noun takes a sprite it did not match by name. Tuned by hand, from
// real scores printed by the embed tool and tried on odd nouns (see the phase 3 notes).
export const ART_MATCH_MIN = 0.62;

const INT8_SCALE = 127;

const indexSchema = z.object({
  model: z.string(),
  dims: z.number().int().positive(),
  entries: z.array(z.object({ id: z.string(), vector: z.string() })),
});

// The text that stands for a sprite. The tool embeds it, so a change here means a new index.
export function spriteEmbedText(sprite: Pick<LibrarySprite, "label" | "tags">): string {
  return `${sprite.label}. ${sprite.tags.join(", ")}`;
}

// A unit vector, as the index stores it.
export function encodeVector(values: readonly number[]): string {
  let binary = "";
  for (const value of values) {
    const byte = Math.max(-INT8_SCALE, Math.min(INT8_SCALE, Math.round(value * INT8_SCALE)));
    binary += String.fromCharCode(byte & 0xff);
  }
  return btoa(binary);
}

function decodeVector(text: string, dims: number): Float32Array | null {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    return null;
  }
  if (binary.length !== dims) return null;
  const out = new Float32Array(dims);
  for (let i = 0; i < dims; i += 1) {
    const byte = binary.charCodeAt(i);
    out[i] = (byte > 127 ? byte - 256 : byte) / INT8_SCALE;
  }
  return out;
}

// Null on a bad shape, a model other than `expectedModel`, or any vector of the wrong length.
export function decodeSpriteIndex(
  raw: unknown,
  expectedModel: string,
): ReadonlyMap<string, Float32Array> | null {
  const parsed = indexSchema.safeParse(raw);
  if (!parsed.success) return null;
  const { model, dims, entries } = parsed.data;
  if (model !== expectedModel) return null;
  const vectors = new Map<string, Float32Array>();
  for (const entry of entries) {
    const vector = decodeVector(entry.vector, dims);
    if (vector === null) return null;
    vectors.set(entry.id, vector);
  }
  return vectors;
}

// The cosine of two vectors. Neither has to be exactly unit length: the stored one has been
// rounded to a byte a dimension. 0 when the lengths differ or either vector is empty.
export function cosine(a: Float32Array, b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
}
