---
name: create-game
description: Build a RetroGenie code cartridge (a TypeScript game on the virtual console) from a game idea. Use when the user wants a new code cartridge, a custom game mechanic that the Arcade engine cannot express, or a playable prototype for the console.
---

# Create a code cartridge

A code cartridge is a TypeScript game that runs on the RetroGenie console. It lives in `cartridges/<slug>/` and exports a cartridge made by `defineCartridge`. The console runs it, so the game logic must follow the console contract.

## Workflow

1. Call `scaffold_cartridge` with a kebab-case slug. It copies the `hello-ghost` starter into `cartridges/<slug>/`. If the slug is taken or invalid, it creates nothing and returns the reason.
2. Read the starter. Its `game.ts` uses `defineCartridge` with `initial`, `step`, `render`, and the helper functions from `@retrogenie/devkit`.
3. Write a test first in `game.test.ts`. Test the rules you are about to build, such as a movement, a score, or a win condition.
4. Implement the game in `game.ts` until the test passes.
5. Call `verify_cartridge` after every change. Fix each failure it reports before you change anything else. Each failure names a check and a Bug_Class.
6. Call `open_playable_preview` with the slug. It returns the dev server URL with `?cart=<slug>`. Open that URL with `Browser: Open Integrated Browser`. The tool starts the dev server when none is running. If it cannot, run `pnpm devkit` yourself and call the tool again.

After a save you make in the editor yourself, the save hook does not run: it fires only on Kiro's own saves, so check by hand with `pnpm verify:cartridge <slug>`.

Art and sound come from the console library. Call `list_console_assets` to see the sprites, tilesets, and sounds with their names and tags. For a new sprite, use the `sprite-artist` skill in this Power.

## Determinism rules

The console replays a game from the same seed and the same input log, so every frame must give the same state on every device. Follow these rules in `step` and `render`:

- Do not call `Math.random`, or any other random source. Use `rngNext` from the state's seeded generator.
- Do not read `Date`, `performance.now`, or any other clock. Count frames in the state instead.
- Do not use float trig or float `Math` functions such as `Math.sin` or `Math.pow` in game logic. Use `fxSin` and `fxCos`, which are fixed-point, from the console.
- Do not change `state` in place. Return a new state from `step`.
- Keep ordered data in arrays. Do not depend on object key order.
- Keep module-level variables out of `render` and `step`. Hidden state changes the hash.

## Sharing rule

A code cartridge never goes into a `#c=` link, a QR code, or the phone app. Code cartridges stay in the developer workspace. Only recipe cartridges from the genie can be shared.
