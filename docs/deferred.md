# Deferred work ledger

Everything here is designed, partly built, or planned, but it is not part of the shipped product. Nothing was dropped: each row says why it waits and how to resume it. When an item ships, delete its row and update `docs/architecture.md` (section 19 lists the same items in one place).

The old ledger, with the five-phase execution roadmap, the credit plans, and the revision 1 spec GS deferral table, is kept as written in [`archive/deferred-original.md`](archive/deferred-original.md). The original full design, including the Link Cable and the Cloudflare KV plan, is in [`archive/architecture-original-design.md`](archive/architecture-original-design.md). Where the archived text disagrees with the code, the code is right.

## What changed since the first plan
- **Hosting and model.** The app is a static Vercel deploy. The genie is Gemini (D-111, D-120), called from the genie route in `apps/api`. The Cloudflare-only plan (Workers hosting, KV, Durable Objects, Workers AI as the main model) was not built (D-121). Workers AI remains as the fallback model of the older pipeline and as the vision model of the unused `/api/avatar` route.
- **Sharing.** A cartridge is a `#c=` link with a QR code when the link is short enough, and `#seed=` for an unchanged shelf game. There is no cartridge server.
- **Camera.** The hero maker is built and tested but not shipped (D-128). The Camera button is hidden (`CAMERA_ENABLED = false`) because the dithered result is noisy on real photos.
- **Games.** The four seed games became the Arcade Shelf (seven games), 11 pattern recipes, and the asset library (D-94).
- **Credits.** The credit caps of D-86 were lifted by D-114.

## Product work that is not shipped
| Item | What it is | Why it waits | Resume |
|---|---|---|---|
| Link Cable and the battle engine | Turn-based battle and item trade between two phones, `packages/link`, a relay, and the battle config (D-73) | The largest unbuilt piece. Sharing is a link and a QR code. `packages/link` is an empty folder | Write the Link Cable spec after GS task 7.10 (battle engine). The original design is section 13 of the archived architecture doc |
| Cartridge server and short links | `POST` and `GET /api/cartridges`, Workers KV, delete tokens, `/c/<id>` links, the id check on fetch (`not_canonical`, `id_mismatch`) | The `#c=` link needs no server (D-27, D-91) | Original design: archived architecture doc, sections 11 and 15. Needs a storage choice, since D-05 named Cloudflare KV |
| Genie daily budget and strict rate limit | A Durable Object that counts model calls per day, and `genie_resting` mode | The per-IP rate limit and the body cap are enough for now | Archived architecture doc, section 10. Needed before wide public sharing |
| Published-text safety filter (D-34) | A kid-safety check on every visible string the model returns | Built partly: a noun blocklist, the Director's `refuse` intent, an offline word list, and a say line written by code. The full output filter is not | Add the filter in `packages/genie` before any wide public share |
| Speech input | A mic button that fills the wish box (D-38) | The text box and preset chips are enough | Add a feature-detected mic button in `apps/web/src/genie-drawer.tsx` |
| Remix button and lineage view | A Remix action that saves with `makeLineage(parent)`, a "Remixed from" line, and the chain view. The format and the "Remix" badge exist | Only the pure helper is built. A friend can open a link, change the game with a wish, and save it, but no lineage link is made | Add the button in `apps/web` and call `makeLineage` on save |
| IndexedDB shelf (D-52) | Replace the `localStorage` shelf and request `navigator.storage.persist()` | `localStorage` holds 24 entries | Write an async `ShelfStorage` adapter and make `shelf.ts` async |
| Web device extras | Vibration, wake lock, an iPhone install hint, shelf export, Web Share Target | Not needed for the loop. All would be feature-detected | Architecture notes in the archived doc, section 14 |
| App update policy and offline matrix | The D-37 wait rule, `/api/version`, queued publishing | The service worker only precaches the shell | Archived architecture doc, section 14 |
| Full screen set | `/templates` gallery, a recipe view, a bottom tab bar, a `/c/<id>` preview page | The app has a home rack and a play view with sheets | Archived architecture doc, section 14 |
| Camera hero maker (hidden) | The Camera button and modal (D-128). Photo to a 16 × 16 four-shade sprite, or a hero drawn from traits | The result on real photos is mostly noise, so the button is hidden (`CAMERA_ENABLED = false` in `apps/web/src/app.tsx`). The package, modal and tests are kept | Improve the pipeline on 10 real photos, then set the flag to true and record a decision |
| Camera vision step | The app calls `POST /api/avatar` so a vision model reads traits off a photo. The route, the parser, and the draw code exist and are tested | The shipped modal dithers locally or lets the player set traits. The route has no caller | Wire `avatar-client.ts` into `camera-modal.tsx`, re-check the privacy line (the photo would reach a server), and run 10 real photos first |
| Camera extras | A 16 × 16 sprite editor, a palette picker, extra dither modes, skin options beyond light and dark | The dither path and the trait controls are enough | Archived architecture doc, section 12 |
| `apps/api` still uses `standInSizeFns` | The genie route validates the incoming recipe with the schema stand-in size functions, not `cartridgeSizeFns`. The web app uses the real ones | The web app checks again with the real sizes | Swap in `cartridgeSizeFns` from `@retrogenie/cartridge` and remove the `@retrogenie/schema/stand-in` import in `apps/api` |
| Decode with native `DecompressionStream` | A faster inflate where the phone supports it | One JS path (`fflate`) is identical on every host | Verify on target iOS and Android versions, then add as a fast path behind the same cap |
| Playwright and cross-engine tests | PWA smoke tests and replay hashes in Chromium and WebKit | Tests run headless in Node only | Add Playwright to `apps/web` |

## Arcade Shelf deferrals (spec arcade-shelf, decided 2026-11-21, D-94 to D-107)
Spec AS (`.kiro/specs/arcade-shelf/`) replaces the four seeds with the Arcade Shelf, pattern recipes, and the asset library. These rows are the work it leaves out. Each has a resume step.

| Item | What it is | Why it can wait | Resume |
|---|---|---|---|
| Wave 2 games | Six more Shelf_Games after Wave 1 (D-95): Bat Blaster, Trick-or-Treat Rush, Witch Tower, Graveyard Crossing, Last Lantern, Mansion Mystery | The demo needs six playable, play-tested games. Wave 1 is enough | Write each as `templates/shelf/<id>.json` with the same health checks, then add a play-test row in `templates/PLAYTESTS.md` |
| Rest of the Asset_Library and sound lines in `libraryMenu` | Only the Wave 1 slice of `assets/library/` is authored (D-101). Sound entries are stored but not written to the generated file or the menu | Wave 1 needs only the sprites and tiles it uses | Author the remaining files under `assets/library/`, then add the sound lines to the menu in `packages/genie` (the `libraryMenu` builder) |
| Compact-form pattern examples in `PATTERNS` | The level 3 `PATTERNS` block sends full JSON (D-100). A compact form would save prompt room | Full JSON fits the 3,000-byte budget (D-99) for now | Replace `toPromptRecipe` output with the compact form only if a prompt test shows the budget is exceeded |
| Plural folding | Whole-word Tag match does not fold plurals. The vocabulary lists common plurals as their own Tags instead (D-100) | Stemming and synonyms are out of scope (D-100) | Add a folding step in `selectPatterns` and a test for it, when wishes miss patterns because of plurals |

## Pivot deferrals (spec GS and the Link Cable)
Resume tasks refer to `.kiro/specs/game-schema-and-template-system/tasks.md`, group 7. The revision 1 text of each item is in `docs/archive/gs-v1-four-engines/`.

| Item | What it is | Why it can wait | Resume |
|---|---|---|---|
| Battle engine | The turn-based duel engine, battle config (two fighters, moves as lists of actions), `turn_start`, the turn API, and the logical-state hash (D-55, D-68; revision 1 R17, GS-P35 to P38) | The demo is one composable engine. Battle only matters with the Link Cable | Task 7.10. Adds an engine row to the support matrix, `turn_start` to the vocabulary (a spec change with console-spec.md and ai-edit-rules.md), and the battle config to the recipe |
| Separate platformer, top-down, and catcher-runner engines | Revision 1 R14 to R16, GS-P31 to P34 | The Arcade engine covers their play patterns through control style, gravity, and behaviors | Task 7.11, only if a play pattern cannot be composed. Each is an extra engine row |
| Link Cable | `packages/link`, the Room Durable Object relay (D-06, D-32, D-33), the polled v1 sync (D-71), item trade, the protocol, "Link Cable Connected" banner. Spec 6 | Sharing is a link and a QR code for now (D-73). The relay and the battle engine are the largest unbuilt pieces | Write spec LC after task 7.10. The "Link Cable v1" section below keeps the decided demo path |
| Golden hashes and win and lose logs | Revision 1 R20, the update script, `golden:update` | Goldens would be re-recorded on every engine behavior change | Task 7.6, after the seeds are play-tested |
| Schema migrations and engine version pinning | Revision 1 R8.3 to R8.13, decision D-36 (old behavior stays selectable) | `schemaVersion` and `engineVersion` are 1. Nothing exists to migrate yet | Task 7.7, the first time a version is raised after a cartridge was shared |
| Template catalog builder and content hash | Revision 1 R19, decision D-65 (canonical string, `contentHash`) | Shelf games and patterns are plain JSON files, and the catalog is a plain list | Task 7.8 |
| Other six seed recipes and human play tests (partly superseded by the Arcade Shelf, D-94: `ghost-flap` and `graveyard-dash` are Shelf_Games now) | Revision 1 decision D-58 (ten templates), the template guide's full starter set | Four seeds are enough for few-shot examples and the demo | Task 7.9 |
| Max-limit and worst-case recipe builders, size measurement | Revision 1 requirement 3.2, 3.6 and tasks 5.4, 5.5 | Needs spec CF's real size functions | Task 7.5 |
| Retired properties | Revision 1 GS-P3, P4, P5, P7, P8 (task 7.1); P13, P14, P17 (7.2); P18 to P23, P27 to P30 (7.4); and the rest of P1 to P42 not listed in the new design. The new live set is GS-P1 to GS-P6 | The validator, ops, and engine unit tests cover the behavior. The six live properties back the showcase claims | Tasks 7.1, 7.2, 7.4 |
| JSON Schema document tests | Revision 1 task 8.2: enum equality, strictness, local `$ref`s | The generated file and its byte test are live (task 4.7) | Task 7.3. Do it before the genie sends the schema to the LLM in structured mode |
| Performance script | Revision 1 R23, task 15.4 | Optional before the demo | Task 7.12 |
| Cartridge inside a QR code | Putting a whole compressed cartridge in the QR for any game | A QR holds about 2.9 KB at most and scans reliably far below that. The shipped QR encodes the `#c=` link and is drawn only when the link is at most 1,800 characters (`QR_MAX_LINK_CHARS`) | Not planned. A short link route would make the QR small for every game (see the cartridge server row) |

## Dev Kit deferrals (spec dev-kit, decided 2026-11-28, D-115 to D-118)
Spec DK (`.kiro/specs/dev-kit/`) is the developer tier. These optional tasks are left out of the first pass. Each has a resume step.
| Item | What it is | Why it can wait | Resume |
|---|---|---|---|
| Rewind on the cart route (DK task 7.1) | Dev-only ring of the last 600 states with keys to step back and forward | Polish. The showcase proof does not need it | Do task 7.1 in `.kiro/specs/dev-kit/tasks.md`; the production-bundle scan of task 3.8 must still pass |
| Palette dots on the cart route (DK task 7.2) | Dev-only overlay with the four shades and a pixel count per shade | Polish | Do task 7.2 |
| Standalone HTML export (DK task 7.3) | `export_html`: one cartridge plus a minimal runtime in one offline HTML file, never a link or QR code | Human decision: developer-only for now, export is optional polish. Needs `esbuild`, a new dependency that needs approval | Ask the human to approve `esbuild`, then do task 7.3 |
| Power outside the RetroGenie repo (DK task 7.4) | Make the Dev Kit Power run in an empty project, not only inside a checkout | The Power depends on repo packages; the hackathon proof runs inside the repo | Do task 7.4: write a design note, get the human's choice of packaging, then build |
| Phase reviews for A, B, C, D, E (DK tasks 1.10, 2.4, 3.11, 4.18 review part, 5.4) | Two-model `[HUMAN]` review at the end of each phase | Credit trim (D-119, 910 credits left). Task 6.9 holds one combined review plus the cheap gates (console unchanged, `apps/web` suite green, phone path diff). Task 4.18 keeps a short Kiro tool-list check | Tag the task `- [ ]` again and run the review workflow on that phase diff |
| `arbScript` generator (DK task 1.9) | A fast-check generator of valid script text for `parseScript` | Nothing live uses it: DK-P1 needs only `arbInputLog`. Credit trim (D-119) | Add it to `src/testing/` with a round-trip test when a property needs scripted input |
| Lint self-test harnesses (DK tasks 3.3, 3.4) | `guard-selftest.mjs` fixtures and scripts for `packages/devkit`, `cartridges/`, and `apps/web` | Task 4.7 fixtures prove each ban fires in cartridge code (R5.9); the bundle scan of task 3.8 guards the phone path. Credit trim (D-119) | Copy the `packages/console/lint-fixtures/` pattern for each folder |
| Leak-test Vite config (DK task 3.8) | A test-only config that leaks on purpose, to prove the bundle scan can fail | Replaced by a pure `findLeaks` function with one in-memory positive case (D-119) | Add the config and a second build in `prod-bundle.test.ts` |
| Full DK-P2 injection matrix (DK task 4.10) | Forms F1, F2, F4, F6 to F9, F11, F13 to F15, plus two more clean base cartridges and the KG-3 case | Task 4.10 keeps one form per Bug_Class (F3, F5, F10, F12, F16, F17) on one base. `design.md` still lists all 17. Credit trim (D-119) | Add the forms to `injections.ts` and rerun the property with more bases |
| Showcase `ferryman-talk` (DK tasks 6.5, 6.8) | A branching conversation with an inventory, built through the Power | Credit trim (D-119). The Power proof needs one or two games, not three | Run tasks 6.5 and 6.8 after 6.4, with the same process as 6.3 |
| Showcase `crypt-shove` (DK task 6.4), conditional | A push-block puzzle with an undo stack | Runs only if credits stay comfortably above the reserve of about 400 (D-119) | Run task 6.4 |
| Separate playtest tasks (DK tasks 3.10, 6.6, 6.7) | Browser playtests as their own steps | Merged into 3.9, 6.3, and 6.4 (D-119) | None needed |
| Dev Kit final-review findings (DK task 6.9) | 21 issues in `.agents/reviews/semantic-review-multi-model/2026-11-29_15-35-12/final-report.md`. Fixed: 5 (verify formatting), 6 (health test), 8 (stale cartridge list), 9 (error-screen Restart), 14 (moon-drifter seam), 15 (stale docs). Power mcp.json (1) now ships `$schema`, `type`, and a launcher that finds the checkout (D-124) | Credit budget. The rest are edge cases a demo does not hit: `frozenStep` mutation and aliasing (2, 4), script total frame cap (3), stray temp folders (7), save hook scope (10), DK-P2 fixture race (11), asset listing errors (12), undeclared `vitest` dependency (13), and the paperwork items 16 to 21 | Work through the report in order, starting with 2, 3 and 4 |
## Star Blaster deferrals (spec star-blaster, D-126)
Spec SB (`.kiro/specs/star-blaster/`) adds the player field `aim` and the seventh shelf game. These rows are the work it leaves out.
| Item | What it is | Why it can wait | Resume |
|---|---|---|---|
| SB-P6 (SB task 6.2) | A property test that no input log wins Star Blaster without destroying the Mothership, and that the Mothership loses exactly 1 health per player shot | The scripted boss test of task 5.2 covers the same rule on one input log, and the property adds no new code path | Run SB task 6.2 with the test writer for properties, after task 5.2 |
| `set` of `player.aim` on a recipe that lacks the key | `applyOps` fails `op_bad_path` because `locate` needs the key to exist. Only a composed recipe or a game that already holds `aim` can change it | Changing the `set` semantics touches every optional field of the schema, which has none today | Let `applyOps` create a missing optional key when the schema marks it optional, with a schema spec task |
| Hold-to-fire, heal pickups, `phase` shield | The ideas 3 and 4 of the first proposal | Explicitly out of scope by the human (D-126) | A new decision and spec |
