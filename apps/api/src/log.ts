// One JSON line per request. Only the fields of LogEntry are ever written (requirements R6.7, R6.8):
// no wish, recipe, IP, or error message.
export interface LogEntry {
  readonly route: "genie" | "avatar";
  readonly status: number;
  readonly level?: number;
  readonly ops?: number;
  readonly retries?: number;
  readonly latencyMs: number;
  readonly code?: string;
}

export function writeLog(entry: LogEntry): void {
  console.log(JSON.stringify(entry));
}
