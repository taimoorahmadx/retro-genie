// D-112: the optional genie metadata on the cartridge envelope.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { toShareText } from "./base64url";
import { canonicalize } from "./canonicalize";
import { cartridgeId } from "./cartridge-id";
import { decodeCartridge } from "./decode";
import { encodeCartridge } from "./encode";
import { buildEnvelope } from "./envelope";
import { type Cartridge, GENIE_FORM_MAX_BYTES } from "./types";

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)), "utf8"));
const base = fixture("golden-cartridge.json") as Cartridge;
const golden = fixture("golden.json") as { shareText: string; id: string };
const plain: Cartridge = { recipe: base.recipe };

const encodeOk = (cartridge: unknown) => {
  const result = encodeCartridge(cartridge);
  if (!result.ok) throw new Error(`encode failed: ${result.error.code}`);
  return result.value;
};
const decodeOk = (bytes: Uint8Array) => {
  const result = decodeCartridge(bytes);
  if (!result.ok) throw new Error(`decode failed: ${result.error.code}`);
  return result.value;
};
// Builds an envelope from raw JSON, so a test can carry meta that encode would refuse to write.
const rawEnvelope = (value: unknown): Uint8Array => {
  const canonical = canonicalize(value);
  if (!canonical.ok) throw new Error("not canonical");
  return buildEnvelope(canonical.value);
};

describe("genie meta round trip", () => {
  it("keeps origin, seed and form", () => {
    const genie = { origin: "genie", seed: 4242, form: { archetype: "catcher", hero: "frog" } };
    const { bytes } = encodeOk({ ...plain, genie });
    expect(decodeOk(bytes).cartridge.genie).toEqual(genie);
  });
  it("keeps meta that has no form", () => {
    const genie = { origin: "genie", seed: 0xffff_ffff };
    const { bytes } = encodeOk({ ...plain, genie });
    expect(decodeOk(bytes).cartridge.genie).toEqual(genie);
  });
  it("keeps meta next to a lineage", () => {
    const genie = { origin: "genie", seed: 7 };
    const { bytes } = encodeOk({ ...base, genie });
    const decoded = decodeOk(bytes).cartridge;
    expect(decoded.lineage).toEqual(base.lineage);
    expect(decoded.genie).toEqual(genie);
  });
});

describe("invalid genie meta", () => {
  const bad: readonly unknown[] = [
    { origin: "human", seed: 1 },
    { origin: "genie", seed: -1 },
    { origin: "genie", seed: 1.5 },
    { origin: "genie", seed: 2 ** 32 },
    { origin: "genie" },
    { origin: "genie", seed: 1, extra: true },
    "genie",
    null,
    [],
  ];
  it.each(bad)("is dropped on decode while the cartridge loads: %j", (genie) => {
    const decoded = decodeOk(rawEnvelope({ recipe: base.recipe, genie }));
    expect(decoded.cartridge.genie).toBeUndefined();
    expect(decoded.cartridge.recipe.templateId).toBe(base.recipe.templateId);
  });
  it.each(bad)("is dropped on encode while the cartridge is written: %j", (genie) => {
    const { bytes, id } = encodeOk({ ...plain, genie });
    expect(decodeOk(bytes).cartridge.genie).toBeUndefined();
    expect(id).toBe(encodeOk(plain).id);
  });
  it("drops an oversize form and keeps origin and seed", () => {
    const form = { text: "x".repeat(GENIE_FORM_MAX_BYTES) };
    const { bytes } = encodeOk({ ...plain, genie: { origin: "genie", seed: 9, form } });
    expect(decodeOk(bytes).cartridge.genie).toEqual({ origin: "genie", seed: 9 });
    const raw = decodeOk(
      rawEnvelope({ recipe: base.recipe, genie: { origin: "genie", seed: 9, form } }),
    );
    expect(raw.cartridge.genie).toEqual({ origin: "genie", seed: 9 });
  });
  it("keeps a form at the limit", () => {
    const filler = "x".repeat(GENIE_FORM_MAX_BYTES - '{"t":""}'.length);
    const form = { t: filler };
    expect(canonicalize(form)).toMatchObject({ ok: true });
    const { bytes } = encodeOk({ ...plain, genie: { origin: "genie", seed: 1, form } });
    expect(decodeOk(bytes).cartridge.genie?.form).toEqual(form);
  });
  it("drops a form that is not an object", () => {
    const decoded = decodeOk(
      rawEnvelope({ recipe: base.recipe, genie: { origin: "genie", seed: 3, form: [1] } }),
    );
    expect(decoded.cartridge.genie).toEqual({ origin: "genie", seed: 3 });
  });
});

describe("cartridges without genie meta", () => {
  it("encode to the pinned golden bytes and id", () => {
    const { bytes, id } = encodeOk(base);
    expect(toShareText(bytes)).toBe(golden.shareText);
    expect(id).toBe(golden.id);
  });
  it("decode with no genie key", () => {
    expect(Object.hasOwn(decodeOk(encodeOk(plain).bytes).cartridge, "genie")).toBe(false);
  });
});

describe("the cartridge id", () => {
  const genie = { origin: "genie", seed: 11, form: { a: 1 } };
  it("is not changed by meta", () => {
    const withMeta = encodeOk({ ...base, genie });
    expect(withMeta.id).toBe(golden.id);
    expect(decodeOk(withMeta.bytes).id).toBe(golden.id);
  });
  it("is the same through cartridgeId", () => {
    const id = cartridgeId({ ...base, genie } as Cartridge);
    expect(id).toEqual({ ok: true, value: golden.id });
  });
});

describe("size", () => {
  it("counts the meta in the envelope bytes", () => {
    const small = encodeOk(plain).bytes.length;
    const form = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`k${i}`, `v${i * 7919}`]),
    );
    const big = encodeOk({ ...plain, genie: { origin: "genie", seed: 5, form } }).bytes.length;
    expect(big).toBeGreaterThan(small);
  });
});
