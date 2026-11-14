// Deliberately breaks every determinism rule. This file is excluded from `pnpm lint`, so it
// is only linted by `pnpm lint:guard-selftest`, which fails unless Biome reports every line
// marked `// expect:`. Each marker names the rule that must fire on that line.

export const dateBreak = new Date(); // expect: noRestrictedGlobals
export const perfBreak = performance.now(); // expect: noRestrictedGlobals
export const timeoutBreak = setTimeout(() => undefined, 10); // expect: noRestrictedGlobals
export const intervalBreak = setInterval(() => undefined, 10); // expect: noRestrictedGlobals
export const frameBreak = requestAnimationFrame(() => undefined); // expect: noRestrictedGlobals
export const cryptoBreak = crypto.getRandomValues(new Uint8Array(4)); // expect: noRestrictedGlobals
export const windowBreak = window; // expect: noRestrictedGlobals
export const documentBreak = document; // expect: noRestrictedGlobals
export const navigatorBreak = navigator; // expect: noRestrictedGlobals
export const selfBreak = self; // expect: noRestrictedGlobals
export const storageBreak = localStorage; // expect: noRestrictedGlobals

export const randomBreak = Math.random(); // expect: determinism
export const sinBreak = Math.sin(1); // expect: determinism
export const cosBreak = Math.cos(1); // expect: determinism
export const tanBreak = Math.tan(1); // expect: determinism
export const asinBreak = Math.asin(1); // expect: determinism
export const acosBreak = Math.acos(1); // expect: determinism
export const atanBreak = Math.atan(1); // expect: determinism
export const atan2Break = Math.atan2(1, 1); // expect: determinism
export const sinhBreak = Math.sinh(1); // expect: determinism
export const coshBreak = Math.cosh(1); // expect: determinism
export const tanhBreak = Math.tanh(1); // expect: determinism
export const asinhBreak = Math.asinh(1); // expect: determinism
export const acoshBreak = Math.acosh(1); // expect: determinism
export const atanhBreak = Math.atanh(1); // expect: determinism
export const powBreak = Math.pow(2, 3); // expect: determinism
export const expBreak = Math.exp(1); // expect: determinism
export const expm1Break = Math.expm1(1); // expect: determinism
export const logBreak = Math.log(2); // expect: determinism
export const log1pBreak = Math.log1p(2); // expect: determinism
export const log2Break = Math.log2(2); // expect: determinism
export const log10Break = Math.log10(2); // expect: determinism
export const cbrtBreak = Math.cbrt(8); // expect: determinism
export const hypotBreak = Math.hypot(3, 4); // expect: determinism
export const sqrtBreak = Math.sqrt(4); // expect: determinism
export const starStarBreak = 2 ** 3; // expect: determinism
