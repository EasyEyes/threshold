import { describe, test, expect } from "@jest/globals";
import {
  classifyRuns,
  runtimeMinimizable,
  signatureOf,
} from "../../../server/fuzz/oracles";
import type { EventEnvelope } from "../../../server/diffEvents";

/* eslint-disable @typescript-eslint/no-explicit-any */
const env = (seq: number, e: any, ch = "logical"): EventEnvelope =>
  ({ v: 1, seq, ch, atMs: 1, e }) as any;

const stream = (tag: string) => [
  env(1, { type: "run.started" }),
  env(2, { type: "trial.response", tag }),
];

/** A completed run's facts, overridable per scenario. */
const run = (over: Record<string, unknown> = {}) => ({
  status: "completed",
  trialsCompleted: 5,
  trialsTotal: 5,
  events: stream("a"),
  warnings: [] as string[],
  consoleErrors: [] as string[],
  ...over,
});

describe("fuzz runtime classification", () => {
  test("both runs completed with identical streams → completed, no finding", () => {
    const v = classifyRuns(run(), run());
    expect(v.outcome).toBe("completed");
    expect(v.signature).toBeUndefined();
  });

  test("a failed run that reproduces is a runtime-fatal finding, signed by the error message", () => {
    const failed = run({
      status: "failed",
      events: [
        env(1, { type: "run.started" }),
        env(2, {
          type: "error.reported",
          message: "snapshot.handler is not a function",
        }),
      ],
    });
    const v = classifyRuns(failed, failed);
    expect(v.outcome).toBe("runtime-fatal");
    expect(v.signature).toBe(
      signatureOf("runtime-fatal", "snapshot.handler is not a function"),
    );
  });

  test("an incomplete run that reproduces is a stuck finding", () => {
    const stuck = run({
      status: "incomplete",
      trialsCompleted: 4,
      trialsTotal: 10,
      warnings: ["3 trials stuck at phase respond"],
    });
    const v = classifyRuns(stuck, stuck);
    expect(v.outcome).toBe("stuck");
    expect(v.signature).toContain("stuck|");
    expect(v.signature?.toLowerCase()).toContain("stuck");
  });

  test("incomplete without a stuck warning still names the runaway in the signature", () => {
    const v = classifyRuns(
      run({ status: "incomplete", trialsCompleted: 42, trialsTotal: 10 }),
      run({ status: "incomplete", trialsCompleted: 42, trialsTotal: 10 }),
    );
    expect(v.outcome).toBe("stuck");
    expect(v.signature).toContain("runaway trials");
  });

  test("ADVERSARIAL: two of three runs reproduce failure A → file A, not nondeterminism", () => {
    const failed = (message: string) =>
      run({
        status: "failed",
        events: [env(1, { type: "error.reported", message })],
      });
    // A, B, A: B was a one-off under load; A is the reproducible crash.
    const v = classifyRuns(failed("boom A"), failed("boom B"), {
      threw: null,
      run: failed("boom A"),
    });
    expect(v.outcome).toBe("runtime-fatal");
    expect(v.signature).toBe(signatureOf("runtime-fatal", "boom A"));
    // Three distinct failures are still nondeterminism.
    const w = classifyRuns(failed("boom A"), failed("boom B"), {
      threw: null,
      run: failed("boom C"),
    });
    expect(w.outcome).toBe("nondeterminism");
  });

  test("ADVERSARIAL: a completed run at its designed attempt cap is not a finding", () => {
    const atCap = run({ trialsCompleted: 60, trialsTotal: 30, maxTrials: 60 });
    expect(classifyRuns(atCap, atCap).outcome).toBe("completed");
    const overCap = run({
      trialsCompleted: 61,
      trialsTotal: 30,
      maxTrials: 60,
    });
    const v = classifyRuns(overCap, overCap);
    expect(v.outcome).toBe("invariant");
    expect(v.signature).toContain("trials-overshoot-major");
    // A cap-legal redo count in run 2 must not hide a real violation in run 1.
    const mixed = classifyRuns(overCap, atCap);
    expect(mixed.signature).toContain("trials-overshoot-major");
  });

  test("ADVERSARIAL: a crash after the first trial is signed by the error, not 'runaway trials'", () => {
    // simulate() reports a failed run as "incomplete" once any trial has
    // completed; the stream still carries the error.reported event.
    const crashedLate = run({
      status: "incomplete",
      trialsCompleted: 5,
      trialsTotal: 5,
      events: [
        env(1, { type: "run.started" }),
        env(2, { type: "trial.started", trial: 5 }),
        env(3, {
          type: "error.reported",
          message:
            'Unhandled rejection: {"origin":"MultiStairHandler._prepareStaircases"}',
        }),
      ],
    });
    const v = classifyRuns(crashedLate, crashedLate);
    expect(v.outcome).toBe("runtime-fatal");
    expect(v.signature).toContain("multistairhandler._preparestaircases");
  });

  test("a run stopped by the wall-clock deadline files as a timeout, never a fake stuck", () => {
    const capped = run({
      status: "timeout",
      trialsCompleted: 120,
      trialsTotal: 15,
      warnings: ["deadline exceeded after 240s at phase=response trial=120"],
    });
    const v = classifyRuns(capped, capped);
    expect(v.outcome).toBe("timeout");
    expect(v.signature).toContain("deadline exceeded");
    // ddmin must skip timeouts: each step is a build + a full sim.
    expect(runtimeMinimizable(v.outcome)).toBe(false);
  });

  test("status that does NOT reproduce asks for arbitration instead of filing", () => {
    const v = classifyRuns(
      run({ status: "incomplete" }),
      run({ status: "completed" }),
    );
    expect(v.outcome).toBe("nondeterminism");
    expect(v.needsArbitration).toBe(true);
  });

  test("arbitration: third run matching one of the two is a flake", () => {
    const incomplete = run({ status: "incomplete" });
    const thirdCompleted = { threw: null, run: run({ status: "completed" }) };
    const v = classifyRuns(
      incomplete,
      run({ status: "completed" }),
      thirdCompleted,
    );
    expect(v.outcome).toBe("flake");
    expect(v.signature).toBeUndefined();
  });

  test("arbitration: a third run unlike both is nondeterminism and gets filed", () => {
    const v = classifyRuns(
      run({ status: "incomplete" }),
      run({ status: "completed" }),
      {
        threw: null,
        run: run({
          status: "failed",
          events: [env(1, { type: "error.reported", message: "boom" })],
        }),
      },
    );
    expect(v.outcome).toBe("nondeterminism");
    expect(v.signature).toContain("nondeterminism|");
  });

  test("stream divergence at the same seed needs a third run before filing", () => {
    const v = classifyRuns(
      run({ events: stream("a") }),
      run({ events: stream("b") }),
    );
    expect(v.outcome).toBe("nondeterminism");
    expect(v.needsArbitration).toBe(true);
  });

  test("stream divergence confirmed by a third run is filed", () => {
    const v = classifyRuns(
      run({ events: stream("a") }),
      run({ events: stream("b") }),
      { threw: null, run: run({ events: stream("c") }) },
    );
    expect(v.outcome).toBe("nondeterminism");
    expect(v.signature).toContain("nondeterminism|");
    expect(v.needsArbitration).toBeFalsy();
  });

  test("stream divergence resolved by a matching third run is a flake", () => {
    const v = classifyRuns(
      run({ events: stream("a") }),
      run({ events: stream("b") }),
      { threw: null, run: run({ events: stream("a") }) },
    );
    expect(v.outcome).toBe("flake");
    expect(v.signature).toBeUndefined();
  });

  test("a failed arbitration run is a timeout class, not nondeterminism", () => {
    const v = classifyRuns(
      run({ events: stream("a") }),
      run({ events: stream("b") }),
      { threw: new Error("Timeout 60000ms exceeded"), run: null },
    );
    expect(v.outcome).toBe("timeout");
    expect(v.signature).toBeUndefined();
  });

  test("ADVERSARIAL: invariant violations in run 2 are not hidden by a clean run 1", () => {
    const clean = [env(1, { type: "a" }), env(2, { type: "b" })];
    const gapped = [env(1, { type: "a" }), env(3, { type: "b" })];
    const v = classifyRuns(run({ events: clean }), run({ events: gapped }));
    expect(v.outcome).toBe("invariant");
    expect(v.signature).toContain("seq gap");
  });

  test("ADVERSARIAL: zero-trial completion in run 2 is still an invariant finding", () => {
    const v = classifyRuns(run(), run({ trialsCompleted: 0, trialsTotal: 0 }));
    expect(v.outcome).toBe("invariant");
    expect(v.signature).toContain("zero trials");
  });

  test("ADVERSARIAL: a severe run-2 invariant outranks run 1's known minor quirk", () => {
    const v = classifyRuns(
      run({ trialsCompleted: 6, trialsTotal: 5 }),
      run({ trialsCompleted: 20, trialsTotal: 5 }),
    );
    expect(v.outcome).toBe("invariant");
    expect(v.signature).toContain("trials-overshoot-major");
    expect(v.signature).not.toContain("invariant|trials-completed");
  });

  test("ADVERSARIAL: different reproduced failures are divergence, not one finding", () => {
    const failed = (message: string) =>
      run({
        status: "failed",
        events: [env(1, { type: "error.reported", message })],
      });
    const v = classifyRuns(failed("boom A"), failed("boom B"));
    expect(v.outcome).toBe("nondeterminism");
    expect(v.needsArbitration).toBe(true);
    // Confirmed only by a THIRD distinct failure (A, B, A files A instead).
    const confirmed = classifyRuns(failed("boom A"), failed("boom B"), {
      threw: null,
      run: failed("boom C"),
    });
    expect(confirmed.outcome).toBe("nondeterminism");
    expect(confirmed.needsArbitration).toBeFalsy();
    // A third run that completes is nondeterminism too: same seed, three outcomes.
    const flaky = classifyRuns(failed("boom A"), failed("boom B"), {
      threw: null,
      run: run(),
    });
    expect(flaky.outcome).toBe("nondeterminism");
  });

  test("invariant violation is checked on the stream even when both runs agree", () => {
    const gapped = [env(1, { type: "a" }), env(3, { type: "b" })];
    const v = classifyRuns(run({ events: gapped }), run({ events: gapped }));
    expect(v.outcome).toBe("invariant");
    expect(v.signature).toContain("invariant|");
  });

  test("ADVERSARIAL: a failed run is not silently swallowed as 'just a status'", () => {
    // Before this, only invariant/nondeterminism/crash were findings: an
    // experiment that never completed was recorded in the ledger and
    // forgotten. Every reproduced non-completion must produce a signature.
    for (const status of ["failed", "incomplete", "paused"]) {
      const v = classifyRuns(run({ status }), run({ status }));
      expect(v.outcome).not.toBe("completed");
      expect(typeof v.signature).toBe("string");
      expect(v.signature!.length).toBeGreaterThan(7);
    }
  });

  test("ADVERSARIAL: an uninformative failure text falls back to the console error", () => {
    const opaque = run({
      status: "failed",
      events: [
        env(1, {
          type: "error.reported",
          message: "Unhandled rejection: [object Object]",
        }),
      ],
      consoleErrors: [
        "Unhandled rejection: [object Object] — reason: {code:EPERM}",
      ],
    });
    const v = classifyRuns(opaque, opaque);
    expect(v.outcome).toBe("runtime-fatal");
    expect(v.signature).not.toMatch(/\[object object\]$/);
  });

  test("ADVERSARIAL: identical failure texts under different kinds never collide", () => {
    const stuck = classifyRuns(
      run({ status: "incomplete", warnings: ["same text"] }),
      run({ status: "incomplete", warnings: ["same text"] }),
    );
    const fatal = classifyRuns(
      run({
        status: "failed",
        events: [env(1, { type: "error.reported", message: "same text" })],
      }),
      run({
        status: "failed",
        events: [env(1, { type: "error.reported", message: "same text" })],
      }),
    );
    expect(stuck.outcome).not.toBe(fatal.outcome);
    expect(stuck.signature).not.toBe(fatal.signature);
  });
});
