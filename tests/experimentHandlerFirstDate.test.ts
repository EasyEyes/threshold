/**
 * @jest-environment node
 */
import { expect, jest, test } from "@jest/globals";
import { ExperimentHandler } from "../psychojs/src/data/ExperimentHandler";
import { parseSessionDate } from "../preprocess/sessionDate";

jest.mock("../components/global", () => ({ calibrationTime: 0 }));

test("first committed row date is navigation start; later rows keep event time", () => {
  const arrivalMs = Date.UTC(2026, 0, 2, 3, 4, 5, 6);
  const eventMs = Date.UTC(2026, 0, 2, 3, 4, 35, 7);
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis.performance,
    "timeOrigin",
  );
  jest.useFakeTimers().setSystemTime(eventMs);
  Object.defineProperty(globalThis.performance, "timeOrigin", {
    configurable: true,
    value: arrivalMs,
  });

  try {
    const handler = {
      extraInfo: { date: "placeholder" },
      _trialsData: [],
      _currentTrialData: {},
      _unfinishedLoops: [],
      experimentClock: { getTime: () => 0 },
      getDateTimeString: ExperimentHandler.prototype.getDateTimeString,
      getArrivalDateTimeString:
        ExperimentHandler.prototype.getArrivalDateTimeString,
    };
    ExperimentHandler.prototype.nextEntry.call(handler);
    ExperimentHandler.prototype.nextEntry.call(handler);

    expect(handler._trialsData).toHaveLength(2);
    expect(
      parseSessionDate(handler._trialsData[0].date)?.date.toISOString(),
    ).toBe("2026-01-02T03:04:05.006Z");
    expect(
      parseSessionDate(handler._trialsData[1].date)?.date.toISOString(),
    ).toBe("2026-01-02T03:04:35.007Z");
  } finally {
    jest.useRealTimers();
    if (descriptor)
      Object.defineProperty(globalThis.performance, "timeOrigin", descriptor);
  }
});
