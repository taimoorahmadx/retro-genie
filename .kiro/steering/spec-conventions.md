---
inclusion: fileMatch
fileMatchPattern: ".kiro/specs/**/*.md"
---

# Spec Conventions

## Spec map
Build in this order. A spec starts only when the specs it depends on have approved designs.

| # | Spec folder | Code | Owns | Depends on |
|---|---|---|---|---|
| 1 | `console-runtime` | CR | `packages/console` | none |
| 2 | `game-schema-and-template-system` | GS | `packages/schema`, `packages/engines` (one Arcade engine, D-72), `templates/` (seed recipes) | CR |
| 3 | `cartridge-format` | CF | `packages/cartridge`, cartridge routes in `apps/api` | GS |
| 4 | `ai-edit-pipeline` | AI | `packages/genie`, genie route in `apps/api` | GS, CF |
| 5 | `camera-to-sprite` | CS | `packages/camera`, capture UI in `apps/web` | CR |
| 6 | `link-cable` | LC | `packages/link`, relay in `apps/api` | GS (battle engine), **deferred (D-73)** |
| 7 | `studio-ui-and-haunted-skin` | UI | `apps/web` | all of the above |
| 8 | `arcade-shelf` | AS | `templates/shelf`, `templates/patterns`, `assets/library`, pattern selection in `packages/genie` | GS, CF, AI |
| 9 | `dev-kit` | DK | `packages/devkit`, `cartridges/`, `tools/retrogenie-mcp`, `powers/`, the dev-only cartridge route and generic host in `apps/web` (D-115) | CR, GS |
| 10 | `star-blaster` | SB | `packages/schema`, `packages/engines`, `templates/shelf` (the optional player field `aim` and the seventh shelf game `star-blaster`, D-126) | GS, AS |

The PWA shell (manifest, service worker, on-screen controls, portrait layout) is needed in week 1. Whether it is its own small spec or the first slice of spec 7 is open (D-17).

## requirements.md
- User stories with acceptance criteria in EARS form (WHEN / IF / WHILE / WHERE ... THE SYSTEM SHALL ...).
- Refer to console limits and vocabulary by name ("the per-line sprite limit in console-spec.md"). Do not copy the numbers; copies drift.
- Flag every requirement that must hold for all inputs. Those become correctness properties in the design.
- End with an explicit **Out of scope** list.

## design.md
- Data types reference `packages/schema`. Module boundaries follow the dependency rules in `tech-conventions.md`.
- Designs follow `docs/architecture.md`. If a spec needs a different shape, update the architecture doc and its README diagram copies in the same change, and say why.
- Cover error handling: what is rejected, what the user sees, what stays unchanged.
- Include a **Correctness Properties** section. Each property has:
  - an ID: `<CODE>-P<n>`, for example `CF-P1`;
  - a one-line universal statement, for example "for any valid cartridge c, decode(encode(c)) equals c";
  - the requirement IDs it validates;
  - the generator (fast-check arbitrary) it needs.
- List any open decision from `docs/decisions.md` the design depends on, with the option it assumes.

## tasks.md
- Small, ordered tasks, each verifiable on its own (a test passes, a command succeeds, a screen renders).
- Each correctness property gets its own task to write its property test, named with the property ID.
- Write tests alongside or before the code they cover.
- If the spec changes a limit or the vocabulary, the last task updates `console-spec.md`, `ai-edit-rules.md`, and the schema together.

- Credit plan: a new spec is written lean. Tag tasks that the demo does not need `[DEFERRED]` with an optional checkbox (`- [ ]*`) when writing `tasks.md`, and record them in `docs/deferred.md`. Do not delete them.
## Change control
- A new engine, trigger, action, condition, entity kind, ability, or limit starts as a change to the owning spec. Never add one ad hoc in code.
- Once the Spec Reviewer custom agent exists, run it on every new or changed spec before implementation.
