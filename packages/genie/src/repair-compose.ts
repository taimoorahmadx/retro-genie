import { KIND_BEHAVIORS, KIND_ROLES, SCHEMA_LIMITS } from "@retrogenie/schema";

// Auto-repair for a compact compose recipe. A small model gets the same few details wrong again and
// again: an entity size that differs from its sprite, a coin with no reward, a row one character
// short, a missing id. Each one is fixable by code, and asking the model again costs a whole call
// and often repeats the mistake. This runs before validation, so a repaired recipe still goes
// through the full validator: repair can remove a failure, never hide one.
// Pure and total: hostile input comes back unchanged where it cannot be understood, never throws.

type Obj = Record<string, unknown>;

const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isInt = (value: unknown): value is number => Number.isInteger(value);

const clampInt = (value: unknown, min: number, max: number, fallback: number): number =>
  isInt(value) ? Math.min(max, Math.max(min, value as number)) : fallback;

const cut = (value: unknown, max: number): unknown =>
  typeof value === "string" ? [...value].slice(0, max).join("") : value;

// Art slot id to the pixel size of the sprite it uses (8 or 16).
export type SlotSizes = ReadonlyMap<string, 8 | 16>;

export interface RepairInput {
  readonly player: unknown;
  readonly counters: unknown;
  readonly entityDefs: unknown;
  readonly rules: unknown;
  readonly levels: readonly Obj[];
}

const repairCounters = (counters: unknown): void => {
  if (!Array.isArray(counters)) return;
  for (const counter of counters) {
    if (isObj(counter)) counter.label = cut(counter.label, SCHEMA_LIMITS.counterLabelMax);
  }
};

const repairEntityDef = (def: Obj, sizes: SlotSizes, firstCounter: string | null): void => {
  const kind = typeof def.kind === "string" ? def.kind : null;
  const allowedRoles = kind === null ? undefined : (KIND_ROLES as Obj)[kind];
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    if (!allowedRoles.includes(def.role)) {
      // A harmful thing stays harmful when the kind allows it. Otherwise the kind's first role.
      const wasHarmful = isInt(def.damage) && def.damage >= 1;
      def.role = wasHarmful && allowedRoles.includes("hazard") ? "hazard" : allowedRoles[0];
    }
  }
  const slotSize = typeof def.artSlot === "string" ? sizes.get(def.artSlot) : undefined;
  if (slotSize !== undefined) def.size = slotSize;

  // The role decides damage and reward: only a hazard hurts, and only a collectible coin pays.
  const hazard = def.role === "hazard";
  def.damage = hazard ? clampInt(def.damage, 1, SCHEMA_LIMITS.healthMax, 1) : 0;
  const paysCoin = kind === "coin" && def.role === "collectible";
  if (!paysCoin) {
    def.reward = null;
  } else if (!isObj(def.reward)) {
    def.reward = firstCounter === null ? null : { counter: firstCounter, amount: 1 };
  } else if (firstCounter !== null && typeof def.reward.counter !== "string") {
    def.reward = { counter: firstCounter, amount: clampInt(def.reward.amount, 0, 999_999, 1) };
  }
  if (!isInt(def.health) || (def.health as number) < 1) def.health = 1;
  if (typeof def.gravity !== "boolean") def.gravity = false;

  // Behaviors: only the ones the kind allows, at most three, and seek or flee need a target.
  const allowed = kind === null ? undefined : (KIND_BEHAVIORS as Obj)[kind];
  if (Array.isArray(def.behaviors)) {
    def.behaviors = def.behaviors
      .filter((behavior) => isObj(behavior) && typeof behavior.type === "string")
      .filter((behavior) => !Array.isArray(allowed) || allowed.includes((behavior as Obj).type))
      .filter((behavior) => {
        const type = (behavior as Obj).type;
        return !(type === "seek" || type === "flee") || isObj((behavior as Obj).target);
      })
      .slice(0, SCHEMA_LIMITS.behaviorsPerEntityMax);
  } else {
    def.behaviors = [];
  }
  // A solid thing never moves or falls.
  if (def.role === "solid") {
    def.gravity = false;
    def.behaviors = [];
  }
};

// The character a missing or wrong cell becomes: the most common one in the level, which is the
// floor or the sky in nearly every map.
const fillChar = (rows: readonly string[], legend: ReadonlySet<string>): string | null => {
  const counts = new Map<string, number>();
  for (const row of rows) {
    for (const ch of row) {
      if (legend.has(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    }
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [ch, count] of counts) {
    if (count > bestCount) {
      best = ch;
      bestCount = count;
    }
  }
  return best ?? [...legend][0] ?? null;
};

const withIds = (list: unknown, prefix: string): void => {
  if (!Array.isArray(list)) return;
  const seen = new Set<string>();
  for (const item of list) {
    if (isObj(item) && typeof item.id === "string") seen.add(item.id);
  }
  let n = 1;
  for (const item of list) {
    if (!isObj(item) || typeof item.id === "string") continue;
    while (seen.has(`${prefix}${n}`)) n += 1;
    item.id = `${prefix}${n}`;
    seen.add(`${prefix}${n}`);
  }
};

const repairLevel = (level: Obj): void => {
  const width = clampInt(level.width, 1, SCHEMA_LIMITS.levelWidthMax, 20);
  const height = clampInt(level.height, 1, SCHEMA_LIMITS.levelHeightMax, 18);
  level.width = width;
  level.height = height;

  const legend = new Set<string>();
  if (Array.isArray(level.legend)) {
    for (const entry of level.legend) {
      if (isObj(entry) && typeof entry.ch === "string") legend.add(entry.ch);
    }
  }
  if (Array.isArray(level.rows) && legend.size > 0) {
    const rows = level.rows.filter((row): row is string => typeof row === "string");
    const fill = fillChar(rows, legend);
    if (fill !== null) {
      const fixed = rows.slice(0, height).map((row) => {
        const cells = [...row].map((ch) => (legend.has(ch) ? ch : fill));
        while (cells.length < width) cells.push(fill);
        return cells.slice(0, width).join("");
      });
      while (fixed.length < height) fixed.push(fill.repeat(width));
      level.rows = fixed;
    }
  }

  // Things placed outside the map are moved to its edge, so a miscounted coordinate is not fatal.
  const clampPoint = (point: unknown): void => {
    if (!isObj(point)) return;
    point.x = clampInt(point.x, 0, width - 1, 0);
    point.y = clampInt(point.y, 0, height - 1, 0);
  };
  clampPoint(level.start);
  for (const key of ["placements", "areas", "spawners"] as const) {
    const list = level[key];
    if (Array.isArray(list)) list.forEach(clampPoint);
  }
  withIds(level.placements, "p");
  withIds(level.areas, "a");
  withIds(level.spawners, "s");
  if (!Array.isArray(level.areas)) level.areas = [];
  if (!Array.isArray(level.placements)) level.placements = [];
  if (!Array.isArray(level.spawners)) level.spawners = [];
};

const repairRules = (rules: unknown): void => {
  if (!Array.isArray(rules)) return;
  withIds(rules, "r");
  for (const rule of rules) {
    if (!isObj(rule)) continue;
    // The condition key is always present. A model that has no condition often leaves it out.
    if (!Object.hasOwn(rule, "condition")) rule.condition = null;
    if (Array.isArray(rule.actions)) {
      const actions: unknown[] = rule.actions.slice(0, SCHEMA_LIMITS.actionsPerRuleMax);
      rule.actions = actions;
      for (const action of actions) {
        if (isObj(action) && action.type === "show_text") {
          action.text = cut(action.text, SCHEMA_LIMITS.textLengthMax);
        }
      }
    }
  }
};

// Edits the parsed compact data in place. The caller passes its own clone, so the model's reply
// object is never changed (requirement 3.10).
export function repairCompose(input: RepairInput, sizes: SlotSizes): void {
  repairCounters(input.counters);
  const counters = Array.isArray(input.counters) ? input.counters : [];
  const first = counters.find((counter) => isObj(counter) && typeof counter.id === "string");
  const firstCounter = isObj(first) ? (first.id as string) : null;

  if (isObj(input.player)) {
    const slot = input.player.artSlot;
    const size = typeof slot === "string" ? sizes.get(slot) : undefined;
    if (size !== undefined) input.player.size = size;
  }
  if (Array.isArray(input.entityDefs)) {
    for (const def of input.entityDefs) {
      if (isObj(def)) repairEntityDef(def, sizes, firstCounter);
    }
  }
  repairRules(input.rules);
  for (const level of input.levels) repairLevel(level);
}

// ----- near-miss ids -----
// A model that cannot find the id it wants invents a close one ("skeleton.hero", "grass_tile").
// The closest real id by shared words is used instead. Words come from the id itself and from the
// candidate's tags. Returns null when nothing shares a word, so a wild guess still fails loudly.
const words = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "");

export interface IdCandidate {
  readonly id: string;
  readonly tags: readonly string[];
}

export function closestId(wanted: string, candidates: readonly IdCandidate[]): string | null {
  const exact = candidates.find((candidate) => candidate.id.toLowerCase() === wanted.toLowerCase());
  if (exact !== undefined) return exact.id;
  const wantedWords = new Set(words(wanted));
  let best: string | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    const own = new Set([...words(candidate.id), ...candidate.tags.flatMap(words)]);
    let score = 0;
    for (const word of wantedWords) if (own.has(word)) score += 1;
    // The group prefix ("forest.") is a weaker hint than the part after it.
    const name = words(candidate.id.slice(candidate.id.indexOf(".") + 1));
    for (const word of name) if (wantedWords.has(word)) score += 1;
    if (score > bestScore) {
      best = candidate.id;
      bestScore = score;
    }
  }
  return best;
}
