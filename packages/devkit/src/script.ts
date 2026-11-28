import {
  BUTTON,
  BUTTON_ORDER,
  type ButtonName,
  LIMITS,
  type Result,
  type RunResult,
  runFrames,
  type Simulation,
} from "@retrogenie/console";

/** Ten minutes at console 60 fps (`LIMITS.fps`). */
export const MAX_SCRIPT_FRAMES = 600 * LIMITS.fps;

/** A single parsed input-script step. */
export interface ScriptStep {
  readonly mask: number;
  readonly frames: number;
}

/** Parse error with 1-based line and column. */
export interface ScriptError {
  readonly line: number;
  readonly col: number;
  readonly reason: string;
}

interface Token {
  readonly text: string;
  readonly col: number;
}

const VALID_BUTTONS = new Set<string>(BUTTON_ORDER);

function scriptErr(line: number, col: number, reason: string): Result<never, ScriptError> {
  return { ok: false, error: { line, col, reason } };
}

function tokenizeSegment(segment: string, baseCol: number): Token[] {
  const tokens: Token[] = [];
  for (const match of segment.matchAll(/\S+/g)) {
    tokens.push({ text: match[0], col: baseCol + (match.index ?? 0) });
  }
  return tokens;
}

function parseButtons(token: Token, line: number): Result<number, ScriptError> {
  let mask = 0;
  let offset = 0;
  for (const part of token.text.split("+")) {
    const col = token.col + offset;
    offset += part.length + 1;

    if (part.length === 0) {
      return scriptErr(line, col, "empty button name in '+' list");
    }
    if (part === "start") {
      return scriptErr(
        line,
        col,
        "'start' is not allowed because the host strips Start before any game sees it",
      );
    }
    if (!VALID_BUTTONS.has(part)) {
      return scriptErr(line, col, `unknown button '${part}'`);
    }
    mask |= BUTTON[part as ButtonName];
  }
  return { ok: true, value: mask };
}

function parseFrameCount(token: Token, line: number): Result<number, ScriptError> {
  if (!/^\d+$/.test(token.text)) {
    return scriptErr(
      line,
      token.col,
      `frame count '${token.text}' must be an integer from 1 to ${MAX_SCRIPT_FRAMES}`,
    );
  }
  const value = Number(token.text);
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_SCRIPT_FRAMES) {
    return scriptErr(
      line,
      token.col,
      `frame count ${token.text} must be between 1 and ${MAX_SCRIPT_FRAMES}`,
    );
  }
  return { ok: true, value };
}

function parseStatement(tokens: readonly Token[], line: number): Result<ScriptStep, ScriptError> {
  const cmd = tokens[0];
  if (cmd === undefined) {
    return scriptErr(line, 1, "empty statement");
  }

  if (cmd.text === "hold") {
    if (tokens.length !== 3 || tokens[1] === undefined || tokens[2] === undefined) {
      return scriptErr(line, cmd.col, "expected 'hold <buttons> <frames>'");
    }
    const maskRes = parseButtons(tokens[1], line);
    if (!maskRes.ok) return maskRes;
    const framesRes = parseFrameCount(tokens[2], line);
    if (!framesRes.ok) return framesRes;
    return { ok: true, value: { mask: maskRes.value, frames: framesRes.value } };
  }

  if (cmd.text === "press") {
    if (tokens.length !== 2 || tokens[1] === undefined) {
      return scriptErr(line, cmd.col, "expected 'press <buttons>'");
    }
    const maskRes = parseButtons(tokens[1], line);
    if (!maskRes.ok) return maskRes;
    return { ok: true, value: { mask: maskRes.value, frames: 1 } };
  }

  if (cmd.text === "wait") {
    if (tokens.length !== 2 || tokens[1] === undefined) {
      return scriptErr(line, cmd.col, "expected 'wait <frames>'");
    }
    const framesRes = parseFrameCount(tokens[1], line);
    if (!framesRes.ok) return framesRes;
    return { ok: true, value: { mask: 0, frames: framesRes.value } };
  }

  return scriptErr(line, cmd.col, `unknown command '${cmd.text}'`);
}

/** Parses an input script (`hold`, `press`, `wait`) into steps or returns the first `ScriptError`. */
export function parseScript(text: string): Result<readonly ScriptStep[], ScriptError> {
  const steps: ScriptStep[] = [];
  const lines = text.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const rawLine = lines[i] ?? "";
    const hashIdx = rawLine.indexOf("#");
    const content = hashIdx >= 0 ? rawLine.slice(0, hashIdx) : rawLine;

    let segStart = 0;
    for (const segment of content.split(";")) {
      const tokens = tokenizeSegment(segment, segStart + 1);
      segStart += segment.length + 1;
      if (tokens.length === 0) continue;

      const stepRes = parseStatement(tokens, lineNum);
      if (!stepRes.ok) return stepRes;
      steps.push(stepRes.value);
    }
  }

  return { ok: true, value: steps };
}

/** Expands parsed script steps into a per-frame input mask `Uint8Array`. */
export function scriptToLog(steps: readonly ScriptStep[]): Uint8Array {
  let total = 0;
  for (const step of steps) {
    total += step.frames;
  }
  const log = new Uint8Array(total);
  let cursor = 0;
  for (const step of steps) {
    log.fill(step.mask, cursor, cursor + step.frames);
    cursor += step.frames;
  }
  return log;
}

/** Parses `text` and runs `sim` from `initial` via `runFrames` with `checkpointEvery: 1`. */
export function runScript<S>(
  sim: Simulation<S>,
  initial: S,
  text: string,
): Result<RunResult<S>, ScriptError> {
  const parsed = parseScript(text);
  if (!parsed.ok) return parsed;
  const log = scriptToLog(parsed.value);
  return {
    ok: true,
    value: runFrames(sim, initial, log, { checkpointEvery: 1 }),
  };
}
