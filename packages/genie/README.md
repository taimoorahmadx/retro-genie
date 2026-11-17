# packages/genie
The AI edit pipeline core: builds the genie prompt from `console-spec.md` and `ai-edit-rules.md`, parses and validates the model's edit operations, applies them atomically, handles refusals, and matches offline preset wishes. The network call itself lives in `apps/api`.
- **Owning spec:** `ai-edit-pipeline` (AI).
- **Depends on:** `schema` (`@retrogenie/schema`) and `zod` (pinned to 4.6.7, same as `schema`).
- **Open decisions:** LLM provider D-07, edit op format D-15.
- **Status:** task 1.1 scaffold. Reply envelope (`GenieResponse`, `GenieRequest`, `GenieHttpResponse`), shared types, and error codes. No pipeline logic yet.
- **Not yet here:** `replyJsonSchema` (task 1.4). `GenieDeps.library` (the `AssetLibrary` type) is also added in task 1.4, when `asset-library.ts` exists.
- **Uses the schema types `EditOp` and `ValidRecipe`.** `EditOp` is exported type-only from `schema` by change request CR-1 (approved). `Recipe` is exported the same way for later tasks.
