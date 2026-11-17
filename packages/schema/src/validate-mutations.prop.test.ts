// Feature: game-schema-and-template-system, Property 2: Broken recipes are rejected with the right
// code and path.
// For any valid recipe and any one mutation from a fixed list (dangle a reference, duplicate an
// id, break a compatibility table, break a role field rule, use the Start button in a trigger,
// break a tile map row, move a position outside its level, remove every win path, exceed a limit
// by one), validateRecipe rejects the result with the code and path that mutation names.
// Spec: game-schema-and-template-system, task 4.5. Requirements 4.4 to 4.12.
import { GLYPHS, LIMITS } from "@retrogenie/console";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LIMIT_CODES, type LimitName, SCHEMA_LIMITS } from "./limits";
import type { Recipe } from "./recipe";
import { standInSizeFns } from "./stand-in";
import { arbRecipe } from "./testing";
import { type EditContext, validateRecipe } from "./validate";
import { KIND_ROLES, ROLES } from "./vocabulary";

const CTX: EditContext = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };

type Draft = Recipe;
type Rule = Draft["rules"][number];
type Trigger = Rule["trigger"];
type Condition = Rule["condition"];
type Action = Rule["actions"][number];
type EntityDef = Draft["entityDefs"][number];
type Behavior = EntityDef["behaviors"][number];
type Path = readonly (string | number)[];

interface Expected {
  readonly code: string;
  readonly path: Path;
}

// A mutation edits a private copy of a valid recipe so that exactly one rule is broken, and
// returns the code and path the validator must report for it. `n` and `m` are free numbers that
// choose which entry to break; every mutation applies to every generated recipe, so no sample is
// thrown away.
interface Mutation {
  readonly name: string;
  readonly apply: (draft: Draft, n: number, m: number) => Expected;
}

// ----- helpers -----

function at<T>(list: readonly T[], n: number): { item: T; index: number } {
  const index = n % list.length;
  return { item: list[index] as T, index };
}

// Every generated recipe holds the built-in "shot" projectile and the "key_item" key.
function findDef(draft: Draft, id: string): { def: EntityDef; index: number } {
  const index = draft.entityDefs.findIndex((def) => def.id === id);
  const def = draft.entityDefs[index];
  if (def === undefined) {
    throw new Error(`generator invariant broken: no entity definition ${id}`);
  }
  return { def, index };
}

// Adds a rule at the end and returns its index, so the expected path can name it.
function addRule(
  draft: Draft,
  id: string,
  trigger: Trigger,
  actions: Action[],
  condition: Condition = null,
): number {
  draft.rules.push({
    id,
    trigger: structuredClone(trigger),
    condition: structuredClone(condition),
    actions: structuredClone(actions),
  });
  return draft.rules.length - 1;
}

const SAY_BOO: Action[] = [{ type: "show_text", text: "Boo!" }];
const ON_START: Trigger = { type: "game_start" };

// ----- dangling references (R4.4) -----

interface DanglingRule {
  readonly code: "unknown_reference" | "wrong_kind_reference";
  readonly trigger: Trigger;
  readonly condition: Condition;
  readonly actions: Action[];
  readonly suffix: Path;
}

const DANGLING_RULES: readonly DanglingRule[] = [
  {
    code: "unknown_reference",
    trigger: ON_START,
    condition: null,
    actions: [{ type: "play_sound", slot: "missing_slot" }],
    suffix: ["actions", 0, "slot"],
  },
  {
    code: "unknown_reference",
    trigger: ON_START,
    condition: null,
    actions: [{ type: "add_counter", counter: "missing_counter", amount: 1 }],
    suffix: ["actions", 0, "counter"],
  },
  {
    code: "unknown_reference",
    trigger: ON_START,
    condition: null,
    actions: [{ type: "change_level", level: "missing_level" }],
    suffix: ["actions", 0, "level"],
  },
  {
    code: "unknown_reference",
    trigger: ON_START,
    condition: null,
    actions: [{ type: "spawn", def: "missing_def", x: 0, y: 0, spreadX: 0 }],
    suffix: ["actions", 0, "def"],
  },
  {
    code: "unknown_reference",
    trigger: ON_START,
    condition: null,
    actions: [{ type: "destroy", target: { ref: "def", def: "missing_def" } }],
    suffix: ["actions", 0, "target", "def"],
  },
  {
    code: "unknown_reference",
    trigger: { type: "counter_reached", counter: "missing_counter", value: 1 },
    condition: null,
    actions: SAY_BOO,
    suffix: ["trigger", "counter"],
  },
  {
    code: "unknown_reference",
    trigger: { type: "area_entered", area: "missing_area" },
    condition: null,
    actions: SAY_BOO,
    suffix: ["trigger", "area"],
  },
  {
    code: "unknown_reference",
    trigger: { type: "touch", a: { match: "player" }, b: { match: "def", def: "missing_def" } },
    condition: null,
    actions: SAY_BOO,
    suffix: ["trigger", "b", "def"],
  },
  {
    code: "unknown_reference",
    trigger: ON_START,
    condition: { type: "has_item", item: "missing_item" },
    actions: SAY_BOO,
    suffix: ["condition", "item"],
  },
  {
    // "shot" is a projectile, and a has_item condition needs an item or a key.
    code: "wrong_kind_reference",
    trigger: ON_START,
    condition: { type: "has_item", item: "shot" },
    actions: SAY_BOO,
    suffix: ["condition", "item"],
  },
];

const DANGLING: readonly Mutation[] = [
  {
    name: "dangle the art slot of an entity definition",
    apply(draft, n) {
      const { item, index } = at(draft.entityDefs, n);
      item.artSlot = "missing_art";
      return { code: "unknown_reference", path: ["entityDefs", index, "artSlot"] };
    },
  },
  {
    name: "dangle the art slot of the player",
    apply(draft) {
      draft.player.artSlot = "missing_art";
      return { code: "unknown_reference", path: ["player", "artSlot"] };
    },
  },
  {
    name: "dangle the projectile definition of the player",
    apply(draft) {
      draft.player.projectileDef = "missing_def";
      return { code: "unknown_reference", path: ["player", "projectileDef"] };
    },
  },
  {
    name: "point the projectile definition of the player at a key",
    apply(draft) {
      draft.player.projectileDef = "key_item";
      return { code: "wrong_kind_reference", path: ["player", "projectileDef"] };
    },
  },
  {
    name: "dangle a starting item",
    apply(draft) {
      draft.startingItems.push("missing_item");
      return { code: "unknown_reference", path: ["startingItems", draft.startingItems.length - 1] };
    },
  },
  {
    name: "name a projectile as a starting item",
    apply(draft) {
      draft.startingItems.push("shot");
      return {
        code: "wrong_kind_reference",
        path: ["startingItems", draft.startingItems.length - 1],
      };
    },
  },
  {
    name: "dangle the tile of a legend entry",
    apply(draft, n, m) {
      const { item: level, index: l } = at(draft.levels, n);
      const { item: entry, index: k } = at(level.legend, m);
      entry.tile = "missing_tile";
      return { code: "unknown_reference", path: ["levels", l, "legend", k, "tile"] };
    },
  },
  {
    name: "point the tile of a legend entry at a sound",
    apply(draft, n, m) {
      const sound = draft.assets.find((asset) => asset.kind !== "tile");
      if (sound === undefined) {
        throw new Error("generator invariant broken: no sound asset");
      }
      const { item: level, index: l } = at(draft.levels, n);
      const { item: entry, index: k } = at(level.legend, m);
      entry.tile = sound.id;
      return { code: "wrong_kind_reference", path: ["levels", l, "legend", k, "tile"] };
    },
  },
  {
    name: "dangle the asset of an audio slot",
    apply(draft, n) {
      const { item, index } = at(draft.audioSlots, n);
      item.asset = "missing_sound";
      item.preset = null;
      return { code: "unknown_reference", path: ["audioSlots", index, "asset"] };
    },
  },
  {
    name: "dangle the definition of a placement",
    apply(draft, n) {
      const { item: level, index: l } = at(draft.levels, n);
      level.placements.push({ id: "place_bad", def: "missing_def", x: 0, y: 0 });
      return {
        code: "unknown_reference",
        path: ["levels", l, "placements", level.placements.length - 1, "def"],
      };
    },
  },
  {
    name: "dangle the definition of a spawner",
    apply(draft, n) {
      const { item: level, index: l } = at(draft.levels, n);
      level.spawners.push({
        id: "spawn_bad",
        def: "missing_def",
        startFrames: 0,
        everyFrames: 1,
        x: 0,
        y: 0,
        spreadX: 0,
        maxAlive: 1,
      });
      return {
        code: "unknown_reference",
        path: ["levels", l, "spawners", level.spawners.length - 1, "def"],
      };
    },
  },
  {
    name: "dangle a reference in a new rule",
    apply(draft, n) {
      const row = at(DANGLING_RULES, n).item;
      const r = addRule(draft, "bad_rule", row.trigger, row.actions, row.condition);
      return { code: row.code, path: ["rules", r, ...row.suffix] };
    },
  },
];

// ----- duplicate and reserved ids (R4.5) -----

const ID_LISTS = ["entityDefs", "rules", "levels", "assets", "artSlots", "audioSlots"] as const;

const DUPLICATES: readonly Mutation[] = [
  {
    name: "duplicate an id in a list",
    apply(draft, n, m) {
      const name = at(ID_LISTS, m).item;
      const list: { id: string }[] = draft[name];
      list.push(structuredClone(at(list, n).item));
      return { code: "duplicate_id", path: [name, list.length - 1] };
    },
  },
  {
    name: "use the reserved id player in a list",
    apply(draft, n, m) {
      const name = at(ID_LISTS, m).item;
      const list: { id: string }[] = draft[name];
      list.push({ ...structuredClone(at(list, n).item), id: "player" });
      return { code: "reserved_id", path: [name, list.length - 1] };
    },
  },
];

// ----- compatibility tables (R4.6) and ability cross-checks (R4.8) -----

const CONTROLS = ["platform", "flap", "four_way", "auto_run"] as const;
const JUMPERS = ["platform", "auto_run"] as const;
const STEERS_WITHOUT_JUMP = ["flap", "four_way"] as const;
const EXTRA_BEHAVIORS: readonly Behavior[] = [
  { type: "drift", vx: 0, vy: 0 },
  { type: "bounce", vx: 0, vy: 0 },
  { type: "wander", speed: 0, everyFrames: 1 },
];

const COMPATIBILITY: readonly Mutation[] = [
  {
    name: "give an entity a role its kind does not allow",
    apply(draft, n, m) {
      const { item, index } = at(draft.entityDefs, n);
      const forbidden = ROLES.filter((role) => !KIND_ROLES[item.kind].includes(role));
      item.role = at(forbidden, m).item;
      return { code: "incompatible_kind_role", path: ["entityDefs", index] };
    },
  },
  {
    name: "give the player an ability its control style does not allow",
    apply(draft, n) {
      draft.player.control = at(STEERS_WITHOUT_JUMP, n).item;
      draft.player.abilities = ["jump"];
      return { code: "incompatible_control_ability", path: ["player", "abilities", 0] };
    },
  },
  {
    name: "give an entity a behavior its kind does not allow",
    apply(draft, n) {
      // A projectile may only carry lifetime, and the generator gives "shot" exactly that.
      const { def, index } = findDef(draft, "shot");
      const slot = def.behaviors.length;
      def.behaviors.push(structuredClone(at(EXTRA_BEHAVIORS, n).item));
      return { code: "incompatible_kind_behavior", path: ["entityDefs", index, "behaviors", slot] };
    },
  },
  {
    name: "give the player double_jump without jump",
    apply(draft, n) {
      draft.player.control = at(JUMPERS, n).item;
      draft.player.abilities = ["double_jump"];
      return { code: "ability_needs_jump", path: ["player", "abilities"] };
    },
  },
  {
    name: "give the player both dash and shoot",
    apply(draft, n) {
      draft.player.control = at(CONTROLS, n).item;
      draft.player.abilities = ["dash", "shoot"];
      draft.player.projectileDef = "shot";
      return { code: "ability_conflict", path: ["player", "abilities"] };
    },
  },
  {
    name: "give the player shoot without a projectile definition",
    apply(draft, n) {
      draft.player.control = at(CONTROLS, n).item;
      draft.player.abilities = ["shoot"];
      draft.player.projectileDef = null;
      return { code: "shoot_needs_projectile", path: ["player", "abilities", 0] };
    },
  },
  {
    name: "turn shoot on in a rule without a projectile definition",
    apply(draft) {
      draft.player.abilities = [];
      draft.player.projectileDef = null;
      const r = addRule(draft, "shoot_rule", ON_START, [
        { type: "toggle_ability", ability: "shoot", on: true },
      ]);
      return { code: "shoot_needs_projectile", path: ["rules", r, "actions", 0] };
    },
  },
];

// ----- role field rules (R4.7) -----

const ROLE_RULES: readonly Mutation[] = [
  {
    name: "give a hazard no damage",
    apply(draft, n) {
      const hazards = draft.entityDefs.flatMap((def, index) =>
        def.role === "hazard" ? [{ def, index }] : [],
      );
      const { item } = at(hazards, n);
      item.def.damage = 0;
      return { code: "role_fields_mismatch", path: ["entityDefs", item.index] };
    },
  },
  {
    name: "give a non-hazard damage",
    apply(draft) {
      const { def, index } = findDef(draft, "key_item");
      def.damage = 1;
      return { code: "role_fields_mismatch", path: ["entityDefs", index] };
    },
  },
  {
    name: "give an entity that is not a collectible coin a reward",
    apply(draft) {
      const { def, index } = findDef(draft, "key_item");
      def.reward = { counter: "score", amount: 1 };
      return { code: "role_fields_mismatch", path: ["entityDefs", index] };
    },
  },
  {
    name: "make a collectible coin without a reward",
    apply(draft) {
      const { def, index } = findDef(draft, "key_item");
      def.kind = "coin";
      def.reward = null;
      return { code: "role_fields_mismatch", path: ["entityDefs", index] };
    },
  },
  {
    name: "give a solid entity gravity",
    apply(draft) {
      const { def, index } = findDef(draft, "key_item");
      def.kind = "wall";
      def.role = "solid";
      def.gravity = true;
      return { code: "role_fields_mismatch", path: ["entityDefs", index] };
    },
  },
  {
    name: "give a solid entity a behavior",
    apply(draft, n) {
      const { def, index } = findDef(draft, "key_item");
      def.kind = "wall";
      def.role = "solid";
      def.behaviors = [structuredClone(at(EXTRA_BEHAVIORS, n).item)];
      return { code: "role_fields_mismatch", path: ["entityDefs", index] };
    },
  },
];

// ----- the Start button (R4.9) -----

const START_BUTTON: readonly Mutation[] = [
  {
    name: "use the Start button in a trigger",
    apply(draft, n) {
      const { item, index } = at(draft.rules, n);
      item.trigger = { type: "button_pressed", button: "start" };
      return { code: "start_button_reserved", path: ["rules", index, "trigger"] };
    },
  },
];

// ----- tile maps (R4.10) -----

const TILE_MAP: readonly Mutation[] = [
  {
    name: "remove a row from a tile map",
    apply(draft, n) {
      const { item: level, index: l } = at(draft.levels, n);
      level.rows.pop();
      return { code: "tile_map_size", path: ["levels", l, "rows"] };
    },
  },
  {
    name: "add a row to a tile map",
    apply(draft, n) {
      const { item: level, index: l } = at(draft.levels, n);
      level.rows.push(level.rows[0] ?? "");
      return { code: "tile_map_size", path: ["levels", l, "rows"] };
    },
  },
  {
    name: "make a tile map row one character too long",
    apply(draft, n, m) {
      const { item: level, index: l } = at(draft.levels, n);
      const { item: row, index: r } = at(level.rows, m);
      level.rows[r] = row + (level.legend[0]?.ch ?? "#");
      return { code: "tile_map_size", path: ["levels", l, "rows", r] };
    },
  },
  {
    name: "make a tile map row one character too short",
    apply(draft, n, m) {
      const { item: level, index: l } = at(draft.levels, n);
      const { item: row, index: r } = at(level.rows, m);
      level.rows[r] = row.slice(1);
      return { code: "tile_map_size", path: ["levels", l, "rows", r] };
    },
  },
  {
    name: "put a character outside the legend in a tile map row",
    apply(draft, n, m) {
      const { item: level, index: l } = at(draft.levels, n);
      const { item: row, index: r } = at(level.rows, m);
      const legend = new Set(level.legend.map((entry) => entry.ch));
      const stray = [...GLYPHS].find((ch) => ch !== " " && !legend.has(ch));
      if (stray === undefined) {
        throw new Error("generator invariant broken: the legend uses every glyph");
      }
      level.rows[r] = stray + row.slice(1);
      return { code: "tile_map_cell", path: ["levels", l, "rows", r] };
    },
  },
];

// ----- positions (R4.11) -----

const POSITIONS: readonly Mutation[] = [
  {
    name: "move the start of a level outside the level",
    apply(draft, n, m) {
      const { item: level, index: l } = at(draft.levels, n);
      if (m % 2 === 0) {
        level.start.x = level.width;
      } else {
        level.start.y = level.height;
      }
      return { code: "position_outside_level", path: ["levels", l, "start"] };
    },
  },
  {
    name: "move a placement outside the level",
    apply(draft, n, m) {
      const { item: level, index: l } = at(draft.levels, n);
      const outsideX = m % 2 === 0;
      level.placements.push({
        id: "place_out",
        def: "key_item",
        x: outsideX ? level.width : 0,
        y: outsideX ? 0 : level.height,
      });
      return {
        code: "position_outside_level",
        path: ["levels", l, "placements", level.placements.length - 1],
      };
    },
  },
  {
    name: "move a spawner outside the level",
    apply(draft, n, m) {
      const { item: level, index: l } = at(draft.levels, n);
      const outsideX = m % 2 === 0;
      level.spawners.push({
        id: "spawn_out",
        def: "key_item",
        startFrames: 0,
        everyFrames: 1,
        x: outsideX ? level.width : 0,
        y: outsideX ? 0 : level.height,
        spreadX: 0,
        maxAlive: 1,
      });
      return {
        code: "position_outside_level",
        path: ["levels", l, "spawners", level.spawners.length - 1],
      };
    },
  },
  {
    name: "stretch an area past the edge of the level",
    apply(draft, n, m) {
      const { item: level, index: l } = at(draft.levels, n);
      const { item: area, index: a } = at(level.areas, m);
      // The area starts inside the level, so one more tile than the room left crosses the edge.
      area.w = level.width - area.x + 1;
      return { code: "area_outside_level", path: ["levels", l, "areas", a] };
    },
  },
];

// ----- endings (R4.12) -----

function replaceAction(draft: Draft, type: "win" | "lose"): void {
  for (const rule of draft.rules) {
    rule.actions.forEach((action, i) => {
      if (action.type === type) {
        rule.actions[i] = { type: "show_text", text: "Boo!" };
      }
    });
  }
}

const ENDINGS: readonly Mutation[] = [
  {
    name: "remove every win path",
    apply(draft) {
      draft.winGoals = [];
      replaceAction(draft, "win");
      return { code: "no_win_path", path: ["winGoals"] };
    },
  },
  {
    name: "remove every lose path",
    apply(draft) {
      draft.loseGoals = [];
      replaceAction(draft, "lose");
      return { code: "no_lose_path", path: ["loseGoals"] };
    },
  },
];

// ----- limits, exceeded by one (R3.2, R4.1 to R4.12 by way of the codes) -----

interface CappedList {
  readonly name: string;
  readonly limit: LimitName;
  // The list to grow and its path. `filler` stands in for the first entry when the list is empty.
  readonly locate: (
    draft: Draft,
    n: number,
  ) => { readonly path: Path; readonly items: unknown[]; readonly filler: unknown };
}

const CAPPED_LISTS: readonly CappedList[] = [
  {
    name: "counters",
    limit: "countersMax",
    locate: (d) => ({ path: ["counters"], items: d.counters, filler: null }),
  },
  {
    name: "entity definitions",
    limit: "entityDefsMax",
    locate: (d) => ({ path: ["entityDefs"], items: d.entityDefs, filler: null }),
  },
  {
    name: "rules",
    limit: "rulesMax",
    locate: (d) => ({ path: ["rules"], items: d.rules, filler: null }),
  },
  {
    name: "win goals",
    limit: "goalsMax",
    locate: (d) => ({
      path: ["winGoals"],
      items: d.winGoals,
      filler: { type: "survive", frames: 1 },
    }),
  },
  {
    name: "lose goals",
    limit: "goalsMax",
    locate: (d) => ({
      path: ["loseGoals"],
      items: d.loseGoals,
      filler: { type: "health_zero" },
    }),
  },
  {
    name: "levels",
    limit: "levelsMax",
    locate: (d) => ({ path: ["levels"], items: d.levels, filler: null }),
  },
  {
    name: "art slots",
    limit: "artSlotsMax",
    locate: (d) => ({ path: ["artSlots"], items: d.artSlots, filler: null }),
  },
  {
    name: "audio slots",
    limit: "audioSlotsMax",
    locate: (d) => ({ path: ["audioSlots"], items: d.audioSlots, filler: null }),
  },
  {
    name: "starting items",
    limit: "inventorySlots",
    locate: (d) => ({ path: ["startingItems"], items: d.startingItems, filler: "key_item" }),
  },
  {
    name: "areas of a level",
    limit: "areasPerLevelMax",
    locate: (d, n) => {
      const { item, index } = at(d.levels, n);
      return { path: ["levels", index, "areas"], items: item.areas, filler: null };
    },
  },
  {
    name: "placements of a level",
    limit: "placementsPerLevelMax",
    locate: (d, n) => {
      const { item, index } = at(d.levels, n);
      return {
        path: ["levels", index, "placements"],
        items: item.placements,
        filler: { id: "place_pad", def: "key_item", x: 0, y: 0 },
      };
    },
  },
  {
    name: "spawners of a level",
    limit: "spawnersPerLevelMax",
    locate: (d, n) => {
      const { item, index } = at(d.levels, n);
      return {
        path: ["levels", index, "spawners"],
        items: item.spawners,
        filler: {
          id: "spawn_pad",
          def: "key_item",
          startFrames: 0,
          everyFrames: 1,
          x: 0,
          y: 0,
          spreadX: 0,
          maxAlive: 1,
        },
      };
    },
  },
  {
    name: "behaviors of an entity definition",
    limit: "behaviorsPerEntityMax",
    locate: (d, n) => {
      const { item, index } = at(d.entityDefs, n);
      return {
        path: ["entityDefs", index, "behaviors"],
        items: item.behaviors,
        filler: { type: "lifetime", frames: 1 },
      };
    },
  },
  {
    name: "actions of a rule",
    limit: "actionsPerRuleMax",
    locate: (d, n) => {
      const { item, index } = at(d.rules, n);
      return { path: ["rules", index, "actions"], items: item.actions, filler: null };
    },
  },
  {
    name: "frames of an art slot",
    limit: "artFramesMax",
    locate: (d, n) => {
      const { item, index } = at(d.artSlots, n);
      return { path: ["artSlots", index, "frames"], items: item.frames, filler: null };
    },
  },
];

const LIST_LIMITS: readonly Mutation[] = CAPPED_LISTS.map(
  (capped): Mutation => ({
    name: `exceed the limit on ${capped.name} by one`,
    apply(draft, n) {
      const { path, items, filler } = capped.locate(draft, n);
      // Grows to exactly one over the limit.
      while (items.length <= SCHEMA_LIMITS[capped.limit]) {
        items.push(structuredClone(items[0] ?? filler));
      }
      return { code: LIMIT_CODES[capped.limit], path };
    },
  }),
);

const PAD_ID = `r${"a".repeat(SCHEMA_LIMITS.idLengthMax)}`;

const VALUE_LIMITS: readonly Mutation[] = [
  {
    name: "exceed the title length by one",
    apply(draft) {
      draft.title = "A".repeat(SCHEMA_LIMITS.titleLengthMax + 1);
      return { code: LIMIT_CODES.titleLengthMax, path: ["title"] };
    },
  },
  {
    name: "exceed the player health by one",
    apply(draft) {
      draft.player.health = SCHEMA_LIMITS.healthMax + 1;
      return { code: LIMIT_CODES.healthMax, path: ["player", "health"] };
    },
  },
  {
    name: "exceed the dash frames by one",
    apply(draft) {
      draft.player.dashFrames = SCHEMA_LIMITS.dashFramesMax + 1;
      return { code: LIMIT_CODES.dashFramesMax, path: ["player", "dashFrames"] };
    },
  },
  {
    name: "exceed the health of an entity definition by one",
    apply(draft, n) {
      const { item, index } = at(draft.entityDefs, n);
      item.health = SCHEMA_LIMITS.healthMax + 1;
      return { code: LIMIT_CODES.healthMax, path: ["entityDefs", index, "health"] };
    },
  },
  {
    name: "exceed the score maximum of a counter by one",
    apply(draft, n) {
      const { item, index } = at(draft.counters, n);
      item.max = SCHEMA_LIMITS.scoreMax + 1;
      return { code: LIMIT_CODES.scoreMax, path: ["counters", index, "max"] };
    },
  },
  {
    name: "exceed the width of a level by one",
    apply(draft, n) {
      const { item, index } = at(draft.levels, n);
      item.width = SCHEMA_LIMITS.levelWidthMax + 1;
      return { code: LIMIT_CODES.levelWidthMax, path: ["levels", index, "width"] };
    },
  },
  {
    name: "exceed the height of a level by one",
    apply(draft, n) {
      const { item, index } = at(draft.levels, n);
      item.height = SCHEMA_LIMITS.levelHeightMax + 1;
      return { code: LIMIT_CODES.levelHeightMax, path: ["levels", index, "height"] };
    },
  },
  {
    name: "exceed the frames of a timer trigger by one",
    apply(draft) {
      const r = addRule(
        draft,
        "timer_rule",
        { type: "timer", frames: SCHEMA_LIMITS.timerFramesMax + 1, repeat: false },
        SAY_BOO,
      );
      return { code: LIMIT_CODES.timerFramesMax, path: ["rules", r, "trigger", "frames"] };
    },
  },
  {
    name: "exceed the length of a message by one",
    apply(draft) {
      const r = addRule(draft, "text_rule", ON_START, [
        { type: "show_text", text: "A".repeat(SCHEMA_LIMITS.textLengthMax + 1) },
      ]);
      return { code: LIMIT_CODES.textLengthMax, path: ["rules", r, "actions", 0, "text"] };
    },
  },
  {
    name: "exceed the frames of a screen shake by one",
    apply(draft) {
      const r = addRule(draft, "shake_rule", ON_START, [
        { type: "screen_shake", frames: SCHEMA_LIMITS.screenShakeFramesMax + 1 },
      ]);
      return {
        code: LIMIT_CODES.screenShakeFramesMax,
        path: ["rules", r, "actions", 0, "frames"],
      };
    },
  },
  {
    name: "exceed the length of an id by one",
    apply(draft) {
      const r = addRule(draft, PAD_ID, ON_START, SAY_BOO);
      return { code: LIMIT_CODES.idLengthMax, path: ["rules", r, "id"] };
    },
  },
  {
    name: "exceed the number of distinct flags by one",
    apply(draft) {
      const used = new Set<string>();
      for (const rule of draft.rules) {
        for (const action of rule.actions) {
          if (action.type === "set_flag") {
            used.add(action.flag);
          }
        }
      }
      // The generator's own flags never start with "pad_", so these are all new.
      const fresh: string[] = [];
      while (used.size + fresh.length <= SCHEMA_LIMITS.flagsMax) {
        fresh.push(`pad_flag_${fresh.length}`);
      }
      for (let start = 0; start < fresh.length; start += SCHEMA_LIMITS.actionsPerRuleMax) {
        const actions: Action[] = fresh
          .slice(start, start + SCHEMA_LIMITS.actionsPerRuleMax)
          .map((flag): Action => ({ type: "set_flag", flag, value: true }));
        addRule(draft, `pad_rule_${start}`, ON_START, actions);
      }
      return { code: LIMIT_CODES.flagsMax, path: [] };
    },
  },
  {
    name: "exceed the console tile bank by one",
    apply(draft) {
      let tiles = draft.assets.filter((asset) => asset.kind === "tile").length;
      for (; tiles <= LIMITS.tileBankMax; tiles++) {
        draft.assets.push({
          id: `pad_tile_${tiles}`,
          kind: "tile",
          rows: Array.from({ length: 8 }, () => "00000000"),
        });
      }
      return { code: "limit_tile_bank_max", path: ["assets"] };
    },
  },
];

const MUTATIONS: readonly Mutation[] = [
  ...DANGLING,
  ...DUPLICATES,
  ...COMPATIBILITY,
  ...ROLE_RULES,
  ...START_BUTTON,
  ...TILE_MAP,
  ...POSITIONS,
  ...ENDINGS,
  ...LIST_LIMITS,
  ...VALUE_LIMITS,
];

// One mutation from the list and two free numbers that choose which entry it breaks.
const arbMutation = fc.record({
  mutation: fc.constantFrom(...MUTATIONS),
  n: fc.nat(4096),
  m: fc.nat(4096),
});

// ----- the checks -----

function expectRejected(recipe: Recipe, mutation: Mutation, n: number, m: number): void {
  const draft: Draft = structuredClone(recipe);
  const expected = mutation.apply(draft, n, m);
  const result = validateRecipe(draft, CTX);
  expect(result.ok, `${mutation.name} must be rejected`).toBe(false);
  if (!result.ok) {
    expect(result.error, mutation.name).toContainEqual({
      code: expected.code,
      path: [...expected.path],
    });
  }
}

describe("GS-P2: broken recipes are rejected with the right code and path", () => {
  it("GS-P2 any valid recipe with any one mutation: rejected with the code and path the mutation names", () => {
    fc.assert(
      fc.property(arbRecipe, arbMutation, (recipe, { mutation, n, m }) => {
        // The unmutated recipe is valid, so the rejection comes from the mutation alone.
        expect(validateRecipe(recipe, CTX).ok).toBe(true);
        expectRejected(recipe, mutation, n, m);
      }),
      { numRuns: 100 },
    );
  });

  it("GS-P2 mutations leave the original recipe unchanged", () => {
    fc.assert(
      fc.property(arbRecipe, arbMutation, (recipe, { mutation, n, m }) => {
        const before = structuredClone(recipe);
        expectRejected(recipe, mutation, n, m);
        expect(recipe).toEqual(before);
      }),
      { numRuns: 100 },
    );
  });

  // The names are unique, so each kind of break gets its own run and none can go unexercised.
  it("GS-P2 the mutation names are unique", () => {
    const names = MUTATIONS.map((mutation) => mutation.name);
    expect(new Set(names).size).toBe(names.length);
  });

  for (const mutation of MUTATIONS) {
    it(`GS-P2 ${mutation.name}: rejected with its code and path`, () => {
      fc.assert(
        fc.property(arbRecipe, fc.nat(4096), fc.nat(4096), (recipe, n, m) => {
          expectRejected(recipe, mutation, n, m);
        }),
        { numRuns: 20 },
      );
    });
  }
});
