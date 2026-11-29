import { spawn } from "node:child_process";

const DEFAULT_PORTS: readonly number[] = [
  5173, 5174, 5175, 5176, 5177, 5178, 5179, 5180, 5181, 5182, 5183,
];
const DEFAULT_TIMEOUT_MS = 400;
const PING_PATH = "/__retrogenie/ping";
const EXPECTED_APP = "retrogenie-web";

export interface DevServerInfo {
  readonly origin: string;
  readonly cartridges: readonly string[];
}

export interface FindDevServerOptions {
  readonly ports?: readonly number[] | undefined;
  readonly timeoutMs?: number | undefined;
  readonly envUrl?: string | undefined;
}

function isLocalhostOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

async function probeOrigin(origin: string, timeoutMs: number): Promise<DevServerInfo | null> {
  try {
    const res = await fetch(`${origin}${PING_PATH}`, {
      method: "GET",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as unknown;
    if (typeof body !== "object" || body === null) return null;
    const record = body as Record<string, unknown>;
    if (record.app !== EXPECTED_APP || !Array.isArray(record.cartridges)) return null;
    const cartridges = record.cartridges.filter((item): item is string => typeof item === "string");
    return { origin, cartridges };
  } catch {
    return null;
  }
}

/**
 * Discovers a running `@retrogenie/web` dev server via `RETROGENIE_DEV_URL` (localhost/127.0.0.1 only)
 * or by probing `http://localhost:<port>/__retrogenie/ping` across ports 5173..5183 in parallel.
 */
export async function findDevServer(options?: FindDevServerOptions): Promise<DevServerInfo | null> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const rawEnv = (options?.envUrl ?? process.env.RETROGENIE_DEV_URL)?.trim();

  if (rawEnv) {
    const localOrigin = isLocalhostOrigin(rawEnv);
    if (localOrigin !== null) {
      return probeOrigin(localOrigin, timeoutMs);
    }
    process.stderr.write(
      `Ignoring RETROGENIE_DEV_URL="${rawEnv}": only http://localhost or http://127.0.0.1 URLs are allowed.\n`,
    );
  }

  const ports = options?.ports ?? DEFAULT_PORTS;
  if (ports.length === 0) return null;

  const results = await Promise.all(
    ports.map((port) => probeOrigin(`http://localhost:${port}`, timeoutMs)),
  );
  return results.find((entry): entry is DevServerInfo => entry !== null) ?? null;
}

/** What `start` returns: a way to hear that the start command failed, so waiting can stop early. */
export interface StartedDevServer {
  readonly onFailure: (callback: () => void) => void;
}
export interface EnsureDevServerOptions extends FindDevServerOptions {
  /** Starts the dev server from the repo root. Tests inject this; the default runs pnpm. */
  readonly start?: ((root: string) => StartedDevServer) | undefined;
  /** How long to wait for the started server to answer the ping. Default 30 s. */
  readonly waitMs?: number | undefined;
  /** Time between pings while waiting. Default 500 ms. */
  readonly pollMs?: number | undefined;
}
const DEFAULT_WAIT_MS = 30_000;
const DEFAULT_POLL_MS = 500;
/** The command that starts the `@retrogenie/web` dev server, shown when it cannot be started. */
export const DEV_SERVER_COMMAND = "pnpm --filter @retrogenie/web dev";
/** Starts the web dev server as a background process that outlives the MCP server. */
export function startDevServerInBackground(root: string): StartedDevServer {
  const child = spawn("pnpm", ["--filter", "@retrogenie/web", "dev"], {
    cwd: root,
    detached: true,
    stdio: "ignore",
    shell: process.platform === "win32",
  });
  child.unref();
  return {
    onFailure: (callback) => {
      child.on("error", callback);
      child.on("exit", (code) => {
        if (code !== 0) callback();
      });
    },
  };
}
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
/**
 * Returns the running dev server, or starts one from `root` and waits for it to answer the ping.
 * Returns null when it does not answer in time or the start command fails.
 */
export async function ensureDevServer(
  root: string,
  options: EnsureDevServerOptions = {},
): Promise<DevServerInfo | null> {
  const running = await findDevServer(options);
  if (running !== null) return running;
  const handle = (options.start ?? startDevServerInBackground)(root);
  let failed = false;
  handle.onFailure(() => {
    failed = true;
  });
  const deadline = Date.now() + (options.waitMs ?? DEFAULT_WAIT_MS);
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  while (!failed && Date.now() < deadline) {
    await sleep(pollMs);
    const found = await findDevServer(options);
    if (found !== null) return found;
  }
  return null;
}
