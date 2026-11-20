# Implementation Plan: Cartridge Format
**Spec:** cartridge-format (CF).
## Overview
**Status:** requirements and design are final. Ready to start at task 1.1.
This plan builds `packages/cartridge` and the share, shelf, and open-link screens in `apps/web`, covering requirements R1 to R5. It runs in 8 tasks (Phase 4 of the roadmap in `docs/deferred.md`): package scaffold, codec primitives (base64url, SHA-256, canonical JSON, id, lineage), encode and size functions, decode and share-link helpers, the two property tests (CF-P1 and CF-P2), the pure web modules, and the React screens with wiring and docs.
Two correctness properties are live and each has its own task: **CF-P1** (round trip, determinism, ids, task 1.5) and **CF-P2** (decode is total and its output is trustworthy, task 1.6). Both tasks are test-only: the code already exists from tasks 1.2 to 1.4, so the test writer writes the property test and no source change is expected. If a property finds a bug, the task fixes the source, keeps the shrunk counterexample as a unit test, and logs it in `docs/kiro/pbt-catches.md`.
Every acceptance criterion R1.1 to R5.10 (including R4.13) appears in at least one `_Requirements:_` line below.
**Scope notes:**
- **Checkbox convention.** `- [ ]` is not started, `- [~]` is in progress, `- [x]` is done. The workflow ticks a task on `PASSED`. No task is optional or `[DEFERRED]`.
- **Test files per task.**
  - 1.1: `packages/cartridge/src/types.test.ts`.
  - 1.2: `base64url.test.ts`, `sha256.test.ts`, `canonicalize.test.ts`, `cartridge-id.test.ts`.
  - 1.3: `encode.test.ts`, `size-fns.test.ts`, `golden.test.ts`.
  - 1.4: `inflate-capped.test.ts`, `decode.test.ts`, `share-link.test.ts`, `seed-round-trip.test.ts`, `no-nondeterminism.test.ts`.
  - 1.5: `cartridge.prop.test.ts` (CF-P1). 1.6: `decode.prop.test.ts` (CF-P2).
  - 1.7: `shelf.test.ts`, `open-link.test.ts`, `share-view.test.ts`, `link-actions.test.ts`, `qr-plan.test.ts`, `cartridge-lines.test.ts` in `apps/web/src`.
  - 1.8: `size-fns-wiring.test.ts` in `apps/web/src`.
- **Model routing.** Tasks 1.5 and 1.6 name a property, so they use `spec-test-writer` (Sonnet 5.5). Tasks 1.1, 1.2, 1.3, 1.4, 1.7, and 1.8 use `spec-test-writer-simple` (Sonnet 5.5). Haiku 5.5 implements 1.1 to 1.4 and 1.7, two attempts each. Task 1.8 is React shell code, so per `model-routing.md` it is implemented by Sonnet 5.5, never Haiku: the task runner escalates it directly and does not spend Haiku attempts on it.
- **Human approvals.** `fflate` 0.8.3 and `qrcode-generator` 2.0.4 are already approved with exact pins (D-93). No other package is added: stop and ask if one seems needed. Agents have no install step, so the human runs `pnpm install` twice: once inside task 1.1 (after `packages/cartridge/package.json` exists, before its tests can run, because the workspace link to `@retrogenie/schema`, `fflate`, and `fast-check` come from it), and once inside task 1.7 (after `apps/web/package.json` gains `@retrogenie/cartridge` and `qrcode-generator`).
- **Caps recorded.** QR link cap `QR_MAX_LINK_CHARS` 1,800 (D-90, still to be confirmed by scanning on a real phone), fragment cap `FRAGMENT_LINK_MAX_CHARS` 8,000 on the Share_Text (D-27), shelf cap `SHELF_MAX_ENTRIES` 24 (D-92, R4.13). Size caps come from `SCHEMA_LIMITS`, never copied.
- **No sync task.** This spec changes no limit and no vocabulary, so there is no `console-spec.md` or `ai-edit-rules.md` sync task. `docs/architecture.md` sections 11 and 14 change in task 1.8 (design "Files").
- **Packages.** Tasks 1.1 to 1.6 stay inside `packages/cartridge`. Tasks 1.7 and 1.8 stay inside `apps/web`, and 1.8 also edits docs files named in it. Any other change outside the named package stops and asks.
- **Golden fixtures.** The input fixture `fixtures/golden-cartridge.json` and the test `golden.test.ts` are test files (task 1.3). `fixtures/golden.json` is data the implementer writes once with `scripts/write-golden.ts`. The human reviews it before the task is accepted, and the test never rewrites it.
## Tasks
### 1. Cartridge codec, share screens, and shelf

- [x] 1.1 Scaffold `@retrogenie/cartridge` with types and constants
  - Goal: a typed package skeleton that every later task imports, plus the one human install step.
  - Files (source): `packages/cartridge/package.json` (name `@retrogenie/cartridge`, `private`, `type: module`, `"sideEffects": false`, one export `.` pointing at `src/index.ts`, scripts `test` and `typecheck`, dependencies `@retrogenie/schema` as `workspace:*` and `fflate` at exactly `0.8.3`, devDependencies `@types/node` `26.6.6` and `fast-check` `4.10.2`, the same pins as `packages/schema`), `tsconfig.json` and `vitest.config.ts` (copies of `packages/schema`, `types: ["node"]`, `lib` ES2022 only), `src/types.ts`, `src/index.ts` (exports `types.ts` only for now), `README.md` (status: scaffold, depends on `schema` and `fflate`).
  - Files (test): `src/types.test.ts`.
  - Content: design C1: `Result`, `CartridgeId`, `Lineage`, `Cartridge`, `CanonicalError`, `EncodeError`, `DecodeError`, `EncodedCartridge`, `DecodedCartridge`, and the constants `FORMAT_VERSION`, `MAGIC`, `HEADER_BYTES`, `DEFLATE_LEVEL`, `INFLATE_SLICE_BYTES`, `CANONICAL_MAX_DEPTH`, `CANONICAL_MAX_NODES`, `SIZE_UNKNOWN`, `SHARE_TEXT_MAX_CHARS` (computed from `SCHEMA_LIMITS.cartridgeCompressedMax`, not typed as a literal). `src/index.ts` must not export anything that imports `fflate` yet.
  - Human step inside this task: once `packages/cartridge/package.json` exists, stop and ask the human to run `pnpm install` at the repo root. Do not run the tests or the typecheck before that.
  - Verification: `pnpm --filter @retrogenie/cartridge test`, `pnpm --filter @retrogenie/cartridge typecheck`, and `pnpm exec biome check packages/cartridge` pass. `types.test.ts` asserts `FORMAT_VERSION` is 1, `MAGIC` is `[0x52, 0x47, 0x43]`, `HEADER_BYTES` is 5, `INFLATE_SLICE_BYTES` is 64, `DEFLATE_LEVEL` is 6, `SIZE_UNKNOWN` is `Number.MAX_SAFE_INTEGER`, and `SHARE_TEXT_MAX_CHARS` equals `Math.ceil(SCHEMA_LIMITS.cartridgeCompressedMax * 4 / 3)`.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 2.1, 3.1_

- [x] 1.2 Add base64url, SHA-256, canonical JSON, cartridge id, and lineage
  - Goal: the pure pieces that give a cartridge a stable id, with no `fflate` involved.
  - Files (source): `packages/cartridge/src/base64url.ts`, `sha256.ts`, `canonicalize.ts`, `cartridge-id.ts`, and `index.ts` exports (`toShareText`, `fromShareText`, `canonicalize`, `cartridgeId`, `makeLineage`; `sha256` stays internal).
  - Files (test): `base64url.test.ts`, `sha256.test.ts`, `canonicalize.test.ts`, `cartridge-id.test.ts`.
  - Content: design C2, C3, C4. Example tests only here (the properties come in 1.5). `sha256.test.ts` holds the four NIST vectors of design C2 and a loop against `node:crypto` for lengths 0 to 300. `canonicalize.test.ts` holds the RFC 8785 sample, the key-order and number and string vectors, the `__proto__` case, every rejected value of design C3, and a deep-equal check that the input is unchanged. `cartridge-id.test.ts` checks the id equals the first 16 bytes of the `node:crypto` SHA-256 of the canonical bytes in base64url (22 characters), `makeLineage` with no lineage, with a lineage, and a chain of three, and that a not-canonical cartridge returns `not_canonical_value`.
  - Verification: `pnpm --filter @retrogenie/cartridge test`, `typecheck`, and `pnpm exec biome check packages/cartridge` pass. `base64url.test.ts` covers the alphabet, `=`, a space, a line break, length modulo 4 equal to 1 giving `bad_encoding`, and the empty string.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6, 1.7, 1.8, 2.6, 2.11_

- [x] 1.3 Add the envelope, `encodeCartridge`, size functions, and the golden bytes
  - Goal: a valid cartridge becomes one fixed byte string, and its size is known on the device without waiting.
  - Files (source): `packages/cartridge/src/envelope.ts`, `size-fns.ts`, `encode.ts`, `scripts/write-golden.ts`, `fixtures/golden.json` (data, written once by the script), `index.ts` exports (`encodeCartridge`, `cartridgeSizeFns`). `readLineage` lives in `types.ts` or `cartridge-id.ts` so decode can share it.
  - Files (test): `encode.test.ts`, `size-fns.test.ts`, `golden.test.ts`, and the input fixture `fixtures/golden-cartridge.json` (a seed recipe plus a lineage, written by the test writer).
  - Content: design C5. `encodeCartridge(input: unknown)` runs the six ordered steps and never throws. `cartridgeSizeFns` has no memo and returns `SIZE_UNKNOWN` on failure. Raw deflate through `fflate` `deflateSync` at `DEFLATE_LEVEL` only, never `CompressionStream`. The 64 KB envelope rule is tested with an injected cap, as the design says. The implementer runs `scripts/write-golden.ts` once to write `fixtures/golden.json` and asks the human to review that diff before the task is accepted.
  - Verification: `pnpm --filter @retrogenie/cartridge test`, `typecheck`, and `pnpm exec biome check packages/cartridge` pass. `encode.test.ts`: a hostile sweep (`null`, a number, an array, an extra key, `lineage: undefined`, a rejected recipe, a cyclic value) returns one code of `too_large`, `invalid`, `not_canonical_value` and never throws; the header starts `RGC`, 1, 0; oversize canonical bytes return `too_large` before any deflate; the input is unchanged. `size-fns.test.ts`: for a seed, `encoded(recipe)` equals `encodeCartridge({ recipe }).bytes.length`, `decompressed(recipe)` equals the canonical length, and a cyclic or lone-surrogate recipe returns `SIZE_UNKNOWN` without throwing. `golden.test.ts` pins the full envelope Share_Text and the id of the fixture and never rewrites them.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 2.9, 2.12_

- [x] 1.4 Add `decodeCartridge`, `inflateCapped`, and the share-link helpers
  - Goal: untrusted bytes or text become a validated cartridge, or one error code from a closed set, and the link rules live in one pure module.
  - Files (source): `packages/cartridge/src/inflate-capped.ts`, `decode.ts`, `share-link.ts`, `index.ts` exports (`decodeCartridge`, `buildFragmentLink`, `parseFragmentHash`, `shareDecision`, `FRAGMENT_LINK_MAX_CHARS`, `QR_MAX_LINK_CHARS`, `SHARE_TEXT_MAX_CHARS`, and the types).
  - Files (test): `inflate-capped.test.ts`, `decode.test.ts`, `share-link.test.ts`, `seed-round-trip.test.ts`, `no-nondeterminism.test.ts`.
  - Content: design C6 and C7. The decode guards run in the order of the C6 table, with the version probe before the full check and `DECODE_CTX` skipping the compressed check. `inflateCapped` pushes 64-byte slices and stops at the cap. `no-nondeterminism.test.ts` scans every non-test file under `packages/cartridge/src` for `Date`, `Math.random`, `performance`, `process`, `crypto`, `CompressionStream`, `eval`, and `new Function`.
  - Verification: `pnpm --filter @retrogenie/cartridge test`, `typecheck`, and `pnpm exec biome check packages/cartridge` pass. `decode.test.ts` has one crafted input per guard, each also failing a later guard so the earlier code must win; a newer schema or engine version with an over-long array still gives `newer_version`; two schema errors keep their order; the lineage shape cases, non-zero flags, a BOM, invalid UTF-8, and an empty payload. `inflate-capped.test.ts` uses the 4,000,000-zero bomb with the `onChunk` spy: `too_large`, retained output at most `maxBytes`, spied total at most `maxBytes + 1032 * INFLATE_SLICE_BYTES`, fewer pushes than slices; plus corrupt, truncated, and trailing-byte streams. `share-link.test.ts` covers building with and without an existing fragment, parsing, and `shareDecision` at 8,000 and 8,001 text characters, at 1,800 and 1,801 link characters, and with a non-ASCII base. `seed-round-trip.test.ts`: the four `templates/*.json` encode and decode equal, and each Share_Text is at most `FRAGMENT_LINK_MAX_CHARS`; the lengths are printed.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.7, 2.2, 2.10, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8, 5.1, 5.2, 5.5, 5.6_

- [-] 1.5 Write property test CF-P1 (round trip, determinism, ids)
  - Goal: show for any valid cartridge that encode then decode returns it, and that the bytes and the id do not depend on key order.
  - Content: test-only, no source change expected. Property **CF-P1** (design "Correctness Properties"): for any valid cartridge `c`, any key permutation `c'`, and any byte array `b`: `encodeCartridge(c)` is ok and `encodeCartridge(c')` gives the same bytes and id; `decodeCartridge` of the bytes and of `toShareText(bytes)` gives a cartridge deep-equal to `c` with the same id; `cartridgeSizeFns` equals the real lengths for `{ recipe }`; `fromShareText(toShareText(b))` equals `b` and matches `/^[A-Za-z0-9_-]*$/`; a changed title character or a raised `generation` changes the id. If it finds a bug, fix the source, keep the shrunk counterexample as a regression unit test, and add a row to `docs/kiro/pbt-catches.md`.
  - Files (test): `packages/cartridge/src/cartridge.prop.test.ts` and the helper `src/test-helpers/arb-cartridge.ts` (`arbLineage`, `arbCartridge`, `reorderKeys`, built on `arbRecipe` from `@retrogenie/schema/testing`, not exported from `index.ts`). The test name starts with `CF-P1` and the file holds the comment `Feature: cartridge-format, Property CF-P1`. At least 100 runs.
  - Verification: `pnpm --filter @retrogenie/cartridge test`, `typecheck`, and `pnpm exec biome check packages/cartridge` pass, and `CF-P1` is among the passing tests.
  - Test writer: `spec-test-writer` (names `CF-P1`).
  - _Requirements: 1.5, 2.6, 2.7, 2.10, 2.12_

- [ ] 1.6 Write property test CF-P2 (decode is total and trustworthy)
  - Goal: show that no input, however hostile, makes `decodeCartridge` throw, change its input, or return a recipe the schema rejects.
  - Content: test-only, no source change expected. Property **CF-P2**: for any input from the nine families of design "Property 2" (arbitrary strings, base64url strings with and without a bad character, arbitrary bytes, magic and version prefix with random bytes, a real envelope with one flipped byte, a truncated envelope, an envelope with trailing bytes, a crafted deflate bomb of 1 to 4,000,000 bytes, and over-long input), `decodeCartridge` returns without throwing and without changing the input; an ok result has a recipe that passes `validateRecipe` with `DECODE_CTX` and a 22-character id; an error has one code of the closed set and `errors` exactly when the code is `invalid`; a bomb above `SCHEMA_LIMITS.cartridgeDecompressedMax` gives `too_large`, and the over-long families give `too_large`. If it finds a bug, fix the source, keep the shrunk counterexample as a unit test, and log it in `docs/kiro/pbt-catches.md`.
  - Files (test): `packages/cartridge/src/decode.prop.test.ts` (reuses `arbDecodeInput` built in the file and the pool of real envelopes from the four `templates/*.json` and `fc.sample(arbCartridge, 6)`). The test name starts with `CF-P2` and the file holds the comment `Feature: cartridge-format, Property CF-P2`. At least 300 runs.
  - Verification: `pnpm --filter @retrogenie/cartridge test`, `typecheck`, and `pnpm exec biome check packages/cartridge` pass, and `CF-P2` is among the passing tests.
  - Test writer: `spec-test-writer` (names `CF-P2`).
  - _Requirements: 3.1, 3.3, 3.7_

- [ ] 1.7 Add the pure web modules and swap in the real size functions
  - Goal: the shelf, the open-link controller, the share view model, the copy helpers, the QR plan, and every player-facing line work in Node, and the app stops using the stand-in sizes.
  - Files (source), all in `apps/web`: `package.json` (adds `@retrogenie/cartridge` as `workspace:*` and `qrcode-generator` at exactly `2.0.4`), `src/cartridge-lines.ts`, `src/shelf.ts`, `src/local-storage-shelf.ts`, `src/open-link.ts`, `src/share-view.ts`, `src/link-actions.ts`, `src/qr-plan.ts`, and the stand-in swap in `src/seed-catalog.ts` and in the `editCtx` of `src/app.tsx` (only the `sizeFns` value changes, no other edit to `app.tsx`).
  - Files (test): `shelf.test.ts`, `open-link.test.ts`, `share-view.test.ts`, `link-actions.test.ts`, `qr-plan.test.ts`, `cartridge-lines.test.ts`.
  - Content: design C8 (`ShelfStorage`, `saveToShelf`, `listShelf`, `removeFromShelf`, `SHELF_MAX_ENTRIES` 24, keys `rg.shelf.index` and `rg.shelf.<id>`), C9 (`openLink`, `play`, `dismiss`, `previewButtons`, `failedButtons`), C10 (`buildShareView`, `copyLink`, `shareLink`, `qrPlan`), and C11 (every line, with the 60-character limit on the marked ones and the `haunted-voice.md` wording). No DOM types: every effect is injected. The first step of the implementer is to edit `apps/web/package.json`, then stop and ask the human to run `pnpm install`, because `qr-plan.test.ts` draws a real `qrcode-generator` code. Do not install anything else.
  - Verification: `pnpm --filter @retrogenie/web test`, `pnpm --filter @retrogenie/web typecheck`, and `pnpm exec biome check apps/web/src` pass, and the existing web tests still pass. Cases: `shelf.test.ts` with a fake storage (saving twice gives one entry, the current game saves `{ recipe }` with no lineage, a preview save keeps lineage and id, a damaged entry and an id mismatch are listed as damaged beside good ones, throwing storage maps to `save_failed`, `open_failed`, and leaves data alone, the 25th save gives `shelf_full` and changes nothing, a corrupt index, an orphan entry recovered, Remove works on a damaged entry and on a full shelf and deletes only that entry); `open-link.test.ts` (no fragment is idle, a good link is `preview` and boots nothing, exactly three preview buttons, `play()` twice returns the cartridge once, `dismiss()` from `preview` and `failed`, a later `play()` returns `null`, empty and garbage and newer-version links give the exact failure line, `replaceUrl` is called once with path and search only and a throwing one is swallowed); `qr-plan.test.ts` with 141 modules (non-null at 280 px for ratio 2 and 3, `null` at 280 px and ratio 1, non-null at 300 px and ratio 1, and real codes of 1,800 and 1,801 characters both give 141 modules); `link-actions.test.ts` (clipboard, rejecting clipboard with a working fallback, both failing, `writeText` null, `shareLink` rejecting or null); `share-view.test.ts` (too big shows no link, link without QR above the cap); `cartridge-lines.test.ts` (every code has a line, 60-character lines fit, no line holds `JSON`, `schema`, `error`, or a code name).
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 2.8, 3.9, 3.10, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.12, 4.13, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.9, 5.10_

- [ ] 1.8 Build the share, shelf, and preview screens, wire `app.tsx`, and update the docs
  - Goal: the player can share a game by link and QR, keep games on a shelf, and open a friend's link with a preview, on a phone.
  - Implemented by Sonnet 5.5, not Haiku (`model-routing.md`: web shell UI code). The task runner escalates it directly and does not spend Haiku attempts.
  - Files (source), all in `apps/web`: `src/share-modal.tsx`, `src/shelf-panel.tsx`, `src/link-sheet.tsx` (the preview and the failure line), `src/qr-canvas.tsx`, `src/styles.css` (`.sheet`, `.sheet button` with a 44 px minimum, `.link-note`, `.qr`), `src/app.tsx` (module-level `openLink` beside the catalog, `hashchange` listener, `incoming` state, `playCartridge`, a second button row with Share and Shelf, `sheetOpen` including the share, shelf, and preview sheets).
  - Files (test): `src/size-fns-wiring.test.ts`, a source scan of the production files of `apps/web/src`: none imports `@retrogenie/schema/stand-in`, none uses `innerHTML` or `dangerouslySetInnerHTML`, and `styles.css` gives `.sheet button` a 44 px minimum width and height.
  - Content: design C10 (`share-modal.tsx`, `qr-canvas.tsx`) and "Web integration". Titles and links are React text nodes or a textarea value, never markup. A QR draw that throws or has no room hides only the QR. The preview has exactly Play, Save to shelf, and Close, the failure line only Close, and Close drops the held cartridge and boots nothing. Test files are not edited by the implementer.
  - Docs and logs (the one place this task edits outside `apps/web`): update `docs/architecture.md` section 11 (the link is `https://<host>/<path>#c=<Share_Text>`, QR up to `QR_MAX_LINK_CHARS`, short link deferred) and section 14 (the screen row becomes `/#c=...`, the shelf uses `localStorage`, D-91 and D-92), and the README diagram copies only if they mention either; update `packages/cartridge/README.md` status to implemented; add a `docs/deferred.md` row that `apps/api` still uses `standInSizeFns` (resume step: swap in `cartridgeSizeFns` when the cartridge routes ship); add one BUILD_LOG entry for the finished spec and update the `docs/kiro/WRITEUP.md` feature table (the `[pbt]` row now covers CF-P1 and CF-P2); add `docs/kiro/pbt-catches.md` rows only if a property found something.
  - Verification: `pnpm --filter @retrogenie/web typecheck`, `pnpm --filter @retrogenie/web test` (the existing tests and `size-fns-wiring.test.ts` pass), `pnpm --filter @retrogenie/cartridge test`, and `pnpm exec biome check apps/web/src` pass. Manual phone check on Android Chrome and iPhone Safari, one item at a time, by the human: (1) open a `#c=` link of a seed: the preview shows, the address bar loses the fragment, Play boots once; (2) Close on the preview leaves the running game as it was; (3) a bad link shows the one friendly line and Close; (4) Save to shelf from the preview, then Save this game from the shelf, then reopen the shelf; (5) fill the shelf to 24 and see the full line, then Remove an entry with the second tap; (6) Copy link and Web Share; (7) the QR of `crypt-crawler` (under the cap) scans from a second phone and opens the preview, which confirms or changes `QR_MAX_LINK_CHARS` (D-90); (8) `haunted-forest-runner` (above the cap) hides the QR and shows the link and the too-long line; (9) the buttons row and each sheet at 320 by 568 CSS px with no page scroll. Screenshot needed: `docs/kiro/screenshots/2026-11-20-cf-preview.png` (preview sheet), `2026-11-20-cf-share-qr.png` (share modal with QR), `2026-11-20-cf-shelf.png` (shelf panel), `2026-11-20-cf-qr-too-long.png` (the over-cap line).
  - Test writer: `spec-test-writer-simple` (the source scan only; the rest is the manual checklist).
  - _Requirements: 2.8, 3.9, 3.10, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 5.10_
## Notes
How to work these tasks:
- Do them in order. Each task ends with a check you can run.
- Tests run once, headless in Node: for example `pnpm --filter @retrogenie/cartridge test` (which runs `vitest run`). Never use watch mode.
- Commands that take more than 3 seconds go through background processes (`shell-command-usage.md`).
- Commit after each task with Conventional Commits, for example `feat(cartridge): add canonical json`, and put `Spec: cartridge-format, task N.M` in the commit body.
- The two `pnpm install` stops are in tasks 1.1 and 1.7. Agents never install packages.
- A task that needs a change outside its named package stops and asks. Task 1.8 is the only task that edits docs outside `apps/web`, and only the files it names.
- A property test task is done when its property passes. If it finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
- Deferred: nothing new. The short link, cartridge routes, IndexedDB, migrations, and the Remix button are already listed in `docs/deferred.md`.
## Task Dependency Graph
All tasks run one after another in file order, because each one builds on the code before it. Task 1.3 needs 1.2 (canonical JSON, id). Task 1.4 needs 1.3 (envelope, size functions). Tasks 1.5 and 1.6 need 1.4 (the whole codec). Task 1.7 needs 1.4, and 1.8 needs 1.7.
```json
{
  "waves": [
    {"id": 0, "tasks": ["1.1"]},
    {"id": 1, "tasks": ["1.2"]},
    {"id": 2, "tasks": ["1.3"]},
    {"id": 3, "tasks": ["1.4"]},
    {"id": 4, "tasks": ["1.5"]},
    {"id": 5, "tasks": ["1.6"]},
    {"id": 6, "tasks": ["1.7"]},
    {"id": 7, "tasks": ["1.8"]}
  ]
}
```
