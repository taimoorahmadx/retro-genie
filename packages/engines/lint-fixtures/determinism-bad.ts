// Deliberately breaks the determinism rules that apply to packages/engines. This file is
// excluded from `pnpm lint`, so it is only linted by `pnpm lint:guard-selftest:engines`, which
// fails unless Biome reports every line marked `// expect:`. Each marker names the rule that
// must fire on that line.
export const dateBreak = new Date(); // expect: noRestrictedGlobals
export const perfBreak = performance.now(); // expect: noRestrictedGlobals
export const timeoutBreak = setTimeout(() => undefined, 10); // expect: noRestrictedGlobals
export const cryptoBreak = crypto.getRandomValues(new Uint8Array(4)); // expect: noRestrictedGlobals
export const randomBreak = Math.random(); // expect: determinism
export const sinBreak = Math.sin(1); // expect: determinism
export const cosBreak = Math.cos(1); // expect: determinism
export const powBreak = Math.pow(2, 3); // expect: determinism
export const expBreak = Math.exp(1); // expect: determinism
export const starStarBreak = 2 ** 3; // expect: determinism
