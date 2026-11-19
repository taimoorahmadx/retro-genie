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
| Feature | | Atkinson dithering with `photoToSprite` and `spriteToEditOps`, through the `camera-to-sprite` spec |
| Wall-clock time (min) | | |
| Prompts sent | | |
| Bugs found after "done" | | |
| Rework rounds | | |
| Bugs caught by the shared property test | | 0 |
| Lines changed | | 3,994 insertions, 7 deletions, 19 files |
| How it felt | | |

## Conclusion
_Fill in after both runs._
