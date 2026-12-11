import { describe, test, expect, beforeEach, afterEach } from "@jest/globals";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  mkdirSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { Ledger, archiveFindingTable } from "../../../server/fuzz/ledger";
import type { GlossarySpec } from "../../../server/fuzz/glossaryAdapter";

const spec: GlossarySpec = {
  version: "1.0",
  params: [
    {
      name: "_seen",
      scope: "global",
      type: "boolean",
      obsolete: false,
      default: "TRUE",
      categories: [],
      example: "",
    },
    {
      name: "_seen",
      scope: "global",
      type: "boolean",
      obsolete: false,
      default: "TRUE",
      categories: [],
      example: "",
    },
    {
      name: "_unfuzzed1",
      scope: "global",
      type: "boolean",
      obsolete: false,
      default: "TRUE",
      categories: [],
      example: "",
    },
    {
      name: "_unfuzzed2",
      scope: "global",
      type: "boolean",
      obsolete: false,
      default: "TRUE",
      categories: [],
      example: "",
    },
  ],
  obsolete: [],
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fuzz-ledger-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("fuzz ledger", () => {
  test("records survive reload; coverage recounted from ledger", () => {
    const l = new Ledger(dir);
    l.appendRecord({
      ts: 1,
      tier: "compiler",
      batch: "b1",
      table: "t1",
      genSeed: 1,
      origin: "tiny.csv",
      outcome: "rejected",
      glossaryVersion: "1.0",
      params: ["_seen", "conditionTrials"],
    });
    const l2 = new Ledger(dir);
    const cov = l2.loadCoverage();
    expect(cov.get("_seen")).toBe(1);
    expect(cov.get("conditionTrials")).toBe(1);
    expect(cov.get("_nope")).toBeUndefined();
  });

  test("findings dedup by signature and count occurrences", () => {
    const l = new Ledger(dir);
    const f1 = l.recordFinding({
      tier: "runtime",
      kind: "runtime-fatal",
      signature: "runtime-fatal|invalid parameter name _tweak",
      glossaryVersion: "1.0",
      tablePath: "fuzz/corpus/x.csv",
      repro: "npm run drill:sim -- x 2",
    });
    expect(f1.filed).toBe(true);
    const f2 = l.recordFinding({
      tier: "runtime",
      kind: "runtime-fatal",
      signature: "runtime-fatal|invalid parameter name _tweak",
      glossaryVersion: "1.0",
      tablePath: "fuzz/corpus/y.csv",
      repro: "npm run drill:sim -- y 2",
    });
    expect(f2.filed).toBe(false); // dedup: same signature
    const folded = new Ledger(dir).loadFindings();
    expect(folded.length).toBe(1);
    expect(folded[0].count).toBe(2);
    expect(folded[0].status).toBe("open");
  });

  test("known issues suppress new findings (substring, case-insensitive)", () => {
    writeFileSync(
      join(dir, "known-issues.json"),
      JSON.stringify([{ pattern: "excludetubetweak", note: "documented bug" }]),
    );
    const l = new Ledger(dir);
    const r = l.recordFinding({
      tier: "runtime",
      kind: "runtime-fatal",
      signature:
        "runtime-fatal|invalid parameter name _calibrateDistanceExcludeTubeTweak",
      glossaryVersion: "31.2",
      tablePath: "fuzz/corpus/z.csv",
      repro: "npm run drill:sim -- z 2",
    });
    expect(r.filed).toBe(false);
    expect(r.suppressed).toBe(true);
  });

  test("report includes batch stats, finding counts, unfuzzed params, and stays capped", () => {
    const l = new Ledger(dir);
    l.appendRecord({
      ts: 1,
      tier: "compiler",
      batch: "b1",
      table: "t1",
      genSeed: 1,
      origin: "tiny.csv",
      outcome: "accepted",
      glossaryVersion: "1.0",
      params: ["_seen"],
    });
    l.recordFinding({
      tier: "compiler",
      kind: "compiler-crash",
      signature: "compiler-crash|x",
      glossaryVersion: "1.0",
      tablePath: "a.csv",
      repro: "npm run fuzz -- compiler --seed 1",
    });
    const report = l.buildReport(spec);
    expect(report).toContain("b1");
    expect(report).toMatch(/finding/i);
    expect(report).toContain("_unfuzzed1");
    expect(report).toContain("_unfuzzed2");
    expect(report.split("\n").length).toBeLessThanOrEqual(80);
  });

  test("ADVERSARIAL: adding a known-issue pattern re-triages an open finding on reload", () => {
    const l = new Ledger(dir);
    const sig = "runtime-fatal|invalid parameter name _futurebug";
    const r1 = l.recordFinding({
      tier: "runtime",
      kind: "runtime-fatal",
      signature: sig,
      glossaryVersion: "1.0",
      tablePath: "fuzz/corpus/x.csv",
      repro: "npm run drill:sim -- x 2",
    });
    expect(r1.filed).toBe(true);
    // Later, the bug is documented and its pattern added to known-issues.
    writeFileSync(
      join(dir, "known-issues.json"),
      JSON.stringify([{ pattern: "_futurebug", note: "now documented" }]),
    );
    const folded = new Ledger(dir).loadFindings();
    expect(folded.find((f) => f.signature === sig)?.status).toBe("known");
  });

  test("ADVERSARIAL: a finding's repro table is archived content-addressed, immune to same-seed overwrites", () => {
    // Corpus files are named by seed; the e2e smoke test reuses seed 4242 and
    // overwrites fuzz/corpus/gen-4242.csv, which used to replace the repro of
    // whatever finding pointed there.
    const src = join(dir, "gen-4242.csv");
    writeFileSync(src, "_about,first\nblock,,1\n");
    const archiveDir = join(dir, "tables");
    const first = archiveFindingTable(src, archiveDir);
    expect(first).toContain(archiveDir);
    expect(readFileSync(first!, "utf-8")).toContain("first");

    writeFileSync(src, "_about,replaced\nblock,,1\n");
    expect(readFileSync(first!, "utf-8")).toContain("first");
    expect(archiveFindingTable(src, archiveDir)).not.toBe(first);

    // Same content → same archive path (no duplicate); missing → null.
    const same = join(dir, "copy.csv");
    writeFileSync(same, "_about,first\nblock,,1\n");
    expect(archiveFindingTable(same, archiveDir)).toBe(first);
    expect(archiveFindingTable(join(dir, "gone.csv"), archiveDir)).toBeNull();
    // Re-filing from the archive itself must be a no-op, not a self-copy error.
    expect(archiveFindingTable(first!, archiveDir)).toBe(first);
  });

  test("ADVERSARIAL: a triaged finding leaves open/stale and is counted — without suppressing other signatures", () => {
    const l = new Ledger(dir);
    const base = {
      tier: "runtime",
      kind: "runtime-fatal",
      glossaryVersion: "0.9",
      tablePath: "fuzz/corpus/old.csv",
      repro: "npm run fuzz -- runtime --seed 1",
    };
    l.recordFinding({ ...base, signature: "runtime-fatal|failed" });
    // Repro'd by hand: no longer fails on current code. Record the verdict.
    writeFileSync(
      join(dir, "triage.json"),
      JSON.stringify({ "runtime-fatal|failed": "repro by hand: completes" }),
    );
    const report = new Ledger(dir).buildReport(spec);
    expect(report).toMatch(/triaged/i);
    expect(report).not.toContain("Stale");
    expect(report).not.toContain("runtime-fatal|failed");
    // Exact-signature mark, unlike the substring patterns of known-issues.
    const other = new Ledger(dir).recordFinding({
      ...base,
      glossaryVersion: "1.0",
      signature: "runtime-fatal|failed badly",
    });
    expect(other).toEqual({ filed: true, suppressed: false });
  });

  test("ADVERSARIAL: corrupt triage.json fails loudly, like known-issues.json", () => {
    writeFileSync(join(dir, "triage.json"), "{not json");
    const l = new Ledger(dir);
    expect(() => l.isTriaged("anything")).toThrow(
      /triage\.json is not valid JSON/,
    );
  });

  test("ADVERSARIAL: infrastructure timeouts fold as known; experiment deadlines stay open", () => {
    const l = new Ledger(dir);
    const base = {
      tier: "runtime",
      kind: "timeout",
      glossaryVersion: "1.0",
      tablePath: "fuzz/corpus/x.csv",
      repro: "npm run fuzz -- runtime --seed 1",
    };
    const infra = l.recordFinding({
      ...base,
      signature: "timeout|page-ready origin=x.csv",
    });
    expect(infra.filed).toBe(false);
    expect(infra.suppressed).toBe(true);
    const deadline = l.recordFinding({
      ...base,
      signature: "timeout|deadline exceeded after #s",
    });
    expect(deadline.filed).toBe(true);
    const folded = new Ledger(dir).loadFindings();
    expect(folded.find((f) => f.signature.includes("page-ready"))?.status).toBe(
      "known",
    );
    expect(
      folded.find((f) => f.signature.includes("deadline exceeded"))?.status,
    ).toBe("open");
  });

  test("ADVERSARIAL: corrupt known-issues.json fails loudly, not silently unsuppressed", () => {
    writeFileSync(join(dir, "known-issues.json"), "{not json");
    const l = new Ledger(dir);
    expect(() => l.isKnown("anything")).toThrow(/known-issues/i);
  });

  test("loadPairCounts derives sorted co-occurrence keys from ledger history", () => {
    const l = new Ledger(dir);
    l.appendRecord({
      ts: 1,
      tier: "compiler",
      batch: "b",
      table: "t1",
      genSeed: 1,
      origin: "mutant",
      outcome: "rejected",
      glossaryVersion: "1",
      params: ["_alpha", "_beta", "_shared"],
    });
    l.appendRecord({
      ts: 2,
      tier: "runtime",
      batch: "b",
      table: "t2",
      genSeed: 2,
      origin: "mutant",
      outcome: "completed",
      glossaryVersion: "1",
      params: ["_gamma", "_shared"],
    });
    const pairs = new Ledger(dir).loadPairCounts();
    expect(pairs.get("_alpha|_beta")).toBe(1);
    expect(pairs.get("_alpha|_shared")).toBe(1);
    expect(pairs.get("_gamma|_shared")).toBe(1);
    expect(pairs.has("_alpha|_gamma")).toBe(false);
  });

  test("loadCorpusStats folds per-origin new-coverage from ledger history", () => {
    const l = new Ledger(dir);
    const rec = (ts: number, origin: string, newCov?: number) => ({
      ts,
      tier: "runtime" as const,
      batch: "b",
      table: `t${ts}`,
      genSeed: ts,
      origin,
      outcome: "completed",
      glossaryVersion: "1",
      params: [],
      ...(newCov === undefined ? {} : { newCov }),
    });
    l.appendRecord(rec(1, "tinyA.csv", 120));
    l.appendRecord(rec(2, "tinyA.csv", 40));
    l.appendRecord(rec(3, "tinyB.csv"));
    const stats = new Ledger(dir).loadCorpusStats();
    expect(stats.get("tinyA.csv")).toEqual({ runs: 2, newCovTotal: 160 });
    expect(stats.get("tinyB.csv")).toEqual({ runs: 1, newCovTotal: 0 });
  });

  test("loadExperimentCoverage: per origin, runs that reached a trial vs gate-stopped", () => {
    const l = new Ledger(dir);
    const rec = (origin: string, trials: number | undefined) =>
      l.appendRecord({
        ts: 1,
        tier: "runtime",
        batch: "b",
        table: "t",
        genSeed: 1,
        origin,
        outcome: "completed",
        glossaryVersion: "1.0",
        params: ["x"],
        ...(trials === undefined ? {} : { trialsCompleted: trials }),
      });
    rec("gate.csv", 0);
    rec("gate.csv", 0);
    rec("real.csv", 0);
    rec("real.csv", 7);
    l.appendRecord({
      ts: 1,
      tier: "compiler",
      batch: "b",
      table: "t",
      genSeed: 1,
      origin: "gate.csv",
      outcome: "accepted",
      glossaryVersion: "1.0",
      params: ["x"],
    });
    const cov = new Ledger(dir).loadExperimentCoverage();
    expect(cov.get("gate.csv")).toEqual({ runs: 2, covered: 0 });
    expect(cov.get("real.csv")).toEqual({ runs: 2, covered: 1 });
  });

  test("sweptLabels: the (param, value) pairs a parameter sweep already tried, for resume", () => {
    const l = new Ledger(dir);
    const rec = (
      table: string,
      tier: "compiler" | "runtime",
      outcome: string,
    ) =>
      l.appendRecord({
        ts: 1,
        tier,
        batch: "b",
        table,
        genSeed: 1,
        origin: "base.csv",
        outcome,
        glossaryVersion: "1.0",
        params: ["x"],
      });
    rec("sweep-x=0", "compiler", "rejected");
    rec("sweep-x=1", "compiler", "accepted");
    rec("sweep-x=1", "runtime", "completed");
    rec("gen-7", "compiler", "accepted");
    expect([...new Ledger(dir).sweptLabels()].sort()).toEqual([
      "sweep-x=0",
      "sweep-x=1",
    ]);
  });

  test("report with no records still renders", () => {
    const report = new Ledger(dir).buildReport(spec);
    expect(report.length).toBeGreaterThan(0);
  });

  test("a table path that no longer exists is flagged in the report", () => {
    const l = new Ledger(dir);
    l.recordFinding({
      tier: "compiler",
      kind: "compiler-crash",
      signature: "compiler-crash|boom",
      glossaryVersion: "1.0",
      tablePath: join(dir, "gone.csv"),
      repro: "npm run fuzz -- compiler --seed 1",
    });
    const line = l
      .buildReport(spec)
      .split("\n")
      .find((x) => x.includes("compiler-crash|boom"));
    expect(line).toBeDefined();
    expect(line).toContain("table missing");
  });

  test("runtime records with zero trials are counted separately from real runs", () => {
    const l = new Ledger(dir);
    const rec = (trialsCompleted: number, trialsTotal: number) => ({
      ts: 1,
      tier: "runtime" as const,
      batch: "b1",
      table: "t.csv",
      genSeed: 1,
      origin: "x-sim.csv",
      outcome: "completed",
      glossaryVersion: "1.0",
      params: ["_seen"],
      trialsCompleted,
      trialsTotal,
    });
    l.appendRecord(rec(0, 0)); // compatibility gate: the experiment never ran
    l.appendRecord(rec(16, 15));
    // A legacy record without trial counts must not be counted as vacuous.
    // @ts-expect-error deliberate legacy shape
    l.appendRecord({
      ...rec(0, 0),
      trialsCompleted: undefined,
      trialsTotal: undefined,
    });
    const report = l.buildReport(spec);
    expect(report).toMatch(/runtime: 1\/2 completed runs reached 0 trials/i);
  });

  test("open findings from an older glossary are separated from triage-ready ones", () => {
    const l = new Ledger(dir);
    l.recordFinding({
      tier: "runtime",
      kind: "stuck",
      signature: "stuck|runaway trials old",
      glossaryVersion: "0.9",
      tablePath: join(dir, "old.csv"),
      repro: "npm run fuzz -- runtime --seed 1",
    });
    l.recordFinding({
      tier: "runtime",
      kind: "stuck",
      signature: "stuck|runaway trials current",
      glossaryVersion: "1.0",
      tablePath: join(dir, "cur.csv"),
      repro: "npm run fuzz -- runtime --seed 2",
    });
    const report = l.buildReport(spec);
    const openAt = report.indexOf("## Open findings");
    const staleAt = report.indexOf("## Stale");
    expect(openAt).toBeGreaterThanOrEqual(0);
    expect(staleAt).toBeGreaterThan(openAt);
    const openSection = report.slice(openAt, staleAt);
    expect(openSection).toContain("runaway trials current");
    expect(openSection).not.toContain("runaway trials old");
    expect(report.slice(staleAt)).toContain("runaway trials old");
    expect(report).toMatch(/stale/i);
  });
});
