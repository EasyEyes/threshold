/** @jest-environment jsdom */
import { TestScheduler } from "rxjs/testing";
import { breakInput } from "../src/features/break/breakInput";

const key = (value: string) =>
  document.dispatchEvent(new KeyboardEvent("keydown", { key: value }));

test("B3/B7: same-tick inputs and late keypad messages cannot outlive unsubscribe", () => {
  const clock = new TestScheduler((actual, expected) =>
    expect(actual).toEqual(expected),
  );
  const original = jest.fn();
  const receiver = { onData: original };
  const accepted: string[] = [];
  const subscription = breakInput(true, receiver, "Entrée").subscribe(
    ({ source }) => {
      accepted.push(source);
      subscription.unsubscribe();
    },
  );
  const old = receiver.onData;
  clock.schedule(() => {
    key("Escape");
    old({ response: "space" });
  }, 1);
  clock.schedule(() => {
    old({ response: "ENTRÉE" });
    key("Enter");
  }, 2);
  clock.schedule(() => {
    old({ response: "return" });
    key("Enter");
  }, 3);
  clock.flush();
  expect(accepted).toEqual(["keypad"]);
  expect(receiver.onData).toBe(original);
  expect(original).not.toHaveBeenCalled();
});

test("B10: release both sources when the keypad setter fails after claiming the receiver", () => {
  const original = jest.fn();
  let current = original;
  const error = new Error("connection lost");
  const receiver = {
    get onData() {
      return current;
    },
    set onData(callback) {
      current = callback;
      if (callback !== original) throw error;
    },
  };
  const accepted = jest.fn();
  const failed = jest.fn();
  breakInput(true, receiver, "Return").subscribe({
    next: accepted,
    error: failed,
  });
  key("Enter");
  expect(failed).toHaveBeenCalledWith(error);
  expect(accepted).not.toHaveBeenCalled();
  expect(receiver.onData).toBe(original);
});
