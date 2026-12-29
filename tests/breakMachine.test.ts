import { createActor, SimulatedClock } from "xstate";
import { breakMachine } from "../src/features/break/breakMachine";

function start() {
  const clock = new SimulatedClock();
  const actor = createActor(breakMachine, {
    clock,
    input: {
      minimumDurationMs: 500,
      allowClick: false,
      allowKeyboard: true,
      allowKeypad: false,
    },
  });
  const done = jest.fn();
  actor.subscribe({ complete: () => done(actor.getSnapshot().value) });
  actor.start();
  return { clock, actor, done };
}

test("B1–B3: wait from commit, ignore duplicate mounts, and accept one permitted input", () => {
  const { clock, actor, done } = start();
  const enter = { type: "PROCEED", source: "keyboard" } as const;
  clock.increment(1000);
  actor.send(enter);
  expect(actor.getSnapshot().value).toBe("mounting");
  actor.send({ type: "MOUNTED" });
  clock.increment(499);
  actor.send({ type: "MOUNTED" });
  actor.send(enter);
  expect(actor.getSnapshot().value).toBe("mandatory");
  clock.increment(1);
  actor.send({ type: "PROCEED", source: "click" });
  actor.send({ type: "PROCEED", source: "keypad" });
  expect(actor.getSnapshot().value).toBe("ready");
  actor.send(enter);
  actor.send(enter);
  actor.send({ type: "CANCEL" });
  expect(done.mock.calls).toEqual([["completed"]]);
});

test.each(["mounting", "mandatory", "ready"])(
  "B4/B5/B10/B11: cancellation or failure in %s is final",
  (phase) => {
    for (const type of ["CANCEL", "FAIL"] as const) {
      const { clock, actor, done } = start();
      if (phase !== "mounting") actor.send({ type: "MOUNTED" });
      if (phase === "ready") clock.increment(500);
      expect(actor.getSnapshot().value).toBe(phase);
      const error = new Error("input unavailable");
      actor.send(type === "FAIL" ? { type, error } : { type });
      actor.send({ type: "MOUNTED" });
      clock.increment(1000);
      actor.send({ type: "PROCEED", source: "keyboard" });
      actor.send({ type: "CANCEL" });
      expect(done.mock.calls).toEqual([
        [type === "FAIL" ? "failed" : "cancelled"],
      ]);
      if (type === "FAIL")
        expect(actor.getSnapshot().context.error).toBe(error);
    }
  },
);

test("B7: a restart leaves the mandatory delay without claiming Proceed or study termination", () => {
  const { actor, clock, done } = start();
  actor.send({ type: "MOUNTED" });
  actor.send({ type: "RESTART" });
  clock.increment(500);
  actor.send({ type: "PROCEED", source: "keyboard" });
  expect(done.mock.calls).toEqual([["restarted"]]);
});
