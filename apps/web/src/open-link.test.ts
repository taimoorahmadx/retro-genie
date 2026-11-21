// Tests for the open-link controller (design C9). Every effect is a fake; nothing boots.
// Spec: cartridge-format, task 1.7. Requirements 3.9, 3.10, 4.6 to 4.9, 4.12.
import {
  buildFragmentLink,
  cartridgeId,
  decodeCartridge,
  encodeCartridge,
  toShareText,
} from "@retrogenie/cartridge";
import type { ValidRecipe } from "@retrogenie/schema";
import { describe, expect, it, vi } from "vitest";
import { SEED_NOT_FOUND } from "./cartridge-lines";
import { failedButtons, type OpenLinkDeps, openLink, previewButtons } from "./open-link";
import { listShelf, type ShelfStorage, saveToShelf } from "./shelf";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

const PATH_AND_SEARCH = "/play?mode=a&x=1";
const BROKEN_LINE = "This cartridge is broken or too big. Try a new link?";
const NEWER_LINE = "Update the app to play this cartridge.";

const seed = loadLegacySeeds().seeds.find((entry) => entry.id === "crypt-crawler");
if (!seed) throw new Error("seed crypt-crawler is missing");

const encoded = encodeCartridge({ recipe: seed.recipe });
if (!encoded.ok) throw new Error("seed must encode");
const envelopeBytes = encoded.value.bytes;
const encodedId = encoded.value.id;
const shareText = toShareText(envelopeBytes);
const goodHash = `#c=${shareText}`;

// A legal envelope that claims a format version this app does not know.
function newerVersionHash(): string {
  const bytes = new Uint8Array(envelopeBytes);
  bytes[3] = 2;
  return `#c=${toShareText(bytes)}`;
}

function setup(hash: string, overrides: Partial<OpenLinkDeps> = {}) {
  const replaceUrl = vi.fn<(url: string) => void>();
  const decode = vi.fn((input: string) => decodeCartridge(input));
  const link = openLink({
    hash,
    pathAndSearch: PATH_AND_SEARCH,
    decode,
    replaceUrl,
    ...overrides,
  });
  return { link, replaceUrl, decode };
}

function memoryStorage(): ShelfStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
    keys: () => [...data.keys()],
  };
}

describe("the buttons", () => {
  it("the preview has exactly Play, Save to shelf, and Close (R4.6)", () => {
    expect(previewButtons()).toEqual(["Play", "Save to shelf", "Close"]);
  });

  it("the failure line has exactly Close (R4.8)", () => {
    expect(failedButtons()).toEqual(["Close"]);
  });
});

describe("no fragment", () => {
  it.each([
    ["an empty hash", ""],
    ["a bare #", "#"],
    ["another fragment", "#other=1"],
  ])("%s is idle and touches nothing", (_name, hash) => {
    const { link, replaceUrl, decode } = setup(hash);
    expect(link.state).toEqual({ kind: "idle" });
    expect(decode).not.toHaveBeenCalled();
    expect(replaceUrl).not.toHaveBeenCalled();
    expect(link.play()).toBeNull();
  });
});

describe("a good link", () => {
  it("is a preview of the decoded cartridge, with nothing booted", () => {
    const { link, decode } = setup(goodHash);
    expect(link.state.kind).toBe("preview");
    if (link.state.kind === "preview") {
      expect(link.state.cartridge.recipe.title).toBe(seed.recipe.title);
      expect(link.state.id).toBe(encodedId);
    }
    expect(decode).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenCalledWith(shareText);
  });

  it("returns the cartridge from play() once and null after (R4.7)", () => {
    const { link } = setup(goodHash);
    const first = link.play();
    expect(first?.recipe.title).toBe(seed.recipe.title);
    expect(link.play()).toBeNull();
    expect(link.play()).toBeNull();
  });

  it("removes the fragment once, with the path and search only (R4.9)", () => {
    const { replaceUrl } = setup(goodHash);
    expect(replaceUrl).toHaveBeenCalledTimes(1);
    expect(replaceUrl).toHaveBeenCalledWith(PATH_AND_SEARCH);
  });

  it("swallows a replaceUrl that throws and still shows the preview", () => {
    const { link } = setup(goodHash, {
      replaceUrl: () => {
        throw new Error("sandboxed");
      },
    });
    expect(link.state.kind).toBe("preview");
    expect(link.play()).not.toBeNull();
  });

  it("keeps the preview after the player saves the whole cartridge to the shelf (R4.12)", () => {
    const { link } = setup(goodHash);
    const state = link.state;
    if (state.kind !== "preview") throw new Error("expected a preview");
    const storage = memoryStorage();
    expect(saveToShelf(storage, state.cartridge)).toEqual({ ok: true, value: state.id });
    expect(listShelf(storage).entries).toHaveLength(1);
    expect(link.state.kind).toBe("preview");
    expect(link.play()).not.toBeNull();
  });
});

describe("dismiss (Close)", () => {
  it("from a preview gives idle, and a later play() boots nothing", () => {
    const { link } = setup(goodHash);
    link.dismiss();
    expect(link.state).toEqual({ kind: "idle" });
    expect(link.play()).toBeNull();
  });

  it("from a failure line gives idle", () => {
    const { link } = setup("#c=");
    expect(link.state.kind).toBe("failed");
    link.dismiss();
    expect(link.state).toEqual({ kind: "idle" });
    expect(link.play()).toBeNull();
  });

  it("from idle is harmless", () => {
    const { link } = setup("");
    expect(() => link.dismiss()).not.toThrow();
    expect(link.state).toEqual({ kind: "idle" });
  });

  it("twice is harmless", () => {
    const { link } = setup(goodHash);
    link.dismiss();
    expect(() => link.dismiss()).not.toThrow();
    expect(link.state).toEqual({ kind: "idle" });
    expect(link.play()).toBeNull();
  });

  it("after play() does not boot a second time", () => {
    const { link } = setup(goodHash);
    expect(link.play()).not.toBeNull();
    link.dismiss();
    expect(link.play()).toBeNull();
  });

  it("saves nothing and does not touch the address again", () => {
    const { link, replaceUrl, decode } = setup(goodHash);
    link.dismiss();
    expect(replaceUrl).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenCalledTimes(1);
  });
});

describe("a link that cannot be opened", () => {
  const cases: ReadonlyArray<readonly [string, () => string, string]> = [
    ["an empty #c=", () => "#c=", BROKEN_LINE],
    ["garbage text", () => "#c=!!!not base64!!!", BROKEN_LINE],
    ["bytes that are not a cartridge", () => "#c=AAAA", BROKEN_LINE],
    ["a newer format version", newerVersionHash, NEWER_LINE],
  ];

  it.each(cases)("%s shows the exact friendly line and no cartridge", (_name, hash, line) => {
    const { link, replaceUrl } = setup(hash());
    expect(link.state).toEqual({ kind: "failed", line });
    expect("cartridge" in link.state).toBe(false);
    expect(link.play()).toBeNull();
    expect(replaceUrl).toHaveBeenCalledTimes(1);
    expect(replaceUrl).toHaveBeenCalledWith(PATH_AND_SEARCH);
  });

  it("swallows a replaceUrl that throws and still shows the line", () => {
    const { link } = setup("#c=", {
      replaceUrl: () => {
        throw new Error("sandboxed");
      },
    });
    expect(link.state).toEqual({ kind: "failed", line: BROKEN_LINE });
  });

  it("never shows a code, a stack, or cartridge text in the line", () => {
    const { link } = setup("#c=!!!");
    if (link.state.kind !== "failed") throw new Error("expected a failure");
    expect(link.state.line).not.toMatch(/bad_encoding|too_large|not_a_cartridge|Error/);
  });
});

describe("building the link the player opens", () => {
  it("opens the link that buildFragmentLink makes", () => {
    const url = buildFragmentLink("https://example.com/play", shareText);
    const { link } = setup(url.slice(url.indexOf("#")));
    expect(link.state.kind).toBe("preview");
  });
});

// Seed links (#seed=). Spec: arcade-shelf, task 4.4. Requirements 6.2 to 6.5; design C9.
// templates/shelf is filled later, so a frozen legacy recipe stands in for a shipped game.
describe("seed links", () => {
  const SHIPPED_ID = "crypt-crawler";
  const shippedRecipe: ValidRecipe = seed.recipe;
  // A Map, as the design says: "__proto__" and "constructor" are plain misses.
  const shippedMap = new Map<string, ValidRecipe>([[SHIPPED_ID, shippedRecipe]]);
  const findSeed = vi.fn((shelfId: string): ValidRecipe | null => shippedMap.get(shelfId) ?? null);
  const seedHash = `#seed=${SHIPPED_ID}`;

  function seedSetup(hash: string, overrides: Partial<OpenLinkDeps> = {}) {
    findSeed.mockClear();
    return setup(hash, { findSeed, ...overrides });
  }

  describe("a shipped id", () => {
    it("is a preview of { recipe } with no lineage and the id from cartridgeId (R6.2)", () => {
      const { link, decode } = seedSetup(seedHash);
      expect(link.state.kind).toBe("preview");
      if (link.state.kind !== "preview") return;
      expect(link.state.cartridge).toEqual({ recipe: shippedRecipe });
      expect("lineage" in link.state.cartridge).toBe(false);
      const expectedId = cartridgeId({ recipe: shippedRecipe });
      if (!expectedId.ok) throw new Error("a shipped recipe must have an id");
      expect(link.state.id).toBe(expectedId.value);
      expect(findSeed).toHaveBeenCalledWith(SHIPPED_ID);
      // A seed link never goes through the cartridge decoder.
      expect(decode).not.toHaveBeenCalled();
    });

    it("hands the cartridge over from play() once and never again (R6.2)", () => {
      const { link } = seedSetup(seedHash);
      expect(link.play()).toEqual({ recipe: shippedRecipe });
      expect(link.play()).toBeNull();
    });

    it("boots nothing until play() is called (R6.2)", () => {
      const { link } = seedSetup(seedHash);
      expect(link.state.kind).toBe("preview");
      link.dismiss();
      expect(link.state).toEqual({ kind: "idle" });
      expect(link.play()).toBeNull();
    });

    it("removes the fragment once, with the path and search only (R6.5)", () => {
      const { replaceUrl } = seedSetup(seedHash);
      expect(replaceUrl).toHaveBeenCalledTimes(1);
      expect(replaceUrl).toHaveBeenCalledWith(PATH_AND_SEARCH);
    });

    it("swallows a replaceUrl that throws and still shows the preview (R6.5)", () => {
      const { link } = seedSetup(seedHash, {
        replaceUrl: () => {
          throw new Error("sandboxed");
        },
      });
      expect(link.state.kind).toBe("preview");
      expect(link.play()).not.toBeNull();
    });

    it("keeps the preview after Save to shelf stores it as an ordinary cartridge", () => {
      const { link } = seedSetup(seedHash);
      const state = link.state;
      if (state.kind !== "preview") throw new Error("expected a preview");
      const storage = memoryStorage();
      expect(saveToShelf(storage, state.cartridge)).toEqual({ ok: true, value: state.id });
      expect(link.state.kind).toBe("preview");
      expect(link.play()).not.toBeNull();
    });

    it("accepts an id of exactly idLengthMax characters that the lookup knows", () => {
      const longId = "a".repeat(24);
      const { link } = setup(`#seed=${longId}`, {
        findSeed: (shelfId) => (shelfId === longId ? shippedRecipe : null),
      });
      expect(link.state.kind).toBe("preview");
    });
  });

  describe("a seed link that cannot open", () => {
    const failing: ReadonlyArray<readonly [string, string]> = [
      ["an empty id", ""],
      ["an upper-case id", "Haunted"],
      ["an id of 25 letters", "a".repeat(25)],
      ["a pattern id", "platform-coins"],
      ["an unshipped id", "unshipped-game"],
      ["__proto__", "__proto__"],
      ["constructor", "constructor"],
      ["an encoded space", "%20"],
      ["markup", "<script>"],
    ];

    it.each(failing)("%s gives failed with SEED_NOT_FOUND and one Close (R6.3)", (_name, text) => {
      const { link, replaceUrl, decode } = seedSetup(`#seed=${text}`);
      expect(link.state).toEqual({ kind: "failed", line: SEED_NOT_FOUND });
      expect("cartridge" in link.state).toBe(false);
      expect(link.play()).toBeNull();
      expect(failedButtons()).toEqual(["Close"]);
      expect(decode).not.toHaveBeenCalled();
      // R6.5: the fragment leaves the address bar after a failure too.
      expect(replaceUrl).toHaveBeenCalledTimes(1);
      expect(replaceUrl).toHaveBeenCalledWith(PATH_AND_SEARCH);
    });

    it.each(failing.filter(([, text]) => text.length >= 3))(
      "%s never appears in the line (R6.3)",
      (_name, text) => {
        const { link } = seedSetup(`#seed=${text}`);
        if (link.state.kind !== "failed") throw new Error("expected a failure");
        expect(link.state.line).not.toContain(text);
        expect(link.state.line).toBe(SEED_NOT_FOUND);
      },
    );

    it("fails an empty id and an id over idLengthMax before any lookup", () => {
      const anything = vi.fn((_shelfId: string): ValidRecipe | null => shippedRecipe);
      for (const text of ["", "a".repeat(25), "a".repeat(500)]) {
        const { link } = setup(`#seed=${text}`, { findSeed: anything });
        expect(link.state).toEqual({ kind: "failed", line: SEED_NOT_FOUND });
      }
      expect(anything).not.toHaveBeenCalled();
    });

    it("fails every seed link when findSeed is absent (R6.3)", () => {
      const { link, replaceUrl, decode } = setup(seedHash);
      expect(link.state).toEqual({ kind: "failed", line: SEED_NOT_FOUND });
      expect(link.play()).toBeNull();
      expect(decode).not.toHaveBeenCalled();
      expect(replaceUrl).toHaveBeenCalledTimes(1);
      expect(replaceUrl).toHaveBeenCalledWith(PATH_AND_SEARCH);
    });

    it("swallows a replaceUrl that throws and still shows the line (R6.5)", () => {
      const { link } = seedSetup("#seed=nope", {
        replaceUrl: () => {
          throw new Error("sandboxed");
        },
      });
      expect(link.state).toEqual({ kind: "failed", line: SEED_NOT_FOUND });
    });

    it("gives idle after Close", () => {
      const { link } = seedSetup("#seed=nope");
      link.dismiss();
      expect(link.state).toEqual({ kind: "idle" });
      expect(link.play()).toBeNull();
    });

    it("leaves the shelf and the other cartridges untouched", () => {
      const storage = memoryStorage();
      const saved = saveToShelf(storage, { recipe: shippedRecipe });
      expect(saved.ok).toBe(true);
      const before = listShelf(storage);
      const { link } = seedSetup("#seed=nope");
      expect(link.state.kind).toBe("failed");
      expect(listShelf(storage)).toEqual(before);
      expect(link.play()).toBeNull();
    });

    it("never shows a code, a stack, or cartridge text in the line", () => {
      expect(SEED_NOT_FOUND).not.toMatch(/bad_encoding|too_large|not_a_cartridge|Error/);
    });
  });

  describe("hostile text after #seed= (R6.4)", () => {
    const hostile = [
      "",
      " ",
      "%",
      "%00",
      "\u0000",
      "\n",
      "..",
      "../../etc/passwd",
      "a/b",
      "a b",
      "a=b",
      "#seed=",
      "#c=AAAA",
      "constructor",
      "__proto__",
      "toString",
      "hasOwnProperty",
      "valueOf",
      "<script>alert(1)</script>",
      "javascript:alert(1)",
      "'; DROP TABLE seeds; --",
      "\u202e\u0000\ud800",
      "😀".repeat(40),
      "a".repeat(10_000),
      "-".repeat(24),
    ];

    it.each(hostile.map((text) => [text.slice(0, 20), text] as const))(
      "%j ends in a preview or the failed state and does not throw",
      (_label, text) => {
        const run = () => seedSetup(`#seed=${text}`);
        expect(run).not.toThrow();
        const { link } = run();
        expect(["preview", "failed"]).toContain(link.state.kind);
        expect(() => link.play()).not.toThrow();
        expect(() => link.dismiss()).not.toThrow();
      },
    );

    it("does not throw without findSeed either", () => {
      for (const text of hostile) {
        expect(() => setup(`#seed=${text}`)).not.toThrow();
      }
    });
  });

  describe("other fragments", () => {
    it.each([
      ["#seedx", "no equals sign"],
      ["#seed", "no equals sign"],
      ["#cx", "no equals sign"],
    ])("%s (%s) is idle and touches nothing", (hash) => {
      const { link, replaceUrl, decode } = seedSetup(hash);
      expect(link.state).toEqual({ kind: "idle" });
      expect(decode).not.toHaveBeenCalled();
      expect(replaceUrl).not.toHaveBeenCalled();
      expect(findSeed).not.toHaveBeenCalled();
    });

    it("a #c= link still decodes when findSeed is present, and never asks for a seed", () => {
      const { link, decode } = seedSetup(goodHash);
      expect(link.state.kind).toBe("preview");
      expect(decode).toHaveBeenCalledWith(shareText);
      expect(findSeed).not.toHaveBeenCalled();
    });
  });
});
