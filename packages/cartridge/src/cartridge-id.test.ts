// Example tests for cartridgeId and makeLineage (design C4), and the public exports of task 1.2.
// Spec: cartridge-format, task 1.2. Requirements 1.4, 1.6, 1.7, 1.8.
import { createHash } from "node:crypto";
import type { Recipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { canonicalize } from "./canonicalize";
import { cartridgeId, makeLineage } from "./cartridge-id";
import * as api from "./index";
import type { Cartridge, Lineage } from "./types";

const NOT_CANONICAL = { ok: false, error: { code: "not_canonical_value" } };

// The id code only canonicalizes and hashes, so the recipe need not pass the schema here.
function cartridge(title: string, lineage?: Lineage): Cartridge {
  const recipe = { title, entities: [{ id: "a", hp: 3 }], flags: ["x", "y"] } as unknown as Recipe;
  return lineage === undefined ? { recipe } : { recipe, lineage };
}

function expectedId(value: unknown): string {
  const bytes = canonicalize(value);
  if (!bytes.ok) {
    throw new Error("test value must be canonical");
  }
  return createHash("sha256").update(bytes.value).digest().subarray(0, 16).toString("base64url");
}

function idOf(value: Cartridge): string {
  const result = cartridgeId(value);
  if (!result.ok) {
    throw new Error("cartridgeId rejected a value that must be accepted");
  }
  return result.value;
}

function lineageOf(parent: Cartridge): Lineage {
  const result = makeLineage(parent);
  if (!result.ok) {
    throw new Error("makeLineage rejected a value that must be accepted");
  }
  return result.value;
}

const LINEAGE: Lineage = {
  parentId: "AAAAAAAAAAAAAAAAAAAAAA",
  rootId: "BBBBBBBBBBBBBBBBBBBBBB",
  generation: 2,
};

describe("cartridgeId", () => {
  it("is the first 16 bytes of the SHA-256 of the canonical bytes, in base64url", () => {
    const c = cartridge("Crypt");
    expect(idOf(c)).toBe(expectedId(c));
    const withLineage = cartridge("Crypt", LINEAGE);
    expect(idOf(withLineage)).toBe(expectedId(withLineage));
  });

  it("has 22 characters from the base64url alphabet", () => {
    for (const title of ["", "a", "Crypt", "\u00e9\u20ac", "x".repeat(500)]) {
      expect(idOf(cartridge(title))).toMatch(/^[A-Za-z0-9_-]{22}$/);
    }
  });

  it("covers the whole Cartridge object, lineage included", () => {
    const plain = cartridge("Crypt");
    const lined = cartridge("Crypt", LINEAGE);
    expect(idOf(plain)).not.toBe(idOf(lined));
    expect(idOf(lined)).toBe(expectedId({ recipe: lined.recipe, lineage: LINEAGE }));
  });

  it("is the same for every ordering of the object keys", () => {
    const one = JSON.parse(
      '{"recipe":{"title":"T","list":[1,{"b":1,"a":2}]},"lineage":{"parentId":"AAAAAAAAAAAAAAAAAAAAAA","rootId":"BBBBBBBBBBBBBBBBBBBBBB","generation":1}}',
    ) as Cartridge;
    const two = JSON.parse(
      '{"lineage":{"generation":1,"rootId":"BBBBBBBBBBBBBBBBBBBBBB","parentId":"AAAAAAAAAAAAAAAAAAAAAA"},"recipe":{"list":[1,{"a":2,"b":1}],"title":"T"}}',
    ) as Cartridge;
    expect(idOf(one)).toBe(idOf(two));
  });

  it("changes when one character of the recipe changes", () => {
    expect(idOf(cartridge("Crypt"))).not.toBe(idOf(cartridge("Crypu")));
  });

  it("changes when any lineage value changes", () => {
    const base = idOf(cartridge("Crypt", LINEAGE));
    expect(idOf(cartridge("Crypt", { ...LINEAGE, generation: 3 }))).not.toBe(base);
    expect(idOf(cartridge("Crypt", { ...LINEAGE, parentId: "CCCCCCCCCCCCCCCCCCCCCC" }))).not.toBe(
      base,
    );
    expect(idOf(cartridge("Crypt", { ...LINEAGE, rootId: "CCCCCCCCCCCCCCCCCCCCCC" }))).not.toBe(
      base,
    );
  });

  it("gives the same id on repeated calls", () => {
    const c = cartridge("Crypt", LINEAGE);
    expect(idOf(c)).toBe(idOf(c));
  });

  it("does not change its input", () => {
    const c = cartridge("Crypt", LINEAGE);
    const copy = structuredClone(c);
    cartridgeId(c);
    expect(c).toEqual(copy);
  });

  it("returns not_canonical_value for a Cartridge that canonicalize rejects, and does not throw", () => {
    const cyclic: Record<string, unknown> = { title: "T" };
    cyclic.self = cyclic;
    const bad: Cartridge[] = [
      { recipe: { title: Number.NaN } as unknown as Recipe },
      { recipe: { title: "\ud800" } as unknown as Recipe },
      { recipe: cyclic as unknown as Recipe },
      { recipe: { f: () => 1 } as unknown as Recipe },
      {
        recipe: { title: "T" } as unknown as Recipe,
        lineage: { ...LINEAGE, generation: Number.NaN },
      },
    ];
    for (const c of bad) {
      expect(() => cartridgeId(c)).not.toThrow();
      expect(cartridgeId(c)).toEqual(NOT_CANONICAL);
    }
  });
});

describe("makeLineage", () => {
  it("for a parent with no lineage: parentId and rootId are the parent id, generation is 1", () => {
    const parent = cartridge("Parent");
    const id = idOf(parent);
    expect(lineageOf(parent)).toEqual({ parentId: id, rootId: id, generation: 1 });
  });

  it("for a parent with a lineage: keeps its rootId and adds 1 to its generation", () => {
    const parent = cartridge("Parent", LINEAGE);
    expect(lineageOf(parent)).toEqual({
      parentId: idOf(parent),
      rootId: LINEAGE.rootId,
      generation: 3,
    });
  });

  it("follows a chain of three: root stays, parent moves, generation counts up", () => {
    const g0 = cartridge("Zero");
    const g1 = cartridge("One", lineageOf(g0));
    const g2 = cartridge("Two", lineageOf(g1));
    const g3 = cartridge("Three", lineageOf(g2));

    expect(g1.lineage).toEqual({ parentId: idOf(g0), rootId: idOf(g0), generation: 1 });
    expect(g2.lineage).toEqual({ parentId: idOf(g1), rootId: idOf(g0), generation: 2 });
    expect(g3.lineage).toEqual({ parentId: idOf(g2), rootId: idOf(g0), generation: 3 });
    expect(lineageOf(g3)).toEqual({ parentId: idOf(g3), rootId: idOf(g0), generation: 4 });
  });

  it("returns a Lineage whose ids are 22 base64url characters", () => {
    const lineage = lineageOf(cartridge("Parent"));
    expect(lineage.parentId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(lineage.rootId).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("gives equal output for equal input and does not change its input", () => {
    const parent = cartridge("Parent", LINEAGE);
    const copy = structuredClone(parent);
    expect(lineageOf(parent)).toEqual(lineageOf(parent));
    expect(parent).toEqual(copy);
  });

  it("returns not_canonical_value for a parent that canonicalize rejects, and does not throw", () => {
    const bad: Cartridge = { recipe: { title: Number.POSITIVE_INFINITY } as unknown as Recipe };
    expect(() => makeLineage(bad)).not.toThrow();
    expect(makeLineage(bad)).toEqual(NOT_CANONICAL);
  });

  it("returns not_canonical_value when generation plus 1 is not a safe integer", () => {
    const parent = cartridge("Parent", { ...LINEAGE, generation: Number.MAX_SAFE_INTEGER });
    expect(makeLineage(parent)).toEqual(NOT_CANONICAL);
  });
});

describe("public exports of the package (task 1.2)", () => {
  it("exports the base64url, canonical, id, and lineage functions", () => {
    expect(typeof api.toShareText).toBe("function");
    expect(typeof api.fromShareText).toBe("function");
    expect(typeof api.canonicalize).toBe("function");
    expect(typeof api.cartridgeId).toBe("function");
    expect(typeof api.makeLineage).toBe("function");
  });

  it("keeps sha256 internal", () => {
    expect("sha256" in api).toBe(false);
  });
});
