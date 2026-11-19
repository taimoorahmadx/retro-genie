// Tests for spriteToEditOps: one case per error code, the error order, new tile ids, explicit
// slot ids, option shapes, the tile bank limit, hostile values, and input immutability.
// Spec: camera-to-sprite, task 1.4. Requirements 4.1 and 4.3 to 4.11, 4.13.
import { LIMITS } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import {
  type SpriteEditOp,
  type SpriteOpOptions,
  type SpriteRecipeView,
  spriteToEditOps,
} from "./sprite-ops";
import { CAMERA_ERROR_CODES, type SpriteSize, type SpriteTiles } from "./types";

type Asset = { id: string; kind: string };
type Slot = { id: string; frames: string[][] };
type ViewInit = {
  size?: 8 | 16;
  artSlot?: string;
  artSlots?: Slot[];
  assets?: Asset[];
};

const SLOT_IDS_4 = ["a_0", "a_1", "a_2", "a_3"];

const makeView = (init: ViewInit = {}): SpriteRecipeView => {
  const size = init.size ?? 8;
  return {
    player: { artSlot: init.artSlot ?? "hero_art", size },
    assets: init.assets ?? [],
    artSlots: init.artSlots ?? [
      { id: "hero_art", frames: [size === 8 ? ["old_0"] : SLOT_IDS_4, ["old_1"]] },
    ],
  };
};

// Each tile differs from the others, and every row differs inside one tile.
const makeTile = (seed: number): number[] =>
  Array.from({ length: 64 }, (_, i) => (i + (i >> 3) * seed + seed) % 4);

const makeTiles = (size: SpriteSize): SpriteTiles => ({
  size,
  tiles: Array.from({ length: size === 8 ? 1 : 4 }, (_, n) => makeTile(n + 1)),
});

const rowsOf = (tile: readonly number[]): string[] =>
  Array.from({ length: 8 }, (_, y) => tile.slice(y * 8, y * 8 + 8).join(""));

const tileAssets = (count: number, prefix = "t"): Asset[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}_${i}`, kind: "tile" }));

const call = (tiles: unknown, recipe: unknown, options?: unknown) =>
  spriteToEditOps(tiles as SpriteTiles, recipe as SpriteRecipeView, options as SpriteOpOptions);

const expectError = (result: ReturnType<typeof call>, code: string) => {
  expect(result).toEqual({ ok: false, error: { code } });
};

const okOps = (result: ReturnType<typeof call>): readonly SpriteEditOp[] => {
  if (!result.ok) throw new Error(`expected ok, got error ${result.error.code}`);
  return result.value;
};

const throwingGetter = (target: object, key: string): object => {
  Object.defineProperty(target, key, {
    enumerable: true,
    get() {
      throw new Error(`read of ${key}`);
    },
  });
  return target;
};

const deepFreeze = <T>(value: T): T => {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

describe("spriteToEditOps: ok results", () => {
  it("returns one add per tile and then one set for an 8 x 8 sprite", () => {
    const tiles = makeTiles(8);
    const view = makeView({ size: 8 });
    const result = call(tiles, view);
    expect(result).toEqual({
      ok: true,
      value: [
        {
          type: "add",
          path: ["assets"],
          entry: { id: "cam_0", kind: "tile", rows: rowsOf(tiles.tiles[0] ?? []) },
        },
        { type: "set", path: ["artSlots", "hero_art", "frames"], value: [["cam_0"]] },
      ],
    });
  });

  it("keeps Metasprite_Order for a 16 x 16 sprite and lists the ids in one frame", () => {
    const tiles = makeTiles(16);
    const ops = okOps(call(tiles, makeView({ size: 16 })));
    expect(ops).toHaveLength(5);
    for (let n = 0; n < 4; n++) {
      expect(ops[n]).toEqual({
        type: "add",
        path: ["assets"],
        entry: { id: `cam_${n}`, kind: "tile", rows: rowsOf(tiles.tiles[n] ?? []) },
      });
    }
    expect(ops[4]).toEqual({
      type: "set",
      path: ["artSlots", "hero_art", "frames"],
      value: [["cam_0", "cam_1", "cam_2", "cam_3"]],
    });
  });

  it("writes rows as 8 strings of 8 digits taken row by row", () => {
    const tile = Array.from({ length: 64 }, (_, i) => (i < 8 ? 3 : i % 8 === 0 ? 2 : 0));
    const ops = okOps(call({ size: 8, tiles: [tile] }, makeView()));
    expect(ops[0]).toEqual({
      type: "add",
      path: ["assets"],
      entry: {
        id: "cam_0",
        kind: "tile",
        rows: [
          "33333333",
          "20000000",
          "20000000",
          "20000000",
          "20000000",
          "20000000",
          "20000000",
          "20000000",
        ],
      },
    });
  });

  it("accepts a Uint8Array as a tile", () => {
    const tile = makeTile(2);
    const ops = okOps(call({ size: 8, tiles: [Uint8Array.from(tile)] }, makeView()));
    expect(ops[0]).toEqual({
      type: "add",
      path: ["assets"],
      entry: { id: "cam_0", kind: "tile", rows: rowsOf(tile) },
    });
  });

  it("replaces the frames with one frame even when the slot has several", () => {
    const view = makeView({
      artSlots: [{ id: "hero_art", frames: [["x_0"], ["x_1"], ["x_2"]] }],
    });
    const ops = okOps(call(makeTiles(8), view));
    expect(ops[1]).toEqual({
      type: "set",
      path: ["artSlots", "hero_art", "frames"],
      value: [["cam_0"]],
    });
  });

  it("requires the tile count of player.size and ignores the length of the first frame", () => {
    const view = makeView({ size: 8, artSlots: [{ id: "hero_art", frames: [["p", "q", "r"]] }] });
    expect(call(makeTiles(8), view).ok).toBe(true);
  });

  it("gives the same ops for the same inputs, in fresh arrays each call", () => {
    const tiles = makeTiles(16);
    const view = makeView({ size: 16, assets: [{ id: "cam_1", kind: "tile" }] });
    const first = okOps(call(tiles, view));
    const second = okOps(call(tiles, view));
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
  });

  it("looks only at the first art slot that has the target id", () => {
    const view = makeView({
      artSlots: [
        { id: "hero_art", frames: [] },
        { id: "hero_art", frames: [["ok_0"]] },
      ],
    });
    expectError(call(makeTiles(8), view), "unknown_slot");
  });
});

describe("spriteToEditOps: one case per error code", () => {
  it("bad_tiles: tiles is not an object", () => {
    for (const bad of [undefined, null, 0, "tiles", true, []]) {
      expectError(call(bad, makeView()), "bad_tiles");
    }
  });

  it("bad_tiles: size is not 8 or 16", () => {
    for (const size of [0, 4, 12, 32, "8", 8.5, null, undefined, Number.NaN]) {
      expectError(call({ size, tiles: [makeTile(1)] }, makeView()), "bad_tiles");
    }
  });

  it("bad_tiles: tiles is not an array", () => {
    for (const bad of [undefined, null, "x", 1, { length: 1, 0: makeTile(1) }]) {
      expectError(call({ size: 8, tiles: bad }, makeView()), "bad_tiles");
    }
  });

  it("bad_tiles: the tile count does not match size", () => {
    expectError(call({ size: 8, tiles: [] }, makeView()), "bad_tiles");
    expectError(call({ size: 8, tiles: [makeTile(1), makeTile(2)] }, makeView()), "bad_tiles");
    expectError(call({ size: 16, tiles: [makeTile(1)] }, makeView({ size: 16 })), "bad_tiles");
    expectError(
      call({ size: 16, tiles: [makeTile(1), makeTile(2), makeTile(3)] }, makeView({ size: 16 })),
      "bad_tiles",
    );
    expectError(
      call({ size: 16, tiles: [1, 2, 3, 4, 5].map((n) => makeTile(n)) }, makeView({ size: 16 })),
      "bad_tiles",
    );
  });

  it("bad_tiles: a tile does not hold 64 values", () => {
    expectError(call({ size: 8, tiles: [makeTile(1).slice(0, 63)] }, makeView()), "bad_tiles");
    expectError(call({ size: 8, tiles: [[...makeTile(1), 0]] }, makeView()), "bad_tiles");
    expectError(call({ size: 8, tiles: [[]] }, makeView()), "bad_tiles");
  });

  it("bad_tiles: a tile is not an array", () => {
    for (const bad of [null, undefined, "0".repeat(64), 64, { length: 64 }]) {
      expectError(call({ size: 8, tiles: [bad] }, makeView()), "bad_tiles");
    }
  });

  it("bad_tiles: a value is not an integer from 0 to 3", () => {
    for (const bad of [4, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "1", null, undefined]) {
      for (const at of [0, 31, 63]) {
        const tile: unknown[] = makeTile(1);
        tile[at] = bad;
        expectError(call({ size: 8, tiles: [tile] }, makeView()), "bad_tiles");
      }
    }
  });

  it("bad_tiles: one bad tile among valid ones in a 16 x 16 sprite", () => {
    const tiles = makeTiles(16);
    const last: unknown[] = [...(tiles.tiles[3] ?? [])];
    last[10] = 9;
    expectError(
      call({ size: 16, tiles: [...tiles.tiles.slice(0, 3), last] }, makeView({ size: 16 })),
      "bad_tiles",
    );
  });

  it("bad_tiles: reading tiles, size, a tile, or a value throws", () => {
    const base = makeTiles(8);
    expectError(call(throwingGetter({}, "size"), makeView()), "bad_tiles");
    expectError(call(throwingGetter({ size: 8 }, "tiles"), makeView()), "bad_tiles");
    const tileWithThrow = throwingGetter(makeTile(1).slice(0, 64), "5");
    expectError(call({ size: 8, tiles: [tileWithThrow] }, makeView()), "bad_tiles");
    const tilesArray = [makeTile(1)];
    throwingGetter(tilesArray, "0");
    expectError(call({ size: 8, tiles: tilesArray }, makeView()), "bad_tiles");
    const hostile = new Proxy(base, {
      get() {
        throw new Error("proxy read");
      },
    });
    expectError(call(hostile, makeView()), "bad_tiles");
  });

  it("unknown_slot: no art slot has the id of player.artSlot", () => {
    expectError(call(makeTiles(8), makeView({ artSlot: "missing_art" })), "unknown_slot");
    expectError(call(makeTiles(8), makeView({ artSlots: [] })), "unknown_slot");
  });

  it("unknown_slot: the target slot has no first frame", () => {
    expectError(
      call(makeTiles(8), makeView({ artSlots: [{ id: "hero_art", frames: [] }] })),
      "unknown_slot",
    );
    const bad = { player: { artSlot: "hero_art", size: 8 }, assets: [], artSlots: [] };
    for (const frames of [undefined, null, "x", 1, {}, [null], ["x"], [1]]) {
      expectError(
        call(makeTiles(8), { ...bad, artSlots: [{ id: "hero_art", frames }] }),
        "unknown_slot",
      );
    }
  });

  it("unknown_slot: options.slotId is present and not a string", () => {
    for (const slotId of [1, 0, true, {}, [], null, ["hero_art"]]) {
      expectError(call(makeTiles(8), makeView(), { slotId }), "unknown_slot");
    }
  });

  it("unknown_slot: options.slotId names no art slot", () => {
    expectError(call(makeTiles(8), makeView(), { slotId: "nope_art" }), "unknown_slot");
    expectError(call(makeTiles(8), makeView(), { slotId: "" }), "unknown_slot");
  });

  it("unknown_slot: the view fields are missing or have the wrong type", () => {
    const good = makeView();
    const cases: unknown[] = [
      undefined,
      null,
      0,
      "recipe",
      {},
      { ...good, player: undefined },
      { ...good, player: null },
      { ...good, player: {} },
      { ...good, player: { artSlot: 5, size: 8 } },
      { ...good, player: { artSlot: "hero_art" } },
      { ...good, player: { artSlot: "hero_art", size: 12 } },
      { ...good, player: { artSlot: "hero_art", size: "8" } },
      { ...good, artSlots: undefined },
      { ...good, artSlots: "hero_art" },
      { ...good, artSlots: { length: 1, 0: good.artSlots[0] } },
      { ...good, assets: undefined },
      { ...good, assets: "tiles" },
      { ...good, assets: { length: 0 } },
      { ...good, assets: null },
    ];
    for (const recipe of cases) {
      expectError(call(makeTiles(8), recipe), "unknown_slot");
    }
  });

  it("unknown_slot: reading a view field or options.slotId throws", () => {
    const good = makeView();
    const fields: [string, () => unknown][] = [
      ["player", () => throwingGetter({ ...good }, "player")],
      ["artSlots", () => throwingGetter({ ...good }, "artSlots")],
      ["assets", () => throwingGetter({ ...good }, "assets")],
      ["player.artSlot", () => ({ ...good, player: throwingGetter({ size: 8 }, "artSlot") })],
      ["player.size", () => ({ ...good, player: throwingGetter({ artSlot: "hero_art" }, "size") })],
      ["slot.id", () => ({ ...good, artSlots: [throwingGetter({ frames: [["x"]] }, "id")] })],
      [
        "slot.frames",
        () => ({ ...good, artSlots: [throwingGetter({ id: "hero_art" }, "frames")] }),
      ],
    ];
    for (const [name, build] of fields) {
      const result = call(makeTiles(8), build());
      expect(result.ok, name).toBe(false);
      expect(result, name).toEqual({ ok: false, error: { code: "unknown_slot" } });
    }
    expectError(call(makeTiles(8), good, throwingGetter({}, "slotId")), "unknown_slot");
  });

  it("unknown_slot: a Proxy recipe whose reads throw", () => {
    const hostile = new Proxy(makeView(), {
      get() {
        throw new Error("proxy read");
      },
    });
    expectError(call(makeTiles(8), hostile), "unknown_slot");
  });

  it("size_mismatch: the tile count differs from the count the slot needs", () => {
    expectError(call(makeTiles(8), makeView({ size: 16 })), "size_mismatch");
    expectError(call(makeTiles(16), makeView({ size: 8 })), "size_mismatch");
  });

  it("size_mismatch: an explicit slot whose first frame lists another number of tiles", () => {
    const view = makeView({
      artSlots: [
        { id: "hero_art", frames: [["h_0"]] },
        { id: "pair_art", frames: [["p_0", "p_1"]] },
        { id: "empty_art", frames: [[]] },
      ],
    });
    expectError(call(makeTiles(8), view, { slotId: "pair_art" }), "size_mismatch");
    expectError(call(makeTiles(16), view, { slotId: "pair_art" }), "size_mismatch");
    expectError(call(makeTiles(8), view, { slotId: "empty_art" }), "size_mismatch");
  });

  it("tile_bank_full: tile assets plus new tiles exceed the console tile bank", () => {
    expect(LIMITS.tileBankMax).toBe(256);
    expectError(
      call(makeTiles(8), makeView({ assets: tileAssets(LIMITS.tileBankMax) })),
      "tile_bank_full",
    );
    expectError(
      call(makeTiles(16), makeView({ size: 16, assets: tileAssets(LIMITS.tileBankMax - 3) })),
      "tile_bank_full",
    );
  });
});

describe("spriteToEditOps: error order (R4.13)", () => {
  it("returns the first of bad_tiles, unknown_slot, size_mismatch, tile_bank_full", () => {
    // Defect 1: a bad value in the tile. Defect 2: the art slot does not exist. Defect 3: the
    // recipe wants 4 tiles. Defect 4: 254 tile assets leave room for 2 tiles only.
    const slots: Slot[] = [{ id: "hero_art", frames: [SLOT_IDS_4] }];
    const badTiles = { size: 8, tiles: [[...makeTile(1).slice(0, 63), 7]] };
    const allFour = makeView({
      size: 16,
      artSlot: "missing_art",
      artSlots: slots,
      assets: tileAssets(254),
    });
    expectError(call(badTiles, allFour), "bad_tiles");

    const goodSize8 = makeTiles(8);
    expectError(call(goodSize8, allFour), "unknown_slot");

    const slotFixed = makeView({
      size: 16,
      artSlot: "hero_art",
      artSlots: slots,
      assets: tileAssets(254),
    });
    expectError(call(goodSize8, slotFixed), "size_mismatch");

    const good16 = makeTiles(16);
    expectError(call(good16, slotFixed), "tile_bank_full");

    const roomy = makeView({
      size: 16,
      artSlot: "hero_art",
      artSlots: slots,
      assets: tileAssets(252),
    });
    expect(call(good16, roomy).ok).toBe(true);
  });

  it("puts bad_tiles before unknown_slot even when the recipe is junk", () => {
    expectError(call({ size: 3, tiles: [] }, null), "bad_tiles");
  });

  it("puts unknown_slot before size_mismatch and tile_bank_full", () => {
    const view = makeView({ size: 16, artSlot: "missing_art", assets: tileAssets(256) });
    expectError(call(makeTiles(8), view), "unknown_slot");
  });

  it("puts size_mismatch before tile_bank_full", () => {
    const view = makeView({ size: 16, assets: tileAssets(256) });
    expectError(call(makeTiles(8), view), "size_mismatch");
  });

  it("puts unknown_slot (a non-string slotId) before size_mismatch", () => {
    expectError(call(makeTiles(16), makeView({ size: 8 }), { slotId: 7 }), "unknown_slot");
  });
});

describe("spriteToEditOps: new tile ids (R4.9, R4.10)", () => {
  it("starts at cam_0 when no asset uses a cam_ id", () => {
    const view = makeView({ size: 16, assets: [{ id: "other", kind: "tile" }] });
    const ops = okOps(call(makeTiles(16), view));
    expect(ops.slice(0, 4).map((op) => (op.type === "add" ? op.entry.id : "set"))).toEqual([
      "cam_0",
      "cam_1",
      "cam_2",
      "cam_3",
    ]);
  });

  it("fills id gaps: cam_0 and cam_2 present give cam_1 and cam_3", () => {
    const view = makeView({
      size: 16,
      assets: [
        { id: "cam_0", kind: "tile" },
        { id: "cam_2", kind: "tile" },
      ],
    });
    const ops = okOps(call(makeTiles(16), view));
    expect(ops.slice(0, 4).map((op) => (op.type === "add" ? op.entry.id : "set"))).toEqual([
      "cam_1",
      "cam_3",
      "cam_4",
      "cam_5",
    ]);
    expect(ops[4]).toEqual({
      type: "set",
      path: ["artSlots", "hero_art", "frames"],
      value: [["cam_1", "cam_3", "cam_4", "cam_5"]],
    });
  });

  it("skips an id used by an asset of a non-tile kind", () => {
    const view = makeView({
      assets: [
        { id: "cam_0", kind: "sfx" },
        { id: "cam_1", kind: "music" },
      ],
    });
    const ops = okOps(call(makeTiles(8), view));
    expect(ops[0]).toMatchObject({ entry: { id: "cam_2" } });
    expect(ops[1]).toMatchObject({ value: [["cam_2"]] });
  });

  it("skips every taken id, whatever its order in the asset list", () => {
    const view = makeView({
      size: 16,
      assets: [
        { id: "cam_3", kind: "tile" },
        { id: "cam_0", kind: "sfx" },
        { id: "zzz", kind: "tile" },
        { id: "cam_1", kind: "tile" },
      ],
    });
    const ops = okOps(call(makeTiles(16), view));
    const ids = ops.flatMap((op) => (op.type === "add" ? [op.entry.id] : []));
    expect(ids).toEqual(["cam_2", "cam_4", "cam_5", "cam_6"]);
  });

  it("depends only on the asset ids, not on the art slots or on options", () => {
    const withSlots = makeView({
      assets: [{ id: "cam_0", kind: "tile" }],
      artSlots: [{ id: "hero_art", frames: [["cam_1"]] }],
    });
    const ops = okOps(call(makeTiles(8), withSlots));
    expect(ops[0]).toMatchObject({ entry: { id: "cam_1" } });
  });

  it("keeps ids unique and within 24 characters for a large asset list", () => {
    const assets: Asset[] = Array.from({ length: 200 }, (_, i) => ({
      id: `cam_${i}`,
      kind: "sfx",
    }));
    const view = makeView({ size: 16, assets });
    const ops = okOps(call(makeTiles(16), view));
    const ids = ops.flatMap((op) => (op.type === "add" ? [op.entry.id] : []));
    expect(ids).toEqual(["cam_200", "cam_201", "cam_202", "cam_203"]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id.length).toBeLessThanOrEqual(24);
      expect(id).toMatch(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/);
    }
  });
});

describe("spriteToEditOps: explicit slotId and options shapes", () => {
  const view = makeView({
    size: 16,
    artSlots: [
      { id: "hero_art", frames: [SLOT_IDS_4] },
      { id: "side_art", frames: [["s_0"], ["s_1"]] },
      { id: "quad_art", frames: [["q_0", "q_1", "q_2", "q_3"]] },
    ],
  });

  it("targets the slot of options.slotId and sizes the sprite by its first frame", () => {
    const ops = okOps(call(makeTiles(8), view, { slotId: "side_art" }));
    expect(ops).toEqual([
      {
        type: "add",
        path: ["assets"],
        entry: { id: "cam_0", kind: "tile", rows: rowsOf(makeTiles(8).tiles[0] ?? []) },
      },
      { type: "set", path: ["artSlots", "side_art", "frames"], value: [["cam_0"]] },
    ]);
  });

  it("requires 4 tiles for a 4-tile slot even when player.size is 8", () => {
    const small = makeView({
      size: 8,
      artSlots: [
        { id: "hero_art", frames: [["h"]] },
        { id: "quad_art", frames: [["q_0", "q_1", "q_2", "q_3"]] },
      ],
    });
    expect(call(makeTiles(16), small, { slotId: "quad_art" }).ok).toBe(true);
    expectError(call(makeTiles(8), small, { slotId: "quad_art" }), "size_mismatch");
    expectError(call(makeTiles(16), small), "size_mismatch");
  });

  it("works when player.artSlot names no slot but slotId names one", () => {
    const orphan = makeView({
      size: 8,
      artSlot: "gone_art",
      artSlots: [{ id: "side_art", frames: [["s_0"]] }],
    });
    expectError(call(makeTiles(8), orphan), "unknown_slot");
    expect(call(makeTiles(8), orphan, { slotId: "side_art" }).ok).toBe(true);
  });

  it("falls back to player.artSlot for undefined, null, {}, and slotId: undefined", () => {
    const expected = okOps(call(makeTiles(16), view));
    for (const options of [undefined, null, {}, { slotId: undefined }]) {
      expect(okOps(call(makeTiles(16), view, options))).toEqual(expected);
    }
    expect(expected[4]).toMatchObject({ path: ["artSlots", "hero_art", "frames"] });
  });

  it("accepts a call with the options argument left out", () => {
    expect(spriteToEditOps(makeTiles(16), view).ok).toBe(true);
  });

  it("does not need the view to list the slot named by slotId in player", () => {
    const ops = okOps(call(makeTiles(16), view, { slotId: "quad_art" }));
    expect(ops[4]).toEqual({
      type: "set",
      path: ["artSlots", "quad_art", "frames"],
      value: [["cam_0", "cam_1", "cam_2", "cam_3"]],
    });
  });
});

describe("spriteToEditOps: tile bank limit", () => {
  it("with 254 tile assets, 4 tiles give tile_bank_full", () => {
    expectError(
      call(makeTiles(16), makeView({ size: 16, assets: tileAssets(254) })),
      "tile_bank_full",
    );
  });

  it("with 254 tile assets, the largest sprite that fits is accepted at exactly 256", () => {
    // A valid sprite holds 1 or 4 tiles, so the 2-tile boundary is reached with 252 assets and
    // 4 tiles (256), and with 255 assets and 1 tile (256).
    expect(call(makeTiles(16), makeView({ size: 16, assets: tileAssets(252) })).ok).toBe(true);
    expectError(
      call(makeTiles(16), makeView({ size: 16, assets: tileAssets(253) })),
      "tile_bank_full",
    );
    expect(call(makeTiles(8), makeView({ assets: tileAssets(255) })).ok).toBe(true);
    expectError(call(makeTiles(8), makeView({ assets: tileAssets(256) })), "tile_bank_full");
  });

  it("with 254 tile assets, 1 tile is accepted", () => {
    expect(call(makeTiles(8), makeView({ assets: tileAssets(254) })).ok).toBe(true);
  });

  it("counts only assets of kind tile", () => {
    const others: Asset[] = Array.from({ length: 100 }, (_, i) => ({
      id: `snd_${i}`,
      kind: i % 2 === 0 ? "sfx" : "music",
    }));
    const view = makeView({ size: 16, assets: [...tileAssets(252), ...others] });
    expect(call(makeTiles(16), view).ok).toBe(true);
  });
});

describe("spriteToEditOps: hostile values never throw (R4.11)", () => {
  const junk: unknown[] = [
    undefined,
    null,
    0,
    1,
    -1,
    Number.NaN,
    "",
    "text",
    true,
    false,
    [],
    [[]],
    {},
    { size: 8 },
    { tiles: [] },
    () => 1,
    Symbol("s"),
    10n,
    new Uint8Array(64),
    new Set(),
    new Map(),
  ];

  const isResult = (value: unknown): boolean => {
    if (typeof value !== "object" || value === null) return false;
    const r = value as { ok?: unknown; error?: { code?: unknown } };
    if (r.ok === true) return true;
    return (
      r.ok === false &&
      typeof r.error?.code === "string" &&
      (CAMERA_ERROR_CODES as readonly string[]).includes(r.error.code)
    );
  };

  it("returns a Result for junk in the tiles position, and bad_tiles", () => {
    for (const bad of junk) {
      const result = call(bad, makeView());
      expect(isResult(result)).toBe(true);
      expectError(result, "bad_tiles");
    }
  });

  it("returns unknown_slot for junk in the recipe position", () => {
    for (const bad of junk) {
      expectError(call(makeTiles(8), bad), "unknown_slot");
    }
  });

  it("returns a Result for junk in the options position", () => {
    for (const bad of junk) {
      expect(isResult(call(makeTiles(8), makeView(), bad))).toBe(true);
    }
  });

  it("returns a Result for junk in all three positions at once", () => {
    for (const a of junk) {
      for (const b of junk) {
        expect(isResult(call(a, b, a))).toBe(true);
      }
    }
  });

  it("returns unknown_slot when assets is not an array", () => {
    for (const assets of [undefined, null, "assets", 3, { length: 1, 0: { id: "x" } }, new Set()]) {
      const view = { ...makeView(), assets };
      expectError(call(makeTiles(8), view), "unknown_slot");
    }
  });

  it("returns a Result when asset entries are junk", () => {
    for (const entry of [null, undefined, 1, "x", [], {}, { id: 5, kind: "tile" }, { id: "a" }]) {
      const view = { ...makeView(), assets: [entry] };
      expect(isResult(call(makeTiles(8), view))).toBe(true);
    }
  });

  it("returns a Result when an art slot entry is junk", () => {
    for (const entry of [null, undefined, 1, "x", [], {}, { id: "hero_art" }]) {
      const view = { ...makeView(), artSlots: [entry, { id: "hero_art", frames: [["x"]] }] };
      expect(isResult(call(makeTiles(8), view))).toBe(true);
    }
  });
});

describe("spriteToEditOps: inputs stay unchanged (R4.11)", () => {
  it("leaves tiles, recipe, and options deeply equal after an ok call", () => {
    const tiles = makeTiles(16);
    const view = makeView({
      size: 16,
      assets: [
        { id: "cam_0", kind: "tile" },
        { id: "x", kind: "sfx" },
      ],
    });
    const options: SpriteOpOptions = { slotId: "hero_art" };
    const before = structuredClone({ tiles, view, options });
    okOps(call(tiles, view, options));
    expect({ tiles, view, options }).toEqual(before);
  });

  it("leaves the inputs deeply equal after each error call", () => {
    const badTiles = { size: 8, tiles: [[...makeTile(1).slice(0, 63), 9]] };
    const cases: [unknown, unknown, unknown][] = [
      [badTiles, makeView(), { slotId: "hero_art" }],
      [makeTiles(8), makeView({ artSlot: "nope" }), undefined],
      [makeTiles(16), makeView({ size: 8 }), null],
      [makeTiles(8), makeView({ assets: tileAssets(256) }), {}],
    ];
    for (const [tiles, view, options] of cases) {
      const before = structuredClone({ tiles, view, options });
      expect(call(tiles, view, options).ok).toBe(false);
      expect({ tiles, view, options }).toEqual(before);
    }
  });

  it("works on deeply frozen inputs, so it writes nothing to them", () => {
    const tiles = deepFreeze(makeTiles(16));
    const view = deepFreeze(makeView({ size: 16, assets: [{ id: "cam_0", kind: "tile" }] }));
    const options = deepFreeze({ slotId: "hero_art" });
    const ops = okOps(call(tiles, view, options));
    expect(ops).toHaveLength(5);
    expect(ops[0]).toMatchObject({ entry: { id: "cam_1" } });
  });

  it("returns ops that do not share arrays with the inputs", () => {
    const tiles = makeTiles(8);
    const view = makeView();
    const ops = okOps(call(tiles, view));
    const before = structuredClone({ tiles, view });
    const first = ops[0];
    const last = ops[1];
    if (first?.type === "add") (first.entry.rows as string[]).push("changed");
    if (last?.type === "set") (last.value as string[][]).push(["changed"]);
    expect({ tiles, view }).toEqual(before);
  });
});
