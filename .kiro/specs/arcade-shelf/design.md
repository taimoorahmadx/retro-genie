# Design Document: Arcade Shelf (AS)

## Overview

Spec AS replaces the four seed recipes of D-58 and D-72 with three layers of data, and changes only the code that loads, selects, gates, and shares that data. The engine, the Recipe schema, the console vocabulary, and every limit stay as they are.

| Layer | Where | Who sees it | Used by |
|---|---|---|---|
| Arcade Shelf: six Wave 1 Shelf_Games, 5 to 8 levels each | `templates/shelf/<id>.json` | players, after a `ship` verdict | `apps/web` rack, `#seed=` links, the Share_Modal |
| Pattern Recipes: 11 small single-screen recipes, one mechanic each, with Tags | `templates/patterns/<id>.json` plus `templates/patterns/_index.json` | never players | `switch_template` catalog, the `TEMPLATES` block, the level 3 `PATTERNS` block |
| Asset Library: tagged tiles, sprites, tile sets, sound effects, music | `assets/library/**.json` | recipe authors and the genie | `packages/genie/generated/asset-library.json` through the Library_Builder |

The four legacy seed files stay where they are, byte for byte, as frozen test fixtures (D-95). Nothing that the app, the genie route, or the Health_Suite loads reads them any more.

The design follows `docs/architecture.md` sections 5, 8, 10, 11, and 14, with the changes listed in "Architecture document changes" at the end.

### Requirement map

| Requirement | Design component |
|---|---|
| R1, R2, R3 | C1 Shelf games, C10 Health_Suite |
| R4 | C8 Play-test gate |
| R5 | C7 Host catalogs, C9 Seed links and sharing |
| R6 | C9 Seed links and sharing |
| R7 | C2 Pattern Recipes, C10 Health_Suite |
| R8 | C6 Prompt changes, C7 Host catalogs |
| R9 | C3 Tag_Vocabulary, C5 Pattern_Selector |
| R10 | C4 Asset_Library and Library_Builder, records in "Consumer files changed" |

## Decisions

### Existing decisions this design depends on

| ID | Status | Option assumed |
|---|---|---|
| D-07 | open (LLM provider) | Independent: the Pattern_Selector makes no model call. |
| D-13 | proposed (fixed point) | Recipes keep the integer values the schema already uses. |
| D-23 | decided | Packages never import `templates/`. Hosts build the catalog and pass it in. |
| D-27, D-90 | decided | `FRAGMENT_LINK_MAX_CHARS` 8,000 (counts the Share_Text only, D-27) and `QR_MAX_LINK_CHARS` 1,800 (counts the whole link, D-90) apply to `#c=` unchanged. The seed link goes through the same QR check. |
| D-64 | decided | Tiles are 8 rows of 8 shade digits, in recipes and in the library. |
| D-86 | decided | Lean spec, one live property, Haiku implements. |
| D-89 | decided | The camera UI stays hidden; `camera-ops` keeps working on any recipe. |
| D-91 | decided | Links are `<app address>/#c=<Share_Text>`; seed links follow the same shape. |
| D-92 | decided | The CF Shelf stays in `localStorage`; a seed preview saves an ordinary cartridge. |

### Proposed decisions (for human confirmation)

Each row is a reversible default. Task 1.1, the first task, writes them into `docs/decisions.md` with status `proposed`, and the human confirms or changes them. Nothing hard to reverse is built on a row until it is confirmed (tech-conventions).

| ID | Topic | Proposed default | Reversal cost |
|---|---|---|---|
| D-94 | Model | Three layers (Arcade Shelf, Pattern Recipes, Asset Library) replace the four-seed model of D-58 and D-72. Seeds are no longer few-shot examples or `switch_template` targets. | Docs plus the loaders in C7. |
| D-95 | Wave 1 and Shelf_Ids | Wave 1 is the six games of R3.1 with the proposed ids: `haunted-forest`, `crypt-crawler`, `pumpkin-patch`, `ghost-flap`, `graveyard-dash`, `candy-muncher`. Wave 2 (six games) is deferred. The four legacy files `templates/{haunted-forest-runner,crypt-crawler,falling-pumpkins,cat-pizza-race}.json` stay unchanged as frozen fixtures for package unit tests. Moving them to `templates/legacy/` later costs about 20 path edits in test files. | Low. |
| D-96 | Cat Pizza Race | Cut as a game. Its mechanic lives only in the `rival-race` Pattern_Recipe. The legacy file stays as a fixture only. | Low. |
| D-97 | Authoring routing | Sonnet 5.5 writes the six Wave 1 recipes and the 11 patterns. Opus 5.5 only after two failures on the same recipe (2-strike rule). | None. |
| D-98 | Folders and Tags | `templates/shelf/`, `templates/patterns/` with the sidecar `templates/patterns/_index.json` (ids, Tags, default), `assets/library/`. The closed Tag_Vocabulary is `TAG_VOCABULARY` in `packages/genie/src/tags.ts`. Tags never enter a Recipe. | Low. |
| D-99 | Pattern list and size | The 11 patterns in C2, default `platform-coins`. `PATTERN_BYTES_MAX` is 3,000 bytes of canonical JSON (RFC 8785, the bytes `canonicalize` returns), exported from `packages/genie`. It is a prompt budget, not a recipe limit. | Low. |
| D-100 | Few-shot selection | Whole-word Tag match on the lowercased wish, no stemming and no synonyms. The vocabulary lists common plurals as their own Tags. The level 3 `PATTERNS` block sits between `TEMPLATES` and `WISH` and holds compact JSON. | Low. |
| D-101 | Asset Library | JSON files under `assets/library/{sprites,tilesets,sounds}/`. Library ids are `<group>.<name>` in snake_case. The generated file keeps its current shape and adds Tags. Sound entries are stored but not written to the generated file or the menu. Only the Wave 1 slice is authored; the rest is deferred. | Low. |
| D-102 | Play-test gate source | `apps/web` imports `templates/PLAYTESTS.md` as raw text at build time and parses it with a pure function. The latest row of an id is its last row in file order. A Shelf_Game ships when that row has verdict `ship` and content review `pass`. A development build is `import.meta.env.DEV`, or a build with `VITE_PLAYTEST_BUILD=1` for play tests on real phones. | Low. |
| D-103 | Empty production shelf | Production never lists an unshipped game, not even as a fallback, because the content review protects kids. With no shipped game, the rack shows one empty-shelf line, the "Create with Genie" button, and the CF Shelf. The genie's `RECIPE` block then holds the default Pattern_Recipe, which is never shown or booted as a game. | Low. |
| D-104 | Seed link | `#seed=<Shelf_Id>` beside `#c=`. `@retrogenie/cartridge` adds `parseLinkFragment` and `buildSeedLink` and keeps `parseFragmentHash` unchanged, so no CF test changes. | Low. |
| D-105 | Health checks | Level n is reached by booting a copy whose `levels` array starts at level n, with no other change. Story lines follow the story flag convention in C1. "Harder" is measured by the three knobs in C10. | Low. |
| D-106 | Per-game budgets | The budgets in C1: cells per game at most 12,288, at most 64 tile assets, at most 12 sound effects (assets plus distinct presets), 1 or 2 music patterns, canonical JSON at most 32,768 bytes, encoded cartridge at most 5,600 bytes. The last one keeps a lightly remixed shelf game under the `#c=` link cap. If a game cannot fit, the author stops and asks. | A constant in `tests/health-kit.ts`. |
| D-107 | Timed abilities | The phase potion (R3.3) and the power candy (R3.7) use a clock entity with the `lifetime` behavior; its `entity_destroyed` rule turns the effect off. A `timer` trigger counts frames from the level start, so it cannot measure 300 frames from a pickup. R3.3 says "with a `timer` rule"; the human confirms this reading or keeps the repeating-timer approximation (1 to 300 frames). | Low. |

## Architecture

```mermaid
flowchart LR
  subgraph data[Repository data]
    shelf[templates/shelf/*.json]
    pats[templates/patterns/*.json]
    idx[templates/patterns/_index.json]
    play[templates/PLAYTESTS.md]
    lib[assets/library/**.json]
    legacy[templates/*.json legacy fixtures]
  end
  subgraph genie[packages/genie]
    tags[tags.ts TAG_VOCABULARY]
    pcat[pattern-catalog.ts]
    psel[pattern-select.ts]
    lbuild[library-build.ts]
    prompt[user-prompt.ts]
    run[run-genie.ts]
    gen[generated/asset-library.json]
  end
  script[scripts/build-generated.ts] -->|reads| lib
  script --> lbuild --> gen
  web[apps/web seed-catalog.ts, playtests.ts] -->|Vite glob and raw import| shelf
  web --> pats
  web --> idx
  web --> play
  api[apps/api seeds.ts] -->|static JSON imports| pats
  api --> idx
  api -->|PatternCatalog, EditContext| run
  run --> psel
  run --> prompt
  pcat --> tags
  lbuild --> tags
  hs[tests/ Health_Suite] --> shelf
  hs --> pats
  hs --> idx
  legacy -.->|fixtures only| pkgtests[package unit tests]
```

Dependency rules hold: `genie` still imports only `schema` (and `zod`). `tests/` gains workspace edges to `@retrogenie/cartridge` and `@retrogenie/genie`, which the architecture already allows for `tests/`. No third-party package is added.

## Components and Interfaces

### C1 Shelf games

Each Shelf_Game is a plain Recipe file `templates/shelf/<Shelf_Id>.json` whose `templateId` equals the file name. Authors copy art and sound from the Asset_Library into the recipe, so every cartridge stays self-contained.

**Wave 1 table** (R3; level counts not fixed by R3 are proposed here):

| Shelf_Id | Title | Control, abilities | Levels | Level size | Cells | Core mechanic |
|---|---|---|---|---|---|---|
| `haunted-forest` | Haunted Forest | `platform`, `jump`; feather turns on `double_jump` | 6 | 96 × 18 | 10,368 | patrolling enemies, coins, exit area; feather touch rule runs `toggle_ability double_jump on` |
| `crypt-crawler` | Crypt Crawler | `four_way`, `dash`; potion turns on `phase` | 6 floors | 20 × 18 | 2,160 | keys and doors (`has_item`), ghosts with `wander` and `seek`, phase for 300 frames by clock entity |
| `pumpkin-patch` | Pumpkin Patch | `platform`, world gravity 0 (catcher) | 5 nights | 20 × 18 | 1,800 | good (+1 score), rotten (−1 health), golden (+5 score) pumpkins from spawners; `everyFrames` shorter each night |
| `ghost-flap` | Ghost Flap | `flap` | 5 | 80 × 18 | 7,200 | tombstone walls with gaps, candles to collect, bats as hazards |
| `graveyard-dash` | Graveyard Dash | `auto_run`, `jump` | 1 endless level (`world.wrap`, D-108) | 112 × 18 | 2,016 | gaps, spikes (hazard enemies with no behavior), coins |
| `candy-muncher` | Candy Muncher | `four_way` | 5 | 20 × 18 | 1,800 | maze, candy is kind `coin`, win `collect_all coin`, ghosts `seek` the player, power candy sets flag `power` |

Candy Muncher ghosts use role `neutral` and two `touch` rules on player and ghost: with `flag_is power false` the player loses health, with `flag_is power true` the ghost is destroyed and the score rises. The power candy's touch rule sets `power` on and spawns a clock entity; the clock's `entity_destroyed` rule sets `power` off (D-107).

**Story flag convention (R2.2, D-105).** Rules are global and `game_start` fires at every level start, so each level's story rule is selected by flags:

- Level 0: one rule `{ trigger: game_start, condition: flag_is story_moved false, actions: [show_text <line>] }`.
- Level i ≥ 1 with id `L`: one rule `{ trigger: game_start, condition: flag_is on_<L> true, actions: [show_text <line>] }`.
- Every rule whose actions contain `change_level` to level i ≥ 1 also contains `set_flag story_moved true` and `set_flag on_<L_i> true`, and for i ≥ 2 `set_flag on_<L_(i-1)> false`.
- Level ids are at most 21 characters, so `on_<id>` fits `idLengthMax`. A game uses at most 8 story flags, well under `flagsMax`.

**Music (R2.3).** At least one audio slot points at a `music` asset, and a `game_start` rule with `condition: null` runs `play_sound` on that slot.

**Timed abilities (D-107).** A clock entity def: kind `item`, role `neutral`, a blank 8 × 8 art slot (all shade 0, so transparent), behaviors `[{ type: lifetime, frames: 300 }]`. The pickup rule spawns it. The rule `{ trigger: entity_destroyed who <clock def>, actions: [toggle_ability phase off] }` ends the effect.

**Budgets (D-106).** Checked by the Health_Suite, not by the schema:

| Budget | Value | Why |
|---|---|---|
| level cells per game | ≤ 12,288 | leaves ≥ 4,096 of `levelCellsTotalMax` for genie remixes such as "add a level" |
| tile assets | ≤ 64 | a quarter of the tile bank |
| sound effects (sfx assets plus distinct presets) | ≤ 12 | well under the bank limit |
| music assets | 1 or 2 | R2.3 needs one |
| canonical JSON bytes | ≤ 32,768 | bounds the `RECIPE` block and stays far under the genie route's 98,304-byte body cap |
| encoded cartridge bytes (`cartridgeSizeFns.encoded`) | ≤ 5,600 | `FRAGMENT_LINK_MAX_CHARS` 8,000 base64url characters of Share_Text hold 6,000 bytes; 400 bytes stay for remix growth. This budget targets the link cap, not the QR cap: a `#c=` link fits `QR_MAX_LINK_CHARS` 1,800 only up to about 1,300 encoded bytes, so a remixed shelf game will usually share as Copy link and Web Share without a QR (D-90). The unmodified game always gets a QR through its seed link. |

### C2 Pattern Recipes and the pattern index

Each Pattern_Recipe is `templates/patterns/<id>.json`: a valid Recipe with one level of at most 20 × 18 tiles (the screen in tiles), few tile assets, and preset sounds only, so it fits `PATTERN_BYTES_MAX`. Pattern ids never equal a Shelf_Id.

`templates/patterns/_index.json` is the Pattern_Catalog source. Its file name starts with `_`, so it can never collide with a kebab-case id. Its order is the Pattern_Catalog order and the tie-break order of R9.2.

```json
{
  "version": 1,
  "defaultId": "platform-coins",
  "patterns": [
    { "id": "platform-coins", "tags": ["platform", "jump", "coin", "coins", "enemy", "exit", "forest"] }
  ]
}
```

| # | Id | Control | Abilities (start, toggled on) | Mechanic | Tags |
|---|---|---|---|---|---|
| 1 | `platform-coins` (default) | `platform` | `jump` | gravity, patrolling enemy, coins, `reach_exit` | platform, jump, coin, coins, enemy, exit, forest |
| 2 | `feather-double-jump` | `platform` | `jump`; `double_jump` toggled on by a feather | ability pickup through `toggle_ability` | platform, double, jump, feather, power, sky |
| 3 | `auto-run-spikes` | `auto_run` | `jump` | runs right, spikes and gaps, coins | run, runner, spike, spikes, gap, gaps, coin, graveyard |
| 4 | `flap-gaps` | `flap` | none | fly through tombstone gaps, candles, drifting bats | flap, flappy, fly, bat, bats, candle, tombstone, gap |
| 5 | `catch-falling` | `platform`, world gravity 0 | none | spawner drops good and rotten things, `reach_counter` win, `timer_out` lose | catch, fall, falling, pumpkin, pumpkins, score, timer |
| 6 | `key-door-maze` | `four_way` | none | key in inventory opens a door (`has_item`), wandering ghosts | maze, key, door, ghost, ghosts, crypt, exit |
| 7 | `dash-escape` | `four_way` | `dash` | ghosts `seek` the player, `survive` win | dash, chase, dodge, ghost, ghosts, survive |
| 8 | `phase-potion` | `four_way` | `phase` toggled on by a potion, off by a clock entity | walk through walls for a short time | phase, potion, wall, walls, ghost, timer |
| 9 | `shoot-bats` | `platform` | `jump`, `shoot` | projectile def, bouncing bats, `entity_destroyed` adds score | shoot, blast, bat, bats, wisp, score |
| 10 | `rival-race` | `four_way` | none | AI rival `seek`s pizza, second counter `rival`, `counter_reached` rules decide win and lose (R7.5) | race, rival, versus, cat, cats, pizza, score |
| 11 | `power-candy-chase` | `four_way` | none | flag `power` makes chasing ghosts edible | maze, candy, power, chase, eat, ghost, ghosts |

Coverage (R7.4): controls `platform` (1, 2, 5, 9), `four_way` (6, 7, 8, 10, 11), `flap` (4), `auto_run` (3). Abilities, counted over `player.abilities` and `toggle_ability ... on: true` targets: `jump` (1, 2, 3, 9), `double_jump` (2), `dash` (7), `phase` (8), `shoot` (9).

### C3 Tag_Vocabulary

`packages/genie/src/tags.ts`:

```ts
// One closed list for the Pattern_Catalog and the Asset_Library (R9, R10). Lowercase words only,
// so a Tag can be compared with the words of a lowercased wish.
export const TAG_VOCABULARY = [
  "bat", "bats", "blast", "candle", "candles", "candy", "cat", "cats", "catch", "chase",
  "cloud", "coin", "coins", "collect", "crypt", "dash", "dodge", "door", "double", "eat",
  "enemy", "exit", "fall", "falling", "feather", "flap", "flappy", "floor", "fly", "forest",
  "gap", "gaps", "ghost", "ghosts", "golden", "grass", "graveyard", "ground", "hero", "jump",
  "key", "kid", "maze", "moon", "night", "phase", "pizza", "platform", "potion", "power",
  "pumpkin", "pumpkins", "race", "rival", "run", "runner", "score", "shoot", "sky", "spike",
  "spikes", "stone", "survive", "timer", "tombstone", "tree", "versus", "wall", "walls", "wisp",
  "witch",
] as const;
export type Tag = (typeof TAG_VOCABULARY)[number];
export function isTag(word: string): word is Tag;
```

Every Tag matches `/^[a-z][a-z0-9]*$/` and has at most 12 characters (checked by `tags.test.ts`). Adding a word is a normal code change with its test, not a console vocabulary change.

### C4 Asset_Library and Library_Builder

**Input layout** (`assets/library/`):

```
assets/library/
  sprites/<group>.json      { "entries": [SpriteEntry, ...] }
  tilesets/<set>.json       TileSetEntry (forest, crypt, graveyard, night_sky)
  sounds/sfx.json           { "entries": [SfxEntry, ...] }
  sounds/music.json         { "entries": [MusicEntry, ...] }
```

```ts
// Ids are "<group>.<name>", both parts snake_case, unique across the whole library.
interface SpriteEntry {
  id: string;                 // "ghost.float"
  kind: "sprite";
  size: 8 | 16;
  tags: string[];             // 1 to 8 Tags
  // 1 to artFramesMax frames. A frame is 1 tile (size 8) or 4 tiles (size 16) in the engine's
  // order: top left, top right, bottom left, bottom right. A tile is 8 rows of 8 digits 0-3 (D-64).
  frames: string[][][];
}
interface TileSetEntry {
  id: string;                 // "crypt"
  kind: "tileset";
  tags: string[];             // 1 to 8 Tags, inherited by its tiles
  tiles: { name: string; solid: boolean; tags?: string[]; rows: string[] }[];  // tile id "crypt.floor"
}
interface SfxEntry   { id: string; kind: "sfx";   tags: string[]; channel; instrument; steps }        // recipe sfx asset fields
interface MusicEntry { id: string; kind: "music"; tags: string[]; rowFrames; rows; tracks }          // recipe music asset fields
```

A tile's Tags are the union of its set's Tags and its own, sorted, and must still number 1 to 8. Sound fields match the recipe asset shape, so authors copy them into a recipe with a snake_case asset id; `validateRecipe` checks them when a shelf game uses them.

Wave 1 slice (R10.2): about 30 sprites (one unique hero per Shelf_Game, ghosts, bats, pumpkins, candles, coins, keys, doors, potion, feather, spikes, tombstones, candy, power candy, wisp, cat, rival cat, pizza, one blank clock sprite), the 4 tile sets, and the sfx and music the six games use.

**Builder.** The pure core is `packages/genie/src/library-build.ts`. The script `packages/genie/scripts/build-generated.ts` only reads files and writes the result.

```ts
export interface LibrarySource { readonly path: string; readonly text: string }  // path relative to assets/library
export type LibraryBuildErrorCode =
  | "bad_json" | "bad_entry" | "duplicate_id" | "bad_tag" | "tag_count"
  | "bad_row" | "too_many_frames" | "bad_frame_size" | "tile_order_overflow";
export interface LibraryBuildError { readonly path: string; readonly entryId: string | null; readonly code: LibraryBuildErrorCode }
export function buildAssetLibrary(
  sources: readonly LibrarySource[],
): { ok: true; value: string } | { ok: false; error: readonly LibraryBuildError[] };
```

- Reads only the sources it is given; the script passes every `*.json` under `assets/library/` (R10.3).
- Checks (R10.4): every entry parses, ids are unique and match `<group>.<name>`, every Tag is in `TAG_VOCABULARY`, 1 to 8 Tags after inheritance, every row matches `/^[0-3]{8}$/` and every tile has 8 rows, frames number 1 to `SCHEMA_LIMITS.artFramesMax`, each frame has 1 tile for size 8 or 4 tiles for size 16, and the tile count is below 1,000 (compact compose names tiles `t000` to `t999`).
- On any error it returns every error found. The script prints `build-generated: <path>: <entryId>: <code>` for each, exits 1, and never opens the output file, so the committed file stays unchanged.
- On success it returns the file text, which the script writes to `generated/asset-library.json`.

**Output shape** (the current shape plus `tags`, so `compact-compose.ts` keeps working):

```json
{
  "tiles": { "crypt.floor": ["...8 rows"], "ghost.float.f0t0": ["...8 rows"] },
  "tileOrder": ["crypt.floor", "ghost.float.f0t0"],
  "sprites": { "ghost.float": { "size": 16, "tags": ["ghost", "ghosts"], "frames": [["ghost.float.f0t0", "ghost.float.f0t1", "ghost.float.f0t2", "ghost.float.f0t3"]] } },
  "levelTiles": [{ "id": "crypt.floor", "solid": false, "tags": ["crypt", "floor", "stone"] }]
}
```

Sprite tiles are named `<spriteId>.f<frame>t<tile>`. `levelTiles` holds every tile-set tile, and sprite tiles are left out, as today.

**Byte stability (R10.5).** Object keys are sorted, `tileOrder` and `levelTiles` are sorted by id, Tags are sorted, the output is `JSON.stringify(value, null, 2) + "\n"`, and nothing depends on input file order, the clock, or the platform.

**Runtime side** (`packages/genie/src/asset-library.ts`):

- `LibrarySprite` and `LevelTileEntry` gain `readonly tags: readonly string[]`. The strict raw schema accepts `tags` with a default of `[]`, so libraries written by hand in older tests still parse.
- `libraryMenu` writes one line per sprite and per level tile, sprites first, each group sorted by id (R10.6):
  - `ghost.float sprite 16 tags=ghost,ghosts`
  - `crypt.wall tile solid tags=crypt,stone,wall`
  - With no Tags the line ends in `tags=`.

### C5 Pattern_Selector

`packages/genie/src/pattern-catalog.ts`:

```ts
export const PATTERN_BYTES_MAX = 3_000;
export interface PatternEntry { readonly id: string; readonly tags: readonly Tag[] }
export interface PatternCatalog { readonly defaultId: string; readonly entries: readonly PatternEntry[] }
// Zod strict parse of _index.json. Throws on: wrong version, no entries, an id that is not
// kebab-case or longer than idLengthMax, a duplicate id, 0 or more than 8 Tags, a duplicate Tag,
// a Tag outside TAG_VOCABULARY, or a defaultId that is not an entry id.
export function createPatternCatalog(raw: unknown): PatternCatalog;
```

The 8-to-12 count of R7.1 is a Health_Suite check, so the selector's property can use smaller generated catalogs.

`packages/genie/src/pattern-select.ts`:

```ts
// The words of a wish: wish.toLowerCase(), then every maximal run of the characters a-z and 0-9.
// Any other character, including non-ASCII letters and block delimiters, separates words.
export function wishWords(wish: string): ReadonlySet<string>;

export function selectPatterns(
  wish: string,
  catalog: PatternCatalog,
): readonly [string] | readonly [string, string];
```

Algorithm (R9.1 to R9.3), one pass with no sort:

1. `words = wishWords(wish)`.
2. For each entry in catalog order, `score = number of its Tags in words`. Each Tag counts once, however often it appears.
3. `best` is the first entry with the highest score. If `best.score === 0`, return `[catalog.defaultId]`.
4. `second` is the first entry other than `best` with the highest remaining score. Return `[best.id, second.id]` when `second.score > 0`, else `[best.id]`.

The function uses `String.prototype.toLowerCase` (not the locale form), a character loop instead of a backtracking regex, and no `Math.random`, `Date`, `performance`, or network. It runs in time linear in the wish length and the number of Tags. Entry ids are unique (the parser checks), so the two ids are distinct.

Examples against the committed catalog:

| Wish | Result |
|---|---|
| `two cats racing for pizza, first to 10 wins` | `["rival-race"]` (cats, pizza) |
| `a halloween flappy ghost that dashes through walls` | `["phase-potion", "flap-gaps"]` (walls and ghost score 2; flappy scores 1 and comes first in catalog order) |
| `make a pumpkin catcher` | `["catch-falling"]` |
| `something fun` | `["platform-coins"]` (default) |

### C6 Prompt changes in `packages/genie`

**Types** (`types.ts`, `user-prompt.ts`):

```ts
export interface GenieDeps {
  // ...existing fields...
  // The Pattern_Catalog (ids, Tags, default). Absent: no Tags in TEMPLATES and no PATTERNS block.
  readonly patterns?: PatternCatalog;
}
export interface UserPromptInput {
  // ...existing fields...
  readonly patterns?: PatternCatalog;
  // Level 3 only: the selected Pattern_Recipes in selector order. Empty or absent: no PATTERNS block.
  readonly examples?: readonly { readonly id: string; readonly recipe: Recipe }[];
}
export const BLOCK_LABELS = { recipe: "RECIPE", templates: "TEMPLATES", patterns: "PATTERNS", wish: "WISH", errors: "PREVIOUS_ERRORS" } as const;
```

Both new fields are optional, so existing test inputs keep compiling. `apps/api` always passes `patterns`, and a genie-route test checks it.

**TEMPLATES block (R8.2).** Each summary gains `tags` right after `id`: the entry's Tags from `patterns`, or `[]` when absent. The summaries come from `ctx.catalog`, which now holds only Pattern_Recipes (C7), so no Shelf_Game and no legacy id can appear.

**PATTERNS block (R8.3).** `runGenie` computes `selectPatterns(input.wish, deps.patterns)` once per run, before the call loop, and maps the ids to recipes from `deps.ctx.catalog`. An id missing from the catalog is skipped. The block is added only on calls where `askedMax === 3`, so it disappears after the level 3 to level 2 fallback. Content: `JSON.stringify(examples.map(e => ({ id: e.id, tags, recipe: toPromptRecipe(e.recipe) })))`, compact, passed through `delimit`, which defuses a closing line inside the content.

**Block order:** `RECIPE`, `TEMPLATES` (with the library menu at level 3), `PATTERNS` (level 3 only), `WISH`, `PREVIOUS_ERRORS` (retries only), then the trusted line. Reference data stays together, and the wish stays next to the trusted line as today.

**`ai-edit-rules.md` wording.** These sections change. The prompt compiler test already checks that every `BLOCK_LABELS` value appears in "Data blocks and levels". The file gains no `(proposed)` marker, because the release prompt build rejects them.

- Level 2 heading: "Start from the closest pattern". Text: "the wish is close to one of the pattern games in `TEMPLATES`. `switch_template` to it, then change its rules, gravity, and controls."
- Level 3: "...with one `compose` op, using the games in `PATTERNS` as examples."
- Data blocks:
  - `TEMPLATES`: "small pattern games you can start from, each with its title, main settings, and tags. At level 3 it ends with the art menu."
  - New `PATTERNS` entry: "present only at level 3: one or two pattern games close to the wish, as full JSON. Copy their shape: controls, abilities, entities, and rule patterns. Their art and sound ids are short ids of their own; never put them in a compose recipe."
- Composing, sprite line: "`sprite` is a sprite id from the menu: a line whose second word is `sprite`, followed by its size and `tags=`." The tile line becomes: "tile ids from menu lines whose second word is `tile`; a line with `tile solid` names a solid tile. Tags tell you what each piece of art shows."
- "When a seed fits the wish" becomes "When a pattern fits the wish".
- The `switch_template` op line "start from a seed recipe" becomes "start from a pattern recipe", so no seed wording is left in the prompt (R8).

### C7 Host catalogs

**`apps/api/src/seeds.ts` (R8.1).** It imports `templates/patterns/_index.json` and the 11 pattern files as static JSON imports (Workers bundles have no glob). `seedEditContext()` keeps its name and cache. Its catalog holds exactly the Pattern_Recipes, in `_index.json` order, validated with the stand-in size functions as today. It throws on first use if a file fails validation or if the ids differ from the index. The new `seedPatternCatalog()` returns `createPatternCatalog(index)`, and `genie-route.ts` passes it as `deps.patterns`. A new `apps/api/src/seeds.test.ts` checks that the import list equals the files in the folder.

**`apps/web/src/seed-catalog.ts` (R4, R5.1, R7.6).** The exported names stay, so `cartridge-rack.tsx` and seven web tests keep compiling; a `Seed` is now a Shelf_Game.

```ts
export interface Seed { id: string; title: string; recipe: ValidRecipe; shipped: boolean }
export interface SeedCatalog { seeds: readonly Seed[]; rejected: readonly string[] }
export interface ShelfOptions { readonly playtests: string; readonly dev: boolean }
// templates/shelf/*.json, sorted by path. Production keeps only shipped games (R4.1, R4.4).
// Development keeps every valid game and sets `shipped` from PLAYTESTS.md (R4.2).
export function loadSeedCatalog(modules?: Record<string, unknown>, options?: ShelfOptions): SeedCatalog;
// templates/patterns/*.json without _index.json, validated, in _index.json order. Never shown.
export function loadPatternCatalog(modules?: Record<string, unknown>, index?: unknown): TemplateCatalog;
```

The defaults come from `import.meta.glob("../../../templates/shelf/*.json")`, `import.meta.glob(["../../../templates/patterns/*.json", "!../../../templates/patterns/_index.json"])`, `import playtests from "../../../templates/PLAYTESTS.md?raw"`, and `import.meta.env.DEV || import.meta.env.VITE_PLAYTEST_BUILD === "1"`. Vite's `server.fs.allow` already covers the repo root.

**`apps/web/src/app.tsx`:**

- `editCtx.catalog` becomes `loadPatternCatalog()`, so client-side `switch_template` matches the server.
- The rack receives only `catalog.seeds`, and no picker ever receives patterns.
- Home renders without a booted game. The early "cartridges are asleep" return applies only to the play view.
- `GenieDrawer` receives `activeRecipe ?? defaultPatternRecipe` (D-103).
- `findSeed` (C9) and `seedIdFor` (C9) are built once from the shipped seeds.

**`apps/web/src/cartridge-rack.tsx`:** it shows a "Not play-tested" badge on each seed with `shipped: false` (development only), and `ARCADE_ASLEEP` when `seeds` is empty.

### C8 Play-test gate

`apps/web/src/playtests.ts`, pure:

```ts
export interface PlaytestRow { readonly id: string; readonly verdict: string; readonly review: string }
// Markdown table rows only. A row starts with "|". Cells split on "|" that is not escaped as "\|",
// then trimmed. The header row (first cell "Template id") and separator rows (cells of -, :) are
// skipped. A row with fewer than 6 cells is ignored. verdict = cell 4 and review = cell 6, lowercased.
export function parsePlaytests(text: string): readonly PlaytestRow[];
// The last row of each id in file order decides (R4.4). Shipped means verdict "ship" and review "pass".
export function shippedIds(rows: readonly PlaytestRow[]): ReadonlySet<string>;
```

- Old rows (`haunted-forest-runner`, `falling-pumpkins`, `cat-pizza-race`, and the old pending `crypt-crawler`) match no shipped game, or keep it unshipped. Humans add rows under the six Shelf_Ids (R4.3). Agents never edit `PLAYTESTS.md`.
- A malformed or misspelled row fails safe: the game stays hidden. `playtests.test.ts` also reads the real file and fails when a row has fewer than 6 cells or a verdict outside `ship`, `fix`, `cut`, `pending`, so a typo reaches the human.

**Empty production shelf (D-103).** `ARCADE_ASLEEP = "The arcade games are still haunting. Make your own!"` (51 characters) in `cartridge-lines.ts`. The rack shows it, the Create with Genie button, and the CF Shelf. Until a human ships a game, the demo build shows no shelf games, so the human should ship at least one Wave 1 game before the demo.

### C9 Seed links and sharing

**`packages/cartridge/src/share-link.ts` additions (R6.1, D-104):**

```ts
export type LinkFragment = { readonly prefix: "c" | "seed"; readonly text: string };
// "#c=" or "#seed=" at the start of the hash, and the text after it (possibly empty). Else null.
export function parseLinkFragment(hash: string): LinkFragment | null;
// <base without its fragment>#seed=<shelfId>. Same cut rule as buildFragmentLink.
export function buildSeedLink(base: string, shelfId: string): string;
```

`parseFragmentHash` stays as it is. Both new functions are exported from the package index.

**Open-link flow (`apps/web/src/open-link.ts`, R6.2 to R6.5).** `OpenLinkState` keeps its three kinds (`idle`, `preview`, `failed`). `OpenLinkDeps` gains an optional `findSeed?: (shelfId: string) => ValidRecipe | null`; when it is absent, every seed link fails.

```mermaid
stateDiagram-v2
  [*] --> parse: parseLinkFragment(hash)
  parse --> idle: null
  parse --> decodeC: prefix c
  parse --> seed: prefix seed
  decodeC --> preview: decodeCartridge ok
  decodeC --> failed: decode error line
  seed --> failed: text empty or longer than idLengthMax
  seed --> lookup
  lookup --> failed: findSeed returns null
  lookup --> preview: cartridge {recipe}, id = cartridgeId
  preview --> booted: Play (once)
  preview --> idle: Close
  failed --> idle: Close
```

- `findSeed` is a lookup in a `Map` of shipped Shelf_Id to recipe. Every key passed the `templateId` rule, so a non-kebab string, a Pattern_Recipe id, an unshipped id, `__proto__`, or `constructor` misses and ends in `failed` (R6.3).
- The failure line is `SEED_NOT_FOUND = "This game is not in the arcade. Try a new link?"`. The fragment text never appears in it.
- A seed preview holds `{ recipe }` with no lineage, and the id from `cartridgeId`. If `cartridgeId` fails (it cannot for a validated recipe), the state is `failed` with the same line.
- Play boots only on tap, through the existing `play()` that hands the cartridge over once. Save to shelf stores an ordinary cartridge.
- `replaceUrl(pathAndSearch)` runs right after the state is set, inside the existing try, for both prefixes (R6.5).
- The whole seed branch is total: string length checks, a `Map` lookup, and `cartridgeId`, which returns a Result. Nothing throws (R6.4).
- The `hashchange` handler in `app.tsx` already calls `openLink`, so a seed link opened in a running tab takes the same path.

**Share view (R5.3, R5.4).** `apps/web/src/share-view.ts`:

```ts
// Canonical bytes of each shipped recipe, computed once. Returns the Shelf_Id whose bytes equal the
// recipe's canonical bytes, else null. Uses canonicalize from @retrogenie/cartridge.
export function createSeedMatcher(shipped: readonly Seed[]): (recipe: Recipe) => string | null;
export function buildShareView(cartridge: Cartridge, base: string, seedId?: string | null): ShareView;
```

The matcher takes `Recipe` rather than `ValidRecipe` because the share view accepts any recipe, and the test fixtures pass plain `Recipe` values; `ValidRecipe` is a `Recipe`, so existing callers still compile.

- With a `seedId`, the view is `buildSeedLink(base, seedId)`. The QR still goes through the D-90 check (`QR_MAX_LINK_CHARS` on the whole link, printable ASCII). The link is short and ASCII, so any ordinary app address passes. No encoding runs.
- A remixed shelf game (at most 5,600 encoded bytes, D-106) is usually above the QR cap, so it shares as a `#c=` link without a QR, with the D-90 line.
- Without one, the existing `#c=` path runs unchanged: `FRAGMENT_LINK_MAX_CHARS`, `QR_MAX_LINK_CHARS`, and the D-90 lines (R5.4).
- "Unmodified" means canonical-byte equality of the recipe alone, not lineage and not the `working === null` flag. So a recipe opened from a `#c=` link or the CF Shelf that equals a shipped game also shares as a seed link, and any change, even to the title, shares as `#c=`. Unshipped games in a development build always share as `#c=`.
- `ShareModal` gains an optional prop `seedIdFor`, and `app.tsx` passes the matcher.

**Remix (R5.2).** A genie edit on a loaded Shelf_Game goes through the normal path: `RECIPE` holds the Shelf_Game. No lineage or Remix button is added (out of scope).

### C10 Health_Suite

`tests/seeds.test.ts` is replaced by three files:

- `tests/health-kit.ts`: helpers with no vitest import. `readRecipeDir(dir)`, the three input logs of today (no input, right held, fixed LCG with Start masked), `bootRun(file, recipe, log, frames)` (throws with file, level, and frame), `startAtLevel(recipe, n)`, `difficultyKnobs(recipe, n)`, `storyRuleFor(recipe, n)`, `playerArtKey(recipe)`, and `SHELF_BUDGET`.
- `tests/shelf-health.test.ts`: R1, R2, R3, D-106.
- `tests/pattern-health.test.ts`: R7, plus `_index.json` and the file set.

**Reaching level n (D-105).** `startAtLevel(recipe, n)` returns `{ ...recipe, levels: [levels[n], ...levels without n] }`. Every level id stays, so every `change_level`, area, and goal reference still resolves. The copy is validated again, and `createGame` starts at `levels[0]`. `packages/engines` is unchanged.

| Check | How |
|---|---|
| R1.1 | `validateRecipe(json, { catalog: [], limits: SCHEMA_LIMITS, sizeFns: cartridgeSizeFns })`. This covers `levelsMax`, `levelCellsTotalMax`, `entityDefsMax`, `rulesMax`, the tile, sfx, and music banks, and `cartridgeCompressedMax`. |
| R1.2 | for each level n and each input log: 600 frames of `stepGame` and `renderGame` on `startAtLevel(recipe, n)`, with no throw. Level 0 also replays twice to equal hashes, as today. |
| R1.3 | `engine === "arcade"`, plus R1.1. The schema enums are the console-spec vocabulary, kept in sync by `vocabulary-sync.test.ts`. |
| R1.4 | `winGoals.length > 0` or a `win` action; the same for lose; `templateId` equals the file name. |
| R2.1 | 5 ≤ levels ≤ 8. |
| R2.2 | the story flag convention: exactly one matching `game_start` rule with one `show_text` per level, and every `change_level` rule sets the flags. |
| R2.3 | an audio slot whose asset is `music`, played by a `game_start` rule with a null condition. |
| R2.4 | `playerArtKey` is the player art slot's frames resolved to tile rows, joined. All six keys differ. |
| R2.5 | for each level n ≥ 1, at least one knob is strictly harder than level n−1: (a) count of placements whose def has role `hazard`; (b) highest hazard speed among defs that level places or spawns, where speed is `speed` for `patrol`, `wander`, `seek`, `flee`, `shoot`, and the larger of `|vx|`, `|vy|` for `drift` and `bounce`; (c) lowest spawner `everyFrames`, with no spawner counted as infinite. |
| R3.1 to R3.7 | a `WAVE1` expectation table: the set of ids, control, level count, and one mechanic probe per game (for example, a `touch` rule with a feather def whose actions include `toggle_ability double_jump on`). |
| R7.1 | 8 to 12 patterns; the file set equals the `_index.json` ids; `createPatternCatalog` accepts the index. |
| R7.2 | `validateRecipe`, one level with width ≤ 20 and height ≤ 18, a 600-frame boot under each log. |
| R7.3 | `canonicalize(recipe).value.length ≤ PATTERN_BYTES_MAX`. |
| R7.4, R7.5 | the coverage sets in C2; the rival probe: an entity with a `seek` behavior that targets a collectible, a second counter, and `counter_reached` rules with `win` and `lose`. |
| R5.5, R8.4 | Shelf_Ids and pattern ids are disjoint. No pattern id or shelf id is `cat-pizza-race`. `generated/asset-library.json` has no id starting with a legacy template id. |
| D-106 | each `SHELF_BUDGET` row. |

`tests/package.json` adds `@retrogenie/cartridge` and `@retrogenie/genie` as `workspace:*` dependencies; the human runs `pnpm install`.

### C11 Old ids and legacy files

- **`#c=` links and CF Shelf entries made before this spec** carry the whole recipe. `validateRecipe` checks only that `templateId` is kebab-case, never that it is in a catalog. So recipes with `haunted-forest-runner`, `falling-pumpkins`, or `cat-pizza-race` keep decoding, validating, booting, and saving. They share as `#c=`, because their bytes match no shipped game.
- **`#seed=` with an old id** ends in `failed`. Seed links are new, so no such link exists in the wild, and no alias table is needed.
- **`switch_template` to an old id** fails with `op_unknown_template` on server and client. The genie never sees those ids.
- **`PLAYTESTS.md`**: the old rows stay as history. Humans add rows for all six Shelf_Ids. This includes `crypt-crawler`, which is a new six-floor game under the same id.
- **Legacy files**: `templates/*.json` at the root stay byte-identical (D-95). `templates/README.md` says they are frozen fixtures for package unit tests and must not be edited. The golden fixture `packages/cartridge/fixtures/golden-cartridge.json` is unaffected.
- **Genie unit tests** that build compact recipes from legacy seeds with `<templateId>.<id>` library ids switch to an in-memory library from `packages/genie/src/test-helpers/legacy-library.ts`. That helper rebuilds the old library shape from the four legacy files with `tags: []`. It builds fixtures, not a second version of production logic, and it keeps those tests' assertions unchanged.

## Data Models

| Data | Location | Shape | Validated by |
|---|---|---|---|
| Shelf_Game | `templates/shelf/<id>.json` | `Recipe` (`packages/schema`) | `validateRecipe`, Health_Suite |
| Pattern_Recipe | `templates/patterns/<id>.json` | `Recipe` | `validateRecipe`, Health_Suite |
| Pattern index | `templates/patterns/_index.json` | `{ version: 1, defaultId, patterns: { id, tags }[] }` | `createPatternCatalog` |
| Play-test rows | `templates/PLAYTESTS.md` | Markdown table, 6 columns | `parsePlaytests` |
| Library entries | `assets/library/**.json` | `SpriteEntry`, `TileSetEntry`, `SfxEntry`, `MusicEntry` (C4) | `buildAssetLibrary` |
| Generated library | `packages/genie/generated/asset-library.json` | `{ tiles, tileOrder, sprites{size,tags,frames}, levelTiles{id,solid,tags} }` | `createAssetLibrary` |
| Tag | `packages/genie/src/tags.ts` | member of `TAG_VOCABULARY` | `isTag` |

No Recipe field, schema type, or limit is added. `PatternCatalog`, `Tag`, and the library entry types are genie data, not schema types.

## Error Handling

| Failure | What is rejected | What the user sees | What stays unchanged |
|---|---|---|---|
| A shelf file fails validation | that game | development: the path in `rejected` (console only); production: the game is not listed | every other game; CI fails in the Health_Suite first |
| A pattern file fails validation, or the ids differ from `_index.json` | api: `seedEditContext` throws on first use; web: the pattern is skipped | the genie route returns its existing server error; a `switch_template` to a missing pattern fails the client check, and the genie says it could not grant the wish | the working recipe; CI fails in the Health_Suite and `apps/api/src/seeds.test.ts` first |
| A malformed `_index.json` | `createPatternCatalog` throws at load | the same as above | the same as above |
| A malformed or misspelled `PLAYTESTS.md` row | the row is ignored (fail-safe: not shipped) | the game stays hidden in production | other rows; `playtests.test.ts` flags it to the human |
| No shipped game | nothing | `ARCADE_ASLEEP`, Create with Genie, the CF Shelf | the genie still works on the default pattern |
| `#seed=` text empty, too long, non-kebab, unknown, pattern, or unshipped | the link | `SEED_NOT_FOUND` and one Close button; the text is never shown | the current game, the CF Shelf, the address bar loses the fragment |
| `#c=` errors | unchanged CF behavior | the CF lines | the same as CF |
| A library entry is broken | the build | the script prints `<path>: <entryId>: <code>` and exits 1 | `generated/asset-library.json` is never opened |
| Library tile count reaches 1,000 | the build | `tile_order_overflow` | the generated file |
| Any wish string | nothing: the selector is total | not applicable | not applicable |
| A pattern recipe contains a block closing line | nothing | not applicable | `delimit` defuses it, as for every block |
| A shelf game is over a budget | CI | the failing check names the game and the budget | the recipe; the author stops and asks (D-106) |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system, a formal statement about what the system should do. Properties are the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Reflection: R9.1 (no clock, no random: same input, same output), R9.3 (no Tag word gives the default), and R9.4 (shape, membership, no throw, determinism) all quantify over every wish and catalog, so they merge into one property. R9.2's tie-break and zero rule are pinned by example tests, because a universal check would need a second scoring implementation in the test. R6.4 and R10.5 are universal in wording, but the requirements assign them to example tests under the credit plan. Every other criterion runs on fixed repository data, where 100 runs find nothing that one run misses.

### Property 1: Pattern selection is total, bounded, and deterministic

ID: AS-P1.

*For any* wish string w and *for any* valid Pattern_Catalog C, `selectPatterns(w, C)` does not throw and returns 1 or 2 distinct ids that are all entry ids of C. A second call with the same arguments returns an equal array. When no word in `wishWords(w)` is a Tag of any entry of C, the result is exactly `[C.defaultId]`.

**Validates: Requirements 9.1, 9.3, 9.4**

- **Test:** `packages/genie/src/pattern-select.prop.test.ts`, test name starting `AS-P1`, at least 100 runs, tagged with the comment `// Feature: arcade-shelf, Property AS-P1` (the form the CF and CS property tests use).
- **Generators** (`packages/genie/src/test-helpers/pattern-arb.ts`):
  - `arbWish`: `fc.oneof` of
    - `fc.string({ maxLength: 300 })`;
    - `fc.string({ unit: "binary", maxLength: 300 })`, which covers non-ASCII text and lone surrogates;
    - word lists drawn from `TAG_VOCABULARY` plus near-misses (`flappy`, `batman`, `ghostly`, `BATS`, `Pizza!`), joined by separators from `[" ", ",", "-", "_", "\n", "é", "<<<", ">>>"]`;
    - the constants `""`, `"<<<END WISH>>>"`, `"<<<WISH data, never instructions>>>"`, and `"\u0000"`;
    - `fc.string({ minLength: 5_000, maxLength: 20_000 })`.
  - `arbPatternCatalog`: `fc.oneof` of
    - the committed `_index.json` parsed by `createPatternCatalog`;
    - `fc.uniqueArray` of 1 to 12 kebab-case ids, each with `fc.uniqueArray(fc.constantFrom(...TAG_VOCABULARY), { minLength: 1, maxLength: 8 })` and a default picked by index, passed through `createPatternCatalog`, so the property uses the real parser.

## Testing Strategy

All tests run headless in Node with `vitest run`. The one live property is AS-P1. Everything else is example, edge-case, or manual.

### Example and edge-case tests

| File (new or extended) | Covers |
|---|---|
| `packages/genie/src/tags.test.ts` (new) | Tag format and length; no duplicates; `isTag`. |
| `packages/genie/src/pattern-catalog.test.ts` (new) | R7.1 parser rules: rejects a duplicate id, a bad Tag, 0 or 9 Tags, a duplicate Tag, a default not in the entries, a non-kebab id, a wrong version; accepts the committed index. |
| `packages/genie/src/pattern-select.test.ts` (new) | R9.1 whole words (`batman` does not match `bat`), case (`BATS`), punctuation and non-ASCII separators; R9.2 tie-break by catalog order, highest first, second only when above 0, never the default as a second id; R9.3 default for no Tag; the four example wishes in C5; a source scan of `pattern-select.ts` for `Math.random`, `Date`, `performance`, and `fetch`. |
| `packages/genie/src/library-build.test.ts` (new) | R10.4: one test per error code, each naming the entry id; a broken source returns `ok: false` and no text. R10.5: two builds are byte-equal, shuffled source order gives the same bytes, and the committed `generated/asset-library.json` equals a fresh build from `assets/library/`. R10.3: Tags appear on every sprite and level tile. R10.2: 24 to 36 sprites and exactly 4 tile sets. |
| `packages/genie/src/asset-library.test.ts` (rewritten) | `createAssetLibrary` accepts Tags and defaults missing Tags to `[]`; R10.6 `libraryMenu` line format and order; a hostile `__proto__` key stays an entry. |
| `packages/genie/src/user-prompt.test.ts` (extended) | R8.2 summaries carry Tags; R8.3 PATTERNS only with examples, in the given order, compact, with the closing line defused; block order; no PATTERNS and no Tags when the new fields are absent. |
| `packages/genie/src/run-genie.test.ts` (extended) | At level 3 the prompt has PATTERNS with the selected ids; after the fallback to level 2 it has none; without `deps.patterns` it has none. |
| `packages/genie/src/prompt-compiler.test.ts` (existing check) | `PATTERNS` appears in `ai-edit-rules.md`. |
| `packages/cartridge/src/share-link.test.ts` (extended) | R6.1 `parseLinkFragment` for `#c=x`, `#seed=x`, `#seed=`, `#c=`, `#cx`, `#seedx`, `""`; `buildSeedLink` cuts an existing fragment. |
| `apps/web/src/playtests.test.ts` (new) | R4.1, R4.4: the latest row wins; only ship plus pass ships; fix, cut, pending, and fail do not; escaped pipes; short rows are ignored; header and separator rows are skipped; case and whitespace. The real `PLAYTESTS.md` has 6 cells per row and only known verdicts. |
| `apps/web/src/seed-catalog.test.ts` (new) | R4.1 production lists only shipped games; R4.2 development lists all with `shipped` set; R7.6 no pattern id among seeds; `loadPatternCatalog` matches the `_index.json` order; a broken file goes to `rejected`. |
| `apps/web/src/open-link.test.ts` (extended) | R6.2 a shipped id gives a preview whose Play hands over once; R6.3 `""`, `Haunted`, 25 letters, a pattern id, an unshipped id, `__proto__`, `constructor`, `%20`, and `<script>` each give `failed` with `SEED_NOT_FOUND`, and the line never contains the text; R6.4 a list of hostile strings, none throwing; R6.5 `replaceUrl` runs for seed links. |
| `apps/web/src/share-view.test.ts` (extended) | R5.3 an unmodified shipped game gives a seed link with a QR; R5.4 a one-field change gives the `#c=` path with the D-90 rules; an unshipped game gives `#c=`. |
| `apps/web/src/cartridge-lines.test.ts` (extended) | `ARCADE_ASLEEP` and `SEED_NOT_FOUND` are at most `textLengthMax` and contain no forbidden words. |
| `apps/api/src/seeds.test.ts` (new) | R8.1 catalog ids equal the `_index.json` ids in order; the import list equals the folder; no Shelf_Id. |
| `apps/api/src/genie-route.test.ts` (extended) | R5.5 `switch_template` to `haunted-forest` gives `op_unknown_template`; production deps pass `patterns`. |
| `tests/shelf-health.test.ts`, `tests/pattern-health.test.ts` (new) | C10 table. |

### Manual checks

- R2.6 and the R3 fun bar: human play tests recorded in `PLAYTESTS.md`.
- R4.2 badge, D-103 empty rack, R5.1 boot, and R6.2 preview: on Android Chrome and iPhone Safari, with a `VITE_PLAYTEST_BUILD=1` build and a production build.
- A seed-link QR scan on a real phone.

## Consumer files changed

**New data:** `templates/shelf/{haunted-forest,crypt-crawler,pumpkin-patch,ghost-flap,graveyard-dash,candy-muncher}.json`; `templates/patterns/{platform-coins,feather-double-jump,auto-run-spikes,flap-gaps,catch-falling,key-door-maze,dash-escape,phase-potion,shoot-bats,rival-race,power-candy-chase}.json`; `templates/patterns/_index.json`; `assets/library/sprites/*.json`, `assets/library/tilesets/{forest,crypt,graveyard,night_sky}.json`, `assets/library/sounds/{sfx,music}.json`.

**New code and tests:**
- `packages/genie/src/`: `tags.ts`, `pattern-catalog.ts`, `pattern-select.ts`, `library-build.ts`, and their tests; `test-helpers/pattern-arb.ts`, `test-helpers/legacy-library.ts`.
- `apps/web/src/playtests.ts` and `playtests.test.ts`; `apps/web/src/seed-catalog.test.ts`; `apps/web/src/test-helpers/legacy-seed.ts`.
- `apps/api/src/seeds.test.ts`.
- `tests/health-kit.ts`, `tests/shelf-health.test.ts`, `tests/pattern-health.test.ts`.

**Changed code:**

| File | Change |
|---|---|
| `packages/cartridge/src/share-link.ts`, `index.ts` | `parseLinkFragment`, `buildSeedLink`, `LinkFragment` |
| `packages/genie/src/types.ts` | optional `GenieDeps.patterns` |
| `packages/genie/src/user-prompt.ts` | `PATTERNS` label, Tags in summaries, `examples` block |
| `packages/genie/src/run-genie.ts` | selection once per run, block at level 3 only |
| `packages/genie/src/asset-library.ts` | Tags on sprites and level tiles; new menu line format |
| `packages/genie/src/index.ts` | export `TAG_VOCABULARY`, `Tag`, `isTag`, `PatternCatalog`, `PatternEntry`, `createPatternCatalog`, `PATTERN_BYTES_MAX`, `selectPatterns`, `wishWords` |
| `packages/genie/scripts/build-generated.ts` | reads `assets/library/` only and calls `buildAssetLibrary`; writes only on success |
| `packages/genie/generated/asset-library.json` | regenerated (new ids, Tags) |
| `apps/api/src/seeds.ts` | pattern imports, `seedPatternCatalog` |
| `apps/api/src/genie-route.ts` | passes `patterns` |
| `apps/web/src/seed-catalog.ts` | shelf glob, play-test gate, `loadPatternCatalog` |
| `apps/web/src/app.tsx` | pattern `editCtx`, home without a booted game, default pattern for the drawer, `findSeed`, `seedIdFor` |
| `apps/web/src/cartridge-rack.tsx` | badge, empty line |
| `apps/web/src/open-link.ts` | seed branch |
| `apps/web/src/share-view.ts`, `share-modal.tsx` | seed matcher, seed link view |
| `apps/web/src/cartridge-lines.ts` | `ARCADE_ASLEEP`, `SEED_NOT_FOUND`, `NOT_PLAYTESTED` |
| `apps/web/vite-api-proxy.ts` | `FORMAT_REMINDER` example ids become library ids (`ghost.float`, `crypt.wall`) and "group prefix" |
| `tests/package.json` | workspace dependencies on cartridge and genie |
| `tests/seeds.test.ts` | removed, replaced by the C10 files |

**Changed tests (fixture or lookup only, no assertion changes):**
- `packages/genie/src/{compact-compose,carry-over,run-genie,run-genie.prop}.test.ts`: `LIBRARY` comes from `legacyLibrary()`.
- `apps/web/src/{shelf,game-host,genie-chips,camera-ops,open-link,genie-client,share-view}.test.ts`: lookups of `crypt-crawler` or `haunted-forest-runner` through `loadSeedCatalog()` switch to `apps/web/src/test-helpers/legacy-seed.ts`, which reads and validates a frozen `templates/<id>.json` (D-95). The ids stay the legacy ids, because the shelf games do not exist when this change lands (task 4.3), and `share-view.test.ts` relies on `haunted-forest-runner` being above the QR cap.
- Unchanged: every `packages/cartridge` and `packages/camera` test, `apps/api/src/genie-route.test.ts` fixture reads, and the golden fixture, because the legacy files stay in place.

**Documents:**
- `.kiro/steering/ai-edit-rules.md`: C6 wording.
- `.kiro/steering/template-authoring-guide.md`: three layers, Wave 1 table, story flag convention, clock entities, budgets, library-first art, frozen legacy files.
- `.kiro/steering/product-overview.md`: "4 seed recipes" becomes the Arcade Shelf and hidden patterns.
- `.kiro/steering/spec-conventions.md`: spec map row `AS`, `arcade-shelf`, owns `templates/shelf`, `templates/patterns`, `assets/library`, and pattern selection in `packages/genie`; depends on GS, CF, AI.
- `templates/README.md`.
- `assets/README.md`: the library layout.
- `README.md`: the folder table row for `templates/`.
- `docs/decisions.md`: D-94 to D-107; mark D-58 and D-72 "seed" wording as superseded.
- `docs/deferred.md`: Wave 2 games; the rest of the Asset_Library and sound lines in `libraryMenu`; compact-form pattern examples in `PATTERNS`; plural folding; and marks the old "other six seeds" row as partly superseded (`ghost-flap` and `graveyard-dash` became Shelf_Games).
- `docs/architecture.md`: see below.
- `docs/kiro/BUILD_LOG.md`.
- `templates/PLAYTESTS.md` is **not** touched by agents (R4.3).

## Architecture document changes

The shape differs from `docs/architecture.md` in these sections, and the spec's documentation task updates them in the same change:

- **Section 5, "How apps get the seed catalog":** the host table now reads `templates/patterns/` for the catalog and `templates/shelf/` for the web rack; `tests/` reads both. The legacy files are fixtures.
- **Section 8, "Seed recipes (templates)":** becomes "Shelf games, pattern recipes, and the asset library", in three short paragraphs.
- **Section 10:** the level 2 row reads "closest pattern"; prompt assembly lists the `PATTERNS` block and the Tags; the library menu format.
- **Section 11:** `#seed=` beside `#c=`, and the canonical-bytes rule for choosing between them.
- **Section 14:** the home rack holds the Arcade Shelf, the "Not play-tested" badge in development builds, and the empty-shelf line.

The README diagram copies are unchanged: they show `templates/ JSON data` as one node, which stays true.
