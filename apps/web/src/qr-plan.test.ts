// Tests for the QR drawing plan (design C10). A real qrcode-generator code gives the module count.
// Spec: cartridge-format, task 1.7. Requirements 5.5, 5.6, 5.7.
import qrcode from "qrcode-generator";
import { describe, expect, it } from "vitest";
import { QR_MIN_CELL_DEVICE_PX, QR_QUIET_MODULES, qrPlan } from "./qr-plan";

// Measured in the design for a link of 1,800 characters: version 31, level L.
const MODULES = 141;
const CELLS = MODULES + 2 * QR_QUIET_MODULES;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// A link of exactly `length` characters in the shape the app builds: base, #c=, then base64url text.
function linkOfLength(length: number): string {
  const head = "https://example.com/#c=";
  let text = "";
  for (let i = 0; text.length < length - head.length; i += 1) {
    text += ALPHABET.charAt((i * 7 + (i >> 3)) % ALPHABET.length);
  }
  return head + text;
}

function moduleCountOf(link: string): number {
  const code = qrcode(0, "L");
  code.addData(link);
  code.make();
  return code.getModuleCount();
}

describe("constants", () => {
  it("uses a 4 module quiet zone and a 2 device pixel minimum cell", () => {
    expect(QR_QUIET_MODULES).toBe(4);
    expect(QR_MIN_CELL_DEVICE_PX).toBe(2);
  });
});

describe("real codes at the cap", () => {
  it("gives 141 modules for a link of 1,800 characters", () => {
    const link = linkOfLength(1_800);
    expect(link).toHaveLength(1_800);
    expect(moduleCountOf(link)).toBe(MODULES);
  });

  it("gives 141 modules for a link of 1,801 characters", () => {
    const link = linkOfLength(1_801);
    expect(link).toHaveLength(1_801);
    expect(moduleCountOf(link)).toBe(MODULES);
  });
});

describe("qrPlan with 141 modules", () => {
  it("is non-null at 280 px for ratio 2, with 3 px cells", () => {
    expect(qrPlan(MODULES, 280, 2)).toEqual({
      cellDevicePx: 3,
      canvasDevicePx: CELLS * 3,
      cssPx: (CELLS * 3) / 2,
    });
  });

  it("is non-null at 280 px for ratio 3, with 5 px cells", () => {
    expect(qrPlan(MODULES, 280, 3)).toEqual({
      cellDevicePx: 5,
      canvasDevicePx: CELLS * 5,
      cssPx: (CELLS * 5) / 3,
    });
  });

  it("is null at 280 px and ratio 1, where a cell would be 1 px", () => {
    expect(qrPlan(MODULES, 280, 1)).toBeNull();
  });

  it("is non-null at 300 px and ratio 1, with 2 px cells and a 298 px canvas", () => {
    expect(qrPlan(MODULES, 300, 1)).toEqual({
      cellDevicePx: 2,
      canvasDevicePx: 298,
      cssPx: 298,
    });
  });

  it("uses whole device pixels for every cell", () => {
    const plan = qrPlan(MODULES, 280, 2.5);
    expect(plan).not.toBeNull();
    if (plan) {
      expect(Number.isInteger(plan.cellDevicePx)).toBe(true);
      expect(plan.canvasDevicePx).toBe(CELLS * plan.cellDevicePx);
      expect(plan.cssPx).toBeCloseTo(plan.canvasDevicePx / 2.5, 10);
    }
  });

  it("never plans a canvas wider than the box", () => {
    for (const ratio of [1, 1.5, 2, 2.625, 3, 4]) {
      const plan = qrPlan(MODULES, 300, ratio);
      if (plan) expect(plan.cssPx).toBeLessThanOrEqual(300);
    }
  });

  it("is null when there is no room at all", () => {
    expect(qrPlan(MODULES, 0, 2)).toBeNull();
    expect(qrPlan(MODULES, 100, 2)).toBeNull();
  });
});

describe("qrPlan with the module count of a real code", () => {
  it("plans a 1,800 character link on a ratio 2 phone at 280 px", () => {
    const count = moduleCountOf(linkOfLength(1_800));
    expect(qrPlan(count, 280, 2)).not.toBeNull();
  });

  it("plans a short link with larger cells than the densest code", () => {
    const small = moduleCountOf("https://example.com/#c=abc");
    const dense = qrPlan(MODULES, 280, 2);
    const plan = qrPlan(small, 280, 2);
    expect(plan).not.toBeNull();
    if (plan && dense) expect(plan.cellDevicePx).toBeGreaterThan(dense.cellDevicePx);
  });
});
