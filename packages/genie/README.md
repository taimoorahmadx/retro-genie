# packages/genie

The AI edit pipeline core: builds the genie prompt from `console-spec.md` and `ai-edit-rules.md`, parses and validates the model's edit operations, applies them atomically, handles refusals, and matches offline preset wishes. The network call itself lives in `apps/api`.

- **Owning spec:** `ai-edit-pipeline` (AI).
- **Depends on:** `schema`, `cartridge`.
- **Open decisions:** LLM provider D-07, edit op format D-15.
- **Status:** not started. No code until the owning spec's tasks say so.
