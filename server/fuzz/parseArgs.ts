/**
 * CLI argument parsing for the table fuzzer (`npm run fuzz`).
 *
 * Usage: npm run fuzz -- [tier] [-n count] [--seed n] [--invalid-frac f]
 *        [--jobs n] [--no-minimize] [--forever] [--coverage] [--report] [--report-only]
 *    or: npm run fuzz -- repro <table.csv> [--expect "<signature>"]
 *    or: npm run fuzz -- sweep <base.csv>... [--sweep-values n] [--sweep-all]
 *
 * tier: all | compiler | runtime (default all), `repro` to re-run one saved
 * table (what findings record), or `sweep` for one parameter at a time on a
 * base table. Anything else is a usage error — silently fuzzing the wrong
 * tier would waste a batch.
 * All numeric flags reject non-numeric and flag-looking values loudly.
 */

export interface FuzzArgs {
  tier: "all" | "compiler" | "runtime" | "repro" | "sweep";
  /** `sweep` only: base tables, tried in order until one compiles. */
  sweepBases?: string[];
  /** `sweep`: distinct non-current values tried per parameter. */
  sweepValues: number;
  /** `sweep`: also sweep parameters the runtime code never reads. */
  sweepAll: boolean;
  /** `repro` only: the saved table to compile and run. */
  reproTable?: string;
  /** `repro` only: the signature the finding was filed under. */
  expect?: string;
  count: number;
  seed?: number;
  seedExplicit: boolean;
  invalidFrac: number;
  minimize: boolean;
  forever: boolean;
  report: boolean;
  /** Print the accumulated report and exit without fuzzing anything. */
  reportOnly: boolean;
  /** Istanbul-instrumented runtime tier: instrument the dev server, harvest
   *  window.__coverage__, and credit newly covered statements per run. */
  coverage: boolean;
  /** Parallel runtime candidates; each worker lane gets its own port. */
  jobs: number;
  /** Dev-server port for the sim runs; unset = the fuzz tier's own default. */
  port?: number;
  /** Wall-clock cap for one simulated run (a runaway trial loop can poll for
   *  many minutes). */
  runTimeoutMs: number;
}

const TIERS = ["all", "compiler", "runtime", "repro", "sweep"] as const;

const usage = (why: string): Error =>
  new Error(
    `${why}\nUsage: npm run fuzz -- [all|compiler|runtime] [-n count] [--seed n] [--invalid-frac f] [--jobs n] [--port n] [--run-timeout-ms n] [--no-minimize] [--forever] [--coverage] [--report] [--report-only]\n       npm run fuzz -- repro <table.csv> [--expect "<signature>"]\n       npm run fuzz -- sweep <base.csv>... [--sweep-values n] [--sweep-all]`,
  );

const parseNumber = (
  flag: string,
  raw: string | undefined,
  { integer = false, min }: { integer?: boolean; min?: number } = {},
): number => {
  if (raw === undefined || raw === "" || raw.startsWith("-"))
    throw usage(`${flag} needs a numeric value.`);
  const n = Number(raw);
  if (!Number.isFinite(n))
    throw usage(`${flag} must be a number, got "${raw}".`);
  if (integer && !Number.isInteger(n))
    throw usage(`${flag} must be an integer, got "${raw}".`);
  if (min !== undefined && n < min)
    throw usage(`${flag} must be at least ${min}, got "${raw}".`);
  return n;
};

export const parseFuzzArgs = (argv: string[]): FuzzArgs => {
  const args: FuzzArgs = {
    tier: "all",
    count: 10,
    seedExplicit: false,
    invalidFrac: 0.15,
    minimize: true,
    forever: false,
    report: false,
    reportOnly: false,
    coverage: false,
    jobs: 2,
    port: undefined,
    runTimeoutMs: 240_000,
    sweepValues: 2,
    sweepAll: false,
  };
  let countGiven = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const [flag, eq] = a.includes("=") ? a.split(/=(.*)/s) : [a, undefined];
    switch (flag) {
      case "-n":
      case "--count":
        countGiven = true;
        args.count = parseNumber("count", eq ?? argv[++i], {
          integer: true,
          min: 1,
        });
        break;
      case "--seed": {
        args.seed = parseNumber("seed", eq ?? argv[++i], { integer: true });
        args.seedExplicit = true;
        break;
      }
      case "--invalid-frac": {
        const f = parseNumber("invalid-frac", eq ?? argv[++i]);
        if (f < 0 || f > 1)
          throw usage(`invalid-frac must be a fraction in [0,1], got "${f}".`);
        args.invalidFrac = f;
        break;
      }
      case "--jobs":
        args.jobs = parseNumber("jobs", eq ?? argv[++i], {
          integer: true,
          min: 1,
        });
        break;
      case "--port": {
        args.port = parseNumber("port", eq ?? argv[++i], {
          integer: true,
          min: 1,
        });
        break;
      }
      case "--run-timeout-ms":
        args.runTimeoutMs = parseNumber("run-timeout-ms", eq ?? argv[++i], {
          integer: true,
          min: 1,
        });
        break;
      case "--no-minimize":
        args.minimize = false;
        break;
      case "--minimize":
        args.minimize = true;
        break;
      case "--forever":
        args.forever = true;
        break;
      case "--report":
        args.report = true;
        break;
      case "--report-only":
        args.report = true;
        args.reportOnly = true;
        break;
      case "--coverage":
        args.coverage = true;
        break;
      case "--expect":
        args.expect = eq ?? argv[++i];
        break;
      case "--sweep-values":
        args.sweepValues = parseNumber("sweep-values", eq ?? argv[++i], {
          integer: true,
          min: 1,
        });
        break;
      case "--sweep-all":
        args.sweepAll = true;
        break;
      default:
        if (a.startsWith("-")) throw usage(`Unknown flag "${a}".`);
        if (args.tier === "repro" && args.reproTable === undefined) {
          args.reproTable = a;
          break;
        }
        if (args.tier === "sweep") {
          (args.sweepBases ??= []).push(a);
          break;
        }
        if (args.tier !== "all" || i > 0)
          throw usage(`Unexpected argument "${a}".`);
        if (!(TIERS as readonly string[]).includes(a))
          throw usage(`Unknown tier "${a}" (expected ${TIERS.join("|")}).`);
        args.tier = a as FuzzArgs["tier"];
    }
  }
  if (args.tier === "repro" && args.reproTable === undefined)
    throw usage(
      "repro needs a saved table: npm run fuzz -- repro fuzz/tables/<name>.csv",
    );
  if (args.tier === "sweep") {
    if (!args.sweepBases?.length)
      throw usage(
        "sweep needs a base table: npm run fuzz -- sweep examples/tables/letter-sim.csv",
      );
    // A sweep is bounded by runnable candidates, not the batch default of 10.
    if (!countGiven) args.count = 25;
  }
  return args;
};
