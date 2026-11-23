import { CONTROL_ABILITIES, FIXED_RANGES, type Recipe, SCHEMA_LIMITS } from "@retrogenie/schema";
import { type AssetLibrary, type TileRole, tilesForRole } from "../asset-library";
import { COUNTED_ARCHETYPES, type DirectorForm, type Extra, type Pace } from "../director";
import type { SettingDef } from "../settings";
import type { GenreDef, ResolvedArt, SlotName } from "./types";

// Pure helpers that every genre uses. Each returns edit ops (plain objects) computed from the base
// template, never from the recipe the ops will build, so the genre can list them in any order as
// long as two helpers never touch the same path.

type Behavior = Recipe["entityDefs"][number]["behaviors"][number];

const set = (path: readonly (string | number)[], value: unknown): unknown => ({
  type: "set",
  path,
  value,
});

const SLOT_NAMES: readonly SlotName[] = ["hero", "good", "bad", "shot"];

export function artOps(def: GenreDef, art: ResolvedArt): unknown[] {
  const ops: unknown[] = [];
  for (const name of SLOT_NAMES) {
    const spec = def.slots[name];
    const sprite = art[name];
    if (spec === undefined || sprite === null) continue;
    for (const slot of spec.artSlots) ops.push({ type: "swap_art", slot, sprite });
  }
  return ops;
}

export function skinOps(setting: SettingDef): unknown[] {
  return [
    set(["skin", "palette"], setting.palette),
    set(["skin", "labelStyle"], setting.labelStyle),
  ];
}

export const titleOp = (title: string): unknown => set(["title"], title);

export function counterLabelOp(base: Recipe, label: string): unknown[] {
  const first = base.counters[0];
  return first === undefined ? [] : [set(["counters", first.id, "label"], label)];
}

// ----- pace -----

const PACE_RATIO: Readonly<Record<Pace, readonly [number, number]>> = {
  calm: [3, 4],
  normal: [1, 1],
  wild: [13, 10],
};

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

// Integer math, rounding half away from zero. A speed that was not 0 never becomes 0, so a slow
// thing never freezes and a falling thing keeps falling.
export function scaleBy(value: number, pace: Pace): number {
  if (value === 0) return 0;
  const [n, d] = PACE_RATIO[pace];
  const sign = value > 0 ? 1 : -1;
  const scaled = Math.trunc((value * n + sign * Math.floor(d / 2)) / d);
  return scaled === 0 ? sign : scaled;
}

// Frames go the other way: a faster game spawns more often.
export function scaleFrames(frames: number, pace: Pace): number {
  const [n, d] = PACE_RATIO[pace];
  return clamp(Math.trunc((frames * d + Math.floor(n / 2)) / n), 1, SCHEMA_LIMITS.timerFramesMax);
}

const velocity = (value: number, pace: Pace): number =>
  clamp(scaleBy(value, pace), FIXED_RANGES.velocity.min, FIXED_RANGES.velocity.max);
const speed = (value: number, pace: Pace): number =>
  clamp(scaleBy(value, pace), FIXED_RANGES.speed.min, FIXED_RANGES.speed.max);

export function scaleBehavior(behavior: Behavior, pace: Pace): Behavior {
  switch (behavior.type) {
    case "drift":
      return { ...behavior, vx: velocity(behavior.vx, pace), vy: velocity(behavior.vy, pace) };
    case "patrol":
      return { ...behavior, speed: speed(behavior.speed, pace) };
    case "seek":
    case "flee":
      return { ...behavior, speed: speed(behavior.speed, pace) } as Behavior;
    case "bounce":
      return { ...behavior, vx: velocity(behavior.vx, pace), vy: velocity(behavior.vy, pace) };
    case "shoot":
      return {
        ...behavior,
        speed: clamp(scaleBy(behavior.speed, pace), 0, FIXED_RANGES.velocity.max),
      };
    default:
      return behavior;
  }
}

// Hazards and collectibles move at the game's pace. The hero, its shots and neutral things do not.
export function paceOps(base: Recipe, pace: Pace): unknown[] {
  if (pace === "normal") return [];
  const ops: unknown[] = [];
  for (const def of base.entityDefs) {
    if (def.role !== "hazard" && def.role !== "collectible") continue;
    if (def.behaviors.length === 0) continue;
    ops.push(
      set(
        ["entityDefs", def.id, "behaviors"],
        def.behaviors.map((behavior) => scaleBehavior(behavior, pace)),
      ),
    );
  }
  for (const level of base.levels) {
    for (const spawner of level.spawners) {
      ops.push(
        set(
          ["levels", level.id, "spawners", spawner.id, "everyFrames"],
          scaleFrames(spawner.everyFrames, pace),
        ),
      );
    }
  }
  return ops;
}

// ----- extras -----

export const TIMER_FRAMES = 5_400;
const DASH_SPEED = 768;
const DASH_FRAMES = 8;

export function extrasOps(base: Recipe, extras: readonly Extra[]): unknown[] {
  const ops: unknown[] = [];
  const abilities = [...base.player.abilities];
  const allowed = CONTROL_ABILITIES[base.player.control];
  for (const extra of extras) {
    if (extra === "double_jump") {
      if (abilities.includes("jump") && !abilities.includes("double_jump")) {
        if (allowed.includes("double_jump")) abilities.push("double_jump");
      }
    } else if (extra === "dash") {
      // Dash and shoot both use B, so a player has only one of them.
      if (!abilities.includes("dash") && !abilities.includes("shoot") && allowed.includes("dash")) {
        abilities.push("dash");
        ops.push(
          set(["player", "dashSpeed"], DASH_SPEED),
          set(["player", "dashFrames"], DASH_FRAMES),
        );
      }
    } else if (extra === "low_gravity") {
      ops.push(set(["world", "gravity"], lowGravity(base.world.gravity)));
      // A rule that sets the gravity would put the old value back.
      for (const rule of base.rules) {
        rule.actions.forEach((action, index) => {
          if (action.type === "set_gravity" && action.gravity > 0) {
            ops.push(
              set(["rules", rule.id, "actions", index], {
                ...action,
                gravity: lowGravity(action.gravity),
              }),
            );
          }
        });
      }
    } else if (extra === "timer") {
      if (!base.loseGoals.some((goal) => goal.type === "timer_out")) {
        ops.push(
          set(["loseGoals"], [...base.loseGoals, { type: "timer_out", frames: TIMER_FRAMES }]),
        );
      }
    }
  }
  if (abilities.length !== base.player.abilities.length) {
    ops.push(set(["player", "abilities"], abilities));
  }
  return ops;
}

const lowGravity = (gravity: number): number => Math.trunc((gravity * 3 + 2) / 5);

// ----- goal -----

export function goalOps(base: Recipe, form: DirectorForm): unknown[] {
  if (!COUNTED_ARCHETYPES.includes(form.archetype)) return [];
  const first = base.counters[0];
  if (first === undefined) return [];
  return [set(["winGoals"], [{ type: "reach_counter", counter: first.id, value: form.goalCount }])];
}

// ----- texts -----

export const TEXT_MAX = 20;

export interface GameTexts {
  // The game_start text: how to play.
  readonly start: string;
  // Rule id to text, for the rules whose show_text says something of its own.
  readonly byRule: Readonly<Record<string, string>>;
  // Any other show_text.
  readonly other: string;
}

// Printable ASCII only, at most TEXT_MAX characters, cut at a word when there is one.
export function fitText(text: string, fallback = "Good luck!"): string {
  let plain = "";
  for (const ch of text) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) plain += ch;
  }
  plain = plain.replace(/\s+/g, " ").trim();
  if (plain.length > TEXT_MAX) {
    const head = plain.slice(0, TEXT_MAX);
    const space = head.lastIndexOf(" ");
    plain = (space > 8 ? head.slice(0, space) : head).trim();
  }
  return plain === "" ? fallback : plain;
}

export function textOps(base: Recipe, texts: GameTexts): unknown[] {
  const ops: unknown[] = [];
  for (const rule of base.rules) {
    rule.actions.forEach((action, index) => {
      if (action.type !== "show_text") return;
      const text =
        texts.byRule[rule.id] ?? (rule.trigger.type === "game_start" ? texts.start : texts.other);
      ops.push(set(["rules", rule.id, "actions", index], { ...action, text: fitText(text) }));
    });
  }
  return ops;
}

// Words that belong to the haunted look. A text that still has one must not appear in a game that
// is not set in the graveyard, a castle or the night.
export const SPOOKY_WORDS: readonly string[] = [
  "ghost",
  "haunted",
  "pumpkin",
  "spook",
  "bat",
  "grave",
  "tomb",
  "candle",
  "witch",
  "zombie",
  "skeleton",
  "bones",
  "crypt",
  "boo",
  "wisp",
  "rotten",
  "wilted",
];

export const SPOOKY_SETTINGS: readonly string[] = ["graveyard", "castle", "night"];

export function hasSpookyWord(text: string): boolean {
  const lowered = text.toLowerCase();
  return SPOOKY_WORDS.some((word) => lowered.includes(word));
}

// "frog" to "Frog". For texts built from the player's nouns.
export const capitalize = (noun: string): string =>
  noun === "" ? noun : `${noun.charAt(0).toUpperCase()}${noun.slice(1)}`;

// ----- tile reskin -----
// Gives the base's ground, walls and floor the look of the setting. Each tile asset that has a role
// takes the rows of a tile of that role from the setting's tileset (the seed picks among several).
// The asset id stays, so levels, legends and solidTiles are untouched. A role the tileset lacks
// keeps the old rows.
export function reskinTiles(
  recipe: Recipe,
  setting: SettingDef,
  library: AssetLibrary,
  tileRoles: Readonly<Record<string, TileRole>>,
  seed: number,
): Recipe {
  const next = structuredClone(recipe);
  const taken = new Map<TileRole, number>();
  for (const asset of next.assets) {
    if (asset.kind !== "tile") continue;
    const role = tileRoles[asset.id];
    if (role === undefined) continue;
    const choices = tilesForRole(library, setting.tileset, role);
    if (choices.length === 0) continue;
    const nth = taken.get(role) ?? 0;
    taken.set(role, nth + 1);
    const rows = library.tiles.get(choices[(seed + nth) % choices.length] ?? "");
    if (rows !== undefined) asset.rows = [...rows];
  }
  return next;
}
