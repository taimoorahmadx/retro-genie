# packages/cartridge

The cartridge format: encode and decode, versioning and migration, compression, size limits, and remix lineage. Every cartridge from a share link is untrusted input and must pass schema validation.

- **Owning spec:** `cartridge-format` (CF).
- **Depends on:** `schema` and `fflate`.
- **Decisions:** size cap D-12, fragment link D-91, QR cap D-90.
- **Status:** implemented (spec CF). Canonical JSON, ids, the envelope and raw deflate, `encodeCartridge`, `decodeCartridge`, share text, fragment links, and `cartridgeSizeFns`. CF-P1 and CF-P2 are live property tests. The share, shelf, and preview screens are in `apps/web`.
