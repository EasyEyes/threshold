/**
 * Append-only fuzz ledger. Crash-safe by construction: every record and
 * finding line is flushed with appendFileSync at write time, so a SIGINT (or
 * crash) mid-batch never loses history. State is re-folded from the JSONL
 * files on every load — nothing is cached in memory across processes.
 *
 * Files under the ledger dir (all gitignored, e.g. fuzz/):
 *   ledger.jsonl      one record per fuzzed table (params included → coverage
 *                     is recounted from this file on read)
 *   findings.jsonl    one line per finding occurrence (dedup by signature on
 *                     load; suppressed known-issues are recorded but not filed)
 *   known-issues.json optional [{pattern, note}] — case-insensitive substring
 *                     match against signatures; matching findings are recorded
 *                     with status "known" instead of "open"
 *   triage.json       optional {signature: verdict} — findings repro'd by hand
 *                     and retired (status "triaged"); exact signatures only
 */
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
} from "fs";
import { createHash } from "crypto";
import { join } from "path";
import type { GlossarySpec } from "./glossaryAdapter";
import { pairKey } from "./tableGen";
import { runtimeFileable } from "./oracles";

export interface LedgerRecord {
  ts: number;
  tier: "compiler" | "runtime";
  batch: string;
  table: string;
  genSeed: number;
  origin: string;
  outcome: string;
  glossaryVersion: string;
  params: string[];
  signature?: string;
  /** Runtime tier only: what the experiment actually did (0/0 = the device
   *  compatibility gate stopped the run before any trial). */
  trialsCompleted?: number;
  trialsTotal?: number;
  /** Statements newly covered by this runtime run (istanbul tier). */
  newCov?: number;
}

export interface Finding {
  firstTs: number;
  batch: string;
  tier: string;
  kind: string;
  signature: string;
  glossaryVersion: string;
  tablePath: string;
  repro: string;
  status: "open" | "known" | "triaged";
  count: number;
}

export interface NewFinding {
  tier: string;
  kind: string;
  signature: string;
  glossaryVersion: string;
  tablePath: string;
  repro: string;
}

const LEDGER = "ledger.jsonl";
const FINDINGS = "findings.jsonl";
const KNOWN = "known-issues.json";
const TRIAGE = "triage.json";

interface KnownIssue {
  pattern: string;
  note: string;
}

/**
 * Immutable, content-addressed copy of a finding's table under `dir`.
 * Corpus files are named by seed and are overwritten whenever that seed is
 * regenerated (the e2e smoke test reuses seed 4242), which would silently
 * replace the repro of whatever finding points there. Returns null when the
 * source no longer exists.
 */
export function archiveFindingTable(
  srcPath: string,
  dir: string,
): string | null {
  if (!existsSync(srcPath)) return null;
  mkdirSync(dir, { recursive: true });
  const hash = createHash("sha1")
    .update(readFileSync(srcPath))
    .digest("hex")
    .slice(0, 16);
  const dest = join(dir, `${hash}.csv`);
  if (!existsSync(dest)) copyFileSync(srcPath, dest);
  return dest;
}

export class Ledger {
  private dir: string;

  constructor(dir: string) {
    this.dir = dir;
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  }

  private readJsonl(name: string): Record<string, unknown>[] {
    const p = join(this.dir, name);
    if (!existsSync(p)) return [];
    return readFileSync(p, "utf-8")
      .split("\n")
      .filter((l) => l.trim() !== "")
      .map((l) => JSON.parse(l));
  }

  appendRecord(rec: LedgerRecord): void {
    appendFileSync(join(this.dir, LEDGER), JSON.stringify(rec) + "\n");
  }

  /** Recount param coverage from ledger history. */
  loadCoverage(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const line of this.readJsonl(LEDGER)) {
      const params = Array.isArray(line.params)
        ? (line.params as string[])
        : [];
      for (const p of params) counts.set(p, (counts.get(p) ?? 0) + 1);
    }
    return counts;
  }

  /** Per corpus origin: runtime runs, and how many reached a trial (a run
   *  stopped by the device-compatibility gate before any trial covered
   *  nothing — such origins are poor runtime parents). */
  loadExperimentCoverage(): Map<string, { runs: number; covered: number }> {
    const cov = new Map<string, { runs: number; covered: number }>();
    for (const line of this.readJsonl(LEDGER)) {
      if (line.tier !== "runtime" || line.outcome !== "completed") continue;
      const origin = String(line.origin ?? "");
      const c = cov.get(origin) ?? { runs: 0, covered: 0 };
      c.runs++;
      if (Number(line.trialsCompleted ?? 0) > 0) c.covered++;
      cov.set(origin, c);
    }
    return cov;
  }

  /** (param, value) pairs a parameter sweep already tried — rejected or run,
   *  trying them again buys nothing. */
  sweptLabels(): Set<string> {
    const labels = new Set<string>();
    for (const line of this.readJsonl(LEDGER)) {
      const table = String(line.table ?? "");
      if (table.startsWith("sweep-")) labels.add(table);
    }
    return labels;
  }

  /** Pair co-occurrence counts (pairKey → times co-fuzzed), folded from
   *  ledger history — the substrate for pairwise-within-feature-group
   *  generation biasing. */
  loadPairCounts(): Map<string, number> {
    const pairs = new Map<string, number>();
    for (const line of this.readJsonl(LEDGER)) {
      const params = (
        Array.isArray(line.params) ? (line.params as string[]) : []
      ).map((p) => p.toLowerCase());
      for (let i = 0; i < params.length; i++)
        for (let j = i + 1; j < params.length; j++) {
          const k = pairKey(params[i], params[j]);
          pairs.set(k, (pairs.get(k) ?? 0) + 1);
        }
    }
    return pairs;
  }

  /** Per-corpus-table coverage yield folded from ledger history (runtime
   *  tier with --coverage): drives corpus-pick exploration bias. */
  loadCorpusStats(): Map<string, { runs: number; newCovTotal: number }> {
    const stats = new Map<string, { runs: number; newCovTotal: number }>();
    for (const line of this.readJsonl(LEDGER)) {
      const origin = String(line.origin ?? "");
      if (!origin) continue;
      const s = stats.get(origin) ?? { runs: 0, newCovTotal: 0 };
      s.runs++;
      s.newCovTotal += Number(line.newCov ?? 0) || 0;
      stats.set(origin, s);
    }
    return stats;
  }

  private knownIssues(): KnownIssue[] {
    const p = join(this.dir, KNOWN);
    if (!existsSync(p)) return [];
    try {
      return JSON.parse(readFileSync(p, "utf-8")) as KnownIssue[];
    } catch (err) {
      throw new Error(
        `fuzz/known-issues.json is not valid JSON (${
          (err as Error).message
        }) — fix or delete it; ` +
          `refusing to fuzz with suppression silently disabled.`,
      );
    }
  }

  isKnown(signature: string): boolean {
    const sig = signature.toLowerCase();
    return this.knownIssues().some((k) =>
      sig.includes(k.pattern.toLowerCase()),
    );
  }

  /** Verdicts from repro by hand: exact signature → note. Unlike
   *  known-issues (substring patterns that also suppress FUTURE matches), a
   *  triage mark only retires the finding it names. */
  isTriaged(signature: string): boolean {
    const p = join(this.dir, TRIAGE);
    if (!existsSync(p)) return false;
    let verdicts: Record<string, string>;
    try {
      verdicts = JSON.parse(readFileSync(p, "utf-8"));
    } catch (err) {
      throw new Error(
        `fuzz/triage.json is not valid JSON (${
          (err as Error).message
        }) — fix or delete it.`,
      );
    }
    return Object.hasOwn(verdicts, signature);
  }

  /** Fold findings.jsonl into current state (dedup by signature). */
  loadFindings(): Finding[] {
    const bySig = new Map<string, Finding>();
    for (const line of this.readJsonl(FINDINGS)) {
      const sig = String(line.signature);
      const existing = bySig.get(sig);
      if (existing) {
        existing.count++;
        continue;
      }
      bySig.set(sig, {
        firstTs: Number(line.ts ?? 0),
        batch: String(line.batch ?? ""),
        tier: String(line.tier),
        kind: String(line.kind),
        signature: sig,
        glossaryVersion: String(line.glossaryVersion ?? ""),
        tablePath: String(line.tablePath ?? ""),
        repro: String(line.repro ?? ""),
        // Re-triage at fold time: a pattern added AFTER the first occurrence
        // must flip an open finding to known (and stay known if removed
        // lines were suppressed at append time).
        status:
          (String(line.tier) === "runtime" &&
            !runtimeFileable(String(line.kind), sig)) ||
          line.suppressed ||
          this.isKnown(sig)
            ? "known"
            : this.isTriaged(sig)
            ? "triaged"
            : "open",
        count: 1,
      });
    }
    return [...bySig.values()];
  }

  /**
   * Record a finding occurrence. Returns whether this was a NEW open finding
   * (first occurrence, not suppressed by known-issues).
   */
  recordFinding(
    f: NewFinding,
    batch = "",
  ): { filed: boolean; suppressed: boolean } {
    const suppressed =
      this.isKnown(f.signature) ||
      (f.tier === "runtime" && !runtimeFileable(f.kind, f.signature));
    const already = this.loadFindings().some(
      (x) => x.signature === f.signature,
    );
    appendFileSync(
      join(this.dir, FINDINGS),
      JSON.stringify({ ...f, ts: Date.now(), batch, suppressed }) + "\n",
    );
    return { filed: !already && !suppressed, suppressed };
  }

  /** Human/agent report, hard-capped at 80 lines. */
  buildReport(spec: GlossarySpec, batchName?: string): string {
    const records = this.readJsonl(LEDGER);
    const findings = this.loadFindings();
    const batches = [...new Set(records.map((r) => String(r.batch)))];
    const lines: string[] = [];
    lines.push("# Fuzz report");
    lines.push(
      `batches: ${batches.length} (latest: ${batches
        .slice(-3)
        .join(", ")}) | tables fuzzed: ${records.length}` +
        (batchName ? ` (this run: ${batchName})` : ""),
    );
    const open = findings.filter((f) => f.status === "open");
    const known = findings.filter((f) => f.status === "known");
    const triaged = findings.filter((f) => f.status === "triaged");
    // A finding from an older glossary may already be fixed (or the param may
    // no longer exist): keep it visible, but out of the triage list.
    const stale = open.filter((f) => f.glossaryVersion !== spec.version);
    const current = open.filter((f) => f.glossaryVersion === spec.version);
    lines.push(
      `findings: ${current.length} open, ${stale.length} stale, ${known.length} known/suppressed, ${triaged.length} triaged`,
    );
    const tableNote = (path: string) =>
      existsSync(path) ? "" : " (table missing)";
    if (current.length > 0) {
      lines.push("", "## Open findings");
      for (const f of current.slice(0, 10))
        lines.push(
          `- [${f.kind}] ×${f.count} ${f.signature.slice(0, 90)} → ${
            f.tablePath
          }${tableNote(f.tablePath)}`,
        );
    }
    if (stale.length > 0) {
      const versions = [...new Set(stale.map((f) => f.glossaryVersion))].join(
        ", ",
      );
      lines.push(
        "",
        `## Stale (glossary ${versions}, current ${spec.version}) — repro before triaging`,
      );
      for (const f of stale.slice(0, 5))
        lines.push(
          `- [${f.kind}] ×${f.count} ${f.signature.slice(0, 80)} (${
            f.glossaryVersion
          })${tableNote(f.tablePath)}`,
        );
    }
    if (known.length > 0) {
      lines.push("", "## Known (suppressed)");
      for (const f of known.slice(0, 5))
        lines.push(`- [${f.kind}] ×${f.count} ${f.signature.slice(0, 80)}`);
    }
    const runtimeRecords = records.filter((r) => r.tier === "runtime");
    // Only records that carry trial counts can be judged (older records were
    // written before the fields existed).
    const measured = runtimeRecords.filter(
      (r) => typeof r.trialsCompleted === "number",
    );
    const vacuous = measured.filter(
      (r) => r.outcome === "completed" && r.trialsCompleted === 0,
    );
    if (vacuous.length > 0)
      lines.push(
        "",
        `runtime: ${vacuous.length}/${measured.length} completed runs reached 0 trials ` +
          "(device/compatibility gate — no experiment coverage)",
      );
    const coverage = this.loadCoverage();
    const unfuzzed = spec.params
      .map((p) => p.name)
      .filter((n) => !coverage.has(n))
      .sort()
      .slice(0, 12);
    const total = spec.params.length;
    const covered =
      total - spec.params.filter((p) => !coverage.has(p.name)).length;
    lines.push("", `## Coverage: ${covered}/${total} glossary params fuzzed`);
    if (unfuzzed.length > 0) lines.push(`never fuzzed: ${unfuzzed.join(", ")}`);
    return lines.slice(0, 80).join("\n");
  }
}
