import { BUTTON, createFramebuffer, runFrames, type Simulation } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import { MAX_SCRIPT_FRAMES, parseScript, runScript, scriptToLog } from "./script";

const TOY_SIM: Simulation<{ x: number; buttons: number }> = {
  step(state, input) {
    return {
      state: {
        x: state.x + ((input & BUTTON.right) !== 0 ? 1 : 0),
        buttons: input,
      },
      audio: [],
    };
  },
  render() {
    return createFramebuffer();
  },
  hash(state) {
    return state.x * 1000 + state.buttons;
  },
};

describe("parseScript and scriptToLog", () => {
  it("parses hold, press, wait, comments, and semicolon-separated statements", () => {
    const parsed = parseScript(["# intro", "hold right+a 30; press b", "wait 10"].join("\n"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const log = scriptToLog(parsed.value);
    expect(log).toBeInstanceOf(Uint8Array);
    expect(log.length).toBe(41);

    for (let i = 0; i < 30; i++) {
      expect(log[i]).toBe(BUTTON.right | BUTTON.a);
    }
    expect(log[30]).toBe(BUTTON.b);
    for (let i = 31; i < 41; i++) {
      expect(log[i]).toBe(0);
    }
  });

  it.each([
    { label: "unknown word", text: "wait 2\njump 5", line: 2, col: 1 },
    { label: "unknown button", text: "press turbo", line: 1, col: 7 },
    { label: "non-integer frames", text: "wait 2.5", line: 1, col: 6 },
    { label: "frames below 1", text: "wait 0", line: 1, col: 6 },
    {
      label: "frames above MAX_SCRIPT_FRAMES",
      text: `wait ${MAX_SCRIPT_FRAMES + 1}`,
      line: 1,
      col: 6,
    },
  ])("reports line and column for $label", ({ text, line, col }) => {
    const res = parseScript(text);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.line).toBe(line);
      expect(res.error.col).toBe(col);
      expect(res.error.reason.length).toBeGreaterThan(0);
    }
  });

  it("rejects start with a reason explaining that the host strips Start", () => {
    const res = parseScript("hold right+start 4");
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.line).toBe(1);
      expect(res.error.col).toBe(12);
      expect(res.error.reason.toLowerCase()).toContain("start");
      expect(res.error.reason.toLowerCase()).toContain("strip");
    }
  });
});

describe("runScript", () => {
  it("matches runFrames with checkpointEvery: 1 and is deterministic", () => {
    const script = "hold right 5; press a; wait 3";
    const initial = { x: 0, buttons: 0 };

    const parsed = parseScript(script);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const expected = runFrames(TOY_SIM, initial, scriptToLog(parsed.value), {
      checkpointEvery: 1,
    });
    const run1 = runScript(TOY_SIM, initial, script);
    const run2 = runScript(TOY_SIM, initial, script);

    expect(run1.ok).toBe(true);
    expect(run2.ok).toBe(true);
    if (run1.ok && run2.ok) {
      expect(run1.value.checkpoints).toEqual(expected.checkpoints);
      expect(run1.value.final).toEqual(expected.final);
      expect(run2.value.checkpoints).toEqual(run1.value.checkpoints);
    }
  });
});
