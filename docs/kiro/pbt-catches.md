# Bugs Caught by Property-Based Tests

Every bug a property test found, especially ones unit tests missed. This answers judge question Q7 with real examples.

When a property test fails:
1. Copy the shrunk counterexample into a new row.
2. Keep the counterexample as a regression unit test.
3. Fix the bug, then fill in the fix commit.
4. Add a BUILD_LOG entry tagged `[pbt]` `[bug-caught]`.

| Date | Property ID | Property | Shrunk counterexample | Would a unit test have caught it? | Root cause | Fix commit |
|---|---|---|---|---|---|---|
| 2026-11-17 | GS-P5 | The engine never breaks (`packages/engines/src/bounds.prop.test.ts`, task 5.7) | A 3 by 2 tile level (6144 by 4096 units), player at (0, 0) facing left, a shoot press near frame 547. The projectile spawns at x = -2048, so its 8 pixel box lies wholly outside the level. | Unlikely. It needs a player at the level edge, facing outward, pressing shoot, and the spawn check only exists in the bounds property. | Phase 7 (`applySpawnsAndDestroys` in `packages/engines/src/entities.ts`) created spawns without checking the level bounds. The entity sat outside the level until phase 3 of the next frame removed it, so a frame ended with an out-of-bounds entity and an `entity_destroyed` event fired for an entity that was never in the level. | Decision: phase 7 removes a spawn that lies wholly outside the level immediately and records no `entity_destroyed` event. Regression test: `GS-P5: a projectile spawned wholly outside the level is removed at once, with no event` in `packages/engines/src/entities.test.ts`. Fix commit: f3a736c (phase 7 bounds check; wrapping spawns also wrap in phase 7). |
| 2026-11-29 | GS-P5 | The engine never breaks (`packages/engines/src/bounds.prop.test.ts`), found again by the Dev Kit final test run | A 3 by 2 tile level, a rule on `game_start` that teleports an enemy to tile (0, 3) | No, it needed a rule, a level size and a frame together | `teleport` placed an entity wholly outside a non-wrapping level and phase 7 only checked spawns, so the frame ended with the entity outside | Regression test: `removes an entity that is teleported wholly outside the level` in `rules-entities.test.ts`. Fix commit: see `git log` for "fix(engines): remove entities teleported outside the level" |
