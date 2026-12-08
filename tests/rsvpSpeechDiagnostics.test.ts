/** @jest-environment jsdom */
import {
  createRsvpSpeechDiagnosticTrial,
  setActiveRsvpSpeechDiagnosticTrial,
  summarizeRsvpSpeechQuestHandoff,
} from "../components/rsvpSpeech/rsvpSpeechDiagnostics";

it.each([
  { requested: true, trialCountAfter: 6, reset: false, accepted: [1, 0, 0] },
  { requested: true, trialCountAfter: 3, reset: false, accepted: null },
  { requested: true, trialCountAfter: 0, reset: true, accepted: null },
  { requested: false, trialCountAfter: 3, reset: false, accepted: null },
])("reports only observed QUEST updates: %j", ({ accepted, ...quest }) => {
  expect(
    summarizeRsvpSpeechQuestHandoff({
      ...quest,
      scoredVector: [1, 0, 0],
      trialCountBefore: 3,
      retry: false,
    }),
  ).toMatchObject({
    requested: quest.requested,
    reset: quest.reset,
    acceptedVector: accepted,
  });
});

it("exports selected timings and provider text as a separate JSON file", async () => {
  const browser = window as Window & {
    downloadRsvpSpeechDiagnostics?: () => void;
  };
  expect(browser.downloadRsvpSpeechDiagnostics).toBeUndefined();
  let now = 100;
  const trace = createRsvpSpeechDiagnosticTrial(
    {
      blockCondition: "2_1",
      trialNumber: 1,
      provider: "gemini-live",
      targetWords: ["cat", "dog", "fish"],
    },
    () => now,
  );
  setActiveRsvpSpeechDiagnosticTrial(trace);
  now = 400;
  trace.word("off", "fish");
  trace.mark("lastWordOffsetForResponseClock");
  trace.mark("finishRequested", 8400);
  trace.mark("captureDrained", 8410);
  trace.mark("providerFinalRequested", 8410);
  trace.record.finishReason = "silence";
  trace.record.quest = summarizeRsvpSpeechQuestHandoff({
    scoredVector: [1, 0, 0],
    trialCountBefore: 0,
    trialCountAfter: 3,
    requested: true,
    reset: false,
    retry: false,
  });
  trace.result({ text: "Cat.", completedAtMs: 11410, committedSegments: [] });
  let downloaded: Blob | undefined;
  Object.defineProperties(URL, {
    createObjectURL: {
      configurable: true,
      value: (blob: Blob) => {
        downloaded = blob;
        return "blob:diagnostics";
      },
    },
    revokeObjectURL: { configurable: true, value: jest.fn() },
  });
  const click = jest
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  try {
    browser.downloadRsvpSpeechDiagnostics?.();
    expect(click).toHaveBeenCalledTimes(1);
    expect(downloaded?.type).toBe("application/json");
    const body = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(downloaded!);
    });
    expect(JSON.parse(body).trials).toEqual([
      expect.objectContaining({
        finishReason: "silence",
        providerResult: { text: "Cat.", committedSegments: [] },
        intervalsMs: {
          lastDisplayOffsetToFinish: 8000,
          responseClockToFinish: 8000,
          finishToAudioDrain: 10,
          providerRequestToResult: 3000,
        },
        quest: {
          scoredVector: [1, 0, 0],
          acceptedVector: [1, 0, 0],
          updatedTargetCount: 3,
          requested: true,
          reset: false,
          retry: false,
        },
      }),
    ]);
  } finally {
    click.mockRestore();
    setActiveRsvpSpeechDiagnosticTrial();
  }
});
