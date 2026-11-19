# packages/camera
Pure image functions for the camera feature: `photoToSprite` crops, grays, stretches contrast, downscales, and Atkinson-dithers a photo into four-shade sprite tiles, and `spriteToEditOps` builds the edit operations that put those tiles into an art slot. Camera capture itself lives in `apps/web`.
- **Pure:** no DOM and no side effects. Imports only `@retrogenie/console` (tile and palette formats, the `Result` type).
- **Owning spec:** `camera-to-sprite` (CS). Art rules are in `.kiro/steering/art-style.md`.
- **Status:** scaffold only (types and error codes). The pipeline lands in tasks 1.2 to 1.4. Planned home of the spec vs vibe coding experiment (`docs/kiro/experiments/spec-vs-vibe.md`).
