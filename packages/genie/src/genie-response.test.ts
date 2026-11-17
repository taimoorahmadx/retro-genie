import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { GenieHttpResponse, GenieRequest, GenieResponse } from "./genie-response";

const WISH_MAX = 280;

const validOps = {
  level: 1,
  ops: [{ type: "set", path: "/title", value: "Boo" }],
  say: "Done!",
  refusal: null,
};

const validRefusal = {
  level: 1,
  ops: [],
  say: "",
  refusal: { reason: "I cannot make that", offer: "How about a ghost chase?" },
};

describe("GenieResponse", () => {
  it("accepts a valid ops reply", () => {
    expect(GenieResponse.safeParse(validOps).success).toBe(true);
  });

  it("accepts a valid refusal", () => {
    expect(GenieResponse.safeParse(validRefusal).success).toBe(true);
  });

  it("accepts every level from 1 to 3", () => {
    for (const level of [1, 2, 3]) {
      expect(GenieResponse.safeParse({ ...validOps, level }).success).toBe(true);
    }
  });

  it("accepts an empty say", () => {
    expect(GenieResponse.safeParse({ ...validOps, say: "" }).success).toBe(true);
  });

  it("rejects an extra key on the envelope", () => {
    expect(GenieResponse.safeParse({ ...validOps, extra: 1 }).success).toBe(false);
  });

  it("rejects an extra key inside the refusal", () => {
    const reply = { ...validRefusal, refusal: { ...validRefusal.refusal, extra: "x" } };
    expect(GenieResponse.safeParse(reply).success).toBe(false);
  });

  it("rejects a missing refusal key (null must be explicit)", () => {
    const { refusal: _refusal, ...rest } = validOps;
    expect(GenieResponse.safeParse(rest).success).toBe(false);
  });

  it("rejects a non-string say", () => {
    expect(GenieResponse.safeParse({ ...validOps, say: 5 }).success).toBe(false);
  });

  it("rejects a level outside 1 to 3", () => {
    for (const level of [0, 4, -1, 1.5, "1", null]) {
      expect(GenieResponse.safeParse({ ...validOps, level }).success).toBe(false);
    }
  });

  it("accepts exactly opsPerEditMax ops and rejects one more", () => {
    const max = SCHEMA_LIMITS.opsPerEditMax;
    const atMax = Array.from({ length: max }, () => ({ type: "remove", path: "/x" }));
    const overMax = Array.from({ length: max + 1 }, () => ({ type: "remove", path: "/x" }));
    expect(GenieResponse.safeParse({ ...validOps, ops: atMax }).success).toBe(true);
    expect(GenieResponse.safeParse({ ...validOps, ops: overMax }).success).toBe(false);
  });

  it("rejects ops that is not an array", () => {
    expect(GenieResponse.safeParse({ ...validOps, ops: "nope" }).success).toBe(false);
  });

  for (const field of ["reason", "offer"] as const) {
    describe(`refusal ${field}`, () => {
      const withField = (value: unknown) => ({
        ...validRefusal,
        refusal: { ...validRefusal.refusal, [field]: value },
      });

      it("rejects an empty string", () => {
        expect(GenieResponse.safeParse(withField("")).success).toBe(false);
      });

      it("accepts exactly textLengthMax characters", () => {
        const text = "a".repeat(SCHEMA_LIMITS.textLengthMax);
        expect(GenieResponse.safeParse(withField(text)).success).toBe(true);
      });

      it("rejects more than textLengthMax characters", () => {
        const text = "a".repeat(SCHEMA_LIMITS.textLengthMax + 1);
        expect(GenieResponse.safeParse(withField(text)).success).toBe(false);
      });

      it("rejects a non-string", () => {
        expect(GenieResponse.safeParse(withField(7)).success).toBe(false);
      });

      it("rejects a missing field", () => {
        const refusal: Record<string, unknown> = { ...validRefusal.refusal };
        delete refusal[field];
        expect(GenieResponse.safeParse({ ...validRefusal, refusal }).success).toBe(false);
      });
    });
  }
});

describe("GenieRequest", () => {
  const valid = { wish: "make the ghost faster", recipe: { engine: "arcade" }, maxLevel: 3 };

  it("accepts a valid request", () => {
    expect(GenieRequest.safeParse(valid).success).toBe(true);
  });

  it("accepts every maxLevel from 1 to 3", () => {
    for (const maxLevel of [1, 2, 3]) {
      expect(GenieRequest.safeParse({ ...valid, maxLevel }).success).toBe(true);
    }
  });

  it("rejects an empty wish", () => {
    expect(GenieRequest.safeParse({ ...valid, wish: "" }).success).toBe(false);
  });

  it("accepts a wish of exactly 280 characters", () => {
    expect(GenieRequest.safeParse({ ...valid, wish: "a".repeat(WISH_MAX) }).success).toBe(true);
  });

  it("rejects a wish over 280 characters", () => {
    expect(GenieRequest.safeParse({ ...valid, wish: "a".repeat(WISH_MAX + 1) }).success).toBe(
      false,
    );
  });

  it("rejects a bad maxLevel", () => {
    for (const maxLevel of [0, 4, -1, 2.5, "2", null]) {
      expect(GenieRequest.safeParse({ ...valid, maxLevel }).success).toBe(false);
    }
  });

  it("rejects a missing maxLevel", () => {
    const { maxLevel: _maxLevel, ...rest } = valid;
    expect(GenieRequest.safeParse(rest).success).toBe(false);
  });

  it("rejects a recipe that is not an object", () => {
    for (const recipe of ["recipe", 5, null]) {
      expect(GenieRequest.safeParse({ ...valid, recipe }).success).toBe(false);
    }
  });

  it("rejects an extra key", () => {
    expect(GenieRequest.safeParse({ ...valid, extra: true }).success).toBe(false);
  });
});

describe("GenieHttpResponse", () => {
  it("accepts the ops body", () => {
    expect(GenieHttpResponse.safeParse(validOps).success).toBe(true);
  });

  it("accepts the refusal body of a model refusal", () => {
    expect(GenieHttpResponse.safeParse(validRefusal).success).toBe(true);
  });

  it("accepts the refusal body of a pipeline refusal at any level", () => {
    for (const level of [1, 2, 3]) {
      expect(GenieHttpResponse.safeParse({ ...validRefusal, level }).success).toBe(true);
    }
  });

  it("accepts the error bodies of design C8", () => {
    const codes = [
      "genie_timeout",
      "method_not_allowed",
      "body_too_large",
      "rate_limited",
      "bad_request",
      "bad_recipe",
      "internal_error",
    ];
    for (const code of codes) {
      expect(GenieHttpResponse.safeParse({ error: { code } }).success).toBe(true);
    }
  });

  it("rejects an error body without a code", () => {
    expect(GenieHttpResponse.safeParse({ error: {} }).success).toBe(false);
  });

  it("rejects a body that is not an object", () => {
    for (const body of [null, "ok", 5, []]) {
      expect(GenieHttpResponse.safeParse(body).success).toBe(false);
    }
  });

  it("rejects an empty object", () => {
    expect(GenieHttpResponse.safeParse({}).success).toBe(false);
  });

  it("rejects an ops body with a level outside 1 to 3", () => {
    expect(GenieHttpResponse.safeParse({ ...validOps, level: 4 }).success).toBe(false);
  });
});
