// Spec dev-kit, task 0.1: the docs must show the Dev Kit shape before code exists.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function readDoc(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

/** Text from a heading line that starts with `start` up to the next `## ` heading. */
function sectionFrom(doc: string, start: string): string {
  const lines = doc.split("\n");
  const first = lines.findIndex((line) => line.startsWith(start));
  expect(first, `heading "${start}" not found`).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(first + 1);
  const next = rest.findIndex((line) => line.startsWith("## "));
  return (next === -1 ? rest : rest.slice(0, next)).join("\n");
}

/** The first mermaid block in `text`, without the fence lines. */
function firstMermaidBlock(text: string): string {
  const match = /```mermaid\n([\s\S]*?)\n```/.exec(text);
  expect(match, "mermaid block not found").not.toBeNull();
  return (match as RegExpExecArray)[1] ?? "";
}

// A node definition such as `depDevkit["packages/devkit"]`: the id contains "devkit".
const devkitNodeDefinition = /^\s*(\w*devkit\w*)\s*(?:\[|\(|\{)/im;

function readmeSection5Diagram(readme: string): string {
  const marker = "<!-- Source: docs/architecture.md, section 5.";
  const at = readme.indexOf(marker);
  expect(at, "README section 5 diagram marker not found").toBeGreaterThanOrEqual(0);
  return firstMermaidBlock(readme.slice(at));
}

describe("dev-kit docs: docs/architecture.md section 5", () => {
  const architecture = readDoc("docs/architecture.md");
  const section5 = sectionFrom(architecture, "## 5. Package architecture");

  it("mentions the devkit package in the section 5 text", () => {
    expect(section5).toMatch(/devkit/i);
  });

  it("mentions the cartridges/ folder in the section 5 text", () => {
    expect(section5).toContain("cartridges/");
  });

  it("defines a devkit node in the section 5 diagram", () => {
    const diagram = firstMermaidBlock(section5);
    expect(diagram).toMatch(devkitNodeDefinition);
  });

  it("connects the devkit node to the console node in the section 5 diagram", () => {
    const diagram = firstMermaidBlock(section5);
    const id = devkitNodeDefinition.exec(diagram)?.[1];
    expect(id).toBeDefined();
    expect(diagram).toMatch(new RegExp(`\\b${id}\\s+-->\\s*(?:\\|"[^"]*"\\|\\s*)?depConsole\\b`));
  });
});

describe("dev-kit docs: README.md section 5 diagram copy", () => {
  const architecture = readDoc("docs/architecture.md");
  const readme = readDoc("README.md");
  const architectureDiagram = firstMermaidBlock(
    sectionFrom(architecture, "## 5. Package architecture"),
  );
  const readmeDiagram = readmeSection5Diagram(readme);

  it("has the same devkit node id as docs/architecture.md", () => {
    const architectureId = devkitNodeDefinition.exec(architectureDiagram)?.[1];
    const readmeId = devkitNodeDefinition.exec(readmeDiagram)?.[1];
    expect(architectureId).toBeDefined();
    expect(readmeId).toBe(architectureId);
  });

  it("is an identical copy of the architecture diagram", () => {
    expect(readmeDiagram).toBe(architectureDiagram);
  });
});

describe("dev-kit docs: docs/deferred.md", () => {
  const deferred = readDoc("docs/deferred.md");
  const section = sectionFrom(deferred, "## Dev Kit deferrals");
  const rows = section.split("\n").filter((line) => line.startsWith("|"));

  for (const task of ["7.1", "7.2", "7.3", "7.4"]) {
    it(`has a Dev Kit deferral row naming DK task ${task}`, () => {
      const escaped = task.replace(".", "\\.");
      const matching = rows.filter((row) => new RegExp(`DK task ${escaped}\\b`).test(row));
      expect(matching).toHaveLength(1);
    });
  }

  it("has exactly four rows naming DK tasks 7.1 to 7.4", () => {
    const named = rows.filter((row) => /DK task 7\.[1-4]\b/.test(row));
    expect(named).toHaveLength(4);
  });
});

describe("dev-kit docs: docs/kiro/WRITEUP.md", () => {
  it("has the Dev Kit portability line", () => {
    const writeup = readDoc("docs/kiro/WRITEUP.md");
    expect(writeup).toContain(
      "The Dev Kit Power is for the RetroGenie repo; running it elsewhere is deferred (docs/deferred.md).",
    );
  });
});

// Spec dev-kit, task 8.1: the write-up and the log must show the finished Dev Kit.
describe("dev-kit docs: closing records (task 8.1)", () => {
  const writeup = readDoc("docs/kiro/WRITEUP.md");
  const buildLog = readDoc("docs/kiro/BUILD_LOG.md");
  function tableRow(name: string): string {
    const row = writeup.split("\n").find((line) => line.startsWith(`| ${name} |`));
    expect(row, `WRITEUP row "${name}" not found`).toBeDefined();
    return row ?? "";
  }

  it("the Powers and custom MCP server rows are no longer planned", () => {
    expect(tableRow("Powers")).not.toMatch(/\| planned \|/);
    expect(tableRow("Custom MCP server")).not.toMatch(/\| planned \|/);
  });

  it("the custom MCP server row lists the real tools and no removed ones", () => {
    const row = tableRow("Custom MCP server");
    expect(row).toContain("verify_cartridge");
    expect(row).toContain("scaffold_cartridge");
    expect(row).not.toContain("apply_edit");
    expect(row).not.toContain("list_vocabulary");
  });

  it("the CLI and headless rows cite the headless verify run", () => {
    expect(tableRow("Kiro CLI")).not.toMatch(/\| planned \|/);
    expect(tableRow("Headless mode")).not.toMatch(/\| planned \|/);
  });

  it("every phase A to F has a BUILD_LOG entry titled dev-kit phase X", () => {
    for (const phase of ["A", "B", "C", "D", "E", "F"]) {
      expect(buildLog, `phase ${phase}`).toMatch(
        new RegExp(`^### #\\d+ · .* · dev-kit phase ${phase}\\b`, "m"),
      );
    }
  });

  it("the closing entry names the credits spent", () => {
    expect(buildLog).toMatch(/dev-kit closing[\s\S]*Credits spent/i);
  });

  it("decisions D-115 and D-116 point at the finished spec", () => {
    const decisions = readDoc("docs/decisions.md");
    for (const id of ["D-115", "D-116"]) {
      const row = decisions.split("\n").find((line) => line.startsWith(`| ${id} |`)) ?? "";
      expect(row, id).toContain(".kiro/specs/dev-kit");
    }
  });
});
