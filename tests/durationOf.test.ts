import { describe, expect, test, jest } from "@jest/globals";
import { DurationOfTracker } from "../components/durationOf.ts";

const harness = () => {
  let nowMs = 0;
  const tracker = new DurationOfTracker(() => nowMs);
  return {
    tracker,
    at: (seconds: number) => {
      nowMs = seconds * 1000;
    },
  };
};

describe("DurationOfTracker", () => {
  test("total duration starts at navigation, including loading before experimentInit", () => {
    const { tracker, at } = harness();
    at(12.5);

    expect(tracker.snapshot()).toMatchObject({
      durationOfExperimentSec: 12.5,
      durationOfSetupSec: 12.5,
      durationOfCalibrationSec: 0,
    });
  });

  test("setup ends once at experimentInit and repeated calibrations accumulate by kind", () => {
    const { tracker, at } = harness();
    at(1);
    tracker.routine("soundCalibration");
    at(4);
    tracker.routine("mediaLoading");
    at(5);
    tracker.routine("rcCalibration");
    at(6.5);
    tracker.routine("rcCalibration:trackDistance");
    at(8);
    tracker.experimentInitialized();
    at(9);
    tracker.routine("trialRoutineBegin");
    at(10);
    tracker.routine("rcCalibration:screenSize");
    at(12);
    tracker.routine("trialRoutineEnd");
    at(13);
    tracker.routine("displayPrecisionTest");
    at(16);
    tracker.routine("blocksLoopEnd");
    at(20);

    expect(tracker.snapshot()).toMatchObject({
      durationOfExperimentSec: 20,
      durationOfSetupSec: 8,
      durationOfSoundCalibrationSec: 3,
      durationOfRcCalibrationSec: 6,
      durationOfDisplayPrecisionSec: 3,
      durationOfCalibrationSec: 12,
    });
  });

  test("an active calibration is included once in snapshots without resetting it", () => {
    const { tracker, at } = harness();
    at(2);
    tracker.routine("soundCalibration");
    at(5);
    expect(tracker.snapshot()).toMatchObject({
      durationOfSoundCalibrationSec: 3,
      durationOfCalibrationSec: 3,
    });

    tracker.routine("soundCalibration");
    at(7);
    expect(tracker.snapshot()).toMatchObject({
      durationOfSoundCalibrationSec: 5,
      durationOfCalibrationSec: 5,
    });
  });

  test("compatibility, consent, and ordinary trials are not calibration", () => {
    const { tracker, at } = harness();
    for (const [atSec, name] of [
      [1, "compatibilityFlow"],
      [2, "titlePage"],
      [3, "consentForm"],
      [4, "trialRoutineBegin"],
    ] as const) {
      at(atSec);
      tracker.routine(name);
    }
    at(9);

    expect(tracker.snapshot()).toMatchObject({
      durationOfExperimentSec: 9,
      durationOfCalibrationSec: 0,
      durationOfRcCalibrationSec: 0,
      durationOfSoundCalibrationSec: 0,
      durationOfDisplayPrecisionSec: 0,
    });
  });

  test("without performance.now, fallback reports elapsed seconds rather than epoch seconds", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "performance",
    );
    const startMs = 1_700_000_000_000;
    const dateNow = jest.spyOn(Date, "now").mockReturnValue(startMs);

    try {
      Object.defineProperty(globalThis, "performance", {
        configurable: true,
        value: undefined,
      });
      jest.resetModules();
      const { DurationOfTracker } = await import("../components/durationOf.ts");
      const tracker = new DurationOfTracker();
      dateNow.mockReturnValue(startMs + 5000);

      expect(tracker.snapshot()).toMatchObject({
        durationOfExperimentSec: 5,
      });
    } finally {
      if (descriptor)
        Object.defineProperty(globalThis, "performance", descriptor);
      dateNow.mockRestore();
      jest.resetModules();
    }
  });
});
