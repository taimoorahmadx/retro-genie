import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { parseCartParams } from "./cart-params";

describe("parseCartParams", () => {
  it("returns null when cart param is absent", () => {
    expect(parseCartParams("")).toBeNull();
    expect(parseCartParams("?seed=42")).toBeNull();
  });

  it("parses valid kebab-case slug and defaults seed to 1", () => {
    expect(parseCartParams("?cart=hello-ghost")).toEqual({
      ok: true,
      slug: "hello-ghost",
      seed: 1,
    });
    expect(parseCartParams(`?cart=${"a".repeat(SCHEMA_LIMITS.idLengthMax)}`)).toEqual({
      ok: true,
      slug: "a".repeat(SCHEMA_LIMITS.idLengthMax),
      seed: 1,
    });
  });

  it("accepts non-negative integer seeds up to 4294967295", () => {
    expect(parseCartParams("?cart=hello-ghost&seed=0")).toEqual({
      ok: true,
      slug: "hello-ghost",
      seed: 0,
    });
    expect(parseCartParams("?cart=hello-ghost&seed=4294967295")).toEqual({
      ok: true,
      slug: "hello-ghost",
      seed: 4_294_967_295,
    });
  });

  it("returns an error value and never throws on invalid slugs or seeds", () => {
    const badInputs = [
      "?cart=",
      "?cart=HelloGhost",
      "?cart=hello_ghost",
      "?cart=-leading",
      "?cart=trailing-",
      "?cart=double--dash",
      `?cart=${"a".repeat(SCHEMA_LIMITS.idLengthMax + 1)}`,
      "?cart=hello-ghost&seed=",
      "?cart=hello-ghost&seed=-1",
      "?cart=hello-ghost&seed=1.5",
      "?cart=hello-ghost&seed=abc",
      "?cart=hello-ghost&seed=4294967296",
      "?cart=hello-ghost&seed=01",
    ];
    for (const search of badInputs) {
      const result = parseCartParams(search);
      expect(result, `Expected error for ${search}`).not.toBeNull();
      expect(result?.ok, `Expected ok:false for ${search}`).toBe(false);
    }
  });
});
