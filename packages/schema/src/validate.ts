// The recipe validator (design "Validation algorithm"). It runs five stages in order and stops at
// the first stage that finds errors, so no later check reads a value an earlier stage rejected.
// Spec: game-schema-and-template-system, task 3.2. Requirements 3.3, 3.8, 4.1 to 4.18, 5.20.
import { LIMITS as CONSOLE_LIMITS, GLYPHS, type Result } from "@retrogenie/console";
import {
  type EditError,
  ERROR_CODES,
  type ErrorCode,
  editError,
  err,
  ok,
  type PathSegment,
} from "./errors";
import { LIMIT_CODES, type LimitName, type SCHEMA_LIMITS } from "./limits";
import { type Recipe, RecipeSchema } from "./recipe";
import {
  CONTROL_ABILITIES,
  type EntityKind,
  KIND_BEHAVIORS,
  KIND_ROLES,
  SFX_PRESET_IDS,
  SUPPORT_MATRIX,
  type SupportEntry,
} from "./vocabulary";

declare const validRecipeBrand: unique symbol;

// A recipe that passed validateRecipe. Only the validator returns one.
export type ValidRecipe = Recipe & { readonly [validRecipeBrand]: true };

export type ValidationResult = Result<ValidRecipe, readonly EditError[]>;

export interface SizeFns {
  decompressed(recipe: Recipe): number;
  encoded(recipe: Recipe): number;
}

export type TemplateCatalog = readonly { id: string; recipe: ValidRecipe }[];

export interface EditContext {
  catalog: TemplateCatalog;
  limits: typeof SCHEMA_LIMITS;
  sizeFns: SizeFns;
}

type Limits = typeof SCHEMA_LIMITS;
type Rule = Recipe["rules"][number];
type RuleAction = Rule["actions"][number];
type Trigger = Rule["trigger"];
type Match = Extract<Trigger, { type: "touch" }>["a"];
type Selector = Extract<RuleAction, { type: "destroy" }>["target"];
type EntityDef = Recipe["entityDefs"][number];
type Behavior = EntityDef["behaviors"][number];
type Level = Recipe["levels"][number];
type Goal = Recipe["winGoals"][number] | Recipe["loseGoals"][number];
type AssetKind = Recipe["assets"][number]["kind"];

// Versions this build understands. A recipe with a newer version is rejected, not guessed at.
const SCHEMA_VERSION = 1;
const ENGINE_VERSION = 1;

export function validateRecipe(input: unknown, ctx: EditContext): ValidationResult {
  const shape = shapeStage(input, ctx.limits);
  if (shape.length > 0) {
    return err(shape);
  }
  const versions = versionStage(input as Record<string, unknown>);
  if (versions.length > 0) {
    return err(versions);
  }
  const parsed = RecipeSchema.safeParse(input);
  if (!parsed.success) {
    return err(parsed.error.issues.map((issue) => zodError(issue, input)));
  }
  const recipe = input as Recipe;
  const semantic = semanticStage(recipe, ctx.limits);
  if (semantic.length > 0) {
    return err(semantic);
  }
  const size = sizeStage(recipe, ctx);
  if (size.length > 0) {
    return err(size);
  }
  return ok(input as ValidRecipe);
}

// ----- stage 1: JSON shape, without reading an over-long array -----

const SAFE_KEY = /^[A-Za-z][A-Za-z0-9_]*$/;

const ROOT_CAPS = new Map<string, LimitName>([
  ["counters", "countersMax"],
  ["entityDefs", "entityDefsMax"],
  ["rules", "rulesMax"],
  ["winGoals", "goalsMax"],
  ["loseGoals", "goalsMax"],
  ["levels", "levelsMax"],
  ["artSlots", "artSlotsMax"],
  ["audioSlots", "audioSlotsMax"],
  ["startingItems", "inventorySlots"],
]);

const LEVEL_CAPS = new Map<string, LimitName>([
  ["areas", "areasPerLevelMax"],
  ["placements", "placementsPerLevelMax"],
  ["spawners", "spawnersPerLevelMax"],
]);

// The length limit of the array at a path, if it has one.
function capFor(path: readonly PathSegment[]): LimitName | undefined {
  if (path.length === 1 && typeof path[0] === "string") {
    return ROOT_CAPS.get(path[0]);
  }
  if (path.length !== 3) {
    return undefined;
  }
  const [owner, , field] = path;
  if (owner === "levels" && typeof field === "string") {
    return LEVEL_CAPS.get(field);
  }
  if (owner === "entityDefs" && field === "behaviors") {
    return "behaviorsPerEntityMax";
  }
  if (owner === "rules" && field === "actions") {
    return "actionsPerRuleMax";
  }
  if (owner === "artSlots" && field === "frames") {
    return "artFramesMax";
  }
  return undefined;
}

function shapeStage(root: unknown, limits: Limits): EditError[] {
  const out: EditError[] = [];
  walkShape(root, [], limits, out);
  if (out.length > 0) {
    return out;
  }
  return isRecord(root) ? [] : [editError("wrong_type", [])];
}

// Every value must be JSON-like: plain objects and arrays with own enumerable data properties,
// strings, finite-or-not numbers, booleans, and null. Errors use paths of keys and indices only;
// a key that is not an identifier is left out of the path, so no input text reaches an error.
function walkShape(
  value: unknown,
  path: readonly PathSegment[],
  limits: Limits,
  out: EditError[],
): void {
  if (value === null || typeof value === "string" || typeof value === "number") {
    return;
  }
  if (typeof value === "boolean") {
    return;
  }
  if (typeof value !== "object") {
    out.push(editError("not_json", path));
    return;
  }
  if (Array.isArray(value)) {
    // The length check comes before any element is read, so a long array costs nothing.
    const name = capFor(path);
    if (name !== undefined && value.length > limits[name]) {
      out.push(editError(LIMIT_CODES[name], path));
      return;
    }
    if (Object.getPrototypeOf(value) !== Array.prototype) {
      out.push(editError("wrong_type", path));
      return;
    }
    for (let i = 0; i < value.length; i++) {
      if (Object.hasOwn(value, i)) {
        walkShape(value[i], [...path, i], limits, out);
      } else {
        out.push(editError("not_json", [...path, i]));
      }
    }
    return;
  }
  if (!isPlainPrototype(value)) {
    out.push(editError("wrong_type", path));
    return;
  }
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") {
      out.push(editError("not_json", path));
      return;
    }
    const desc = Object.getOwnPropertyDescriptor(value, key);
    if (desc === undefined || !desc.enumerable || !("value" in desc)) {
      out.push(editError("not_json", path));
      return;
    }
    // A key named __proto__ would change the object's prototype if it were copied, so it is
    // rejected before Zod sees it. Any other unknown key is Zod's unknown_key.
    if (key === "__proto__") {
      out.push(editError("unknown_key", path));
      return;
    }
    walkShape(desc.value, SAFE_KEY.test(key) ? [...path, key] : path, limits, out);
  }
}

function isPlainPrototype(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" && value !== null && !Array.isArray(value) && isPlainPrototype(value)
  );
}

// ----- stage 2: versions (only the first failing version is reported) -----

function versionStage(input: Record<string, unknown>): EditError[] {
  const schema = versionError(input.schemaVersion, "schemaVersion", SCHEMA_VERSION, {
    newer: "newer_schema_version",
    bad: "bad_schema_version",
  });
  if (schema !== undefined) {
    return [schema];
  }
  const engine = versionError(input.engineVersion, "engineVersion", ENGINE_VERSION, {
    newer: "newer_engine_version",
    bad: "bad_engine_version",
  });
  return engine === undefined ? [] : [engine];
}

function versionError(
  value: unknown,
  field: "schemaVersion" | "engineVersion",
  current: number,
  codes: { readonly newer: ErrorCode; readonly bad: ErrorCode },
): EditError | undefined {
  // A missing version is the Zod stage's missing_key, so this stage stays silent.
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    return editError(codes.bad, [field]);
  }
  return value > current ? editError(codes.newer, [field]) : undefined;
}

// ----- stage 3: the Zod schema -----

const CODE_SET: ReadonlySet<string> = new Set(ERROR_CODES);

function isErrorCode(text: string): text is ErrorCode {
  return CODE_SET.has(text);
}

interface IssueLike {
  readonly code: string;
  readonly message: string;
  readonly path: readonly PropertyKey[];
}

// A schema check that sets its message to a code (primitives, bounded arrays, bad_tile_row)
// keeps that code. Other Zod issues map by their kind.
function zodError(issue: IssueLike, input: unknown): EditError {
  const path = issue.path.filter(
    (seg): seg is PathSegment => typeof seg === "string" || typeof seg === "number",
  );
  // A number check reports a missing value with its own message (z.custom has no type issue), so
  // absence is tested first. Input values are never undefined here: stage 1 rejected them.
  if (valueAt(input, path) === undefined) {
    return editError("missing_key", path);
  }
  if (isErrorCode(issue.message)) {
    return editError(issue.message, path);
  }
  switch (issue.code) {
    case "unrecognized_keys":
      return editError("unknown_key", path);
    case "invalid_type":
      return editError("wrong_type", path);
    case "invalid_value":
      return editError("bad_enum", path);
    case "invalid_union":
      return editError(
        typeof valueAt(input, path) === "number" ? "out_of_range" : "wrong_type",
        path,
      );
    default:
      return editError("wrong_type", path);
  }
}

function valueAt(root: unknown, path: readonly PathSegment[]): unknown {
  let node = root;
  for (const seg of path) {
    if (typeof node !== "object" || node === null) {
      return undefined;
    }
    node = (node as Record<PathSegment, unknown>)[seg];
  }
  return node;
}

// ----- stage 4: semantic checks -----

// Everything a check needs, built once from the parsed recipe. Maps keep the first entry for an
// id, so a duplicate (already reported) never changes what a reference resolves to.
interface Scope {
  readonly out: EditError[];
  readonly support: SupportEntry;
  readonly projectileNull: boolean;
  readonly defs: ReadonlyMap<string, EntityKind>;
  readonly assets: ReadonlyMap<string, AssetKind>;
  readonly artSlots: ReadonlyMap<string, readonly (readonly string[])[]>;
  readonly counters: ReadonlySet<string>;
  readonly audioSlots: ReadonlySet<string>;
  readonly levels: ReadonlySet<string>;
  readonly areas: ReadonlySet<string>;
}

function semanticStage(recipe: Recipe, limits: Limits): EditError[] {
  const out: EditError[] = [];
  checkIdsAll(out, recipe);
  const s = buildScope(recipe, out);
  checkEntityDefs(s, recipe);
  recipe.rules.forEach((rule, r) => {
    checkRule(s, rule, r);
  });
  checkPlayer(s, recipe);
  recipe.startingItems.forEach((id, i) => {
    requireDef(s, id, ["startingItems", i], ["item", "key"]);
  });
  recipe.winGoals.forEach((goal, i) => {
    checkGoal(s, goal, ["winGoals", i]);
  });
  recipe.loseGoals.forEach((goal, i) => {
    checkGoal(s, goal, ["loseGoals", i]);
  });
  checkEndings(s, recipe);
  checkArtSlots(s, recipe);
  checkAudioSlots(s, recipe);
  checkBankCounts(s, recipe);
  checkFlags(s, recipe, limits);
  recipe.levels.forEach((level, l) => {
    checkLevel(s, level, l);
  });
  return out;
}

function buildScope(recipe: Recipe, out: EditError[]): Scope {
  const defs = new Map<string, EntityKind>();
  for (const def of recipe.entityDefs) {
    if (!defs.has(def.id)) {
      defs.set(def.id, def.kind);
    }
  }
  const assets = new Map<string, AssetKind>();
  for (const asset of recipe.assets) {
    if (!assets.has(asset.id)) {
      assets.set(asset.id, asset.kind);
    }
  }
  const artSlots = new Map<string, readonly (readonly string[])[]>();
  for (const slot of recipe.artSlots) {
    if (!artSlots.has(slot.id)) {
      artSlots.set(slot.id, slot.frames);
    }
  }
  const areas = new Set<string>();
  for (const level of recipe.levels) {
    for (const area of level.areas) {
      areas.add(area.id);
    }
  }
  return {
    out,
    // Read at call time, so a test can replace the matrix for one engine.
    support: SUPPORT_MATRIX[recipe.engine],
    projectileNull: recipe.player.projectileDef === null,
    defs,
    assets,
    artSlots,
    counters: new Set(recipe.counters.map((counter) => counter.id)),
    audioSlots: new Set(recipe.audioSlots.map((slot) => slot.id)),
    levels: new Set(recipe.levels.map((level) => level.id)),
    areas,
  };
}

function fail(s: Scope, code: ErrorCode, path: readonly PathSegment[]): void {
  s.out.push(editError(code, path));
}

function requireSupport(
  s: Scope,
  list: readonly string[],
  value: string,
  path: readonly PathSegment[],
): void {
  if (!list.includes(value)) {
    fail(s, "unsupported_for_engine", path);
  }
}

function requireIn(
  s: Scope,
  known: ReadonlySet<string>,
  id: string,
  path: readonly PathSegment[],
): void {
  if (!known.has(id)) {
    fail(s, "unknown_reference", path);
  }
}

function requireDef(
  s: Scope,
  id: string,
  path: readonly PathSegment[],
  kinds?: readonly EntityKind[],
): void {
  const kind = s.defs.get(id);
  if (kind === undefined) {
    fail(s, "unknown_reference", path);
  } else if (kinds !== undefined && !kinds.includes(kind)) {
    fail(s, "wrong_kind_reference", path);
  }
}

function requireAsset(
  s: Scope,
  id: string,
  path: readonly PathSegment[],
  kinds: readonly AssetKind[],
): void {
  const kind = s.assets.get(id);
  if (kind === undefined) {
    fail(s, "unknown_reference", path);
  } else if (!kinds.includes(kind)) {
    fail(s, "wrong_kind_reference", path);
  }
}

// An art slot used by a player or entity. A 8 px thing needs one tile per frame, a 16 px thing
// needs four (metaSprite order).
function requireArt(s: Scope, slot: string, path: readonly PathSegment[], size: number): void {
  const frames = s.artSlots.get(slot);
  if (frames === undefined) {
    fail(s, "unknown_reference", path);
    return;
  }
  const needed = size === 8 ? 1 : 4;
  if (frames.some((frame) => frame.length !== needed)) {
    fail(s, "art_size_mismatch", path);
  }
}

// Ids are unique within their list and never "player" (R4.5). Items keep the order of the list,
// so the first use of an id is the one kept and the later ones are reported.
function checkIds(
  out: EditError[],
  items: readonly { readonly id: string }[],
  at: (index: number) => PathSegment[],
  seen: Set<string>,
): void {
  items.forEach((item, i) => {
    if (item.id === "player") {
      out.push(editError("reserved_id", at(i)));
    } else if (seen.has(item.id)) {
      out.push(editError("duplicate_id", at(i)));
    } else {
      seen.add(item.id);
    }
  });
}

function checkIdsAll(out: EditError[], recipe: Recipe): void {
  checkIds(out, recipe.counters, (i) => ["counters", i], new Set());
  checkIds(out, recipe.entityDefs, (i) => ["entityDefs", i], new Set());
  checkIds(out, recipe.rules, (i) => ["rules", i], new Set());
  checkIds(out, recipe.levels, (i) => ["levels", i], new Set());
  checkIds(out, recipe.assets, (i) => ["assets", i], new Set());
  checkIds(out, recipe.artSlots, (i) => ["artSlots", i], new Set());
  checkIds(out, recipe.audioSlots, (i) => ["audioSlots", i], new Set());
  // Area ids are one list over all levels, because an area_entered rule names one by id.
  const areaIds = new Set<string>();
  recipe.levels.forEach((level, l) => {
    checkIds(out, level.placements, (j) => ["levels", l, "placements", j], new Set());
    checkIds(out, level.spawners, (j) => ["levels", l, "spawners", j], new Set());
    checkIds(out, level.areas, (j) => ["levels", l, "areas", j], areaIds);
  });
}

function checkMatch(s: Scope, match: Match, path: readonly PathSegment[]): void {
  if (match.match === "def") {
    requireDef(s, match.def, [...path, "def"]);
  }
}

function checkSelector(s: Scope, selector: Selector, path: readonly PathSegment[]): void {
  if (selector.ref === "def") {
    requireDef(s, selector.def, [...path, "def"]);
  }
}

function checkEntityDefs(s: Scope, recipe: Recipe): void {
  recipe.entityDefs.forEach((def, i) => {
    const at: PathSegment[] = ["entityDefs", i];
    requireSupport(s, s.support.entityKinds, def.kind, at);
    requireSupport(s, s.support.roles, def.role, at);
    if (!KIND_ROLES[def.kind].includes(def.role)) {
      fail(s, "incompatible_kind_role", at);
    }
    checkRoleFields(s, def, at);
    requireArt(s, def.artSlot, [...at, "artSlot"], def.size);
    if (def.reward !== null) {
      requireIn(s, s.counters, def.reward.counter, [...at, "reward", "counter"]);
    }
    def.behaviors.forEach((behavior, j) => {
      checkBehavior(s, behavior, def.kind, [...at, "behaviors", j]);
    });
  });
}

// The role decides damage and reward. Only a coin that is collectible carries a reward, and only a
// hazard hurts. Solid things do not move or fall, and carry no behaviors.
function checkRoleFields(s: Scope, def: EntityDef, at: PathSegment[]): void {
  const hurts = def.role === "hazard" ? def.damage >= 1 : def.damage === 0;
  const paysCoin = def.kind === "coin" && def.role === "collectible";
  const rewardOk = (def.reward !== null) === paysCoin;
  if (!hurts || !rewardOk) {
    fail(s, "role_fields_mismatch", at);
  }
  if (def.role === "solid" && (def.gravity || def.behaviors.length > 0)) {
    fail(s, "role_fields_mismatch", at);
  }
}

function checkBehavior(s: Scope, behavior: Behavior, kind: EntityKind, path: PathSegment[]): void {
  requireSupport(s, s.support.behaviors, behavior.type, path);
  if (!KIND_BEHAVIORS[kind].includes(behavior.type)) {
    fail(s, "incompatible_kind_behavior", path);
  }
  if (behavior.type === "seek" || behavior.type === "flee") {
    checkMatch(s, behavior.target, [...path, "target"]);
  }
  if (behavior.type === "shoot") {
    requireDef(s, behavior.def, [...path, "def"], ["projectile"]);
  }
}

function checkRule(s: Scope, rule: Rule, r: number): void {
  const at: PathSegment[] = ["rules", r];
  checkTrigger(s, rule.trigger, [...at, "trigger"]);
  if (rule.condition !== null) {
    requireSupport(s, s.support.conditions, rule.condition.type, [...at, "condition"]);
    if (rule.condition.type === "has_item") {
      requireDef(s, rule.condition.item, [...at, "condition", "item"], ["item", "key"]);
    }
  }
  rule.actions.forEach((action, a) => {
    checkAction(s, action, [...at, "actions", a]);
  });
}

function checkTrigger(s: Scope, trigger: Trigger, at: PathSegment[]): void {
  requireSupport(s, s.support.triggers, trigger.type, at);
  switch (trigger.type) {
    case "button_pressed":
      if (trigger.button === "start") {
        fail(s, "start_button_reserved", at);
      }
      break;
    case "touch":
      checkMatch(s, trigger.a, [...at, "a"]);
      checkMatch(s, trigger.b, [...at, "b"]);
      if (trigger.a.match === "player" && trigger.b.match === "player") {
        fail(s, "selector_not_allowed", [...at, "b"]);
      }
      break;
    case "counter_reached":
      requireIn(s, s.counters, trigger.counter, [...at, "counter"]);
      break;
    case "health_zero":
      checkMatch(s, trigger.who, [...at, "who"]);
      break;
    case "entity_destroyed":
      checkMatch(s, trigger.who, [...at, "who"]);
      if (trigger.who.match === "player") {
        fail(s, "selector_not_allowed", [...at, "who"]);
      }
      break;
    case "area_entered":
      requireIn(s, s.areas, trigger.area, [...at, "area"]);
      break;
    default:
      break;
  }
}

function checkAction(s: Scope, action: RuleAction, at: PathSegment[]): void {
  requireSupport(s, s.support.actions, action.type, at);
  switch (action.type) {
    case "add_counter":
    case "set_counter":
      requireIn(s, s.counters, action.counter, [...at, "counter"]);
      break;
    case "change_health":
    case "destroy":
    case "set_velocity":
    case "teleport":
      checkSelector(s, action.target, [...at, "target"]);
      break;
    case "spawn":
      requireDef(s, action.def, [...at, "def"]);
      break;
    case "play_sound":
      requireIn(s, s.audioSlots, action.slot, [...at, "slot"]);
      break;
    case "change_level":
      requireIn(s, s.levels, action.level, [...at, "level"]);
      break;
    case "toggle_ability":
      requireSupport(s, s.support.abilities, action.ability, [...at, "ability"]);
      // Turning shoot on needs a projectile to fire, the same rule as the player's ability.
      if (action.on && action.ability === "shoot" && s.projectileNull) {
        fail(s, "shoot_needs_projectile", at);
      }
      break;
    default:
      break;
  }
}

function checkPlayer(s: Scope, recipe: Recipe): void {
  const player = recipe.player;
  const at: PathSegment[] = ["player"];
  requireSupport(s, s.support.controlStyles, player.control, [...at, "control"]);
  player.abilities.forEach((ability, k) => {
    const path = [...at, "abilities", k];
    requireSupport(s, s.support.abilities, ability, path);
    if (!CONTROL_ABILITIES[player.control].includes(ability)) {
      fail(s, "incompatible_control_ability", path);
    }
  });
  if (player.abilities.includes("double_jump") && !player.abilities.includes("jump")) {
    fail(s, "ability_needs_jump", [...at, "abilities"]);
  }
  if (player.abilities.includes("dash") && player.abilities.includes("shoot")) {
    fail(s, "ability_conflict", [...at, "abilities"]);
  }
  const shootAt = player.abilities.indexOf("shoot");
  if (shootAt >= 0 && player.projectileDef === null) {
    fail(s, "shoot_needs_projectile", [...at, "abilities", shootAt]);
  }
  if (player.projectileDef !== null) {
    requireDef(s, player.projectileDef, [...at, "projectileDef"], ["projectile"]);
  }
  requireArt(s, player.artSlot, [...at, "artSlot"], player.size);
}

function checkGoal(s: Scope, goal: Goal, at: PathSegment[]): void {
  requireSupport(s, s.support.goals, goal.type, at);
  switch (goal.type) {
    case "reach_exit":
      requireIn(s, s.areas, goal.area, [...at, "area"]);
      break;
    case "reach_counter":
      requireIn(s, s.counters, goal.counter, [...at, "counter"]);
      break;
    default:
      break;
  }
}

// A level can be won or lost by a goal or by a rule that does it. With neither, the game never ends.
function checkEndings(s: Scope, recipe: Recipe): void {
  const fires = (type: "win" | "lose"): boolean =>
    recipe.rules.some((rule) => rule.actions.some((action) => action.type === type));
  if (recipe.winGoals.length === 0 && !fires("win")) {
    fail(s, "no_win_path", ["winGoals"]);
  }
  if (recipe.loseGoals.length === 0 && !fires("lose")) {
    fail(s, "no_lose_path", ["loseGoals"]);
  }
}

function checkArtSlots(s: Scope, recipe: Recipe): void {
  recipe.artSlots.forEach((slot, si) => {
    const at: PathSegment[] = ["artSlots", si];
    // Every frame of a slot has the same tile count: 1 (8 px) or 4 (16 px).
    const width = slot.frames[0]?.length;
    slot.frames.forEach((frame, f) => {
      frame.forEach((tile, t) => {
        requireAsset(s, tile, [...at, "frames", f, t], ["tile"]);
      });
      const sized = frame.length === 1 || frame.length === 4;
      if (!sized || frame.length !== width) {
        fail(s, "art_size_mismatch", [...at, "frames", f]);
      }
    });
  });
}

function checkAudioSlots(s: Scope, recipe: Recipe): void {
  recipe.audioSlots.forEach((slot, i) => {
    const at: PathSegment[] = ["audioSlots", i];
    if ((slot.asset === null) === (slot.preset === null)) {
      fail(s, "audio_slot_source", at);
    }
    if (slot.asset !== null) {
      requireAsset(s, slot.asset, [...at, "asset"], ["sfx", "music"]);
    }
    if (slot.preset !== null && !SFX_PRESET_IDS.includes(slot.preset)) {
      fail(s, "unknown_reference", [...at, "preset"]);
    }
  });
}

// The console's bank counts (D-83). A preset takes a sound effect slot in the bank, once however
// many audio slots name it.
function checkBankCounts(s: Scope, recipe: Recipe): void {
  const count = (kind: AssetKind): number => recipe.assets.filter((a) => a.kind === kind).length;
  const presets = new Set<string>();
  for (const slot of recipe.audioSlots) {
    if (slot.preset !== null) {
      presets.add(slot.preset);
    }
  }
  if (count("tile") > CONSOLE_LIMITS.tileBankMax) {
    fail(s, "limit_tile_bank_max", ["assets"]);
  }
  if (count("sfx") + presets.size > CONSOLE_LIMITS.sfxPerBankMax) {
    fail(s, "limit_sfx_bank_max", ["assets"]);
  }
  if (count("music") > CONSOLE_LIMITS.musicPerBankMax) {
    fail(s, "limit_music_bank_max", ["assets"]);
  }
}

function checkFlags(s: Scope, recipe: Recipe, limits: Limits): void {
  const flags = new Set<string>();
  for (const rule of recipe.rules) {
    for (const action of rule.actions) {
      if (action.type === "set_flag") {
        flags.add(action.flag);
      }
    }
  }
  if (flags.size > limits.flagsMax) {
    fail(s, LIMIT_CODES.flagsMax, []);
  }
}

// The tile map is checked row by row. A wrong row count stops the level's row checks, and so
// does the first wrong-width row, so each level reports at most one map fault.
function checkTileMap(s: Scope, level: Level, at: PathSegment[]): void {
  if (level.rows.length !== level.height) {
    fail(s, "tile_map_size", [...at, "rows"]);
    return;
  }
  const wrongWidth = level.rows.findIndex((row) => [...row].length !== level.width);
  if (wrongWidth >= 0) {
    fail(s, "tile_map_size", [...at, "rows", wrongWidth]);
    return;
  }
  const chars = new Set(level.legend.map((entry) => entry.ch));
  const badRow = level.rows.findIndex((row) => [...row].some((ch) => !chars.has(ch)));
  if (badRow >= 0) {
    fail(s, "tile_map_cell", [...at, "rows", badRow]);
  }
}

function checkLevel(s: Scope, level: Level, l: number): void {
  const at: PathSegment[] = ["levels", l];
  const seenChars = new Set<string>();
  level.legend.forEach((entry, k) => {
    const path = [...at, "legend", k];
    // A space is not a tile character: it would be an invisible cell.
    if (entry.ch === " " || !GLYPHS.includes(entry.ch)) {
      fail(s, "bad_text", [...path, "ch"]);
    } else if (seenChars.has(entry.ch)) {
      fail(s, "duplicate_id", [...path, "ch"]);
    }
    seenChars.add(entry.ch);
    requireAsset(s, entry.tile, [...path, "tile"], ["tile"]);
  });
  level.solidTiles.forEach((tile, k) => {
    requireAsset(s, tile, [...at, "solidTiles", k], ["tile"]);
  });
  checkTileMap(s, level, at);

  // Spawn and teleport coordinates are not checked (D-84): the engine removes entities outside
  // the level. Placements, spawners, and the start point are checked here.
  if (!insideLevel(level, level.start.x, level.start.y)) {
    fail(s, "position_outside_level", [...at, "start"]);
  }
  level.areas.forEach((area, j) => {
    if (area.x + area.w > level.width || area.y + area.h > level.height) {
      fail(s, "area_outside_level", [...at, "areas", j]);
    }
  });
  level.placements.forEach((placement, j) => {
    const path = [...at, "placements", j];
    requireDef(s, placement.def, [...path, "def"]);
    if (!insideLevel(level, placement.x, placement.y)) {
      fail(s, "position_outside_level", path);
    }
  });
  level.spawners.forEach((spawner, j) => {
    const path = [...at, "spawners", j];
    requireDef(s, spawner.def, [...path, "def"]);
    if (!insideLevel(level, spawner.x, spawner.y)) {
      fail(s, "position_outside_level", path);
    }
  });
}

function insideLevel(level: Level, x: number, y: number): boolean {
  return x < level.width && y < level.height;
}

// ----- stage 5: size gate (only when every earlier stage passed) -----

// A size function that throws, or returns anything but a non-negative safe integer, fails the gate
// once, without a size to compare.
function readSize(measure: () => number): number | undefined {
  try {
    const size = measure();
    return Number.isSafeInteger(size) && size >= 0 ? size : undefined;
  } catch {
    return undefined;
  }
}

function sizeStage(recipe: Recipe, ctx: EditContext): EditError[] {
  const decompressed = readSize(() => ctx.sizeFns.decompressed(recipe));
  const encoded = readSize(() => ctx.sizeFns.encoded(recipe));
  if (decompressed === undefined || encoded === undefined) {
    return [editError("size_function_failed", [])];
  }
  const out: EditError[] = [];
  if (decompressed > ctx.limits.cartridgeDecompressedMax) {
    out.push(editError("decompressed_too_large", []));
  }
  if (encoded > ctx.limits.cartridgeCompressedMax) {
    out.push(editError("encoded_too_large", []));
  }
  return out;
}
