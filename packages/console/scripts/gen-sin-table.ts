// One-off generator for SIN_TABLE in src/fx-trig.ts. Spec: console-runtime, task 3.3
// (design "Fixed-point math", Trig). This is not simulation code, so Math.sin is
// allowed here. The runtime only reads the committed literal.
//
// Run it by hand with `node --experimental-strip-types scripts/gen-sin-table.ts`
// from packages/console, then paste the output into src/fx-trig.ts.
// Importing this module must have no side effects, so tests can call buildSinTable.

// Node globals are not typed in this package (no @types/node), so they are read
// through a narrow local type.
interface ScriptHost {
  process?: { argv?: readonly string[] };
  console?: { log(line: string): void };
}

// Only the first quarter (angles 0..64) is computed with sin. The rest is mirrored,
// so sin(128 - a) = sin(a) and sin(a + 128) = -sin(a) hold exactly in the table.
export function buildSinTable(): number[] {
  const quarter: number[] = [];
  for (let i = 0; i <= 64; i++) {
    quarter.push(Math.round(256 * Math.sin((2 * Math.PI * i) / 256)));
  }
  const table: number[] = [];
  for (let a = 0; a < 256; a++) {
    if (a <= 64) {
      table.push(quarter[a] as number);
    } else if (a <= 128) {
      table.push(quarter[128 - a] as number);
    } else {
      // `0 - v` keeps a zero as +0. Negating with `-v` would turn it into -0.
      table.push(0 - (table[a - 128] as number));
    }
  }
  return table;
}

export function formatSinTableLiteral(table: readonly number[]): string {
  const lines = ["export const SIN_TABLE: readonly number[] = ["];
  for (let row = 0; row < table.length; row += 16) {
    lines.push(`  ${table.slice(row, row + 16).join(", ")},`);
  }
  lines.push("];");
  return lines.join("\n");
}

const host = globalThis as unknown as ScriptHost;
const entry = host.process?.argv?.[1] ?? "";
if (entry.endsWith("gen-sin-table.ts")) {
  host.console?.log(formatSinTableLiteral(buildSinTable()));
}
