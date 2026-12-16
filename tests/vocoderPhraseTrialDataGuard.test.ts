/**
 * Runtime guard for vocoderPhrase with no loaded target sounds.
 *
 * A block whose targetSoundFolder yielded no talker files has no stimuli.
 * Previously getVocoderPhraseTrialData indexed undefined
 * (targetList[blockCondition] -> TypeError reading 'Ready' per phrase word,
 * one unhandled rejection each). Now it must fail once with a clear error
 * naming the condition.
 */
import { describe, it, expect, beforeEach, jest } from "@jest/globals";

beforeEach(() => {
  jest.resetModules();
  let n = 0;
  jest.doMock("../components/rng", () => ({
    __esModule: true,
    random: jest.fn(() => (n++ % 16) / 16),
  }));
  jest.doMock("merge-audio-buffers", () => ({
    __esModule: true,
    default: jest.fn(),
  }));
  jest.doMock("../components/global", () => ({
    __esModule: true,
    soundCalibrationResults: { current: {} },
  }));
  jest.doMock("../components/soundTest", () => ({
    __esModule: true,
    calculateDBFromRMS: jest.fn(),
    getGainValue: jest.fn(),
    getMaxValueOfAbsoluteValueOfBuffer: jest.fn(),
  }));
  jest.doMock("../components/soundUtils", () => ({
    __esModule: true,
    adjustSoundDbSPL: jest.fn(),
    audioCtx: {},
    loadVocoderPhraseSoundFiles: jest.fn(),
    setWaveFormToZeroDbSPL: jest.fn(),
  }));
});

describe("getVocoderPhraseTrialData — missing target sounds", () => {
  it("rejects once with a clear error naming the condition", async () => {
    const { getVocoderPhraseTrialData }: any = await import(
      "../components/vocoderPhrase"
    );
    await expect(
      getVocoderPhraseTrialData(
        "Ready Baron GoTo #Color #Number Now".split(" "),
        "Ready #CallSign GoTo #Color #Number Now".split(" "),
        "1_1",
      ),
    ).rejects.toThrow(/No vocoder target sounds for condition "1_1"/);
  });
});
