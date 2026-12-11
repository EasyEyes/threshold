// @ts-nocheck — runtime-tier driver, imported by the fuzz CLI (tsx) and
// Jest; relative imports use .ts extensions for loader-proofing.
/**
 * Tier-2 fuzzer driver: build a tier-1-accepted table through the REAL
 * pipeline (`npm run example -- <name>.csv --simulate` → examples/generated/),
 * then run simulate() twice with the same seed and apply the runtime oracles
 * (completion, fatal errors, stream invariants, trials accounting,
 * determinism + flake arbitration). All fuzz artifacts in examples/ use the
 * strict `fuzz-TMP-` prefix and are swept by the CLI.
 */
import { spawnSync } from "child_process";
import { existsSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { simulate, deadlineRemainingMs } from "../simulate.ts";
import { serializeStream } from "../diffEvents.ts";
import type { EventEnvelope } from "../diffEvents.ts";
import { forceSimulateParticipant } from "../../examples/simulateInject.ts";
import { parseCsv, toCsv } from "./tableGen.ts";
import {
  classifyRuns,
  timeoutSignature,
  type RunFacts,
  type RuntimeOutcome as OutcomeKind,
} from "./oracles.ts";

export { serializeStream };

export interface RunSummary {
  status: string;
  trialsCompleted: number;
  trialsTotal: number;
  events: number;
}

export interface RuntimeOutcome {
  outcome: OutcomeKind;
  signature?: string;
  detail?: string;
  runs: RunSummary[];
  streams: EventEnvelope[][];
  /** Istanbul counters from run 1 (coverageBool tier). */
  coverage?: Record<string, unknown>;
  /** Raw per-run istanbul dump written by simulate, one per run that got far
   *  enough to harvest (coverageBool tier). The caller deletes them after
   *  merging — every run's, not just run 1's. */
  rawCoverageFiles: string[];
}

/** Build one table via the real examples pipeline. Returns ok + log tail.
 *  ok means THIS build produced an experiment: the previous output (a ddmin
 *  rebuild uses the same artifact name) is removed first, because
 *  `npm run example` exits 0 on a compile error and leaves it in place. */
export function buildTable(
  repoRoot: string,
  csvName: string,
  spawn: typeof spawnSync = spawnSync,
): { ok: boolean; log: string } {
  const name = csvName.replace(/\.csv$/, "");
  rmSync(join(repoRoot, "examples", "generated", name), {
    recursive: true,
    force: true,
  });
  const res = spawn("npm", ["run", "example", "--", csvName, "--simulate"], {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: 240_000,
  });
  const log = `${res.stdout ?? ""}\n${res.stderr ?? ""}`;
  const generated = join(repoRoot, "examples", "generated", name, "index.html");
  return { ok: existsSync(generated), log: log.slice(-2000) };
}

export interface WithBuiltTableOptions {
  /** Builds `<name>.csv` through the real examples pipeline. */
  build?: (repoRoot: string, csvName: string) => { ok: boolean; log: string };
}

/**
 * Write `csv` into examples/tables as the `fuzz-TMP-` artifact `<name>.csv`
 * (participant simulation forced on: the observer-only sim cannot drive a
 * human participant), build it, run `body`, and ALWAYS remove the table and
 * its build — whether `body` returns, throws, or rebuilt in place (ddmin).
 */
export async function withBuiltTable<T>(
  repoRoot: string,
  name: string,
  csv: string,
  body: (built: { ok: boolean; log: string }) => Promise<T>,
  options: WithBuiltTableOptions = {},
): Promise<T> {
  const build = options.build ?? buildTable;
  const examples = join(repoRoot, "examples");
  const csvName = `${name}.csv`;
  const tablePath = join(examples, "tables", csvName);
  writeFileSync(
    tablePath,
    toCsv(forceSimulateParticipant(parseCsv(csv)) as string[][]),
  );
  try {
    return await body(build(repoRoot, csvName));
  } finally {
    rmSync(tablePath, { force: true });
    rmSync(join(examples, "generated", name), {
      recursive: true,
      force: true,
    });
  }
}

export interface RunTableOpts {
  seed: number;
  /** Base dev-server port; unset = a free port per run (never kills 5500). */
  port?: number;
  coverageBool?: boolean;
  /** Page-ready budget; the fuzz tier raises it against load flakes. */
  startupTimeoutMs?: number;
  /** Wall-clock cap for one run (a runaway trial loop can poll for minutes). */
  deadlineMs?: number;
  /** Corpus origin family — enriches timeout signatures (hang classes). */
  origin?: string;
  /** Glossary cap on trials per block (see tableParams.allowedAttempts). */
  maxTrials?: number;
}

const factsOf = (
  r: {
    status: string;
    trialsCompleted: number;
    trialsTotal: number;
    events: EventEnvelope[];
    warnings: string[];
    consoleErrors: string[];
  },
  opts: RunTableOpts,
): RunFacts => ({
  status: r.status,
  trialsCompleted: r.trialsCompleted,
  trialsTotal: r.trialsTotal,
  ...(opts.maxTrials === undefined ? {} : { maxTrials: opts.maxTrials }),
  events: r.events,
  warnings: r.warnings,
  consoleErrors: r.consoleErrors,
});

const summary = (r: {
  status: string;
  trialsCompleted: number;
  trialsTotal: number;
  events: EventEnvelope[];
}): RunSummary => ({
  status: r.status,
  trialsCompleted: r.trialsCompleted,
  trialsTotal: r.trialsTotal,
  events: r.events.length,
});

type OneRun = {
  threw: Error | null;
  result: Awaited<ReturnType<typeof simulate>> | null;
  retried: boolean;
};

async function simOnce(name: string, opts: RunTableOpts): Promise<OneRun> {
  const startedAt = Date.now();
  // A startup/page-ready timeout under load is a flake, not a hang: retry once
  // (fresh server + cold transforms) before reporting the throw, unless the
  // whole-run deadline has already been consumed by the first attempt.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await simulate(name, {
        seed: opts.seed,
        headless: true,
        port: opts.port,
        coverageBool: opts.coverageBool === true,
        startupTimeoutMs: opts.startupTimeoutMs,
        deadlineMs: opts.deadlineMs,
      });
      return { threw: null, result, retried: attempt > 0 };
    } catch (err) {
      if (attempt === 1 || deadlineRemainingMs(opts.deadlineMs, startedAt) <= 0)
        return { threw: err as Error, result: null, retried: attempt > 0 };
    }
  }
  throw new Error("unreachable");
}

const timeoutOutcome = (
  opts: RunTableOpts,
  threw: Error,
  retried: boolean,
  runs: RunSummary[],
  streams: EventEnvelope[][],
  rawCoverageFiles: string[],
  label = "",
): RuntimeOutcome => ({
  outcome: "timeout",
  signature: timeoutSignature(opts.origin, threw.message),
  detail: `${label}${threw.message}${
    retried ? " (after 1 startup retry)" : ""
  }`,
  runs,
  streams,
  rawCoverageFiles,
});

/**
 * Run a generated table twice (same seed) and classify it. Divergence (status
 * or stream) triggers one arbitration run: a match on either side is a flake,
 * unlike both is nondeterminism.
 */
export async function runTable(
  name: string,
  opts: RunTableOpts,
): Promise<RuntimeOutcome> {
  const runs: RunSummary[] = [];
  const streams: EventEnvelope[][] = [];

  const first = await simOnce(name, opts);
  // Each harvested run leaves a multi-MB raw dump; report every one so the
  // caller deletes them all (runs 2 and 3 used to be leaked).
  const rawCoverageFiles: string[] = [];
  const collectCoverageFile = (r: Awaited<ReturnType<typeof simulate>>) => {
    if (opts.coverageBool && r.coverageFile)
      rawCoverageFiles.push(r.coverageFile);
  };
  if (first.threw || !first.result)
    return timeoutOutcome(
      opts,
      first.threw ?? new Error("no result"),
      first.retried,
      runs,
      streams,
      rawCoverageFiles,
      "run 1: ",
    );
  const r1 = first.result;
  runs.push(summary(r1));
  streams.push(r1.events);
  collectCoverageFile(r1);
  const coverage = opts.coverageBool ? r1.coverage : undefined;

  const second = await simOnce(name, opts);
  if (second.threw || !second.result)
    return {
      ...timeoutOutcome(
        opts,
        second.threw ?? new Error("no result"),
        second.retried,
        runs,
        streams,
        rawCoverageFiles,
        "run 2: ",
      ),
      coverage,
    };
  const r2 = second.result;
  runs.push(summary(r2));
  streams.push(r2.events);
  collectCoverageFile(r2);

  let verdict = classifyRuns(factsOf(r1, opts), factsOf(r2, opts));
  if (verdict.needsArbitration) {
    const third = await simOnce(name, opts);
    verdict = classifyRuns(factsOf(r1, opts), factsOf(r2, opts), {
      threw: third.threw,
      run: third.result ? factsOf(third.result, opts) : null,
    });
    if (third.result) {
      runs.push(summary(third.result));
      streams.push(third.result.events);
      collectCoverageFile(third.result);
    }
  }

  return {
    outcome: verdict.outcome,
    signature: verdict.signature,
    detail: verdict.detail,
    runs,
    streams,
    coverage,
    rawCoverageFiles,
  };
}
