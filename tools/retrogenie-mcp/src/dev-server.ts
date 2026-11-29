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
