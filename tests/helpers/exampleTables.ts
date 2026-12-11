import * as fs from "fs";
import * as path from "path";

// Tables that test suites and tools write into examples/tables while they run:
// the audit fixtures and the table fuzzer's artifacts are both PID-named.
// Snapshotting a live one adds a new key every run (and leaves it obsolete
// afterwards), so they are never treated as example tables.
const TEST_GENERATED_TABLE = /^(node-audit|fuzz-TMP-)/;

/** Only checked-in corpora: developer-local examples are not test fixtures. */
export function exampleTables(): Map<string, string> {
  const tables = new Map<string, string>();
  for (const dir of [
    path.resolve(__dirname, "../sim/assets"),
    path.resolve(__dirname, "../fixtures/validation-tables"),
    path.resolve(__dirname, "../../examples/tables"),
  ]) {
    for (const name of fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".csv") && !TEST_GENERATED_TABLE.test(f))) {
      tables.set(name, path.join(dir, name));
    }
  }
  return new Map([...tables].sort(([a], [b]) => a.localeCompare(b)));
}
