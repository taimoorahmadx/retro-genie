import {
  COLOR_WORDS,
  DEFAULT_TRAITS,
  HAIR_STYLES,
  MARKINGS,
  SKINS,
  SUBJECTS,
  TOPS,
} from "@retrogenie/camera";
import { describe, expect, it } from "vitest";
import { type Field, fieldsFor } from "./avatar-fields";

const all = (subject: (typeof SUBJECTS)[number]): readonly Field[] => fieldsFor(subject);
const optionsOf = (fields: readonly Field[], key: string): readonly string[] => {
  const f = fields.find((x) => x.key === key);
  return f?.kind === "choice" ? f.options.map((o) => String(o.value)) : [];
};

describe("avatar fields", () => {
  it("offers every option the camera package knows, so the form cannot drift from the art", () => {
    const person = all("human");
    expect(optionsOf(person, "subject")).toEqual([...SUBJECTS]);
    expect(optionsOf(person, "hair")).toEqual([...HAIR_STYLES]);
    expect(optionsOf(person, "hairColor")).toEqual([...COLOR_WORDS]);
    expect(optionsOf(person, "skin")).toEqual([...SKINS]);
    expect(optionsOf(person, "top")).toEqual([...TOPS]);
    expect(optionsOf(all("cat"), "markings")).toEqual([...MARKINGS]);
    expect(optionsOf(all("cat"), "fur")).toEqual([...COLOR_WORDS]);
  });

  it("always starts with the subject choice, and only shows controls that change the picture", () => {
    for (const subject of SUBJECTS) expect(all(subject)[0]?.key).toBe("subject");
    expect(all("human").map((f) => f.key)).toContain("beard");
    expect(all("cat").map((f) => f.key)).not.toContain("beard");
    expect(all("other").map((f) => f.key)).toEqual(["subject", "fur"]);
  });

  it("has a non-empty label for everything, and the defaults are among the options", () => {
    for (const subject of SUBJECTS) {
      for (const field of all(subject)) {
        expect(field.label.length).toBeGreaterThan(0);
        if (field.kind === "choice") {
          for (const option of field.options) expect(option.label.length).toBeGreaterThan(0);
          expect(field.options.map((o) => o.value)).toContain(DEFAULT_TRAITS[field.key]);
        }
      }
    }
  });
});
