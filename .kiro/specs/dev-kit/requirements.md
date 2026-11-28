# Requirements Document

## Introduction

Spec DK (Dev Kit) adds a separate developer tier to RetroGenie (D-115). Developers, working with Kiro, write TypeScript **code cartridges** that implement `Simulation<S>` from `@retrogenie/console`. Code cartridges are therefore not limited to the Arcade engine. A Kiro Power and the `retrogenie-mcp` server give Kiro the tools to scaffold, verify, preview, and polish them. Developers play the result live in Kiro IDE's integrated browser.

The spec covers seven phases:
- **A. `packages/devkit`**: helpers for code cartridges (dialogue box, sprites from pixel grids, asset-library loader, scripted input, frozen-state step wrapper).
- **B. Generic host** in `apps/web`: one host for every `Simulation<S>`, including the Arcade games.
- **C. `cartridges/` workspace**: a `hello-ghost` starter, a dev-only `?cart=<slug>` route with hot reload, and determinism lint coverage.
- **D. `tools/retrogenie-mcp`**: the stdio MCP server with Dev Kit tools and recipe tools, a save hook, and a headless Kiro CLI run.
- **E. The Power** in `powers/retrogenie-dev-kit/` (Agent Plugins format, D-116).
- **F. Proof**: showcase cartridges built only through the installed Power.
- **G. Optional polish**: rewind, palette dots, standalone HTML export.

**Assumptions (not requirements).**
- The kids' phone app, its genie, `console-spec.md`, and `ai-edit-rules.md` do not change. The two steering files are part of the genie prompt and never mention the Dev Kit.
- `packages/console` is frozen (spec CR is closed). No change to its source, its exports, or its tests.
- `Simulation<S>` has no init function. The starting state comes from outside the simulation, so a code cartridge exports its own `initial` state factory next to its `Simulation`. The design fixes the exact module shape.
- Layout and dependency rules are already in `tech-conventions.md`: `devkit` depends on `console` only; `cartridges/` depends on `console` and `devkit`; no package imports from `cartridges/`.
- The PWA shell is already built and is out of scope.
- New dependencies need human approval. `zod`, pinned to the exact version `packages/schema` uses, is approved for `tools/retrogenie-mcp` (D-117). The other open choices (MCP SDK or hand-written JSON-RPC, `tsx`, PNG encoding, showcase games) are listed in `design.md` as open decisions. Requirements below name behavior, not those choices.
- Limits and vocabulary are named, not copied (`spec-conventions.md`). This spec adds no engine, trigger, action, condition, entity kind, ability, or limit, and changes no Recipe schema field.

## Glossary

- **Simulation**: the `Simulation<S>` interface from `@retrogenie/console`: `step`, `render`, `hash`.
- **Code_Cartridge**: a TypeScript module in `cartridges/<slug>/` that exports a Simulation and an `initial` state factory. It is developer-only.
- **Recipe_Cartridge**: a JSON cartridge validated by `packages/schema` and encoded by `packages/cartridge`. Only these travel in `#c=` links and QR codes.
- **Devkit**: the package `packages/devkit` (`@retrogenie/devkit`).
- **Sim_Host**: the generic host in `apps/web`, `createSimHost(sim, initial)`, that runs any Simulation.
- **Game_Host**: today's `createGameHost(recipe, seed)` in `apps/web/src/game-host.ts`.
- **Cart_Route**: the `?cart=<slug>` route that loads a Code_Cartridge. It exists only in the Vite dev server.
- **Frozen_Step**: the Devkit wrapper that detects any write to the incoming state during `step`. It is a detection guard. The design picks the method, because `Object.freeze` alone throws on a non-empty typed array and cannot name the write.
- **Input_Log**: an array with one 8-button bitmask per frame.
- **MCP_Server**: `tools/retrogenie-mcp`, a stdio MCP server.
- **Verify_Core**: the one verification function, run isolated from the caller. The Verify_CLI, the Verify_Tool, the hook, the headless run, and the repo health test all call it.
- **Verify_CLI**: the command-line entry point of the Verify_Core.
- **Verify_Tool**: the MCP tool `verify_cartridge`, a thin wrapper over the Verify_Core.
- **Preview_Tool**: the MCP tool `render_preview`.
- **Power**: the Kiro Power in `powers/retrogenie-dev-kit/`.
- **Showcase_Cartridge**: a Code_Cartridge built for phase F.
- **Bug_Class**: the kind of defect a failure names: state mutation, `Math.random` (any random source), wall-clock read, unstable render, a banned float `Math` function (`float_math`), or a nondeterminism whose source is unknown (`nondeterminism_unknown`, for example hidden module state that changes the hash). The last two were added by the design so that every failure of the contract and lint checks has a named class.

## Requirements

### Requirement 1: Developer tier isolation
**User Story:** As the product owner, I want the Dev Kit to stay out of the kids' app, so that the consumer genie never writes or runs code.

#### Acceptance Criteria
1. THE production build of `apps/web` SHALL contain no Code_Cartridge code, no Cart_Route code, and no import of `cartridges/`. **(must hold for the whole build output; becomes a correctness check)**
2. A test SHALL build `apps/web` for production and fail WHEN the output contains any Code_Cartridge module, any `cartridges/` path, or the Cart_Route loader.
3. THE share encoder, the `#c=` link, and the QR code SHALL accept only Recipe_Cartridges that pass `validateRecipe`. THE SYSTEM SHALL provide no path that puts a Code_Cartridge into a `#c=` link or QR code.
4. THE files `.kiro/steering/console-spec.md` and `.kiro/steering/ai-edit-rules.md` SHALL NOT mention the Dev Kit, code cartridges, or the MCP_Server. A test SHALL check this.
5. THE genie pipeline in `packages/genie` and the genie route in `apps/api` SHALL NOT import `devkit`, `cartridges/`, or the MCP_Server.
6. THE SYSTEM SHALL NOT change any file in `packages/console`.
7. THE SYSTEM SHALL NOT add a dependency from `packages/console`, `packages/schema`, `packages/engines`, or `packages/cartridge` onto `devkit` or `cartridges/`. A test SHALL check the import graph against the dependency rules in `tech-conventions.md`.

### Requirement 2: Devkit package and frozen-state step
**User Story:** As a developer, I want a mutation of game state to fail loudly, so that I find hidden-state bugs even when my `hash` function misses a field.

#### Acceptance Criteria
1. THE Devkit SHALL be a new package `packages/devkit` that depends on `@retrogenie/console` only.
2. THE Devkit SHALL export a Frozen_Step wrapper that takes a Simulation and returns a Simulation that detects writes to the incoming state during `step`. THE requirement is detection, not a freezing technique: the design picks the method (for example freezing plain objects and arrays, plus a before and after snapshot compare for typed arrays, `Map`, and `Set`).
3. WHEN a wrapped `step` writes to the incoming state at any depth, including a typed array (for example the arcade `flags: Uint8Array`), a `Map`, or a `Set`, THE Frozen_Step SHALL report an error that names the path of the changed value, whether or not the game's `hash` covers that value. **(must hold for all states and all mutation sites)**
4. WHEN a wrapped `step` does not write to its incoming state, THE Frozen_Step SHALL return the same next state and the same `hash` as the unwrapped Simulation for the same input.
5. THE Frozen_Step SHALL NOT change the value of the state that the caller passed in. Any freezing it applies SHALL NOT break a later `step` call by the caller on a state that the wrapped `step` returned.
6. THE Devkit SHALL contain no DOM access, no wall-clock reads, and no `Math.random`, and every function it exports for use in simulation code SHALL be a pure function. `packages/devkit/src/**` SHALL be under the determinism lint override of Requirement 5.8.

### Requirement 3: Devkit authoring helpers
**User Story:** As a developer, I want ready helpers for sprites, dialogue, assets, and scripted input, so that I can write a game without rebuilding basics.

#### Acceptance Criteria
1. THE Devkit SHALL provide a sprite helper that turns a pixel grid (rows of shade indices 0 to 3) into a tile that the console tile format accepts.
2. IF a pixel grid is not 8 rows of 8 shade indices in the allowed range, THEN THE sprite helper SHALL reject it with an error that names the row and column of the first bad value.
3. THE Devkit SHALL provide a window and dialogue box helper that draws a bordered box and wrapped text into a framebuffer using the built-in font, and SHALL clip to the screen size in `console-spec.md`.
4. WHEN dialogue text is longer than the box can show, THE dialogue helper SHALL page the text deterministically from a state value, with no wall-clock input.
5. THE Devkit SHALL provide an asset-library loader that takes library JSON (the format of `assets/library/`) that the cartridge already imported with a static JSON import, and returns tagged sprites, tilesets, and sounds in console formats. THE loader SHALL be a pure function with no file system access, so it works in the browser and in Node.
6. IF an asset name or tag is not in the library JSON that was passed in, THEN THE loader SHALL return an error that lists the closest known names.
7. THE Devkit SHALL provide a scripted input harness that builds an Input_Log from a readable script (for example "hold right 30 frames, press A") and runs a Simulation over it with `runFrames`.
8. THE scripted input harness SHALL give the same states and hashes on every run for the same script, seed, and initial state.

### Requirement 4: Generic simulation host
**User Story:** As a developer, I want one host that runs any Simulation, so that code cartridges and Arcade games share the same frame loop.

#### Acceptance Criteria
1. THE Sim_Host SHALL be a function `createSimHost(sim, initial)` in `apps/web` that runs any `Simulation<S>` with a fixed 60 Hz timestep and keeps the interface of today's Game_Host: `framebuffer`, `state`, `advance(elapsedMs, sampleInput, onAudio)`, and `render`. THE Sim_Host SHALL add only what the Cart_Route needs, and the design names each addition.
2. THE Sim_Host SHALL take its starting state from `initial` and SHALL NOT assume any Recipe type.
3. WHEN the Sim_Host runs an Arcade game, THE Sim_Host SHALL use the `engines.simulation` export with `createGame(recipe, seed)` as the initial state, and the Game_Host SHALL become a thin layer over the Sim_Host.
4. FOR ANY valid Recipe, seed, and Input_Log, THE Sim_Host running `engines.simulation` from `createGame(recipe, seed)` SHALL give the same per-frame hashes as an independent reference: `runFrames(engines.simulation, createGame(recipe, seed), log, ...)` from `@retrogenie/console`, or an equivalent independent loop that the design names. Comparing the Sim_Host with the Game_Host is not enough, because the Game_Host becomes a thin layer over the Sim_Host. **(must hold for all recipes and input logs; becomes a correctness property)**
5. THE Sim_Host SHALL read no wall-clock time inside simulation code, and SHALL sample input once per frame as 8 button bits.
6. IF a Simulation's `step` or `render` throws on the Cart_Route, THEN THE Cart_Route SHALL stop stepping, keep the last good frame on screen, and show the error. THE Cart_Route SHALL NOT crash the page. This behavior applies to the `?cart=` dev route only.
7. THE phone app's Arcade path SHALL see no behavior change: it keeps its current error behavior, frame timing, input sampling, and audio delivery.
8. THE existing `apps/web` test suite SHALL pass unchanged except for tests that import the Game_Host internals, and any test changed for that reason SHALL keep its original assertions.

### Requirement 5: Cartridges workspace and dev-only route
**User Story:** As a developer, I want my cartridge to appear in the integrated browser and reload when I save, so that I can see changes at once.

#### Acceptance Criteria
1. THE SYSTEM SHALL provide a `cartridges/` workspace with one folder per game, and a starter `cartridges/hello-ghost/` that implements Simulation and exports `initial`.
2. THE `hello-ghost` cartridge SHALL pass the Verify_Core, use the Devkit helpers, and use only the 8 buttons for input.
3. WHEN the Vite dev server is running and the URL has `?cart=<slug>`, THE Cart_Route SHALL load `cartridges/<slug>/` through `import.meta.glob` and run it on the Sim_Host.
4. WHEN a file in `cartridges/<slug>/` is saved, THE Cart_Route SHALL reload the cartridge without a full page refresh where the dev server allows it, and SHALL restart from `initial`.
5. IF `<slug>` does not match a folder in `cartridges/` or does not export a valid Simulation and `initial`, THEN THE Cart_Route SHALL show a short error screen that names the slug and the missing export, and SHALL NOT crash.
6. IF the page runs from a production build, THEN THE `?cart=` parameter SHALL be ignored and the app SHALL behave as without it. (See Requirement 1.)
7. THE Cart_Route SHALL run only on `localhost` dev servers and SHALL NOT be reachable from the service worker cache or the PWA manifest.
8. THE determinism lint override in `biome.json` SHALL include `cartridges/**` and `packages/devkit/src/**`. THE override applies both the `biome-plugins/determinism.grit` plugin (the `Math.*` bans and the `**` operator) and the `noRestrictedGlobals` denied globals (`Date`, `performance`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `crypto`), so both kinds of ban fail Biome there.
9. A test SHALL show that Biome reports a violation for each kind of banned call placed in a fixture: at least one `Math.*` call and the `**` operator (from the grit plugin), and one denied global for each name in the override.

### Requirement 6: MCP server and recipe tools
**User Story:** As a developer using Kiro, I want tools that check and run recipes headless, so that Kiro can test games without a browser.

#### Acceptance Criteria
1. THE MCP_Server SHALL be `tools/retrogenie-mcp`, a TypeScript stdio MCP server that calls the same package code as the app (`console`, `schema`, `engines`, `cartridge`, `genie`, `devkit`). THE MCP_Server SHALL NOT contain a parallel test-only implementation.
2. THE MCP_Server SHALL list every tool with a name, a description, and an input schema generated from Zod (D-03). THE `zod` dependency of `tools/retrogenie-mcp` SHALL be pinned to the exact version that `packages/schema` uses (D-117).
3. THE MCP_Server SHALL provide `validate_cartridge`, which takes a recipe or a cartridge share text and returns the validation result with the error paths from `packages/schema`.
4. THE MCP_Server SHALL provide `boot_cartridge`, which boots a recipe headless for a given number of frames and seed under a given Input_Log, and returns the final hash, the state summary, and any thrown error.
5. THE MCP_Server SHALL provide `render_frame`, which renders one frame of a recipe at a given frame number and returns it as PNG and ASCII.
6. IF a tool input fails its schema, THEN THE MCP_Server SHALL return a structured tool error that names the bad field, and SHALL keep running.
7. IF a tool throws unexpectedly, THEN THE MCP_Server SHALL return a tool error with the message, SHALL log it to stderr, and SHALL keep running.
8. THE MCP_Server SHALL write only JSON-RPC to stdout and all logs to stderr.
9. THE MCP_Server SHALL accept cartridge slugs only as names that match a folder in `cartridges/`, and SHALL reject any slug that contains a path separator or `..`. **(must hold for all slug strings)**
10. THE MCP_Server SHALL be registered in `.kiro/settings/mcp.json` next to the existing `sprite-smith` entry.

### Requirement 7: Dev Kit tools: scaffold, list assets, open preview
**User Story:** As a developer, I want Kiro to create a cartridge from a template and show it to me, so that I can start in one step.

#### Acceptance Criteria
1. THE MCP_Server SHALL provide `scaffold_cartridge`, which takes a slug and creates `cartridges/<slug>/` from the `hello-ghost` starter.
2. IF the slug is not kebab-case, is longer than the id length limit, or already exists, THEN `scaffold_cartridge` SHALL create nothing and SHALL return an error that says why.
3. THE MCP_Server SHALL provide `list_console_assets`, which returns the sprites, tilesets, and sounds in `assets/library/` with their names and tags, and the console limits by name.
4. THE MCP_Server SHALL provide `open_playable_preview`, which returns the dev server's actual URL with `?cart=<slug>` and the instruction to open it with `Browser: Open Integrated Browser`. THE tool SHALL find the actual URL by a method the design names, and SHALL NOT hard-code a port. Vite moves to another port when the default 5173 is busy, so 5173 is only the default.
5. IF the dev server is not found, THEN `open_playable_preview` SHALL return the command that starts it, and SHALL NOT start a background process on its own.

### Requirement 8: verify_cartridge
**User Story:** As a developer, I want one command that tells me whether my cartridge obeys the console contract, so that I trust it before I share a build.

#### Acceptance Criteria
1. THE Verify_Core SHALL take a slug and run, in order: the TypeScript typecheck, the determinism lint, `checkSimulationContract`, a Frozen_Step run, and a run over fast-check random Input_Logs. THE Verify_Tool SHALL return the Verify_Core result without changing it.
2. THE Verify_Core SHALL return one result per check with a pass or fail, and for each failure the check name, the Bug_Class, the frame number, and a one-line fix hint.
3. FOR ANY Code_Cartridge with an injected Bug_Class (state mutation, `Math.random`, a wall-clock read, an unstable render), THE Verify_Core SHALL report a failure that names that Bug_Class. **(must hold for every Bug_Class; becomes a correctness property)**
4. WHEN a mutation hits a value that the cartridge's `hash` does not cover, including a typed array, `Map`, or `Set` value, THE Verify_Core SHALL still report state mutation with the path of the changed value, through the Frozen_Step run.
5. THE design SHALL list the exact injection forms that the DK-P2 generator produces for each Bug_Class (for example direct `Math.random()`, aliased `Math["random"]`, `Date.now()`, `performance.now()`, nested-field mutation, typed-array mutation, and a render that reads a module-level counter), and which check catches each form: the lint, the two-run nondeterminism check, the Frozen_Step run, or the render stability check. IF no check catches a form, THEN THE design SHALL list it as a known gap, and THE tests SHALL NOT silently pass it.
6. THE random Input_Log run SHALL use a fixed seed for its log generator and SHALL report the seed and the shrunk Input_Log of any failure so that the failure can be replayed.
7. WHEN every check passes, THE Verify_Core SHALL return a pass result with the number of frames and logs it ran.
8. IF the cartridge fails to load or does not export a Simulation and `initial`, THEN THE Verify_Core SHALL return a failed load check and SHALL skip the checks that need it.
9. THE Verify_Core SHALL run the checks that execute cartridge code isolated from the caller (a worker thread or a child process; the design chooses), so that a timeout can kill a hung cartridge. A synchronous infinite loop in `step` blocks the event loop, so an in-process timeout cannot stop it.
10. THE Verify_Core SHALL finish a 600-frame check in a time that the design states, and SHALL stop with a timeout failure, after killing the isolated run, rather than hang on a cartridge that never returns. THE MCP_Server and the hook SHALL keep running after such a timeout.

### Requirement 9: render_preview
**User Story:** As a developer, I want Kiro to see what my game draws, so that it can check the art without a browser.

#### Acceptance Criteria
1. THE Preview_Tool SHALL take a slug, a frame number, an optional Input_Log or script, and an optional scale, and SHALL return the frame as a PNG image and as an ASCII picture.
2. FOR ANY framebuffer, THE Preview_Tool's PNG output SHALL decode back to exactly the pixels that `toRgba` of that framebuffer gives, at scale 1. **(must hold for all framebuffers; becomes a correctness property)**
3. THE ASCII picture SHALL use one fixed character per shade, and SHALL be 160 columns of the console screen width at scale 1 or a documented downsample.
4. WHEN a scale above 1 is given, THE Preview_Tool SHALL repeat each pixel as a square block and SHALL NOT filter or blend.
5. THE Preview_Tool SHALL render by running the Simulation headless from `initial` over the Input_Log, and SHALL NOT use a browser or canvas.
6. IF the frame number is negative, not an integer, or above a documented maximum, THEN THE Preview_Tool SHALL return a tool error and render nothing.
7. THE Preview_Tool SHALL return the same bytes for the same slug, frame, and Input_Log on every run.

### Requirement 10: Hook and headless run
**User Story:** As a developer, I want my cartridge checked every time I save, so that I catch a broken cartridge at once.

#### Acceptance Criteria
1. THE SYSTEM SHALL provide a Verify_CLI, a command-line entry point of the Verify_Core, and a Kiro hook in `.kiro/hooks/` that runs the Verify_CLI WHEN a file under `cartridges/**` is saved. Kiro hooks run shell commands or agent prompts and cannot call an MCP tool, so the hook SHALL NOT depend on the MCP_Server. THE Verify_CLI, the Verify_Tool, the hook, the headless run, and the repo health test (Requirement 12.7) SHALL all call the one Verify_Core.
2. THE hook SHALL report which cartridge it checked and the result, and SHALL NOT edit any file.
3. WHEN a file outside `cartridges/` is saved, THE hook SHALL NOT run.
4. THE SYSTEM SHALL record one headless Kiro CLI run of verify against `hello-ghost`, with the command and its result, in `docs/kiro/`.
5. IF the hook or the headless run cannot start the MCP_Server, THEN THE failure SHALL be logged in `docs/kiro/BUILD_LOG.md` with its cause, and SHALL NOT be hidden.

### Requirement 11: The Power
**User Story:** As a developer, I want to install one Power that teaches Kiro how to build and polish a RetroGenie game, so that I do not write prompts from scratch.

#### Acceptance Criteria
1. THE Power SHALL live in `powers/retrogenie-dev-kit/` in the Agent Plugins format (D-116) with a `plugin.json` that has a name, a description, and activation keywords, a `skills/` folder, and an `mcp.json` for the MCP_Server.
2. THE Power SHALL include the skill `skills/create-game` and the skill `skills/playtest-and-polish`.
3. THE skill `create-game` SHALL tell Kiro to scaffold, write tests-first where possible, call the Verify_Tool after each change, and open the preview.
4. THE skill `playtest-and-polish` SHALL tell Kiro to use the Preview_Tool and scripted input to check the game, and to fix each reported Bug_Class before it adds features.
5. THE Power SHALL reuse the existing `.kiro/skills/sprite-artist` skill. THE design SHALL verify how Kiro installs a Power from a local path (copy or reference). IF install copies the folder, THEN a bundled copy of the sprite-artist skill inside the Power is approved by the human, and a sync test SHALL fail WHEN the bundled copy differs from `.kiro/skills/sprite-artist`, so the copies cannot drift.
6. THE Power SHALL state the determinism rules of `tech-conventions.md` and the rule that Code_Cartridges never go into a `#c=` link or QR code.
7. THE Power SHALL NOT contain any secret, absolute user path, or network call. THE design SHALL state how `mcp.json` locates the MCP_Server without an absolute user path, in the way that works from the installed location.
8. A test SHALL check that `plugin.json` parses, names an existing `mcp.json` and existing skill folders, and has at least one activation keyword.
9. THE SYSTEM SHALL record installing the Power from its local path in Kiro and checking that it activates on a keyword, with a screenshot note, in `docs/kiro/BUILD_LOG.md`.

### Requirement 12: Showcase proof
**User Story:** As a hackathon judge, I want to see games that Kiro built only through the Power, so that I can trust the Dev Kit works.

#### Acceptance Criteria
1. THE SYSTEM SHALL contain Showcase_Cartridges in `cartridges/`, built in a fresh Kiro session with only the installed Power and its MCP_Server. The number and the games are an open decision in `design.md`.
2. EACH Showcase_Cartridge SHALL pass the Verify_Core with no failed check.
3. EACH Showcase_Cartridge SHALL use at least one game mechanic that the Arcade engine cannot express, named in its `README.md`.
4. EACH fix loop (a failed verify, the change, and the next result) SHALL be logged in `docs/kiro/BUILD_LOG.md` with the check name and the Bug_Class.
5. A human SHALL play each Showcase_Cartridge in the integrated browser, and a screenshot note SHALL be recorded in the log. This is a human-only step: the matching task in `tasks.md` carries the `[HUMAN]` tag, so batch runs skip it.
6. THE Showcase_Cartridges SHALL use original names, art, and sound in the style of `art-style.md`, with no Nintendo names, characters, or lookalikes.
7. A health test SHALL run the Verify_Core for every folder in `cartridges/` in the repo test run (vitest). The repo has no CI.

### Requirement 13: Optional polish
**User Story:** As a developer, I want rewind, a palette view, and a way to share a game file, so that I can debug and show my work.

#### Acceptance Criteria
1. WHERE rewind is built, THE Cart_Route SHALL keep a bounded ring of past states and a key to step back, and SHALL replay forward to the same hashes.
2. WHERE palette dots are built, THE Cart_Route SHALL show the four shade indices of the current framebuffer as labeled colored dots in a dev-only overlay.
3. WHERE the standalone HTML export is built, THE export SHALL produce one self-contained HTML file that runs a Code_Cartridge offline, and SHALL be a file that the developer saves, never a link or QR code.
4. THE polish features SHALL NOT appear in the production build. (See Requirement 1.)

### Requirement 14: Quality gates and logging
**User Story:** As the product owner, I want every task checked the same strict way, so that quality does not slip.

#### Acceptance Criteria
1. EACH task in this spec SHALL have its tests written first, and SHALL end with vitest, `tsc`, and Biome green in the packages it touches.
2. EVERY correctness property of this spec SHALL have an ID `DK-P<n>` and a test whose name starts with that ID.
3. THE phases SHALL follow the model tiers in `model-routing.md`: Sonnet 5.5 writes the tests, Haiku 5.5 implements, and Sonnet 5.5 implements anything in the `apps/web` frame loop.
4. EVERY phase SHALL end with a two-model review and a credits-spent line in `docs/kiro/BUILD_LOG.md` (D-114).
5. WHEN the spec changes the shape in `docs/architecture.md`, THE same change SHALL update it, with a note on why.
6. ANY deferred task SHALL have a row in `docs/deferred.md`.

## Properties flagged for the design

| ID | Statement | Requirements |
|---|---|---|
| DK-P1 | For any valid Recipe, seed, and Input_Log, the Sim_Host gives the same per-frame hashes as an independent `runFrames` reference | 4.3, 4.4 |
| DK-P2 | For every injection form of every Bug_Class in a Code_Cartridge, the Verify_Core reports a failure that names that Bug_Class, or the form is a listed known gap | 2.3, 8.3, 8.4, 8.5 |
| DK-P3 | For any framebuffer, the Preview_Tool PNG decodes to exactly the `toRgba` pixels | 9.2 |

Other "must hold for all inputs" items (R1.1, R6.9) are covered by a build test and example tests. Add further properties in the design only if they pay for themselves (credit plan).

## Out of scope

- Any change to the kids' phone app, its genie, `console-spec.md`, `ai-edit-rules.md`, or `packages/console`.
- Code Cartridges in a `#c=` link, QR code, the cartridge KV store, the gallery, or the production build.
- Letting the in-app genie write or run code.
- The PWA shell (manifest, service worker, icons). It is already built.
- A hosted or public gallery of Code_Cartridges, accounts, or publishing.
- Sandboxing untrusted Code_Cartridges. They are the developer's own code and run only on the developer's machine.
- New console limits, engines, triggers, actions, or schema fields.
- A CI service. The repo has none, and the health tests run in the local vitest run.
- Camera-to-sprite UI (D-89) and Link Cable (D-73).
- Audio authoring tools beyond the asset-library loader.
- Windows-specific behavior of the hook and MCP server.
