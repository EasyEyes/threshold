import { describe, test, expect } from "@jest/globals";
import {
  checkInvariants,
  signatureOf,
  firstFatalError,
  arbitrationOutcome,
  overshootClass,
  runtimeMinimizable,
  runtimeFileable,
  compatibilityGateStop,
  timeoutSignature,
  zeroTrialCompletion,
  setupStall,
} from "../../../server/fuzz/oracles";
import type { EventEnvelope } from "../../../server/diffEvents";

/* eslint-disable @typescript-eslint/no-explicit-any */
const env = (seq: number, e: any, ch = "logical"): EventEnvelope =>
  ({ v: 1, seq, ch, atMs: 1, e }) as any;

describe("fuzz oracles", () => {
  test("gapless 1..N stream with well-formed envelopes passes", () => {
    const events = [
      env(1, { type: "run.started" }),
      env(2, { type: "block.began" }),
      env(3, { type: "trial.response", correct: true }),
    ];
    expect(checkInvariants(events)).toEqual({ ok: true, violations: [] });
  });

  test("a gap in seq is reported", () => {
    const events = [env(1, { type: "a" }), env(3, { type: "b" })];
    const r = checkInvariants(events);
    expect(r.ok).toBe(false);
    expect(r.violations.some((v) => v.includes("seq"))).toBe(true);
  });

  test("missing e.type is reported", () => {
    const events = [env(1, { foo: 1 }) as any];
    const r = checkInvariants(events);
    expect(r.ok).toBe(false);
    expect(r.violations.some((v) => /type/i.test(v))).toBe(true);
  });

  test("non-finite numeric leaves are violations; string leaves are not", () => {
    const bad = [
      env(1, { type: "a", level: NaN }),
      env(2, { type: "b", nested: { x: Infinity } }),
    ];
    const r = checkInvariants(bad);
    expect(r.ok).toBe(false);
    expect(r.violations.length).toBe(2);
    // A string mentioning NaN must not trigger anything.
    const ok = [env(1, { type: "a", message: "NaN appeared 3 times" })];
    expect(checkInvariants(ok)).toEqual({ ok: true, violations: [] });
  });

  test("signatureOf normalizes digits and case, keeps names distinct", () => {
    const a = signatureOf(
      "runtime-fatal",
      "Invalid parameter name _thingTweak at line 3",
    );
    const b = signatureOf(
      "runtime-fatal",
      "invalid PARAMETER name _thingTweak at line 71",
    );
    const c = signatureOf(
      "runtime-fatal",
      "Invalid parameter name _otherTweak at line 3",
    );
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    // Different kinds never collide.
    expect(signatureOf("invariant", "x")).not.toBe(
      signatureOf("runtime-fatal", "x"),
    );
  });

  test("setupStall: zero trials sitting on a setup screen is a simulation gap, not a fault", () => {
    const ev = (type: string, extra: Record<string, unknown> = {}) =>
      ({ e: { type, ...extra } }) as never;
    // Real case (gen-40029): a table whose viewing distance needs the phone
    // keypad stops on the compatibility summary + "connect your phone".
    expect(
      setupStall([
        ev("session.started"),
        ev("phase.entered", { phase: "compatibility" }),
      ]),
    ).toBe(true);
    expect(setupStall([ev("phase.entered", { phase: "calibration" })])).toBe(
      true,
    );
    expect(setupStall([ev("phase.entered", { phase: "instructions" })])).toBe(
      true,
    );
    // Any trial at all means the experiment itself ran: not a setup stall.
    expect(
      setupStall([
        ev("phase.entered", { phase: "compatibility" }),
        ev("trial.started", { trial: 1 }),
      ]),
    ).toBe(false);
    // A stall inside the experiment (fixation/response) is a real fault class.
    expect(setupStall([ev("phase.entered", { phase: "response" })])).toBe(
      false,
    );
    expect(setupStall([ev("phase.entered", { phase: "fixation" })])).toBe(
      false,
    );
    expect(setupStall([])).toBe(false);
    // The last phase before the end decides, not the first.
    expect(
      setupStall([
        ev("phase.entered", { phase: "compatibility" }),
        ev("phase.entered", { phase: "loading" }),
      ]),
    ).toBe(false);
  });

  test("ADVERSARIAL: non-finite numbers fold to the same token as finite ones", () => {
    // jsQUEST: "Query value NaN lies outside of range" (thresholdGuessLogSd=0)
    // and "Query value 0.7 lies outside of range" (thresholdBeta=0) are one
    // crash class; two signatures filed it twice.
    expect(signatureOf("runtime-fatal", "Query value NaN lies outside")).toBe(
      signatureOf("runtime-fatal", "Query value 0.7 lies outside"),
    );
    // A leading minus stays, exactly as it does for "-12".
    expect(signatureOf("invariant", "level = -Infinity")).toBe(
      signatureOf("invariant", "level = -12"),
    );
    expect(signatureOf("invariant", "slope Infinity")).toBe(
      signatureOf("invariant", "slope 3"),
    );
  });

  test("firstFatalError returns the first error.reported message, else null", () => {
    const events = [
      env(1, { type: "run.started" }),
      env(2, { type: "error.reported", message: "Unhandled rejection: boom" }),
      env(3, { type: "error.reported", message: "second" }),
    ];
    expect(firstFatalError(events)).toBe("Unhandled rejection: boom");
    expect(firstFatalError([env(1, { type: "run.started" })])).toBe(null);
  });

  test("ADVERSARIAL: arbitration-run timeout is a timeout, not nondeterminism", () => {
    const r1 = [env(1, { type: "trial.response", correct: true })];
    const r2 = [env(1, { type: "trial.response", correct: false })];
    expect(
      arbitrationOutcome(r1, r2, {
        threw: new Error("Timeout 60000ms"),
        events: null,
      }),
    ).toBe("timeout");
  });

  test("arbitration: matching third run is a flake; still-diverging is nondeterminism", () => {
    const r1 = [env(1, { type: "a" })];
    const r2 = [env(1, { type: "b" })];
    expect(arbitrationOutcome(r1, r2, { threw: null, events: r1 })).toBe(
      "flake",
    );
    expect(arbitrationOutcome(r1, r2, { threw: null, events: r2 })).toBe(
      "flake",
    );
    expect(
      arbitrationOutcome(r1, r2, {
        threw: null,
        events: [env(1, { type: "c" })],
      }),
    ).toBe("nondeterminism");
  });

  test("ADVERSARIAL: overshoot magnitude split — ≥2× total is major, small quirk is minor", () => {
    expect(overshootClass(3, 3)).toBe(null); // no overshoot
    expect(overshootClass(4, 3)).toBe("minor"); // 1.33×
    expect(overshootClass(5, 3)).toBe("minor"); // <2×
    expect(overshootClass(6, 3)).toBe("major"); // exactly 2×
    expect(overshootClass(15, 3)).toBe("major"); // 5×
    expect(overshootClass(0, 0)).toBe(null); // no totals → no claim
  });

  test("ADVERSARIAL: zero-trial completion stays a finding once the session got PAST the compatibility phase", () => {
    // Every session enters "compatibility" early (loading → compatibility →
    // instructions → …), so "has a compatibility phase" cannot be the gate
    // test; otherwise every zero-trial run reads as a gate stop.
    const passedGate = [
      env(1, { type: "session.started" }),
      env(2, { type: "phase.entered", phase: "compatibility" }),
      env(3, { type: "phase.entered", phase: "instructions" }),
      env(4, { type: "phase.entered", phase: "loading" }),
      env(5, { type: "block.entered", block: 1 }),
      env(6, { type: "block.exited", block: 1 }),
      env(7, {
        type: "session.ended",
        status: "completed",
        trialsCompleted: 0,
      }),
      env(8, { type: "phase.entered", phase: "complete" }),
    ];
    expect(compatibilityGateStop(passedGate)).toBe(false);
    expect(zeroTrialCompletion("completed", 0, passedGate)).toMatch(
      /zero trials/,
    );
    // The real gate stop: compatibility is the LAST phase before the end.
    const gated = [
      env(1, { type: "session.started" }),
      env(2, { type: "phase.entered", phase: "compatibility" }),
      env(3, {
        type: "session.ended",
        status: "completed",
        trialsCompleted: 0,
      }),
      env(4, { type: "phase.entered", phase: "complete" }),
    ];
    expect(compatibilityGateStop(gated)).toBe(true);
  });

  test("ADVERSARIAL: attempts within the glossary cap (ratio × conditionTrials) are not overshoot", () => {
    // Glossary thresholdAllowedTrialRatio: maxTrials = ratio × conditionTrials
    // counts good AND bad trials, so 16 attempts for 15 requested is one bad
    // trial plus its redo, and an all-bad condition ends exactly at its cap.
    expect(overshootClass(16, 15, 23)).toBe(null);
    expect(overshootClass(60, 30, 60)).toBe(null);
    expect(overshootClass(61, 30, 60)).toBe("major"); // cap not enforced
    // Cap unknown: keep the legacy heuristic.
    expect(overshootClass(4, 3)).toBe("minor");
    expect(overshootClass(6, 3)).toBe("major");
  });

  test("runtimeMinimizable: timeout outcomes skip ddmin (each step = build + 60s)", () => {
    expect(runtimeMinimizable("timeout")).toBe(false);
    for (const o of ["runtime-fatal", "stuck", "invariant", "nondeterminism"])
      expect(runtimeMinimizable(o)).toBe(true);
  });

  test("runtime filing separates experiment deadlines from infrastructure timeouts", () => {
    expect(
      runtimeFileable("timeout", "timeout|deadline exceeded after #s"),
    ).toBe(true);
    expect(runtimeFileable("timeout", "timeout|page-ready origin=x")).toBe(
      false,
    );
    expect(runtimeFileable("timeout", "timeout|server-not-ready")).toBe(false);
    expect(runtimeFileable("timeout", undefined)).toBe(false);
    expect(runtimeFileable("runtime-fatal", "runtime-fatal|boom")).toBe(true);
  });

  test("timeoutSignature groups by site + corpus origin, separating hang classes", () => {
    const msg = "page.waitForFunction: Timeout 60000ms exceeded.";
    const a = timeoutSignature("quest-flow-allbad.csv", msg);
    const b = timeoutSignature("test-sound-output-full.csv", msg);
    expect(a).toContain("page-ready");
    expect(a).toContain("quest-flow-allbad");
    expect(a).not.toBe(b);
    // Same origin + same site dedups; different site splits.
    expect(timeoutSignature("quest-flow-allbad.csv", msg)).toBe(a);
    expect(
      timeoutSignature("quest-flow-allbad.csv", "Timeout waiting for http"),
    ).not.toBe(a);
  });

  test("zeroTrialCompletion flags completed-with-0-trials (silent skip-all)", () => {
    expect(zeroTrialCompletion("completed", 0)).toMatch(/zero trials/);
    expect(zeroTrialCompletion("completed", 4)).toBe(null);
    expect(zeroTrialCompletion("stuck", 0)).toBe(null); // stuck reports separately
    expect(zeroTrialCompletion("aborted", 0)).toBe(null);
  });

  test("ADVERSARIAL: a compatibility-gate stop is missing coverage, not a skip-all bug", () => {
    const gated = [
      env(1, { type: "session.started" }),
      env(2, { type: "phase.entered", phase: "compatibility" }),
      env(3, {
        type: "session.ended",
        status: "completed",
        trialsCompleted: 0,
      }),
      env(4, { type: "phase.entered", phase: "complete" }),
    ];
    expect(zeroTrialCompletion("completed", 0, gated)).toBe(null);
    // A gate phase that DID run a trial is not a gate stop: still a finding.
    const ranOne = [...gated, env(5, { type: "trial.started", trial: 1 })];
    expect(zeroTrialCompletion("completed", 0, ranOne)).toMatch(/zero trials/);
  });
});
