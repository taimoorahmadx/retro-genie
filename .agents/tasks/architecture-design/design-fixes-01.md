# Fixes for design review 01 (2026-11-12)

Applied by the orchestrating session directly in `docs/architecture.md` and `docs/decisions.md`, after both workflow runs stalled.

| Finding | Severity | Fix |
|---|---|---|
| 1 Compressed-size check depends on the compressor and cannot be sync | HIGH | Encoding uses one pinned pure-JS raw deflate with fixed settings on every host, so `encodedSize` is sync and identical everywhere. Decode never recompresses. D-26 rewritten. New CF property for cross-engine `encodedSize`. |
| 2 512 KB decompressed cap missing from validity | HIGH | Section 9 validity now checks canonical JSON length against the same 512 KB constant as the decode guard. Size arithmetic for 256 x 256 levels added to section 11. New CF property: accepted cartridges always decode. |
| 3 Id check after migration breaks old links | HIGH | Id check moved before migration; ids are ids of stored bytes; `not_canonical` code added; diagram reordered; glossary and section 19 updated. |
| 4 Only formatVersion checked for newer | MEDIUM | Separate guard for `schemaVersion` and `engineVersion`; two migration chains defined. |
| 5 Genie call budget and timeouts ambiguous | MEDIUM | At most 3 model calls per request including fallback; per-call timeout is min(8 s, time left of 15 s); refusal vs 504 rule; input filter is step 2, before the budget; steps renumbered; diagram updated. |
| 6 Link handshake failure paths, single-use code vs reconnect | MEDIUM | Seat tokens for rejoin; code admits nobody new after confirm; expiry applies to joining only; `decline` message and `declined`, `bad_cartridge`, `cartridge_mismatch`, `bad_seat` codes; Closed state; failure rows. D-32 reworded. |
| 7 Host hello cap too small | MEDIUM | 96 KB with the cartridge as an opaque base64url string, in sections 13, 15, 20. |
| 8 Year-long immutable caching contradicts deletion | MEDIUM | `private, max-age=86400`; deletion limits stated in sections 11 and 16. |
| 9 Links on iOS do not open in the installed app | MEDIUM | Offline cell corrected; capability row, failure row, and open question 19 added (verify). |
| 10 console-spec.md proposed markers without IDs block the genie prompt | MEDIUM | Open question 18; dependency added to the genie row of section 22. |
| 11 `link` replay took a cartridge | MEDIUM | `replayTurns(recipe, seed, log)`; cartridge travels as an opaque string; `apps/web` decodes it. |
| 12 to 19 | NIT | `hashWords` / `hashGameState` split; `buildPrompt` takes the catalog; budget unit defined; personal-data wording in section 4 and D-28; CR determinism row moved to GS; wake lock requested at play start; camera determinism stated for RGBA pixels; trade text filtered; `/c/:id` is `no-cache`. |
| 20 Labels not checked visually | NIT | See the PNG check in the BUILD_LOG entry #003. |

Other fixes found by the orchestrating session:
- Removed an unverified Wrangler version from the stack table ("pin at scaffold").
- Camera pipeline order now follows art-style.md (stretch before downscale); the alternative is open question 4.
- Edit target includes the asset table, so camera sprites and trades can add assets; open question 17.
- `_headers` does not apply to Worker responses, so the API router sets its own security headers.
- Per-day limits need a Durable Object counter, because the rate-limiting binding only has 10 s and 60 s windows.
- The genie prompt check fails release builds only; development builds warn.
- iOS facts in section 14 now cite caniuse, MDN, and WebKit, still marked verify.
- The data-model diagram listed `id` as a field inside CARTRIDGE. The id is a hash of the stored content, so it cannot be stored inside that content; the field was replaced with the envelope's `flags`.
- Visual check: PNG renders of the system overview, component relationships, and data model diagrams show no clipped labels. One label wraps at a hyphen ("D-" / "07 open"), which is cosmetic.
