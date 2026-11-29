---
name: playtest-and-polish
description: Playtest a RetroGenie code cartridge with render_preview and scripted input, fix each reported bug class, then polish the title, win and lose screens, text, and audio. Use when a code cartridge runs but needs checking, fixing, or finishing.
---

# Playtest and polish a code cartridge

Use this skill after `create-game` has produced a cartridge that runs. Find and fix the bugs first. Add features after that.

## Playtest

1. Call `render_preview` for the slug at the frames that matter, such as the start, the first collision, and the win screen. Pass a `script` of button presses so the preview reaches those frames. The preview returns the drawn frame as an image, so you can check the art without a browser.
2. Call `verify_cartridge` for the slug. It reports each failure with its check name, its Bug_Class, the frame number, and a fix hint.
3. Fix each failing Bug_Class before you add a feature. The classes are:
   - `state_mutation`: `step` changed a value in place. Return a new state instead.
   - `random`: a random source was used. Use the seeded `rngNext`.
   - `wall_clock`: a clock was read. Count frames in the state.
   - `unstable_render`: `render` gives a different picture for the same state. Remove hidden module state from `render`.
   - `float_math`: a float `Math` function was used. Use `fxSin` or `fxCos`, or fixed-point integers.
   - `nondeterminism_unknown`: the hash changes and no check names the cause. Look for hidden module state and for values the hash does not cover.
4. Run `verify_cartridge` again after every change, until every check passes.

## Determinism rules

The same seed and input log must give the same state on every frame and every device. Do not use `Math.random`, `Date`, or float trig in `step` or `render`. Use `rngNext`, frame counts, and fixed-point values such as `fxSin` and `fxCos`. Do not mutate `state`. Keep ordered data in arrays.

## Polish checklist

Work through these once the cartridge passes verification:

- Title screen: the game name and a line that says how to start.
- Win and lose states: each one shows a clear message and a way to start again.
- Text: short lines that fit the 20-character width, and no text that is cut off.
- Audio: a sound for the main actions, a sound for win and lose, and no sound that plays forever.

After each polish change, run `verify_cartridge` again. After a save you make in the editor yourself, the save hook does not run: it fires only on Kiro's own saves, so check by hand with `pnpm verify:cartridge <slug>`.

## Sharing rule

A code cartridge never goes into a `#c=` link, a QR code, or the phone app.
