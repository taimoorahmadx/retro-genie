> **Archived, not current.** This is the deferred-work ledger as it stood on 2026-11-29, before the documentation reset. It holds the old five-phase execution roadmap, the credit plans, the revision 1 spec GS deferral table, the "pitch vs spec gaps" notes, and the earlier camera, hosting, and Link Cable plans. Several of its statements are out of date (it still plans Cloudflare hosting, a hidden camera, and four seed games). The current ledger is [`../deferred.md`](../deferred.md).\x0a\x0aEOF\x0a;128418d5-21e9-41c0-841c-787a6fc1a35e]633;C> **Archived, not current.** This is the deferred-work ledger as it stood on 2026-11-29, before the documentation reset. It holds the old five-phase execution roadmap, the credit plans, the revision 1 spec GS deferral table, the "pitch vs spec gaps" notes, and the earlier camera, hosting, and Link Cable plans. Several of its statements are out of date (it still plans Cloudflare hosting, a hidden camera, and four seed games). The current ledger is [`../deferred.md`](../deferred.md).

# Deferred work ledger

Nothing here is dropped. Each item was postponed, not removed, and its text is kept. To resume an item, follow its "Resume" step, then delete its row.

Three waves of deferral are recorded. The newest is the execution roadmap (2026-11-17), the first section below. It orders the remaining work and lists what each phase leaves out.
- **2026-11-28, credit cap lifted (D-114):** the roadmap's credit caps and its credit-driven cut order no longer apply. The budget is 1,000 Kiro credits. The phase table stays as history. New work, the RetroGenie Dev Kit (D-115), is planned in spec `dev-kit`. Deferred rows below still need their own resume step; they are not resumed automatically.
- **2026-11-17, execution roadmap after specs 1 and 2 (D-86):** the remaining work in five phases under a hard credit cap. Phase scopes and their cuts are in the next section.
- **2026-11-16, credit plan:** work postponed to save Kiro credits (shared budget with a second project).
- **2026-11-16, Arcade pivot (D-72 to D-77):** the product moved from four genre engines and a Link Cable to one composable Arcade Behavior Engine and a genie that composes whole games. The first revision of spec GS is archived in `docs/archive/gs-v1-four-engines/` (requirements, design, tasks). Everything shelved by the pivot is below.

## Execution roadmap after specs 1 and 2 (decided 2026-11-17, D-86)
Specs 1 (`console-runtime`) and 2 (`game-schema-and-template-system`) are done and green. About 1,300 of 4,000 credits are used. The rest of RetroGenie must cost no more than about 400 credits, so about 2,300 stay for the second project. Nothing below deletes planned work. Every cut is a row in the tables of this file with a "Resume" step.

### Order and why
Each phase puts something visible on screen first, then hooks its package into the web app. The web shell comes first because it needs only `console`, `schema`, `engines`, and `templates/`, and it gives a playable game on day one.

| Phase | Target | How it is built | Models | Credit cap (estimate) |
|---|---|---|---|---|
| 1 Web shell | `apps/web` | Vibe-coded in chat, no spec. Playable 160 × 144 canvas, Web Audio synth hook, touch D-pad and buttons, the 4 seed games from `templates/` through `packages/engines` | Sonnet 5.5 for everything, including the frame loop, touch input, and audio. Haiku only for mechanical files (icons, config) | 120 |
| 2 AI genie | `packages/genie`, `/api/genie` in `apps/api` | Lean spec (about 6 requirements, 8 tasks, 1 live property). Offline `matchPreset`, the `compose` op (D-76), prompt compiler, Workers AI route (D-07), refusals. Then hook the genie drawer into the web app | Sonnet 5.5 writes the spec and the tests, Haiku 5.5 implements | 110 |
| 3 Camera-to-sprite | `packages/camera` | Hybrid experiment for Judge Q4: Bayer dither vibe-coded in chat, Atkinson dither spec-driven, results in `docs/kiro/experiments/spec-vs-vibe.md`. Then `photoToSprite` into an art slot, and hook the selfie modal into the web app | Sonnet 5.5 for the vibe half, the spec, and the tests. Haiku 5.5 for the spec half's implementation | 50 |
| 4 Cartridge mini spec | `packages/cartridge` | 3 to 4 tasks. Untrusted input boundary: canonical JSON and id (D-25), pinned raw deflate (D-26), `#c=` fragment link (D-27), decompression and size guards, 1 round-trip property (`CF-P1`). Then hook the shelf and QR modal into the web app | Sonnet 5.5 writes the spec and the tests, Haiku 5.5 implements | 40 |
| 5 Submission polish | `templates/PLAYTESTS.md`, `docs/kiro/WRITEUP.md`, demo video, PWA manifest and service worker | Direct work in chat. The human plays the four templates and fills `PLAYTESTS.md`; the PWA basics come from architecture.md section 14 | Sonnet 5.5. Haiku for the manifest and icons | 40 |
| Reserve |  | Retries, escalation, a fix found in play-testing |  | 40 |

The caps add up to about 400. They are estimates, not measurements. After each phase, write the credits actually spent in its `docs/kiro/BUILD_LOG.md` entry. If a phase passes its cap by a quarter, stop and cut from the "Cut order" below before starting the next phase.

### Decisions made while writing this roadmap
- **Order of cartridge and genie.** `spec-conventions.md` lists spec 4 as depending on spec 3 (CF). In this order the genie comes first. That works because `applyOps` already takes `sizeFns` from `@retrogenie/schema/stand-in` until CF ships (architecture.md section 5). The genie imports nothing from `packages/cartridge` in Phase 2. When Phase 4 lands, swap the stand-in size functions for the real ones. That swap is the first task of the Phase 4 hook-up.
- **Cartridge is a mini spec, not a vibe task.** It is the one place untrusted input enters (tech-conventions.md: decode, validate, reject on any error). The spec stays tiny, but the guard tests are real.
- **Camera is independent.** It depends only on `console`, so Phase 3 can swap places with Phase 2 if the Workers AI account is not ready.
- **PWA manifest and service worker go in Phase 5.** The product overview lists "installable" as a must, and nothing else scheduled it. `vite-plugin-pwa` is added then (D-02), not in Phase 1.
- **Credit rules.** Sonnet 5.5 writes all remaining specs and tests. Opus 5.5 is only the 2-strike escalation tier (`.kiro/steering/model-routing.md`).

### Open points to settle before the phase that needs them
| Point | Needed by | Options | Recommendation |
|---|---|---|---|
| QR content. D-45 says the QR encodes the short link (Worker route plus KV). The Phase 4 plan has only the `#c=` fragment link, and `#c=` links of up to 8,000 characters are too long to scan | Start of Phase 4 | (a) Build the short link route and KV, about two small routes. (b) Show the QR only when the `#c=` link is under about 1 KB, else offer Copy link | Measure the encoded size of the four seeds first. If they fit under about 1 KB, take (b) for the demo and defer the short link. If not, take (a) |
| Workers AI go/no-go (D-07): at least a valid-op rate on 20 recorded wishes, before the AI spec's route task | Phase 2, before its route task | Cloudflare account and token from the human | Human records the 20 wishes. If the rate fails, a hosted model goes behind the same adapter, as D-07 says |
| Minimal public-genie safety. `ai-edit-rules.md` refusals and a simple per-IP rate limit | Before any public link is shared | Refusals and a request-size limit in Phase 2. The Durable Object limits stay deferred | Do not publish the genie URL until the refusals and the limit are in |
| New dependencies for `apps/web` (react, react-dom, vite, `@vitejs/plugin-react`) and the chosen QR library (D-45) | Start of Phase 1, start of Phase 4 | Already chosen in D-02 and D-45 | The human approves the install, as the clarifier rules require for any new dependency |

### Deferred by this roadmap
| Item | What it is | Why it can wait | Resume |
|---|---|---|---|
| Full-size specs 3, 4, 5, and 7 | The long requirement and design sets the first plan had for CF, AI, CS, and UI | The lean versions cover the demo. About 6 requirements and 8 tasks each | After the hackathon, expand each spec file in place. Leave the lean tasks as they are and add the rest as `[DEFERRED]` tasks |
| Opus 5.5 spec authoring for specs 3 to 5 | The earlier credit plan reserved Opus for spec 4 contracts | The edit contract already lives in `packages/schema` (D-76), so spec 4 only consumes it | Use Opus only after Sonnet fails the same task twice |
| Spec 7 documents for `apps/web` (UI) | `requirements.md`, `design.md`, `tasks.md` under `.kiro/specs/studio-ui-and-haunted-skin/` | Phase 1 is vibe-coded to save about 200 credits | Write the spec after the demo, and port the vibe code under it. Keep the Phase 1 checklist as the starting point |
| Web screens beyond Play | `/templates` gallery, `/recipe` view, `/shelf` Edit, `/link` tab, bottom tab bar, `/c/<id>` preview page | Phase 1 has one screen with a template picker. Phase 4 adds only what opening a `#c=` link needs | Architecture.md section 14 holds the full screen table and flow |
| Short links and cartridge routes | `POST` and `GET /api/cartridges`, KV, delete tokens, fresh-link rules | The `#c=` fragment link needs no server (D-27) | Open point "QR content" above. Architecture.md sections 11 and 15 |
| Id check when a cartridge is fetched by id | `not_canonical` and `id_mismatch` guards (architecture section 11); envelope `formatVersion` migration steps | Needs the short link route; spec CF only rejects newer versions | Add the guards to `decodeCartridge` when `GET /api/cartridges/<id>` exists |
| IndexedDB shelf and `navigator.storage.persist()` | Replace the `localStorage` shelf (D-52, proposed) | `localStorage` is sync and small enough for 24 entries | Write an async `ShelfStorage` adapter and make `shelf.ts` async; request persistent storage after the first save |
| Remix button and lineage chain view | UI over `makeLineage`; shelf chain of parents | Only the pure helper is built | Add a Remix button that saves with `makeLineage(parent)` |
| Web Share Target | Receive a shared link into the installed app | Not needed to show the loop | Add `share_target` to the PWA manifest in Phase 5 or later |
| Decode with native `DecompressionStream` | Faster inflate where the phone supports it | One JS path (`fflate`) is identical on every host and meets the demo budget | Verify on target iOS and Android versions, then add as a fast path behind the same cap |
| App update policy and offline matrix polish | D-37 service worker wait rule, `/api/version`, queued publishing | Phase 5 gets only a working manifest and a precache | Architecture.md section 14, "Service worker caching" and "Offline matrix" |
| Genie extras | Speech input (mic button), Budget and rate-limit Durable Objects, the full kid-safety filter set, power levels beyond presets and compose | The text box and preset chips are enough for the demo | Safety filters before any public share (see the open points). Mic button is a feature-detected add-on |
| Camera extras | 16 × 16 sprite editor, palette picker, extra dither modes | The dither path is superseded by the hero maker (D-88) and both are deferred (next row) | Architecture.md section 12 |
| Camera hero maker UI (D-89) | The Camera button and modal in `apps/web`. A photo goes to `/api/avatar`, a vision model returns traits, and `packages/camera` draws a two frame walking hero (person, cat, dog, ghost) at 8 or 16 pixels, with editable controls | Judged not good enough to ship (2026-11-18). The art is small and plain, the model's guesses are unmeasured, and a 16 × 16 sprite cannot look like the photo | Set `CAMERA_ENABLED = true` in `apps/web/src/app.tsx`. Before that: (1) run 10 real photos, including cats and dogs, and record how often hair, skin, and animal type are right; (2) improve the art from rendered sheets, since the 8 × 8 sprites are the weakest; (3) decide the skin options (only light and dark exist, and dark maps to the middle shade); (4) re-check the privacy line, because the photo does reach the server now; (5) put the Camera button back in a layout that fits (a fifth control crowded the picker bar). Everything else stays: `packages/camera` avatar files, `apps/api/src/avatar-route.ts`, the dev proxy, the tests |
| Web device extras | Vibration, wake lock, install hint, persistent storage request, shelf export | Not needed to show the loop; all are feature-detected | Architecture.md section 14, "Android Chrome and iPhone Safari" |
| Property tests beyond the showcase | More than one live property per new spec | Unit tests cover the behavior; one showcase property each | Same resume as the GS retired properties row below |
| Link Cable, extra engines, golden hashes, migrations | Everything in the pivot table below | Unchanged by this roadmap | Unchanged |
| `apps/api` still uses `standInSizeFns` | The genie route in `apps/api` validates edits with the schema stand-in size functions, not `cartridgeSizeFns`. `apps/web` already uses the real ones (spec CF, task 1.8) | The stand-in only affects the size checks of a genie edit on the server, and the web app checks again with the real sizes | Swap in `cartridgeSizeFns` from `@retrogenie/cartridge` when the cartridge routes ship, and remove the `@retrogenie/schema/stand-in` import in `apps/api` |

### Cut order if a phase runs over its cap
1. Phase 5 extras (second `PLAYTESTS.md` pass, WRITEUP polish beyond the coverage table).
2. Phase 3 Atkinson half of the experiment (keep Bayer and the `photoToSprite` path).
3. Phase 2 drawer polish (preset chips, wish history, retry wording). Keep `matchPreset`, `compose`, the route, and the refusals, because a genie that cannot compose a game has no demo.
4. Phase 4 QR modal (keep the Copy link button).
Never cut: the Phase 1 playable shell, the Phase 4 decode guards, the Phase 2 refusals.

## Pivot deferrals (spec GS and the Link Cable)
Resume tasks refer to `.kiro/specs/game-schema-and-template-system/tasks.md`, group 7. The revision 1 text of each item is in the archive folder named above.

| Item | What it is | Why it can wait | Resume |
|---|---|---|---|
| Battle engine | The turn-based duel engine, battle config (two fighters, moves as lists of actions), `turn_start`, the turn API, and the logical-state hash (D-55, D-68; revision 1 R17, GS-P35 to P38) | The demo is one composable engine. Battle only matters with the Link Cable | Task 7.10. Adds an engine row to the support matrix, `turn_start` to the vocabulary (a spec change with console-spec.md and ai-edit-rules.md), and the battle config to the recipe |
| Separate platformer, top-down, and catcher-runner engines | Revision 1 R14 to R16, GS-P31 to P34 | The Arcade engine covers their play patterns through control style, gravity, and behaviors | Task 7.11, only if a play pattern cannot be composed. Each is an extra engine row |
| Link Cable | `packages/link`, the Room Durable Object relay (D-06, D-32, D-33), the polled v1 sync (D-71), item trade, the protocol, "Link Cable Connected" banner. Spec 6 | Sharing is a link and a QR code for now (D-73). The relay and the battle engine are the largest unbuilt pieces | Write spec LC after task 7.10. The "Link Cable v1" section below keeps the decided demo path |
| Golden hashes and win and lose logs | Revision 1 R20, the update script, `golden:update` | The engine is new. Goldens would be re-recorded on every behavior change | Task 7.6, after the seeds are play-tested |
| Schema migrations and engine version pinning | Revision 1 R8.3 to R8.13, decision D-36 (old behavior stays selectable) | `schemaVersion` and `engineVersion` are 1. Nothing exists to migrate yet | Task 7.7, the first time a version is raised after a cartridge was shared |
| Template catalog builder and content hash | Revision 1 R19, decision D-65 (canonical string, `contentHash`) | Seeds are four plain JSON files; the catalog is a plain list | Task 7.8 |
| Other six seed recipes and human play tests (partly superseded by the Arcade Shelf, D-94: `ghost-flap` and `graveyard-dash` are Shelf_Games now) | Revision 1 decision D-58 (ten templates), the template guide's full starter set | Four seeds are enough for few-shot examples and the demo | Task 7.9 |
| Max-limit and worst-case recipe builders, size measurement | Revision 1 requirement 3.2, 3.6 and tasks 5.4, 5.5 | Needs spec CF's real size functions | Task 7.5 |
| Retired properties | Revision 1 GS-P3, P4, P5, P7, P8 (task 7.1); P13, P14, P17 (7.2); P18 to P23, P27 to P30 (7.4); and the rest of P1 to P42 not listed in the new design. The new live set is GS-P1 to GS-P6 | The validator, ops, and engine unit tests cover the behavior. The six live properties back the showcase claims | Tasks 7.1, 7.2, 7.4 |
| JSON Schema document tests | Revision 1 task 8.2: enum equality, strictness, local `$ref`s | The generated file and its byte test are live (task 4.7) | Task 7.3. Do it before the genie sends the schema to the LLM in structured mode |
| Performance script | Revision 1 R23, task 15.4 | Optional before the demo | Task 7.12 |
| Cartridge inside a QR code | Putting the whole compressed cartridge in the QR | A QR holds about 2.9 KB at most and scans reliably far below that. The QR carries the short link (D-27, D-45, D-73). The `#c=` fragment link stays as the offline fallback | Not planned. Only for recipes under about 1 KB, if ever |

## Archived plan: spec GS revision 1 (four engines)
This is the credit-plan table of the first revision, kept as written. Its task numbers refer to `docs/archive/gs-v1-four-engines/tasks.md`, not to the current tasks file. The current deferred tasks are in group 7 of the new file.

### Revision 1 deferrals (archived)
Tasks tagged `[DEFERRED]` and marked `- [ ]*`. Resume: remove the tag, change `- [ ]*` to `- [ ]`, then run "do task X in game-schema-and-template-system" (or ask for "include deferred" in a batch).

| Tasks | What | Why it can wait | Watch when resuming |
|---|---|---|---|
| 5.4, 5.5 | `maxLimitRecipe`, `worstCaseRecipe`, mutation generators | Only property tests GS-P6, P7, P8 use them | Live tasks 9.x or 11.7 may import them; the implementer stops and asks if so |
| 6.2, 6.3, 6.4, 6.6 to 6.10 | Properties GS-P3, P4, P5, P6, P7, P8, P9, P10 | Validator unit tests (4.x) already cover the behavior | 6.6 needs 5.5, 6.7 needs 5.4 |
| 7.5, 7.6, 7.9, 7.10 | Properties GS-P13, P14, P17, P42 | GS-P15 and P16 stay live and back the "Genie cannot break a game" claim | none |
| 8.2 | JSON Schema document tests | 8.1 (generation) stays live | Needed before the genie sends the schema to the LLM in structured mode |
| 9.2 | GS-P12 asset conversion matches console | 9.1 unit tests stay live | Bug here shows as wrong art; goldens in 14.x would catch gross cases |
| 10.2, 10.3, 10.5, 10.7 | Properties GS-P31 to P34 (movement) | Engines themselves (10.1, 10.4, 10.6) stay live | none |
| 10.12, 10.13, 10.14 | Properties GS-P35 to P37 (battle) | GS-P38 (10.15) stays live and backs "both phones stay in sync" | none |
| 10.16 | Engine version registry test | small guard | none |
| 11.1 to 11.6, 11.8 to 11.13 | Engine-wide properties GS-P18 to P23, P25 to P30 | GS-P24 determinism (11.7) and the determinism scan (11.14) stay live | Highest value to resume first: GS-P25 snapshot resume, GS-P29 bounds |
| 12.2 to 12.6 | Catalog generators and properties GS-P11, P39 to P41 | `buildCatalog` (12.1) and host checks (12.7) stay live | none |
| 15.2 | Check `architecture.md` against design | docs polish | none |
| 14.6 to 14.9, 15.4 | Human play tests, perf script | optional before the plan | Human task. Play-test at least the demo templates before judging |

Live in spec 2: 68 tasks. Live properties: GS-P1, P2, P15, P16, P24, P38.

## Specs not yet written (docs not generated)
Updated 2026-11-16 for the pivot: spec 4 now owns wish-to-recipe composition (the `compose` op, D-76) and the sprite library question (GS design O-1), spec 6 is deferred whole, and spec 7 shares by short link and QR code only (D-73). The camera-to-sprite demo (spec 5) is one of the three demo moments.

| Spec | Scope for the demo | Deferred | Resume |
|---|---|---|---|
| 3 cartridge-format | Lean core: canonical JSON, deflate, 64 KB envelope, content ID, decode guards, `#c=` hash loader | Multi-tier KV migration, extra version handling | Generate the full spec after the lean one ships |
| 4 ai-edit-pipeline | `matchPreset` offline wishes, simple Workers AI route | Budget Durable Object, rate-limit DO, full kid-safety filter set | Safety filters before any public share. Do not ship a public genie without them |
| 5 camera-to-sprite | Dither + `photoToSprite`; Bayer vibe vs Atkinson spec experiment (`docs/kiro/experiments/spec-vs-vibe.md`) | Extra palettes, extra dither modes | none |
| 6 link-cable | **Deferred whole (D-73).** Nothing is built for the demo. See "Link Cable v1" below for the decided path | `packages/link` full protocol, PartyServer Durable Object relay | Full spec + D-06 relay (about 400 credits) |
| 7 apps/web | Vibe-coded studio: handheld frame, genie drawer, camera modal, shelf, QR share | Spec docs, gallery, PWA polish, remix UI | Write the spec, port the vibe code under it |

Update 2026-11-17 (D-86): the order of the table above is superseded by "Execution roadmap after specs 1 and 2" at the top of this file. The rows stay as the scope reference. Spec 7 is built in pieces across phases 1 to 4, and spec 3 (cartridge) now comes after specs 4 and 5.

### Link Cable v1 (decided 2026-11-16, D-71; deferred with the whole Link Cable, D-73)
This is the demo path that was decided before the pivot. It stays as the starting point when the Link Cable resumes. It depends on the battle engine (task 7.10).
The pitch needs: phone 1 saves a cartridge, phone 2 scans the QR code (`#c=` hash), a "Link Cable Connected!" banner shows on both phones, a turn-based battle starts. v1 is client-side with a polled sync of turn messages (a Worker route plus KV, no Durable Object). The battle engine is already deterministic and hash-checked (GS-P38), so both phones run the same seed.
Gaps the demo script must handle:
- The pitch says "WebSockets". With polling it should say "over the network" unless the DO relay is built.
- "Two real phones" means the sync needs a real transport. A same-device mock does not meet the pitch; polling does.

## Pitch vs spec gaps (decided 2026-11-16)
- **Flappy Kiro:** resolved by changing the demo. The video taps the `haunted-forest-runner` cartridge instead. No new template.
- **Ghost-dash (superseded by the pivot, 2026-11-16):** the Arcade engine has `dash` and `phase` abilities, so "dash through walls" is a recipe and no longer a risk. The text below is the earlier analysis.
- **Ghost-dash (earlier analysis):** no new ability. The dash is a rule (`button_pressed` B, `set_velocity`) built from existing blocks. **Risk, unverified:** design.md "Blockers" says `ghost` *entities* ignore blockers. The player is not an entity, so a player `set_velocity` is still stopped by solid tiles and `wall` entities. Passing through walls may not work for the player. Check this when task 14.1 and the genie preset exist (render the dash on `haunted-forest-runner`). If it fails, options: make the dash `destroy` a tower entity on `touch` while a flag is on, or reword the pitch line to "dash past enemies".
- **Spoken Link Cable line:** removed from the pitch with the Link Cable (D-73). Earlier note: said "over the network", not "WebSockets" (D-71).
- **Coin Collector, shelf of many games:** only four starter templates exist. Shelf cartridge labels beyond those four are cosmetic until more templates are authored.

## Arcade Shelf deferrals (spec arcade-shelf, decided 2026-11-21, D-94 to D-107)
Spec AS (`.kiro/specs/arcade-shelf/`) replaces the four seeds with the Arcade Shelf, pattern recipes, and the asset library. These rows are the work it leaves out. Each has a resume step.

| Item | What it is | Why it can wait | Resume |
|---|---|---|---|
| Wave 2 games | Six more Shelf_Games after Wave 1 (D-95): Bat Blaster, Trick-or-Treat Rush, Witch Tower, Graveyard Crossing, Last Lantern, Mansion Mystery | The demo needs six playable, play-tested games. Wave 1 is enough | Write each as `templates/shelf/<id>.json` with the same health checks, then add a play-test row in `templates/PLAYTESTS.md` |
| Rest of the Asset_Library and sound lines in `libraryMenu` | Only the Wave 1 slice of `assets/library/` is authored (D-101). Sound entries are stored but not written to the generated file or the menu | Wave 1 needs only the sprites and tiles it uses | Author the remaining files under `assets/library/`, then add the sound lines to the menu in `packages/genie` (the `libraryMenu` builder) |
| Compact-form pattern examples in `PATTERNS` | The level 3 `PATTERNS` block sends full JSON (D-100). A compact form would save prompt room | Full JSON fits the 3,000-byte budget (D-99) for now | Replace `toPromptRecipe` output with the compact form only if a prompt test shows the budget is exceeded |
| Plural folding | Whole-word Tag match does not fold plurals. The vocabulary lists common plurals as their own Tags instead (D-100) | Stemming and synonyms are out of scope (D-100) | Add a folding step in `selectPatterns` and a test for it, when wishes miss patterns because of plurals |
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
| Dev Kit final-review findings (DK task 6.9) | 21 issues in `.agents/reviews/semantic-review-multi-model/2026-11-29_15-35-12/final-report.md`. Fixed: 5 (verify formatting), 6 (health test), 8 (stale cartridge list), 9 (error-screen Restart), 14 (moon-drifter seam), 15 (stale docs). Power mcp.json (1) got `$schema` and `type`, but still needs an absolute server path after install | Credit budget. The rest are edge cases a demo does not hit: `frozenStep` mutation and aliasing (2, 4), script total frame cap (3), stray temp folders (7), save hook scope (10), DK-P2 fixture race (11), asset listing errors (12), undeclared `vitest` dependency (13), and the paperwork items 16 to 21 | Work through the report in order, starting with 2, 3 and 4 |
