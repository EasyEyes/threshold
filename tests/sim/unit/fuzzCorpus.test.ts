import { describe, expect, test, beforeEach, afterEach } from "@jest/globals";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { gitVouchedTables, loadCorpus } from "../../../server/fuzz/corpus";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fuzz-corpus-"));
  writeFileSync(join(dir, "b.csv"), "_about,b");
  writeFileSync(join(dir, "a.csv"), "_about,a");
  // Transient: written into examples/tables by the audit/compile test suites.
  writeFileSync(join(dir, "node-audit-4242.csv"), "_about,audit");
  writeFileSync(join(dir, "fuzz-TMP-1-2.csv"), "_about,fuzz");
  writeFileSync(join(dir, "notes.txt"), "not a table");
  mkdirSync(join(dir, "sub"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("fuzz corpus loading", () => {
  test("ADVERSARIAL: only tables vouched for by git are corpus parents", () => {
    // A transient test artifact (node-audit-<pid>.csv) parented a generated
    // table once: its lineage cannot be reproduced after the file is gone.
    const corpus = loadCorpus(dir, () => new Set(["a.csv", "b.csv"]));
    expect(corpus.map((c) => c.name)).toEqual(["a.csv", "b.csv"]);
    expect(corpus[0].csv).toBe("_about,a");
  });

  test("git unavailable → fall back to every table except fuzz artifacts", () => {
    const corpus = loadCorpus(dir, () => {
      throw new Error("not a git repository");
    });
    expect(corpus.map((c) => c.name)).toEqual([
      "a.csv",
      "b.csv",
      "node-audit-4242.csv",
    ]);
  });

  test("a vouched-for name missing on disk, and directories, are ignored", () => {
    const corpus = loadCorpus(dir, () => new Set(["a.csv", "gone.csv", "sub"]));
    expect(corpus.map((c) => c.name)).toEqual(["a.csv"]);
  });

  test("in this repo: tracked example tables and tracked sim assets are vouched for, audit leftovers are not", () => {
    // examples/*/** is gitignored, so the sim tables are tracked as
    // tests/sim/assets/*.csv and merely copied into examples/tables.
    const vouched = gitVouchedTables(process.cwd());
    expect(vouched).not.toBeNull();
    expect(vouched!.has("demoExperiment.csv")).toBe(true);
    expect(vouched!.has("letter-sim.csv")).toBe(true);
    expect([...vouched!].some((name) => name.startsWith("node-audit-"))).toBe(
      false,
    );
  });
});
