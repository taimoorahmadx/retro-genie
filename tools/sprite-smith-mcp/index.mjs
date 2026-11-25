import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const TAGS_PATH = resolve(ROOT, "packages/genie/src/tags.ts");
const SPRITES_DIR = resolve(ROOT, "assets/library/sprites");
const GENERATED_LIBRARY = resolve(ROOT, "packages/genie/generated/asset-library.json");
const CHECK_SCRIPT = resolve(ROOT, ".kiro/skills/sprite-artist/scripts/check_sprites.py");

const VALID_VAULTS = new Set([
  "animals",
  "characters",
  "fantasy",
  "monsters",
  "pickups",
  "props",
  "scifi",
  "vehicles",
]);

const VALID_ROLES = new Set(["hero", "enemy", "pickup", "projectile", "prop"]);
const SPRITE_ID_RE = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
const LABEL_RE = /^[a-z][a-z0-9 ]*$/;
const ROW_RE = /^[0-3]{8}$/;
const ASCII_SHADES = { 0: ".", 1: "░", 2: "▒", 3: "█" };

const GOLDEN_REFERENCES = {
  duck_grounded_3_4: {
    frame0: [
      "0000000000000000",
      "0000000000000000",
      "0000000000000000",
      "0000000000000000",
      "0000003300000000",
      "0000031130000000",
      "0000311113000000",
      "0000313111300000",
      "0033311111300000",
      "0032221113000000",
      "0003331111330000",
      "0000311221113000",
      "0000311222113000",
      "0000031111130000",
      "0000033232330000",
      "0000032303230000",
    ],
    frame1: [
      "0000000000000000",
      "0000000000000000",
      "0000000000000000",
      "0000003300000000",
      "0000031130000000",
      "0000311113000000",
      "0000313111300000",
      "0033311111300000",
      "0032221113000000",
      "0003331111330000",
      "0000311221113000",
      "0000311122113000",
      "0000031111130000",
      "0000033232330000",
      "0000003233230000",
      "0000000000000000",
    ],
  },
  starfighter_flying: {
    frame0: [
      "0000000000000000",
      "0000000330000000",
      "0000003113000000",
      "0000032112300000",
      "0000321111230000",
      "0000322222230000",
      "0003333333333000",
      "0031111111112300",
      "0313112222113130",
      "0313333333333130",
      "0033033003303300",
      "0000031331300000",
      "0000003003000000",
      "0000000000000000",
      "0000000000000000",
      "0000000000000000",
    ],
    frame1: [
      "0000000000000000",
      "0000000330000000",
      "0000003113000000",
      "0000032112300000",
      "0000321111230000",
      "0000322222230000",
      "0003333333333000",
      "0031111111112300",
      "0313112222113130",
      "0313333333333130",
      "0033033003303300",
      "0000331331330000",
      "0000031331300000",
      "0000003003000000",
      "0000000000000000",
      "0000000000000000",
    ],
  },
};

function loadTags() {
  const src = readFileSync(TAGS_PATH, "utf8");
  const start = src.indexOf("TAG_VOCABULARY = [");
  const end = src.indexOf("] as const;", start);
  const block = src.slice(start, end);
  return [...block.matchAll(/"([a-z][a-z0-9]*)"/g)].map((m) => m[1]);
}

function loadExistingSpriteIds() {
  const map = new Map();
  for (const name of readdirSync(SPRITES_DIR).sort()) {
    if (!name.endsWith(".json")) continue;
    const file = resolve(SPRITES_DIR, name);
    const data = JSON.parse(readFileSync(file, "utf8"));
    for (const entry of data.entries ?? []) {
      if (typeof entry.id === "string") map.set(entry.id, name);
    }
  }
  return map;
}

function join16(quads) {
  const [tl, tr, bl, br] = quads;
  const rows = [];
  for (let i = 0; i < 8; i++) rows.push(`${tl[i]}${tr[i]}`);
  for (let i = 0; i < 8; i++) rows.push(`${bl[i]}${br[i]}`);
  return rows;
}

function bbox(rows) {
  let minX = 16;
  let maxX = -1;
  let minY = 16;
  let maxY = -1;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (rows[y][x] !== "0") {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return maxX < 0 ? null : { minX, maxX, minY, maxY };
}

function checkEntries(entries, floatingSet, existingIds) {
  const vocab = new Set(loadTags());
  const seenLocal = new Set();
  const reports = [];
  let totalErrors = 0;

  for (const entry of entries) {
    const errors = [];
    const warnings = [];
    const id = typeof entry?.id === "string" ? entry.id : "<missing>";

    if (typeof entry?.id !== "string" || !SPRITE_ID_RE.test(entry.id)) {
      errors.push(`invalid id ${JSON.stringify(entry?.id)}`);
    } else {
      if (seenLocal.has(id)) errors.push(`duplicate id in batch: ${id}`);
      seenLocal.add(id);
      if (existingIds?.has(id)) {
        warnings.push(`id already exists in ${existingIds.get(id)} (will replace if saving)`);
      }
    }

    if (entry?.kind !== "sprite") errors.push("kind must be 'sprite'");
    if (entry?.size !== 16) errors.push(`size must be 16, got ${JSON.stringify(entry?.size)}`);

    if (entry?.label !== undefined) {
      if (
        typeof entry.label !== "string" ||
        entry.label.length > 24 ||
        !LABEL_RE.test(entry.label)
      ) {
        errors.push(`invalid label ${JSON.stringify(entry.label)}`);
      }
    }

    const roles = Array.isArray(entry?.roles) ? entry.roles : [];
    if (roles.length === 0 || roles.some((r) => !VALID_ROLES.has(r))) {
      errors.push(`invalid roles ${JSON.stringify(entry?.roles)}`);
    }

    const tags = Array.isArray(entry?.tags) ? entry.tags : [];
    if (tags.length < 1 || tags.length > 8) {
      errors.push(`tags count must be 1..8, got ${tags.length}`);
    }
    const badTags = tags.filter((t) => !vocab.has(t));
    if (badTags.length > 0) errors.push(`bad_tag (not in TAG_VOCABULARY): ${badTags.join(", ")}`);

    const frames = Array.isArray(entry?.frames) ? entry.frames : [];
    if (frames.length !== 2) {
      errors.push(`expected 2 frames, got ${frames.length}`);
      reports.push({ id, ok: false, errors, warnings, ascii: "" });
      totalErrors += errors.length;
      continue;
    }

    const grids = [];
    let frameBad = false;
    for (let i = 0; i < 2; i++) {
      const fr = frames[i];
      if (
        !Array.isArray(fr) ||
        fr.length !== 4 ||
        fr.some(
          (tile) =>
            !Array.isArray(tile) ||
            tile.length !== 8 ||
            tile.some((r) => typeof r !== "string" || !ROW_RE.test(r)),
        )
      ) {
        errors.push(`frame ${i} must have 4 tiles of 8 strings of digits 0-3`);
        frameBad = true;
        break;
      }
      grids.push(join16(fr));
    }

    if (frameBad) {
      reports.push({ id, ok: false, errors, warnings, ascii: "" });
      totalErrors += errors.length;
      continue;
    }

    for (let i = 0; i < 2; i++) {
      const g = grids[i];
      const b = bbox(g);
      if (!b) {
        errors.push(`frame ${i} is blank`);
        continue;
      }
      const w = b.maxX - b.minX + 1;
      const h = b.maxY - b.minY + 1;
      if (w < 10 || w > 13) errors.push(`frame ${i} width ${w} outside 10..13 px`);
      if (b.minX < 2 || b.maxX > 13) {
        errors.push(`frame ${i} left/right padding < 2 px (x=${b.minX}..${b.maxX})`);
      }
      if (b.minY < 2) warnings.push(`frame ${i} top padding < 2 px (minY=${b.minY})`);
      if (h < 10 || h > 14) warnings.push(`frame ${i} height ${h} outside 10..14 px`);
      const flat = g.join("");
      if (!flat.includes("2")) errors.push(`frame ${i} missing shade '2' midtone`);
      if (!flat.includes("3")) errors.push(`frame ${i} missing shade '3' outline`);
    }

    const b0 = bbox(grids[0]);
    if (b0) {
      const isFloating = floatingSet.has(id) || roles.includes("pickup");
      if (isFloating) {
        if (b0.maxY > 13) warnings.push(`floating sprite frame 0 ends at row ${b0.maxY} (> 13)`);
      } else if (b0.maxY !== 15) {
        errors.push(`grounded sprite frame 0 bottom at row ${b0.maxY} (must touch row 15)`);
      }
    }

    const diffs = [];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if (grids[0][y][x] !== grids[1][y][x]) diffs.push({ x, y });
      }
    }
    if (diffs.length < 12) {
      warnings.push(`only ${diffs.length} pixels differ between frames (target >= 12)`);
    }
    if (diffs.length > 0 && diffs.every((d) => d.y >= 14)) {
      errors.push("animation changes ONLY rows 14-15 (feet); bob/animate upper body too");
    }

    const lines = [`=== ${id} (diff=${diffs.length}) ===`];
    for (let y = 0; y < 16; y++) {
      const l = [...grids[0][y]].map((c) => `${ASCII_SHADES[c]}${ASCII_SHADES[c]}`).join("");
      const r = [...grids[1][y]].map((c) => `${ASCII_SHADES[c]}${ASCII_SHADES[c]}`).join("");
      lines.push(`${String(y).padStart(2, " ")}: ${l}  |  ${r}`);
    }

    totalErrors += errors.length;
    reports.push({ id, ok: errors.length === 0, errors, warnings, ascii: lines.join("\n") });
  }

  return { ok: totalErrors === 0, reports };
}

function resolveBuildTsxCmd() {
  const pnpmDir = resolve(ROOT, "node_modules/.pnpm");
  if (existsSync(pnpmDir)) {
    const tsxPkg = readdirSync(pnpmDir).find((name) => name.startsWith("tsx@"));
    if (tsxPkg) {
      return [
        "node",
        [
          resolve(pnpmDir, tsxPkg, "node_modules/tsx/dist/cli.mjs"),
          "packages/genie/scripts/build-generated.ts",
          "--dev",
        ],
      ];
    }
  }
  return ["pnpm", ["exec", "tsx", "packages/genie/scripts/build-generated.ts", "--dev"]];
}

function handleSpriteBrief(args) {
  const tags = loadTags();
  const ids = loadExistingSpriteIds();
  const filterText = typeof args?.tagFilter === "string" ? args.tagFilter.trim().toLowerCase() : "";
  const filteredTags = filterText ? tags.filter((t) => t.includes(filterText)) : tags;
  let tileCount = null;
  let spriteCount = null;
  if (existsSync(GENERATED_LIBRARY)) {
    const built = JSON.parse(readFileSync(GENERATED_LIBRARY, "utf8"));
    tileCount = built.tileOrder?.length ?? null;
    spriteCount = Object.keys(built.sprites ?? {}).length;
  }
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(
          {
            rulesSummary: {
              size: "16x16 per frame, 2 frames, 4 8x8 quadrants [tl,tr,bl,br]",
              padding: "width 10..13 px (>=2px left/right), top >=2px empty",
              grounding: "grounded touch row 15 in f0; flying/swimming/pickups end at row 12..13",
              animation: ">=12 diff px, bob torso/head + secondary trait, never feet-only",
              silhouettes: "use 3/4 or side profile for snout/tail/wheels; no potato clones",
            },
            budget: { sprites: spriteCount, tilesUsed: tileCount, tilesMax: 9999 },
            validVaults: [...VALID_VAULTS],
            takenSpriteIds: [...ids.keys()].sort(),
            tagVocabularyCount: tags.length,
            matchingTags: filteredTags,
            goldenReferences: GOLDEN_REFERENCES,
            checkScript: CHECK_SCRIPT,
          },
          null,
          2,
        ),
      },
    ],
  };
}

function handleCheckSprites(args) {
  const entries = Array.isArray(args?.entries) ? args.entries : [];
  const floating = new Set(Array.isArray(args?.floatingIds) ? args.floatingIds : []);
  const existingIds = loadExistingSpriteIds();
  const res = checkEntries(entries, floating, existingIds);
  const text = res.reports
    .map((r) => {
      const head = `[${r.ok ? "PASS" : "FAIL"}] ${r.id}`;
      const errs = r.errors.map((e) => `  ERROR: ${e}`).join("\n");
      const warns = r.warnings.map((w) => `  WARN:  ${w}`).join("\n");
      return [head, errs, warns, r.ascii].filter(Boolean).join("\n");
    })
    .join("\n\n");
  return {
    isError: !res.ok,
    content: [{ type: "text", text: text || "No entries provided." }],
  };
}

function handleSaveAndBuild(args) {
  const vault = typeof args?.vault === "string" ? args.vault.replace(/^vault_|\.json$/g, "") : "";
  if (!VALID_VAULTS.has(vault)) {
    return {
      isError: true,
      content: [
        { type: "text", text: `Invalid vault '${vault}'. Choose: ${[...VALID_VAULTS].join(", ")}` },
      ],
    };
  }
  const entries = Array.isArray(args?.entries) ? args.entries : [];
  if (entries.length === 0) {
    return { isError: true, content: [{ type: "text", text: "entries must be a non-empty list" }] };
  }

  const floating = new Set(Array.isArray(args?.floatingIds) ? args.floatingIds : []);
  const targetRel = `assets/library/sprites/vault_${vault}.json`;
  const targetPath = resolve(ROOT, targetRel);
  const existingIds = loadExistingSpriteIds();
  const check = checkEntries(entries, floating, existingIds);

  // Block duplicates in OTHER files
  const crossFileDupes = [];
  for (const e of entries) {
    const owner = existingIds.get(e.id);
    if (owner && owner !== `vault_${vault}.json`) {
      crossFileDupes.push(`${e.id} already exists in ${owner}`);
    }
  }
  if (!check.ok || crossFileDupes.length > 0) {
    const errText = [
      ...crossFileDupes.map((d) => `CROSS-FILE DUPLICATE: ${d}`),
      ...check.reports.filter((r) => !r.ok).map((r) => `[FAIL] ${r.id}: ${r.errors.join("; ")}`),
    ].join("\n");
    return { isError: true, content: [{ type: "text", text: errText }] };
  }

  mkdirSync(SPRITES_DIR, { recursive: true });
  const current = existsSync(targetPath)
    ? JSON.parse(readFileSync(targetPath, "utf8"))
    : { entries: [] };
  const merged = [...(current.entries ?? [])];
  for (const entry of entries) {
    const idx = merged.findIndex((item) => item.id === entry.id);
    if (idx >= 0) merged[idx] = entry;
    else merged.push(entry);
  }
  writeFileSync(targetPath, `${JSON.stringify({ entries: merged }, null, 2)}\n`);

  execFileSync("pnpm", ["biome", "format", "--write", targetRel], { cwd: ROOT, encoding: "utf8" });
  const [buildBin, buildArgs] = resolveBuildTsxCmd();
  const buildOut = execFileSync(buildBin, buildArgs, { cwd: ROOT, encoding: "utf8" });
  const testOut = execFileSync(
    "pnpm",
    ["--filter", "@retrogenie/genie", "exec", "vitest", "run", "src/library-build.test.ts"],
    { cwd: ROOT, encoding: "utf8" },
  );

  return {
    content: [
      {
        type: "text",
        text: `Saved ${entries.length} sprite(s) to ${targetRel}.\n${buildOut.trim()}\nlibrary-build.test.ts passed.\nRun embed when all batches finish: GEMINI_API_KEY=... pnpm --filter @retrogenie/embed-library run embed-library\n\n${testOut.slice(-400)}`,
      },
    ],
  };
}

const TOOLS = [
  {
    name: "sprite_brief",
    description:
      "Return RetroGenie TAG_VOCABULARY, taken sprite IDs, tileOrder budget (/ 999), rules, and golden sprite references.",
    inputSchema: {
      type: "object",
      properties: {
        tagFilter: {
          type: "string",
          description: "Optional substring to filter TAG_VOCABULARY.",
        },
      },
    },
  },
  {
    name: "check_sprites",
    description:
      "Validate 16x16 sprite entries (tags, bounds, row-15 grounding, midtone 2, animation diff) and render side-by-side ASCII previews.",
    inputSchema: {
      type: "object",
      required: ["entries"],
      properties: {
        entries: { type: "array", items: { type: "object" } },
        floatingIds: {
          type: "array",
          items: { type: "string" },
          description: "IDs exempt from row-15 grounding (birds, bats, fish, ships, UFOs).",
        },
      },
    },
  },
  {
    name: "save_and_build",
    description:
      "Validate sprites, merge into assets/library/sprites/vault_<vault>.json, run biome format, rebuild asset-library.json, and run library-build.test.ts.",
    inputSchema: {
      type: "object",
      required: ["vault", "entries"],
      properties: {
        vault: {
          type: "string",
          description: "Target vault name (e.g. 'animals', 'fantasy', 'scifi', 'vehicles').",
        },
        entries: { type: "array", items: { type: "object" } },
        floatingIds: { type: "array", items: { type: "string" } },
      },
    },
  },
];

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function dispatch(req) {
  const { id, method, params } = req;
  if (method === "notifications/initialized") return;
  if (id === undefined || id === null) return;

  try {
    if (method === "initialize") {
      send({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: params?.protocolVersion ?? "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "sprite-smith", version: "0.1.0" },
        },
      });
      return;
    }
    if (method === "ping") {
      send({ jsonrpc: "2.0", id, result: {} });
      return;
    }
    if (method === "tools/list") {
      send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
      return;
    }
    if (method === "tools/call") {
      const name = params?.name;
      const args = params?.arguments ?? {};
      let result;
      if (name === "sprite_brief") result = handleSpriteBrief(args);
      else if (name === "check_sprites") result = handleCheckSprites(args);
      else if (name === "save_and_build") result = handleSaveAndBuild(args);
      else {
        send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } });
        return;
      }
      send({ jsonrpc: "2.0", id, result });
      return;
    }
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown method: ${method}` } });
  } catch (err) {
    send({
      jsonrpc: "2.0",
      id,
      result: {
        isError: true,
        content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
      },
    });
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    dispatch(JSON.parse(trimmed));
  } catch (err) {
    process.stderr.write(`sprite-smith-mcp parse error: ${String(err)}\n`);
  }
});
