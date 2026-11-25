import { describe, expect, it } from "vitest";
import {
  ART_MATCH_MIN,
  cosine,
  decodeSpriteIndex,
  encodeVector,
  spriteEmbedText,
} from "./sprite-index";
import { realLibrary } from "./test-helpers/genre-kit";

// D-111, phase 3: the sprite index the embed tool writes and the route reads.
const unit = (values: number[]): number[] => {
  const length = Math.hypot(...values);
  return values.map((value) => value / length);
};
const index = (model: string, vectors: Record<string, number[]>) => ({
  model,
  dims: 3,
  entries: Object.entries(vectors).map(([id, vector]) => ({ id, vector: encodeVector(vector) })),
});

describe("sprite index", () => {
  it("round trips unit vectors to within one step of a byte", () => {
    const frog = unit([0.6, -0.3, 0.74]);
    const decoded = decodeSpriteIndex(index("m1", { "hero.frog": frog }), "m1");
    const vector = decoded?.get("hero.frog");
    expect(vector).toBeDefined();
    for (const [i, value] of frog.entries()) expect(vector?.[i]).toBeCloseTo(value, 2);
    expect(cosine(vector as Float32Array, frog)).toBeGreaterThan(0.999);
  });
  it("keeps the order and ids of the entries", () => {
    const decoded = decodeSpriteIndex(index("m1", { b: [1, 0, 0], a: [0, 1, 0] }), "m1");
    expect([...(decoded?.keys() ?? [])]).toEqual(["b", "a"]);
  });
  it("returns null when the model is not the expected one", () => {
    expect(decodeSpriteIndex(index("m1", { a: [1, 0, 0] }), "m2")).toBeNull();
  });
  it("returns null on a bad shape or a vector of the wrong length", () => {
    expect(decodeSpriteIndex(null, "m1")).toBeNull();
    expect(decodeSpriteIndex({ model: "m1", dims: 3 }, "m1")).toBeNull();
    expect(decodeSpriteIndex({ model: "m1", dims: 0, entries: [] }, "m1")).toBeNull();
    expect(
      decodeSpriteIndex(
        { model: "m1", dims: 4, entries: [{ id: "a", vector: encodeVector([1, 0, 0]) }] },
        "m1",
      ),
    ).toBeNull();
    expect(
      decodeSpriteIndex({ model: "m1", dims: 3, entries: [{ id: "a", vector: "%%%" }] }, "m1"),
    ).toBeNull();
  });
  it("accepts the empty placeholder only as a mismatch", () => {
    expect(
      decodeSpriteIndex({ model: "", dims: 1, entries: [] }, "gemini-embedding-001"),
    ).toBeNull();
  });
});

describe("cosine", () => {
  it("is 1 for the same direction, 0 for a right angle and -1 for the opposite", () => {
    const a = decodeSpriteIndex(index("m", { a: [1, 0, 0] }), "m")?.get("a") as Float32Array;
    expect(cosine(a, [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosine(a, [0, 1, 0])).toBeCloseTo(0, 5);
    expect(cosine(a, [-1, 0, 0])).toBeCloseTo(-1, 5);
  });
  it("is 0 for a length mismatch or a zero vector", () => {
    const a = new Float32Array([1, 0]);
    expect(cosine(a, [1, 0, 0])).toBe(0);
    expect(cosine(new Float32Array([0, 0]), [1, 0])).toBe(0);
  });
});

describe("spriteEmbedText and the threshold", () => {
  it("joins the label and the tags the way the tool embeds them", () => {
    const sprite = realLibrary().sprites.get("hero.frog_prince");
    expect(sprite).toBeDefined();
    expect(spriteEmbedText({ label: "frog", tags: ["toad", "green"] })).toBe("frog. toad, green");
  });
  it("keeps the match threshold between 0 and 1", () => {
    expect(ART_MATCH_MIN).toBeGreaterThan(0);
    expect(ART_MATCH_MIN).toBeLessThan(1);
  });
});
