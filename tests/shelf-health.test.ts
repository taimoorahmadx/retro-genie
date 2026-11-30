// Shelf health: every game in templates/shelf/ must be valid, boot on every level, and meet the
// content bar and the D-106 budgets. The list of games starts empty and grows by one id per
// shelf-game task (5.2 to 5.7), together with its WAVE1 row, so the first test below fails until
// the recipe file exists.
// Spec: arcade-shelf, task 3.1. Requirements 1.1 to 1.5, 2.1 to 2.5, 3.1; design C1, C10, D-105, D-106.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cartridgeSizeFns } from "@retrogenie/cartridge";
import {
  type ControlStyle,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import {
  bootRun,
  difficultyKnobs,
  INPUT_LOGS,
  playerArtKey,
  readRecipeDir,
  SHELF_BUDGET,
  startAtLevel,
  storyRuleFor,
} from "./health-kit";

const SHELF_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "templates", "shelf");
const FRAMES = 600;

// The Wave 1 ids that must exist. Task 5.7 leaves exactly the six ids of R3.1 here.
const EXPECTED_SHELF: readonly string[] = [
  "haunted-forest",
  "crypt-crawler",
  "pumpkin-patch",
  "ghost-flap",
  "graveyard-dash",
  "candy-muncher",
  "star-blaster",
];

// One row per expected game: the control style, the level count (each game picks its own, 1 to 8), and a mechanic probe that
// asserts with `expect` on the validated recipe (R3.2 to R3.7).
interface Wave1Row {
  readonly control: ControlStyle;
  readonly levels: number;
  readonly probe: (recipe: ValidRecipe) => void;
}
const WAVE1: Readonly<Record<string, Wave1Row>> = {
  // Star Blaster (spec star-blaster, D-126): a fixed-screen vertical shooter. The ship fires
  // straight up, aliens shoot down, and level 3 ends with a six-health Mothership.
  "star-blaster": {
    control: "four_way",
    levels: 3,
    probe: (recipe) => {
      expect(recipe.player.aim).toBe("up");
      expect(recipe.player.abilities).toEqual(["shoot"]);
      expect(recipe.world.gravity).toBe(0);
      const boss = recipe.entityDefs.find((def) => def.id === "mothership");
      expect(boss?.health).toBe(6);
      expect(boss?.role).toBe("hazard");
      const shooters = recipe.entityDefs.filter((def) =>
        def.behaviors.some((b) => b.type === "shoot" && b.dir === "down"),
      );
      expect(shooters.length, "aliens that shoot down").toBeGreaterThanOrEqual(2);
      const lastLevel = recipe.levels[2];
      expect(lastLevel?.placements.some((p) => p.def === "mothership")).toBe(true);
      expect(
        recipe.rules.some(
          (rule) =>
            rule.trigger.type === "entity_destroyed" &&
            rule.actions.some((action) => action.type === "win"),
        ),
        "destroying the boss wins",
      ).toBe(true);
    },
  },
  // R3.2: a feather item whose touch rule turns double_jump on; the player starts with jump only.
  "haunted-forest": {
    control: "platform",
    levels: 5,
    probe: (recipe) => {
      expect(recipe.player.abilities).toContain("jump");
      expect(recipe.player.abilities).not.toContain("double_jump");
      const featherRules = recipe.rules.filter(
        (rule) =>
          rule.trigger.type === "touch" &&
          rule.trigger.b.match === "def" &&
          rule.trigger.b.def.includes("feather") &&
          rule.actions.some(
            (action) =>
              action.type === "toggle_ability" && action.ability === "double_jump" && action.on,
          ),
      );
      expect(featherRules.length, "a feather touch rule turns double_jump on").toBeGreaterThan(0);
      for (const rule of featherRules) {
        if (rule.trigger.type !== "touch" || rule.trigger.b.match !== "def") continue;
        const featherDef = rule.trigger.b.def;
        expect(rule.trigger.a.match).toBe("player");
        expect(recipe.entityDefs.find((def) => def.id === featherDef)?.kind).toBe("item");
        const placed = recipe.levels.some((level) =>
          level.placements.some((placement) => placement.def === featherDef),
        );
        expect(placed, "the feather is placed in at least one level").toBe(true);
      }
      // R3.2: levels are 96 x 18.
      for (const level of recipe.levels) {
        expect([level.width, level.height]).toEqual([96, 18]);
      }
    },
  },
  // R3.3: dash, keys and doors through has_item, wandering and seeking ghosts, and a phase potion
  // whose 300-frame effect is ended by a clock entity (D-107).
  "crypt-crawler": {
    control: "four_way",
    levels: 6,
    probe: (recipe) => {
      expect(recipe.player.abilities).toContain("dash");
      expect(recipe.player.abilities).not.toContain("phase");
      // Floors are 20 x 18.
      for (const level of recipe.levels) {
        expect([level.width, level.height]).toEqual([20, 18]);
      }
      const placedAnywhere = (defId: string): boolean =>
        recipe.levels.some((level) => level.placements.some((p) => p.def === defId));

      // Door probe: a door def is placed, a key def is placed, and a touch rule on the door is
      // guarded by has_item naming a key def.
      const keyDefs = recipe.entityDefs.filter((def) => def.kind === "key").map((def) => def.id);
      const doorDefs = recipe.entityDefs.filter((def) => def.kind === "door").map((def) => def.id);
      expect(keyDefs.length, "a key def").toBeGreaterThan(0);
      expect(doorDefs.length, "a door def").toBeGreaterThan(0);
      expect(keyDefs.some(placedAnywhere), "a key is placed").toBe(true);
      expect(doorDefs.some(placedAnywhere), "a door is placed").toBe(true);
      const doorRules = recipe.rules.filter(
        (rule) =>
          rule.trigger.type === "touch" &&
          rule.condition !== null &&
          rule.condition.type === "has_item" &&
          keyDefs.includes(rule.condition.item),
      );
      expect(doorRules.length, "a touch rule guarded by has_item on a key def").toBeGreaterThan(0);

      // Ghost probe: ghosts wander, and ghosts seek the player.
      const ghostDefs = recipe.entityDefs.filter((def) => def.kind === "ghost");
      expect(ghostDefs.length, "a ghost def").toBeGreaterThan(0);
      expect(ghostDefs.some((def) => def.behaviors.some((b) => b.type === "wander"))).toBe(true);
      const seekers = ghostDefs.filter((def) =>
        def.behaviors.some((b) => b.type === "seek" && b.target.match === "player"),
      );
      expect(seekers.length, "a ghost def that seeks the player").toBeGreaterThan(0);
      expect(
        ghostDefs.some((def) => placedAnywhere(def.id)),
        "a ghost is placed",
      ).toBe(true);

      // Potion and clock probe (D-107).
      const potionRules = recipe.rules.filter(
        (rule) =>
          rule.trigger.type === "touch" &&
          rule.actions.some((a) => a.type === "toggle_ability" && a.ability === "phase" && a.on),
      );
      expect(potionRules.length, "a touch rule turns phase on").toBeGreaterThan(0);
      for (const rule of potionRules) {
        if (rule.trigger.type !== "touch") continue;
        const sides = [rule.trigger.a, rule.trigger.b];
        expect(sides.some((side) => side.match === "player")).toBe(true);
        const potionIds = sides.flatMap((side) => (side.match === "def" ? [side.def] : []));
        expect(potionIds.length, "the potion is matched by def").toBe(1);
        expect(potionIds.some(placedAnywhere), "the potion is placed").toBe(true);

        const spawned = rule.actions.flatMap((a) => (a.type === "spawn" ? [a.def] : []));
        const clockId = spawned.find((defId) =>
          recipe.entityDefs.some(
            (def) =>
              def.id === defId &&
              def.behaviors.some((b) => b.type === "lifetime" && b.frames === 300),
          ),
        );
        expect(clockId, "the potion rule spawns a clock def with lifetime 300").toBeDefined();
        const ender = recipe.rules.filter(
          (other) =>
            other.trigger.type === "entity_destroyed" &&
            other.trigger.who.match === "def" &&
            other.trigger.who.def === clockId &&
            other.actions.some(
              (a) => a.type === "toggle_ability" && a.ability === "phase" && !a.on,
            ),
        );
        expect(ender.length, "an entity_destroyed rule on the clock turns phase off").toBe(1);
      }
    },
  },
  // R3.4: a catcher with no gravity. Three kinds of pumpkin fall from spawners: good (+1 score),
  // rotten (-1 health on touch), golden (+5 score). It is one endless level: spawners start at
  // staggered times, so the rain gets busier the longer you last. Score 300 wins; losing is the usual end.
  "pumpkin-patch": {
    control: "platform",
    levels: 1,
    probe: (recipe) => {
      expect(recipe.world.gravity, "the catcher has no world gravity").toBe(0);
      // The level is 20 x 18.
      for (const level of recipe.levels) {
        expect([level.width, level.height]).toEqual([20, 18]);
      }

      // The pumpkin defs are the defs that spawners make.
      const spawnedIds = new Set(
        recipe.levels.flatMap((level) => level.spawners.map((spawner) => spawner.def)),
      );
      const pumpkins = recipe.entityDefs.filter((def) => spawnedIds.has(def.id));
      expect(pumpkins.length, "at least three spawned pumpkin defs").toBeGreaterThanOrEqual(3);

      const scoreReward = (amount: number) =>
        pumpkins.filter(
          (def) =>
            def.role === "collectible" &&
            def.reward !== null &&
            def.reward.counter === recipe.counters[0]?.id &&
            def.reward.amount === amount,
        );
      expect(scoreReward(1).length, "a good pumpkin gives +1 score").toBeGreaterThan(0);
      expect(scoreReward(5).length, "a golden pumpkin gives +5 score").toBeGreaterThan(0);
      expect(
        pumpkins.filter((def) => def.role === "hazard" && def.damage === 1).length,
        "a rotten pumpkin is a hazard that costs 1 health",
      ).toBeGreaterThan(0);

      // The three effects differ: good, golden, and rotten are three different defs.
      const effects = new Set(
        pumpkins.map((def) =>
          JSON.stringify([def.role, def.damage, def.reward?.counter ?? null, def.reward?.amount]),
        ),
      );
      expect(effects.size, "three different pumpkin effects").toBeGreaterThanOrEqual(3);

      // Endless ramp: one level, spawners that start at different times (the later ones are the
      // pressure), and at least one hazard spawner that starts after the first pumpkin falls.
      expect(recipe.levels).toHaveLength(1);
      const spawners = recipe.levels[0]?.spawners ?? [];
      for (const spawner of spawners) expect(Number.isFinite(spawner.everyFrames)).toBe(true);
      const starts = new Set(spawners.map((spawner) => spawner.startFrames));
      expect(starts.size, "spawners start at staggered times").toBeGreaterThanOrEqual(3);
      const hazardIds = new Set(
        pumpkins.filter((def) => def.role === "hazard").map((def) => def.id),
      );
      const lateHazard = spawners.some(
        (spawner) => hazardIds.has(spawner.def) && spawner.startFrames >= 1200,
      );
      expect(lateHazard, "a hazard spawner joins late (20 s or more in)").toBe(true);
    },
  },
  // R3.5: a flapping ghost. Candles are collectibles, bats are hazards, and every level has
  // tombstone walls (solid tiles) with a gap the ghost can fly through. It is one endless level
  // that wraps (D-108): each lap refreshes the candles, and score 300 wins.
  "ghost-flap": {
    control: "flap",
    levels: 1,
    probe: (recipe) => {
      expect(recipe.world.gravity, "flap needs gravity to flap against").toBeGreaterThan(0);
      expect(recipe.world.wrap, "the endless course loops").toBe(true);

      const candle = recipe.entityDefs.find((def) => def.id.includes("candle"));
      expect(candle, "a candle def").toBeDefined();
      expect(candle?.role).toBe("collectible");
      expect(candle?.reward?.counter).toBe(recipe.counters[0]?.id);
      expect(candle?.reward?.amount ?? 0).toBeGreaterThan(0);

      const bat = recipe.entityDefs.find((def) => def.id.includes("bat"));
      expect(bat, "a bat def").toBeDefined();
      expect(bat?.role).toBe("hazard");
      expect(bat?.damage ?? 0).toBeGreaterThan(0);

      for (const [n, level] of recipe.levels.entries()) {
        // R3.5: levels are 80 x 18.
        expect([level.width, level.height], `level ${n} size`).toEqual([80, 18]);

        const placedDefs = new Set(level.placements.map((placement) => placement.def));
        expect(
          candle !== undefined && placedDefs.has(candle.id),
          `level ${n} places a candle`,
        ).toBe(true);
        expect(bat !== undefined && placedDefs.has(bat.id), `level ${n} places a bat`).toBe(true);

        // Tombstone walls are solid tiles. Read each column as solid or open.
        const solidTiles = new Set(level.solidTiles);
        const solidGlyphs = new Set(
          level.legend.filter((entry) => solidTiles.has(entry.tile)).map((entry) => entry.ch),
        );
        const rows = level.rows.map((row) => [...row]);
        const wallColumns: number[] = [];
        for (let x = 0; x < level.width; x++) {
          const column = rows.map((row) => solidGlyphs.has(row[x] ?? ""));
          if (!column.some(Boolean)) continue;
          wallColumns.push(x);
          // A column holding tombstone tiles must leave a gap of at least 2 open rows in a row,
          // so the ghost (8 px, one tile) can pass; a sealed column makes the level unwinnable.
          let run = 0;
          let longest = 0;
          for (const solid of column) {
            run = solid ? 0 : run + 1;
            longest = Math.max(longest, run);
          }
          expect(
            longest,
            `level ${n} column ${x}: a gap of 2 or more open rows`,
          ).toBeGreaterThanOrEqual(2);
        }
        expect(wallColumns.length, `level ${n} has tombstone walls`).toBeGreaterThan(0);
        // At least one wall column is a real wall: it has solid tiles and an open gap too.
        expect(
          wallColumns.some((x) => rows.some((row) => !solidGlyphs.has(row[x] ?? ""))),
          `level ${n} has a wall with a gap`,
        ).toBe(true);
      }
    },
  },
  // R3.6: an endless runner in the Chrome Dino style (D-108). The player runs by itself and A
  // jumps. One level of 112 x 18 that wraps. Spikes are standing hazards with no behaviors (the
  // scroll is their motion), coins add to the score, and the floor has gaps (pits). Score 300 to
  // 999 wins, with the only win sound; the level never changes.
  "graveyard-dash": {
    control: "auto_run",
    levels: 1,
    probe: (recipe) => {
      expect(recipe.player.abilities).toContain("jump");
      expect(recipe.world.gravity, "a runner has gravity, so the bottom is a pit").toBeGreaterThan(
        0,
      );
      expect(recipe.world.wrap, "the endless run loops").toBe(true);

      const level = recipe.levels[0];
      expect(level).toBeDefined();
      if (level === undefined) return;
      expect([level.width, level.height]).toEqual([112, 18]);
      const placed = new Set(level.placements.map((placement) => placement.def));

      // Spike probe: a standing hazard of kind enemy, with no behaviors, placed in the level.
      const spikes = recipe.entityDefs.filter(
        (def) => def.kind === "enemy" && def.role === "hazard" && def.behaviors.length === 0,
      );
      expect(spikes.length, "a spike def: kind enemy, role hazard, no behaviors").toBeGreaterThan(
        0,
      );
      expect(
        spikes.some((def) => placed.has(def.id)),
        "a spike is placed",
      ).toBe(true);
      for (const spike of spikes) expect(spike.damage).toBeGreaterThan(0);

      // Coin probe: a collectible coin that adds to the first counter (the score), placed.
      const coins = recipe.entityDefs.filter(
        (def) => def.kind === "coin" && def.role === "collectible",
      );
      expect(coins.length, "a coin def").toBeGreaterThan(0);
      expect(
        coins.some(
          (def) =>
            placed.has(def.id) &&
            def.reward !== null &&
            def.reward.counter === recipe.counters[0]?.id &&
            def.reward.amount > 0,
        ),
        "a placed coin adds to the first counter",
      ).toBe(true);

      // Floor gap probe. The ground row is the topmost row with solid tiles in at least half of
      // its columns. A gap is a column where that row has no solid tile.
      const solidTiles = new Set(level.solidTiles);
      const solidGlyphs = new Set(
        level.legend.filter((entry) => solidTiles.has(entry.tile)).map((entry) => entry.ch),
      );
      const rows = level.rows.map((row) => [...row]);
      const groundRow = rows.findIndex(
        (row) => row.filter((glyph) => solidGlyphs.has(glyph)).length * 2 >= level.width,
      );
      expect(groundRow, "a ground row of solid tiles").toBeGreaterThanOrEqual(0);
      const gapColumns: number[] = [];
      for (let x = 0; x < level.width; x++) {
        if (!solidGlyphs.has(rows[groundRow]?.[x] ?? "")) gapColumns.push(x);
      }
      expect(gapColumns.length, "at least one floor gap").toBeGreaterThan(0);
      expect(gapColumns.length, "the floor is mostly ground").toBeLessThan(level.width / 2);

      // Win probe: exactly one rule wins, on a score between 300 and 999, and it alone plays
      // win_snd.
      const winRules = recipe.rules.filter((rule) =>
        rule.actions.some((action) => action.type === "win"),
      );
      expect(winRules, "exactly one rule with a win action").toHaveLength(1);
      const winRule = winRules[0];
      expect(winRule?.trigger.type).toBe("counter_reached");
      if (winRule?.trigger.type === "counter_reached") {
        expect(winRule.trigger.counter).toBe(recipe.counters[0]?.id);
        expect(winRule.trigger.value).toBeGreaterThanOrEqual(300);
        expect(winRule.trigger.value).toBeLessThanOrEqual(999);
      }
      const winSound = recipe.rules.filter((rule) =>
        rule.actions.some((action) => action.type === "play_sound" && action.slot === "win_snd"),
      );
      expect(winSound).toHaveLength(1);
      expect(winSound[0]?.id).toBe(winRule?.id);

      // One level only: nothing changes it. Every story text fits one 20-character row.
      const actions = recipe.rules.flatMap((rule) => rule.actions);
      expect(actions.some((action) => action.type === "change_level")).toBe(false);
      const texts = actions.flatMap((action) => (action.type === "show_text" ? [action.text] : []));
      expect(texts.length, "at least one story text").toBeGreaterThan(0);
      for (const text of texts) {
        expect([...text].length, `story text ${JSON.stringify(text)}`).toBeLessThanOrEqual(20);
      }
    },
  },
  // R3.7: a maze with no gravity. Candy is kind coin and the win is collect_all on coin. Ghosts
  // are neutral and seek the player. Two touch rules on player and ghost: with power off the
  // player loses health, with power on the ghost is destroyed and the score rises. The power
  // candy sets the power flag and spawns a clock whose entity_destroyed rule clears it (D-107).
  "candy-muncher": {
    control: "four_way",
    levels: 5,
    probe: (recipe) => {
      // Mazes are 20 x 18.
      for (const level of recipe.levels) {
        expect([level.width, level.height]).toEqual([20, 18]);
      }
      const placedAnywhere = (defId: string): boolean =>
        recipe.levels.some((level) => level.placements.some((p) => p.def === defId));

      // Sprite budget (task 5.8): 8 px candies keep one hardware sprite each, so the maze stays
      // inside the per-screen and per-line sprite limits and the ghosts are not culled.
      for (const id of ["candy", "power_candy"]) {
        const def = recipe.entityDefs.find((item) => item.id === id);
        expect(def, `a ${id} def`).toBeDefined();
        expect(def?.size, `${id} is 8 px`).toBe(8);
      }
      for (const [n, level] of recipe.levels.entries()) {
        const count = (defId: string) => level.placements.filter((p) => p.def === defId).length;
        expect(count("candy"), `level ${n} places 18 candy`).toBe(18);
        expect(count("power_candy"), `level ${n} places 2 power candy`).toBe(2);
        const ghost = level.placements.find((p) => p.id === "g1");
        expect([ghost?.x, ghost?.y], `level ${n} ghost g1 position`).toEqual([16, 15]);
        if (n <= 3) {
          const jar = level.placements.find((p) => p.def === "sweet_jar");
          expect([jar?.x, jar?.y], `level ${n} sweet_jar position`).toEqual([0, 17]);
        }
      }
      for (const id of ["clear_1", "clear_2", "clear_3", "clear_4"]) {
        const rule = recipe.rules.find((item) => item.id === id);
        expect(rule, `rule ${id}`).toBeDefined();
        expect(rule?.trigger.type).toBe("counter_reached");
        if (rule?.trigger.type === "counter_reached") {
          expect(rule.trigger.counter, `${id} counter`).toBe("candy");
          expect(rule.trigger.value, `${id} threshold`).toBe(18);
        }
      }

      // Candy probe: coin defs are placed in every level, and the win list collects all coins.
      const coinDefs = recipe.entityDefs.filter((def) => def.kind === "coin");
      expect(coinDefs.length, "a candy def of kind coin").toBeGreaterThan(0);
      for (const [n, level] of recipe.levels.entries()) {
        const placedKinds = level.placements.flatMap((placement) =>
          coinDefs.some((def) => def.id === placement.def) ? [placement.def] : [],
        );
        expect(placedKinds.length, `level ${n} places candy`).toBeGreaterThan(0);
      }
      expect(
        recipe.winGoals.some((goal) => goal.type === "collect_all" && goal.kind === "coin"),
        "win goal collect_all on coin",
      ).toBe(true);

      // Ghost probe: ghosts are neutral, seek the player, and are placed.
      const ghostDefs = recipe.entityDefs.filter((def) => def.kind === "ghost");
      expect(ghostDefs.length, "a ghost def").toBeGreaterThan(0);
      const seekers = ghostDefs.filter((def) =>
        def.behaviors.some((b) => b.type === "seek" && b.target.match === "player"),
      );
      expect(seekers.length, "a ghost def that seeks the player").toBeGreaterThan(0);
      for (const ghost of seekers) {
        expect(ghost.role, `ghost ${ghost.id} is neutral`).toBe("neutral");
      }
      expect(
        seekers.some((def) => placedAnywhere(def.id)),
        "a seeking ghost is placed",
      ).toBe(true);

      // Touch rules on player and ghost, guarded by the power flag.
      const ghostTouch = (rule: ValidRecipe["rules"][number]): boolean => {
        if (rule.trigger.type !== "touch") return false;
        const sides = [rule.trigger.a, rule.trigger.b];
        const withPlayer = sides.some((side) => side.match === "player");
        const withGhost = sides.some(
          (side) =>
            (side.match === "kind" && side.kind === "ghost") ||
            (side.match === "def" && ghostDefs.some((def) => def.id === side.def)),
        );
        return withPlayer && withGhost;
      };
      const flagRules = (value: boolean) =>
        recipe.rules.filter(
          (rule) =>
            ghostTouch(rule) &&
            rule.condition !== null &&
            rule.condition.type === "flag_is" &&
            rule.condition.flag === "power" &&
            rule.condition.value === value,
        );
      const hurtRules = flagRules(false).filter((rule) =>
        rule.actions.some((a) => a.type === "change_health" && a.amount < 0),
      );
      expect(hurtRules.length, "a ghost touch rule with power off hurts the player").toBe(1);
      const eatRules = flagRules(true).filter(
        (rule) =>
          rule.actions.some((a) => a.type === "destroy") &&
          rule.actions.some((a) => a.type === "add_counter" && a.amount > 0),
      );
      expect(eatRules.length, "a ghost touch rule with power on destroys it and scores").toBe(1);
      for (const rule of eatRules) {
        expect(
          rule.actions.some(
            (a) => a.type === "add_counter" && a.counter === recipe.counters[0]?.id,
          ),
          "the eaten ghost adds to the first counter (the score)",
        ).toBe(true);
        expect(
          rule.actions.some((a) => a.type === "change_health" && a.amount < 0),
          "eating a ghost does not hurt the player",
        ).toBe(false);
      }

      // Power candy and clock probe (D-107).
      const candyRules = recipe.rules.filter(
        (rule) =>
          rule.trigger.type === "touch" &&
          rule.actions.some((a) => a.type === "set_flag" && a.flag === "power" && a.value),
      );
      expect(candyRules.length, "a touch rule sets power on").toBeGreaterThan(0);
      for (const rule of candyRules) {
        if (rule.trigger.type !== "touch") continue;
        const sides = [rule.trigger.a, rule.trigger.b];
        expect(sides.some((side) => side.match === "player")).toBe(true);
        const candyIds = sides.flatMap((side) => (side.match === "def" ? [side.def] : []));
        expect(candyIds.length, "the power candy is matched by def").toBe(1);
        expect(candyIds.some(placedAnywhere), "the power candy is placed").toBe(true);

        const spawned = rule.actions.flatMap((a) => (a.type === "spawn" ? [a.def] : []));
        const clockId = spawned.find((defId) =>
          recipe.entityDefs.some(
            (def) => def.id === defId && def.behaviors.some((b) => b.type === "lifetime"),
          ),
        );
        expect(clockId, "the power candy rule spawns a clock def with lifetime").toBeDefined();
        const ender = recipe.rules.filter(
          (other) =>
            other.trigger.type === "entity_destroyed" &&
            other.trigger.who.match === "def" &&
            other.trigger.who.def === clockId &&
            other.actions.some((a) => a.type === "set_flag" && a.flag === "power" && !a.value),
        );
        expect(ender.length, "an entity_destroyed rule on the clock sets power off").toBe(1);
      }
    },
  },
};

const shelfFiles = readRecipeDir(SHELF_DIR);

function validate(file: string, input: unknown): ValidRecipe {
  const result = validateRecipe(input, {
    catalog: [],
    limits: SCHEMA_LIMITS,
    sizeFns: cartridgeSizeFns,
  });
  if (!result.ok) {
    const first = result.error.slice(0, 5).map((e) => `${e.code} at ${JSON.stringify(e.path)}`);
    throw new Error(`${file}: validateRecipe failed: ${first.join("; ")}`);
  }
  return result.value;
}

function hasWinAndLose(recipe: ValidRecipe): { win: boolean; lose: boolean } {
  const actions = recipe.rules.flatMap((rule) => rule.actions.map((action) => action.type));
  return {
    win: recipe.winGoals.length > 0 || actions.includes("win"),
    lose: recipe.loseGoals.length > 0 || actions.includes("lose"),
  };
}

describe("arcade shelf: the expected set", () => {
  it("the files of templates/shelf/ equal EXPECTED_SHELF", () => {
    expect(shelfFiles.map((entry) => entry.id).sort()).toEqual([...EXPECTED_SHELF].sort());
  });

  it("EXPECTED_SHELF and the WAVE1 table list the same ids", () => {
    expect(Object.keys(WAVE1).sort()).toEqual([...EXPECTED_SHELF].sort());
  });

  it("EXPECTED_SHELF has no duplicate id and no more than the six Wave 1 games and star-blaster", () => {
    expect(new Set(EXPECTED_SHELF).size).toBe(EXPECTED_SHELF.length);
    expect(EXPECTED_SHELF.length).toBeLessThanOrEqual(7);
  });

  it("the player art keys of the games present are pairwise different (R2.4)", () => {
    const keys = shelfFiles.map((entry) => playerArtKey(validate(entry.file, entry.json)));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

// describe.each over an empty list registers no tests, and an empty list is the starting state,
// so the guard keeps that case explicit and gives no failing test.
if (shelfFiles.length > 0) {
  describe.each(shelfFiles)("shelf health: $file", ({ file, id, json }) => {
    const recipe = validate(file, json);

    it("R1.4: templateId equals the file name", () => {
      expect(`${file}: templateId is ${JSON.stringify(recipe.templateId)}`).toBe(
        `${file}: templateId is ${JSON.stringify(id)}`,
      );
    });

    it("R1.1: validateRecipe accepts it with SCHEMA_LIMITS and the real size functions", () => {
      expect(() => validate(file, json)).not.toThrow();
    });

    it("R1.3: uses the arcade engine", () => {
      expect(recipe.engine).toBe("arcade");
    });

    it("R1.4: has a win and a lose condition", () => {
      expect(`${file}: ${JSON.stringify(hasWinAndLose(recipe))}`).toBe(
        `${file}: ${JSON.stringify({ win: true, lose: true })}`,
      );
    });

    it("R2.1: has 1 to 8 levels", () => {
      expect(recipe.levels.length).toBeGreaterThanOrEqual(1);
      expect(recipe.levels.length).toBeLessThanOrEqual(8);
    });

    it("R2.2: every level has one story line, within the text limit, and the flags are set", () => {
      for (let n = 0; n < recipe.levels.length; n++) {
        const story = storyRuleFor(recipe, n);
        expect(story.rules, `${file}: level ${n} story rules`).toHaveLength(1);
        const lines = (story.rules[0]?.actions ?? []).filter(
          (action) => action.type === "show_text",
        );
        expect(lines, `${file}: level ${n} show_text actions`).toHaveLength(1);
        for (const line of lines) {
          expect([...line.text].length).toBeLessThanOrEqual(SCHEMA_LIMITS.textLengthMax);
        }
        expect(story.problems, `${file}: level ${n} story flags`).toEqual([]);
      }
    });

    it("R2.3: assigns a music pattern and plays it from a game_start rule with no condition", () => {
      const musicIds = new Set(
        recipe.assets.filter((asset) => asset.kind === "music").map((asset) => asset.id),
      );
      const slots = recipe.audioSlots
        .filter((slot) => slot.asset !== null && musicIds.has(slot.asset))
        .map((slot) => slot.id);
      expect(slots.length, `${file}: music audio slots`).toBeGreaterThan(0);
      const played = recipe.rules.some(
        (rule) =>
          rule.trigger.type === "game_start" &&
          rule.condition === null &&
          rule.actions.some(
            (action) => action.type === "play_sound" && slots.includes(action.slot),
          ),
      );
      expect(played, `${file}: a game_start rule plays the music`).toBe(true);
    });

    it("R2.4: the player art key is not empty", () => {
      expect(playerArtKey(recipe).length).toBeGreaterThan(0);
    });

    it("R2.5: every level after the first is harder than the one before it", () => {
      for (let n = 1; n < recipe.levels.length; n++) {
        const before = difficultyKnobs(recipe, n - 1);
        const now = difficultyKnobs(recipe, n);
        const harder =
          now.hazardPlacements > before.hazardPlacements ||
          now.hazardSpeed > before.hazardSpeed ||
          now.spawnerInterval < before.spawnerInterval;
        expect(harder, `${file}: level ${n} is harder than level ${n - 1}`).toBe(true);
      }
    });

    it("a game with hazard entities plays hurt_snd when the player touches a hazard", () => {
      const hazards = recipe.entityDefs.filter((def) => def.role === "hazard");
      if (hazards.length === 0) return;
      expect(
        recipe.audioSlots.some((slot) => slot.id === "hurt_snd"),
        `${file}: audio slot hurt_snd`,
      ).toBe(true);
      // One touch rule may cover every hazard through its kind, or one rule per def.
      const hurtRules = recipe.rules.filter(
        (rule) =>
          rule.trigger.type === "touch" &&
          rule.trigger.a.match === "player" &&
          rule.actions.some((action) => action.type === "play_sound" && action.slot === "hurt_snd"),
      );
      for (const hazard of hazards) {
        const covered = hurtRules.some((rule) => {
          if (rule.trigger.type !== "touch") return false;
          const b = rule.trigger.b;
          return (
            (b.match === "kind" && b.kind === hazard.kind) ||
            (b.match === "def" && b.def === hazard.id)
          );
        });
        expect(
          covered,
          `${file}: no player touch rule plays hurt_snd for hazard ${hazard.id}`,
        ).toBe(true);
      }
    });

    for (const log of INPUT_LOGS) {
      it(`R1.2: every level runs ${FRAMES} frames under "${log.name}" without a throw`, () => {
        for (let n = 0; n < recipe.levels.length; n++) {
          const hashes = bootRun(file, startAtLevel(recipe, n), log, FRAMES);
          expect(hashes).toHaveLength(FRAMES + 1);
        }
      });

      it(`R1.2: level 0 under "${log.name}" replays to equal hashes`, () => {
        expect(bootRun(file, recipe, log, FRAMES)).toEqual(bootRun(file, recipe, log, FRAMES));
      });
    }

    it("WAVE1: the control style, the level count, and the mechanic probe of its row", () => {
      const row = WAVE1[id];
      expect(row, `${file}: no WAVE1 row`).toBeDefined();
      if (row === undefined) return;
      expect(recipe.player.control).toBe(row.control);
      expect(recipe.levels).toHaveLength(row.levels);
      row.probe(recipe);
    });

    describe("D-106 budgets", () => {
      it("level cells are at most the cell budget", () => {
        const cells = recipe.levels.reduce((sum, level) => sum + level.width * level.height, 0);
        expect(cells).toBeLessThanOrEqual(SHELF_BUDGET.cellsMax);
      });

      it("tile assets are at most the tile budget", () => {
        const tiles = recipe.assets.filter((asset) => asset.kind === "tile").length;
        expect(tiles).toBeLessThanOrEqual(SHELF_BUDGET.tileAssetsMax);
      });

      it("sound effects (sfx assets plus distinct presets) are at most the sound budget", () => {
        const sfxAssets = recipe.assets.filter((asset) => asset.kind === "sfx").length;
        const presets = new Set(
          recipe.audioSlots.flatMap((slot) => (slot.preset === null ? [] : [slot.preset])),
        );
        expect(sfxAssets + presets.size).toBeLessThanOrEqual(SHELF_BUDGET.soundEffectsMax);
      });

      it("music assets number between the minimum and the maximum", () => {
        const music = recipe.assets.filter((asset) => asset.kind === "music").length;
        expect(music).toBeGreaterThanOrEqual(SHELF_BUDGET.musicMin);
        expect(music).toBeLessThanOrEqual(SHELF_BUDGET.musicMax);
      });

      it("canonical JSON is at most the byte budget", () => {
        expect(cartridgeSizeFns.decompressed(recipe)).toBeLessThanOrEqual(
          SHELF_BUDGET.canonicalBytesMax,
        );
      });

      it("the encoded cartridge is at most the byte budget", () => {
        expect(cartridgeSizeFns.encoded(recipe)).toBeLessThanOrEqual(SHELF_BUDGET.encodedBytesMax);
      });
    });
  });
}
