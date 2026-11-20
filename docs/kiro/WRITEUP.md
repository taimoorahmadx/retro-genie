# How We Used Kiro to Build RetroGenie (draft)

A living draft of the Kiro write-up. Each section collects evidence as we go: BUILD_LOG entry numbers (#NNN), file paths, test names, and screenshots. Turn it into prose at the end.

## Strategy in one paragraph
One console spec and game schema is the source of truth, and every Kiro feature reads from it. Specs reference it, steering keeps it in every conversation, property tests assert it, the in-app genie is prompted with it, the custom MCP server validates and boots cartridges against it, and hooks run those checks automatically. Kiro builds the template library, and our own tools verify every template Kiro makes.

## Feature coverage tracker
| Feature | Planned use | Status | Evidence |
|---|---|---|---|
| Steering | 10 files, all four inclusion modes; two files double as the genie's system prompt; goal ids, label styles, and limits synced to the schema by test | in use | #001, #072 |
| Specs | 7 specs in dependency order, EARS requirements, correctness properties | in use (GS built through task 6.2, its last task; CR drafted, in review; AI requirements and design written) | #005, #054, #072, #078, #079 |
| Vibe coding | one feature built by vibe coding for the spec vs vibe experiment | in use | #001 |
| Hooks | logging now; later: property tests on schema save, asset validation, template boot test, pre-share gate | in use | #001, #003 |
| Custom MCP server | `retrogenie-mcp`: `validate_cartridge`, `boot_cartridge`, `render_frame`, `apply_edit`, `list_vocabulary` | planned | |
| Third-party MCP | one off-the-shelf server (GitHub, docs, or deploy target) | planned | |
| Property-based testing | round-trip, constraint closure, atomicity, boot safety, dither output, determinism, remix lineage | in use (GS-P1 to GS-P6 live; GS-P5 caught a spawn-outside-level bug; CF-P1 round trip and CF-P2 total decode live, neither found a bug) | #071, #104, #105, `docs/kiro/pbt-catches.md` |
| Custom agents | `spec-test-writer` (Opus), `spec-test-writer-simple` (Sonnet), `spec-implementer` (Haiku) and `spec-clarifier` (Sonnet, answers the test writer's spec questions) run spec tasks from the task button; planned: Template Smith, Cartridge Doctor, Sprite Smith, Spec Reviewer | in use (button run untested) | #018, #040 |
| Workflows | design-and-review run for the architecture; later multi-step implement-and-review runs | in use | #003 |
| Kiro IDE | spec and steering work | in use | #001 |
| Agent skills | `architecture-diagram` from `microsoft/github-copilot-modernization`, installed project-scoped; its Mermaid rules shape every diagram in `docs/architecture.md` | in use | #002, #003 |
| Kiro CLI | batch jobs: generate templates, fuzz cartridges, regenerate labels | planned | |
| Headless mode | the same batch jobs unattended, possibly in CI | planned | |
| Kiro Web | try at least once and compare | planned | |
| ACP | use Kiro from an ACP client and compare | planned | |
| Powers | 1–2 that match the stack | planned | |
| Kiro Crew | separate app: game idea in, validated cartridge JSON out (own public repo) | stretch | |

## Q1. Kiro IDE, CLI, Web, Crew: how did they differ?
_What to show:_ the same kind of task in two surfaces, and why we picked each one for its job.
- Notes so far:

## Q2. Custom agents: which ones, in which Kiro app, and how did they change the build?
_What to show:_ Template Smith's validate → boot → fix loop, with real fix counts.
- Notes so far:

## Q3. Agent hooks: which workflows did we automate?
_What to show:_ a hook firing and catching something real.
- Notes so far: logging hooks from day one (#001).

## Q4. Spec-driven development: how were specs structured, and how did it compare to vibe coding?
_What to show:_ the spec map, one property tracing from requirement to test, and the experiment numbers.
- Notes so far:

## Q5. Steering: what strategy made the biggest difference?
_What to show:_ the inclusion-mode layout, the dual-use files (steering + genie prompt), and one case where a steering change fixed repeated Kiro mistakes.
- Notes so far: #001.

## Q6. MCP: what did it make possible?
_What to show:_ Kiro calling `render_frame` and looking at its own output, then fixing a template.
- Notes so far:

## Q7. Property-based testing: what did it catch that unit tests missed?
_What to show:_ entries from `pbt-catches.md` with shrunk counterexamples.
- Notes so far:

## Q8. Powers: which ones, and what did they bring?
_What to show:_ the bundled best practices each Power added and where we used them.
- Notes so far:

## Kiro Crew app (bonus prize)
- Repo URL:
- Features:
