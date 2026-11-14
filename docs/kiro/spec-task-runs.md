# Spec task runs

This file has one row per spec task run, so you can trace each task from its tests to its implementation commit and see which model did each part. The IDE's `tasks.meta.json` records only task-button runs, and it has no models, attempts, or commits.

- **Path:** `button` means the Kiro task button chat ran the task through the custom agents `spec-test-writer` and `spec-implementer`. `workflow` means the orchestrator chat ran it through `.kiro/workflows/spec-task-tdd.workflow.json`.
- **Attempts:** the number of implementation tries; 1 means it passed the first time.
- Tasks 1.1 to 1.3 ran directly in chat, before this split existed (see BUILD_LOG #013 to #015).

| Date | Task | Path | Run / session ID | Tests model | Impl model | Attempts | Escalation | Test commit | Impl commit | Result |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-11-14 | 2.1 | workflow | wf_0daf094265682ba0 | claude-opus-5.5 | claude-haiku-5.5 | 1 | no | de2a079 | 97d2ea0 | PASSED |
| 2026-11-14 | 2.2 | button | sess_766c6a83-460a-4a2f-84b1-eec5fe5b240d | claude-opus-5.5 (verified, #024) | claude-haiku-5.5 (verified, #024) | 1, then a Sonnet lint fix | yes (lint fix by Sonnet 5.5) | 357f0e7 | db4539f, 2d8d230 | PASSED |
| 2026-11-14 | 3.1 | button | task button chat (3.1) | opus-5.5 (configured) | haiku-5.5 (configured) | 1 | no | 7f6b29c | 8247bd2 | PASSED (test file had 15 banned `**`; fixed in 209bcfd by a built-in agent, see BUILD_LOG #020) |
| 2026-11-14 | 3.2 | button | task button chat (3.2) | claude-opus-5.5 (verified, #024) | claude-haiku-5.5 (verified, #024) | 1 | no | 2307cf2 | none (fx.ts from 3.1 already passed) | PASSED |
| 2026-11-14 | 3.3 | button | sess_be8af395-666e-4188-ac1b-74e4ccb5daa2 | claude-opus-5.5 (verified, #024) | claude-haiku-5.5 (verified, #024) | 1 | no | 50e298e | c05dadc | PASSED |
| 2026-11-14 | 3.4 | button | task button chat (3.4) | claude-opus-5.5 (configured, unverified) | claude-haiku-5.5 (configured, unverified) | 1 | no | d5ff1d8 | none (fx-trig.ts from 3.3 already passed) | PASSED (vitest 116 of 116 and tsc clean, run by the user in a terminal) |
| 2026-11-14 | 4.1 | button | task button chat (4.1) | claude-opus-5.5 (verified, session log) | claude-haiku-5.5 (verified, session log) | 1 | no | 4e27a0b | 01a6836 | PASSED (rng.test.ts 13 of 13, tsc exit 0, biome clean; package-scoped vitest run and tsc run from the orchestrator) |
| 2026-11-14 | 4.2 | button | task button chat (4.2) | opus-5.5 (configured, unverified) | haiku-5.5 (configured, unverified) | 1 | no | 6b0d68d | none (rng.ts from 4.1 already passed) | PASSED (vitest 134 of 134, tsc exit 0, biome clean on packages/console/src; run by the orchestrator in background jobs) |
| 2026-11-14 | 4.3 | button | sess_dfa9a145-4826-400b-b824-351cadfde3a1 | spec-test-writer-simple, configured (Sonnet 5.5), not confirmed at runtime | spec-implementer, configured (Haiku 5.5), not confirmed at runtime | 1 (the first run stopped with a QUESTION about typecheck; the user answered and it was not counted) | no | 1d8c8a89 | 760461c (feat), fce5f4e (chore: @types/node) | PASSED (vitest 187 of 187, tsc exit 0, biome clean; 45 vectors cross-checked against murmurhash3js 3.0.1 in /tmp) |
| 2026-11-14 | 4.4 | button | sess_dfa9a145-4826-400b-b824-351cadfde3a1 | spec-test-writer, configured (Opus 5.5), not confirmed at runtime | spec-implementer, configured (Haiku 5.5), not confirmed at runtime | 1 | no | e3fb75b | none (no source change needed) | PASSED (vitest 190 of 190, tsc exit 0, biome clean on 20 files; CR-P18 has 3 tests at 1,000 runs each) |
| 2026-11-14 | 5.1 | button | task button chat (5.1) | spec-test-writer-simple, configured (Sonnet 5.5), unverified | spec-implementer, configured (Haiku 5.5), unverified | 1 | no | a450c48 | b8a9b50 | PASSED (vitest 223 of 223, tsc exit 0, biome clean on 22 files) |
| 2026-11-14 | 5.2 | button | task button chat (5.2) | spec-test-writer, configured (Opus 5.5), unverified | spec-implementer, configured (Haiku 5.5), unverified | 1 | no | cfb39ef | none (no source change needed) | PASSED (vitest 233 of 233, tsc exit 0, biome clean on packages/console/src; CR-P13 has 10 tests at 1,000 runs each) |
| 2026-11-14 | 5.3 | button | task button chat (5.3) | spec-test-writer-simple, configured (Sonnet 5.5), unverified | spec-implementer, configured (Haiku 5.5), unverified | 1 | no | 4a599e4 | 517cbab | PASSED (vitest 274 of 274, tsc exit 0, biome clean on packages/console/src; checks run in background jobs by the orchestrator) |
