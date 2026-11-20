# packages/cartridge

The cartridge format: encode and decode, versioning and migration, compression, size limits, and remix lineage. Every cartridge from a share link is untrusted input and must pass schema validation.

- **Owning spec:** `cartridge-format` (CF).
- **Depends on:** `schema` and `fflate`.
- **Open decisions:** size cap D-12.
- **Status:** scaffold. Types and constants only; the codec comes in later tasks.
