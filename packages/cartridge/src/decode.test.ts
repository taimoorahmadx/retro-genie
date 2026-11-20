// Tests for decodeCartridge (design C6): one crafted input per guard, in the order of the table,
// each built so that it also fails a later guard. The earlier code must win.
// Spec: cartridge-format, task 1.4. Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 2.10.
import { readFileSync } from "node:fs";
import { SCHEMA_LIMITS, validateRecipe } from "@retrogenie/schema";
import { deflateSync } from "fflate";
import { describe, expect, it } from "vitest";
import { toShareText } from "./base64url";
import { decodeCartridge } from "./decode";
import { encodeCartridge } from "./encode";
import * as api from "./index";
import { cartridgeSizeFns } from "./size-fns";
import {
  DEFLATE_LEVEL,
  type DecodedCartridge,
  type DecodeError,
  FORMAT_VERSION,
  SHARE_TEXT_MAX_CHARS,
} from "./types";

const encoder = new TextEncoder();
const CLOSED_SET = [
  "too_large",
  "bad_encoding",
  "not_a_cartridge",
  "newer_version",
  "bad_data",
  "invalid",
];
const HEADER = [0x52, 0x47, 0x43, FORMAT_VERSION, 0];
const PARENT_ID = "AAECAwQFBgcICQoLDA0ODw";
const ROOT_ID = "EBESExQVFhcYGRobHB0eHw";
const COMPRESSED_MAX = SCHEMA_LIMITS.cartridgeCompressedMax;
const DECOMPRESSED_MAX = SCHEMA_LIMITS.cartridgeDecompressedMax;

function seed(name = "crypt-crawler"): Record<string, unknown> {
  const url = new URL(`../../../templates/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Record<string, unknown>;
}

function envelope(payload: Uint8Array, header: readonly number[] = HEADER): Uint8Array {
  const out = new Uint8Array(header.length + payload.length);
  out.set(header, 0);
  out.set(payload, header.length);
  return out;
}

function deflate(bytes: Uint8Array): Uint8Array {
  return deflateSync(bytes, { level: DEFLATE_LEVEL });
}

function packBytes(bytes: Uint8Array, header: readonly number[] = HEADER): Uint8Array {
  return envelope(deflate(bytes), header);
}

function packText(text: string, header: readonly number[] = HEADER): Uint8Array {
  return packBytes(encoder.encode(text), header);
}

function packJson(value: unknown, header: readonly number[] = HEADER): Uint8Array {
  return packText(JSON.stringify(value), header);
}

const RECIPE_JSON = JSON.stringify(seed());
const GOOD = packJson({ recipe: seed() });
const BOMB = deflate(new Uint8Array(4_000_000));

function lineageJson(fields: {
  parentId?: unknown;
  rootId?: unknown;
  generation?: string;
}): string {
  // `in` instead of `??`, so that an explicit null reaches the JSON.
  const parentId = JSON.stringify("parentId" in fields ? fields.parentId : PARENT_ID);
  const rootId = JSON.stringify("rootId" in fields ? fields.rootId : ROOT_ID);
  return `{"parentId":${parentId},"rootId":${rootId},"generation":${fields.generation ?? "2"}}`;
}

function decodeOk(input: string | Uint8Array): DecodedCartridge {
  const result = decodeCartridge(input);
  if (!result.ok) {
    throw new Error(`decodeCartridge rejected a valid cartridge: ${result.error.code}`);
  }
  return result.value;
}

function decodeFail(input: unknown): DecodeError {
  const result = decodeCartridge(input as never);
  if (result.ok) {
    throw new Error("decodeCartridge accepted an input that must be rejected");
  }
  return result.error;
}

function codeOf(input: unknown): string {
  return decodeFail(input).code;
}

const DECODE_LIKE_CTX = {
  catalog: [],
  limits: SCHEMA_LIMITS,
  sizeFns: { decompressed: cartridgeSizeFns.decompressed, encoded: () => 0 },
};

function schemaCodes(recipe: unknown): string[] {
  const result = validateRecipe(recipe, DECODE_LIKE_CTX);
  if (result.ok) {
    throw new Error("test recipe must be rejected by validateRecipe");
  }
  return result.error.map((error) => error.code);
}

describe("decodeCartridge: valid input", () => {
  it("decodes the envelope bytes and its Share_Text to the same cartridge and id", () => {
    const encoded = encodeCartridge({ recipe: seed() });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) {
      return;
    }
    const fromBytes = decodeOk(encoded.value.bytes);
    const fromText = decodeOk(toShareText(encoded.value.bytes));
    expect(fromBytes.cartridge).toEqual({ recipe: seed() });
    expect(fromText).toEqual(fromBytes);
    expect(fromBytes.id).toBe(encoded.value.id);
    expect(fromBytes.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("keeps a lineage and includes it in the id", () => {
    const lineage = { parentId: PARENT_ID, rootId: ROOT_ID, generation: 2 };
    const encoded = encodeCartridge({ recipe: seed(), lineage });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) {
      return;
    }
    const decoded = decodeOk(encoded.value.bytes);
    expect(decoded.cartridge).toEqual({ recipe: seed(), lineage });
    expect(decoded.id).toBe(encoded.value.id);
    expect(decoded.id).not.toBe(decodeOk(GOOD).id);
  });

  it("gives the same id for JSON written in any key order", () => {
    const reversed = Object.fromEntries(Object.entries(seed()).reverse());
    const a = decodeOk(packJson({ recipe: seed() }));
    const b = decodeOk(packJson({ recipe: reversed }));
    expect(b.id).toBe(a.id);
    expect(b.cartridge).toEqual(a.cartridge);
  });

  it("accepts bytes after the end of the deflate stream and ignores them", () => {
    const withTail = new Uint8Array(GOOD.length + 7);
    withTail.set(GOOD, 0);
    withTail.set([9, 8, 7, 6, 5, 4, 3], GOOD.length);
    expect(decodeOk(withTail).id).toBe(decodeOk(GOOD).id);
  });

  it("does not change the bytes it is given", () => {
    const copy = Uint8Array.from(GOOD);
    decodeOk(GOOD);
    expect(GOOD).toEqual(copy);
    const bad = Uint8Array.from(GOOD).subarray(0, 40);
    const badCopy = Uint8Array.from(bad);
    decodeCartridge(bad);
    expect(bad).toEqual(badCopy);
  });

  it("returns an error without the errors field for every code except invalid", () => {
    const samples: unknown[] = ["", "!!!!", new Uint8Array(0), envelope(new Uint8Array(0))];
    for (const input of samples) {
      const error = decodeFail(input);
      expect(error.code).not.toBe("invalid");
      expect(error.errors).toBeUndefined();
    }
  });
});

describe("decodeCartridge: guard 0, the input type", () => {
  it("returns not_a_cartridge for a value that is neither a string nor a Uint8Array", () => {
    const inputs: unknown[] = [
      null,
      undefined,
      42,
      true,
      {},
      new ArrayBuffer(8),
      new Uint16Array(8),
      new DataView(new ArrayBuffer(8)),
      // A plain array of the bytes of a valid envelope: it would decode if it were accepted.
      Array.from(GOOD),
    ];
    for (const input of inputs) {
      expect(codeOf(input)).toBe("not_a_cartridge");
    }
  });
});

describe("decodeCartridge: guard 1, the input size", () => {
  it("returns too_large for a Share_Text over the limit that also has a bad character", () => {
    expect(codeOf("=".repeat(SHARE_TEXT_MAX_CHARS + 1))).toBe("too_large");
  });

  it("returns too_large for a Share_Text over the limit that is no cartridge", () => {
    expect(codeOf("A".repeat(SHARE_TEXT_MAX_CHARS + 1))).toBe("too_large");
  });

  it("returns too_large for bytes over the compressed cap that also have a newer version and flags", () => {
    const bytes = new Uint8Array(COMPRESSED_MAX + 1);
    bytes.set([0x52, 0x47, 0x43, FORMAT_VERSION + 1, 9]);
    expect(codeOf(bytes)).toBe("too_large");
  });

  it("returns too_large for bytes over the compressed cap that also have the wrong magic", () => {
    expect(codeOf(new Uint8Array(COMPRESSED_MAX + 1))).toBe("too_large");
  });

  it("lets bytes of exactly the compressed cap through to the next guard", () => {
    expect(codeOf(new Uint8Array(COMPRESSED_MAX))).toBe("not_a_cartridge");
  });

  it("lets a Share_Text of exactly the limit through to the encoding guard", () => {
    expect(codeOf("=".repeat(SHARE_TEXT_MAX_CHARS))).toBe("bad_encoding");
  });

  it("lets a valid-alphabet Share_Text of exactly the limit through to the magic guard", () => {
    // 'A' x 87,382 decodes to zero bytes, so the next guard (magic) answers.
    expect(codeOf("A".repeat(SHARE_TEXT_MAX_CHARS))).toBe("not_a_cartridge");
  });
});

describe("decodeCartridge: guard 2, the Share_Text alphabet", () => {
  it("returns bad_encoding for characters outside the base64url alphabet", () => {
    const text = toShareText(GOOD);
    const inputs = [
      "!!!!",
      "UkdD=",
      "UkdD==",
      `${text}=`,
      `${text} `,
      ` ${text}`,
      `${text}\n`,
      `${text.slice(0, 8)}\r\n${text.slice(8)}`,
      `${text.slice(0, 8)}+${text.slice(9)}`,
      `${text.slice(0, 8)}/${text.slice(9)}`,
      `${text.slice(0, 8)}é${text.slice(9)}`,
    ];
    for (const input of inputs) {
      expect(codeOf(input)).toBe("bad_encoding");
    }
  });

  it("returns bad_encoding for a length that leaves a remainder of 1 when divided by 4", () => {
    // "UkdD" is the magic RGC, so without the extra character the next guard would answer.
    expect(codeOf("UkdD")).toBe("bad_data");
    expect(codeOf("UkdDA")).toBe("bad_encoding");
    expect(codeOf("AAAAA")).toBe("bad_encoding");
    expect(codeOf("A")).toBe("bad_encoding");
  });

  it("does not apply the alphabet rule to bytes", () => {
    // Four '=' bytes: as text they would be bad_encoding, as bytes they have the wrong magic.
    expect(codeOf(encoder.encode("===="))).toBe("not_a_cartridge");
  });
});

describe("decodeCartridge: guard 3, the magic bytes", () => {
  it("returns not_a_cartridge for empty input", () => {
    expect(codeOf("")).toBe("not_a_cartridge");
    expect(codeOf(new Uint8Array(0))).toBe("not_a_cartridge");
  });

  it("returns not_a_cartridge for fewer than 3 bytes", () => {
    expect(codeOf(new Uint8Array([0x52]))).toBe("not_a_cartridge");
    expect(codeOf(new Uint8Array([0x52, 0x47]))).toBe("not_a_cartridge");
    expect(codeOf(toShareText(new Uint8Array([0x52, 0x47])))).toBe("not_a_cartridge");
  });

  it("returns not_a_cartridge for wrong magic that also has a newer version, flags, and a bomb payload", () => {
    const wrong = envelope(BOMB, [0x52, 0x47, 0x58, FORMAT_VERSION + 1, 9]);
    expect(codeOf(wrong)).toBe("not_a_cartridge");
    expect(codeOf(toShareText(wrong))).toBe("not_a_cartridge");
  });

  it("returns not_a_cartridge for lower-case magic and for shifted magic on a good payload", () => {
    const lower = Uint8Array.from(GOOD);
    lower.set([0x72, 0x67, 0x63]);
    expect(codeOf(lower)).toBe("not_a_cartridge");
    expect(codeOf(envelope(GOOD, [0]))).toBe("not_a_cartridge");
  });

  it("returns not_a_cartridge when only the last magic byte is wrong", () => {
    const bytes = Uint8Array.from(GOOD);
    bytes[2] = 0x44;
    expect(codeOf(bytes)).toBe("not_a_cartridge");
    expect(codeOf(toShareText(bytes))).toBe("not_a_cartridge");
  });
});

describe("decodeCartridge: guard 4, the header", () => {
  it("returns bad_data for fewer than 5 bytes after the magic is read", () => {
    expect(codeOf(new Uint8Array([0x52, 0x47, 0x43]))).toBe("bad_data");
    expect(codeOf(new Uint8Array([0x52, 0x47, 0x43, FORMAT_VERSION]))).toBe("bad_data");
    expect(codeOf(toShareText(new Uint8Array([0x52, 0x47, 0x43])))).toBe("bad_data");
  });

  it("returns bad_data for format version 0 on an otherwise good payload", () => {
    const payload = deflate(encoder.encode(JSON.stringify({ recipe: seed() })));
    expect(codeOf(envelope(payload, [0x52, 0x47, 0x43, 0, 0]))).toBe("bad_data");
    expect(codeOf(envelope(payload, [0x52, 0x47, 0x43, 0, 0xff]))).toBe("bad_data");
  });

  it("returns bad_data for non-zero flags on an otherwise good payload", () => {
    const payload = deflate(encoder.encode(JSON.stringify({ recipe: seed() })));
    for (const flags of [1, 2, 0x80, 0xff]) {
      const bytes = envelope(payload, [0x52, 0x47, 0x43, FORMAT_VERSION, flags]);
      expect(codeOf(bytes)).toBe("bad_data");
      expect(codeOf(toShareText(bytes))).toBe("bad_data");
    }
  });

  it("returns bad_data for non-zero flags before it inflates a bomb", () => {
    expect(codeOf(envelope(BOMB, [0x52, 0x47, 0x43, FORMAT_VERSION, 0x80]))).toBe("bad_data");
  });

  it("returns bad_data, not newer_version, when the version byte is 0 and the payload is a bomb", () => {
    expect(codeOf(envelope(BOMB, [0x52, 0x47, 0x43, 0, 0]))).toBe("bad_data");
  });
});

describe("decodeCartridge: guard 4b, the format version", () => {
  it("returns newer_version for a newer format version on a good payload", () => {
    const payload = deflate(encoder.encode(JSON.stringify({ recipe: seed() })));
    const bytes = envelope(payload, [0x52, 0x47, 0x43, FORMAT_VERSION + 1, 0]);
    expect(codeOf(bytes)).toBe("newer_version");
    expect(codeOf(toShareText(bytes))).toBe("newer_version");
  });

  it("returns newer_version before the flags rule", () => {
    expect(codeOf(envelope(GOOD.subarray(5), [0x52, 0x47, 0x43, FORMAT_VERSION + 1, 1]))).toBe(
      "newer_version",
    );
    expect(codeOf(envelope(GOOD.subarray(5), [0x52, 0x47, 0x43, 0xff, 0xff]))).toBe(
      "newer_version",
    );
  });

  it("returns newer_version before it reads an empty, corrupt, or bomb payload", () => {
    const newer = [0x52, 0x47, 0x43, FORMAT_VERSION + 1, 0];
    expect(codeOf(envelope(new Uint8Array(0), newer))).toBe("newer_version");
    expect(codeOf(envelope(new Uint8Array(30).fill(0xff), newer))).toBe("newer_version");
    expect(codeOf(envelope(BOMB, newer))).toBe("newer_version");
  });
});

describe("decodeCartridge: guard 5, the inflate", () => {
  it("returns bad_data for an empty payload", () => {
    expect(codeOf(envelope(new Uint8Array(0)))).toBe("bad_data");
    expect(codeOf(toShareText(envelope(new Uint8Array(0))))).toBe("bad_data");
  });

  it("returns bad_data for a corrupt payload", () => {
    expect(codeOf(envelope(new Uint8Array(60).fill(0xff)))).toBe("bad_data");
  });

  it("returns bad_data for a truncated payload", () => {
    const half = GOOD.subarray(0, 5 + Math.floor((GOOD.length - 5) / 2));
    expect(codeOf(half)).toBe("bad_data");
    expect(codeOf(toShareText(half))).toBe("bad_data");
  });

  it("returns too_large for a 4,000,000-byte bomb that is also not JSON", () => {
    expect(codeOf(envelope(BOMB))).toBe("too_large");
    expect(codeOf(toShareText(envelope(BOMB)))).toBe("too_large");
  });

  it("returns too_large for valid JSON padded with spaces past the decompressed cap", () => {
    const json = encoder.encode(JSON.stringify({ recipe: seed() }));
    const padded = new Uint8Array(DECOMPRESSED_MAX + 1).fill(0x20);
    padded.set(json, 0);
    expect(codeOf(packBytes(padded))).toBe("too_large");
  });

  it("lets output of exactly the decompressed cap through to the next guard", () => {
    // A NUL run is not JSON, so the JSON guard answers bad_data. One more byte is too_large.
    expect(codeOf(packBytes(new Uint8Array(DECOMPRESSED_MAX)))).toBe("bad_data");
    expect(codeOf(packBytes(new Uint8Array(DECOMPRESSED_MAX + 1)))).toBe("too_large");
  });

  it("accepts good JSON padded with spaces to exactly the decompressed cap", () => {
    // The size check on the recipe uses its canonical length, not the padded length.
    const json = encoder.encode(JSON.stringify({ recipe: seed() }));
    const padded = new Uint8Array(DECOMPRESSED_MAX).fill(0x20);
    padded.set(json, 0);
    expect(decodeOk(packBytes(padded)).id).toBe(decodeOk(GOOD).id);
  });
});

describe("decodeCartridge: guard 6, the JSON and the cartridge shape", () => {
  it("returns bad_data for a BOM in front of good JSON", () => {
    const json = encoder.encode(JSON.stringify({ recipe: seed() }));
    const withBom = new Uint8Array(json.length + 3);
    withBom.set([0xef, 0xbb, 0xbf], 0);
    withBom.set(json, 3);
    expect(codeOf(packBytes(withBom))).toBe("bad_data");
  });

  it("returns bad_data for invalid UTF-8 inside otherwise good JSON", () => {
    const prefix = '"title":"';
    const text = JSON.stringify({ recipe: { ...seed(), title: "QQQQ" } });
    const marked = encoder.encode(text);
    // The recipe is ASCII up to the title, so a character index is also a byte index.
    const at = text.indexOf(prefix) + prefix.length;
    expect(at).toBeGreaterThan(prefix.length);
    expect(encoder.encode(text.slice(0, at)).length).toBe(at);
    const broken: number[][] = [
      [0xc3, 0x28], // a lead byte followed by a non-continuation byte
      [0xff, 0xfe],
      [0xc0, 0xaf], // an overlong form
      [0xed, 0xa0, 0x80], // an encoded surrogate
      [0xe2, 0x82], // a cut multi-byte sequence
    ];
    for (const replacement of broken) {
      const bytes = Uint8Array.from([
        ...marked.subarray(0, at),
        ...replacement,
        ...marked.subarray(at + 3),
      ]);
      expect(codeOf(packBytes(bytes))).toBe("bad_data");
    }
  });

  it("returns bad_data for invalid UTF-8 that also holds a newer schema version", () => {
    const marked = encoder.encode(JSON.stringify({ recipe: { ...seed(), schemaVersion: 2 } }));
    const bytes = Uint8Array.from([...marked, 0xff]);
    expect(codeOf(packBytes(bytes))).toBe("bad_data");
  });

  it("returns bad_data for text that is not JSON", () => {
    for (const text of ["", "{", "}", "not json", `{"recipe":${RECIPE_JSON}`, "{'recipe':{}}"]) {
      expect(codeOf(packText(text))).toBe("bad_data");
    }
  });

  it("returns bad_data when the JSON is not a plain object", () => {
    for (const text of ["null", "[]", "42", '"text"', "true", `[${RECIPE_JSON}]`]) {
      expect(codeOf(packText(text))).toBe("bad_data");
    }
  });

  it("returns bad_data when recipe is missing, even with a lineage", () => {
    expect(codeOf(packText("{}"))).toBe("bad_data");
    expect(codeOf(packText(`{"lineage":${lineageJson({})}}`))).toBe("bad_data");
    expect(codeOf(packText(`{"Recipe":${RECIPE_JSON}}`))).toBe("bad_data");
  });

  it("returns bad_data for any key other than recipe and lineage", () => {
    expect(codeOf(packText(`{"recipe":${RECIPE_JSON},"extra":1}`))).toBe("bad_data");
    expect(
      codeOf(packText(`{"recipe":${RECIPE_JSON},"lineage":${lineageJson({})},"extra":null}`)),
    ).toBe("bad_data");
  });

  it("returns bad_data for a __proto__ key and leaves Object.prototype alone", () => {
    expect(codeOf(packText(`{"__proto__":{"polluted":true},"recipe":${RECIPE_JSON}}`))).toBe(
      "bad_data",
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("returns bad_data for a lineage that is present but null", () => {
    expect(codeOf(packText(`{"recipe":${RECIPE_JSON},"lineage":null}`))).toBe("bad_data");
  });

  it("returns bad_data for every lineage that is not { parentId, rootId, generation }", () => {
    const lineages = [
      "[]",
      '"x"',
      "42",
      "{}",
      lineageJson({ generation: "0" }),
      lineageJson({ generation: "-1" }),
      lineageJson({ generation: "1.5" }),
      lineageJson({ generation: '"2"' }),
      lineageJson({ generation: "null" }),
      lineageJson({ generation: "9007199254740992" }),
      lineageJson({ generation: "1e400" }),
      lineageJson({ parentId: "short" }),
      lineageJson({ parentId: `${PARENT_ID}A` }),
      lineageJson({ rootId: "short" }),
      lineageJson({ rootId: `${ROOT_ID}A` }),
      lineageJson({ parentId: "AAECAwQFBgcICQoLDA0OD=" }),
      lineageJson({ rootId: "EBESExQVFhcYGRobHB0e+w" }),
      lineageJson({ parentId: 7 }),
      lineageJson({ rootId: null }),
      `{"parentId":"${PARENT_ID}","rootId":"${ROOT_ID}"}`,
      `{"rootId":"${ROOT_ID}","generation":2}`,
      `{"parentId":"${PARENT_ID}","rootId":"${ROOT_ID}","generation":2,"extra":1}`,
    ];
    for (const lineage of lineages) {
      expect(codeOf(packText(`{"recipe":${RECIPE_JSON},"lineage":${lineage}}`))).toBe("bad_data");
    }
  });

  it("returns bad_data for a bad lineage even when the recipe is invalid or newer", () => {
    const bad = lineageJson({ generation: "0" });
    expect(codeOf(packText(`{"recipe":{},"lineage":${bad}}`))).toBe("bad_data");
    expect(codeOf(packText(`{"recipe":{"schemaVersion":2},"lineage":${bad}}`))).toBe("bad_data");
    expect(codeOf(packText(`{"recipe":5,"extra":1}`))).toBe("bad_data");
  });

  it("accepts lineage generations from 1 to Number.MAX_SAFE_INTEGER", () => {
    for (const generation of ["1", "2", "9007199254740991"]) {
      const text = `{"recipe":${RECIPE_JSON},"lineage":${lineageJson({ generation })}}`;
      const decoded = decodeOk(packText(text));
      expect(decoded.cartridge.lineage?.generation).toBe(Number(generation));
    }
  });

  it("accepts a cartridge with no lineage key", () => {
    expect(decodeOk(packText(`{"recipe":${RECIPE_JSON}}`)).cartridge.lineage).toBeUndefined();
  });
});

describe("decodeCartridge: guard 7, a newer schema or engine version", () => {
  // Over-long arrays make validateRecipe stop at its shape stage, before the version stage.
  const overLong = Array.from({ length: 100 }, () => 0);

  it("returns newer_version for a newer schemaVersion", () => {
    expect(codeOf(packJson({ recipe: { ...seed(), schemaVersion: 2 } }))).toBe("newer_version");
    expect(codeOf(packJson({ recipe: { ...seed(), schemaVersion: 1_000_000 } }))).toBe(
      "newer_version",
    );
  });

  it("returns newer_version for a newer engineVersion", () => {
    expect(codeOf(packJson({ recipe: { ...seed(), engineVersion: 2 } }))).toBe("newer_version");
  });

  it("returns newer_version for a newer schema version with an over-long array", () => {
    const recipe = { ...seed(), schemaVersion: 2, rules: overLong };
    // Without the version probe, the schema would report the array first.
    expect(schemaCodes(recipe).some((code) => code.startsWith("newer_"))).toBe(false);
    expect(codeOf(packJson({ recipe }))).toBe("newer_version");
  });

  it("returns newer_version for a newer engine version with an over-long array", () => {
    const recipe = { ...seed(), engineVersion: 2, entityDefs: overLong };
    expect(schemaCodes(recipe).some((code) => code.startsWith("newer_"))).toBe(false);
    expect(codeOf(packJson({ recipe }))).toBe("newer_version");
  });

  it("returns newer_version for a newer version with other schema errors and unknown keys", () => {
    const recipe = { ...seed(), schemaVersion: 2, title: "x".repeat(21), extra: true };
    expect(codeOf(packJson({ recipe }))).toBe("newer_version");
    expect(codeOf(packJson({ recipe: { schemaVersion: 2 } }))).toBe("newer_version");
  });

  it("returns newer_version when both versions are newer", () => {
    expect(codeOf(packJson({ recipe: { ...seed(), schemaVersion: 3, engineVersion: 3 } }))).toBe(
      "newer_version",
    );
  });

  it("returns invalid, not newer_version, for versions that are not newer numbers", () => {
    const cases: Record<string, unknown>[] = [
      { ...seed(), schemaVersion: "2" },
      { ...seed(), engineVersion: "2" },
      { ...seed(), schemaVersion: 0 },
      { ...seed(), schemaVersion: 1.5 },
      { ...seed(), engineVersion: null },
      { ...seed(), schemaVersion: [2] },
      { ...seed(), schemaVersion: { n: 2 } },
    ];
    for (const recipe of cases) {
      expect(codeOf(packJson({ recipe }))).toBe("invalid");
    }
  });

  it("returns invalid for an over-long array when the versions are current", () => {
    const recipe = { ...seed(), rules: overLong };
    const error = decodeFail(packJson({ recipe }));
    expect(error.code).toBe("invalid");
    expect(error.errors?.map((e) => e.code)).toEqual(schemaCodes(recipe));
  });

  it("returns invalid when the recipe is not an object", () => {
    for (const recipe of [null, 5, "text", [], [seed()], true]) {
      expect(codeOf(packJson({ recipe }))).toBe("invalid");
    }
  });

  it("returns invalid for a recipe with no versions at all", () => {
    const { schemaVersion: _a, engineVersion: _b, ...rest } = seed();
    expect(codeOf(packJson({ recipe: rest }))).toBe("invalid");
  });
});

describe("decodeCartridge: guard 8, the schema check", () => {
  it("returns invalid with the schema errors in the order validateRecipe gives them", () => {
    const recipe = { ...seed(), engine: "battle", title: "x".repeat(21) };
    const expected = validateRecipe(recipe, DECODE_LIKE_CTX);
    expect(expected.ok).toBe(false);
    if (expected.ok) {
      return;
    }
    expect(expected.error.length).toBeGreaterThanOrEqual(2);
    const error = decodeFail(packJson({ recipe }));
    expect(error.code).toBe("invalid");
    expect(error.errors).toEqual(expected.error);
  });

  it("keeps the same two errors in the same order when the JSON keys are written in another order", () => {
    const recipe = { ...seed(), engine: "battle", title: "x".repeat(21) };
    const swapped = Object.fromEntries(Object.entries(recipe).reverse());
    const expected = validateRecipe(swapped, DECODE_LIKE_CTX);
    expect(expected.ok).toBe(false);
    if (expected.ok) {
      return;
    }
    expect(expected.error.length).toBeGreaterThanOrEqual(2);
    const error = decodeFail(packJson({ recipe: swapped }));
    expect(error.errors).toEqual(expected.error);
  });

  it("returns invalid for an empty recipe object with the schema's own errors", () => {
    const error = decodeFail(packJson({ recipe: {} }));
    expect(error.code).toBe("invalid");
    expect(error.errors?.map((e) => e.code)).toEqual(schemaCodes({}));
    expect(error.errors?.length).toBeGreaterThan(0);
  });

  it("does not run the compressed size check: a cartridge under the cap decodes", () => {
    for (const name of [
      "cat-pizza-race",
      "crypt-crawler",
      "falling-pumpkins",
      "haunted-forest-runner",
    ]) {
      expect(decodeCartridge(packJson({ recipe: seed(name) })).ok).toBe(true);
    }
  });
});

describe("decodeCartridge: never throws", () => {
  it("returns one code of the closed set for a hostile sweep", () => {
    const deep = `{"recipe":{"a":${"[".repeat(20_000)}${"]".repeat(20_000)}}}`;
    const sweep: unknown[] = [
      undefined,
      null,
      0,
      "",
      "\u0000",
      "\ud800",
      "A".repeat(10_000),
      new Uint8Array(0),
      new Uint8Array(1),
      new Uint8Array(5).fill(0xff),
      GOOD.subarray(0, 1),
      GOOD.subarray(0, 4),
      GOOD.subarray(0, 5),
      GOOD.subarray(0, 6),
      GOOD.subarray(0, GOOD.length - 1),
      envelope(BOMB),
      packText(deep),
      packText('{"recipe":{"__proto__":{"x":1}}}'),
      packText(`{"recipe":${RECIPE_JSON.replace('"title"', '"__proto__"')}}`),
    ];
    for (const input of sweep) {
      expect(() => decodeCartridge(input as never)).not.toThrow();
      const result = decodeCartridge(input as never);
      if (!result.ok) {
        expect(CLOSED_SET).toContain(result.error.code);
        expect(result.error.errors !== undefined).toBe(result.error.code === "invalid");
      }
    }
  });

  it("flips each byte of a real envelope and still returns a result from the closed set", () => {
    for (let i = 0; i < GOOD.length; i += 7) {
      const flipped = Uint8Array.from(GOOD);
      flipped[i] = (flipped[i] ?? 0) ^ 0xff;
      const result = decodeCartridge(flipped);
      if (!result.ok) {
        expect(CLOSED_SET).toContain(result.error.code);
      }
    }
  });
});

describe("public exports of task 1.4", () => {
  it("exports decodeCartridge from the package entry point and keeps inflateCapped internal", () => {
    expect(api.decodeCartridge).toBe(decodeCartridge);
    expect("inflateCapped" in api).toBe(false);
  });

  it("exports the share-link helpers and caps from the package entry point", () => {
    expect(typeof api.buildFragmentLink).toBe("function");
    expect(typeof api.parseFragmentHash).toBe("function");
    expect(typeof api.shareDecision).toBe("function");
    expect(api.FRAGMENT_LINK_MAX_CHARS).toBe(8_000);
    expect(api.QR_MAX_LINK_CHARS).toBe(1_800);
    expect(api.SHARE_TEXT_MAX_CHARS).toBe(87_382);
  });
});
