/**
 * GREEN regression tests for getTrialInfoStr (components/trialCounter.js).
 *
 * Written BEFORE the Bug B call-site change (passing totalTrialsThisBlock.current
 * instead of the question count as the Q&A counter denominator)
 * to lock in getTrialInfoStr's current, correct behavior: it faithfully renders
 * WHATEVER (currentTrialIndex, currentTrialLength) it is given.
 *
 * The Bug B fix is a call-site change in threshold.js (not unit-testable); this
 * suite guarantees the unit we feed those args into behaves as expected.
 *
 * Importing trialCounter.js pulls global.js -> phrases-loader (top-level await +
 * fetch), so we mock the readPhrases/multiLang deps and the phrases-loader
 * network import. We DON'T exercise the showViewingDistanceBool branch, so the
 * Screens/rc/viewingDistanceCm deps are left undefined (untouched).
 */

// Track readi18nPhrases calls so we can assert which template is selected.
const phraseStore: Record<string, string> = {
  // Real replacePlaceholders (multiLang.js) substitutes [[N11]]..[[N44]]
  // (doubled digit = (index+1) repeated twice).
  T_counterTrialBlock: "Trial [[N11]] of [[N22]]. Block [[N33]] of [[N44]].",
  T_counterReadingPageBlock:
    "Page [[N11]] of [[N22]]. Block [[N33]] of [[N44]].",
  T_counterBlock: "Block [[N11]] of [[N22]].",
  T_counterCm: "Distance [[xxx]] cm",
};

describe("getTrialInfoStr (GREEN regression)", () => {
  beforeEach(() => {
    jest.resetModules();
    // phrases-loader / global.js do top-level await + fetch at import; the
    // showViewingDistanceBool branch (which we don't test) is the only place
    // getTrialInfoStr touches rc/status/viewingDistanceCm/Screens, so stub them.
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
    // multiLang.replacePlaceholders is pure (no heavy deps) — use the REAL one.
  });

  it("renders 'Trial X of Y' from the passed (index, length) args", async () => {
    const { getTrialInfoStr } = await import("../components/trialCounter");
    const out = getTrialInfoStr(
      "en-US",
      true, // showCounterBool
      false, // showViewingDistanceBool
      3, // currentTrialIndex
      10, // currentTrialLength  <- this is the denominator Bug B concerns
      2, // currentBlockIndex
      4, // blockCount
      undefined, // viewingDistanceCm
      "letter", // taskKind
    );
    expect(out).toContain("Trial 3 of 10");
    expect(out).toContain("Block 2 of 4");
  });

  it("uses the reading template when taskKind === 'reading'", async () => {
    const { getTrialInfoStr } = await import("../components/trialCounter");
    const out = getTrialInfoStr(
      "en-US",
      true,
      false,
      1,
      5,
      1,
      1,
      undefined,
      "reading",
    );
    expect(out).toContain("Page 1 of 5");
  });

  it("returns '' when showCounterBool is false", async () => {
    const { getTrialInfoStr } = await import("../components/trialCounter");
    const out = getTrialInfoStr(
      "en-US",
      false, // showCounterBool
      false,
      1,
      1,
      1,
      1,
      undefined,
      "letter",
    );
    expect(out).toBe("");
  });

  it("renders a length of 1 honestly (the image+QA 'Trial 1 of 1' case)", async () => {
    // Documents WHY Bug B is a call-site issue, not a getTrialInfoStr issue:
    // if the caller passes 1 as the denominator, the unit correctly prints
    // "of 1". The caller must pass the right denominator (totalTrialsThisBlock).
    const { getTrialInfoStr } = await import("../components/trialCounter");
    const out = getTrialInfoStr(
      "en-US",
      true,
      false,
      1,
      1, // denominator the caller hands in
      1,
      1,
      undefined,
      "image",
    );
    expect(out).toContain("Trial 1 of 1");
  });

  it("updates valid RC distance and renders it without warning", async () => {
    const viewingDistanceCm = { current: 45.6, desired: 50, max: 100 };
    const screen = { viewingDistanceCm: 45.6 };
    const warning = jest.fn();
    jest.doMock("../components/global.js", () => ({
      __esModule: true,
      rc: { viewingDistanceCm: { value: 47.2 } },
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

    const { getTrialInfoStr } = await import("../components/trialCounter");
    const out = getTrialInfoStr(
      "en-US",
      false,
      true,
      1,
      1,
      1,
      1,
      45.6,
      "rsvpReading",
    );

    expect(out).toBe(" Distance 47.2 cm");
    expect(viewingDistanceCm.current).toBe(47.2);
    expect(screen.viewingDistanceCm).toBe(47.2);
    expect(warning).not.toHaveBeenCalled();
  });

  it("adversarial: a divergent RC frame during a trial does not poison geometry and omits the distance", async () => {
    const previousDistanceCm = 45.6;
    const viewingDistanceCm = { current: previousDistanceCm, desired: 50 };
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

    const { getTrialInfoStr } = await import("../components/trialCounter");
    const out = getTrialInfoStr(
      "en-US",
      false,
      true,
      1,
      1,
      1,
      1,
      previousDistanceCm,
      "rsvpReading",
    );

    expect(viewingDistanceCm.current).toBe(previousDistanceCm);
    expect(screen.viewingDistanceCm).toBe(previousDistanceCm);
    expect(out).not.toMatch(/Infinity/);
    expect(out).toBe("");
    expect(warning).toHaveBeenCalledWith(
      expect.stringMatching(
        /Live viewing distance invalid; distance display hidden.*Infinity/,
      ),
    );
  });

  it("adversarial: a recalibration rerun of the same trial gets a fresh display warning", async () => {
    const viewingDistanceCm = { current: 45.6, desired: 50, max: 100 };
    const status = { block: 2, trial: 18 as number | undefined };
    const warning = jest.fn();
    jest.doMock("../components/global.js", () => ({
      __esModule: true,
      rc: { viewingDistanceCm: { value: Infinity } },
      status,
      viewingDistanceCm,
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

    const { getTrialInfoStr, resetTrialCounterThrottle } = await import(
      "../components/trialCounter"
    );
    const paint = () =>
      getTrialInfoStr("en-US", false, true, 18, 20, 2, 2, 45.6, "rsvpReading");
    paint();
    expect(warning).toHaveBeenCalledTimes(1);

    // resetBlockScopedStatus() clears status.trial; filterRoutineBegin()
    // resets the counter throttle before the rerun reaches the same number.
    status.trial = undefined;
    resetTrialCounterThrottle();
    status.trial = 18;
    paint();

    // This is a new presentation attempt, not another paint of the old one.
    expect(warning).toHaveBeenCalledTimes(2);
  });

  it("adversarial: final reading questions never arm a skip", async () => {
    const viewingDistanceCm = { current: 45.6, desired: 50, max: 100 };
    const status = { block: 2, trial: 18 };
    const warning = jest.fn();
    jest.doMock("../components/global.js", () => ({
      __esModule: true,
      rc: { viewingDistanceCm: { value: Infinity } },
      status,
      viewingDistanceCm,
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

    const { getTrialInfoStr } = await import("../components/trialCounter");
    const out = getTrialInfoStr(
      "en-US",
      false,
      true,
      1, // blockSchedulerFinalRoutineEachFrame: question 1, not a trial
      1,
      2,
      2,
      45.6,
      "letter",
    );

    expect(out).toBe("");
    expect(warning).toHaveBeenCalledWith(
      expect.stringMatching(/distance display hidden/),
    );
  });

  it("adversarial: a divergent RC frame on an instruction screen warns and keeps geometry", async () => {
    const previousDistanceCm = 45.6;
    const viewingDistanceCm = { current: previousDistanceCm, desired: 50 };
    const screen = { viewingDistanceCm: previousDistanceCm };
    const warning = jest.fn();
    jest.doMock("../components/global.js", () => ({
      __esModule: true,
      rc: { viewingDistanceCm: { value: Infinity } },
      status: { trial: 18, block: 2 },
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

    const { getTrialInfoStr } = await import("../components/trialCounter");
    const out = getTrialInfoStr(
      "en-US",
      false,
      true,
      undefined, // block/initial instructions: no trial index
      undefined,
      2,
      2,
      previousDistanceCm,
      "rsvpReading",
    );

    expect(viewingDistanceCm.current).toBe(previousDistanceCm);
    expect(screen.viewingDistanceCm).toBe(previousDistanceCm);
    expect(out).toBe("");
    expect(warning).toHaveBeenCalledWith(
      expect.stringMatching(/distance display hidden.*Infinity/),
    );
  });
});
