// Feature: avatar from a vision model. The parser is the only gate between a model's reply and a sprite.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  COLOR_WORDS,
  cleanTraits,
  DEFAULT_TRAITS,
  HAIR_STYLES,
  MARKINGS,
  parseAvatarTraits,
  SKINS,
  SUBJECTS,
  shadeOfColor,
  TOPS,
} from "./avatar-traits";

describe("parseAvatarTraits", () => {
  it("reads a clean JSON reply", () => {
    const t = parseAvatarTraits(
      '{"subject":"human","hair":"curly","hairColor":"black","skin":"dark","beard":true,"glasses":false,"top":"hoodie","topColor":"gray"}',
    );
    expect(t).toMatchObject({
      subject: "human",
      hair: "curly",
      hairColor: "black",
      skin: "dark",
      beard: true,
      glasses: false,
      top: "hoodie",
      topColor: "gray",
    });
  });

  it("finds the object inside prose and a code fence", () => {
    const reply =
      'Sure! Here you go:\n```json\n{"subject": "cat", "fur": "orange", "markings": "striped"}\n```\nHope that helps {not json}';
    expect(parseAvatarTraits(reply)).toMatchObject({
      subject: "cat",
      fur: "orange",
      markings: "stripes",
    });
  });

  it("accepts synonyms and phrases", () => {
    const t = parseAvatarTraits({
      type: "Person",
      hair_style: "wavy",
      hair_color: "Dark Brown",
      top: "sweatshirt",
      beard: "yes",
    });
    expect(t).toMatchObject({
      subject: "human",
      hair: "curly",
      hairColor: "brown",
      top: "hoodie",
      beard: true,
    });
    expect(parseAvatarTraits({ subject: "kitten", fur: "grey" })).toMatchObject({
      subject: "cat",
      fur: "gray",
    });
  });

  it("falls back to defaults for unknown values, and to 'other' for an unknown subject", () => {
    const t = parseAvatarTraits({ subject: "dragon", hair: "mohawk", hairColor: "rainbow" });
    expect(t).toMatchObject({
      subject: "other",
      hair: DEFAULT_TRAITS.hair,
      hairColor: DEFAULT_TRAITS.hairColor,
    });
  });

  it("returns null when there is no object or no subject", () => {
    for (const bad of [
      "",
      "no json here",
      "{broken",
      "[]",
      "null",
      42,
      null,
      undefined,
      { hair: "short" },
    ]) {
      expect(parseAvatarTraits(bad)).toBeNull();
    }
  });

  it("drops every key it does not know, so model text cannot travel on", () => {
    const t = parseAvatarTraits({
      subject: "human",
      name: "Alice Smith",
      note: "<script>",
      say: "hi",
    });
    expect(Object.keys(t ?? {}).sort()).toEqual(Object.keys(DEFAULT_TRAITS).sort());
    expect(JSON.stringify(t)).not.toContain("Alice");
  });

  it("never throws and always gives listed values, for any input", () => {
    fc.assert(
      fc.property(fc.anything(), (reply) => {
        const t = parseAvatarTraits(reply);
        if (t === null) return;
        expect(SUBJECTS).toContain(t.subject);
        expect(HAIR_STYLES).toContain(t.hair);
        expect(COLOR_WORDS).toContain(t.hairColor);
        expect(SKINS).toContain(t.skin);
        expect(TOPS).toContain(t.top);
        expect(COLOR_WORDS).toContain(t.topColor);
        expect(COLOR_WORDS).toContain(t.fur);
        expect(MARKINGS).toContain(t.markings);
        expect(typeof t.beard).toBe("boolean");
        expect(typeof t.glasses).toBe("boolean");
      }),
      { numRuns: 300 },
    );
  });

  it("survives hostile objects (throwing getters, deep nesting)", () => {
    const hostile = {
      get subject(): string {
        throw new Error("boom");
      },
    };
    expect(() => parseAvatarTraits(hostile)).not.toThrow();
    expect(parseAvatarTraits(hostile)).toBeNull();
    expect(() => parseAvatarTraits(`{"subject":"cat"${',"a":{'.repeat(5000)}`)).not.toThrow();
  });
});

describe("cleanTraits", () => {
  it("returns equal traits for valid input", () => {
    const t = { ...DEFAULT_TRAITS, hair: "long", beard: true } as const;
    expect(cleanTraits(t)).toEqual(t);
  });

  it("repairs junk to a valid trait set", () => {
    expect(cleanTraits(null)).toEqual(DEFAULT_TRAITS);
    expect(cleanTraits({ hair: "nope", beard: 7 })).toEqual(DEFAULT_TRAITS);
    const hostile = {
      get hair(): string {
        throw new Error("boom");
      },
    };
    expect(cleanTraits(hostile)).toEqual(DEFAULT_TRAITS);
  });
});

describe("shadeOfColor", () => {
  it("maps every color word to a visible shade, dark words to 3 and light words to 1", () => {
    for (const w of COLOR_WORDS) expect([1, 2, 3]).toContain(shadeOfColor(w));
    expect(shadeOfColor("black")).toBe(3);
    expect(shadeOfColor("white")).toBe(1);
  });
});
