import {
  type Channel,
  type Duty,
  type Instrument,
  LIMITS,
  type MusicPattern,
  type MusicTrack,
  type Result,
  type Sfx,
  type SfxStep,
} from "@retrogenie/console";
import { gridToTile } from "./sprite";

/** Error returned by the pure asset-library loaders. */
export interface AssetError {
  readonly code: "not_found" | "bad_shape";
  readonly detail: string;
  readonly suggestions: readonly string[];
}

/** Summary returned by `listAssets`. */
export interface AssetSummary {
  readonly id: string;
  readonly kind: string;
  readonly tags: readonly string[];
}

/** A single named tile in a loaded tileset. */
export interface NamedTile {
  readonly name: string;
  readonly solid: boolean;
  readonly rows: readonly string[];
  readonly role?: string;
  readonly tags?: readonly string[];
}

/** A validated sprite loaded from library JSON. */
export interface LoadedSprite {
  readonly frames: readonly (readonly (readonly string[])[])[];
  readonly size: 8 | 16;
  readonly tags: readonly string[];
}

/** A validated tileset loaded from library JSON. */
export interface LoadedTileset {
  readonly tiles: readonly NamedTile[];
}

const MAX_SUGGESTIONS = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function badShape(detail: string): Result<never, AssetError> {
  return { ok: false, error: { code: "bad_shape", detail, suggestions: [] } };
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let curr = new Array<number>(n + 1);

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min((prev[j] ?? 0) + 1, (curr[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n] ?? 0;
}

function closestIds(ids: readonly string[], target: string): string[] {
  return [...ids]
    .sort((a, b) => {
      const diff = editDistance(a, target) - editDistance(b, target);
      return diff !== 0 ? diff : a < b ? -1 : a > b ? 1 : 0;
    })
    .slice(0, MAX_SUGGESTIONS);
}

function extractEntries(libraryJson: unknown): Result<readonly unknown[], AssetError> {
  if (Array.isArray(libraryJson)) {
    return { ok: true, value: libraryJson };
  }
  if (!isRecord(libraryJson)) {
    return badShape("libraryJson must be an object or array");
  }
  if ("entries" in libraryJson) {
    if (!Array.isArray(libraryJson.entries)) {
      return badShape("libraryJson.entries must be an array");
    }
    return { ok: true, value: libraryJson.entries };
  }
  if (typeof libraryJson.id === "string" && typeof libraryJson.kind === "string") {
    return { ok: true, value: [libraryJson] };
  }
  return badShape("libraryJson must have an entries array or be an asset entry");
}

function findEntryById(
  libraryJson: unknown,
  id: string,
  expectedKind: string,
): Result<Record<string, unknown>, AssetError> {
  const entriesRes = extractEntries(libraryJson);
  if (!entriesRes.ok) return entriesRes;

  const candidateIds: string[] = [];
  for (const item of entriesRes.value) {
    if (!isRecord(item) || typeof item.id !== "string") continue;
    if (item.kind === expectedKind) {
      candidateIds.push(item.id);
    }
    if (item.id === id) {
      if (item.kind !== expectedKind) {
        return badShape(
          `asset '${id}' has kind '${String(item.kind)}', expected '${expectedKind}'`,
        );
      }
      return { ok: true, value: item };
    }
  }

  return {
    ok: false,
    error: {
      code: "not_found",
      detail: `${expectedKind} '${id}' not found`,
      suggestions: closestIds(candidateIds, id),
    },
  };
}

function parseInstrument(raw: unknown, label: string): Result<Instrument, AssetError> {
  if (!isRecord(raw)) return badShape(`${label} must be an object`);
  if (typeof raw.volume !== "number" || !Number.isInteger(raw.volume)) {
    return badShape(`${label}.volume must be an integer`);
  }
  if (raw.duty !== 0 && raw.duty !== 1 && raw.duty !== 2 && raw.duty !== 3) {
    return badShape(`${label}.duty must be 0..3`);
  }
  if (raw.noiseMode !== 0 && raw.noiseMode !== 1) {
    return badShape(`${label}.noiseMode must be 0 or 1`);
  }
  if (
    !Array.isArray(raw.wave) ||
    raw.wave.length !== LIMITS.waveSamples ||
    !raw.wave.every((s) => typeof s === "number" && Number.isInteger(s))
  ) {
    return badShape(`${label}.wave must have ${LIMITS.waveSamples} integer samples`);
  }
  if (!isRecord(raw.envelope)) {
    return badShape(`${label}.envelope must be an object`);
  }
  const envDir = raw.envelope.dir;
  const envPeriod = raw.envelope.period;
  if (
    (envDir !== -1 && envDir !== 0 && envDir !== 1) ||
    typeof envPeriod !== "number" ||
    !Number.isInteger(envPeriod)
  ) {
    return badShape(`${label}.envelope must have dir (-1|0|1) and integer period`);
  }
  if (!isRecord(raw.sweep)) {
    return badShape(`${label}.sweep must be an object`);
  }
  if (
    typeof raw.sweep.delta !== "number" ||
    !Number.isInteger(raw.sweep.delta) ||
    typeof raw.sweep.period !== "number" ||
    !Number.isInteger(raw.sweep.period)
  ) {
    return badShape(`${label}.sweep must have integer delta and period`);
  }

  return {
    ok: true,
    value: {
      volume: raw.volume,
      envelope: { dir: envDir, period: envPeriod },
      duty: raw.duty as Duty,
      wave: raw.wave as number[],
      noiseMode: raw.noiseMode,
      sweep: { delta: raw.sweep.delta, period: raw.sweep.period },
    },
  };
}

/** Loads and validates a sprite entry from parsed library JSON. */
export function loadSprite(libraryJson: unknown, id: string): Result<LoadedSprite, AssetError> {
  const found = findEntryById(libraryJson, id, "sprite");
  if (!found.ok) return found;
  const entry = found.value;

  if (entry.size !== 8 && entry.size !== 16) {
    return badShape(`sprite '${id}' size must be 8 or 16`);
  }
  if (!isStringArray(entry.tags)) {
    return badShape(`sprite '${id}' tags must be a string array`);
  }
  if (!Array.isArray(entry.frames) || entry.frames.length === 0) {
    return badShape(`sprite '${id}' frames must be a non-empty array`);
  }

  const expectedTiles = entry.size === 8 ? 1 : 4;
  for (let f = 0; f < entry.frames.length; f++) {
    const frame: unknown = entry.frames[f];
    if (!Array.isArray(frame) || frame.length !== expectedTiles) {
      return badShape(`sprite '${id}' frame ${f} must have ${expectedTiles} tile(s)`);
    }
    for (let t = 0; t < frame.length; t++) {
      const tile: unknown = frame[t];
      if (!isStringArray(tile)) {
        return badShape(`sprite '${id}' frame ${f} tile ${t} must be strings`);
      }
      const gridRes = gridToTile(tile);
      if (!gridRes.ok) {
        return badShape(`sprite '${id}' frame ${f} tile ${t}: ${gridRes.error.reason}`);
      }
    }
  }

  return {
    ok: true,
    value: {
      frames: entry.frames as readonly (readonly (readonly string[])[])[],
      size: entry.size,
      tags: entry.tags,
    },
  };
}

/** Loads and validates a tileset entry from parsed library JSON. */
export function loadTileset(libraryJson: unknown, id: string): Result<LoadedTileset, AssetError> {
  const found = findEntryById(libraryJson, id, "tileset");
  if (!found.ok) return found;
  const entry = found.value;

  if (!Array.isArray(entry.tiles)) {
    return badShape(`tileset '${id}' tiles must be an array`);
  }

  const tiles: NamedTile[] = [];
  for (let i = 0; i < entry.tiles.length; i++) {
    const rawTile: unknown = entry.tiles[i];
    if (!isRecord(rawTile)) {
      return badShape(`tileset '${id}' tile ${i} must be an object`);
    }
    if (typeof rawTile.name !== "string" || typeof rawTile.solid !== "boolean") {
      return badShape(`tileset '${id}' tile ${i} must have string name and boolean solid`);
    }
    if (!isStringArray(rawTile.rows)) {
      return badShape(`tileset '${id}' tile ${i} rows must be strings`);
    }
    const gridRes = gridToTile(rawTile.rows);
    if (!gridRes.ok) {
      return badShape(`tileset '${id}' tile ${i}: ${gridRes.error.reason}`);
    }
    if (rawTile.role !== undefined && typeof rawTile.role !== "string") {
      return badShape(`tileset '${id}' tile ${i} role must be a string`);
    }
    if (rawTile.tags !== undefined && !isStringArray(rawTile.tags)) {
      return badShape(`tileset '${id}' tile ${i} tags must be strings`);
    }

    tiles.push({
      name: rawTile.name,
      solid: rawTile.solid,
      rows: rawTile.rows,
      ...(rawTile.role !== undefined ? { role: rawTile.role } : {}),
      ...(rawTile.tags !== undefined ? { tags: rawTile.tags } : {}),
    });
  }

  return { ok: true, value: { tiles } };
}

/** Loads and validates a console `Sfx` entry from parsed library JSON. */
export function loadSfx(libraryJson: unknown, id: string): Result<Sfx, AssetError> {
  const found = findEntryById(libraryJson, id, "sfx");
  if (!found.ok) return found;
  const entry = found.value;

  if (entry.channel !== 0 && entry.channel !== 1 && entry.channel !== 2 && entry.channel !== 3) {
    return badShape(`sfx '${id}' channel must be 0..3`);
  }
  const instRes = parseInstrument(entry.instrument, `sfx '${id}' instrument`);
  if (!instRes.ok) return instRes;

  if (!Array.isArray(entry.steps) || entry.steps.length === 0) {
    return badShape(`sfx '${id}' steps must be a non-empty array`);
  }
  const steps: SfxStep[] = [];
  for (let i = 0; i < entry.steps.length; i++) {
    const step: unknown = entry.steps[i];
    if (
      !isRecord(step) ||
      typeof step.pitch !== "number" ||
      !Number.isInteger(step.pitch) ||
      typeof step.frames !== "number" ||
      !Number.isInteger(step.frames)
    ) {
      return badShape(`sfx '${id}' step ${i} must have integer pitch and frames`);
    }
    steps.push({ pitch: step.pitch, frames: step.frames });
  }

  return {
    ok: true,
    value: {
      channel: entry.channel as Channel,
      instrument: instRes.value,
      steps,
    },
  };
}

/** Loads and validates a console `MusicPattern` entry from parsed library JSON. */
export function loadMusic(libraryJson: unknown, id: string): Result<MusicPattern, AssetError> {
  const found = findEntryById(libraryJson, id, "music");
  if (!found.ok) return found;
  const entry = found.value;

  if (
    typeof entry.rowFrames !== "number" ||
    !Number.isInteger(entry.rowFrames) ||
    typeof entry.rows !== "number" ||
    !Number.isInteger(entry.rows)
  ) {
    return badShape(`music '${id}' must have integer rowFrames and rows`);
  }
  if (!Array.isArray(entry.tracks) || entry.tracks.length !== LIMITS.audioChannels) {
    return badShape(`music '${id}' tracks must have ${LIMITS.audioChannels} channels`);
  }

  const tracks: MusicTrack[] = [];
  for (let i = 0; i < entry.tracks.length; i++) {
    const rawTrack: unknown = entry.tracks[i];
    if (!isRecord(rawTrack)) {
      return badShape(`music '${id}' track ${i} must be an object`);
    }
    const instRes = parseInstrument(rawTrack.instrument, `music '${id}' track ${i} instrument`);
    if (!instRes.ok) return instRes;
    if (
      !Array.isArray(rawTrack.cells) ||
      !rawTrack.cells.every((c) => typeof c === "number" && Number.isInteger(c))
    ) {
      return badShape(`music '${id}' track ${i} cells must be an integer array`);
    }
    tracks.push({
      instrument: instRes.value,
      cells: rawTrack.cells as number[],
    });
  }

  return {
    ok: true,
    value: {
      rowFrames: entry.rowFrames,
      rows: entry.rows,
      tracks: tracks as unknown as readonly [MusicTrack, MusicTrack, MusicTrack, MusicTrack],
    },
  };
}

/** Lists asset summaries from parsed library JSON, optionally filtered by `kind` and/or `tag`. */
export function listAssets(
  libraryJson: unknown,
  filter?: { readonly tag?: string; readonly kind?: string },
): readonly AssetSummary[] {
  const entriesRes = extractEntries(libraryJson);
  if (!entriesRes.ok) return [];

  const results: AssetSummary[] = [];
  for (const item of entriesRes.value) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== "string" || typeof item.kind !== "string") continue;
    const tags = isStringArray(item.tags) ? item.tags : [];
    if (filter?.kind !== undefined && item.kind !== filter.kind) continue;
    if (filter?.tag !== undefined && !tags.includes(filter.tag)) continue;
    results.push({ id: item.id, kind: item.kind, tags });
  }
  return results;
}
