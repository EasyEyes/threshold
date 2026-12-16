/** @jest-environment jsdom */

jest.mock("../psychojs/src/core", () => ({
  PsychoJS: { Status: { NOT_STARTED: 0, STARTED: 1 } },
}));
jest.mock("../psychojs/src/visual", () => ({}));
jest.mock("../components/global", () => ({
  phraseIdentificationResponse: { onsetTime: 0 },
  rsvpReadingResponse: { responseType: "automaticSpeech" },
  rsvpReadingTargetSets: { upcoming: [], past: [] },
  rsvpSpeechRuntime: {
    status: "ready",
    controller: {
      configuration: { provider: "gemini-live" },
      hasInputFailure: false,
      hasRequestedFinish: false,
    },
  },
  showTimingBarsBool: { current: false },
  status: { block_condition: "1_1" },
}));
jest.mock("../components/globalPsychoJS", () => ({
  psychoJS: { window: { callOnFlip: jest.fn() } },
}));
jest.mock("../components/soundBackground", () => ({
  endSoundBackground: jest.fn(),
  setSoundBackgroundPhase: jest.fn(),
}));
jest.mock("../components/trialCounter", () => ({}));
jest.mock("../components/utils", () => ({
  drawTimingBars: jest.fn(),
  showCursor: jest.fn(),
}));
jest.mock("../components/readingAddons", () => ({}));
jest.mock("../components/reading", () => ({}));
jest.mock("../components/response", () => ({}));
jest.mock("../components/fontTransparency", () => ({}));
jest.mock("../components/cursorTracking", () => ({
  defineTargetForCursorTracking: jest.fn(),
}));
jest.mock("../parameters/paramReader", () => ({
  paramReader: { read: (name: string) => (name === "fontLanguage" ? "en" : 1) },
}));
jest.mock("../components/multiple-displays/utils", () => ({}));
jest.mock("../components/fontDirection", () => ({}));
jest.mock("../preprocess/fontPixiMetricsStringDefault", () => ({}));
jest.mock("../components/rsvpSpeech/rsvpSpeechRuntime", () => ({
  RSVP_SPEECH_PARAMETER_NAMES: { ignoreOrder: "ignoreOrder" },
  startRsvpSpeechCapture: jest.fn(),
  allowRsvpSpeechProviderFinalization: jest.fn(),
}));
jest.mock("../components/rsvpSpeech/rsvpSpeechRegistrar", () => ({
  registerRsvpSpeechResult: jest.fn(() => ({ status: "waiting" })),
}));
jest.mock("../components/simulatedState", () => ({ simulateActive: false }));
jest.mock("../components/rsvpSpeech/rsvpSpeechPhrases", () => ({
  rsvpSpeechFinishInstructions: () => "Say any words you remember.",
}));

const makeTarget = (word: string) => ({
  word,
  durationSec: 1,
  stims: [
    {
      status: 0,
      setAutoDraw(drawing: boolean) {
        this.status = drawing ? 1 : 2;
      },
    },
  ],
});

it.each(["before the first flip", "while the first word is on screen"])(
  "shows microphone failure %s without changing stimulus display",
  (failureAt) => {
    jest.isolateModules(() => {
      const { rsvpReadingTargetSets, rsvpSpeechRuntime } = jest.requireMock(
        "../components/global",
      );
      const { psychoJS } = jest.requireMock("../components/globalPsychoJS");
      const { startRsvpSpeechCapture, allowRsvpSpeechProviderFinalization } =
        jest.requireMock("../components/rsvpSpeech/rsvpSpeechRuntime");
      const { registerRsvpSpeechResult } = jest.requireMock(
        "../components/rsvpSpeech/rsvpSpeechRegistrar",
      );
      const {
        _rsvpReading_trialRoutineEachFrame: frame,
      } = require("../components/rsvpReading");
      const {
        mountRsvpSpeechTrialUi,
        hideRsvpSpeechTrialUi,
      } = require("../components/rsvpSpeech/rsvpSpeechUi");

      const first = makeTarget("apple");
      const last = makeTarget("boat");
      rsvpReadingTargetSets.current = first;
      rsvpReadingTargetSets.upcoming = [last];
      rsvpReadingTargetSets.identificationTargetSets = [first, last];
      startRsvpSpeechCapture.mockImplementation(() => {
        rsvpSpeechRuntime.status = "capturing";
        return true;
      });
      const instructions = {
        setText: jest.fn(),
        setAutoDraw: jest.fn(),
      };
      const phase = () =>
        document.querySelector<HTMLElement>(".rsvp-speech-trial-ui")?.dataset
          .phase;

      mountRsvpSpeechTrialUi();
      try {
        expect(frame(0, 0, instructions, "en")).toBe(true);
        const firstFlip = psychoJS.window.callOnFlip.mock.calls[0][0];
        if (failureAt === "before the first flip") {
          rsvpSpeechRuntime.controller.hasInputFailure = true;
          firstFlip();
        } else {
          firstFlip();
          expect(phase()).toBe("recording");
          rsvpSpeechRuntime.controller.hasInputFailure = true;
          expect(frame(0.1, 1, instructions, "en")).toBe(true);
        }
        // The microphone failure is known before the runtime status settles.
        expect(rsvpSpeechRuntime.status).toBe("capturing");
        expect(phase()).toBe("unavailable");
        expect(first.stims[0].status).toBe(1);

        frame(1, 2, instructions, "en");
        frame(1.1, 3, instructions, "en");
        expect(last.stims[0].status).toBe(1);
        expect(phase()).toBe("unavailable");
        expect(allowRsvpSpeechProviderFinalization).not.toHaveBeenCalled();

        frame(2.2, 4, instructions, "en");
        expect(allowRsvpSpeechProviderFinalization).toHaveBeenCalledTimes(1);
        frame(2.3, 5, instructions, "en");
        expect(phase()).toBe("unavailable");
        expect(registerRsvpSpeechResult).not.toHaveBeenCalled();

        frame(3.4, 6, instructions, "en");
        expect(phase()).toBe("unavailable");
        expect(instructions.setAutoDraw).toHaveBeenCalledWith(false);
        expect(registerRsvpSpeechResult).toHaveBeenCalledTimes(1);
      } finally {
        hideRsvpSpeechTrialUi();
      }
    });
  },
);
