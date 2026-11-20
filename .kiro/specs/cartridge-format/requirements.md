# Requirements Document

## Introduction

Spec CF (Phase 4, "Cartridge mini spec") turns a Recipe into a small, shareable cartridge and back. It owns the new package `packages/cartridge` (`@retrogenie/cartridge`) and the share and shelf screens in `apps/web`. It is the one place where untrusted bytes enter the app, so the decode guards are the core of the spec. The format, the id, the guards, and the share rules are decided in `docs/architecture.md` section 11 and decisions D-12, D-25, D-26, D-27, D-45, and D-90.

This spec is lean (credit plan D-86). Limits are named, not copied: the size caps live in `SCHEMA_LIMITS` of `@retrogenie/schema` (`cartridgeDecompressedMax`, `cartridgeCompressedMax`). The two link caps that this spec introduces are named constants in `packages/cartridge`: `FRAGMENT_LINK_MAX_CHARS` (the D-27 limit) and `QR_MAX_LINK_CHARS` (D-90 as amended, value 1,800 characters, still to be confirmed by scanning on a real phone).

**Assumptions (not requirements).**
- `@retrogenie/cartridge` depends only on `@retrogenie/schema`, has no DOM access, and runs in Node. Everything that touches the browser (storage, clipboard, Web Share, QR drawing, the address bar) lives in `apps/web`.
- The human approves each new dependency in the first task that adds it: `fflate` (exact version pin) in `packages/cartridge`, and `qrcode-generator` (D-45) in `apps/web`. No other package is added.
- The `apps/api` genie route and seed code keep `@retrogenie/schema/stand-in` for now. Its encoded size is an upper bound of the real size, so it stays safe there.
- The Shelf uses `localStorage` on purpose (D-92). This deviates from the IndexedDB leaning of D-52, and the injected Shelf_Storage interface lets IndexedDB replace it later.
- The Fragment_Link has the shape `<app address>/#c=<Share_Text>` (D-91). The app has no router, and the link is built by cutting the base address at its first `#`.

## Glossary

- **Recipe**: the JSON game description defined by `packages/schema`.
- **Cartridge**: the object `{ recipe, lineage? }`. The Recipe already holds the art, the audio, and the skin label style.
- **Lineage**: `{ parentId, rootId, generation }`, the remix record of a Cartridge (architecture section 11).
- **Cartridge_Id**: the first 16 bytes of SHA-256 over the canonical bytes of a Cartridge, written as 22 base64url characters (D-25).
- **Envelope**: the bytes of an encoded Cartridge: 3 magic bytes `RGC`, 1 `formatVersion` byte, 1 flags byte, then the compressed payload.
- **Share_Text**: the Envelope written as base64url without padding.
- **Fragment_Link**: a link of the form `<app origin and path>#c=<Share_Text>` (D-27, D-91). The base address is cut at its first `#` before `#c=` is appended.
- **Cartridge_Codec**: the pure functions in `packages/cartridge`: `canonicalize`, `cartridgeId`, `makeLineage`, `encodeCartridge`, `decodeCartridge`, `toShareText`, `fromShareText`, and `cartridgeSizeFns`.
- **Shelf**: the list of saved Cartridges on the device, in `apps/web`.
- **Shelf_Storage**: the small injected interface (get, set, remove, list keys) that the Shelf uses to reach browser storage.
- **Share_Modal**: the modal in `apps/web` that shows the Fragment_Link, Copy link, Web Share, and the QR code.
- **Open_Link_Flow**: what `apps/web` does when the app opens with a `#c=` fragment in its address.

## Requirements

### Requirement 1: Canonical JSON, cartridge id, and remix lineage

**User Story:** As a player who shares games, I want the same game to always get the same id, so that two copies of a cartridge are recognized as one.

#### Acceptance Criteria

1. THE Cartridge_Codec SHALL provide `canonicalize(value)`, which returns the UTF-8 bytes of the RFC 8785 (JCS) form of a JSON value, with object keys sorted as RFC 8785 defines and numbers written as RFC 8785 defines.
2. IF `canonicalize` receives a value that JCS cannot represent (a non-finite number, `undefined`, a function, a symbol, a bigint, a string with a lone surrogate, or a circular reference, at any nesting depth), THEN THE Cartridge_Codec SHALL return an error result with the code `not_canonical_value` and no bytes, SHALL NOT throw, and SHALL NOT change the input value.
3. IF an object has an own key named `__proto__`, `constructor`, or `prototype`, THEN THE `canonicalize` function SHALL treat it as an ordinary key (sorted and written like any other key), and SHALL NOT read or change any prototype.
4. WHEN `cartridgeId(cartridge)` is called with a Cartridge object, THE Cartridge_Codec SHALL return the Cartridge_Id computed from the canonical bytes of the whole Cartridge object, which includes the Recipe and the Lineage.
5. FOR ALL Cartridges, THE Cartridge_Id SHALL be the same for every ordering of the object keys, and SHALL differ for any two Cartridges whose Recipe or Lineage differs in any value (CF-P1, together with R2.6).
6. WHEN `makeLineage(parent)` is called with a parent Cartridge, THE Cartridge_Codec SHALL return `{ parentId, rootId, generation }` where `parentId` is the Cartridge_Id of the parent Cartridge, `rootId` is the `rootId` of the parent's Lineage or else the `parentId` when the parent has no Lineage, and `generation` is the parent's `generation` plus 1, or 1 when the parent has no Lineage.
7. THE Cartridge_Codec SHALL NOT read a clock, a random source, or the environment, and SHALL return equal output for equal input on every call.
8. IF `cartridgeId` or `makeLineage` receives a Cartridge that `canonicalize` rejects, THEN THE Cartridge_Codec SHALL return an error result with the code `not_canonical_value`, SHALL NOT throw, and SHALL NOT change the input Cartridge.

### Requirement 2: Encoding, size functions, and share text

**User Story:** As a developer, I want one fixed way to turn a Cartridge into bytes and text, so that its size is the same on every phone and the app can check size without waiting.

#### Acceptance Criteria

1. WHEN `encodeCartridge(cartridge)` receives a valid Cartridge (an object that has only the keys `recipe` and `lineage`, whose Recipe passes `validateRecipe` with `cartridgeSizeFns` and whose Lineage, if present, has the shape in R3.6), THE Cartridge_Codec SHALL return an ok result holding the Envelope and the Cartridge_Id. The Envelope is the 3 magic bytes `RGC`, the current `formatVersion` byte, a flags byte of zero, then the canonical bytes compressed as raw deflate by `fflate` `deflateSync` at one fixed level that is the same on every call.
2. THE Cartridge_Codec SHALL compress only with the pinned `fflate` `deflateSync` and SHALL NOT use the native `CompressionStream`, so the compressed bytes are identical on every host (D-26).
3. IF the canonical bytes are longer than `SCHEMA_LIMITS.cartridgeDecompressedMax`, THEN `encodeCartridge` SHALL return an error with the code `too_large` before it compresses anything.
4. IF the Envelope is longer than `SCHEMA_LIMITS.cartridgeCompressedMax`, THEN `encodeCartridge` SHALL return an error with the code `too_large`.
5. IF `encodeCartridge` receives any input that is not a valid Cartridge (including `null`, a non-object, an object with an extra key, a Recipe that `validateRecipe` rejects, or a value that `canonicalize` rejects), THEN `encodeCartridge` SHALL return an error with exactly one code from the closed set `too_large`, `invalid`, `not_canonical_value`, and SHALL NOT throw for any input. WHEN `encodeCartridge` returns an error, THE Cartridge_Codec SHALL leave the input Cartridge unchanged.
6. THE `toShareText` function SHALL write Envelope bytes as base64url without padding, so its output contains only the characters `A-Z`, `a-z`, `0-9`, `-`, and `_`, and FOR ALL Envelopes, `fromShareText(toShareText(bytes))` SHALL return bytes equal to the input (CF-P1).
7. THE Cartridge_Codec SHALL export `cartridgeSizeFns`, an object of type `SizeFns` from `@retrogenie/schema`, whose `decompressed(recipe)` is the canonical byte length of `{ recipe }` and whose `encoded(recipe)` is the Envelope byte length of `{ recipe }` (a Cartridge with no Lineage), both computed synchronously, equal to the lengths `encodeCartridge` produces for the same Recipe, and neither able to throw.
8. THE production files of `apps/web` SHALL pass `cartridgeSizeFns` instead of `standInSizeFns` to every call of `applyOps` and `validateRecipe`. Test files in `apps/web` may keep the stand-in size functions.
9. THE Cartridge_Codec SHALL have a golden-bytes test that pins the full Envelope bytes and the Cartridge_Id of one fixed Cartridge that has a Lineage, so that an `fflate` upgrade or a change of compression level that changes any byte fails the test (D-26).
10. FOR ALL valid Cartridges `c`, `decodeCartridge` applied to the Envelope bytes that `encodeCartridge(c)` returns SHALL return an ok result holding a Cartridge equal to `c` and the same Cartridge_Id that `encodeCartridge` returned, and the same holds when `decodeCartridge` receives `toShareText` of those bytes (CF-P1).
11. IF `fromShareText` receives a string that contains a character outside the base64url alphabet, contains padding, or has a length that no byte sequence can produce (length modulo 4 equal to 1), THEN `fromShareText` SHALL return an error with the code `bad_encoding`, and SHALL NOT throw.
12. FOR ALL valid Cartridges `c`, THE `encodeCartridge` function SHALL return identical Envelope bytes on repeated calls and for every ordering of the object keys of `c` (CF-P1).

### Requirement 3: Decode as an untrusted-input boundary

**User Story:** As a player who opens a link from a friend, I want a bad or hostile link to be refused kindly, so that it can never crash the app or damage my game.

#### Acceptance Criteria

1. THE `decodeCartridge(input)` function SHALL accept Share_Text or bytes, SHALL treat both as untrusted, and SHALL return a result value: either ok with the Cartridge and its Cartridge_Id, or an error with exactly one code from the closed set `too_large`, `bad_encoding`, `not_a_cartridge`, `newer_version`, `bad_data`, `invalid`.
2. THE `decodeCartridge` function SHALL run its guards in this order and SHALL stop at the first failure:
   1. input size: bytes longer than `SCHEMA_LIMITS.cartridgeCompressedMax`, or Share_Text longer than the unpadded base64url length of that many bytes, returns `too_large`;
   2. strict base64url alphabet with no padding: any character outside `A-Z`, `a-z`, `0-9`, `-`, `_` (including `=`, whitespace, and line breaks), or a length that leaves a remainder of 1 when divided by 4, returns `bad_encoding`;
   3. magic bytes: input that is empty, shorter than the magic bytes, or does not start with them returns `not_a_cartridge`;
   4. `formatVersion` newer than the app's returns `newer_version`;
   5. streamed inflate returns `too_large` or `bad_data`;
   6. JSON parse and Cartridge shape return `bad_data`;
   7. Recipe `schemaVersion` or `engineVersion` newer than the app's returns `newer_version`;
   8. `validateRecipe` rejection returns `invalid`.
3. WHEN the decompressed output exceeds `SCHEMA_LIMITS.cartridgeDecompressedMax` while inflating, THE `decodeCartridge` function SHALL abort the inflate without reading further input and return `too_large`. The inflate SHALL retain at most `SCHEMA_LIMITS.cartridgeDecompressedMax` bytes of decompressed output, and MAY overshoot that cap by at most one inflate output chunk (the design bounds one chunk to about 66 KB) before it stops, which stops decompression bombs.
4. THE `decodeCartridge` function SHALL call `validateRecipe` with the real `cartridgeSizeFns` for the decompressed check and SHALL skip the compressed size check, because the received length was already checked in criterion 2.
5. IF `validateRecipe` rejects the Recipe, THEN `decodeCartridge` SHALL return `invalid` carrying every schema error code it received, in the order received.
6. IF a Lineage is present but is not `{ parentId, rootId, generation }` with two 22-character base64url ids and a `generation` that is an integer from 1 to `Number.MAX_SAFE_INTEGER`, or the Cartridge object lacks `recipe`, or has any key other than `recipe` and `lineage`, THEN `decodeCartridge` SHALL return `bad_data`.
7. THE `decodeCartridge` function SHALL, for any input, including arbitrary strings, arbitrary bytes, empty input, truncated Envelopes, Envelopes with any single byte flipped, and bomb-like payloads, return without throwing and without modifying its input, and SHALL return either ok with a Recipe that `validateRecipe` accepts or an error with one code of the closed set in criterion 1 (CF-P2).
8. THE `decodeCartridge` function SHALL NOT evaluate, execute, or interpolate any content of a Cartridge, and SHALL treat text fields as data only.
9. IF `decodeCartridge` returns an error, THEN THE `apps/web` shell SHALL show the player exactly one friendly line from `haunted-voice.md` for that code: `too_large`, `bad_encoding`, `not_a_cartridge`, and `bad_data` as "this cartridge is broken or too big", `newer_version` as "update the app to play this cartridge", and `invalid` as "this cartridge is broken", and SHALL show no raw error code, stack trace, or cartridge text in that line.
10. IF `decodeCartridge` returns an error, THEN THE `apps/web` shell SHALL leave the saved cartridges on the shelf and any game in progress unchanged.

### Requirement 4: Shelf and opening a shared link

**User Story:** As a player, I want to keep my games on a shelf and open a friend's link to try their game, so that nothing I make or receive gets lost and nothing bad gets in.

#### Acceptance Criteria

1. THE Shelf SHALL reach browser storage only through the injected Shelf_Storage interface, and `apps/web` SHALL provide an implementation backed by `localStorage` (a deliberate choice, D-92, deviating from the IndexedDB leaning of D-52).
2. WHEN the player saves the current game, THE Shelf SHALL encode it with `encodeCartridge`, and SHALL store the Share_Text under its Cartridge_Id, so that saving the same game twice leaves exactly one entry for that Cartridge_Id.
3. WHEN the Shelf lists or loads an entry, THE Shelf SHALL pass the stored text through `decodeCartridge` and SHALL use only the decoded Recipe, because stored data is untrusted.
4. IF a stored entry fails `decodeCartridge`, THEN THE Shelf SHALL show that entry as damaged with a one-line message of at most 60 characters, SHALL NOT boot or preview that entry, and SHALL keep listing every other entry that decodes successfully.
5. IF storage is full, unavailable, or throws on a write or a read (a quota error, or Safari private mode), THEN THE Shelf SHALL leave the current game's Recipe and every previously stored entry unchanged, SHALL NOT throw, and SHALL show the player, within 1 second, a one-line message of at most 60 characters. After a failed write the message says the cartridge could not be saved. After a failed read the Shelf shows an empty list and the message says the shelf could not be opened.
6. WHEN the app opens with an address that holds a `#c=` fragment and `decodeCartridge` succeeds on the fragment text, THE Open_Link_Flow SHALL show a preview with the title as plain text and exactly three buttons, Play, Save to shelf, and Close, and SHALL NOT boot the decoded Recipe until the player taps Play. WHEN the player taps Close, THE `apps/web` shell SHALL hide the preview and leave the current game running with an unchanged Recipe, and Close SHALL NOT save the cartridge and SHALL NOT boot anything.
7. WHEN the player taps Play in the preview, THE `apps/web` shell SHALL boot the decoded Recipe exactly once, even if Play is tapped several times in a row.
8. IF `decodeCartridge` fails in the Open_Link_Flow (including an empty `#c=` fragment), THEN THE `apps/web` shell SHALL show the friendly line of R3.9, SHALL keep the current game running with an unchanged Recipe, and SHALL NOT boot anything. The failure line SHALL have a Close button, and WHEN the player taps it, THE `apps/web` shell SHALL dismiss the failure line.
9. WHEN the Open_Link_Flow has finished, which means the preview is shown or the failure line of criterion 8 is shown, THE `apps/web` shell SHALL remove the `#c=` fragment from the address bar within 1 second, without reloading the page and without adding a browser-history entry.
10. THE Shelf and the preview SHALL render every title and other cartridge text as plain text, never as markup, so that text such as `<b>x</b>` appears on screen literally and creates no element.
11. WHILE the preview, the failure line of criterion 8, or the shelf is open on a phone-sized portrait screen (a viewport at most 430 CSS pixels wide and taller than it is wide), THE `apps/web` shell SHALL give every button, including Close and Remove, a touch target of at least 44 × 44 CSS pixels and SHALL cause no page scroll.
12. WHEN the player taps Save to shelf in the preview, THE Shelf SHALL store the whole decoded Cartridge, including its Lineage, so that one cartridge is one Shelf entry with the same Cartridge_Id as the sender's, and THE preview SHALL stay open so that the player can still tap Play. WHEN the player saves the current game as in criterion 2, THE Shelf SHALL encode `{ recipe }` with no Lineage.
13. THE Shelf SHALL hold at most 24 cartridges. IF the player saves a new cartridge while 24 are stored, THEN THE Shelf SHALL leave every stored entry and the current game's Recipe unchanged and SHALL show the player a one-line message of at most 60 characters that the shelf is full. THE Shelf SHALL show a Remove button on every entry, including a damaged one, and WHEN the player taps Remove and then confirms with a second tap, THE Shelf SHALL delete only that entry, so that a full shelf or a damaged entry is never a dead end.

### Requirement 5: Share modal

**User Story:** As a player, I want to copy or scan a link to my game, so that a friend can play it with no account and no server.

#### Acceptance Criteria

1. WHEN the player opens the Share_Modal for the current game, THE Share_Modal SHALL build the Fragment_Link from the current app address, with any existing fragment replaced by the Share_Text of `encodeCartridge`.
2. IF the Share_Text is longer than `FRAGMENT_LINK_MAX_CHARS`, or `encodeCartridge` returns an error, THEN THE Share_Modal SHALL show a one-line message that the game is too big to share by link yet, and SHALL show no link, no Copy link button, no Web Share button, and no QR code.
3. WHEN a Fragment_Link is shown, THE Share_Modal SHALL show a Copy link button, and WHEN the player taps it, THE Share_Modal SHALL copy the whole Fragment_Link with the Clipboard API where the browser has it, otherwise with a fallback that selects the link text and copies it, and SHALL show a one-line confirmation for 3 seconds or until the Share_Modal closes, whichever comes first.
4. WHERE the browser supports `navigator.share`, THE Share_Modal SHALL show a Web Share button that shares the title and the Fragment_Link, and IF the share is cancelled or fails, THEN THE Share_Modal SHALL stay open, SHALL keep every other control usable, and SHALL show no error to the player.
5. WHEN the Share_Modal shows a Fragment_Link of at most `QR_MAX_LINK_CHARS` characters, THE Share_Modal SHALL draw a QR code that encodes the whole Fragment_Link on the device with `qrcode-generator` (D-45, D-90), and SHALL send no request to any server for it.
6. IF the Fragment_Link is longer than `QR_MAX_LINK_CHARS`, THEN THE Share_Modal SHALL hide the QR code, SHALL show one line that says the link is too long for a QR code, and SHALL keep the Copy link button and, where supported, the Web Share button.
7. IF the Clipboard API is missing, `navigator.share` is missing, or QR drawing is missing or throws, THEN THE Share_Modal SHALL throw no uncaught error, SHALL stay open, SHALL hide only the affected control (Web Share button or QR code) or use the selection fallback (Copy link button), and SHALL keep every unaffected control usable.
8. WHILE the Share_Modal is open on a portrait screen between 320 and 430 CSS pixels wide and at least 568 CSS pixels high, THE Share_Modal SHALL give every button a touch target of at least 44 × 44 CSS pixels and SHALL cause no page scroll.
9. THE Share_Modal SHALL word every player-facing line as `.kiro/steering/haunted-voice.md` says.
10. IF both the Clipboard API copy and the selection fallback fail, THEN THE Share_Modal SHALL show a one-line message that the link could not be copied, SHALL leave the Fragment_Link visible and selected so the player can copy it by hand, and SHALL stay open.

## Decisions taken

The open points of the first draft are decided (D-90 to D-93 in `docs/decisions.md`). The design's decision table has the reasoning.

- **Synchronous SHA-256.** A small hand-written SHA-256, checked against Node `crypto`, so the package needs no new dependency and `encodedSize` stays synchronous.
- **Link shape (D-91).** `<app address>/#c=<Share_Text>`, no router. The architecture text is updated in the same change.
- **Real size functions.** Only `apps/web` uses `cartridgeSizeFns`. `apps/api` keeps the stand-in (an upper bound, and the 10 ms CPU budget of D-35).
- **Lineage and size.** No size is reserved for a Lineage. `encodeCartridge` checks the real bytes.
- **Local storage (D-92).** The Shelf uses `localStorage`, behind the Shelf_Storage interface.
- **iPhone storage.** Safari and an installed app have separate storage, so a cartridge saved from a link may not appear in the installed app. This is a known limit, to verify on a real phone (architecture section 14).

## Out of scope

All of these wait in `docs/deferred.md`.

- The short link `https://host/c/<id>`, the `/api/cartridges` routes, KV storage, delete tokens, and publishing.
- The id check when a cartridge is fetched by id (`not_canonical`, `id_mismatch`).
- Migration chains. This spec only rejects newer versions.
- IndexedDB and `navigator.storage.persist()`.
- A Remix button and the shelf lineage chain view. Only the pure `makeLineage` helper exists.
- The `/c/<id>` preview route and any router.
- A Remove-all action or an export of the Shelf.
- Any Shelf ordering other than newest first.
- The Link Cable (D-73).
- The camera UI (D-89).
- The service worker and PWA caching (Phase 5).
- The native `DecompressionStream` for decoding.
- Any change to `packages/schema`, `packages/console`, `packages/engines`, or the genie route in `apps/api`.
