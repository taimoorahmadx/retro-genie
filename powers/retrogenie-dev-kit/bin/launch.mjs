// Starts the RetroGenie MCP server from an installed copy of this Power.
// Kiro copies a local-path Power away from the checkout, so the server cannot be
// found by a relative path. Look for the checkout instead: RETROGENIE_ROOT first,
// then upward from the working directory and the other places Kiro may start us,
// then the workspace folders Kiro has recorded.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SERVER = path.join("tools", "retrogenie-mcp", "bin", "retrogenie-mcp.mjs");

function isCheckout(dir) {
  return existsSync(path.join(dir, SERVER));
}

function walkUp(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (isCheckout(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

// Kiro starts a Power server inside the installed copy, so the working directory says nothing
// about the project. Kiro does record the folders of its open windows; use them as a last resort.
function kiroWorkspaceFolders() {
  const home = os.homedir();
  const storage =
    process.platform === "darwin"
      ? path.join(home, "Library", "Application Support", "Kiro")
      : process.platform === "win32"
        ? path.join(process.env.APPDATA ?? home, "Kiro")
        : path.join(home, ".config", "Kiro");
  let state;
  try {
    state = JSON.parse(
      readFileSync(path.join(storage, "User", "globalStorage", "storage.json"), "utf8"),
    );
  } catch {
    return [];
  }
  const raw = [
    state?.windowsState?.lastActiveWindow?.folder,
    ...(state?.windowsState?.openedWindows ?? []).map((window) => window?.folder),
    ...(state?.backupWorkspaces?.folders ?? []).map((entry) => entry?.folderUri),
  ];
  const folders = [];
  for (const value of raw) {
    if (typeof value !== "string") continue;
    try {
      folders.push(value.startsWith("file:") ? fileURLToPath(value) : value);
    } catch {
      // A malformed entry is skipped; the next one may be fine.
    }
  }
  return folders;
}

function fail(message) {
  process.stderr.write(`retrogenie-dev-kit: ${message}\n`);
  process.exit(1);
}

function findRoot() {
  const fromEnv = process.env.RETROGENIE_ROOT?.trim();
  if (fromEnv) {
    const dir = path.resolve(fromEnv);
    if (isCheckout(dir)) return dir;
    fail(
      `RETROGENIE_ROOT is "${dir}", which has no ${SERVER.replaceAll(path.sep, "/")}. Point RETROGENIE_ROOT at your RetroGenie checkout folder, then reload the Power.`,
    );
  }
  const starts = [process.cwd(), process.env.PWD, process.env.INIT_CWD, process.env.PLUGIN_ROOT];
  for (const start of starts) {
    if (!start) continue;
    const found = walkUp(start);
    if (found) return found;
  }
  for (const folder of kiroWorkspaceFolders()) {
    const found = walkUp(folder);
    if (found) return found;
  }
  return null;
}

const root = findRoot();
if (root === null) {
  fail(
    "no RetroGenie checkout found. Set RETROGENIE_ROOT to your checkout folder (the one that holds tools/retrogenie-mcp), or open Kiro inside it, then reload the Power.",
  );
}
// The server only starts when its own bin file is the entry script, so run it as a child
// that shares our stdio instead of importing it.
const child = spawn(process.execPath, [path.join(root, SERVER)], {
  cwd: root,
  env: { ...process.env, RETROGENIE_ROOT: root },
  stdio: "inherit",
});
child.on("error", (error) => fail(`could not start the server: ${error.message}`));
child.on("exit", (code, signal) => {
  process.exit(signal ? 1 : (code ?? 0));
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
