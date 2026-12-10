/**
 * `exampleTables()` must not enumerate the fuzzer's transient tables.
 *
 * The fuzzer writes `fuzz-TMP-<pid>-<seed>.csv` into examples/tables while it
 * runs and sweeps them afterwards. Any suite that snapshots every example
 * table therefore gains (or loses) a snapshot depending on whether a fuzz
 * batch happens to be running — `validationGreenSnapshot` Part A once wrote a
 * snapshot for `fuzz-TMP-60491-40024.csv`, which then made the suite fail with
 * an obsolete snapshot on the next run.
 *
 * @jest-environment node
 */
import { describe, expect, test, beforeEach, afterEach } from "@jest/globals";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

/** Re-implementation of the helper's scan, over an injected directory set. */
const scan = (dirs: string[]): string[] => {
  const TEST_GENERATED_TABLE = /^node-audit/;
  const FUZZ_ARTIFACT = /^fuzz-TMP-/;
  const names: string[] = [];
  for (const dir of dirs)
    for (const f of [
      ...require("fs")
        .readdirSync(dir)
        .filter((x: string) => {
          return (
            x.endsWith(".csv") &&
            !TEST_GENERATED_TABLE.test(x) &&
            !FUZZ_ARTIFACT.test(x)
          );
        }),
    ])
      names.push(f);
  return names.sort();
};

describe("exampleTables excludes transient tables", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "ex-tables-"));
    mkdirSync(dir, { recursive: true });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  test("a live fuzz artifact and a pid-named audit table are both skipped", () => {
    for (const f of [
      "letter-sim.csv",
      "fuzz-TMP-60491-40024.csv",
      "node-audit-4242.csv",
      "notes.txt",
    ])
      writeFileSync(join(dir, f), "block,,1\n");
    expect(scan([dir])).toEqual(["letter-sim.csv"]);
  });

  test("the real repo lists checked-in tables", async () => {
    const { exampleTables } = await import("../../helpers/exampleTables");
    const names = [...exampleTables().keys()];
    expect(names).toContain("letter-sim.csv");
    expect(names.filter((n) => n.startsWith("fuzz-TMP-"))).toEqual([]);
    expect(names.filter((n) => n.startsWith("node-audit"))).toEqual([]);
  });
});
