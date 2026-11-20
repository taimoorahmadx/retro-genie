// Example tests for encodeCartridge and the envelope (design C5).
// Spec: cartridge-format, task 1.3. Requirements 2.1, 2.2, 2.3, 2.4, 2.5.
import { readFileSync } from "node:fs";
import { deflateSync, inflateSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { canonicalize } from "./canonicalize";
import { cartridgeId } from "./cartridge-id";
import { encodeCartridge } from "./encode";
import * as api from "./index";
import { DEFLATE_LEVEL, FORMAT_VERSION, type Lineage } from "./types";

const SEED_NAMES = [
  "cat-pizza-race",
  "crypt-crawler",
  "falling-pumpkins",
  "haunted-forest-runner",
] as const;

function loadSeed(name: string): Record<string, unknown> {
  const url = new URL(`../../../templates/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Record<string, unknown>;
}

const LINEAGE: Lineage = {
  parentId: "AAECAwQFBgcICQoLDA0ODw",
  rootId: "EBESExQVFhcYGRobHB0eHw",
  generation: 2,
};
const CLOSED_SET = ["too_large", "invalid", "not_canonical_value"];

function encodeOk(input: unknown): { bytes: Uint8Array; id: string } {
  const result = encodeCartridge(input);
  if (!result.ok) {
    throw new Error(`encodeCartridge rejected a valid cartridge: ${result.error.code}`);
  }
  return result.value;
}

function codeOf(input: unknown): string {
  const result = encodeCartridge(input);
  if (result.ok) {
    throw new Error("encodeCartridge accepted an input that must be rejected");
  }
  return result.error.code;
}

function canonicalBytes(value: unknown): Uint8Array {
  const result = canonicalize(value);
  if (!result.ok) {
    throw new Error("test value must be canonical");
  }
  return result.value;
}

describe("encodeCartridge: the envelope", () => {
  it.each(SEED_NAMES)("encodes the seed %s with the header RGC, 1, 0", (name) => {
    const { bytes } = encodeOk({ recipe: loadSeed(name) });
    expect(Array.from(bytes.subarray(0, 5))).toEqual([0x52, 0x47, 0x43, FORMAT_VERSION, 0]);
    expect(FORMAT_VERSION).toBe(1);
    expect(bytes.length).toBeGreaterThan(5);
  });

  it("stores the canonical bytes of the whole cartridge as raw deflate after the header", () => {
    const cartridge = { recipe: loadSeed("crypt-crawler"), lineage: LINEAGE };
    const { bytes } = encodeOk(cartridge);
    const canonical = canonicalBytes(cartridge);
    expect(inflateSync(bytes.subarray(5))).toEqual(canonical);
    expect(bytes.subarray(5)).toEqual(deflateSync(canonical, { level: DEFLATE_LEVEL }));
  });

  it("leaves lineage out of the canonical bytes when the cartridge has none", () => {
    const cartridge = { recipe: loadSeed("falling-pumpkins") };
    const { bytes } = encodeOk(cartridge);
    expect(inflateSync(bytes.subarray(5))).toEqual(canonicalBytes(cartridge));
  });

  it("returns the id that cartridgeId gives for the same cartridge", () => {
    for (const cartridge of [
      { recipe: loadSeed("cat-pizza-race") },
      { recipe: loadSeed("crypt-crawler"), lineage: LINEAGE },
    ]) {
      const id = cartridgeId(cartridge as never);
      expect(id.ok).toBe(true);
      expect(encodeOk(cartridge).id).toBe(id.ok ? id.value : "");
      expect(encodeOk(cartridge).id).toMatch(/^[A-Za-z0-9_-]{22}$/);
    }
  });

  it("keeps the envelope within the compressed cap for every seed", () => {
    for (const name of SEED_NAMES) {
      expect(encodeOk({ recipe: loadSeed(name) }).bytes.length).toBeLessThanOrEqual(65_536);
    }
  });

  it("gives different bytes and ids for a cartridge with and without a lineage", () => {
    const recipe = loadSeed("crypt-crawler");
    const plain = encodeOk({ recipe });
    const withLineage = encodeOk({ recipe, lineage: LINEAGE });
    expect(withLineage.id).not.toBe(plain.id);
    expect(withLineage.bytes).not.toEqual(plain.bytes);
  });
});

describe("encodeCartridge: determinism", () => {
  it("gives the same bytes and id on repeated calls", () => {
    const cartridge = { recipe: loadSeed("haunted-forest-runner"), lineage: LINEAGE };
    const first = encodeOk(cartridge);
    const second = encodeOk(cartridge);
    expect(second.bytes).toEqual(first.bytes);
    expect(second.id).toBe(first.id);
  });

  it("does not depend on the key order of the input", () => {
    const recipe = loadSeed("crypt-crawler");
    const reversed = Object.fromEntries(Object.entries(recipe).reverse());
    const a = encodeOk({ recipe, lineage: LINEAGE });
    const b = encodeOk({
      lineage: { generation: 2, rootId: LINEAGE.rootId, parentId: LINEAGE.parentId },
      recipe: reversed,
    });
    expect(b.bytes).toEqual(a.bytes);
    expect(b.id).toBe(a.id);
  });
});

describe("encodeCartridge: rejected input", () => {
  it("returns invalid for input that is not a cartridge object", () => {
    const recipe = loadSeed("crypt-crawler");
    class Holder {
      recipe = recipe;
    }
    for (const input of [
      null,
      undefined,
      42,
      "text",
      true,
      [],
      [{ recipe }],
      {},
      new Holder(),
      new Date(0),
      new Map(),
    ]) {
      expect(codeOf(input)).toBe("invalid");
    }
  });

  it("returns invalid for an object with an extra key", () => {
    const recipe = loadSeed("crypt-crawler");
    expect(codeOf({ recipe, extra: 1 })).toBe("invalid");
    expect(codeOf({ recipe, lineage: LINEAGE, extra: 1 })).toBe("invalid");
  });

  it("returns invalid for a lineage key whose value is undefined", () => {
    expect(codeOf({ recipe: loadSeed("crypt-crawler"), lineage: undefined })).toBe("invalid");
  });

  it("returns invalid for a lineage that does not pass the shape check", () => {
    const recipe = loadSeed("crypt-crawler");
    const bad: unknown[] = [
      null,
      "x",
      {},
      { ...LINEAGE, generation: 0 },
      { ...LINEAGE, generation: 1.5 },
      { ...LINEAGE, generation: Number.MAX_SAFE_INTEGER + 2 },
      { ...LINEAGE, parentId: "short" },
      { ...LINEAGE, rootId: `${LINEAGE.rootId}A` },
      { ...LINEAGE, parentId: "AAECAwQFBgcICQoLDA0OD=" },
      { ...LINEAGE, extra: true },
      { parentId: LINEAGE.parentId, rootId: LINEAGE.rootId },
    ];
    for (const lineage of bad) {
      expect(codeOf({ recipe, lineage })).toBe("invalid");
    }
  });

  it("returns invalid for a recipe that the schema rejects", () => {
    const seed = loadSeed("crypt-crawler");
    expect(codeOf({ recipe: {} })).toBe("invalid");
    expect(codeOf({ recipe: null })).toBe("invalid");
    expect(codeOf({ recipe: 5 })).toBe("invalid");
    expect(codeOf({ recipe: { ...seed, title: "x".repeat(21) } })).toBe("invalid");
    expect(codeOf({ recipe: { ...seed, engine: "battle" } })).toBe("invalid");
  });

  it("returns not_canonical_value for a cyclic value", () => {
    const recipe: Record<string, unknown> = { ...loadSeed("crypt-crawler") };
    recipe.self = recipe;
    expect(codeOf({ recipe })).toBe("not_canonical_value");
  });

  it("returns not_canonical_value for a lone surrogate in the recipe", () => {
    const recipe = { ...loadSeed("crypt-crawler"), title: "Bad \ud800" };
    expect(codeOf({ recipe })).toBe("not_canonical_value");
  });

  it("returns not_canonical_value for values outside the JSON domain", () => {
    const seed = loadSeed("crypt-crawler");
    expect(codeOf({ recipe: { ...seed, extra: undefined } })).toBe("not_canonical_value");
    expect(codeOf({ recipe: { ...seed, extra: Number.NaN } })).toBe("not_canonical_value");
    expect(codeOf({ recipe: { ...seed, extra: Number.POSITIVE_INFINITY } })).toBe(
      "not_canonical_value",
    );
    expect(codeOf({ recipe: { ...seed, extra: new Date(0) } })).toBe("not_canonical_value");
    expect(codeOf({ recipe: { ...seed, extra: () => 1 } })).toBe("not_canonical_value");
  });

  it("returns one code of the closed set and never throws, for a hostile sweep", () => {
    const seed = loadSeed("crypt-crawler");
    const cyclic: Record<string, unknown> = { recipe: seed };
    cyclic.recipe = cyclic;
    const throwingGetter = {};
    Object.defineProperty(throwingGetter, "recipe", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    const throwingProxy = new Proxy(
      {},
      {
        get() {
          throw new Error("boom");
        },
        ownKeys() {
          throw new Error("boom");
        },
        getOwnPropertyDescriptor() {
          throw new Error("boom");
        },
        getPrototypeOf() {
          throw new Error("boom");
        },
      },
    );
    const deep: Record<string, unknown> = {};
    let cursor = deep;
    for (let i = 0; i < 100; i += 1) {
      const next: Record<string, unknown> = {};
      cursor.next = next;
      cursor = next;
    }
    const sweep: unknown[] = [
      null,
      undefined,
      0,
      -0,
      Number.NaN,
      1n,
      Symbol("s"),
      "",
      "\ud800",
      [],
      [null],
      () => 1,
      {},
      { recipe: seed, lineage: undefined },
      { recipe: seed, extra: 1 },
      { recipe: { ...seed, title: "x".repeat(21) } },
      { recipe: deep },
      { recipe: { ...seed, big: "x".repeat(600_000) } },
      cyclic,
      throwingGetter,
      throwingProxy,
      Object.create(null),
      Object.create({ recipe: seed }),
    ];
    for (const input of sweep) {
      expect(() => encodeCartridge(input)).not.toThrow();
      const result = encodeCartridge(input);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(CLOSED_SET).toContain(result.error.code);
        expect(Object.keys(result.error)).toEqual(["code"]);
      }
    }
  });

  it("accepts a cartridge object with a null prototype", () => {
    const input = Object.assign(Object.create(null), { recipe: loadSeed("crypt-crawler") });
    expect(encodeOk(input).id).toBe(encodeOk({ recipe: loadSeed("crypt-crawler") }).id);
  });
});

describe("encodeCartridge: input is not changed", () => {
  it("leaves a valid input deep-equal to a copy made before the call", () => {
    const input = { recipe: loadSeed("cat-pizza-race"), lineage: { ...LINEAGE } };
    const before = structuredClone(input);
    encodeOk(input);
    expect(input).toEqual(before);
  });

  it("leaves a rejected input deep-equal to a copy made before the call", () => {
    const input = { recipe: { ...loadSeed("crypt-crawler"), title: "x".repeat(21) } };
    const before = structuredClone(input);
    expect(codeOf(input)).toBe("invalid");
    expect(input).toEqual(before);
  });

  it("accepts a deeply frozen input without throwing", () => {
    const freeze = (value: unknown): void => {
      if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
        Object.freeze(value);
        for (const item of Object.values(value)) {
          freeze(item);
        }
      }
    };
    const input = { recipe: loadSeed("crypt-crawler"), lineage: { ...LINEAGE } };
    freeze(input);
    expect(encodeCartridge(input).ok).toBe(true);
  });
});

describe("encodeCartridge: size caps", () => {
  afterEach(() => {
    vi.doUnmock("fflate");
    vi.doUnmock("@retrogenie/schema");
    vi.resetModules();
  });

  it("returns too_large for canonical bytes over the decompressed cap, before any deflate", async () => {
    const deflateSpy = vi.fn();
    vi.resetModules();
    vi.doMock("fflate", async () => {
      const actual = await vi.importActual<typeof import("fflate")>("fflate");
      deflateSpy.mockImplementation(actual.deflateSync as never);
      return { ...actual, deflateSync: deflateSpy };
    });
    const fresh = await import("./encode");
    const input = { recipe: { ...loadSeed("crypt-crawler"), filler: "x".repeat(600_000) } };
    const result = fresh.encodeCartridge(input);
    expect(result).toEqual({ ok: false, error: { code: "too_large" } });
    expect(deflateSpy).not.toHaveBeenCalled();
  });

  it("returns too_large when canonical bytes pass but the envelope is over the compressed cap", async () => {
    const input = { recipe: loadSeed("crypt-crawler") };
    const real = encodeOk(input);
    // Same input, with the cap injected just below the real envelope length.
    vi.resetModules();
    vi.doMock("@retrogenie/schema", async () => {
      const actual =
        await vi.importActual<typeof import("@retrogenie/schema")>("@retrogenie/schema");
      return {
        ...actual,
        SCHEMA_LIMITS: { ...actual.SCHEMA_LIMITS, cartridgeCompressedMax: real.bytes.length - 1 },
      };
    });
    const capped = await import("./encode");
    expect(capped.encodeCartridge(input)).toEqual({ ok: false, error: { code: "too_large" } });
  });

  it("accepts the same cartridge when the injected cap equals the envelope length", async () => {
    const input = { recipe: loadSeed("crypt-crawler") };
    const real = encodeOk(input);
    vi.resetModules();
    vi.doMock("@retrogenie/schema", async () => {
      const actual =
        await vi.importActual<typeof import("@retrogenie/schema")>("@retrogenie/schema");
      return {
        ...actual,
        SCHEMA_LIMITS: { ...actual.SCHEMA_LIMITS, cartridgeCompressedMax: real.bytes.length },
      };
    });
    const capped = await import("./encode");
    const result = capped.encodeCartridge(input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.bytes).toEqual(real.bytes);
      expect(result.value.id).toBe(real.id);
    }
  });
});

describe("public exports of task 1.3", () => {
  it("exports encodeCartridge and cartridgeSizeFns from the package entry point", () => {
    expect(api.encodeCartridge).toBe(encodeCartridge);
    expect(typeof api.cartridgeSizeFns.encoded).toBe("function");
    expect(typeof api.cartridgeSizeFns.decompressed).toBe("function");
  });

  it("keeps the envelope and sha256 internal", () => {
    expect("buildEnvelope" in api).toBe(false);
    expect("sha256" in api).toBe(false);
  });
});
