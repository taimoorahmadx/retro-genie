// Pins design.md "Input (R7)": button bits, mask helpers, host-reserved buttons,
// and the keyboard map (D-41). The map uses KeyboardEvent.code values.
// Spec: console-runtime, task 5.1. Requirements 7.1, 7.7, 7.8.
import { describe, expect, it } from "vitest";
import {
  BUTTON,
  BUTTON_ORDER,
  buttonForKeyCode,
  HOST_RESERVED_BUTTONS,
  isDown,
  KEY_MAP,
  pressedEdges,
  releasedEdges,
  toMask,
  toSimMask,
} from "./input";

// The table from design section 7 (D-41), written out independently of the code.
const EXPECTED_KEYS: Readonly<Record<string, readonly string[]>> = {
  up: ["ArrowUp", "KeyW"],
  down: ["ArrowDown", "KeyS"],
  left: ["ArrowLeft", "KeyA"],
  right: ["ArrowRight", "KeyD"],
  a: ["KeyX", "KeyK"],
  b: ["KeyZ", "KeyJ"],
  start: ["Enter", "NumpadEnter"],
  select: ["ShiftLeft", "ShiftRight"],
};

const ALL_BUTTONS = ["right", "left", "up", "down", "a", "b", "select", "start"] as const;

describe("BUTTON and BUTTON_ORDER (R7.1)", () => {
  it("assigns the fixed bit values from the design", () => {
    expect(BUTTON.right).toBe(0x01);
    expect(BUTTON.left).toBe(0x02);
    expect(BUTTON.up).toBe(0x04);
    expect(BUTTON.down).toBe(0x08);
    expect(BUTTON.a).toBe(0x10);
    expect(BUTTON.b).toBe(0x20);
    expect(BUTTON.select).toBe(0x40);
    expect(BUTTON.start).toBe(0x80);
  });

  it("has exactly the 8 button names", () => {
    expect(Object.keys(BUTTON).sort()).toEqual([...ALL_BUTTONS].sort());
  });

  it("uses 8 distinct single bits that together cover the whole mask", () => {
    let all = 0;
    for (const name of ALL_BUTTONS) {
      const bit = BUTTON[name];
      expect(bit & (bit - 1)).toBe(0);
      expect(bit).not.toBe(0);
      expect(all & bit).toBe(0);
      all |= bit;
    }
    expect(all).toBe(0xff);
  });

  it("lists the buttons from bit 0 to bit 7", () => {
    expect([...BUTTON_ORDER]).toEqual(["right", "left", "up", "down", "a", "b", "select", "start"]);
    BUTTON_ORDER.forEach((name, index) => {
      expect(BUTTON[name]).toBe(1 << index);
    });
  });
});

describe("toMask (R7.2)", () => {
  it("keeps in-range masks unchanged", () => {
    expect(toMask(0)).toBe(0);
    expect(toMask(0x5a)).toBe(0x5a);
    expect(toMask(0xff)).toBe(0xff);
  });

  it("drops every bit above bit 7", () => {
    expect(toMask(0x100)).toBe(0);
    expect(toMask(0x1ff)).toBe(0xff);
    expect(toMask(0xabcd)).toBe(0xcd);
    expect(toMask(4_294_967_297)).toBe(1);
  });

  it("maps negative numbers through two's complement", () => {
    expect(toMask(-1)).toBe(0xff);
    expect(toMask(-256)).toBe(0);
    expect(toMask(-2)).toBe(0xfe);
  });

  it("truncates fractions and turns NaN and infinities into 0", () => {
    expect(toMask(3.9)).toBe(3);
    expect(toMask(Number.NaN)).toBe(0);
    expect(toMask(Number.POSITIVE_INFINITY)).toBe(0);
    expect(toMask(Number.NEGATIVE_INFINITY)).toBe(0);
  });
});

describe("isDown", () => {
  it("is true only for the bit of the named button", () => {
    for (const name of ALL_BUTTONS) {
      expect(isDown(BUTTON[name], name)).toBe(true);
      expect(isDown(0, name)).toBe(false);
      expect(isDown(0xff & ~BUTTON[name], name)).toBe(false);
      expect(isDown(0xff, name)).toBe(true);
    }
  });

  it("ignores other buttons in the mask", () => {
    const mask = BUTTON.a | BUTTON.left;
    expect(isDown(mask, "a")).toBe(true);
    expect(isDown(mask, "left")).toBe(true);
    expect(isDown(mask, "b")).toBe(false);
    expect(isDown(mask, "right")).toBe(false);
  });

  it("returns a boolean, not a number", () => {
    expect(isDown(BUTTON.up, "up")).toBe(true);
    expect(typeof isDown(BUTTON.up, "down")).toBe("boolean");
  });
});

describe("pressedEdges and releasedEdges (R7.3)", () => {
  it("reports a button that went up to down as pressed only", () => {
    expect(pressedEdges(0, BUTTON.a)).toBe(BUTTON.a);
    expect(releasedEdges(0, BUTTON.a)).toBe(0);
  });

  it("reports a button that went down to up as released only", () => {
    expect(pressedEdges(BUTTON.a, 0)).toBe(0);
    expect(releasedEdges(BUTTON.a, 0)).toBe(BUTTON.a);
  });

  it("reports nothing for a button held across both frames", () => {
    expect(pressedEdges(BUTTON.b, BUTTON.b)).toBe(0);
    expect(releasedEdges(BUTTON.b, BUTTON.b)).toBe(0);
  });

  it("handles several buttons changing at once", () => {
    const prev = BUTTON.left | BUTTON.a;
    const cur = BUTTON.left | BUTTON.b | BUTTON.up;
    expect(pressedEdges(prev, cur)).toBe(BUTTON.b | BUTTON.up);
    expect(releasedEdges(prev, cur)).toBe(BUTTON.a);
  });

  it("reduces both masks to 8 bits first", () => {
    expect(pressedEdges(0x100, 0x1ff)).toBe(0xff);
    expect(pressedEdges(0x1ff, 0x100)).toBe(0);
    expect(releasedEdges(0x1ff, 0x100)).toBe(0xff);
    expect(pressedEdges(-1, 0)).toBe(0);
    expect(releasedEdges(-1, 0)).toBe(0xff);
    expect(pressedEdges(0, -1)).toBe(0xff);
  });

  it("always returns a value in 0..255", () => {
    expect(pressedEdges(0, 0xffff)).toBe(0xff);
    expect(releasedEdges(0xffff, 0)).toBe(0xff);
  });
});

describe("HOST_RESERVED_BUTTONS and toSimMask (R7.8, D-41)", () => {
  it("reserves Start for the host and nothing else", () => {
    expect(HOST_RESERVED_BUTTONS).toBe(BUTTON.start);
    expect(HOST_RESERVED_BUTTONS).toBe(0x80);
  });

  it("removes Start from a mask", () => {
    expect(toSimMask(0xff)).toBe(0x7f);
    expect(toSimMask(BUTTON.start)).toBe(0);
    expect(toSimMask(BUTTON.start | BUTTON.a)).toBe(BUTTON.a);
  });

  it("lets Select and every other button through", () => {
    expect(toSimMask(BUTTON.select)).toBe(BUTTON.select);
    for (const name of ALL_BUTTONS) {
      if (name === "start") continue;
      expect(toSimMask(BUTTON[name])).toBe(BUTTON[name]);
    }
  });

  it("also reduces the mask to 8 bits", () => {
    expect(toSimMask(0x1ff)).toBe(0x7f);
    expect(toSimMask(0x100)).toBe(0);
    expect(toSimMask(-1)).toBe(0x7f);
  });

  it("is idempotent", () => {
    for (const mask of [0, 1, 0x80, 0xff, 0x1ff, -1]) {
      expect(toSimMask(toSimMask(mask))).toBe(toSimMask(mask));
    }
  });
});

describe("KEY_MAP (R7.7, D-41)", () => {
  it("has one row per code in design section 7, 16 rows in total", () => {
    const expectedRows: string[] = [];
    for (const [button, codes] of Object.entries(EXPECTED_KEYS)) {
      for (const code of codes) expectedRows.push(`${code}=${button}`);
    }
    const actualRows = KEY_MAP.map(([code, button]) => `${code}=${button}`);
    expect(actualRows.sort()).toEqual(expectedRows.sort());
    expect(KEY_MAP).toHaveLength(16);
  });

  it("matches the design table for each button", () => {
    for (const [button, codes] of Object.entries(EXPECTED_KEYS)) {
      const actual = KEY_MAP.filter(([, name]) => name === button).map(([code]) => code);
      expect(actual.sort()).toEqual([...codes].sort());
    }
  });

  it("gives every button at least one key", () => {
    for (const name of ALL_BUTTONS) {
      const codes = KEY_MAP.filter(([, button]) => button === name);
      expect(codes.length, `no key for ${name}`).toBeGreaterThanOrEqual(1);
    }
  });

  it("uses each key code once", () => {
    const codes = KEY_MAP.map(([code]) => code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("only names real buttons", () => {
    for (const [, button] of KEY_MAP) {
      expect((ALL_BUTTONS as readonly string[]).includes(button)).toBe(true);
    }
  });

  it("is an array of [code, buttonName] pairs", () => {
    expect(Array.isArray(KEY_MAP)).toBe(true);
    for (const row of KEY_MAP) {
      expect(Array.isArray(row)).toBe(true);
      expect(row).toHaveLength(2);
      expect(typeof row[0]).toBe("string");
      expect(typeof row[1]).toBe("string");
    }
  });

  it("maps A to X or K, B to Z or J, and Start to Enter, as in the console spec", () => {
    expect(buttonForKeyCode("KeyX")).toBe("a");
    expect(buttonForKeyCode("KeyK")).toBe("a");
    expect(buttonForKeyCode("KeyZ")).toBe("b");
    expect(buttonForKeyCode("KeyJ")).toBe("b");
    expect(buttonForKeyCode("Enter")).toBe("start");
    expect(buttonForKeyCode("ShiftLeft")).toBe("select");
  });
});

describe("buttonForKeyCode (R7.7)", () => {
  it("agrees with KEY_MAP for every row", () => {
    for (const [code, button] of KEY_MAP) {
      expect(buttonForKeyCode(code)).toBe(button);
    }
  });

  it("returns undefined for codes that are not in the map", () => {
    expect(buttonForKeyCode("")).toBeUndefined();
    expect(buttonForKeyCode("Space")).toBeUndefined();
    expect(buttonForKeyCode("KeyQ")).toBeUndefined();
    expect(buttonForKeyCode("Escape")).toBeUndefined();
  });

  it("matches codes exactly, including case", () => {
    expect(buttonForKeyCode("keyw")).toBeUndefined();
    expect(buttonForKeyCode("KEYW")).toBeUndefined();
    expect(buttonForKeyCode("w")).toBeUndefined();
    expect(buttonForKeyCode("KeyW ")).toBeUndefined();
  });

  it("does not resolve names from the object prototype", () => {
    expect(buttonForKeyCode("constructor")).toBeUndefined();
    expect(buttonForKeyCode("toString")).toBeUndefined();
    expect(buttonForKeyCode("__proto__")).toBeUndefined();
    expect(buttonForKeyCode("hasOwnProperty")).toBeUndefined();
  });
});
