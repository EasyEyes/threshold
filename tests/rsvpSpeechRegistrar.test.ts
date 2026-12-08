jest.mock("../components/global", () => ({
  phraseIdentificationResponse: {
    current: [],
    correct: [],
    targetWord: [],
    clickTime: [],
  },
  rsvpSpeechRuntime: {
    status: "completed",
    result: undefined,
    responseRegistrationStatus: "pending",
    responseRegistrationError: undefined,
    responseDiagnostics: undefined,
  },
}));

import {
  phraseIdentificationResponse,
  rsvpSpeechRuntime as globalSpeechRuntime,
} from "../components/global";
import {
  registerRsvpSpeechResult,
  resetRsvpSpeechResponseRegistration,
} from "../components/rsvpSpeech/rsvpSpeechRegistrar";
import type { SpeechUtteranceResult } from "../components/speech/speechSession";

const rsvpSpeechRuntime = globalSpeechRuntime as unknown as {
  status: string;
  result?: SpeechUtteranceResult;
  responseRegistrationStatus: string;
};

const result = (text: string) => ({
  utteranceId: "rsvp-test-1",
  text,
  committedSegments: text ? [{ text, receivedAtMs: 20 }] : [],
  startedAtMs: 10,
  completedAtMs: 20,
  durationMs: 10,
  finalizationTrigger: "providerVad" as const,
});

beforeEach(() => {
  phraseIdentificationResponse.current = [];
  phraseIdentificationResponse.correct = [];
  phraseIdentificationResponse.targetWord = [];
  phraseIdentificationResponse.clickTime = [];
  rsvpSpeechRuntime.status = "completed";
  rsvpSpeechRuntime.result = undefined;
  resetRsvpSpeechResponseRegistration();
});

describe("RSVP speech response registrar", () => {
  it("does not register earlier text for a failed trial", () => {
    rsvpSpeechRuntime.status = "failed";
    rsvpSpeechRuntime.result = result("cat dog");
    expect(
      registerRsvpSpeechResult({
        targetWords: ["cat", "dog", "fish"],
        languageCode: "en",
        ignoreWordOrder: true,
      }),
    ).toEqual({ status: "invalid", errorCode: "postExposureTechnicalFailure" });
    expect(phraseIdentificationResponse.correct).toEqual([]);
  });

  it.each([
    ["cat dog", [1, 1, 0]],
    ["cat don't know", [1, 0, 0]],
    ["don't know", [0, 0, 0]],
    ["", [0, 0, 0]],
  ])(
    "registers %s as a valid response in the existing QUEST input",
    (text, expected) => {
      rsvpSpeechRuntime.result = result(text);
      expect(
        registerRsvpSpeechResult({
          targetWords: ["cat", "dog", "fish"],
          languageCode: "en",
          ignoreWordOrder: true,
        }).status,
      ).toBe("registered");
      expect(phraseIdentificationResponse.correct).toEqual(expected);
    },
  );
  it("populates the existing response registers once", () => {
    rsvpSpeechRuntime.result = result("cat dog fish");

    const registered = registerRsvpSpeechResult({
      targetWords: ["cat", "dog", "fish"],
      languageCode: "en",
      ignoreWordOrder: false,
    });

    expect(registered.status).toBe("registered");
    expect(phraseIdentificationResponse.current).toEqual([
      "cat",
      "dog",
      "fish",
    ]);
    expect(phraseIdentificationResponse.correct).toEqual([1, 1, 1]);
    expect(phraseIdentificationResponse.targetWord).toEqual([
      "cat",
      "dog",
      "fish",
    ]);

    const second = registerRsvpSpeechResult({
      targetWords: ["cat", "dog", "fish"],
      languageCode: "en",
      ignoreWordOrder: false,
      speechResult: result("wrong words"),
    });
    expect(second.status).toBe("registered");
    expect(phraseIdentificationResponse.correct).toEqual([1, 1, 1]);
  });

  it("registers a successfully committed empty answer as omissions", () => {
    rsvpSpeechRuntime.result = result("");

    const registration = registerRsvpSpeechResult({
      targetWords: ["cat", "dog", "fish"],
      languageCode: "en",
      ignoreWordOrder: false,
    });

    expect(registration.status).toBe("registered");
    expect(phraseIdentificationResponse.current).toEqual(["", "", ""]);
    expect(phraseIdentificationResponse.correct).toEqual([0, 0, 0]);
    expect(rsvpSpeechRuntime.responseRegistrationStatus).toBe("registered");
  });

  it("scores the answer before a finish command through the same registers", () => {
    rsvpSpeechRuntime.result = result("cat dog I don't know");
    registerRsvpSpeechResult({
      targetWords: ["cat", "dog", "fish"],
      languageCode: "en",
      ignoreWordOrder: true,
    });
    expect(phraseIdentificationResponse.correct).toEqual([1, 1, 0]);
    expect(phraseIdentificationResponse.targetWord).toEqual([
      "cat",
      "dog",
      "fish",
    ]);
  });

  it("preserves a preceding answer and does not score a word in the finish command", () => {
    rsvpSpeechRuntime.result = result("cat I. End trial.");
    const registered = registerRsvpSpeechResult({
      targetWords: ["cat", "I", "trial"],
      languageCode: "en",
      ignoreWordOrder: false,
      finishPhrase: "End trial",
    });

    expect(registered.status).toBe("registered");
    expect(phraseIdentificationResponse.correct).toEqual([1, 1, 0]);
  });

  it("waits while the provider result is still pending", () => {
    rsvpSpeechRuntime.status = "finalizing";

    expect(
      registerRsvpSpeechResult({
        targetWords: ["cat"],
        languageCode: "en",
        ignoreWordOrder: false,
      }),
    ).toEqual({ status: "waiting" });
  });

  it("derives word-order scoring from the condition parameter", () => {
    rsvpSpeechRuntime.result = result("dog cat fish");
    const registered = registerRsvpSpeechResult({
      targetWords: ["cat", "dog", "fish"],
      languageCode: "en",
      ignoreWordOrder: true,
    });

    expect(registered.status).toBe("registered");
    expect(phraseIdentificationResponse.correct).toEqual([1, 1, 1]);
  });

  it("keeps position errors when the condition requires strict order", () => {
    rsvpSpeechRuntime.result = result("dog cat fish");
    const registered = registerRsvpSpeechResult({
      targetWords: ["cat", "dog", "fish"],
      languageCode: "en",
      ignoreWordOrder: false,
    });

    expect(registered.status).toBe("registered");
    expect(phraseIdentificationResponse.correct).toEqual([0, 0, 1]);
  });

  it("turns an invalid order setting into a technical-invalid response", () => {
    rsvpSpeechRuntime.result = result("cat dog fish");
    const registration = registerRsvpSpeechResult({
      targetWords: ["cat", "dog", "fish"],
      languageCode: "en",
      ignoreWordOrder: "TRUE",
    });

    expect(registration.status).toBe("invalid");
    expect(registration.errorCode).toBe("scoringError");
    expect(phraseIdentificationResponse.correct).toEqual([]);
  });
});
