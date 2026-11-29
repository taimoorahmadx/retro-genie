import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { encodePng } from "./png";
import { crc32, decodePng, PNG_SIGNATURE } from "./png-decode";
import { scaleRgba } from "./scale";

function patternRgba(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < rgba.length; i++) {
    rgba[i] = (i * 37 + (i >> 3) * 11) & 0xff;
  }
  return rgba;
}

describe("encodePng", () => {
  it("starts with the PNG signature and gives identical bytes on two calls", () => {
    const rgba = patternRgba(5, 3);
    const first = encodePng(5, 3, rgba);
    const second = encodePng(5, 3, rgba);
    expect(Array.from(first.subarray(0, 8))).toEqual([...PNG_SIGNATURE]);
    expect(Array.from(second)).toEqual(Array.from(first));
  });

  it("throws on a buffer whose length is not width * height * 4", () => {
    expect(() => encodePng(2, 2, new Uint8ClampedArray(15))).toThrow();
    expect(() => encodePng(2, 2, new Uint8Array(17))).toThrow();
    expect(() => encodePng(2, 2, new Uint8ClampedArray(0))).toThrow();
  });

  it("accepts a Uint8Array as well as a Uint8ClampedArray", () => {
    const clamped = patternRgba(3, 2);
    const plain = new Uint8Array(clamped);
    expect(Array.from(encodePng(3, 2, plain))).toEqual(Array.from(encodePng(3, 2, clamped)));
  });
});

describe("scaleRgba", () => {
  it("is the identity at k = 1 and returns (w*k)*(h*k)*4 bytes otherwise", () => {
    const rgba = patternRgba(4, 3);
    expect(Array.from(scaleRgba(rgba, 4, 3, 1))).toEqual(Array.from(rgba));
    const scaled = scaleRgba(rgba, 4, 3, 3);
    expect(scaled.length).toBe(12 * 9 * 4);
    // Pixel (x=5, y=7) of the scaled image is pixel (1, 2) of the source.
    const to = (7 * 12 + 5) * 4;
    const from = (2 * 4 + 1) * 4;
    expect(Array.from(scaled.subarray(to, to + 4))).toEqual(
      Array.from(rgba.subarray(from, from + 4)),
    );
  });
});

// The decoder is the reference for DK-P3, so its five filters get their own check.
describe("test PNG decoder", () => {
  function chunk(type: string, data: Uint8Array): Uint8Array {
    const body = new Uint8Array(4 + data.length);
    body.set(
      Array.from(type, (c) => c.charCodeAt(0)),
      0,
    );
    body.set(data, 4);
    const out = new Uint8Array(12 + data.length);
    const view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set(body, 4);
    view.setUint32(8 + data.length, crc32(body));
    return out;
  }

  it("decodes rows that use each of the five filters, and rejects a damaged chunk", () => {
    const width = 4;
    const height = 5;
    const stride = width * 4;
    const source = patternRgba(width, height);
    const raw = new Uint8Array(height * (stride + 1));
    for (let y = 0; y < height; y++) {
      raw[y * (stride + 1)] = y; // filter type 0 to 4, one per row
      for (let i = 0; i < stride; i++) {
        const cur = source[y * stride + i] ?? 0;
        const a = i >= 4 ? (source[y * stride + i - 4] ?? 0) : 0;
        const b = y > 0 ? (source[(y - 1) * stride + i] ?? 0) : 0;
        const c = y > 0 && i >= 4 ? (source[(y - 1) * stride + i - 4] ?? 0) : 0;
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        const predictor = [0, a, b, (a + b) >> 1, paeth][y] ?? 0;
        raw[y * (stride + 1) + 1 + i] = (cur - predictor) & 0xff;
      }
    }
    const ihdr = new Uint8Array(13);
    const view = new DataView(ihdr.buffer);
    view.setUint32(0, width);
    view.setUint32(4, height);
    ihdr.set([8, 6, 0, 0, 0], 8);
    const parts = [
      Uint8Array.from(PNG_SIGNATURE),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", new Uint8Array(0)),
    ];
    const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) {
      png.set(part, at);
      at += part.length;
    }
    expect(Array.from(decodePng(png).rgba)).toEqual(Array.from(source));

    const damaged = png.slice();
    damaged[20] = (damaged[20] ?? 0) ^ 0xff; // inside IHDR data
    expect(() => decodePng(damaged)).toThrow();
  });
});
