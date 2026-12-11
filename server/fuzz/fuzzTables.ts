// @ts-nocheck — CLI entry file (run via tsx). Uses .ts imports for the sim driver.
/**
 * Experiment-table fuzzer (`npm run fuzz`). Two tiers:
 *
 *   compiler — generate tables, run the real local compiler. Findings: a
 *     compile that THREW (crash) or ACCEPTED a planted invalidity. Fast, no
 *     browser; accepted tables are the candidate pool for the runtime tier.
 *   runtime  — filter generated tables through the compiler, build the valid
 *     ones via `npm run example --simulate`, then simulate() twice with the
 *     same seed and apply the oracles (completion, fatal errors, invariants,
 *     trials accounting, determinism + flake arbitration).
 *   all — both tiers in sequence.
 *
 *   repro    — re-run ONE saved table (what a finding records) through the
 *     compiler and, if accepted, the runtime: `repro <table.csv>`. Prints
 *     REPRODUCED / NOT REPRODUCED and exits 0 / 1.
 *   sweep    — one parameter at a time: base table + the least-fuzzed
 *     parameter at one new value (`sweep <base.csv>...`). Systematic where
 *     the batches are random; a finding's table is minimal by construction.
 *
 * Batches are seeded, but a seed regenerates a table only against the same
 * ledger state (coverage and pair counts bias generation), so findings record
 * the table itself under fuzz/tables/ and point `repro` at it. History lives
 * in fuzz/ (ledger.jsonl, findings.jsonl, triage.json, report.md, corpus/,
 * streams/; gitignored). Exit 0 = no new open findings (repro: reproduced),
 * 1 = findings filed (repro: not reproduced), 2 = usage/environment error.
 *
 * Usage: npm run fuzz -- [all|compiler|runtime] [-n count] [--seed n]
 *        [--invalid-frac f] [--jobs n] [--port n] [--run-timeout-ms n] [--coverage]
 *        [--no-minimize] [--forever] [--report] [--report-only]
 *    or: npm run fuzz -- repro <table.csv> [--expect "<signature>"]
 *    or: npm run fuzz -- sweep <base.csv>... [--sweep-values n] [--sweep-all]
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { basename, join, relative, resolve } from "path";
import { parseFuzzArgs, type FuzzArgs } from "./parseArgs";
import {
  loadSpecFromCache,
  initCompiler,
  compileOne,
  stillContainsInvalid,
  type CompileOutcome,
} from "./tier1";
import {
  generateTable,
  parseCsv,
  toCsv,
  pairKey,
  paramsInTable,
} from "./tableGen";
import {
  allowedAttempts,
  isHeavyTable,
  MAX_SCHEDULED_TRIALS,
  requiresContinuousTracking,
  scheduledTrials,
} from "./tableParams";
import {
  buildTable,
  runTable,
  serializeStream,
  withBuiltTable,
  type RuntimeOutcome,
} from "./tier2";
import { reproVerdict } from "./repro";
import { runtimeReadParams, sweepCandidates } from "./paramSweep";
import { gitVouchedTables, loadCorpus } from "./corpus";
import { Ledger, archiveFindingTable } from "./ledger";
import { ddmin } from "./minimizer";
import { mapWithConcurrency } from "./concurrency";
import {
  signatureOf,
  runtimeMinimizable,
  runtimeFileable,
  compatibilityGateStop,
  setupStall,
} from "./oracles";
import { sweepFuzzArtifacts, sweepOnExit, fuzzArtifactName } from "./sweep";
import {
  mergeCoverage,
  slimCoverage,
  coverageSummary,
  newlyCoveredCount,
  type IstanbulCoverage,
} from "./codeCoverage";
import { loadLocalAnalysisIndex } from "../../examples/localAnalysisIndex";
import type { PhraseSourceIndex } from "../../preprocess/phrasePathAnalysis";
import { forceSimulateParticipant } from "../../examples/simulateInject";

const REPO = resolve(__dirname, "../..");
const EXAMPLES = join(REPO, "examples");
const TABLES = join(EXAMPLES, "tables");
const GENERATED = join(EXAMPLES, "generated");
const FUZZ = join(REPO, "fuzz");
const CORPUS = join(FUZZ, "corpus");
const STREAMS = join(FUZZ, "streams");
const REPORT_PATH = join(FUZZ, "report.md");
const KNOWN_PATH = join(FUZZ, "known-issues.json");
const ARCHIVE = join(FUZZ, "tables");

const KNOWN_SEED = [
  {
    pattern: "excludetubetweak",
    note: "documented: notes/TODO-usecalibration-glossary-absent-params.md",
  },
  {
    pattern: "trials-completed",
    note: "known accounting quirk: trialsCompleted > trialsTotal",
  },
];

type CompileTable = (tablePath: string) => Promise<CompileOutcome>;

const secs = (t0: number) => `${((Date.now() - t0) / 1000).toFixed(0)}s`;

const main = async (): Promise<number> => {
  let args: FuzzArgs;
  try {
    args = parseFuzzArgs(process.argv.slice(2));
  } catch (err) {
    console.error(String((err as Error).message ?? err));
    return 2;
  }

  for (const d of [FUZZ, CORPUS, STREAMS]) mkdirSync(d, { recursive: true });
  if (!existsSync(KNOWN_PATH))
    writeFileSync(KNOWN_PATH, JSON.stringify(KNOWN_SEED, null, 2));
  if (args.coverage) {
    // Instrument the dev server's transforms and keep the raw dumps inside the
    // fuzz tree; simulate() forwards EE_COVERAGE to the spawned vite.
    process.env.EE_COVERAGE = "1";
    process.env.EE_COVERAGE_DIR = join(FUZZ, "rawCoverage");
  }

  let spec;
  let phraseAnalysisIndex: PhraseSourceIndex;
  try {
    phraseAnalysisIndex = loadLocalAnalysisIndex();
    spec = loadSpecFromCache(EXAMPLES);
    initCompiler(EXAMPLES);
  } catch (err) {
    console.error(String((err as Error).message ?? err));
    return 2;
  }

  const compileTable: CompileTable = (tablePath) =>
    compileOne(tablePath, EXAMPLES, { phraseAnalysisIndex });
  const ledger = new Ledger(FUZZ);

  const writeReport = (batch?: string): string => {
    const report = ledger.buildReport(spec, batch);
    writeFileSync(REPORT_PATH, report + "\n");
    return report;
  };

  if (args.reportOnly) {
    console.log(writeReport());
    return 0;
  }

  // A killed run cannot sweep, so leftovers are cleared on the way in as
  // well as on the way out (never a plain `npm run examples` surprise).
  // Artifacts carry their owner's pid: a sibling fuzzer's live work is spared.
  const sweepOpts = { ownerPid: process.pid };
  const sweptAtStart = sweepFuzzArtifacts([TABLES, GENERATED], sweepOpts);
  if (sweptAtStart > 0)
    console.log(`swept ${sweptAtStart} stale fuzz artifact(s)`);
  sweepOnExit([TABLES, GENERATED], sweepOpts);

  // Only tables vouched for by git are corpus parents (see corpus.ts).
  const vouched = gitVouchedTables(REPO);
  if (vouched === null)
    console.log("note: git unavailable — corpus includes untracked tables");
  const corpusFiles = loadCorpus(TABLES, () => vouched);
  const baseSeed = args.seedExplicit
    ? args.seed!
    : Math.floor(Math.random() * 2 ** 31);
  const batch = `batch-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const tiers =
    args.tier === "all" ? (["compiler", "runtime"] as const) : [args.tier];

  let newFindings = 0;
  let seedBase = baseSeed;

  const record = (
    tier: "compiler" | "runtime",
    name: string,
    genSeed: number,
    origin: string,
    outcome: string,
    params: string[],
    extra: Record<string, unknown> = {},
  ): void => {
    ledger.appendRecord({
      ts: Date.now(),
      tier,
      batch,
      table: name,
      genSeed,
      origin,
      outcome,
      glossaryVersion: spec.version,
      params,
      ...extra,
    });
  };

  const fileFinding = (
    kind: string,
    tier: "compiler" | "runtime",
    tablePath: string,
    signature?: string,
  ): { filed: boolean; suppressed: boolean } => {
    const sig = signature ?? signatureOf(kind, kind);
    // A finding's repro must outlive the seed-named corpus file it came from,
    // and a seed alone cannot regenerate it (generation is ledger-biased).
    const reproTable = ledger.isKnown(sig)
      ? tablePath
      : archiveFindingTable(tablePath, ARCHIVE) ?? tablePath;
    const { filed, suppressed } = ledger.recordFinding(
      {
        tier,
        kind,
        signature: sig,
        glossaryVersion: spec.version,
        tablePath: reproTable,
        repro: `npm run fuzz -- repro ${relative(REPO, reproTable)}`,
      },
      batch,
    );
    if (filed) newFindings++;
    console.log(
      suppressed
        ? `    · known issue (suppressed): ${signature ?? kind}`
        : filed
        ? `    ✗ NEW FINDING [${kind}] ${(signature ?? "").slice(0, 100)}`
        : "",
    );
    return { filed, suppressed };
  };

  /** Re-write the fuzz-TMP table `<name>.csv` in place and rebuild it (ddmin). */
  const rebuild = (name: string, csv: string) => {
    writeFileSync(
      join(TABLES, `${name}.csv`),
      toCsv(forceSimulateParticipant(parseCsv(csv)) as string[][]),
    );
    return buildTable(REPO, `${name}.csv`);
  };

  const minimizeCompilerFinding = async (
    gen: { csv: string; invalid?: { kind: string; param: string } },
    keepFailing: (outcome: CompileOutcome) => boolean,
    genSeed: number,
  ): Promise<string> => {
    const keepPath = join(CORPUS, `min-${genSeed}.csv`);
    const { rows, calls } = await ddmin(
      parseCsv(gen.csv),
      async (candidate) => {
        // The planted invalidity must survive: ddmin only removes rows.
        if (gen.invalid && !stillContainsInvalid(gen.invalid, candidate))
          return false;
        writeFileSync(keepPath, toCsv(candidate));
        return keepFailing(await compileTable(keepPath));
      },
      { maxCalls: 24 },
    );
    writeFileSync(keepPath, toCsv(rows));
    console.log(`    minimized in ${calls} calls → ${keepPath}`);
    return keepPath;
  };

  const mergeRunCoverage = (
    coverage: Record<string, unknown> | undefined,
  ): number | undefined => {
    if (!args.coverage || !coverage) return undefined;
    const covPath = join(FUZZ, "codeCoverage.json");
    const before = existsSync(covPath)
      ? (JSON.parse(readFileSync(covPath, "utf-8")) as IstanbulCoverage)
      : {};
    const merged = mergeCoverage(
      before,
      slimCoverage(coverage as IstanbulCoverage),
    );
    const newCov = newlyCoveredCount(before, coverage as IstanbulCoverage);
    writeFileSync(covPath, JSON.stringify(merged));
    const sum = coverageSummary(merged);
    console.log(
      `    coverage: +${newCov} new stmts | global stmts ${sum.statements.pct}% ` +
        `(${sum.statements.covered}/${sum.statements.total}), branches ${sum.branches.pct}%`,
    );
    return newCov;
  };

  const runRuntimeCandidate = async (
    c: {
      genSeed: number;
      /** Sweep candidates are named `sweep-<param>=<value>`; the ledger
       *  remembers the label so a re-sweep never repeats them. */
      label?: string;
      csv: string;
      params: string[];
      origin: string;
    },
    lane = 0,
  ): Promise<void> => {
    const t0 = Date.now();
    const id = c.label ?? String(c.genSeed);
    // A table that cannot finish inside the per-run clock only ever yields a
    // "deadline exceeded" finding, at many minutes per attempt.
    if (isHeavyTable(parseCsv(c.csv))) {
      record("runtime", id, c.genSeed, c.origin, "skipped-heavy", c.params);
      console.log(
        `  ${c.label ?? `gen-${c.genSeed}`}: skipped (${scheduledTrials(
          parseCsv(c.csv),
        )} scheduled trials > ${MAX_SCHEDULED_TRIALS})`,
      );
      return;
    }
    const name = fuzzArtifactName(process.pid, id);
    // Stable worker lanes keep explicit ports disjoint across parallel tables.
    const runPort = args.port === undefined ? undefined : args.port + lane;
    const savedTable = join(CORPUS, `${c.label ?? `gen-${c.genSeed}`}.csv`);
    writeFileSync(savedTable, c.csv);
    await withBuiltTable(REPO, name, c.csv, async (built) => {
      if (!built.ok) {
        const firstErr =
          built.log.split("\n").find((l) => /error|✗|throw/i.test(l)) ??
          "no index.html produced";
        record("runtime", id, c.genSeed, c.origin, "build-failed", c.params);
        console.log(`  ${name}: build-failed  ${firstErr.slice(0, 100)}`);
        fileFinding(
          "build-failed",
          "runtime",
          savedTable,
          signatureOf("build-failed", firstErr),
        );
        return;
      }
      const outcome = await runTable(name, {
        seed: 1,
        port: runPort,
        coverageBool: args.coverage,
        startupTimeoutMs: 180_000,
        deadlineMs: args.runTimeoutMs,
        origin: c.origin,
        maxTrials: allowedAttempts(parseCsv(c.csv), spec),
      });
      const dir = join(STREAMS, name);
      mkdirSync(dir, { recursive: true });
      for (let i = 0; i < outcome.streams.length; i++)
        writeFileSync(
          join(dir, `run-${i + 1}.jsonl`),
          serializeStream(outcome.streams[i]),
        );
      const newCov = mergeRunCoverage(outcome.coverage);
      // Every run's raw dump is ~3.5 MB; the merged map is what matters.
      for (const file of outcome.rawCoverageFiles) {
        try {
          rmSync(file, { force: true });
        } catch {}
      }
      const first = outcome.runs[0];
      record("runtime", id, c.genSeed, c.origin, outcome.outcome, c.params, {
        ...(outcome.signature ? { signature: outcome.signature } : {}),
        ...(newCov === undefined ? {} : { newCov }),
        ...(first
          ? {
              trialsCompleted: first.trialsCompleted,
              trialsTotal: first.trialsTotal,
            }
          : {}),
      });
      console.log(
        `  ${name}: ${outcome.outcome} (${secs(t0)})` +
          (first
            ? ` trials=${first.trialsCompleted}/${first.trialsTotal}`
            : "") +
          // Vacuous success: say so, or a 0/0 "completed" reads as coverage.
          (first &&
          outcome.outcome === "completed" &&
          first.trialsCompleted === 0 &&
          compatibilityGateStop(outcome.streams[0] ?? [])
            ? " (compatibility gate — no experiment coverage)"
            : "") +
          (outcome.signature
            ? `  [${outcome.outcome}] ${outcome.signature}`
            : ""),
      );
      if (outcome.outcome === "completed" || outcome.outcome === "flake")
        return;
      // A stall before the first trial is the simulator sitting on a setup
      // gate it cannot satisfy (phone keypad at long distance, camera,
      // device capability). Recorded, but not an experiment fault — and
      // definitely not worth a build + two sims of minimization.
      if (outcome.outcome === "stuck" && setupStall(outcome.streams[0] ?? [])) {
        record("runtime", id, c.genSeed, c.origin, "setup-stall", c.params);
        console.log(
          "    · setup gate (no trial ran) — not filed; see fuzz/report.md",
        );
        return;
      }
      if (
        outcome.outcome === "stuck" &&
        requiresContinuousTracking(parseCsv(c.csv))
      ) {
        record("runtime", id, c.genSeed, c.origin, "tracking-stall", c.params);
        console.log(
          "    · response needs continuous cursor tracking (no synthetic pointer) — not filed",
        );
        return;
      }
      if (!runtimeFileable(outcome.outcome, outcome.signature)) {
        console.log("    · infrastructure timeout (not filed)");
        return;
      }

      const { filed, suppressed } = fileFinding(
        outcome.outcome,
        "runtime",
        savedTable,
        outcome.signature,
      );
      // Minimizing a suppressed (known) or already-open finding buys nothing
      // and costs a build + two sims per ddmin step.
      if (
        args.minimize &&
        filed &&
        !suppressed &&
        runtimeMinimizable(outcome.outcome)
      ) {
        const { rows: min, calls } = await ddmin(
          parseCsv(c.csv),
          async (cand) => {
            const b = rebuild(name, toCsv(cand));
            if (!b.ok) return false;
            const o = await runTable(name, {
              seed: 1,
              port: runPort,
              startupTimeoutMs: 180_000,
              deadlineMs: args.runTimeoutMs,
              origin: c.origin,
              maxTrials: allowedAttempts(parseCsv(toCsv(cand)), spec),
            });
            return o.signature === outcome.signature;
          },
          // One step is a build + two sims: cap the wall clock as well.
          { maxCalls: 6, maxMs: 6 * 60_000 },
        );
        writeFileSync(join(CORPUS, `min-${id}.csv`), toCsv(min));
        console.log(
          `    minimized → fuzz/corpus/min-${id}.csv (${calls} calls)`,
        );
      }
    });
  };

  /** `npm run fuzz -- sweep <base.csv>...`: base + one parameter at one new
   *  value, through the same build → two sims → oracles path as a batch. */
  const runSweep = async (): Promise<number> => {
    const bases: { name: string; csv: string }[] = [];
    for (const p of args.sweepBases!) {
      const path = resolve(REPO, p);
      if (!existsSync(path)) {
        console.error(`No such table: ${path}`);
        return 2;
      }
      bases.push({ name: basename(p), csv: readFileSync(path, "utf8") });
    }
    // A simulated run can only observe what the browser code reads.
    const read = args.sweepAll ? undefined : runtimeReadParams(REPO);
    console.log(
      `sweep ${bases.map((b) => b.name).join(", ")}: ` +
        `${read ? "parameters the runtime reads" : "all parameters"}, ` +
        `${args.sweepValues} value(s) each, up to ${args.count} run(s)`,
    );
    const scratch = join(CORPUS, `sweep-scratch-${process.pid}.csv`);
    let swept: Awaited<ReturnType<typeof sweepCandidates>>;
    try {
      swept = await sweepCandidates({
        bases,
        spec,
        counts,
        valuesPerParam: args.sweepValues,
        limit: args.count,
        include: read && ((p) => read.has(p.name)),
        done: ledger.sweptLabels(),
        compile: async (csv) => {
          writeFileSync(scratch, csv);
          return compileTable(scratch);
        },
      });
    } finally {
      rmSync(scratch, { force: true });
    }
    for (const r of swept.rejected) {
      record(
        "compiler",
        r.label,
        0,
        "sweep",
        r.crashed ? "crashed" : "rejected",
        [r.param],
      );
      console.log(
        `  ${r.label}: ${r.crashed ? "compiler CRASH" : "rejected"} — ` +
          `${r.errors[0]?.slice(0, 100) ?? ""}`,
      );
      if (r.crashed) {
        const table = join(CORPUS, `${r.label}.csv`);
        writeFileSync(table, r.csv);
        fileFinding(
          "compiler-crash",
          "compiler",
          table,
          signatureOf("compiler-crash", r.errors[0] ?? "unknown"),
        );
      }
    }
    for (const c of swept.candidates) {
      record("compiler", c.label, c.genSeed, c.base, "accepted", c.params);
      bias(c.params);
    }
    console.log(
      `sweep: ${swept.candidates.length} runnable table(s), ` +
        `${swept.rejected.length} rejected value(s)`,
    );
    await mapWithConcurrency(
      swept.candidates,
      args.jobs,
      async (c, _index, lane) =>
        runRuntimeCandidate(
          {
            genSeed: c.genSeed,
            label: c.label,
            csv: c.csv,
            params: c.params,
            origin: c.base,
          },
          lane,
        ),
    );
    if (args.report || newFindings > 0) console.log(writeReport(batch));
    else writeReport(batch);
    return newFindings > 0 ? 1 : 0;
  };

  /**
   * `npm run fuzz -- repro <table.csv> [--expect sig]`: does the saved table
   * still show its finding? Exit 0 = reproduced, 1 = not, 2 = cannot run.
   */
  const runRepro = async (): Promise<number> => {
    const tablePath = resolve(REPO, args.reproTable!);
    if (!existsSync(tablePath)) {
      console.error(`No such table: ${tablePath}`);
      return 2;
    }
    const csv = readFileSync(tablePath, "utf8");
    console.log(
      `repro ${relative(REPO, tablePath)}${
        args.expect ? ` (expect ${args.expect})` : ""
      }`,
    );
    // An immutable copy of exactly what was run (content-addressed).
    const runCopy = archiveFindingTable(tablePath, ARCHIVE) ?? tablePath;
    const compile = await compileTable(runCopy);
    console.log(
      `  compiler: ${compile.outcome}${
        compile.errors.length ? ` — ${compile.errors[0].slice(0, 160)}` : ""
      }`,
    );
    let runtime: RuntimeOutcome | undefined;
    if (compile.outcome === "accepted") {
      const name = fuzzArtifactName(process.pid, "repro");
      const origin = basename(tablePath).replace(/\.csv$/, "");
      runtime = await withBuiltTable(REPO, name, csv, async (built) => {
        if (!built.ok) {
          console.log(
            `  build-failed  ${
              built.log.split("\n").find((l) => /error|✗|throw/i.test(l)) ??
              "no index.html produced"
            }`,
          );
          return undefined;
        }
        const t0 = Date.now();
        const outcome = await runTable(name, {
          seed: 1,
          port: args.port,
          startupTimeoutMs: 180_000,
          deadlineMs: args.runTimeoutMs,
          origin,
          maxTrials: allowedAttempts(parseCsv(csv), spec),
        });
        const dir = join(STREAMS, name);
        mkdirSync(dir, { recursive: true });
        for (let i = 0; i < outcome.streams.length; i++)
          writeFileSync(
            join(dir, `run-${i + 1}.jsonl`),
            serializeStream(outcome.streams[i]),
          );
        for (const file of outcome.rawCoverageFiles) {
          try {
            rmSync(file, { force: true });
          } catch {}
        }
        const first = outcome.runs[0];
        record(
          "runtime",
          origin,
          0,
          origin,
          outcome.outcome,
          paramsInTable(parseCsv(csv), spec),
          {
            ...(outcome.signature ? { signature: outcome.signature } : {}),
            ...(first
              ? {
                  trialsCompleted: first.trialsCompleted,
                  trialsTotal: first.trialsTotal,
                }
              : {}),
          },
        );
        console.log(
          `  ${name}: ${outcome.outcome} (${secs(t0)})` +
            (first
              ? ` trials=${first.trialsCompleted}/${first.trialsTotal}`
              : "") +
            (outcome.outcome === "stuck" && setupStall(outcome.streams[0] ?? [])
              ? " (setup gate — no trial ran)"
              : "") +
            (outcome.signature
              ? `  [${outcome.outcome}] ${outcome.signature}`
              : ""),
        );
        return outcome;
      });
    }
    const verdict = reproVerdict({ expected: args.expect, compile, runtime });
    console.log(`  ${verdict.summary}`);
    // A re-observed finding is one more occurrence of it (count++ by signature).
    if (
      runtime?.signature &&
      runtimeFileable(runtime.outcome, runtime.signature)
    )
      fileFinding(runtime.outcome, "runtime", runCopy, runtime.signature);
    else if (compile.outcome === "crashed")
      fileFinding("compiler-crash", "compiler", runCopy, verdict.signature);
    writeReport(batch);
    return verdict.reproduced ? 0 : 1;
  };

  const counts = ledger.loadCoverage();
  const pairCounts = ledger.loadPairCounts();
  // Coverage-yield exploration bias: corpus tables that historically unlocked
  // more new statements get up to 3× pick weight (istanbul tier history).
  const corpusWeights = new Map<string, number>();
  for (const [origin, s] of ledger.loadCorpusStats())
    corpusWeights.set(
      origin,
      1 + Math.min(2, s.newCovTotal / Math.max(1, s.runs) / 100),
    );
  // An origin whose runs never get past the device-compatibility gate (the
  // early-*-requirement tables: the sim browser fails them by design) makes a
  // runtime candidate that covers nothing. Keep it for the compiler tier, but
  // rarely as a runtime parent.
  for (const [origin, c] of ledger.loadExperimentCoverage())
    if (c.runs >= 2 && c.covered === 0)
      corpusWeights.set(origin, (corpusWeights.get(origin) ?? 1) * 0.1);
  // Keep the in-batch bias live: newly generated tables count immediately.
  const bias = (params: string[]) => {
    for (const p of params) counts.set(p, (counts.get(p) ?? 0) + 1);
    for (let i = 0; i < params.length; i++)
      for (let j = i + 1; j < params.length; j++) {
        const k = pairKey(params[i], params[j]);
        pairCounts.set(k, (pairCounts.get(k) ?? 0) + 1);
      }
  };

  if (args.tier === "repro") return runRepro();
  if (args.tier === "sweep") return runSweep();

  do {
    console.log(
      `fuzz tier=${args.tier} count=${args.count} seed=${seedBase} ` +
        `jobs=${args.jobs} batch=${batch} glossary=${spec.version} ` +
        `corpus=${corpusFiles.length}${
          vouched === null ? "" : " (git-vouched)"
        }`,
    );
    let candidates: {
      genSeed: number;
      csv: string;
      params: string[];
      origin: string;
    }[] = [];

    for (const tier of tiers) {
      candidates = [];
      // The runtime tier's compiler pass is a silent validity filter, so keep
      // generating (bounded) until enough runnable tables exist.
      const maxAttempts = tier === "runtime" ? args.count * 12 : args.count;
      let attempts = 0;
      for (let i = 0; i < maxAttempts && candidates.length < args.count; i++) {
        attempts++;
        const genSeed = (seedBase + i) >>> 0;
        const t0 = Date.now();
        const gen = generateTable({
          genSeed,
          spec,
          corpus: corpusFiles,
          invalidFrac: tier === "runtime" ? 0 : args.invalidFrac,
          counts,
          pairCounts,
          corpusWeights,
          validityBias: tier === "runtime",
        });
        const tablePath = join(CORPUS, `gen-${genSeed}.csv`);
        writeFileSync(tablePath, gen.csv);
        const out = await compileTable(tablePath);
        const outcome =
          out.outcome === "rejected" && gen.invalid
            ? "rejected-expected"
            : out.outcome;
        record(
          "compiler",
          `gen-${genSeed}.csv`,
          genSeed,
          gen.origin,
          outcome,
          gen.params,
          {
            ...(gen.invalid ? { invalid: gen.invalid } : {}),
          },
        );
        bias(gen.params);

        if (out.outcome === "crashed") {
          console.log(
            `  gen-${genSeed}: compiler CRASH (${secs(t0)}) ${
              out.errors[0]?.slice(0, 90) ?? ""
            }`,
          );
          const finding = {
            kind: "compiler-crash",
            signature: signatureOf(
              "compiler-crash",
              out.errors[0] ?? "unknown",
            ),
          };
          const reproPath = args.minimize
            ? await minimizeCompilerFinding(
                gen,
                (o) => o.outcome === "crashed",
                genSeed,
              )
            : tablePath;
          fileFinding(
            "compiler-crash",
            "compiler",
            reproPath,
            finding.signature,
          );
        } else if (gen.invalid && out.outcome === "accepted") {
          console.log(
            `  gen-${genSeed}: ACCEPTED planted-invalid (${gen.invalid.kind} ${
              gen.invalid.param
            }) (${secs(t0)})`,
          );
          const signature = signatureOf(
            "accepts-invalid",
            `${gen.invalid.kind} ${gen.invalid.param} accepted`,
          );
          const reproPath = args.minimize
            ? await minimizeCompilerFinding(
                gen,
                (o) => o.outcome === "accepted",
                genSeed,
              )
            : tablePath;
          fileFinding("accepts-invalid", "compiler", reproPath, signature);
        } else {
          console.log(`  gen-${genSeed}: ${outcome} (${secs(t0)})`);
        }
        if (out.outcome === "accepted")
          candidates.push({
            genSeed,
            csv: gen.csv,
            params: gen.params,
            origin: gen.origin,
          });
      }

      if (tier === "runtime") {
        console.log(
          `batch ${batch}: ${candidates.length} runnable table(s) from ${attempts} attempt(s)`,
        );
        await mapWithConcurrency(
          candidates,
          args.jobs,
          async (c, _index, lane) => runRuntimeCandidate(c, lane),
        );
      }
    }

    if (args.report || newFindings > 0) console.log(writeReport(batch));
    else writeReport(batch);
    if (!args.forever) return newFindings > 0 ? 1 : 0;
    if (args.seedExplicit)
      console.log(
        "note: --forever with an explicit --seed replays the same tables",
      );
    seedBase = (seedBase + args.count) >>> 0;
  } while (true);
};

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err);
    process.exit(2);
  },
);
