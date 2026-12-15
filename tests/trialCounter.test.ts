/**
 * RED tests for liveUpdateTrialCounter (components/trialCounter.js).
 *
 * Bug 4.1: the update gate
 *   if (Math.floor(t * 1000) % 500 === 0) setText(...)
 * only fires when a ~16.7ms frame lands EXACTLY on a 500ms multiple.
 * Frames straddling the boundary (499.7, 516.4) both miss it, so updates
 * are silently dropped — the counter freezes or goes stale.
 *
 * Desired behavior: wall-clock throttle — first call always paints, then at
 * most once per 500ms, regardless of frame phase. resetTrialCounterThrottle()
 * forces a fresh paint at block start.
 *
 * Mocking pattern mirrors tests/getTrialInfoStr.test.ts.
 */

const phraseStore: Record<string, string> = {
  T_counterTrialBlock: "Trial [[N11]] of [[N22]]. Block [[N33]] of [[N44]].",
  T_counterReadingPageBlock:
    "Page [[N11]] of [[N22]]. Block [[N33]] of [[N44]].",
  T_counterBlock: "Block [[N11]] of [[N22]].",
  T_counterCm: "Distance [[xxx]] cm",
};

let nowMs = 0;

const makeStim = () => ({ setText: jest.fn() });

const callCounter = (
  liveUpdateTrialCounter: any,
  stim: { setText: jest.Mock },
  trial = 1,
) => {
  liveUpdateTrialCounter(
    "en-US",
    true, // showCounterBool
    false, // showViewingDistanceBool (avoids rc/Screens deps)
    trial, // currentTrialIndex
    10, // currentTrialLength
    1, // currentBlockIndex
    2, // blockCount
    undefined, // viewingDistanceCm
    "letter", // taskKind
    stim,
  );
};

describe("liveUpdateTrialCounter — wall-clock throttle (Bug 4.1)", () => {
  beforeEach(() => {
    jest.resetModules();
    nowMs = 0;
    jest.spyOn(performance, "now").mockImplementation(() => nowMs);
    jest.doMock("../components/global.js", () => ({
      __esModule: true,
      rc: {},
      status: {},
      viewingDistanceCm: { current: undefined, desired: undefined },
    }));
    jest.doMock("../components/multiple-displays/globals.ts", () => ({
      __esModule: true,
      Screens: [],
    }));
    jest.doMock("../preprocess/phrases-loader", () => ({
      __esModule: true,
      phrasesData: { version: "test", phrases: {} },
    }));
    jest.doMock("../components/readPhrases", () => ({
      __esModule: true,
      readi18nPhrases: (name: string) => phraseStore[name] ?? "",
    }));
    jest.doMock("../components/errorHandling.js", () => ({
      __esModule: true,
      warning: jest.fn(),
    }));
    jest.doMock("../components/skipTrialOrBlock.js", () => ({
      __esModule: true,
      skipTrial: jest.fn(),
    }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("paints on the first call, whatever the frame phase", async () => {
    const { liveUpdateTrialCounter } = await import(
      "../components/trialCounter"
    );
    const stim = makeStim();
    nowMs = 16; // first frame, not aligned to anything
    callCounter(liveUpdateTrialCounter, stim);
    expect(stim.setText).toHaveBeenCalledTimes(1);
    expect(stim.setText).toHaveBeenLastCalledWith(
      expect.stringContaining("Trial 1 of 10"),
    );
  });

  it("updates ~2Hz across frames that never hit an exact 500ms multiple", async () => {
    const { liveUpdateTrialCounter } = await import(
      "../components/trialCounter"
    );
    const stim = makeStim();
    // 75 frames at 16.7ms starting at 16ms: floor(t*1000) hits
    // 16,33,…,491,508,…,991,1008 — straddles 500 and 1000 without
    // ever landing on them. The old float-mod gate drops EVERY update.
    for (let f = 1; f <= 75; f++) {
      nowMs = Math.floor(f * 16.7);
      callCounter(liveUpdateTrialCounter, stim, Math.min(1 + (f >> 4), 10));
    }
    expect(stim.setText.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("throttles sub-500ms bursts to a single paint", async () => {
    const { liveUpdateTrialCounter } = await import(
      "../components/trialCounter"
    );
    const stim = makeStim();
    for (let f = 0; f < 10; f++) {
      nowMs = 100 + f * 16; // 10 frames within ~150ms
      callCounter(liveUpdateTrialCounter, stim);
    }
    expect(stim.setText).toHaveBeenCalledTimes(1);
  });

  it("resetTrialCounterThrottle() forces a fresh paint at block start", async () => {
    const { liveUpdateTrialCounter, resetTrialCounterThrottle } = await import(
      "../components/trialCounter"
    );
    const stim = makeStim();
    nowMs = 1000;
    callCounter(liveUpdateTrialCounter, stim); // paints (first call)
    nowMs = 1100; // 100ms later — within throttle window
    callCounter(liveUpdateTrialCounter, stim); // suppressed
    expect(stim.setText).toHaveBeenCalledTimes(1);
    resetTrialCounterThrottle(); // new block begins
    callCounter(liveUpdateTrialCounter, stim); // must paint immediately
    expect(stim.setText).toHaveBeenCalledTimes(2);
  });

  it("reflects the latest trial index when it does paint", async () => {
    const { liveUpdateTrialCounter } = await import(
      "../components/trialCounter"
    );
    const stim = makeStim();
    nowMs = 0;
    callCounter(liveUpdateTrialCounter, stim, 1);
    nowMs = 600;
    callCounter(liveUpdateTrialCounter, stim, 2);
    expect(stim.setText).toHaveBeenLastCalledWith(
      expect.stringContaining("Trial 2 of 10"),
    );
  });

  it("an invalid live RC distance keeps geometry and omits distance without skipping", async () => {
    const previousDistanceCm = 45.6;
    const viewingDistanceCm = {
      current: previousDistanceCm,
      desired: 50,
      max: 100,
    };
    const screen = { viewingDistanceCm: previousDistanceCm };
    const warning = jest.fn();
    jest.doMock("../components/global.js", () => ({
      __esModule: true,
      rc: { viewingDistanceCm: { value: Infinity } },
      status: {},
      viewingDistanceCm,
    }));
    jest.doMock("../components/multiple-displays/globals.ts", () => ({
      __esModule: true,
      Screens: [screen],
    }));
    jest.doMock("../components/multiple-displays/utils.ts", () => ({
      __esModule: true,
      updateNearestPointFromRc: jest.fn(),
    }));
    jest.doMock("../components/errorHandling.js", () => ({
      __esModule: true,
      warning,
    }));

    const { liveUpdateTrialCounter } = await import(
      "../components/trialCounter"
    );
    const stim = makeStim();
    nowMs = 0;
    liveUpdateTrialCounter(
      "en-US",
      false,
      true,
      1,
      1,
      1,
      1,
      previousDistanceCm,
      "rsvpReading",
      stim,
    );

    expect(viewingDistanceCm.current).toBe(previousDistanceCm);
    expect(screen.viewingDistanceCm).toBe(previousDistanceCm);
    expect(stim.setText).toHaveBeenCalledWith(
      expect.not.stringMatching(/Infinity/),
    );
    expect(stim.setText).toHaveBeenCalledWith("");
    expect(warning).toHaveBeenCalledWith(
      expect.stringMatching(/distance display hidden.*Infinity/),
    );
  });

  it("an invalid distance on the block-instruction screen warns without arming a trial skip", async () => {
    // Block 1 ended at trial 18; status.trial is only reset on a restart, so
    // block 2's instruction screen still carries that stale number.
    const status = { trial: 18, block: 2 };
    const skipTrialOrBlock = {
      trialId: null,
      blockId: null,
      skipTrial: false,
      skipBlock: false,
      restartBlock: false,
    };
    jest.doMock("../components/global.js", () => ({
      __esModule: true,
      rc: { viewingDistanceCm: { value: Infinity } },
      status,
      skipTrialOrBlock,
      viewingDistanceCm: { current: 45.6, desired: 50, max: 100 },
    }));
    jest.doMock("../components/multiple-displays/globals.ts", () => ({
      __esModule: true,
      Screens: [{ viewingDistanceCm: 45.6 }],
    }));
    jest.doMock("../components/multiple-displays/utils.ts", () => ({
      __esModule: true,
      updateNearestPointFromRc: jest.fn(),
    }));
    const warning = jest.fn();
    jest.doMock("../components/errorHandling.js", () => ({
      __esModule: true,
      warning,
    }));
    // The real skipTrial, minus loggerText's browser deps: must never run
    // from the counter here, or a stale status.trial would arm a skip.
    const skipTrial = jest.fn();
    jest.doMock("../components/skipTrialOrBlock.js", () => ({
      __esModule: true,
      skipTrial,
    }));

    const { liveUpdateTrialCounter } = await import(
      "../components/trialCounter"
    );
    // Mirrors toShowCursor() (components/utils.js) without its browser deps.
    const toShowCursor = () =>
      (skipTrialOrBlock.trialId == status.trial &&
        skipTrialOrBlock.blockId == status.block &&
        skipTrialOrBlock.skipTrial) ||
      (skipTrialOrBlock.blockId == status.block && skipTrialOrBlock.skipBlock);
    nowMs = 0;
    liveUpdateTrialCounter(
      "en-US",
      false,
      true,
      undefined,
      undefined,
      2,
      2,
      45.6,
      "rsvpReading",
      makeStim(),
    );

    expect(skipTrial).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith(
      expect.stringMatching(/distance display hidden.*Infinity/),
    );
    // No trial is active: the instruction screen must keep running...
    expect(toShowCursor()).toBe(false);
    // ...and no trial of the new block may inherit that skip.
    for (let trial = 1; trial <= 18; trial++) {
      status.trial = trial;
      expect(toShowCursor()).toBe(false);
    }
  });

  it("warns once per trial while the live distance stays invalid", async () => {
    const warning = jest.fn();
    const status = { trial: 3, block: 1 };
    jest.doMock("../components/global.js", () => ({
      __esModule: true,
      rc: { viewingDistanceCm: { value: Infinity } },
      status,
      viewingDistanceCm: { current: 45.6, desired: 50, max: 100 },
    }));
    jest.doMock("../components/multiple-displays/globals.ts", () => ({
      __esModule: true,
      Screens: [{ viewingDistanceCm: 45.6 }],
    }));
    jest.doMock("../components/multiple-displays/utils.ts", () => ({
      __esModule: true,
      updateNearestPointFromRc: jest.fn(),
    }));
    jest.doMock("../components/errorHandling.js", () => ({
      __esModule: true,
      warning,
    }));
    jest.doMock("../components/skipTrialOrBlock.js", () => ({
      __esModule: true,
      skipTrial: jest.fn(),
    }));

    const { liveUpdateTrialCounter } = await import(
      "../components/trialCounter"
    );
    const stim = makeStim();
    const paint = () =>
      liveUpdateTrialCounter(
        "en-US",
        false,
        true,
        status.trial,
        10,
        status.block,
        1,
        45.6,
        "rsvpReading",
        stim,
      );
    // A camera that stays lost keeps producing invalid frames; the counter
    // paints at 2 Hz, which must not flood the trial's warning cell.
    for (let i = 0; i < 5; i++) {
      nowMs = i * 600;
      paint();
    }
    expect(stim.setText).toHaveBeenCalledTimes(5);
    expect(warning).toHaveBeenCalledTimes(1);

    // The next trial gets its own single warning.
    status.trial = 4;
    nowMs = 5 * 600;
    paint();
    expect(warning).toHaveBeenCalledTimes(2);
  });
});
