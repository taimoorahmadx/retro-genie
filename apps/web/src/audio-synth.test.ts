import { describe, expect, it } from "vitest";
import { pitchToHz, pulseCoefficients, wavetableCoefficients } from "./audio-synth";

describe("pitchToHz", () => {
  it("maps pitch 1104 to A4 and one octave up to double", () => {
    expect(pitchToHz(1104)).toBeCloseTo(440, 5);
    expect(pitchToHz(1104 + 192)).toBeCloseTo(880, 5);
  });
});

describe("pulseCoefficients", () => {
  it("a 50% pulse has only odd harmonics", () => {
    const { real, imag } = pulseCoefficients(0.5);
    expect(Math.abs(real[2] ?? 1)).toBeLessThan(1e-6);
    expect(Math.abs(imag[2] ?? 1)).toBeLessThan(1e-6);
    expect(imag[1]).toBeGreaterThan(0.5);
  });
});

describe("wavetableCoefficients", () => {
  it("a flat table is silent", () => {
    const { real, imag } = wavetableCoefficients(new Array<number>(32).fill(8));
    for (const value of [...real, ...imag]) expect(Math.abs(value)).toBeLessThan(0.1);
  });

  it("one full sine cycle puts its energy in harmonic 1", () => {
    const sine = Array.from({ length: 32 }, (_, k) =>
      Math.round(7.5 + 7.5 * Math.sin((2 * Math.PI * k) / 32)),
    );
    const { imag } = wavetableCoefficients(sine);
    expect(imag[1]).toBeGreaterThan(0.9);
  });
});
