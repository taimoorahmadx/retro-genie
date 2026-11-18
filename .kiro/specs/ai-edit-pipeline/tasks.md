# Implementation Plan: AI Edit Pipeline
**Spec:** ai-edit-pipeline (AI).
## Overview
**Status:** requirements and design are final. Ready to start at task 1.1, once the human has answered the two approvals named in task 1.1.
This plan builds `packages/genie`, the `/api/genie` route in `apps/api`, and the genie drawer in `apps/web`, covering requirements R1 to R7. It runs in 8 tasks (Phase 2 of the roadmap in `docs/deferred.md`, credit cap about 110): package foundation, prompt compiler, offline presets, whole-game composition, the `runGenie` core with the one live property, the route, the pure wish handler, and the drawer.
One correctness property is live: **AI-P1** (a model reply can never break the game). It sits inside task 1.5 on purpose. The test-first pipeline writes the tests before the implementation, so merging the property into the `runGenie` task makes the property test come first. This departs from the "own task per property" convention in `spec-conventions.md`.
**Scope notes:**
- **Task ids.** All 8 tasks sit in one group, so ids run 1.1 to 1.8. They are the 8 top-level tasks of the plan.
- **Human approvals (task 1.1).** The type-only export of `Recipe` and `EditOp` from `packages/schema` (CR-1, design OP-1) and the new `zod` dependency in `packages/genie` (OP-6). `wrangler` is never installed by a task (task 1.6).
- **Human work before the route goes live (task 1.6).** The D-07 go/no-go test and the Cloudflare account and token. These do not block writing or testing any code.
- **Docs.** `ai-edit-rules.md` and `docs/architecture.md` section 10 change in tasks 1.2 and 1.4 (design OP-5, OP-7). No limit or vocabulary changes in this spec, so there is no separate sync task.
- **Test files.** AI-P1: `packages/genie/src/run-genie.prop.test.ts`. Every other test sits next to its module as `*.test.ts`.
- **Model routing.** Task 1.5 names `AI-P1`, so it uses `spec-test-writer`. Every other task uses `spec-test-writer-simple`. Haiku implements. Two failed attempts escalate.
## Tasks
### 1. Genie pipeline, route, and drawer

- [x] 1.1 Scaffold `@retrogenie/genie` with the reply schema, shared types, and error codes
  - Goal: a typed, empty-of-logic package that every later task imports.
  - Files: `packages/genie/package.json` (name `@retrogenie/genie`, `"sideEffects": false`, exports `.`; dependencies `@retrogenie/schema` as `workspace:*` and `zod` at the exact version `packages/schema` pins; dev and optional peer dependency `fast-check` as in `packages/schema`), `tsconfig.json` (as the siblings), `src/index.ts`, `src/genie-response.ts`, `src/types.ts`, `src/genie-lines.ts` (only the exported line constants are added in 1.5), `README.md`.
  - Content: `GenieResponse` (Zod strict envelope), `GenieRequest`, `GenieHttpResponse`, `GenieLevel`, `GenieReply`, `Result`, `LlmPrompt`, `JsonSchema`, `LlmAdapter`, `GenieLimits` and `DEFAULT_LIMITS`, `GenieInput`, `GenieDeps`, `RunMeta`, `GenieResult`, `GenieError`, `GenieErrorCode` (design C3, C4, C7). `replyJsonSchema` is built in task 1.4, because its level 3 variant needs the compact form.
  - Approvals first: ask the human to approve (a) CR-1, the type-only exports `Recipe` and `EditOp` in `packages/schema/src/index.ts` (no runtime change), and (b) the `zod` dependency edge. If CR-1 is not approved, use the design fallback (`type Recipe = Parameters<typeof applyOps>[0]` and a local structural `EditOp`) and say so in the README. If (b) is not approved, stop.
  - Verification: `pnpm --filter @retrogenie/genie test` and `typecheck` pass. Unit tests: `GenieResponse` accepts a valid ops reply and a valid refusal, rejects extra keys, a level outside 1 to 3, more than `opsPerEditMax` ops, and an empty or over-long refusal reason or offer; `GenieRequest` rejects an empty wish, a wish over 280 characters, and a bad `maxLevel`; `GenieHttpResponse` accepts the three success bodies and the error body of design C8.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 4.1, 4.2, 4.3, 5.1, 6.4_

- [x] 1.2 Add the prompt compiler, the user prompt builder, and the steering text
  - Goal: the system prompt is built from the two steering files, and the user prompt wraps the recipe, templates, and wish as data.
  - Files: `packages/genie/src/prompt-compiler.ts`, `user-prompt.ts`, `scripts/build-generated.ts` (prompt half only; the asset library half is task 1.4), `generated/` entries in `.gitignore` for `system-prompt.ts`, `.kiro/steering/ai-edit-rules.md`, `docs/architecture.md` section 10 and its README diagram copy, plus tests `prompt-compiler.test.ts` and `user-prompt.test.ts`.
  - Code: `compileSystemPrompt`, `BLOCK_LABELS`, `delimit`, `toPromptRecipe`, `buildUserPrompt` as in design C1, with every compiler test case listed there (closed comments and front matter stripped silently, `(proposed)` and unterminated `<!--` fail release and warn in dev, missing source, determinism, same line numbers as the original file).
  - Docs: in `ai-edit-rules.md` finalize the draft output shape and ops list, and add the section "Data blocks and levels" (block labels, data never instructions, lowest level, nearest game, gentle refusal). In `docs/architecture.md` section 10, trim as design OP-5 says: decode becomes "request carries recipe JSON", the Budget Durable Object and word list steps are marked deferred, compact compose and carry-over are added, level 3 is on by default (OP-11). Do not change any limit or vocabulary id.
  - Verification: `pnpm --filter @retrogenie/genie test` and `typecheck` pass, and `pnpm --filter @retrogenie/schema test` still passes. A prompt content test asserts that the compiled prompt holds every `BLOCK_LABELS` value and the key phrases of R1.6, R3.2, R5.2, and R5.3. The build script exits non-zero on a release-mode error.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 3.2, 5.2, 5.3_

- [x] 1.3 Add `matchPreset` and the preset table tests
  - Goal: six common wishes work on the device with no network.
  - Files: `packages/genie/src/preset-matcher.ts`, `preset-matcher.test.ts`.
  - Content: `matchPreset(wish, recipe)` with normalization, the six presets, the "returns null when nothing changes" rule, and "more coins" as in design C2. Plain example tests, no property id.
  - Verification: `pnpm --filter @retrogenie/genie test` and `typecheck` pass. The test file holds the 6 presets by 4 seeds table of design C2 (expected `null` or ops), and for each non-null result `applyOps` returns ok and the recipe passes `validateRecipe`. Further cases: every synonym matches, case and whitespace normalization, empty text gives `null`, the input recipe is unchanged, two calls return equal lists.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

- [x] 1.4 Add the asset library, Compact_Compose, `expandCompose`, carry-over, and the reply JSON Schema
  - Goal: the model can name library ids for a whole game, and the pipeline expands them into one valid `compose` op.
  - Files: `packages/genie/src/asset-library.ts`, `compact-compose.ts`, `carry-over.ts`, `genie-response.ts` (adds `replyJsonSchema`), `scripts/build-generated.ts` (library half), committed `generated/asset-library.json`, test helper `src/test-helpers/to-compact.ts` (not exported from `index.ts`), the section "Composing a whole game" in `.kiro/steering/ai-edit-rules.md`, and tests `asset-library.test.ts`, `compact-compose.test.ts`, `carry-over.test.ts`.
  - Content: design C3 (`replyJsonSchema` with variants per level), C4 (`createAssetLibrary`, `libraryMenu`, `CompactRecipeShell`, `expandCompose`, `compactJsonSchema`), and C5 (`carryOver`, `CARRIED_OPS`). Example tests only, no property id.
  - Verification: `pnpm --filter @retrogenie/genie test` and `typecheck` pass. Tests: the committed library JSON equals an in-memory rebuild; each of the four seeds goes through `toCompact`, `expandCompose`, and `validateRecipe` and passes; hostile inputs (full recipe with `assets`, unknown library id, reserved id `t001`, non-object, `__proto__` key) return errors and never throw; the input is unchanged and two calls return equal output; `compactJsonSchema` runs on the real `recipeJsonSchema`; `replyJsonSchema` offers the variants of design C3 per level and never the full-recipe `compose`; carry-over inserts the two `set` ops after the start op, skips a field the compose recipe sets, and leaves other lists unchanged.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 4.2, 4.3_

- [x] 1.5 Build `runGenie` and write property test AI-P1
  - Goal: one function turns a wish and a recipe into ops that `applyOps` accepts, or into a refusal, and no model reply can break it.
  - Note: the property is merged into this task on purpose. The test-first pipeline writes `run-genie.prop.test.ts` before the code, which is the point of the merge (deviation from the "own task per property" convention).
  - Files: `packages/genie/src/check-reply.ts`, `run-genie.ts`, `genie-lines.ts` (the fixed line table of design C9 and the pipeline refusal lines), `index.ts` exports, tests `check-reply.test.ts`, `run-genie.test.ts`, `genie-lines.test.ts`, and `run-genie.prop.test.ts`.
  - Content: `checkReply` (design C6) and `runGenie` (design C7) with the injected `llm`, `now`, limits, library, and `EditContext`: at most 3 calls, the 1,000 ms retry rule, the 8,000 ms call timeout capped by the deadline, level 3 to level 2 fallback after two failed level 3 attempts, `fitSay`, and the outcome union `ops`, `refusal`, `no_reply`.
  - Property **AI-P1**: for any mocked model reply or sequence of up to three (arbitrary strings, truncated JSON, wrong-shape JSON, hostile or malformed ops, wrong level, more than `opsPerEditMax` ops, refusals with ops, failures and timeouts), `runGenie` resolves without throwing, returns ops that `applyOps` accepts on the input recipe or a refusal or `no_reply` with no ops, calls the model at most 3 times, and leaves the input recipe deep-equal to its value before the call. Test name starts `AI-P1`. Generators as in design "Property 1" (`arbHostile`, `arbEditOps`, `arbMalformedOps` from `@retrogenie/schema/testing`, and `toCompact` from task 1.4). 200 runs. Add the comment `Feature: ai-edit-pipeline, Property AI-P1`.
  - Verification: `pnpm --filter @retrogenie/genie test` and `typecheck` pass. Example tests with a mock model cover the retry carrying error codes as data, the deadline and `minRetryMs` cutoffs, the level 3 fallback line, a refusal that also carries ops, and the `no_reply` versus pipeline refusal split. Every fixed line has at most `textLengthMax` characters. If AI-P1 finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
  - Test writer: `spec-test-writer` (names `AI-P1`).
  - _Requirements: 3.1, 3.3, 3.4, 3.11, 3.12, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 5.1, 5.4, 5.5, 5.6, 5.8, 5.9_

- [x] 1.6 Add the `/api/genie` route in `apps/api`
  - Goal: one guarded route that checks the request cheaply, calls the model through the adapter, and returns validated ops.
  - Precondition for going live (not for writing or testing this task): the human runs the D-07 go/no-go test (valid-op rate on 20 recorded wishes, plus 5 compose wishes for latency and reply size) and provides the Cloudflare account and token. Do not publish the genie URL until this task and the D-07 test pass. If the test fails, a hosted model goes behind the same `LlmAdapter`.
  - Files: `apps/api/package.json` and `tsconfig.json` (dependencies `@retrogenie/genie` and `@retrogenie/schema` as `workspace:*` only; do not install `wrangler` or any new package, and stop and ask if one is needed), `src/bindings.ts`, `workers-ai-adapter.ts`, `rate-limit.ts`, `log.ts`, `seeds.ts`, `genie-route.ts`, `worker.ts`, `wrangler.toml` (text only: `AI` binding and `[[ratelimits]]`, 6 requests per 60 s as a placeholder, no account id), `.env.example` at the repo root (names only: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, no values), and tests `genie-route.test.ts` and `workers-ai-adapter.test.ts`.
  - Content: design C8. Guards run in R6 order (method, size through a counting reader, rate limit with a throwing limiter counted as exceeded, request schema, `validateRecipe` with `standInSizeFns`) and none of them reaches the model. One `finish` exit writes exactly one log entry. Error code table: `method_not_allowed`, `body_too_large`, `rate_limited`, `bad_request`, `bad_recipe`, `genie_timeout`, `internal_error`.
  - Verification: `pnpm --filter @retrogenie/api test` and `typecheck` pass. Route tests build `Request` objects and use a mocked adapter and a mocked rate-limit binding: status and code for each guard with the adapter never called, a body over the size limit with no `Content-Length`, one log entry per request, no wish, recipe, or IP in any log entry or error body, ops 200, model refusal 200, pipeline refusal 200, no reply 504. An adapter test with a fake `AI` binding checks the request shape and the timeout rejection. A grep test asserts no file under `apps/web/src` imports `apps/api`, and no source file holds a key-like string.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 4.1, 4.5, 4.7, 4.8, 4.9, 4.10, 5.4, 5.5, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9_

- [x] 1.7 Add the pure wish handler `genie-client.ts` in `apps/web`
  - Goal: a Node-testable function that turns a wish into a new recipe or an unchanged recipe with a genie line.
  - Files: `apps/web/package.json` (add `@retrogenie/genie` as `workspace:*`), `apps/web/src/genie-client.ts`, `apps/web/src/genie-client.test.ts`.
  - Content: `handleWish`, `createWishRunner` (the pending guard as pure state, cleared in `finally`), `WishDeps`, `WishOutcome`, and `canSend(text, pending)` (false for empty or whitespace-only text or while pending), as in design C9. No DOM access. Order: empty wish, `matchPreset`, offline check, `post` with a 15 s `AbortController`, `GenieHttpResponse` parse, refusal, device `applyOps`. The genie lines come from `@retrogenie/genie`.
  - Verification: `pnpm --filter @retrogenie/web test` and `typecheck` pass, and the existing web tests still pass. Tests use an injected `post`, `online`, and fake timers: a preset applies with no `post` call, offline with no preset makes no `post` call, 429 and 400 and 413 and 500 map to their lines, an aborted call at 15 s gives the signal line, an invalid body gives `failed`, a refusal shows reason and offer, ops that `applyOps` rejects leave the recipe unchanged with no reboot outcome, and a second `run` while one is pending returns `null` and calls neither `matchPreset` nor `post`.
  - Test writer: `spec-test-writer-simple`.
  - _Requirements: 4.11, 7.1, 7.3, 7.4, 7.5, 7.6, 7.7_

- [ ] 1.8 Hook the genie drawer into the studio
  - Goal: the player opens a slide-up drawer, types or taps a wish, and the game reboots once with the new recipe.
  - Files: `apps/web/src/genie-drawer.tsx`, `apps/web/src/app.tsx`, `apps/web/src/styles.css`, `apps/web/index.html` (viewport `interactive-widget=resizes-content`).
  - Content: design C9 "Drawer" and "Integration in `app.tsx`": text box (`maxLength` 280, 16 px font), send button, six preset chips, genie line area with the pending line; `working` recipe state and one host reboot per applied wish; the key handler returns early for `input` and `textarea` targets; opening the drawer calls `releaseAll()` and pauses the game, closing resumes it; a "Genie" button in the picker row; touch targets of at least 44 × 44 CSS pixels; no page scroll (drawer height `min(44dvh, 320px)`, `window.scrollTo(0, 0)` on focus, reduced motion respected); picking another seed clears `working`. The drawer uses `createWishRunner` and `canSend` from task 1.7, and adds no new test dependency.
  - Verification: `pnpm --filter @retrogenie/web typecheck`, `pnpm lint`, and `pnpm --filter @retrogenie/web test` pass, and the existing web tests are unchanged. Manual phone check on Android Chrome and iPhone Safari, one item at a time: (1) the drawer opens and closes, the game pauses and resumes, and all 8 console buttons work again after closing; (2) a preset chip works with the network off (for example "Low gravity") and the game reboots once; (3) a nonsense wish with the network off shows the offline line and the game keeps running unchanged; (4) a wish the server refuses or fails leaves the game unchanged and shows the genie line; (5) typing in the text box does not trigger game buttons, the page never scrolls, and the send button is disabled while a wish is pending.
  - Note: the BUILD_LOG entry, the credits spent in Phase 2, and the `docs/kiro/spec-task-runs.md` rows are written by the task workflow, not by this task.
  - Test writer: `spec-test-writer-simple` (a smoke test of any pure helper the drawer adds; the rest is the manual checklist).
  - _Requirements: 7.1, 7.2, 7.4, 7.5, 7.6, 7.7, 7.8_

## Notes
How to work these tasks:
- Do them in order. Each task ends with a check you can run.
- Tests run once, headless in Node: for example `pnpm --filter @retrogenie/genie test` (which runs `vitest run`). Never use watch mode.
- Commands that take more than 3 seconds go through background processes (`shell-command-usage.md`).
- Commit after each task with Conventional Commits, for example `feat(genie): add preset matcher`, and put `Spec: ai-edit-pipeline, task N.M` in the commit body.
- A task that needs a change outside its named package stops and asks. Task 1.1 is the only task that expects one (CR-1).
- The property test task is done when AI-P1 passes. If it finds a bug, keep the shrunk counterexample as a unit test and log it in `docs/kiro/pbt-catches.md`.
- Deferred: nothing new. The Budget Durable Object, the word-list filter, and voice input stay out of scope as listed in the requirements. Their rows already exist in `docs/deferred.md` ("Genie extras", "Minimal public-genie safety", and the Workers AI go/no-go row).

## Task Dependency Graph

All tasks run one after another in file order, because each one builds on the code before it. Task 1.5 needs 1.1 (types), 1.2 (prompt builder), and 1.4 (library and `toCompact`). Task 1.6 needs 1.5. Task 1.7 needs 1.3 and 1.5. Task 1.8 needs 1.7 and runs last.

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
