/**
 * Re-run ONE saved table (what a finding records) and say whether it still
 * shows the finding. Seeds alone cannot do this: generation is biased by
 * ledger state that keeps changing, so the table itself is the repro.
 *
 *   npm run fuzz -- repro <table.csv> [--expect "<signature>"]
 *
 * Exit 0 = reproduced, 1 = not reproduced, 2 = usage/environment error.
 */
import { signatureOf, runtimeFileable } from "./oracles";
import type { CompileOutcome } from "./tier1";
import type { RuntimeOutcome } from "./tier2";

export interface ReproFacts {
  /** The signature the finding was filed under; omit to accept any finding. */
  expected?: string;
  compile: CompileOutcome;
  /** Absent when the compiler did not accept the table. */
  runtime?: RuntimeOutcome;
}

export interface ReproVerdict {
  reproduced: boolean;
  /** What the table produces now; null when it produces no finding. */
  signature: string | null;
  /** One line for the operator. */
  summary: string;
}

const describeRun = (runtime?: RuntimeOutcome): string =>
  runtime ? `ends ${runtime.outcome}` : "was not run";

/** The finding a runtime outcome would file now, or null for a clean run
 *  (completed, flake, or an infrastructure timeout). */
const fileableNow = (runtime?: RuntimeOutcome): string | null => {
  if (!runtime || !runtime.signature) return null;
  if (runtime.outcome === "completed" || runtime.outcome === "flake")
    return null;
  if (!runtimeFileable(runtime.outcome, runtime.signature)) return null;
  return runtime.signature;
};

/** An accepts-invalid finding is about the COMPILER accepting a table; only
 *  the compiler can re-observe it, and only if the table is unchanged. */
const isAcceptsInvalid = (sig: string | undefined): sig is string =>
  !!sig && sig.startsWith("accepts-invalid|");

export function reproVerdict(f: ReproFacts): ReproVerdict {
  const { expected, compile } = f;

  if (compile.outcome === "crashed") {
    const signature = signatureOf(
      "compiler-crash",
      compile.errors[0] ?? "unknown",
    );
    const reproduced = expected === undefined || expected === signature;
    return {
      reproduced,
      signature,
      summary: reproduced
        ? `REPRODUCED ${signature}`
        : `NOT REPRODUCED: the compiler crashes differently — got ${signature} (expected ${expected})`,
    };
  }

  if (compile.outcome === "rejected")
    return {
      reproduced: false,
      signature: null,
      summary: `NOT REPRODUCED: compiler now rejects the table — ${
        compile.errors[0] ?? ""
      }${expected ? ` (expected ${expected})` : ""}`,
    };

  if (isAcceptsInvalid(expected))
    return {
      reproduced: true,
      signature: expected,
      summary: `REPRODUCED ${expected} — the compiler still accepts the table (confirm the planted invalidity is still in it)`,
    };

  const now = fileableNow(f.runtime);
  if (expected === undefined)
    return now === null
      ? {
          reproduced: false,
          signature: null,
          summary: `no finding: the table compiles and ${describeRun(
            f.runtime,
          )}`,
        }
      : { reproduced: true, signature: now, summary: `REPRODUCED ${now}` };
  if (now === expected)
    return { reproduced: true, signature: now, summary: `REPRODUCED ${now}` };
  return {
    reproduced: false,
    signature: now,
    summary:
      now === null
        ? `NOT REPRODUCED: the table now runs without a finding (${describeRun(
            f.runtime,
          )}) (expected ${expected})`
        : `NOT REPRODUCED: got ${now} (expected ${expected})`,
  };
}
