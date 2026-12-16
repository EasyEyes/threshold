import {
  phraseIdentificationResponse,
  rsvpReadingWordsForThisBlock,
  status,
} from "../components/global";
import {
  createRsvpSpeechDiagnosticTrial,
  setActiveRsvpSpeechDiagnosticTrial,
} from "../components/rsvpSpeech/rsvpSpeechDiagnostics";
import { _rsvpReading_trialRoutineEnd } from "../components/trialRoutines";
import { MultiStairHandler } from "../psychojs/src/data/MultiStairHandler";

jest.mock("../components/global", () => ({
  phraseIdentificationResponse: { correct: [] },
  rsvpReadingResponse: { responseType: "automaticSpeech" },
  rsvpReadingTargetSets: { numberOfIdentifications: 3 },
  rsvpReadingWordsForThisBlock: { current: {} },
  rsvpSpeechRuntime: {
    status: "completed",
    captureStartedAtMs: 0,
    responseRegistrationStatus: "registered",
  },
  status: { block_condition: "1_1", trial: 1, retryThisTrialBool: false },
}));
jest.mock("../components/globalPsychoJS", () => ({
  psychoJS: { experiment: { addData: jest.fn() } },
}));
jest.mock("../components/errorMeasurement", () => ({}));
jest.mock("../components/instructions", () => ({}));
jest.mock("../components/logging", () => ({}));
jest.mock("../components/multiple-displays/globals", () => ({}));
jest.mock("../components/rendererHealth", () => ({
  rendererLostDuringTrial: () => false,
}));
jest.mock("../components/response", () => ({
  clearPhraseIdentificationRegisters: jest.fn(),
}));
jest.mock("../components/retryTrials", () => ({
  okayToRetryThisTrial: () => true,
  isConditionFinished: () => false,
}));
jest.mock("../components/rsvpReading", () => ({
  addRsvpReadingTrialResponsesToData: jest.fn(),
  removeRevealableTargetWordsToAidSpokenScoring: jest.fn(),
}));
jest.mock("../components/showCharacterSet", () => ({}));
jest.mock("../components/showTrialInformation", () => ({}));
jest.mock("../components/soundBackground", () => ({
  endSoundBackground: jest.fn(),
  setSoundBackgroundPhase: jest.fn(),
}));
jest.mock("../components/utils", () => ({
  addTrialStaircaseSummariesToData: jest.fn(),
}));
jest.mock("../psychojs/src/core/index", () => ({}));
jest.mock("../psychojs/src/data/MultiStairHandler", () => ({
  MultiStairHandler: class {},
}));

afterEach(() => setActiveRsvpSpeechDiagnosticTrial());

it.each([true, false])(
  "hands off a silent RSVP response once (diagnostics enabled: %s)",
  (diagnosticsEnabled) => {
    const targetWords = ["apple", "boat", "clock"];
    const blockCondition = "1_1";
    const level = -0.5;
    phraseIdentificationResponse.correct = [false, false, false];
    status.retryThisTrialBool = false;
    Object.assign(rsvpReadingWordsForThisBlock, {
      current: { [blockCondition]: [targetWords] },
    });

    const trace = createRsvpSpeechDiagnosticTrial({
      blockCondition,
      trialNumber: 1,
      provider: "geminiLive",
      targetWords,
    });
    trace.record.finishReason = "silence";
    if (diagnosticsEnabled) setActiveRsvpSpeechDiagnosticTrial(trace);

    const quest = { trialCount: 0 };
    const addResponse = jest.fn((responses: number[]) => {
      quest.trialCount += responses.length;
    });
    const currentLoop = Object.assign(
      Object.create(MultiStairHandler.prototype),
      {
        _currentStaircase: { _jsQuest: quest },
        addResponse,
      },
    );

    _rsvpReading_trialRoutineEnd(currentLoop, level, false, {});

    expect(addResponse).toHaveBeenCalledTimes(1);
    expect(addResponse).toHaveBeenCalledWith(
      [0, 0, 0],
      level,
      true,
      false,
      false,
      false,
    );
    if (diagnosticsEnabled) {
      expect(trace.record.quest).toMatchObject({
        scoredVector: [0, 0, 0],
        acceptedVector: [0, 0, 0],
        updatedTargetCount: 3,
        retry: false,
      });
    } else {
      expect(trace.record.quest).toBeUndefined();
    }
  },
);
