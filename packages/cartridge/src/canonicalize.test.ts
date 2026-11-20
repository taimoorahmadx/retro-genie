// Example tests for canonicalize (design C3, RFC 8785).
// Spec: cartridge-format, task 1.2. Requirements 1.1, 1.2, 1.3, 1.7.
import { describe, expect, it } from "vitest";
import { canonicalize } from "./canonicalize";

const NOT_CANONICAL = { ok: false, error: { code: "not_canonical_value" } };

// Canonical text of a value that must be accepted.
function canon(value: unknown): string {
  const result = canonicalize(value);
  if (!result.ok) {
    throw new Error("canonicalize rejected a value that must be accepted");
  }
  return new TextDecoder().decode(result.value);
}

function nestedArrays(levels: number): unknown {
  let value: unknown = [];
  for (let i = 1; i < levels; i++) {
    value = [value];
  }
  return value;
}

describe("canonicalize, RFC 8785 sample", () => {
  it("matches the section 3.2.3 example", () => {
    const input = JSON.parse(
      String.raw`{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],"string":"\u20ac$\u000F\u000aA'\u0042\u0022\u005c\\\"/","literals":[null,true,false]}`,
    );
    const expected = String.raw`{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\u000f\nA'B\"\\\\\"/"}`;
    expect(canon(input)).toBe(expected);
  });
});

describe("canonicalize, output form", () => {
  it("returns a Uint8Array of UTF-8 bytes", () => {
    const result = canonicalize({ a: "€" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBeInstanceOf(Uint8Array);
      expect(Array.from(result.value)).toEqual(Array.from(new TextEncoder().encode('{"a":"€"}')));
    }
  });

  it("writes literals, empty containers, and no whitespace", () => {
    expect(canon(null)).toBe("null");
    expect(canon(true)).toBe("true");
    expect(canon(false)).toBe("false");
    expect(canon([])).toBe("[]");
    expect(canon({})).toBe("{}");
    expect(canon({ a: [1, { b: null }], c: "x" })).toBe('{"a":[1,{"b":null}],"c":"x"}');
  });

  it("accepts a bare number or string at the top level", () => {
    expect(canon(7)).toBe("7");
    expect(canon("hi")).toBe('"hi"');
  });

  it("keeps array order", () => {
    expect(canon([3, 1, 2])).toBe("[3,1,2]");
  });
});

describe("canonicalize, key order", () => {
  it("sorts keys at every depth", () => {
    expect(canon({ b: { z: 1, a: 2 }, a: [{ y: 1, x: 2 }] })).toBe(
      '{"a":[{"x":2,"y":1}],"b":{"a":2,"z":1}}',
    );
  });

  it("gives the same bytes for every key insertion order", () => {
    const one = JSON.parse('{"a":1,"b":{"c":2,"d":3},"e":[4]}');
    const two = JSON.parse('{"e":[4],"b":{"d":3,"c":2},"a":1}');
    expect(canon(one)).toBe(canon(two));
  });

  it("sorts by UTF-16 code units, as RFC 8785 requires", () => {
    const keys = ["\u20ac", "\r", "\ufb33", "1", "\ud83d\ude00", "\u0080", "\u00f6"];
    const input: Record<string, number> = {};
    keys.forEach((key, index) => {
      input[key] = index;
    });
    const sorted = ["\r", "1", "\u0080", "\u00f6", "\u20ac", "\ud83d\ude00", "\ufb33"];
    const expected = `{${sorted.map((key) => `${JSON.stringify(key)}:${keys.indexOf(key)}`).join(",")}}`;
    expect(canon(input)).toBe(expected);
  });

  it("puts a surrogate pair key (0xD83D) before a key at 0xFB33", () => {
    const text = canon({ "\ufb33": 1, "\ud83d\ude00": 2 });
    expect(text.indexOf("\ud83d\ude00")).toBeLessThan(text.indexOf("\ufb33"));
  });
});

describe("canonicalize, numbers", () => {
  it("writes numbers as ECMAScript does", () => {
    expect(
      canon([0, -0, 1, 4.5, 1e21, 1e-7, 5e-324, 1.7976931348623157e308, 9007199254740991]),
    ).toBe("[0,0,1,4.5,1e+21,1e-7,5e-324,1.7976931348623157e+308,9007199254740991]");
  });

  it("writes negative zero as 0", () => {
    expect(canon(-0)).toBe("0");
    expect(canon({ x: -0 })).toBe('{"x":0}');
  });

  it("writes integers and fractions without a trailing zero or plus sign when small", () => {
    expect(canon([100, 0.5, -12, 1e20, 123456789012345680000])).toBe(
      "[100,0.5,-12,100000000000000000000,123456789012345680000]",
    );
  });

  it("writes an unsafe integer the way ECMAScript does", () => {
    expect(canon(Number.MAX_SAFE_INTEGER + 1)).toBe("9007199254740992");
    expect(canon(Number.MAX_SAFE_INTEGER + 3)).toBe("9007199254740994");
  });
});

describe("canonicalize, strings", () => {
  it("escapes the way JSON.stringify does", () => {
    const text = '"\\ \b\f\n\r\t\u0000\u0001\u001f \u007f\u2028\u2029é€';
    expect(canon(text)).toBe(JSON.stringify(text));
  });

  it("writes control characters as short escapes or lowercase \\u00xx", () => {
    expect(canon("\b\t\n\f\r")).toBe(String.raw`"\b\t\n\f\r"`);
    expect(canon("\u0000\u0001\u001f")).toBe(String.raw`"\u0000\u0001\u001f"`);
  });

  it("leaves DEL, U+2028, U+2029, and non-ASCII characters literal", () => {
    expect(canon("\u007f")).toBe('"\u007f"');
    expect(canon("\u2028")).toBe('"\u2028"');
    expect(canon("\u2029")).toBe('"\u2029"');
    expect(canon("é€")).toBe('"é€"');
  });

  it("accepts a well-formed surrogate pair and writes it literally", () => {
    expect(canon("\ud83d\ude00")).toBe('"\ud83d\ude00"');
    expect(canon(["a\ud83d\ude00b"])).toBe('["a\ud83d\ude00b"]');
  });

  it.each([
    ["a lone high surrogate", "\ud800"],
    ["a lone low surrogate", "\udc00"],
    ["a high surrogate before a letter", "\ud83da"],
    ["a high surrogate at the end", "a\ud83d"],
    ["a low surrogate after a letter", "a\ude00"],
    ["a reversed pair", "\ude00\ud83d"],
  ])("rejects %s", (_label, text) => {
    expect(canonicalize(text)).toEqual(NOT_CANONICAL);
    expect(canonicalize([text])).toEqual(NOT_CANONICAL);
    expect(canonicalize({ k: { deep: [text] } })).toEqual(NOT_CANONICAL);
  });
});

describe("canonicalize, __proto__, constructor, and prototype keys", () => {
  it("writes an own __proto__ key as an ordinary key", () => {
    const input = JSON.parse('{"__proto__":1,"a":2}');
    expect(canon(input)).toBe('{"__proto__":1,"a":2}');
  });

  it("does not change Object.prototype or the prototype of the input", () => {
    const input = JSON.parse('{"__proto__":{"polluted":true},"a":2}');
    expect(canon(input)).toBe('{"__proto__":{"polluted":true},"a":2}');
    expect(Object.getPrototypeOf(input)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).a).toBeUndefined();
    expect(Object.keys(Object.prototype)).toEqual([]);
  });

  it("sorts constructor, prototype, and __proto__ like any other key", () => {
    const input = JSON.parse('{"prototype":1,"constructor":2,"__proto__":3,"a":4,"z":5}');
    expect(canon(input)).toBe('{"__proto__":3,"a":4,"constructor":2,"prototype":1,"z":5}');
  });

  it("accepts an object with a null prototype", () => {
    const input = Object.create(null) as Record<string, unknown>;
    input.b = 1;
    input.a = 2;
    expect(canon(input)).toBe('{"a":2,"b":1}');
  });
});

describe("canonicalize, rejected values", () => {
  // biome-ignore lint/suspicious/noSparseArray: a hole is the case under test
  const sparse: unknown[] = [1, , 3];
  const getter = {
    get a() {
      return 1;
    },
  };
  const hidden: Record<string, unknown> = {};
  Object.defineProperty(hidden, "secret", { value: 1, enumerable: false });
  const withSymbolKey: Record<symbol, unknown> = { [Symbol("k")]: 1 };

  class Point {
    x = 1;
  }

  const cycleObject: Record<string, unknown> = { a: 1 };
  cycleObject.self = cycleObject;
  const cycleArray: unknown[] = [1];
  cycleArray.push(cycleArray);
  const cycleDeep: Record<string, unknown> = { inner: { list: [] as unknown[] } };
  (cycleDeep.inner as { list: unknown[] }).list.push(cycleDeep);

  it.each([
    ["undefined", undefined],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["-Infinity", Number.NEGATIVE_INFINITY],
    ["a function", () => 1],
    ["a symbol", Symbol("s")],
    ["a bigint", 1n],
    ["a Date", new Date(0)],
    ["a Map", new Map()],
    ["a Set", new Set()],
    ["a class instance", new Point()],
    ["a typed array", new Uint8Array(2)],
    ["a RegExp", /a/],
    ["an undefined object value", { a: undefined }],
    ["an undefined array item", [1, undefined, 3]],
    ["a sparse array", sparse],
    ["a getter", getter],
    ["a non-enumerable property", hidden],
    ["a symbol key", withSymbolKey],
    ["NaN deep inside", { a: [{ b: { c: [Number.NaN] } }] }],
    ["Infinity deep inside", { a: [{ b: [Number.POSITIVE_INFINITY] }] }],
    ["a function deep inside", { a: [{ f: () => 1 }] }],
    ["a bigint deep inside", [[[1n]]]],
    ["a cyclic object", cycleObject],
    ["a cyclic array", cycleArray],
    ["a cycle through an object and an array", cycleDeep],
  ])("rejects %s with not_canonical_value and no bytes", (_label, value) => {
    expect(canonicalize(value)).toEqual(NOT_CANONICAL);
    expect(() => canonicalize(value)).not.toThrow();
  });

  it("accepts the same object twice when it is shared, not circular", () => {
    const shared = { x: 1 };
    expect(canon({ a: shared, b: shared, c: [shared, shared] })).toBe(
      '{"a":{"x":1},"b":{"x":1},"c":[{"x":1},{"x":1}]}',
    );
  });

  it("rejects nesting that is too deep and does not overflow the stack", () => {
    expect(canonicalize(nestedArrays(70))).toEqual(NOT_CANONICAL);
    expect(canonicalize(nestedArrays(100_000))).toEqual(NOT_CANONICAL);
    let deepObject: unknown = {};
    for (let i = 0; i < 100_000; i++) {
      deepObject = { k: deepObject };
    }
    expect(canonicalize(deepObject)).toEqual(NOT_CANONICAL);
  });

  it("accepts modest nesting", () => {
    expect(canonicalize(nestedArrays(60)).ok).toBe(true);
  });

  it("rejects a small value that expands into too many nodes by shared references", () => {
    let blowup: unknown = [];
    for (let i = 0; i < 25; i++) {
      blowup = [blowup, blowup];
    }
    expect(canonicalize(blowup)).toEqual(NOT_CANONICAL);
  });
});

describe("canonicalize, purity", () => {
  it("does not change its input, including a frozen one", () => {
    const input = {
      title: "Crypt",
      list: [3, { b: 1, a: [true, null] }],
      nested: { z: "\u00e9", a: 0.5 },
    };
    const copy = structuredClone(input);
    canonicalize(input);
    expect(input).toEqual(copy);

    const frozen = Object.freeze({ b: Object.freeze([1, 2]), a: Object.freeze({ x: 1 }) });
    expect(canon(frozen)).toBe('{"a":{"x":1},"b":[1,2]}');
  });

  it("does not change an input it rejects", () => {
    const input = { a: [1, 2], b: { c: Number.NaN }, d: "x" };
    const copy = structuredClone(input);
    expect(canonicalize(input)).toEqual(NOT_CANONICAL);
    expect(input.a).toEqual(copy.a);
    expect(input.d).toBe(copy.d);
    expect(Object.keys(input)).toEqual(Object.keys(copy));
    expect(Number.isNaN(input.b.c)).toBe(true);
  });

  it("returns equal bytes on repeated calls", () => {
    const input = JSON.parse('{"b":[1,2,{"d":1,"c":2}],"a":"x"}');
    const first = canonicalize(input);
    const second = canonicalize(input);
    expect(first).toEqual(second);
  });
});
