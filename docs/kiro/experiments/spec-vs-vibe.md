# Experiment: Spec-Driven vs Vibe Coding

Answers judge question Q4 with data instead of opinion.

## Question
For features of similar size, how do spec-driven development and vibe coding compare in time, bugs, and rework?

## Setup (proposed)
Two comparable features from the same area, so the difficulty is similar:
- **Vibe:** ordered (Bayer) dithering in `packages/camera`.
- **Spec:** error-diffusion dithering (Floyd–Steinberg and Atkinson) in `packages/camera`, through the `camera-to-sprite` spec.

Change the pair if a better match comes up. Record the final pair here before starting.

## Rules
- Same model and same Kiro surface for both, if possible.
- Start the clock at the first prompt and stop it when the feature is merged with passing tests.
- Run the same property test on both at the end (CS: output contains only indices 0–3 at the target size) and count what it finds.
- Count rework honestly: every time we had to go back and change something already "done".

## Results
| Metric | Vibe | Spec |
|---|---|---|
| Feature | Bayer 4x4 ordered dithering (`bayerPhotoToSprite`) | Atkinson dithering with `photoToSprite` and `spriteToEditOps`, through the `camera-to-sprite` spec |
| Wall-clock time (min) | 3 | 45 |
| Prompts sent | 1 | 8 |
| Bugs found after "done" | 0 | 0 |
| Rework rounds | 0 | 2 (both in test-helper proxy and prototype edge cases, 0 in pipeline code) |
| Bugs caught by the shared property test | 0 | 0 |
| Lines changed | 202 (199 insertions, 3 deletions, 4 files) | 3,994 insertions, 7 deletions, 19 files |
| How it felt | Fast and effortless because the spec foundation, pipeline abstractions, and property tests were already in place. | Methodical and high-confidence. The invariant harness caught tricky proxy generation edge cases before any code merged. |

## Conclusion
Spec-first established rock-solid boundaries, types, and invariants; vibe-coding on top of that foundation was fast, cheap, and safe.

Caveat: the Vibe run built on the Spec run's pipeline, validation, and shared test helpers, so the two times are not an independent comparison. The Vibe run also edited `photo-to-sprite.ts` (a small refactor to share the pipeline), and Biome needed one `--write` pass for import order.
