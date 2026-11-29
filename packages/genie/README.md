# packages/genie
The genie's brain, with no network code. It turns a wish into edit operations on a recipe. The model call itself lives in `apps/api`.

- **Owning specs:** `ai-edit-pipeline` (AI) and `arcade-shelf` (AS).
- **Depends on:** `schema` and `zod` (pinned to 4.6.7, the same as `schema`).
- **Status:** shipped. `docs/architecture.md`, section 9, describes the whole flow.

## The wish pipeline (D-111)
`runWish` runs when a Gemini key is set. The model only fills a form, and code does the rest.
1. **Director** (`director.ts`, `director-prompt.ts`): the `DirectorForm` has an intent (`new_game`, `edit`, `refuse`), an archetype (9), a setting (12), a pace, extras, and free-text nouns. `sanitizeForm` and a noun blocklist check it.
2. **Art** (`resolve-art.ts`, `sprite-index.ts`, `tags.ts`): nouns resolve to library sprites by name and tag, then by embedding similarity.
3. **Genre functions** (`genres/`): nine tuned builders (catcher, shooter, platformer, runner, flapper, maze chase, key hunt, dodger, race) make a full recipe. `reskin.ts` and `retheme.ts` change art and setting on a recipe that exists.
4. **Say line** (`say-line.ts`): written in code from the form, so it matches the game.
5. **Carrier:** the recipe leaves as one `compose` op. The play check lives in `apps/api`.

`runGenie` is the older pipeline: three power levels (edit, switch to the closest shelf game, compose from patterns), a reply check (`check-reply.ts`), a repair step, bounded retries, and refusals. It runs when the Director is not available.

## Other parts
- `preset-matcher.ts`: the six offline preset wishes (haunted forest, double jump, low gravity, faster enemies, more coins, spooky palette).
- `pattern-catalog.ts`, `pattern-select.ts`, `shelf-games.ts`: the 11 patterns and six shelf games the genie knows, and the whole-word tag match that picks them.
- `asset-library.ts`, `library-build.ts`: the sprite and tile library built from `assets/library/`.
- `prompt-compiler.ts`, `assemble.ts`: the system prompt, built from `console-spec.md` and `ai-edit-rules.md`.
- `genie-response.ts`, `genie-lines.ts`: the request and reply envelopes and the fixed lines.

## Generated files
`scripts/build-generated.ts` writes `generated/asset-library.json` and `generated/system-prompt.ts`. `src/sprite-index.json` holds precomputed sprite embeddings from `tools/embed-library`. The build fails if an unresolved `(proposed)` marker is left in the two steering files.

## Commands
- `pnpm --filter @retrogenie/genie test` and `pnpm --filter @retrogenie/genie typecheck`. The property test `AI-P1` is `run-genie.prop.test.ts`.
