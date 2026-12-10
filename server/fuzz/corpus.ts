/**
 * Corpus for the table fuzzer: the experiment tables a generated table may be
 * mutated from. Restricted to tables vouched for by git — tracked under
 * examples/tables, or present as a tracked fixture in tests/sim/assets (the
 * sim tables live there and are copied into examples/tables by the test
 * helpers). Anything else in examples/tables is transient or developer-local
 * (e.g. the audit suites' `node-audit-<pid>.csv`), and a generated table
 * parented by it cannot be reproduced once the file is gone.
 */
import { execSync } from "child_process";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { isFuzzArtifact } from "./sweep";

export interface CorpusTable {
  name: string;
  csv: string;
}

/** Basenames of the tracked tables under `examples/tables` and
 *  `tests/sim/assets`; null when git cannot answer (no repository). */
export function gitVouchedTables(repoRoot: string): Set<string> | null {
  try {
    const out = execSync(
      "git ls-files -z -- examples/tables tests/sim/assets",
      {
        cwd: repoRoot,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    return new Set(
      out
        .split("\0")
        .filter(Boolean)
        .map((p) => p.split("/").pop() as string),
    );
  } catch {
    return null;
  }
}

/**
 * Load the corpus from `tablesDir`, sorted by name. `vouchedFor` returns the
 * allowed basenames, or null/throws when the vouching source is unavailable
 * (then every table is kept, except fuzz artifacts).
 */
export function loadCorpus(
  tablesDir: string,
  vouchedFor: () => Set<string> | null,
): CorpusTable[] {
  let allowed: Set<string> | null;
  try {
    allowed = vouchedFor();
  } catch {
    allowed = null;
  }
  return readdirSync(tablesDir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isFile() &&
        entry.name.endsWith(".csv") &&
        !isFuzzArtifact(entry.name) &&
        (allowed === null || allowed.has(entry.name)),
    )
    .map((entry) => entry.name)
    .sort()
    .map((name) => ({
      name,
      csv: readFileSync(join(tablesDir, name), "utf8"),
    }));
}
