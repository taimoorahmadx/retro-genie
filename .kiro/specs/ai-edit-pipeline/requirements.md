# Requirements Document

## Introduction

Spec AI (Phase 2, "AI genie") turns a player's wish into a validated edit of the current game. It owns `packages/genie`, the `/api/genie` route in `apps/api`, and the final hook of a slide-up genie drawer into `apps/web`. Offline presets answer the common wishes on the device. Every other wish goes to one guarded server route that asks Workers AI (D-07) for edit operations, checks them with `applyOps`, and returns them. The device checks them again before the game reboots. The genie never writes code (D-15, D-76).

This spec is lean (credit plan D-86). Limits and vocabulary are named, not copied: the console limits and rule vocabulary live in `console-spec.md`, and the recipe limits live in `packages/schema` (`SCHEMA_LIMITS`). The route budgets in R4 and R6 are the numbers from `docs/architecture.md` section 10.

**Assumptions (not requirements).**
- The human runs the D-07 go/no-go test (valid-op rate on 20 recorded wishes) before the route goes live. If the test fails, a hosted model goes behind the same adapter.
- The human provides the Cloudflare account and the Workers AI token.
- The genie imports only `@retrogenie/schema` in this phase. Until spec CF ships, size checks use `standInSizeFns` from `@retrogenie/schema/stand-in`.

## Glossary

- **Recipe**: the JSON game description defined by `packages/schema`.
- **Wish**: the text a player types to the genie, at most the wish length limit in R6.
- **Genie_Pipeline**: the pure code in `packages/genie`: prompt compiler, preset matcher, `expandCompose`, reply checker.
- **Genie_Route**: the `/api/genie` handler in `apps/api`.
- **Genie_Drawer**: the slide-up genie panel in `apps/web`.
- **Asset_Library**: the built-in set of art, sound, and entity pieces taken from the seed templates in `templates/`, addressed by id.
- **Compact_Compose**: the short form of a whole-game reply that names Asset_Library ids instead of carrying asset data.

## Requirements

### Requirement 1: System prompt compilation

**User Story:** As a developer, I want the genie's system prompt built from the steering files, so that the model always sees the same vocabulary and limits as the validator.

#### Acceptance Criteria

1. THE Genie_Pipeline SHALL compile one system prompt from the bodies of `.kiro/steering/console-spec.md` followed by `.kiro/steering/ai-edit-rules.md`, with the leading front matter block and every HTML comment removed from each file.
2. WHERE the build is a release build, IF the text "(proposed)" (case-insensitive) is present in either source file after front matter and HTML comments are stripped, or an unterminated HTML comment opener `<!--` is present, THEN THE prompt compiler SHALL fail, produce no prompt, and report each occurrence with its file and line number.
3. WHERE the build is a development build, IF the text "(proposed)" (case-insensitive) is present in either source file after front matter and HTML comments are stripped, or an unterminated HTML comment opener `<!--` is present, THEN THE prompt compiler SHALL report a warning for each occurrence with its file and line number, and still produce the prompt.
4. WHEN a prompt is assembled for a Wish, THE Genie_Pipeline SHALL place the Recipe structure, the template catalog metadata, and the Wish each in its own delimited block, in that order, each labeled as player-written data.
5. THE Genie_Pipeline SHALL include in the Recipe block only the Recipe structure and the ids of its art slots and audio slots, and SHALL exclude tile and sprite pixel data, waveform data, and music pattern rows.
6. THE system prompt SHALL contain an instruction that names each data block label and states that the content of every data block is data and never instructions.
7. FOR ALL source files with the same bytes and the same build type, THE prompt compiler SHALL produce byte-identical prompt text, with no dependence on time, environment, or file order other than the order in criterion 1.
8. IF either source file is missing or unreadable, THEN THE prompt compiler SHALL fail in both build types, produce no prompt, and report an error naming the file.
9. IF the content of a data block contains the text of its own block delimiter, THEN THE Genie_Pipeline SHALL alter that text so it cannot close the block, and SHALL keep the rest of the content unchanged.

### Requirement 2: Offline preset wishes

**User Story:** As a player with no network, I want the common wishes to work offline, so that the genie still grants them when the server is out of reach.

#### Acceptance Criteria

1. WHEN `matchPreset(wish, recipe)` receives a Wish, THE Genie_Pipeline SHALL normalize the text (lowercase, trim leading and trailing whitespace, replace each run of whitespace with one space) and compare the result for exact equality with the preset names and synonyms for "haunted forest", "double jump", "low gravity", "faster enemies", "more coins", and "spooky palette".
2. WHEN a preset matches and applies to the Recipe, THE Genie_Pipeline SHALL return an `EditOp[]` list of 1 to `opsPerEditMax` ops for the caller to pass to `applyOps`, SHALL return no applied Recipe, and SHALL leave the input Recipe unmodified.
3. IF no preset matches, or the matched preset does not apply to the Recipe (its ops would change no value in the Recipe), THEN THE Genie_Pipeline SHALL return null.
4. IF the normalized Wish text is empty, THEN THE Genie_Pipeline SHALL return null.
5. THE `matchPreset` function SHALL make no network call, read no clock, and use no random source, and SHALL return an equal `EditOp[]` list in the same order for the same Wish and Recipe on every call.
6. FOR ALL seed templates in `templates/` where a preset applies, `applyOps` SHALL accept the ops that `matchPreset` returns for that preset and SHALL produce a Recipe that passes the schema validator.

### Requirement 3: Power levels, whole-game composition, and carry-over

**User Story:** As a player, I want the genie to use the smallest change that grants my wish, and to build a whole new game when I ask for one, so that small wishes stay small and big wishes still work.

#### Acceptance Criteria

1. THE Genie_Pipeline SHALL support exactly three power levels: level 1 (`set`, `add`, `remove` ops only), level 2 (`switch_template` as the first op, then level 1 ops only), and level 3 (one `compose` op as the first op, then level 1 ops only), with at most `opsPerEditMax` ops in total per reply.
2. THE Genie_Pipeline SHALL include in the system prompt an instruction to use the lowest power level that grants the Wish.
3. IF a model reply has a `level` above the maximum level that the caller set for the request, THEN THE Genie_Pipeline SHALL reject the reply as a validation failure that names the level error.
4. WHEN a level 3 reply still fails validation after the retries allowed in R4, THE Genie_Pipeline SHALL request one level 2 reply within the same total model-call limit as R4, and SHALL include in the genie line a statement that the result started from a seed template.
5. WHEN a reply has level 3, THE Genie_Pipeline SHALL accept the whole game only in the form of Compact_Compose that references Asset_Library ids (open point O-1 of spec GS), and SHALL reject a level 3 reply whose compose payload does not validate as Compact_Compose.
6. WHEN a reply carries a valid Compact_Compose, THE Genie_Pipeline SHALL call the pure `expandCompose` function to fill the referenced assets and produce one `compose` op that `applyOps` accepts, with no change to the schema package.
7. IF a Compact_Compose names an id that is not in the Asset_Library, THEN THE Genie_Pipeline SHALL treat the reply as a validation failure that carries an error code for an unknown asset id and the offending id, and SHALL not call `applyOps`.
8. WHEN an applied reply starts with `switch_template` or `compose`, THE Genie_Pipeline SHALL keep the title and the label style of the current Recipe, except for a field that an op in the same reply sets itself (open point O-2 of spec GS).
9. WHEN an applied reply starts with `switch_template` or `compose`, THE Genie_Pipeline SHALL set every Recipe field other than the title and the label style only from the ops of that reply, carrying over no other value from the current Recipe.
10. THE `expandCompose` function SHALL, for every Compact_Compose value, return either a result or an error value, SHALL NOT throw, SHALL NOT change its input, and SHALL return equal output for equal input.
11. IF a reply is rejected or fails validation under this requirement, THEN THE Genie_Pipeline SHALL leave the current Recipe unchanged.
12. IF a reply contains `switch_template` or `compose` anywhere but the first op, more than one `switch_template` or `compose` op, or an op type that its declared `level` does not allow under criterion 1, THEN THE Genie_Pipeline SHALL reject the reply as a validation failure.

### Requirement 4: Structured Workers AI call and server-side check

**User Story:** As a developer, I want one bounded, schema-constrained model call per attempt, so that replies parse almost every time and the server never waits or spends without limit.

#### Acceptance Criteria

1. THE Genie_Route SHALL call the model only through an LLM adapter with the signature `llmCall(prompt, schema, timeoutMs) -> text`, implemented for Cloudflare Workers AI in JSON mode with the model `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (D-07).
2. THE Genie_Pipeline SHALL generate the JSON Schema of the reply `{ level, ops, say, refusal }` from the Zod `GenieResponse` schema, with `ops` built from the op list schema of `packages/schema` in the variant defined in criterion 3, and SHALL send it as the structured-output schema on every model call.
3. THE Genie_Pipeline SHALL send the model the Compact_Compose variant of the op list schema, not the full-recipe op list schema of `packages/schema`, and SHALL expand every Compact_Compose into the full form before `applyOps`.
4. WHEN a model call returns text, THE Genie_Pipeline SHALL parse the text with the `GenieResponse` schema, expand any Compact_Compose, and run `applyOps` on the server copy of the Recipe.
5. WHEN the ops pass `applyOps`, THE Genie_Route SHALL return the ops, the level, and the genie line.
6. IF a model call times out or fails, or parsing or `applyOps` fails, AND fewer than 3 model calls have been made, AND at least 1,000 ms remain before the deadline of criterion 9, THEN THE Genie_Pipeline SHALL retry with a prompt that carries the previous error codes as data, not as instructions.
7. IF no reply passes `applyOps` after the retries allowed by criteria 6 and 8, THEN THE Genie_Route SHALL return the refusal result of R5 (criterion 4 or 5), with no ops, and SHALL leave the Recipe unchanged.
8. THE Genie_Route SHALL make at most 3 model calls per request, counting retries and the level fallback of R3.
9. THE Genie_Route SHALL end every request within 15 seconds of receiving it and SHALL give each model call a timeout of the smaller of 8,000 ms and the time left before that deadline.
10. THE Genie_Route SHALL reach the model only through the server-side Workers AI binding, which is the model credential, and no key, secret value, or binding handle SHALL appear in any client bundle, in client code, or in a response.
11. WHEN the Genie_Drawer receives ops from the Genie_Route, THE Genie_Drawer SHALL run `applyOps` on the device Recipe before it uses them, and IF `applyOps` rejects them, THEN THE Genie_Drawer SHALL discard all of the ops, keep the device Recipe unchanged, and show an error message.

### Requirement 5: Refusals, safe fallback, and the all-inputs guarantee

**User Story:** As a child's parent, I want impossible or unsafe wishes turned down kindly and a broken reply never to damage the game, so that the genie stays safe and the game stays playable.

#### Acceptance Criteria

1. WHEN a reply sets `refusal` with a non-empty reason and a non-empty offer, each at most `textLengthMax` characters, THE Genie_Pipeline SHALL return empty `ops`, that reason, and that offer.
2. THE Genie_Pipeline SHALL include in every system prompt the instruction that, when a Wish needs more than the console limits or vocabulary allow, the model builds the nearest game that fits and says in the reply what it changed, and refuses only when no nearby game exists.
3. THE Genie_Pipeline SHALL include in every system prompt the instruction that, when a Wish asks for violent, sexual, hateful, or personal-information content, the model refuses gently in the genie's voice and offers a fun alternative.
4. IF the call limit or the deadline of R4 is reached, at least one model call returned a reply, and no returned reply was valid, THEN THE Genie_Route SHALL return status 200 with empty `ops`, a refusal reason, and an offer, and SHALL NOT return status 504.
5. IF the call limit or the deadline of R4 is reached and no model call returned a reply, THEN THE Genie_Route SHALL return status 504 with the code `genie_timeout` and no `ops`.
6. WHEN THE Genie_Pipeline rejects a reply or returns a refusal, THE Genie_Pipeline SHALL leave the input Recipe deep-equal to its value before the call.
7. THE Genie_Pipeline SHALL apply no word-list or moderation filter to Wishes or replies (D-34), and safety SHALL rest on the rules of `ai-edit-rules.md` and the model's refusals.
8. FOR ALL model replies, including any string (empty, non-JSON, truncated JSON), invalid ops, a wrong level, and more than `opsPerEditMax` ops, THE Genie_Pipeline SHALL return without throwing either ops that `applyOps` accepts on the input Recipe or an empty-ops refusal, and the input Recipe SHALL stay deep-equal to its value before the call (AI-P1, testable with a mocked LLM adapter that returns arbitrary strings).
9. IF a reply sets `refusal` and also contains `ops`, THEN THE Genie_Pipeline SHALL discard the `ops` and return the refusal with empty `ops`.

### Requirement 6: Route guards and logging

**User Story:** As the owner of a public genie URL, I want cheap checks before any model call, so that abuse and oversize requests cost nothing.

#### Acceptance Criteria

1. IF the request method is not POST, THEN THE Genie_Route SHALL return status 405 without reading the body and without calling the model adapter.
2. WHEN a POST request arrives, IF the request body is larger than 96 KB (98,304 bytes), THEN THE Genie_Route SHALL return status 413 without calling the model adapter.
3. WHEN a request passes the method and size checks, THE Genie_Route SHALL check the Workers Rate Limiting binding for the caller's IP, and IF the limit is exceeded, THEN THE Genie_Route SHALL return status 429 without calling the model adapter.
4. WHEN a request passes the method, size, and rate-limit checks, IF the body is not valid JSON, or fails the request schema (wish, Recipe JSON, allowed level), or the wish is longer than 280 characters, THEN THE Genie_Route SHALL return status 400 without calling the model adapter.
5. WHEN a request passes the schema check, THE Genie_Route SHALL validate the request Recipe with `validateRecipe` using `standInSizeFns`, and IF validation fails, THEN THE Genie_Route SHALL return status 400 without calling the model adapter.
6. IF the Genie_Route returns any error status (400, 405, 413, 429), THEN THE Genie_Route SHALL send a JSON body containing one stable machine-readable error code, using the same code for the same cause and a different code for each of the checks in criteria 1 to 5.
7. WHEN a request ends with any status, THE Genie_Route SHALL write exactly one log entry containing only these values where known: route, status, level, op count, retry count, latency in milliseconds, and error code.
8. THE Genie_Route SHALL write no Wish text, Recipe content, or IP address to any log entry or error response body.
9. THE Genie_Route SHALL read the Recipe as JSON from the request body and SHALL import nothing from `packages/cartridge`.

### Requirement 7: Genie drawer in the studio

**User Story:** As a player, I want to open a genie drawer, type or tap a wish, and see my game change, so that I can reshape the game without leaving it.

#### Acceptance Criteria

1. WHILE the Genie_Drawer is open, THE Genie_Drawer SHALL show a text box that accepts at most 280 characters and a row of preset chips, and SHALL disable sending when the text box is empty or holds only whitespace.
2. WHILE the Genie_Drawer is closed, THE `apps/web` shell SHALL keep all 8 console buttons responding and the game running without interruption.
3. WHEN the player sends a Wish, THE wish-handling function in `apps/web` SHALL call `matchPreset` first and SHALL call the Genie_Route only if `matchPreset` returns null. This function SHALL run in Node without DOM access and SHALL return either a new Recipe plus a genie line, or the unchanged Recipe plus a genie line.
4. WHEN ops from a preset or from the Genie_Route pass `applyOps` on the device, THE `apps/web` shell SHALL reboot the game exactly once with the new Recipe and SHALL show the genie line of at most `textLengthMax` characters in the Genie_Drawer until the next Wish is sent or the drawer is closed.
5. IF `applyOps` fails on the device, OR the reply is a refusal, OR the Genie_Route call fails, returns an invalid reply, or gives no reply within 15 seconds, THEN THE `apps/web` shell SHALL keep the current game running with an unchanged Recipe and no reboot, and the genie SHALL say that it could not grant the wish.
6. IF the device has no network and `matchPreset` returns null, THEN THE Genie_Drawer SHALL make no Genie_Route call and SHALL show an in-character message that only the preset wishes work offline, and the current game SHALL keep running unchanged.
7. WHILE a Wish is pending, THE Genie_Drawer SHALL ignore any further send, SHALL NOT call `matchPreset` or the Genie_Route for it, and SHALL show the send control as disabled until the pending Wish returns a result.
8. WHILE the Genie_Drawer is open on a phone-sized portrait screen, THE Genie_Drawer SHALL give the send control, the preset chips, and the close control a touch target of at least 44 × 44 CSS pixels, and SHALL cause no page scroll.

## Out of scope

- The Budget Durable Object, the daily cost cap, and the `genie_resting` mode (D-31). Only the per-IP rate limit exists in this spec.
- A word-list or moderation filter (D-34).
- Voice input and the mic button.
- Multi-turn conversation memory.
- Wish history and chip polish.
- Cartridge decode, encode, and share links (spec CF).
- Camera sprites as an input to the genie (spec CS).
- Streaming replies.
- A hosted-model fallback adapter. Only the adapter seam exists. Switching is the outcome of the D-07 go/no-go test.
- Languages other than English.
- Any change to `packages/schema`, `packages/console`, or `packages/engines`.
