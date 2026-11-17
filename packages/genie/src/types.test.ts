import { describe, expect, expectTypeOf, it } from "vitest";
import * as genie from "./index";
import {
  DEFAULT_LIMITS,
  type GenieError,
  type GenieErrorCode,
  type GenieLevel,
  type GenieLimits,
} from "./types";

describe("DEFAULT_LIMITS", () => {
  it("holds the design C7 values", () => {
    expect(DEFAULT_LIMITS).toEqual({ maxCalls: 3, callTimeoutMs: 8_000, minRetryMs: 1_000 });
  });

  it("is typed as GenieLimits", () => {
    expectTypeOf(DEFAULT_LIMITS).toEqualTypeOf<GenieLimits>();
  });
});

describe("GenieErrorCode", () => {
  it("includes the pipeline codes of design C4", () => {
    const codes: GenieErrorCode[] = [
      "bad_reply",
      "bad_refusal",
      "empty_reply",
      "level_not_allowed",
      "level_ops_mismatch",
      "bad_compose",
      "unknown_asset_id",
      "llm_failed",
      "llm_timeout",
    ];
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("builds a GenieError with a code and a path", () => {
    const error: GenieError = { code: "bad_reply", path: ["ops", 0] };
    const withDetail: GenieError = { code: "llm_timeout", path: [], detail: "slow" };
    expect(error.code).toBe("bad_reply");
    expect(withDetail.detail).toBe("slow");
  });
});

describe("GenieLevel", () => {
  it("is 1, 2, or 3", () => {
    expectTypeOf<GenieLevel>().toEqualTypeOf<1 | 2 | 3>();
  });
});

describe("package index", () => {
  it("exports the schemas and the default limits by name", () => {
    expect(genie.GenieResponse).toBeDefined();
    expect(genie.GenieRequest).toBeDefined();
    expect(genie.GenieHttpResponse).toBeDefined();
    expect(genie.DEFAULT_LIMITS).toEqual(DEFAULT_LIMITS);
  });
});
