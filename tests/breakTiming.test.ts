import { describeResponseTime, frameGaps } from "./e2e/helpers/breakTiming";

test("V3: empty or non-finite saved times never become zero reaction times", () => {
  expect(
    ["", " ", undefined, "NaN", "Infinity", "-1", "0", "0.123"].map(
      describeResponseTime,
    ),
  ).toEqual([
    "missing",
    "missing",
    "missing",
    "invalid",
    "invalid",
    "invalid",
    0,
    123,
  ]);
});

test("V3: callback gaps are scoped to the target, excluding a long intervening break", () => {
  const frames = [10, 20, 30, 50, 60, 70, 900, 910, 920, 930];
  expect(frameGaps(frames, 15, 65)).toEqual({
    intervals: 3,
    longestMs: 20,
    estimatedMissedCallbacks: 1,
  });
  expect(frameGaps(frames, 890, 930)).toEqual({
    intervals: 3,
    longestMs: 10,
    estimatedMissedCallbacks: 0,
  });
  expect(frameGaps(frames, 100, 700)).toBeNull();
});
