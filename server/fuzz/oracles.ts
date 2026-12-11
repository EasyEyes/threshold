/**
 * Pure oracles for the runtime fuzzer tier: stream invariants, error
 * signatures, and fatal-error extraction. Everything here is deterministic
 * and Jest-testable without a browser; the tier-2 driver only wires these to
 * simulate() results.
 */
import type { EventEnvelope } from "../diffEvents";
import { diffStreams } from "../diffEvents";

export interface InvariantResult {
  ok: boolean;
  violations: string[];
}

/** Walk a payload; call back for every non-finite numeric leaf. */
function findNonFinite(value: unknown, path: string[], hits: string[]): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value))
      hits.push(`${path.join(".") || "<root>"} = ${value}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => findNonFinite(v, [...path, String(i)], hits));
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const [k, v] of Object.entries(value))
      findNonFinite(v, [...path, k], hits);
  }
}

/** Structural invariants every valid event stream must satisfy. */
export function checkInvariants(events: EventEnvelope[]): InvariantResult {
  const violations: string[] = [];
  for (let i = 0; i < events.length; i++) {
    const env = events[i];
    if (env.seq !== i + 1)
      violations.push(`seq gap: expected ${i + 1}, got ${env.seq}`);
    if (!env.e || typeof env.e.type !== "string" || env.e.type === "")
      violations.push(`envelope ${i + 1}: missing e.type`);
    const nonFinite: string[] = [];
    findNonFinite(env.e, ["e"], nonFinite);
    for (const hit of nonFinite)
      violations.push(`non-finite number at envelope ${i + 1}: ${hit}`);
  }
  return { ok: violations.length === 0, violations };
}

/** Stable signature: kind + number- and case-normalized detail (head + tail
 *  kept — param names and error specifics usually sit at the tail). NaN and
 *  Infinity fold to the same token as finite numbers: they differ between
 *  runs of the same crash (jsQUEST: "Query value NaN" vs "0.7"). */
export function signatureOf(kind: string, detail: string): string {
  const normalized = detail
    .toLowerCase()
    .replace(/[0-9]+(\.[0-9]+)?/g, "#")
    .replace(/\b(nan|infinity)\b/g, "#")
    .replace(/\s+/g, " ")
    .trim();
  const clipped =
    normalized.length <= 128
      ? normalized
      : normalized.slice(0, 48) + "…" + normalized.slice(-80);
  return `${kind}|${clipped}`;
}

/** Message of the first error.reported event, or null. */
export function firstFatalError(events: EventEnvelope[]): string | null {
  for (const env of events) {
    if (env.e?.type === "error.reported")
      return String(env.e.message ?? "<no message>");
  }
  return null;
}

/** ddmin for a runtime finding costs build + up-to-timeout per step; a
 * timeout outcome (page never ready) is whole-environment, not a shrinkable
 * table property — skip minimization for it. */
export function runtimeMinimizable(outcome: string): boolean {
  return outcome !== "timeout";
}

/** Only an experiment that hit its observation deadline is a table finding.
 * Page/server startup failures and aborted arbitration are infrastructure
 * outcomes: record them for diagnostics, but do not open a bug. */
export function runtimeFileable(
  outcome: string,
  signature: string | undefined,
): boolean {
  return (
    outcome !== "timeout" ||
    (signature ?? "").startsWith("timeout|deadline exceeded")
  );
}

/** Timeout signatures carry the stage + corpus origin family so that
 * genuinely-different hangs don't dedup together (and same-family hangs do).
 * Site inference: waitForFunction = page-ready stage; poll/http = server. */
export function timeoutSignature(
  origin: string | undefined,
  msg: string,
): string {
  const site = /waitForFunction/i.test(msg)
    ? "page-ready"
    : /localhost|http|ECONN/i.test(msg)
    ? "server-not-ready"
    : "startup";
  return signatureOf("timeout", `${site} origin=${origin ?? "unknown"}`);
}

/** True when the session ended AT the device-compatibility gate before
 *  any trial: the table demanded a browser/WebGL/memory the device lacks.
 *  Every session ENTERS the compatibility phase early (loading →
 *  compatibility → instructions → …), so the test is whether it was the last
 *  phase before the session ended. */
export function compatibilityGateStop(events: EventEnvelope[]): boolean {
  if (events.some((e) => e.e?.type === "trial.started")) return false;
  let end = events.length;
  for (let i = events.length - 1; i >= 0; i--)
    if (events[i].e?.type === "session.ended") {
      end = i;
      break;
    }
  for (let i = end - 1; i >= 0; i--) {
    const e = events[i].e;
    if (e?.type === "phase.entered")
      return (e as { phase?: unknown }).phase === "compatibility";
  }
  return false;
}

/** Screens an ordinary participant gets past without the experiment: device
 *  checks, calibration, instructions. */
const SETUP_PHASES = new Set(["compatibility", "calibration", "instructions"]);

/** A run that never started a trial and is sitting on a setup screen. In the
 *  simulator those screens are usually gates it cannot satisfy — a required
 *  phone keypad at long viewing distances, a camera, a device capability — so
 *  a stall there is missing coverage, not an experiment fault. A stall after
 *  the first trial started is always a fault. */
export function setupStall(events: EventEnvelope[]): boolean {
  if (events.length === 0) return false;
  if (events.some((e) => e.e?.type === "trial.started")) return false;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i].e;
    if (e?.type === "phase.entered")
      return SETUP_PHASES.has(String((e as { phase?: unknown }).phase));
  }
  return false;
}

/** A run that reports "completed" with zero trials almost always means every
 * trial was silently skipped — a bug class otherwise invisible as success.
 * EXCEPT when the session ended at the device-compatibility gate: the table
 * demanded a browser/WebGL/memory the simulated device does not have, so the
 * experiment correctly never started. That is missing coverage, not a bug. */
export function zeroTrialCompletion(
  status: string,
  trialsCompleted: number,
  events: EventEnvelope[] = [],
): string | null {
  if (status !== "completed" || trialsCompleted !== 0) return null;
  if (compatibilityGateStop(events)) return null;
  return "run completed with zero trials (silent skip-all)";
}

/** Trials-completed overshoot. `trialsCompleted` counts good AND bad
 *  trials, so it may legitimately exceed the requested `trialsTotal` up to
 *  the glossary cap `maxTrials` (ceil of ratio × conditionTrials).
 *  - cap known:  null while within it; "major" above it (cap not enforced)
 *  - cap unknown: "minor" below 2× total (the long-observed redo quirk,
 *    suppressed via the trials-completed pattern), "major" at or above. */
export function overshootClass(
  completed: number,
  total: number,
  maxTrials?: number,
): "minor" | "major" | null {
  if (!(total > 0) || !(completed > total)) return null;
  if (maxTrials !== undefined) return completed > maxTrials ? "major" : null;
  return completed >= 2 * total ? "major" : "minor";
}

// ---------------------------------------------------------------------------
// Whole-run classification (status, invariants, determinism)
// ---------------------------------------------------------------------------

/** The subset of a simulate() result the runtime oracles need. */
export interface RunFacts {
  status: string;
  trialsCompleted: number;
  trialsTotal: number;
  /** Glossary cap on trials (good + bad) per block; undefined = unknown. */
  maxTrials?: number;
  events: EventEnvelope[];
  warnings?: string[];
  consoleErrors?: string[];
}

export type RuntimeOutcome =
  | "completed"
  | "runtime-fatal"
  | "stuck"
  | "invariant"
  | "nondeterminism"
  | "flake"
  | "timeout";

export interface RuntimeVerdict {
  outcome: RuntimeOutcome;
  /** Present only for outcomes worth filing; flake/completed/timeout carry none. */
  signature?: string;
  detail?: string;
  /** Caller should run a third run and re-classify with it. */
  needsArbitration?: boolean;
}

/** A run that ended at a non-completion status, classified for filing. */
interface Failure {
  outcome: "stuck" | "runtime-fatal" | "timeout";
  signature: string;
  detail: string;
}

const stuckDetail = (r: RunFacts): string =>
  (r.warnings ?? []).find((w) => /stuck/i.test(w)) ??
  `runaway trials: ${r.trialsCompleted}/${r.trialsTotal} (poller gave up)`;

/** Text that carries no information for triage (dedup would collapse every
 *  instance of it into one unactionable finding). */
const uninformative = (msg: string): boolean =>
  msg.trim() === "" ||
  /^(undefined|null)$/i.test(msg.trim()) ||
  /\[object (object|event)\]\s*$/i.test(msg);

/** The most useful fatal-error text a run carries, or null when it has
 *  none. Uninformative texts are used only when nothing better exists: they
 *  would dedup unrelated crashes into one unactionable finding. */
function fatalDetail(r: RunFacts): string | null {
  const first = firstFatalError(r.events);
  const consoleMsg = (r.consoleErrors ?? [])[0];
  if (first && !uninformative(first)) return first;
  if (consoleMsg && !uninformative(consoleMsg)) return consoleMsg;
  return first ?? consoleMsg ?? null;
}

/** Null for a completed run; the filing class otherwise. */
function failureOf(r: RunFacts): Failure | null {
  if (r.status === "completed") return null;
  // A run stopped by the caller's wall-clock cap is a timeout, not evidence
  // of a stuck experiment: label it so triage never mistakes one for the
  // other (and so ddmin, which costs a build + sims per step, is skipped).
  const deadline = (r.warnings ?? []).find((w) => /deadline/i.test(w));
  if (deadline)
    return {
      outcome: "timeout",
      signature: signatureOf("timeout", deadline),
      detail: deadline,
    };
  // The observer reports a crash as "incomplete" once any trial has
  // completed; the stream still carries the error, which names the cause
  // ("runaway trials" would hide it and defeat dedup).
  const fatal = fatalDetail(r);
  if (fatal)
    return {
      outcome: "runtime-fatal",
      signature: signatureOf("runtime-fatal", fatal),
      detail: fatal,
    };
  if (r.status === "incomplete" || r.status === "timeout") {
    const detail = stuckDetail(r);
    return {
      outcome: "stuck",
      signature: signatureOf("stuck", detail),
      detail,
    };
  }
  return {
    outcome: "runtime-fatal",
    signature: signatureOf("runtime-fatal", r.status),
    detail: r.status,
  };
}

/** A third run used to tell a flake from real nondeterminism. */
export interface ArbitrationRun {
  threw: Error | null;
  run: RunFacts | null;
}

/**
 * Classify two same-seed runs. A replicated failure is filed with its own
 * signature; a status or stream that diverges asks for one arbitration run
 * (`needsArbitration`), and only a third run unlike both is nondeterminism.
 */
export function classifyRuns(
  r1: RunFacts,
  r2: RunFacts,
  third?: ArbitrationRun,
): RuntimeVerdict {
  const f1 = failureOf(r1);
  const f2 = failureOf(r2);

  if (f1 && f2) {
    if (f1.signature === f2.signature)
      return {
        outcome: f1.outcome,
        signature: f1.signature,
        detail: f1.detail,
      };
    // Two different failures are not a reproduction of either one. Do not
    // discard run 2's crash merely because run 1 also failed.
    const detail = `same-seed failures diverge: run 1 ${f1.detail}; run 2 ${f2.detail}`;
    if (!third)
      return {
        outcome: "nondeterminism",
        signature: signatureOf("nondeterminism", detail),
        detail,
        needsArbitration: true,
      };
    if (third.threw || !third.run)
      return { outcome: "timeout", detail: "arbitration run did not finish" };
    // A, B, A: B was a one-off; A is the reproducible failure — file A under
    // its own class and signature ("nondeterminism" would lose the cause).
    const t = failureOf(third.run);
    const side: [Failure, string] | null =
      t && t.signature === f1.signature
        ? [f1, "runs 1 and 3"]
        : t && t.signature === f2.signature
        ? [f2, "runs 2 and 3"]
        : null;
    if (side)
      return {
        outcome: side[0].outcome,
        signature: side[0].signature,
        detail: `${side[0].detail} (reproduced in ${side[1]}; the other run failed differently: ${detail})`,
      };
    return {
      outcome: "nondeterminism",
      signature: signatureOf("nondeterminism", detail),
      detail,
    };
  }

  if (f1 || f2) {
    const which = f1 ? 1 : 2;
    const f = (f1 ?? f2)!;
    const detail = `run ${which} ${f.outcome}: ${f.detail}`;
    if (!third)
      return {
        outcome: "nondeterminism",
        signature: signatureOf("nondeterminism", detail),
        detail,
        needsArbitration: true,
      };
    if (third.threw || !third.run)
      return { outcome: "timeout", detail: "arbitration run did not finish" };
    const t = failureOf(third.run);
    // The third run reproduced the other outcome: a flake, not a finding.
    if ((t === null) !== (f1 === null)) return { outcome: "flake" };
    return {
      outcome: "nondeterminism",
      signature: signatureOf("nondeterminism", detail),
      detail,
    };
  }

  // Check BOTH completed runs before comparing their streams. Otherwise a
  // clean run 1 can hide a seq gap, skip-all, or overshoot in run 2 as a
  // mere stream difference (or a later arbitration can hide it as a flake).
  const completedInvariantParts = (r: RunFacts): string[] => {
    const violations: string[] = [];
    const zero = zeroTrialCompletion(r.status, r.trialsCompleted, r.events);
    if (zero) violations.push(zero);
    const over = overshootClass(r.trialsCompleted, r.trialsTotal, r.maxTrials);
    if (over === "major")
      violations.push(
        r.maxTrials === undefined
          ? `trials-overshoot-major: ${r.trialsCompleted} completed ≥ 2× total ${r.trialsTotal}`
          : `trials-overshoot-major: ${r.trialsCompleted} trials run > maxTrials ${r.maxTrials} (ratio × conditionTrials)`,
      );
    else if (over === "minor")
      violations.push(
        `trials-completed ${r.trialsCompleted} > total ${r.trialsTotal}`,
      );
    violations.push(...checkInvariants(r.events).violations);
    return violations;
  };
  const allParts = [
    ...new Set([
      ...completedInvariantParts(r1),
      ...completedInvariantParts(r2),
    ]),
  ];
  // The small trials-completed overshoot is a known accounting quirk. Never
  // let it hide a seq gap, skip-all, non-finite value, or major overshoot in
  // the other run; otherwise known-issue suppression would hide the new bug.
  const serious = allParts.filter((p) => !p.startsWith("trials-completed "));
  const parts = serious.length > 0 ? serious : allParts;
  if (parts.length > 0)
    return {
      outcome: "invariant",
      signature: signatureOf("invariant", parts[0]),
      detail: parts.join("; "),
    };

  if (diffStreams(r1.events, r2.events).equal) return { outcome: "completed" };

  const detail = "event streams diverge at the same seed";
  if (!third)
    return {
      outcome: "nondeterminism",
      signature: signatureOf("nondeterminism", detail),
      detail,
      needsArbitration: true,
    };

  const verdict = arbitrationOutcome(r1.events, r2.events, {
    threw: third.threw,
    events: third.run?.events ?? null,
  });
  if (verdict === "timeout")
    return { outcome: "timeout", detail: "arbitration run did not finish" };
  if (verdict === "flake") return { outcome: "flake" };
  return {
    outcome: "nondeterminism",
    signature: signatureOf("nondeterminism", detail),
    detail,
  };
}

/** Verdict for a divergence between runs 1 and 2, given the third
 * (arbitration) run. A timed-out arbitration run is a TIMEOUT — never a
 * nondeterminism finding (wrong class, wrong triage queue). */
export type ArbitrationVerdict = "flake" | "nondeterminism" | "timeout";

export function arbitrationOutcome(
  r1: EventEnvelope[],
  r2: EventEnvelope[],
  third: { threw: Error | null; events: EventEnvelope[] | null },
): ArbitrationVerdict {
  if (third.threw || !third.events) return "timeout";
  if (
    diffStreams(r1, third.events).equal ||
    diffStreams(r2, third.events).equal
  )
    return "flake";
  return "nondeterminism";
}
