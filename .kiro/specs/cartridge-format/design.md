# Design Document

## Overview

Spec CF turns a Recipe into a small cartridge and back, and puts three screens on it in `apps/web`: a shelf, a share modal with a QR code, and a preview for an opened `#c=` link. `packages/cartridge` is pure and DOM-free. It is the only place where untrusted bytes become a `ValidRecipe`, so `decodeCartridge` never throws, never returns a recipe that `validateRecipe` rejects, and stops inflating at the size cap (D-25, D-26, D-12, D-27, D-90).

The design follows `docs/architecture.md` section 11 with the departures listed in the table below (credit plan D-86). Measured on the four seeds with the pinned `fflate` (level 6, minified JSON as a stand-in for JCS): envelope 963 to 2,027 bytes, Share_Text 1,284 to 2,703 characters. With `QR_MAX_LINK_CHARS` at 1,800 (D-90 as amended), three of the four seeds get a QR code (`crypt-crawler` is about 1,509 characters with a 30-character host) and `haunted-forest-runner` (about 2,733) does not. See "Risks".

**Design decisions**

| # | Decision | Chosen | Why |
|---|---|---|---|
| 1 | SHA-256 | Hand-written sync `sha256.ts` (FIPS 180-4), checked against NIST vectors and Node `crypto` | `cartridgeId` and `encoded` must be sync and DOM-free. WebCrypto is async. No new dependency. |
| 2 | Canonical JSON | Own `canonicalize` over the JSON value domain. `JSON.stringify` for numbers and strings, own key sort, own walk | JCS number and string output equals ECMAScript output. A hand walk gives `__proto__` safety, depth and node caps, and lone surrogate rejection. |
| 3 | Inflate | One JS path: `fflate` streaming `Inflate`, 64-byte input slices | Same code on every host. Peak extra output is bounded by 1,032 times the slice size (about 66 KB). |
| 4 | Version errors on decode | Probe: ask `validateRecipe` about only `schemaVersion` and `engineVersion` before the full check | Keeps R3.2 order (newer version before shape or limit errors) without copying the version constants out of `packages/schema`. |
| 5 | `Result` type | Declared locally in `types.ts`, same shape as the console one | `cartridge` imports only `schema` (tech-conventions). Same precedent as `genie`. |
| 6 | `encodeCartridge(input: unknown)` | Validates at the boundary, returns a union, never throws | R2.5. The caller's type is `Cartridge`, but runtime input is untrusted too. |
| 7 | Size functions | `cartridgeSizeFns` has no memo. Failure returns `Number.MAX_SAFE_INTEGER` | A safe integer above the caps makes `validateRecipe` report `*_too_large`, which is true, instead of `size_function_failed`. Seeds deflate in a few milliseconds. Add a `WeakMap` only if a measurement says so. |
| 8 | Lineage and size | No reserve. `{ recipe }` is measured, `encodeCartridge` checks the real bytes | A lineage adds at most about 120 bytes. A recipe within that margin of a cap can pass `applyOps` and fail `encodeCartridge` with `too_large`, which the UI already handles. |
| 9 | `apps/api` | Keeps `standInSizeFns`. `packages/schema/src/stand-in.ts` stays | Upper bound, no `fflate` in the Worker, 10 ms CPU budget (D-35). Its only cost is that the route can refuse a recipe the device would accept: JSON over 64 KB. Seeds are at most 17 KB. |
| 10 | Link shape (D-91) | `https://host/path#c=<Share_Text>`, no router. Architecture `/c#c=` is superseded | Decided by the human. `apps/web` has no router. Edits to architecture sections 11 and 14 are listed in "Files". |
| 11 | Flags byte | Non-zero flags give `bad_data` | An unknown flag means unknown payload rules. `newer_version` stays for `formatVersion`. |
| 12 | Shelf storage (D-92) | `localStorage` behind `ShelfStorage`, an index key for order, 24 entries at most (R4.13), Remove on every entry | Decided by the human. D-52 (IndexedDB) stays proposed for later: sync and small now, and IndexedDB can replace the adapter. |
| 13 | QR | `qrcode-generator` 2.0.4 (D-93), type 0 (auto), level `L`, drawn on a `<canvas>` | `L` gives the fewest modules and so the biggest cells. A screen scanned by a camera has no dirt or damage to correct. |
| 14 | Trailing bytes after the deflate stream | Accepted and ignored | `fflate` gives no consumed count. The id comes from the parsed content, so trailing bytes change nothing that matters. |
| 15 | Saving (R4.2, R4.12) | From the preview: the whole decoded cartridge, lineage included. From the current game: `{ recipe }` with no lineage | Requirements-backed. One cartridge is one shelf entry with the sender's id (Remix is deferred). |
| 16 | QR density and `qrPlan` | `qrcode-generator` gives version 31 (141 modules, 149 cells with the quiet zone) for a 1,800 character link at level `L`. `qrPlan` needs 2 device pixels per cell, so it is null at 280 CSS px and ratio 1 and non-null at ratio 2 (3 px) and 3 (5 px). The QR box is `min(300, sheet width)` CSS px | A phone is ratio 2 to 3, so the QR is crisp there. 300 CSS px at ratio 1 gives exactly 2 px cells (298 px), so a desktop screen still shows a QR that a phone camera can scan. Below that the plan is null and the player sees `QR_TOO_LONG` plus the link. |
| 17 | Close and dismiss (R4.6, R4.8) | `OpenLink` has `dismiss()`. `preview` has three buttons (Play, Save to shelf, Close), `failed` has Close | Close drops the held cartridge and boots nothing. The preview is an overlay sheet, so the running game is as it was. |

## Architecture

### Module map

| Package or app | File | Role |
|---|---|---|
| `packages/cartridge` | `types.ts` | `Result`, `Cartridge`, `Lineage`, codes, `FORMAT_VERSION`, byte constants |
| | `base64url.ts` | `toShareText`, `fromShareText` (R2.6, R2.11) |
| | `sha256.ts` | `sha256` (internal) |
| | `canonicalize.ts` | `canonicalize` (R1.1 to R1.3) |
| | `cartridge-id.ts` | `cartridgeId`, `makeLineage` (R1.4 to R1.8) |
| | `envelope.ts` | `buildEnvelope`, header constants (internal) |
| | `size-fns.ts` | `cartridgeSizeFns` (R2.7) |
| | `encode.ts` | `encodeCartridge` (R2.1 to R2.5) |
| | `inflate-capped.ts` | `inflateCapped` (internal, R3.3) |
| | `decode.ts` | `decodeCartridge` (R3) |
| | `share-link.ts` | `buildFragmentLink`, `parseFragmentHash`, `shareDecision`, link caps (R5.1 to R5.6) |
| | `index.ts` | named exports. `package.json` has `"sideEffects": false` |
| | `scripts/write-golden.ts` | writes `fixtures/golden-*.json` once, human reviews |
| | `test-helpers/arb-cartridge.ts` | `arbLineage`, `arbCartridge`, `reorderKeys` (not exported from the package) |
| `apps/web` | `src/cartridge-lines.ts` | every player-facing line of this spec (R3.9, R4, R5.9) |
| | `src/shelf.ts`, `src/local-storage-shelf.ts` | `ShelfStorage` logic and the `localStorage` adapter (R4.1 to R4.5) |
| | `src/open-link.ts` | `openLink` controller (R4.6 to R4.9, R4.12) |
| | `src/share-view.ts`, `src/link-actions.ts`, `src/qr-plan.ts` | pure view model, copy and share helpers, QR sizing (R5) |
| | `src/shelf-panel.tsx`, `src/link-sheet.tsx`, `src/share-modal.tsx`, `src/qr-canvas.tsx` | React views, text nodes only |
| | `src/app.tsx`, `seed-catalog.ts`, `styles.css`, `package.json` | wiring (see "Web integration") |

### Dependencies

| Item | Status |
|---|---|
| `packages/cartridge` imports | `@retrogenie/schema` and `fflate`. Nothing else. |
| `apps/web` imports | `@retrogenie/cartridge` (apps may import any package) and `qrcode-generator`. |
| `fflate` 0.8.3 | New dependency, approved (D-93, D-26). Exact pin, in `packages/cartridge`. MIT, no dependencies. |
| `qrcode-generator` 2.0.4 | New dependency, approved (D-93, D-45). Exact pin, in `apps/web`. MIT, ships `dist/qrcode.d.ts`. |
| `fast-check` 4.10.2, `@types/node` 26.6.6 | devDependencies of `packages/cartridge`, same pins as `packages/schema`. |
| Root files | Nothing: `pnpm-workspace.yaml` already globs `packages/*`, the root `vitest.config.ts` runs every test file, `typecheck` runs per package. The human runs `pnpm install` (the two dependencies are approved in D-93, but not installed yet). |

### Component diagram

<!-- mermaid-checked: no \n, no em-dash/en-dash, no {} in labels, subgraphs are id["label"], edge labels quoted as |"label"|, all subgraphs closed by end, ids unique -->
```mermaid
flowchart TD
    subgraph cfPkg["packages/cartridge, pure, no DOM"]
        cfCanon["canonicalize"]
        cfSha["sha256"]
        cfId["cartridgeId and makeLineage"]
        cfEnc["encodeCartridge"]
        cfSize["cartridgeSizeFns"]
        cfInf["inflateCapped"]
        cfDec["decodeCartridge"]
        cfB64["toShareText and fromShareText"]
        cfLink["buildFragmentLink, parseFragmentHash, shareDecision"]
    end
    subgraph cfWeb["apps/web"]
        webShelf["shelf.ts and shelf panel"]
        webOpen["open-link.ts and link sheet"]
        webShare["share-view.ts and share modal"]
        webQr["qr-plan.ts and qr canvas"]
        webApp["app.tsx"]
    end
    cfSchema["packages/schema: validateRecipe, SCHEMA_LIMITS"]
    cfFflate["fflate: deflateSync, Inflate"]
    cfStore[("localStorage")]
    cfQrLib["qrcode-generator"]

    cfId --> cfCanon
    cfId --> cfSha
    cfEnc --> cfCanon
    cfEnc --> cfSize
    cfEnc --> cfFflate
    cfSize --> cfCanon
    cfSize --> cfFflate
    cfInf --> cfFflate
    cfDec --> cfInf
    cfDec --> cfB64
    cfDec --> cfId
    cfEnc --> cfSchema
    cfDec --> cfSchema
    webShelf --> cfEnc
    webShelf --> cfDec
    webShelf -->|"get, set, remove, keys"| cfStore
    webOpen --> cfDec
    webOpen --> cfLink
    webShare --> cfEnc
    webShare --> cfLink
    webShare --> webQr
    webQr --> cfQrLib
    webApp --> webShelf
    webApp --> webOpen
    webApp --> webShare
```

### Data flows

- **Encode.** unknown input, top-level shape check, `canonicalize` (cycle, depth, node, surrogate guards), size check on the canonical bytes, lineage check, `validateRecipe` with `cartridgeSizeFns`, `buildEnvelope` (header plus `deflateSync`), size check on the envelope, `{ bytes, id }` where `id` is the first 16 bytes of `sha256(canonical)` in base64url.
- **Decode.** `string | Uint8Array`, size, strict base64url (strings only), header, flags, `inflateCapped`, fatal UTF-8, `JSON.parse`, shape and lineage, version probe, `validateRecipe` with the real decompressed size and no compressed size, id from the canonical bytes of the decoded cartridge.
- **Share.** `encodeCartridge({ recipe })`, `toShareText`, `shareDecision(text, location.href)`, then link, Copy link, Web Share, and QR when the link fits.
- **Open link.** `location.hash`, `parseFragmentHash`, `decodeCartridge`, preview or failure line, `history.replaceState` removes the fragment, Play boots the recipe once.

## Components and Interfaces

Types named `Recipe`, `ValidRecipe`, `EditError`, `SizeFns`, `EditContext`, `SCHEMA_LIMITS`, `validateRecipe` come from `@retrogenie/schema`.

### C1. Types and constants (`types.ts`)

```ts
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
export type CartridgeId = string; // 22 base64url characters
export interface Lineage { readonly parentId: CartridgeId; readonly rootId: CartridgeId; readonly generation: number }
export interface Cartridge<R extends Recipe = Recipe> { readonly recipe: R; readonly lineage?: Lineage }
export interface CanonicalError { readonly code: "not_canonical_value" }
export type EncodeErrorCode = "too_large" | "invalid" | "not_canonical_value";
export interface EncodeError { readonly code: EncodeErrorCode }
export type DecodeErrorCode = "too_large" | "bad_encoding" | "not_a_cartridge" | "newer_version" | "bad_data" | "invalid";
// `errors` is set only when code is "invalid": the schema errors in the order validateRecipe returned them.
export interface DecodeError { readonly code: DecodeErrorCode; readonly errors?: readonly EditError[] }
export interface EncodedCartridge { readonly bytes: Uint8Array; readonly id: CartridgeId }
export interface DecodedCartridge { readonly cartridge: Cartridge<ValidRecipe>; readonly id: CartridgeId }

export const FORMAT_VERSION = 1;
export const MAGIC = [0x52, 0x47, 0x43] as const; // "RGC"
export const HEADER_BYTES = 5; // magic, formatVersion, flags
export const DEFLATE_LEVEL = 6;
export const INFLATE_SLICE_BYTES = 64;
export const CANONICAL_MAX_DEPTH = 64;
export const CANONICAL_MAX_NODES = 1_000_000;
export const SIZE_UNKNOWN = Number.MAX_SAFE_INTEGER;
// ceil(cartridgeCompressedMax * 4 / 3) = 87,382: the longest unpadded base64url text of a legal envelope.
export const SHARE_TEXT_MAX_CHARS = Math.ceil((SCHEMA_LIMITS.cartridgeCompressedMax * 4) / 3);
```

`decodeCartridge` returns a `ValidRecipe` without a cast: the object is built from the value that `validateRecipe` returned (`result.value`), the only place the brand exists. `Cartridge<ValidRecipe>` is assignable to `Cartridge`.

### C2. Base64url and SHA-256

```ts
export function toShareText(bytes: Uint8Array): string;
export function fromShareText(text: string): Result<Uint8Array, { readonly code: "bad_encoding" }>;
export function sha256(bytes: Uint8Array): Uint8Array; // 32 bytes, internal
```

Alphabet `A-Z a-z 0-9 - _`, written 3 bytes to 4 characters, a tail of 1 byte to 2 characters, a tail of 2 bytes to 3. No padding. `fromShareText` is strict: any character outside the alphabet (including `=`, spaces, line breaks), or a length where `length % 4 === 1`, returns `bad_encoding`. It does not check the unused low bits of the last character, so two texts can decode to the same bytes. That is harmless because the id comes from the content. The empty string decodes to zero bytes. Both functions use lookup tables and a plain loop, not `btoa` or `Buffer`.

`sha256` follows FIPS 180-4: 64 round constants, `Uint32Array(64)` schedule, padding with `0x80`, zeros, and a 64-bit big-endian bit length (hi word `floor(len / 2^29)`, lo word `(len << 3) >>> 0`). Test vectors (`sha256.test.ts`): empty input `e3b0c442 98fc1c14 9afbf4c8 996fb924 27ae41e4 649b934c a495991b 7852b855`; `abc` `ba7816bf 8f01cfea 414140de 5dae2223 b00361a3 96177a9c b410ff61 f20015ad`; `abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq` `248d6a61 d20638b8 e5c02693 0c3e6039 a33ce459 64ff2167 f6ecedd4 19db06c1`; one million `a` `cdc76e5c 9914fb92 81a1c7e2 84d73e67 f1809a48 a497200e 046d39cc c7112cd0`. A property test compares against `node:crypto` for random inputs of length 0 to 300, which covers the 55, 56, 63, and 64 byte padding edges.

### C3. Canonical JSON (`canonicalize.ts`)

```ts
export function canonicalize(value: unknown): Result<Uint8Array, CanonicalError>;
export function canonicalString(value: unknown): Result<string, CanonicalError>; // internal helper, same rules
```

`canonicalize` is `canonicalString` then `TextEncoder`. The walk, with `depth` starting at 0 and a shared node counter:

| Value | Output |
|---|---|
| `null`, `true`, `false` | `null`, `true`, `false` |
| `number` | finite only: `JSON.stringify(n)`. This is the ECMAScript number-to-string form that RFC 8785 requires, and it writes `-0` as `0`. Unsafe integers and non-integers need no special case. NaN and infinities are rejected. |
| `string` | scan the UTF-16 code units. A high surrogate not followed by a low one, or a low surrogate not preceded by a high one, is rejected. Otherwise `JSON.stringify(s)`, which escapes `"`, `\`, and U+0000 to U+001F as `\b \t \n \f \r` or lowercase `\u00xx`, and leaves every other character literal. This is exactly RFC 8785 section 3.2.2.2. |
| array | `[` items joined by `,` `]`. A hole, or any item the walk rejects, rejects the whole value. |
| plain object (prototype `Object.prototype` or `null`) | `Reflect.ownKeys`. A symbol key, a non-enumerable key, or an accessor property is rejected. Keys are sorted with the default `Array.prototype.sort` (UTF-16 code unit order, as RFC 8785 section 3.2.3 requires). Each member is `JSON.stringify(key)` `:` value. Values are read with `Object.getOwnPropertyDescriptor(o, key).value`, and no code ever assigns `obj[key]`, so a key named `__proto__`, `constructor`, or `prototype` is an ordinary key. |
| anything else (`undefined`, function, symbol, bigint, `Date`, `Map`, class instance, typed array) | rejected |

Guards: a `Set` of the objects on the current path rejects a cycle. `depth > CANONICAL_MAX_DEPTH` or more than `CANONICAL_MAX_NODES` visited values rejects hostile nesting and shared-reference blow-up. Every rejection is `{ ok: false, error: { code: "not_canonical_value" } }`. The function never throws: the whole body sits in `try/catch` that returns the same error, and it never writes to its input.

Test vectors (`canonicalize.test.ts`):
- RFC 8785 section 3.2.3 sample. Input `{"numbers":[333333333.33333329,1E30,4.50,2e-3,0.000000000000000000000000001],"string":"\u20ac$\u000F\u000aA'\u0042\u0022\u005c\\\"/","literals":[null,true,false]}` gives `{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"€$\u000f\nA'B\"\\\\\"/"}`.
- Key order by UTF-16 units: keys `\u20ac`, `\r`, `\ufb33`, `1`, `\ud83d\ude00`, `\u0080`, `\u00f6` come out as `\r`, `1`, `\u0080`, `\u00f6`, `\u20ac`, `\ud83d\ude00`, `\ufb33`.
- Numbers: `[0, -0, 1, 4.5, 1e21, 1e-7, 5e-324, 1.7976931348623157e308, 9007199254740991]` gives `[0,0,1,4.5,1e+21,1e-7,5e-324,1.7976931348623157e+308,9007199254740991]`.
- Strings: control characters and `\u007f`, `\u2028`, and an emoji pair come out as `JSON.stringify` writes them. `"\ud800"` alone is rejected, `"\ud83d\ude00"` is accepted.
- `JSON.parse('{"__proto__":1,"a":2}')` gives `{"__proto__":1,"a":2}` and `Object.prototype` is unchanged afterwards.
- Rejected: cycle, depth 65, `undefined` as an object value or array item, sparse array, `NaN`, `Infinity`, `Date`, `Map`, function, symbol, bigint, a getter, a symbol key, and a value 65 levels deep. The input is deep-equal to a copy made before the call.

### C4. Id and lineage (`cartridge-id.ts`)

```ts
export function cartridgeId(cartridge: Cartridge): Result<CartridgeId, CanonicalError>;
export function makeLineage(parent: Cartridge): Result<Lineage, CanonicalError>;
```

`cartridgeId` canonicalizes the whole `{ recipe, lineage? }` object, hashes it, and writes `toShareText(sha256(bytes).subarray(0, 16))`, which is 22 characters. `makeLineage` computes `parentId = cartridgeId(parent)`, then `rootId = parent.lineage?.rootId ?? parentId` and `generation = (parent.lineage?.generation ?? 0) + 1`. If that generation is not a safe integer it returns `not_canonical_value` (the one code of the closed set, R1.8). Neither function reads a clock, a random source, or the environment.

### C5. Envelope, encode, size functions

```ts
export function encodeCartridge(input: unknown): Result<EncodedCartridge, EncodeError>;
export const cartridgeSizeFns: SizeFns;
// internal
export function buildEnvelope(canonical: Uint8Array): Uint8Array; // 5-byte header then deflateSync(canonical, { level: 6 })
```

`buildEnvelope` writes `0x52 0x47 0x43`, `FORMAT_VERSION`, `0`, then `deflateSync(canonical, { level: DEFLATE_LEVEL })`. Raw deflate, never `CompressionStream` (D-26).

`encodeCartridge` runs this order and returns the first failure. The whole body is in `try/catch` that returns `invalid`, so it never throws.

1. Shape: a plain object (prototype `Object.prototype` or `null`), own keys only `recipe` and `lineage`, own `recipe`, and an own `lineage` that passes `readLineage` (below). A `lineage` key whose value is `undefined` is invalid. Fails with `invalid`.
2. `canonicalize(input)` fails with `not_canonical_value`. After this the value is acyclic, shallow, and JSON-like, which `validateRecipe` needs to avoid unbounded recursion.
3. Canonical bytes longer than `SCHEMA_LIMITS.cartridgeDecompressedMax` fail with `too_large`, before any compression.
4. `validateRecipe(input.recipe, { catalog: [], limits: SCHEMA_LIMITS, sizeFns: cartridgeSizeFns })`. On errors: `too_large` if every code is `decompressed_too_large`, `encoded_too_large`, or `size_function_failed`, else `invalid`.
5. `buildEnvelope`. An envelope longer than `SCHEMA_LIMITS.cartridgeCompressedMax` fails with `too_large`.
6. `{ ok: true, value: { bytes, id } }` with `id` from the step 2 bytes.

`readLineage(value: unknown): Lineage | null` is shared with decode. It accepts a plain object with exactly the keys `parentId`, `rootId`, `generation`, two strings matching `/^[A-Za-z0-9_-]{22}$/`, and `generation` an integer with `Number.isSafeInteger(g) && g >= 1`. It builds a fresh object from checked fields.

`cartridgeSizeFns`:
- `decompressed(recipe)`: `canonicalize({ recipe })` length, or `SIZE_UNKNOWN` if it fails.
- `encoded(recipe)`: `canonicalize({ recipe })`; on failure or when the bytes exceed the decompressed cap return `SIZE_UNKNOWN` (no deflate is spent on an oversize value); else `buildEnvelope(bytes).length`.
- Both are wrapped in `try/catch` that returns `SIZE_UNKNOWN`. For a recipe that `encodeCartridge` accepts (no lineage), `encoded(recipe)` equals `bytes.length` exactly (R2.7).

Cost: `validateRecipe` calls both, so each `applyOps` in the web app canonicalizes twice and deflates once. No memo (decision 7).

### C6. Decode (`decode.ts`, `inflate-capped.ts`)

```ts
export function decodeCartridge(input: string | Uint8Array): Result<DecodedCartridge, DecodeError>;
// internal
export function inflateCapped(payload: Uint8Array, maxBytes: number, onChunk?: (length: number) => void): Result<Uint8Array, { readonly code: "too_large" | "bad_data" }>;
```

The body is in `try/catch` that returns `bad_data`, so it cannot throw (R3.7). It never writes to `input`: only `subarray` views are used.

| Step | Guard | Rule | Code |
|---|---|---|---|
| 0 | Type | `typeof input === "string"` is Share_Text. `input instanceof Uint8Array` is bytes. Anything else (typed `string \| Uint8Array`, but untrusted at runtime) | `not_a_cartridge` |
| 1 | Size | string longer than `SHARE_TEXT_MAX_CHARS`, or bytes longer than `cartridgeCompressedMax` | `too_large` |
| 2 | Encoding | strings only: `fromShareText`. Bytes skip this step. | `bad_encoding` |
| 3 | Magic | fewer than 3 bytes, or not `RGC` (so empty input lands here) | `not_a_cartridge` |
| 4 | Header | fewer than 5 bytes, or `formatVersion` is 0, or `flags` is not 0 | `bad_data` |
| 4b | Version | `formatVersion > FORMAT_VERSION` (checked before the flags rule) | `newer_version` |
| 5 | Inflate | payload (`subarray(5)`) is empty, or `inflateCapped` fails with `bad_data`. `inflateCapped` returns `too_large` past the cap. | `bad_data`, `too_large` |
| 6 | JSON | fatal `TextDecoder("utf-8", { fatal: true, ignoreBOM: true })` (a BOM stays in the text and fails the parse), `JSON.parse` in `try`, result is a plain non-array object, own keys only `recipe` and `lineage`, own `recipe`, own `lineage` passes `readLineage` | `bad_data` |
| 7 | Versions | `newerVersion(recipe)` below | `newer_version` |
| 8 | Validate | `validateRecipe(recipe, DECODE_CTX)` | `invalid` with `errors` |
| 9 | Id | `cartridgeId` of the decoded cartridge. It cannot fail after step 8 (strings are limited to glyphs, ids to the base64url alphabet), and if it did, `bad_data`. | `bad_data` |

`inflateCapped(payload, maxBytes, onChunk)`:
1. `chunks: Uint8Array[] = []`, `total = 0`, `overflow = false`. `inflate = new Inflate((chunk) => { onChunk?.(chunk.length); total += chunk.length; if (total > maxBytes) { overflow = true; return; } chunks.push(chunk); })`.
2. For `i` from 0 in steps of `INFLATE_SLICE_BYTES`: `inflate.push(payload.subarray(i, end), end === payload.length)`. After each push, if `overflow` stop at once, drop `chunks`, and return `too_large`.
3. A push can throw. `fflate` throws an `Error` on corrupt data (`invalid distance`, and so on) and on a truncated stream when the last slice is pushed with `final = true` (`unexpected EOF`). Both are caught and mapped to `bad_data`. Checked against fflate 0.8.3 (2026-11-20): truncated input throws, garbage throws, trailing bytes after the last block are ignored, an empty payload produces no output and no error (so step 5 rejects it first).
4. Return the concatenation of `chunks` (at most `maxBytes` bytes).

Memory bound: one 64-byte input slice can expand to at most 1,032 times its size (deflate's ratio limit), so one chunk is at most 66,048 bytes. R3.3 says the same: the inflate retains at most `maxBytes` of output and may overshoot that cap by at most one output chunk (about 66 KB) before it stops. The overshoot chunk is never kept, so peak output memory is `maxBytes + 66,048` plus `fflate`'s 32 KB window. The spy `onChunk` lets the bomb test assert that the sum of chunk lengths never exceeds `maxBytes + 1032 * INFLATE_SLICE_BYTES`, and that the retained output never exceeds `maxBytes`. Measured with a 4,000,000 byte zero run: 3,917 compressed bytes, chunks of 66,048 bytes at 64-byte slices (264,192 at 256), so 64 is the chosen slice.

`newerVersion(recipe: unknown): boolean` (step 7): if `recipe` is not a plain object return false. Read `schemaVersion` and `engineVersion` with `Object.getOwnPropertyDescriptor`, keep a value only if `typeof value === "number"`, put the kept values in a fresh two-key object, call `validateRecipe(probe, DECODE_CTX)`, and return true if its errors hold `newer_schema_version` or `newer_engine_version`. `validateRecipe` runs its shape stage and then its version stage before any Zod check, so a probe holding only those fields reports exactly the version verdict, and the version constants stay inside `packages/schema`. This runs before the full check so that a recipe from a newer app, which may also exceed our limits, answers `newer_version`.

`DECODE_CTX = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: { decompressed: cartridgeSizeFns.decompressed, encoded: () => 0 } }`. Checked in `validate.ts`: `sizeStage` only calls `ctx.sizeFns`, so `encoded: () => 0` skips the compressed check (R3.4), and `ctx.catalog` is never read, so an empty catalog is fine (`templateId` is checked for format only).

Trailing bytes after the deflate stream are ignored, and a changed byte in the middle gives `bad_data` or a different valid cartridge with its own id. Both are fine for CF-P2.

### C7. Share link (`share-link.ts`)

```ts
export const FRAGMENT_LINK_MAX_CHARS = 8_000; // counts the Share_Text only (D-27)
export const QR_MAX_LINK_CHARS = 1_800;       // counts the whole link (D-90 as amended); confirm by scanning on a real phone
export function buildFragmentLink(base: string, shareText: string): string;
export function parseFragmentHash(hash: string): string | null;
export type ShareDecision =
  | { readonly link: string; readonly qr: boolean; readonly reason: "qr_too_long" | null }
  | { readonly link: null; readonly qr: false; readonly reason: "too_big" };
export function shareDecision(shareText: string, base: string): ShareDecision;
```

- `buildFragmentLink`: cut `base` at its first `#`, then append `#c=` and `shareText`.
- `parseFragmentHash(hash)`: `null` unless `hash` starts with `#c=`. Otherwise everything after `#c=` (it may be the empty string, which `decodeCartridge` then rejects).
- `shareDecision`: `shareText.length > FRAGMENT_LINK_MAX_CHARS` gives `{ link: null, qr: false, reason: "too_big" }`. Otherwise `link = buildFragmentLink(base, shareText)`, and `qr` is true only when `link.length <= QR_MAX_LINK_CHARS` (1,800 passes, 1,801 does not) and every character is printable ASCII (`qrcode-generator` encodes `charCode & 0xff`, so a non-ASCII host would corrupt the code). `reason` is `"qr_too_long"` when `qr` is false.

### C8. Shelf (`apps/web/src/shelf.ts`)

```ts
export interface ShelfStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  keys(): readonly string[];
}
export type ShelfError = "save_failed" | "open_failed" | "shelf_full";
export const SHELF_MAX_ENTRIES = 24;
export type ShelfEntry =
  | { readonly ok: true; readonly id: CartridgeId; readonly title: string; readonly cartridge: Cartridge<ValidRecipe> }
  | { readonly ok: false; readonly id: CartridgeId };
export function saveToShelf(storage: ShelfStorage, cartridge: Cartridge): Result<CartridgeId, ShelfError>;
export function listShelf(storage: ShelfStorage): { readonly entries: readonly ShelfEntry[]; readonly error: ShelfError | null };
export function removeFromShelf(storage: ShelfStorage, id: CartridgeId): Result<null, ShelfError>;
```

Keys: `rg.shelf.index` holds a JSON array of ids, newest first. `rg.shelf.<id>` holds the Share_Text of one entry (the title is read by decoding). `ShelfStorage` methods are synchronous and may throw; every call is inside `try/catch`.

- `saveToShelf`: `encodeCartridge` (an error maps to `save_failed`), `toShareText`, read the index. If `id` is already in the index, rewrite its entry text and return ok (one entry per id). If the index has `SHELF_MAX_ENTRIES` ids, return `shelf_full` (a kid's game is never dropped silently). Otherwise `setItem(entry)` first, then `setItem(index)` with the id in front. Any throw is `save_failed` and the previous index is untouched.
- `listShelf`: read and parse the index. A missing key is `[]`. Text that is not JSON, not an array, or holds anything but valid ids is treated as `[]`. Then add every key `rg.shelf.<22 chars>` from `keys()` that the index lacks, at the end, so an interrupted save or a damaged index never hides an entry. For each id, `getItem`, `decodeCartridge`, and require `decoded.id === id` (storage is untrusted). Success is `{ ok: true, title: cartridge.recipe.title, ... }`, any failure is `{ ok: false, id }` (damaged). A throw on the index read or `keys()` returns `{ entries: [], error: "open_failed" }`. A throw on one entry's read marks only that entry damaged.
- `removeFromShelf` (R4.13): write the index without the id, then `removeItem(entry)`. The panel shows Remove on every entry, a damaged one included, so a full shelf or a damaged entry is never a dead end. The first tap turns the label into "Really?", a second tap removes only that entry. Any throw is `save_failed`.
- The 24 entry limit (`SHELF_MAX_ENTRIES`) and the `shelf_full` line of at most 60 characters are R4.13. The save of the current game encodes `{ recipe }` only (R4.2). The save from the preview stores the whole decoded cartridge, lineage included (R4.12).

`local-storage-shelf.ts` exports `createLocalStorageShelf(): ShelfStorage`. Each method reads `window.localStorage` at call time, so Safari private mode or blocked storage throws inside the shelf's `try/catch` and becomes a `ShelfError`. `keys()` loops `localStorage.length` and `localStorage.key(i)`.

Known limit, not solved: Safari can delete script-written storage after 7 days without use for a site that is not installed. The shelf panel shows `SHELF_KEEP_LINE` (installing keeps the shelf safe). See `docs/deferred.md`.

### C9. Open link (`apps/web/src/open-link.ts`)

```ts
export type OpenLinkState =
  | { readonly kind: "idle" }
  | { readonly kind: "preview"; readonly cartridge: Cartridge<ValidRecipe>; readonly id: CartridgeId }
  | { readonly kind: "failed"; readonly line: string };
export interface OpenLinkDeps {
  readonly hash: string;                              // location.hash
  readonly pathAndSearch: string;                     // location.pathname + location.search
  readonly decode: (input: string) => ReturnType<typeof decodeCartridge>;
  readonly replaceUrl: (url: string) => void;         // history.replaceState(history.state, "", url)
}
export interface OpenLink {
  readonly state: OpenLinkState;
  play(): Cartridge<ValidRecipe> | null;              // the cartridge on the first call, null after
  dismiss(): void;                                    // Close: state becomes idle, nothing boots or saves
}
export function openLink(deps: OpenLinkDeps): OpenLink;
export function decodeLine(code: DecodeErrorCode): string; // from cartridge-lines.ts
export function previewButtons(): readonly ["Play", "Save to shelf", "Close"]; // R4.6
export function failedButtons(): readonly ["Close"];                           // R4.8
```

`openLink` runs once per address: `parseFragmentHash` returns `null` gives `idle` and nothing else happens. Otherwise it decodes, builds the state (`preview`, or `failed` with `decodeLine(code)`), then calls `replaceUrl(pathAndSearch)` in a `try/catch` (a sandbox can refuse it), so the fragment is gone in the same tick, without a reload and without a history entry (R4.9). The decoded recipe is held but not booted. `play()` has a closure flag and returns the cartridge only the first time, so double taps in one tick boot once (R4.7). Save to shelf calls `saveToShelf(storage, cartridge)` with the whole decoded cartridge (lineage kept, R4.12) and does not change the `OpenLink`, so Play stays possible.

`dismiss()` (Close, R4.6 and R4.8) sets `state` to `{ kind: "idle" }` and drops the held cartridge reference, so a later `play()` returns `null` and nothing can boot it. It saves nothing and touches no storage. Calling it twice, or from `idle`, is harmless. After a `play()` it changes nothing about the booted game. The `state` field is a getter over the closure, so the component reads the new state after a dismiss. The preview and the failure line are overlay sheets over the running game, so after Close the game and its Recipe are as they were.

### C10. Share modal, copy, QR (`apps/web`)

`share-view.ts`:
```ts
export interface ShareView { readonly link: string | null; readonly showQr: boolean; readonly line: string | null; readonly title: string }
export function buildShareView(cartridge: Cartridge, base: string): ShareView;
```
It calls `encodeCartridge`, `toShareText`, `shareDecision`. An encode error or `reason: "too_big"` gives `{ link: null, showQr: false, line: TOO_BIG_TO_SHARE }`. `qr_too_long` gives the link, `showQr: false`, and `QR_TOO_LONG`. `title` is `cartridge.recipe.title`, used as plain text.

`link-actions.ts` (no DOM types, everything injected):
```ts
export interface CopyEnv { readonly writeText: ((text: string) => Promise<void>) | null; readonly selectAndCopy: () => boolean }
export type CopyOutcome = "copied" | "failed";
export async function copyLink(text: string, env: CopyEnv): Promise<CopyOutcome>;
export async function shareLink(share: ((data: { title: string; url: string }) => Promise<void>) | null, data: { title: string; url: string }): Promise<void>;
export const COPY_CONFIRM_MS = 3_000;
```
`copyLink`: if `writeText` exists, await it in `try`; success is `copied`. On a missing or rejected `writeText` (the Clipboard API needs HTTPS or localhost, so a plain-http address lands here), call `selectAndCopy()` in `try` (the component selects the link `<textarea>` and runs `document.execCommand("copy")`). `true` is `copied`, otherwise `failed`, and the textarea stays selected so the player can copy by hand (R5.10). `shareLink` swallows every error and a missing `share` (R5.4, R5.7). The component shows the confirmation line with a `setTimeout(COPY_CONFIRM_MS)` that is cleared when the modal closes.

`qr-plan.ts`:
```ts
export const QR_QUIET_MODULES = 4;
export const QR_MIN_CELL_DEVICE_PX = 2;
export interface QrPlan { readonly cellDevicePx: number; readonly canvasDevicePx: number; readonly cssPx: number }
export function qrPlan(moduleCount: number, availableCssPx: number, devicePixelRatio: number): QrPlan | null;
```
`cells = moduleCount + 2 * QR_QUIET_MODULES`, `cellDevicePx = floor(availableCssPx * devicePixelRatio / cells)`. Below `QR_MIN_CELL_DEVICE_PX` the plan is `null` and the component hides the QR and shows `QR_TOO_LONG`. Otherwise `canvasDevicePx = cells * cellDevicePx` and `cssPx = canvasDevicePx / devicePixelRatio`. Cells are whole device pixels, so no blur.

`qr-canvas.tsx` takes `link`, calls `qrcode(0, "L")`, `addData(link)`, `make()`, then `qrPlan(qr.getModuleCount(), Math.min(QR_BOX_MAX_CSS_PX, boxWidth), window.devicePixelRatio)`, where `QR_BOX_MAX_CSS_PX = 300` and `boxWidth` is the width of the sheet's content box. On the canvas: fill white over the whole area, `translate(QR_QUIET_MODULES * cell, ...)`, `qr.renderTo2dContext(ctx, cell)` (it paints black and white cells itself), CSS `image-rendering: pixelated`. The colors are black on white whatever the haunted palette. Any throw, or a null plan, sets a `failed` flag and the component renders nothing, and the modal keeps the other controls (R5.7). No request leaves the device. Density, measured with `qrcode-generator` 2.0.4 at level `L`, type 0, for a link of base64url text behind a 34-character base (run once in a scratch folder, not in the repo):

| Link length | QR version | Modules | Cells (with 4 module quiet zone) | Device px per cell at 280 CSS px, ratio 1 / 2 / 3 |
|---|---|---|---|---|
| 1,500 | 28 | 129 | 137 | 2 / 4 / 6 |
| 1,800 and 1,801 | 31 | 141 | 149 | 1 / 3 / 5 |

So the cap of 1,800 gives the densest code the app draws: 149 cells. Consequence: at 280 CSS px the plan is `null` at ratio 1 (1 px per cell is below `QR_MIN_CELL_DEVICE_PX`), and non-null at ratio 2 (3 px, a 447 device px canvas, 223.5 CSS px) and ratio 3 (5 px, 745 device px, about 248 CSS px). Phones are ratio 2 to 3, so they get crisp cells. A ratio-1 desktop would show `QR_TOO_LONG` plus the link, which hurts the demo where a phone scans a desktop screen. So the box is `min(300, sheet width)` CSS px (decision 16): 300 px at ratio 1 gives 2 px cells (298 px canvas), so a desktop still shows a QR. The minimum cell stays 2 device pixels and the cap stays 1,800. Tests for `qrPlan` use the measured module count 141: non-null at 280 px for ratio 2 and 3, `null` at 280 px and ratio 1, non-null at 300 px and ratio 1. A second test draws a real `qrcode-generator` code for a 1,800 character link and for a 1,801 character link and checks `getModuleCount()` is 141 (the plan numbers above follow from it).

`share-modal.tsx`: a bottom sheet in the style of `genie-drawer.tsx` (`inert`, `aria-hidden`, a `Close` button). It shows the intro line, a read-only `<textarea>` with the link (this is also the selection fallback), the QR, `Copy link`, `Share` (only if `typeof navigator.share === "function"`), the one-line message, and the 3 second confirmation. When `link` is null it shows only the too-big line and Close. Titles and link are React text nodes or a textarea value, never markup.

### C11. Lines (`apps/web/src/cartridge-lines.ts`)

Constants, worded per `haunted-voice.md` (short, plain, no blame, say what to do next). Lines that R4 limits to 60 characters are marked.

| Constant | Text |
|---|---|
| `DECODE_LINES.too_large`, `.bad_encoding`, `.not_a_cartridge`, `.bad_data` | `This cartridge is broken or too big. Try a new link?` |
| `DECODE_LINES.newer_version` | `Update the app to play this cartridge.` |
| `DECODE_LINES.invalid` | `This cartridge is broken. Try a new link?` |
| `SHELF_DAMAGED` (60) | `This cartridge is damaged.` |
| `SHELF_LINES.save_failed` (60) | `Could not save this cartridge. Try again?` |
| `SHELF_LINES.open_failed` (60) | `The shelf would not open. Try again later.` |
| `SHELF_LINES.shelf_full` (60) | `Your shelf is full. Remove a cartridge first.` |
| `SHELF_SAVED` | `Sealed in the cartridge.` |
| `SHELF_EMPTY` | `Your shelf is empty. Spooky. Make your first game!` |
| `SHELF_KEEP_LINE` | `Install the app so your shelf stays safe.` |
| `SHARE_INTRO` | `Pass this cartridge to a friend.` |
| `TOO_BIG_TO_SHARE` | `This game is too big to share by link yet.` |
| `QR_TOO_LONG` | `This link is too long for a QR code. Copy it instead!` |
| `COPIED`, `COPY_FAILED` | `Link copied!`, `Could not copy. Select the link and copy it by hand.` |
| Buttons | `Play`, `Save to shelf`, `Copy link`, `Share`, `Shelf`, `Save this game`, `Remove`, `Really?`, `Close`. `Close` is also the dismiss button of the preview (R4.6) and of the failure line (R4.8), and closes the share modal and the shelf. |

### Web integration (`app.tsx` and friends)

`app.tsx` today holds `seedId`, `working` (a `ValidRecipe` after genie edits or null), and boots through `useMemo(createGameHost(activeRecipe, ...))`. It auto-boots the picked seed after "Tap to Start". The design adds, without changing that:

- **Size functions.** `editCtx.sizeFns` becomes `cartridgeSizeFns` (R2.8). `seed-catalog.ts` swaps `standInSizeFns` for `cartridgeSizeFns` in `loadSeedCatalog`. Production files that must not import `@retrogenie/schema/stand-in` any more: `app.tsx`, `seed-catalog.ts`. R2.8 covers production files of `apps/web` only, so the three test files that keep the stand-in because they test genie or camera logic and not sizes may do so: `genie-client.test.ts`, `genie-chips.test.ts`, `camera-ops.test.ts`. A test `size-fns-wiring.test.ts` scans production files of `apps/web/src` for the stand-in import. `apps/api` is unchanged (decision 9).
- **Opening a link.** A module-level `const initialLink = openLink(windowDeps)` in `app.tsx` runs once at import, beside the existing module-level `catalog`, so React Strict Mode cannot run it twice. State `incoming` starts from `initialLink.state`, and a `hashchange` listener replaces it with a new `openLink(...)` (a link opened into an already open tab). The default seed boots as today and the overlay appears after "Tap to Start". A `failed` state is a non-pausing note with a `Close` button that calls `dismiss()`, so the current game keeps running with its Recipe (R4.8). A `preview` state is an overlay sheet that pauses the game like the other sheets (`sheetOpen` gains `shareOpen || shelfOpen || incoming.kind === "preview"`). `Close` calls `dismiss()` and re-reads the state, so the sheet disappears and the game resumes unchanged (R4.6).
- **Play.** A single `playCartridge(cartridge)` does `setWorking(cartridge.recipe)`, closes the sheet, and drops held buttons. The preview Play calls `initialLink.play()` first and ignores a `null`. After a Close, `play()` returns `null`, so a dismissed preview never boots. Shelf Play calls `playCartridge` with the decoded cartridge of that entry.
- **Buttons.** A second row under `.picker` with `Share` and `Shelf` (44 px minimum). `Save this game` lives in the shelf panel and saves `{ recipe: activeRecipe }`. The existing picker row is already full, so a second row is used. Check it by hand at 320 by 568 CSS px.
- **Styles.** `styles.css` gets `.sheet` (shared by share, shelf, preview: bottom sheet, `height: min(92dvh, 560px)`, internal scroll only), `.sheet button` with `min-width` and `min-height` of 44 px, `.link-note`, and `.qr` (white background, `image-rendering: pixelated`). No page scroll is introduced.

The preview shows the title as a text node and exactly three buttons, `Play`, `Save to shelf`, and `Close` (R4.6, `previewButtons()`), plus the one-line save result. Nothing else is clickable in it. The failure line has one button, `Close` (R4.8, `failedButtons()`). Every button, `Close` and `Remove` included, has a 44 by 44 CSS px target (R4.11).

## Data Models

| Model | Shape |
|---|---|
| Cartridge | `{ recipe: Recipe, lineage?: Lineage }`. The recipe holds art, audio, and the label style. |
| Canonical bytes | UTF-8 of the RFC 8785 form of the whole Cartridge, at most `cartridgeDecompressedMax`. |
| Envelope | bytes 0 to 2 `RGC`, byte 3 `formatVersion` (1), byte 4 flags (0), bytes 5 and on raw deflate of the canonical bytes. At most `cartridgeCompressedMax`. |
| Share_Text | the envelope as unpadded base64url, at most `SHARE_TEXT_MAX_CHARS`. |
| Fragment_Link | `<base without #>#c=<Share_Text>` |
| Cartridge_Id | 22 base64url characters, the first 16 bytes of `sha256(canonical bytes)`. |
| Shelf index | `rg.shelf.index`: JSON array of ids, newest first, at most 24. Entries: `rg.shelf.<id>` holds a Share_Text. |
| Golden fixture | `fixtures/golden-cartridge.json` (a seed recipe plus a lineage), `fixtures/golden.json` (`{ shareText, id }`). `scripts/write-golden.ts` writes them once and the human reviews the diff. The test reads them and never rewrites them. |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Reflection: prework items 1.5, 2.1, 2.6, 2.7, 2.10, and 2.12 all describe the encode and decode round trip and its determinism, so they are one property. Items 3.1 and 3.7 are the one totality property. Everything else is an example or edge-case test (see the table in Testing Strategy).

### Property 1: CF-P1 Round trip, determinism, and ids

For any valid cartridge `c`, any permutation of the object keys of `c` (called `c'`), and any byte array `b`:
1. `encodeCartridge(c)` is ok, and `encodeCartridge(c').bytes` equals it byte for byte, with the same `id`.
2. `decodeCartridge(bytes)` and `decodeCartridge(toShareText(bytes))` are ok and give a cartridge deep-equal to `c` and the same `id`.
3. `cartridgeSizeFns.encoded(c.recipe)` equals `encodeCartridge({ recipe: c.recipe }).bytes.length`, and `cartridgeSizeFns.decompressed(c.recipe)` equals the canonical length of `{ recipe }`.
4. `fromShareText(toShareText(b))` is ok with bytes equal to `b`, and `toShareText(b)` matches `/^[A-Za-z0-9_-]*$/`.
5. A copy of `c` with one changed title character, or with the lineage `generation` raised by one, has a different `id`.

**Validates: Requirements 1.5, 2.1, 2.6, 2.7, 2.10, 2.12**

Generator: `arbCartridge` in `packages/cartridge/src/test-helpers/arb-cartridge.ts`: `fc.record({ recipe: arbRecipe, lineage: arbLineage }, { requiredKeys: ["recipe"] })`, then `.filter` to cartridges whose recipe passes `validateRecipe` with `cartridgeSizeFns`. `arbRecipe` comes from `@retrogenie/schema/testing`. `arbLineage` is `fc.record({ parentId: arbId22, rootId: arbId22, generation: fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }) })` with `arbId22 = fc.stringMatching(/^[A-Za-z0-9_-]{22}$/)`. `reorderKeys(c, seed)` deep-copies `c` into null-prototype-safe objects, inserting keys in the order a seeded Fisher-Yates gives. Bytes: `fc.uint8Array({ maxLength: 512 })`. One property test, at least 100 runs.

### Property 2: CF-P2 Decode is total and its output is trustworthy

For any input `x` of the families below, `decodeCartridge(x)` returns without throwing and leaves `x` unchanged. If it is ok, the cartridge's recipe passes `validateRecipe` with `DECODE_CTX` and the id is 22 base64url characters. If it is an error, `code` is one of `too_large`, `bad_encoding`, `not_a_cartridge`, `newer_version`, `bad_data`, `invalid`, and `errors` is present exactly when the code is `invalid`.

**Validates: Requirements 3.1, 3.7**

Generator `arbDecodeInput`, one `fc.oneof` of these families (each an arbitrary):
1. `fc.string()`, and `fc.string({ unit: "binary" })`.
2. base64url strings: `fc.stringMatching(/^[A-Za-z0-9_-]{0,200}$/)` and the same with one bad character inserted.
3. `fc.uint8Array({ maxLength: 2_000 })`.
4. magic and version prefix then random bytes: `[0x52, 0x47, 0x43, 1, 0]` followed by `fc.uint8Array(...)`, plus the same with random `formatVersion` and `flags` bytes.
5. a real envelope (drawn from a pool built once at module load from the four `templates/*.json` and 6 `fc.sample(arbCartridge, 6)` values) with one byte flipped at a random index, as bytes and as Share_Text.
6. a real envelope cut at a random length, as bytes and as Share_Text.
7. a real envelope followed by `fc.uint8Array({ maxLength: 64 })` trailing bytes.
8. a crafted bomb: header plus `deflateSync(new Uint8Array(n))` with `n` from `fc.integer({ min: 1, max: 4_000_000 })`. If `n > SCHEMA_LIMITS.cartridgeDecompressedMax` the result must be `too_large`.
9. long input: a `Uint8Array` of `cartridgeCompressedMax + 1` bytes, and a string of `SHARE_TEXT_MAX_CHARS + 1` characters, which must be `too_large`.

One property test, at least 300 runs. The bomb early-stop is checked by an example test (see below) because the property cannot see inside `inflateCapped`.

## Error Handling

| What fails | Rejected as | Player sees | What stays unchanged |
|---|---|---|---|
| Hostile or oversize link | `decodeCartridge` error code (table in C6) | the one line of `DECODE_LINES[code]`, no code, stack, or cartridge text | shelf, running game, current recipe (R3.10, R4.8) |
| Empty `#c=` | `not_a_cartridge` | same line | same |
| Newer app version | `newer_version` | `Update the app to play this cartridge.` | same |
| `encodeCartridge` error on Share | `too_large`, `invalid`, `not_canonical_value` | `TOO_BIG_TO_SHARE`, no link, no QR | recipe |
| Link above 8,000 Share_Text characters | `shareDecision` `too_big` | same | recipe |
| Link above 1,800 characters | `shareDecision` `qr_too_long` | link, Copy link, Share, and `QR_TOO_LONG` | recipe |
| QR draw throws, or no room for 2 pixel cells (for example a 1,800 character link in a box under 298 device pixels at ratio 1) | `failed` flag in the QR view | QR hidden, `QR_TOO_LONG`, the link stays | other controls keep working |
| No Clipboard API, or `writeText` rejects | `copyLink` fallback | text selected and copied if `execCommand` works | modal stays open |
| Both copy paths fail | `copyLink` `failed` | `COPY_FAILED`, link selected | modal stays open |
| Web Share missing, cancelled, or rejects | swallowed | nothing (button hidden when missing) | modal stays open |
| `setItem` throws (quota, Safari private mode) | `save_failed` | `SHELF_LINES.save_failed` | previous index and entries, current recipe |
| `getItem` or `keys` throws on open | `open_failed` | empty list and `SHELF_LINES.open_failed` | stored data |
| Shelf has 24 entries (R4.13) | `shelf_full` | `SHELF_LINES.shelf_full` (at most 60 characters), Remove on every entry | previous entries, current recipe |
| Player taps Close on the preview or the failure line | `dismiss()` | the sheet disappears | the held cartridge is dropped, nothing boots, nothing is saved, the game is as it was |
| Stored entry fails decode or its id differs from its key | entry `ok: false` | `SHELF_DAMAGED` and a Remove button, not booted or previewed | other entries keep listing |
| `history.replaceState` throws | swallowed | nothing | fragment may stay in the address bar |
| `fflate` throws mid-inflate | `bad_data` | broken line | everything |
| Unexpected exception in encode or decode | `invalid` or `bad_data` | broken line | everything |

## Testing Strategy

Vitest plus fast-check 4.10.2, headless in Node, `*.test.ts` next to the code (`vitest.config.ts` copied from `packages/schema`). CF-P1 and CF-P2 are single property tests whose names start with the property ID. PBT applies to the codec and decoder (pure functions, large input space). It does not apply to the React views, the CSS, or `localStorage`, which use example tests with fakes and a manual phone check. Every web module above is pure Node logic with injected effects, as `genie-client.ts` is, so no DOM test environment is added.

| Test (file) | Kind | Requirements |
|---|---|---|
| CF-P1 (`cartridge.prop.test.ts`) | property | 1.5, 2.1, 2.6, 2.7, 2.10, 2.12 |
| CF-P2 (`decode.prop.test.ts`) | property | 3.1, 3.7 |
| `canonicalize.test.ts`: RFC vectors, key order, numbers, strings, `__proto__`, rejects, input unchanged | example | 1.1, 1.2, 1.3 |
| `cartridge-id.test.ts`: id equals Node `crypto` SHA-256 of the canonical bytes (first 16 bytes, base64url); `makeLineage` with no lineage, with lineage, and a chain of three; not-canonical rejects | example | 1.4, 1.6, 1.8 |
| `no-nondeterminism.test.ts`: source scan of `src/**` without `*.test.ts` for `Date`, `Math.random`, `performance`, `process`, `crypto`, `CompressionStream`, `eval`, `new Function`; repeat calls equal | example | 1.7, 2.2, 3.8 |
| `sha256.test.ts`: NIST vectors and a `node:crypto` property | example and property helper | 1.4 |
| `encode.test.ts`: hostile sweep (`arbHostile`, `null`, extra key, `lineage: undefined`) gives one code of the closed set and no throw; header bytes `RGC`, 1, 0; oversize canonical bytes `too_large` before deflate; injected-cap envelope test for the 64 KB rule | example | 2.1, 2.3, 2.4, 2.5 |
| `golden.test.ts`: the pinned envelope Share_Text and id of the fixture, plus decode of the pinned text | example | 2.9 |
| `size-fns.test.ts`: values for a seed, `SIZE_UNKNOWN` for a cyclic or surrogate value, never throws | example | 2.7 |
| `base64url.test.ts`: alphabet, `=`, space, newline, `length % 4 === 1`, the empty string | edge case | 2.11 |
| `decode.test.ts`: one crafted input per guard of the C6 table, each also failing a later guard, so the earlier code must win; version probe (newer schema or engine with an over-long array still gives `newer_version`); two schema errors keep their order; lineage shape cases; non-zero flags; BOM; invalid UTF-8; empty payload | example | 3.2, 3.4, 3.5, 3.6 |
| `inflate-capped.test.ts`: bomb of 4,000,000 zeros with the `onChunk` spy: result `too_large`, retained output at most `maxBytes`, total spied length at most `maxBytes + 1032 * INFLATE_SLICE_BYTES` (the one-chunk overshoot of R3.3), and fewer pushes than slices; corrupt, truncated, and trailing-byte streams | example | 3.3 |
| `seed-round-trip.test.ts`: the four templates encode, decode equal, Share_Text length at most `FRAGMENT_LINK_MAX_CHARS`; lengths are printed | example | 2.10, 5.2 |
| `share-link.test.ts`: build with and without an existing fragment, parse, `shareDecision` at the three boundaries (8,000 and 8,001 text characters; link of 1,800 and 1,801 characters; non-ASCII base) | example | 5.1, 5.2, 5.5, 5.6 |
| `shelf.test.ts` (fake storage): save twice gives one entry; save of the current game encodes `{ recipe }` with no lineage (R4.2); save of a decoded cartridge keeps its lineage and id (R4.12); list decodes; damaged entry among good ones; id mismatch; throwing storage maps to the three `ShelfError`s and leaves data alone; 25th entry gives `shelf_full` (line at most 60 characters) and changes nothing; corrupt index; orphan entry recovered; remove deletes only that entry, and works on a damaged entry and on a full shelf | example | 4.1 to 4.5, 4.12, 4.13 |
| `open-link.test.ts`: no fragment is idle; good link is preview and boots nothing; `previewButtons()` is exactly Play, Save to shelf, Close; `play()` twice returns the cartridge once; `dismiss()` from `preview` gives `idle`, boots nothing, saves nothing, and a later `play()` returns `null`; `dismiss()` from `failed` gives `idle`; `dismiss()` twice is harmless; `dismiss()` after `play()` leaves the game booted once; empty `#c=`, garbage, and newer version give `failed` with the exact line and no cartridge; `replaceUrl` called once with the path and search only; a throwing `replaceUrl` is swallowed; save keeps the preview | example | 3.9, 3.10, 4.6 to 4.9, 4.12 |
| `share-view.test.ts`, `link-actions.test.ts`, `qr-plan.test.ts`: too big shows no link; link without QR above the cap; `copyLink` with clipboard, with a rejecting clipboard and a working fallback, with both failing, with `writeText` null; `shareLink` rejecting or null; `qrPlan` with the real module count of a 1,800 character link (141): non-null at 280 px for ratio 2 (3 px cells) and ratio 3 (5 px cells), `null` at 280 px and ratio 1, non-null at 300 px and ratio 1 (2 px cells); a 1,800 and a 1,801 character link both give 141 modules | example | 5.1 to 5.7, 5.10 |
| `cartridge-lines.test.ts`: every `DecodeErrorCode` and `ShelfError` has a line, the 60-character lines are at most 60, no line holds `JSON`, `schema`, `error`, or a code name | example | 3.9, 4.4, 4.5, 5.9 |
| `size-fns-wiring.test.ts`: no production file in `apps/web/src` imports `@retrogenie/schema/stand-in`; no new file uses `innerHTML` or `dangerouslySetInnerHTML`; `styles.css` gives `.sheet button` a 44 px minimum, which covers Close and Remove (R4.11) | example | 2.8, 4.10, 4.11, 5.8 |

Manual check, once, on Android Chrome and iPhone Safari (tech-conventions): the second button row and each sheet at 320 by 568 CSS px with no page scroll, Copy link and Web Share, scanning the QR of a seed link from a second phone, and opening a link from a chat app. The scan result confirms or changes `QR_MAX_LINK_CHARS` (D-90).

## Files

Create in `packages/cartridge`: `package.json` (name `@retrogenie/cartridge`, private, `type: module`, `sideEffects: false`, one export `.` pointing at `src/index.ts`, scripts `test` and `typecheck`, dependencies `@retrogenie/schema` `workspace:*` and `fflate` `0.8.3`, devDependencies `@types/node` `26.6.6` and `fast-check` `4.10.2`), `tsconfig.json` (copy of `packages/schema`: `types: ["node"]`, `lib` ES2022 only, so DOM use fails typecheck), `vitest.config.ts` (copy), all `src` files in the module map, the fixtures, and the tests above. There is no `./testing` entry: no other package needs `arbCartridge`. Update `README.md` (status: implemented, depends on `schema` and `fflate`).

Create in `apps/web/src`: the ten files in the module map and their tests. Modify: `app.tsx`, `seed-catalog.ts`, `styles.css`, `package.json` (add `@retrogenie/cartridge` `workspace:*` and `qrcode-generator` `2.0.4`).

Modify in `docs/`:
- `architecture.md` section 11 "Share, link, QR, Web Share": the fragment link is `https://<host>/<path>#c=<Share_Text>`; the demo QR encodes it when it is at most `QR_MAX_LINK_CHARS` (1,800, D-90 as amended); the short link stays deferred. Section 14 screen table: the row `/c/<id>` and `/c#c=...` becomes `/#c=...` (D-91). Section 14 "State ownership": add that the demo shelf uses `localStorage` (D-92, D-52 stays proposed for IndexedDB later). `docs/decisions.md` already holds D-90 to D-93, so this design does not edit it. The README diagram copies do not mention the fragment path or the shelf store, so they need no change.
- `deferred.md`: new rows (checked first, none duplicated; "Short links and cartridge routes", "Schema migrations", "Web screens beyond Play" and "Web device extras" already cover those items).
- `docs/kiro/BUILD_LOG.md`: entry #101.

## Open decisions the design depends on

| ID | Status | Used here |
|---|---|---|
| D-12 | decided | 64 KB compressed cap, from `SCHEMA_LIMITS.cartridgeCompressedMax` |
| D-25 | decided | id is the first 16 bytes of SHA-256 over JCS bytes, 22 base64url characters |
| D-26 | decided | `fflate` `deflateSync`, exact pin, golden bytes. Decode also uses `fflate` (no native `DecompressionStream`) |
| D-27 | decided | fragment link offered up to 8,000 Share_Text characters, counted on the text |
| D-45 | decided | `qrcode-generator`, drawn on the phone |
| D-90 | decided (amended) | QR encodes the fragment link when it is at most 1,800 characters, counted on the whole link. Still to be confirmed by scanning on a real phone |
| D-91 | decided | link shape `https://host/#c=<Share_Text>`, no router |
| D-92 | decided | the shelf uses `localStorage` behind `ShelfStorage`, at most 24 cartridges, Remove on every entry. D-52 (IndexedDB with `idb-keyval`) stays proposed for later: only `local-storage-shelf.ts` and the sync signatures of `ShelfStorage` would change |
| D-93 | decided | `fflate` 0.8.3 and `qrcode-generator` 2.0.4, exact pins, approved. The human runs `pnpm install` |
| D-73 | decided | no Link Cable, sharing is link and QR |

## Risks

- **QR cap.** Of the four seeds, three get a QR at the 1,800 cap (`crypt-crawler` is about 1,509 characters as a link) and `haunted-forest-runner` (about 2,733) does not, so it shows the link and `QR_TOO_LONG`. `QR_MAX_LINK_CHARS` is one constant. D-90 still says to confirm it by scanning on a real phone. The densest code the app draws is 149 cells (decision 16), which a phone camera must read from a screen: if the scan fails on a real phone, lower the cap, which only changes the constant and the `share-link.test.ts` boundary.
- **QR size on a ratio-1 desktop.** 2 device pixels per cell needs a 298 CSS px box at ratio 1. A narrower box shows `QR_TOO_LONG` and the link, which is safe but not pretty.
- **iPhone.** Safari and the installed app have separate storage, so a cartridge saved from a link opened in Safari may not appear in the installed app. Not solved here (architecture section 14, verify on a real phone).

## Deferred

All of these stay in `docs/deferred.md`: short link `/c/<id>`, `/api/cartridges` routes, KV, and delete tokens; the id check when fetching by id (`not_canonical`, `id_mismatch`); migration chains; IndexedDB and `navigator.storage.persist()`; a Remix button and the lineage chain view; the `/c/<id>` preview route and any router; Web Share Target; decode with native `DecompressionStream`; the Link Cable (D-73); the camera UI (D-89); the service worker (Phase 5).
