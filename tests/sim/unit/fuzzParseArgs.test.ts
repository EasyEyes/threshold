import { describe, test, expect } from "@jest/globals";
import { parseFuzzArgs } from "../../../server/fuzz/parseArgs";

describe("fuzz parseArgs", () => {
  test("defaults: tier all, count 10, invalid-frac 0.15, minimize on", () => {
    const a = parseFuzzArgs([]);
    expect(a.tier).toBe("all");
    expect(a.count).toBe(10);
    expect(a.invalidFrac).toBe(0.15);
    expect(a.minimize).toBe(true);
    expect(a.forever).toBe(false);
    expect(a.report).toBe(false);
    expect(a.seedExplicit).toBe(false);
  });

  test("positional tier + short flags with space-separated values", () => {
    const a = parseFuzzArgs(["runtime", "-n", "2", "--seed", "99"]);
    expect(a.tier).toBe("runtime");
    expect(a.count).toBe(2);
    expect(a.seed).toBe(99);
    expect(a.seedExplicit).toBe(true);
  });

  test("equals-style flags", () => {
    const a = parseFuzzArgs([
      "compiler",
      "--count=6",
      "--seed=7",
      "--no-minimize",
      "--forever",
      "--report",
    ]);
    expect(a.tier).toBe("compiler");
    expect(a.count).toBe(6);
    expect(a.seed).toBe(7);
    expect(a.minimize).toBe(false);
    expect(a.forever).toBe(true);
    expect(a.report).toBe(true);
  });

  test("ADVERSARIAL: non-numeric -n is a usage error, not a silent zero-table batch", () => {
    expect(() => parseFuzzArgs(["-n", "junk"])).toThrow(/count|number|usage/i);
  });

  test("ADVERSARIAL: non-numeric --seed is a usage error", () => {
    expect(() => parseFuzzArgs(["--seed=abc"])).toThrow(/seed|number|usage/i);
  });

  test("ADVERSARIAL: unknown positional tier is a usage error, not silent 'all'", () => {
    expect(() => parseFuzzArgs(["bogus"])).toThrow(/tier|usage/i);
  });

  test("flag-looking value does not get eaten: -n followed by another flag is a usage error", () => {
    expect(() => parseFuzzArgs(["-n", "--forever"])).toThrow(
      /count|number|usage/i,
    );
  });

  test("--coverage opts the runtime tier into istanbul harvesting", () => {
    expect(parseFuzzArgs([]).coverage).toBe(false);
    expect(parseFuzzArgs(["--coverage"]).coverage).toBe(true);
  });

  test("a per-run wall-clock cap defaults to 4 minutes and is settable", () => {
    expect(parseFuzzArgs([]).runTimeoutMs).toBe(240_000);
    expect(parseFuzzArgs(["--run-timeout-ms=90000"]).runTimeoutMs).toBe(90_000);
    expect(() => parseFuzzArgs(["--run-timeout-ms=abc"])).toThrow(
      /run-timeout|number|usage/i,
    );
  });

  test("runtime concurrency defaults to 2 and is explicitly tunable", () => {
    expect(parseFuzzArgs([]).jobs).toBe(2);
    expect(parseFuzzArgs(["--jobs=3"]).jobs).toBe(3);
    expect(parseFuzzArgs(["runtime", "--jobs", "1"]).jobs).toBe(1);
    for (const bad of ["0", "1.5", "junk"])
      expect(() => parseFuzzArgs([`--jobs=${bad}`])).toThrow(
        /jobs|concurrency|usage/i,
      );
  });

  test("ADVERSARIAL: -n 0 is a usage error, not a silent zero-table batch that exits 0", () => {
    expect(() => parseFuzzArgs(["-n", "0"])).toThrow(/count|positive|usage/i);
    expect(() => parseFuzzArgs(["--count=-2"])).toThrow(
      /count|positive|usage/i,
    );
  });

  test("ADVERSARIAL: --run-timeout-ms=0 is a usage error (0 means 'no cap' in the loop but 'expired' in startup)", () => {
    // simulate() treats a falsy deadlineMs as "no cap", while the startup
    // waits are capped by the (already exhausted) remaining budget → every
    // run dies in ~1 ms with "Timeout 1ms exceeded".
    expect(() => parseFuzzArgs(["--run-timeout-ms=0"])).toThrow(
      /run-timeout|positive|usage/i,
    );
    expect(() => parseFuzzArgs(["--run-timeout-ms=-5"])).toThrow(
      /run-timeout|positive|usage/i,
    );
  });

  test("`repro <table.csv>` runs one saved table through compile + runtime", () => {
    const a = parseFuzzArgs(["repro", "fuzz/tables/abc.csv"]);
    expect(a.tier).toBe("repro");
    expect(a.reproTable).toBe("fuzz/tables/abc.csv");
    expect(a.expect).toBeUndefined();
  });

  test("`repro` takes an optional --expect signature", () => {
    const a = parseFuzzArgs([
      "repro",
      "fuzz/corpus/gen-7300.csv",
      "--expect",
      "runtime-fatal|boom",
    ]);
    expect(a.reproTable).toBe("fuzz/corpus/gen-7300.csv");
    expect(a.expect).toBe("runtime-fatal|boom");
  });

  test("ADVERSARIAL: `repro` without a table, or a table path under another tier, is a usage error", () => {
    expect(() => parseFuzzArgs(["repro"])).toThrow(/repro|table|usage/i);
    expect(() => parseFuzzArgs(["repro", "--expect=x"])).toThrow(
      /repro|table|usage/i,
    );
    expect(() => parseFuzzArgs(["runtime", "x.csv"])).toThrow(/usage/i);
  });

  test("`sweep <base.csv>...` takes one or more base tables and sweep knobs", () => {
    const a = parseFuzzArgs(["sweep", "examples/tables/a.csv", "b.csv"]);
    expect(a.tier).toBe("sweep");
    expect(a.sweepBases).toEqual(["examples/tables/a.csv", "b.csv"]);
    expect(a.sweepValues).toBe(2);
    expect(a.sweepAll).toBe(false);
    // A sweep is bounded by runnable candidates, not by the batch default of 10.
    expect(a.count).toBe(25);
  });

  test("sweep: flags may be interleaved with the base tables", () => {
    const a = parseFuzzArgs([
      "sweep",
      "--jobs",
      "3",
      "a.csv",
      "--sweep-values=1",
      "b.csv",
      "--sweep-all",
      "-n",
      "7",
    ]);
    expect(a.sweepBases).toEqual(["a.csv", "b.csv"]);
    expect(a.sweepValues).toBe(1);
    expect(a.sweepAll).toBe(true);
    expect(a.jobs).toBe(3);
    expect(a.count).toBe(7);
  });

  test("ADVERSARIAL: `sweep` without a base table, or --sweep-values 0, is a usage error", () => {
    expect(() => parseFuzzArgs(["sweep"])).toThrow(/sweep needs/i);
    expect(() => parseFuzzArgs(["sweep", "--jobs", "2"])).toThrow(
      /sweep needs/i,
    );
    expect(() =>
      parseFuzzArgs(["sweep", "a.csv", "--sweep-values", "0"]),
    ).toThrow(/sweep-values must be at least 1/);
    expect(() =>
      parseFuzzArgs(["sweep", "a.csv", "--sweep-values", "x"]),
    ).toThrow(/sweep-values must be a number/);
  });

  test("--report-only asks for the report and no fuzzing batch", () => {
    const a = parseFuzzArgs(["--report-only"]);
    expect(a.reportOnly).toBe(true);
    expect(a.report).toBe(true);
  });

  test("defaults: reportOnly off (a plain batch must not skip work)", () => {
    expect(parseFuzzArgs([]).reportOnly).toBe(false);
    expect(parseFuzzArgs(["--report"]).reportOnly).toBe(false);
  });
});
