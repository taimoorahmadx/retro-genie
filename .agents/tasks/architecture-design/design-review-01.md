# Design review 01: docs/architecture.md and decisions D-21 to D-38

Reviewer: independent design review subagent, workflow wf_e45706ad695cf73b, run 2. Date: 2026-11-12.
Inputs: brief.md (authoritative), docs/architecture.md (1,470 lines, 24 sections, 16 diagrams), docs/decisions.md (18 new rows), design-verification.md (author pass 1), steering in .kiro/steering/.

**Verdict: CHANGES_REQUESTED.** There are 3 HIGH findings, 8 MEDIUM, and 9 NIT.

Overall the document is strong. It covers all 24 outline topics. The package graph matches tech-conventions.md exactly. Determinism and security rules are honored, and nothing open was silently decided. The diagrams render and follow the safety rules. The blocking problems are concentrated in the cartridge size and id rules (section 9 and section 11) and in the Link Cable handshake (section 13). In the cartridge rules, a valid edit can produce a cartridge that another device rejects, and old share links break after a migration. These problems sit on the "an edit can never break a game" path, which the doc ranks first.

## Findings

### 1. HIGH: the compressed-size check is compressor-dependent and cannot be synchronous
**Where:** section 9 (`applyOps(recipe, ops, ctx)`, `ctx.encodedSize`, step 3), section 11 (decode guard "Validation ... size"), D-26.
**Problem:** Validity includes "`encodedSize(result)` at or under the cap". D-26 proposes native `deflate-raw` Compression Streams, and section 11 says "two compressors or compression levels" can exist. This causes two problems:
- **Different results on different devices.** Deflate output is not unique. Chrome, Safari, Node, and Workers can produce different byte lengths for the same input. A cartridge at 63.9 KB on Android can measure over 64 KB when the decode guard's validation step recomputes the size on a friend's iPhone. The friend's phone then rejects the cartridge as `invalid`, although nothing is wrong with it. The server-side genie check and the client check can also disagree near the cap.
- **Async API.** `CompressionStream` is stream-based and async. `applyOps(...) -> EditResult` is sketched as synchronous, and the editor store and property tests rely on that. A sync `applyOps` cannot call a native async compressor.

**Fix (choose one and state it in section 9, section 11, and D-26):**
- Recommended: encoding uses one pinned pure-JS deflate implementation with fixed settings in `packages/cartridge` on every host. Its output is then identical everywhere, and `encodedSize` becomes a pure sync function. Native `DecompressionStream` can still be used for decode, because inflate output is unique. The decode guard checks only the received envelope length (at most 64 KB). It never recompresses to re-check the size.
- Alternative: make validity depend only on a deterministic measure, the canonical JSON byte length. Check the 64 KB compressed cap only at save and publish time, with a defined player message when it fails. With this option, D-12's meaning changes, so say so in D-26 and the doc.

Add a property for spec CF: "for any recipe that `applyOps` accepts, `encodedSize` gives the same number in Node, Chromium, and WebKit". It can run in the cross-engine determinism layer.

### 2. HIGH: the 512 KB decompression cap is not part of validity, so a valid edit can create a cartridge no device can open
**Where:** section 9 step 3, section 11 decode guard "Decompression ... 512 KB", section 20 budgets.
**Problem:** The decode guard aborts above 512 KB of decompressed output. Validity in `applyOps` checks only the compressed size. Steering allows levels up to 256 × 256 tiles (console-spec.md). One such level is 65,536 cells, about 200 to 260 KB as a JSON number array. Two or three repetitive levels decompress past 512 KB but compress well under 64 KB. Such an edit passes `applyOps` and is saved to the shelf. On reload, `decodeCartridge` rejects the cartridge as `too_large`, so the player's game is lost.
**Fix:** Add to the validity rules in section 9 step 3: "canonical JSON byte length at most the decompressed cap (512 KB, budget)". Use the same constant in the decode guard, exported from `packages/cartridge` and passed in `ctx.limits`. Then state the arithmetic, or lower the per-level or total tile-map budget so the largest recipe that console-spec allows fits. Add a property for spec CF: "for any recipe `applyOps` accepts, `decodeCartridge(encodeCartridge(c))` succeeds". The existing round-trip property only covers this if the generators reach maximum sizes, so say that `arbCartridge` must include near-cap sizes.

### 3. HIGH: the id check runs after migration, so every old share link fails after a schema or format bump
**Where:** section 11 decode guards (Migration row before "Id check" row), encode-and-decode diagram (`codG6` then `codG8`), section 19.
**Problem:** The id is the hash of the canonical JSON. The guard order is: decompress, parse, migrate, validate, then "recomputed id must match the requested id". After any migration the migrated object's JSON differs from the stored one. Every cartridge published before a `schemaVersion` or `formatVersion` bump would then fail with `id_mismatch`, which breaks all old share links. Lineage `parentId` values also refer to stored ids, so the same rule must be explicit for them.
**Fix:** Reorder and state the rule:
1. Decompress, then compute the id over the decompressed bytes.
2. Parse, then check that the bytes equal `JCS(parsed)`. If they do not, reject with a new code, `not_canonical`.
3. Compare the id with the requested id. Reject on mismatch.
4. Run the migrations, then validate.

Also state: "A cartridge's id is the id of its stored bytes. Migrating in memory does not change the id. Re-saving a migrated cartridge creates a new id." Update the guard table, the diagram order (`codG8` before `codG6`), and the glossary entry for "Cartridge id".

### 4. MEDIUM: only `formatVersion` is checked for "newer", and the migration chain's version is ambiguous
**Where:** section 11 guard table ("Version" and "Migration" rows), section 19.
**Problem:** Section 19 defines three versions: `formatVersion` (envelope), `schemaVersion` (recipe), and `engineVersion` (behavior). The guards reject `newer_version` only for `formatVersion`. A newer app can write a recipe with `schemaVersion` 3 or a higher `engineVersion` inside an unchanged envelope. An older app would fail it at validation with `invalid` and show "This cartridge is cursed" instead of "from the future". It might also try to run an engine version it does not have. "Run the forward migration chain from the stored version" does not say which version.
**Fix:** Split the rows:
- `formatVersion > current`: `newer_version`.
- `schemaVersion > current`: `newer_version`.
- `engineVersion` above the highest version the app supports for that engine: `newer_version`.

Define two chains, envelope migrations keyed by `formatVersion` and recipe migrations keyed by `schemaVersion`. Each step is pure and moves up exactly one version. The guest's validation in the Link handshake then covers `engineVersion` too.

### 5. MEDIUM: the genie call budget across retries and level fallback is ambiguous, and the timeouts do not add up
**Where:** section 10 server steps 5, 7, and 8, sequence diagram (`loop at most 3 attempts`), section 20 cost formula.
**Problem:**
- Step 7 says "retry once or twice (2 retries, budget)".
- Step 8 adds a level fallback (3 to 2 to refusal) without saying whether it gets its own retries. Read literally, it allows up to 6 model calls per wish.
- Three calls at 8 s each is 24 s, but the whole-request deadline is 15 s. The doc does not say what happens when the deadline hits mid-retry.
- The doc does not say when the reply is 504 `genie_timeout` and when it is a refusal.
- The input kid-safety filter is described under "Kid safety" but is missing from the step list. So its position relative to the budget increment is undefined, and the step list is the contract.
- The diagram's loop reads as always making 3 calls.

**Fix:** In the step list, state these rules:
- At most 3 model calls per request in total, counting retries and level fallback. Each call counts once against the budget.
- Each call's timeout is the smaller of 8 s and the time left before the 15 s deadline.
- When the call limit or the deadline is reached and no valid reply exists, return a refusal with an offer. Use 504 `genie_timeout` only when no call returned at all.
- Insert the input filter as step 1b, after the request guards and before the budget increment, so filtered wishes cost nothing.

In the diagram, use `loop until valid, at most 3 model calls in total`, and add the input-filter self-call.

### 6. MEDIUM: the Link handshake has no failure paths, and "single use" codes conflict with reconnect
**Where:** section 13 protocol table, room rules (D-32), battle sequence diagram, session state machine, section 21.
**Problem:**
- `confirm` only means "guest accepted". The doc does not say what happens when the host declines, when the guest's decode or validation of the battle cartridge fails, when the cartridge ids differ, or when the app builds differ. The state machine has no transitions for any of these out of Handshake.
- Codes are "single use" and expire after 10 minutes, yet "a phone that drops can rejoin the same room within 60 s". Rejoin by code alone either fails because the code is used, or lets anyone who knows the code take the dropped seat. Either outcome works against the "host confirms the joiner" rule.
- It is unclear whether the 10-minute expiry also ends a running battle.

**Fix:**
- At join, the relay issues each phone a random seat token, kept only in memory. Rejoin needs the room code plus the seat token.
- After the host confirms, the code admits no new player.
- The code expiry applies to joining only. The room lives until `result`, or until 60 s after both sockets drop, enforced by the room alarm.
- Add a host message `decline` and the `error` codes `declined`, `bad_cartridge`, and `cartridge_mismatch`.
- Add state-machine transitions from Handshake to a closed state for decline, bad cartridge, and mismatch. Add matching rows to the section 21 failure table.

### 7. MEDIUM: the host `hello` cap cannot hold a maximum-size battle cartridge
**Where:** section 13 ("`hello` ... at most the D-12 cap"), section 15 rooms row ("`hello` up to 64 KB"), section 20 budgets ("host `hello` up to 64 KB").
**Problem:** The envelope alone may be 64 KB (D-12). As base64url text inside a JSON message it is up to 87,382 characters (section 11's own number), plus the version, build, and fighter fields. A 64 KB message cap therefore rejects any battle cartridge above about 47 KB. The section 13 wording ("at most the D-12 cap") and the 64 KB number in sections 15 and 20 do not agree.
**Fix:** Set the host `hello` cap to 96 KB (budget), the same as the genie body. State that the cartridge travels as a base64url string field. Alternatively, send the envelope as one binary WebSocket frame and give the cap in bytes. Use the same number in sections 13, 15, and 20.

### 8. MEDIUM: year-long immutable caching contradicts deletion (D-30)
**Where:** section 15 (`GET /api/cartridges/:id`: `public, max-age=31536000, immutable`), section 14 (service worker cache-first), section 11 and section 16 ("Published cartridges can be deleted with the delete token").
**Problem:** The doc presents deletion as the remedy for a child's shared selfie sprite. With these headers, every browser that opened the link may keep the cartridge for a year. Any shared cache in front of the Worker may do the same, and the service worker keeps it forever. KV can also serve the old value in other locations for about 60 s after a delete (KV FAQ, already cited). The privacy section implies deletion is complete. It is not.
**Fix:** Use `Cache-Control: private, max-age=86400` (budget) on 200 responses. This keeps the content-address benefit for each phone and lets shared caches drop the cartridge. Then state in section 11 and section 16: "Delete removes the server copy. KV may serve it for about 60 s more in some locations. Copies already opened on other phones stay on those phones." D-30 is open, so this text informs that decision and does not settle it. Keep service worker cache-first, but say it is per device.

### 9. MEDIUM: the claim that opened links run in the installed app is unverified and probably wrong on iOS
**Where:** section 14 offline matrix ("Open a fragment link: yes, if the app is installed"), section 11 fragment link ("works ... offline on the receiving phone if the app is installed"), section 21 storage eviction row.
**Problem:** A link tapped in a chat app on iPhone opens in Safari or in the chat app's own browser, not in the home-screen web app. On iOS, home-screen web apps also keep storage separate from Safari. So a friend's opened cartridge, shelf entry, and service worker cache land in a different storage context than the installed app. In-app browsers on Android behave similarly. This is a non-obvious platform fact. It is neither cited nor marked verify, and the offline matrix and shelf design depend on it.
**Fix:** Mark it verify in section 14, with links to WebKit or Apple docs if found. Change the offline cell to "yes, if this browser already has the app shell cached". Add a capability row "Opening links: iOS opens Safari or an in-app browser, not the installed app, and storage is separate (verify)". Add a failure-mode row "Link opened in a chat app's in-app browser", where the player sees an "Open in your browser" hint. Add an open question for spec UI: how a cartridge opened in Safari gets into the installed app's shelf, for example a fragment link or file export.

### 10. MEDIUM: console-spec.md has proposed markers without decision IDs, and the genie prompt build depends on them
**Where:** section 10 step 4 (the build fails if any "proposed" marker remains), section 23 (not listed).
**Problem:** console-spec.md has 5 `(proposed)` markers with no D-ID:
- layers;
- tile bank of 256 tiles;
- level size of 256 × 256;
- keyboard map;
- "Select is free for game use".

It also has ID'd markers for D-08 to D-13. The brief asks for "gaps or contradictions found in steering" in the open questions. Section 10's own build rule means the genie cannot ship until every one of these is resolved. That schedule dependency is not stated anywhere. The design also relies on the unnumbered limits: the tile bank in open question 3, the level size in the decode caps, and the keyboard map in section 7.
**Fix:** Add an open-questions row. It should list the unnumbered markers and propose new register rows (D-39 and up, `proposed`) or explicit ownership by spec CR or GS. It should also state that the genie prompt build is blocked until every marker in console-spec.md and ai-edit-rules.md is resolved, so specs CR and GS must settle them before spec AI ships. Add the same dependency to the section 22 row for `packages/genie`.

### 11. MEDIUM: `link`'s replay signature takes a cartridge, which `link` cannot type under the dependency rules
**Where:** section 5 package table (`replayTurns(cartridge, seed, log) -> BattleState`), section 13 (`hello` carries the battle cartridge, "Messages are validated with Zod schemas from `packages/link`").
**Problem:** `link` may import only `engines` and `schema`. The cartridge envelope type belongs to `cartridge` (section 5 and the brief). A `replayTurns(cartridge, ...)` signature, or a `LinkMessage` schema that types the cartridge field as an envelope, needs a `link` to `cartridge` edge that tech-conventions.md does not allow. The spec would inherit this sketch.
**Fix:** Change the signature to `replayTurns(recipe, seed, log) -> BattleState`, with `Recipe` from `schema`. State that in `LinkMessage` the battle cartridge is an opaque base64url string with a length cap. `apps/web` decodes it through `packages/cartridge` before calling `link`. The relay compares cartridge ids as plain strings.

### 12. NIT: `hashState` has two different signatures
**Where:** section 5 (console: `hashState(words) -> u32`; engines: "re-exports `hashState`"), section 7 and the glossary (`hashState(state)` over a serialization of `GameState`).
**Fix:** Console exports `hashWords(words) -> u32`. Engines exports `hashGameState(state) -> u32`, which serializes `GameState` in a fixed order and calls `hashWords`. `link` uses the engines function. Update the glossary entry for "State hash".

### 13. NIT: `buildPrompt` is missing the catalog argument
**Where:** section 5 (`buildPrompt(recipe, wish, level)`). Section 5 also says "`buildPrompt` uses the catalog's metadata", and D-23 passes the catalog in.
**Fix:** Use `buildPrompt(recipe, wish, level, catalog) -> Prompt`.

### 14. NIT: the unit of the daily budget counter is unspecified
**Where:** section 10 step 2, section 16, section 20 (`C / w`).
**Fix:** State: "The Budget Durable Object counts model calls against a daily call limit N = floor(C / w_max), where w_max is the estimated cost of one call. Each call is counted before it is sent. Finalized by spec AI."

### 15. NIT: D-28 and section 4 say no personal data is stored, but published cartridges can hold a selfie sprite
**Where:** D-28 ("No personal data stored"), section 4 data storage ("No database holds personal data"). Section 11 itself raises selfie sprites.
**Fix:** Reword both: "No account data is stored. A published cartridge can contain a dithered photo sprite that the player chose to include (see D-30)."

### 16. NIT: one console-runtime (CR) property is about game state, which spec CR does not own
**Where:** section 17. The row "CR | For any state and button sequence, two runs give identical state hashes" is about engine state. `GameState` belongs to engines and spec GS.
**Fix:** Move it to GS as "for any valid recipe, seed, and button sequence, two runs give identical `hashGameState` on every frame". If CR should keep its own determinism property, state it for `renderScene`.

### 17. NIT: the wake lock is requested at first launch instead of during play
**Where:** section 14 ("The first launch shows 'Tap to start', which unlocks audio and requests wake lock").
**Fix:** Request the wake lock when play starts. Release it on pause, `visibilitychange` to hidden, and when leaving the Play screen.

### 18. NIT: the camera determinism claim is broader than what holds
**Where:** section 12 ("the same photo and options give the same tiles in every browser").
**Problem:** Image decoding and canvas readback can differ between browsers (JPEG decoders, color management).
**Fix:** Change it to "the same RGBA pixels and options give the same tiles on every host".

### 19. NIT: received trade text and `/c/:id` caching are underspecified
**Where:**
- Section 16 abuse table: titles and names are filtered "at publish and on open", but text values inside received trade ops are not.
- Section 15: `/c/:id` cache headers are "short".

**Fix:** Run the kid-safety filter on every text value in received trade ops before `trade_ready`. Give `/c/:id` an explicit header, for example `Cache-Control: no-cache`.

### 20. NIT: diagram labels were not checked visually for clipping
**Where:** design-verification.md says no SVG was opened. The reviewer could not view SVGs either.
**Fix:** Before the README copy step, open `out-4.svg`, `out-6.svg`, `out-12.svg`, and `out-14.svg` from /tmp/rg-mermaid/design-author-1/ in Chrome. Confirm that no label is cut off, and record the result in design-verification.md.

## Verified assumptions
- **Package graph.** The section 5 diagram has exactly the 9 solid package-to-package edges listed in tech-conventions.md, with no extra or missing edge. `link` reaches console only through engines. `camera` does not import schema: `apps/web` turns tiles into edit ops (sections 9 and 12). Packages never import `templates/`; the catalog is passed in (D-23).
- **Console has no DOM.** The host loop in `apps/web` owns `requestAnimationFrame` and the clock. The banned calls (`Date.now`, `performance.now`, `Math.random`, `Math.sin`, `Math.cos`, `Math.pow`, `Math.exp`) are listed for console, engines, and link. Audio is output only.
- **Determinism rules.** All are present: the fixed 60 Hz step, a seeded PRNG in state, 8 button bits per frame, fixed-point math (D-13), and array order.
- **Security rules.** The LLM is called only from `apps/api`. The key is a Worker secret. Cartridges are decoded and validated, and rejected on any error. Text is rendered as text only and sent to the model as data. Kid-safety refusals are covered.
- **decisions.md.** `git diff -U0` shows 0 removed lines and 18 added rows, D-21 to D-38. Their statuses are 15 proposed and 3 open (D-30, D-34, D-35), and the format matches the existing rows. No existing row changed. Every D-ID cited in the doc exists in the register.
- **Proposed markers.** None is silently final: D-07, D-09, D-16, D-17, and D-18 stay open, and the doc lists requirements for D-07 without picking. Every `(proposed ...)` marker in the doc cites an ID.
- **Vocabulary.** The doc adds no vocabulary or limits. The battle actions, item model, portrait size, and font gaps are routed to the specs in section 23, rows 1, 2, 3, and 5.
- **File scope.** `git status --short` shows only `M docs/decisions.md`, `?? docs/architecture.md`, and `?? .agents/tasks/`. There are no implementation files.
- **Mermaid checks.** The doc has 16 mermaid fences and 16 replacement attestation comments on the line before each fence. The skill's original text (`arrows are -->`) appears 0 times, and there are 0 em or en dashes in the doc or decisions.md.
- **Render evidence.** /tmp/rg-mermaid/design-author-1/mmdc-log.txt shows "Found 16 mermaid charts", 16 check marks, and `exit=0`, with mermaid-cli 12.2.0. I did not re-run the render.
- **Cited Cloudflare facts.** One spot-check grep over the author's fetched docs in /tmp/rg-docs/ confirmed:
  - KV caches negative lookups (how-kv-works);
  - the rate-limit binding needs Wrangler 4.36.0 or later;
  - Durable Objects bill incoming WebSocket messages at 20:1;
  - KV Free allows 1,000 writes per day to different keys;
  - `assets.run_worker_first` exists.
- **Arithmetic.** 64 KB in base64url without padding is 87,382 characters. 160 × 144 = 23,040. The input log is 3,600 bytes per minute.
- **Agreement with ui.md and steering.**
  - The tabs (Play, Templates, Camera, Shelf, Link) and the default template `haunted-forest-runner` match ui.md and template-authoring-guide.md.
  - The preset chips and the `{ level, ops, say, refusal }` response shape match ai-edit-rules.md.
  - The difference from art-style.md in camera stretch order is raised openly in open question 4.
- **Planned Kiro tooling.** The MCP tools, custom agents, and hooks in section 18 match the brief.

## Unverified or wrong assumptions
- **Wrong:** the compressed size is the same on every host and can be computed inside a synchronous `applyOps` (finding 1).
- **Wrong:** checking the id after migration keeps old links working (finding 3).
- **Unverified, likely wrong:** every cartridge that `applyOps` accepts decompresses under 512 KB (finding 2).
- **Wrong:** a 64 KB `hello` holds a battle cartridge of up to 64 KB (finding 7).
- **Wrong:** a year-long immutable cache is compatible with delete-on-request for selfie cartridges (finding 8).
- **Unverified, likely wrong on iOS:** links open in the installed PWA and share its storage (finding 9).
- **Unverified, marked verify in the doc (acceptable as is):**
  - `deflate-raw` stream support on target phones;
  - iOS speech recognition, vibration, wake lock, and camera in installed PWAs;
  - storage eviction;
  - whether CSP `'self'` covers same-host `wss:` in Safari;
  - whether chat apps cut long links.
- **Not checked by author or reviewer:** visual label clipping in the rendered SVGs (finding 20).
