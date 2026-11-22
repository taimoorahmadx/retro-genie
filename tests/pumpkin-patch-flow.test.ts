// pumpkin-patch flow probes: one endless level with no level changes, only the win rule makes
// the win sound, the hint lines fit one 20-character screen row, and they appear as the new
// spawners join. Spec: arcade-shelf, task 5.4b; one-level rework 2026-11-22 (D-108).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "templates",
  "shelf",
  "pumpkin-patch.json",
);
const TEXT_MAX = 20;
const SCORE_WIN_MIN = 200;
// The story line, then the timed hints, in the order they appear.
const STORY_RULE_IDS = ["story_1", "hint_rotten", "hint_golden", "hint_faster"];
const STORY_TEXTS = [
  "Catch the pumpkins!",
  "Rotten ones hurt!",
  "Golden ones are +5!",
  "Speeding up!",
];
// Each timed hint names the spawner whose first pumpkin it announces.
const HINT_SPAWNERS: Record<string, string> = {
  hint_rotten: "rotten",
  hint_golden: "golden",
  hint_faster: "rotten_fast",
};
interface Action {
  readonly type: string;
  readonly slot?: string;
  readonly text?: string;
}
interface Rule {
  readonly id: string;
  readonly trigger: {
    readonly type: string;
    readonly counter?: string;
    readonly value?: number;
    readonly frames?: number;
    readonly repeat?: boolean;
  };
  readonly actions: readonly Action[];
}
interface Spawner {
  readonly id: string;
  readonly startFrames: number;
  readonly everyFrames: number;
}
interface Level {
  readonly id: string;
  readonly spawners: readonly Spawner[];
}
interface PumpkinPatch {
  readonly rules: readonly Rule[];
  readonly levels: readonly Level[];
}
const recipe = JSON.parse(readFileSync(FILE, "utf8")) as PumpkinPatch;
function ruleById(id: string): Rule {
  const rule = recipe.rules.find((item) => item.id === id);
  expect(rule, `rule ${id} exists`).toBeDefined();
  return rule as Rule;
}
function showTexts(rule: Rule): string[] {
  return rule.actions.flatMap((action) =>
    action.type === "show_text" && action.text !== undefined ? [action.text] : [],
  );
}
describe("pumpkin-patch flow (5.4b)", () => {
  it("is one level, and no rule changes the level", () => {
    expect(recipe.levels).toHaveLength(1);
    const changers = recipe.rules.filter((rule) =>
      rule.actions.some((action) => action.type === "change_level"),
    );
    expect(changers.map((rule) => rule.id)).toEqual([]);
  });
  it("exactly one rule uses win_snd, and it is the rule with the win action", () => {
    const withWinSound = recipe.rules.filter((rule) =>
      rule.actions.some((action) => action.type === "play_sound" && action.slot === "win_snd"),
    );
    expect(withWinSound).toHaveLength(1);
    const winRules = recipe.rules.filter((rule) =>
      rule.actions.some((action) => action.type === "win"),
    );
    expect(winRules).toHaveLength(1);
    expect(withWinSound[0]?.id).toBe(winRules[0]?.id);
  });
  it("the win rule waits for a score of at least 200", () => {
    const winRule = recipe.rules.find((rule) =>
      rule.actions.some((action) => action.type === "win"),
    );
    expect(winRule?.trigger.type).toBe("counter_reached");
    expect(winRule?.trigger.counter).toBe("score");
    expect(winRule?.trigger.value ?? 0).toBeGreaterThanOrEqual(SCORE_WIN_MIN);
  });
  it("each story rule shows one text of at most 20 characters", () => {
    for (const id of STORY_RULE_IDS) {
      const texts = showTexts(ruleById(id));
      expect(texts, `${id} has one show_text`).toHaveLength(1);
      expect(texts[0]?.length ?? 0, `${id} text length`).toBeGreaterThan(0);
      expect(texts[0]?.length ?? 0, `${id} text length`).toBeLessThanOrEqual(TEXT_MAX);
    }
  });
  it("the story line and the hints are the four lines, in order", () => {
    const texts = STORY_RULE_IDS.map((id) => showTexts(ruleById(id))[0]);
    expect(texts).toEqual(STORY_TEXTS);
  });
  it("each hint is a one-shot timer that fires when its spawner starts, later each time", () => {
    const spawners = recipe.levels[0]?.spawners ?? [];
    let previous = 0;
    for (const [hintId, spawnerId] of Object.entries(HINT_SPAWNERS)) {
      const rule = ruleById(hintId);
      const spawner = spawners.find((item) => item.id === spawnerId);
      expect(spawner, `spawner ${spawnerId} exists`).toBeDefined();
      expect(rule.trigger.type).toBe("timer");
      expect(rule.trigger.repeat).toBe(false);
      expect(rule.trigger.frames).toBe(spawner?.startFrames);
      expect(rule.trigger.frames ?? 0, `${hintId} comes after the hint before it`).toBeGreaterThan(
        previous,
      );
      previous = rule.trigger.frames ?? 0;
    }
  });
});
