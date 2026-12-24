import {
  estimateReadingSpeech,
  pageWpm,
  type PageAudio,
} from "../components/readingSpeech/readingSpeechMetrics";
import {
  geminiPageTranscriber,
  scribePageTranscriber,
  type PageTranscriber,
} from "../components/speech/batch/transcribers";

const page = {
  pageId: "block1-page1",
  readingPageWords: 10,
  pageDurationSec: 12,
};
const audio = {
  status: "captured",
  wav: new Blob(["test"], { type: "audio/wav" }),
  samples: 576000,
  sampleRate: 48000,
} as const;
const scribeWord = (start: number, end: number) => ({
  type: "word",
  text: "fox",
  start,
  end,
});
const geminiPart = (startOffset: string, endOffset: string) => ({
  audioTranscription: { words: [{ word: "fox", startOffset, endOffset }] },
});
const gemini = (parts: unknown[], finishReason = "STOP") => ({
  candidates: [{ finishReason, content: { parts } }],
});
const mock = (
  answer: unknown,
  model: PageTranscriber["model"] = "scribe_v3",
): PageTranscriber => ({ model, transcribe: jest.fn(async () => answer) });
const run = (provider: PageTranscriber, clip: PageAudio = audio) =>
  estimateReadingSpeech(page, clip, provider, new AbortController().signal);

test("the page numerator, interior silence and final word times survive late delivery", async () => {
  expect(pageWpm(page)).toBe(50);
  let deliver!: (value: unknown) => void;
  const waiting = new Promise((resolve) => {
    deliver = resolve;
  });
  const result = run({ model: "scribe_v3", transcribe: () => waiting });
  deliver({
    words: [
      { type: "audio_event", start: 0, end: 0.9 },
      scribeWord(1, 2),
      { type: "spacing" },
      scribeWord(10, 11),
      { type: "audio_event", end: 12 },
    ],
  });
  expect(await result).toMatchObject({
    status: "estimated",
    firstStartSec: 1,
    lastEndSec: 11,
    speechDurationSec: 10,
    speechWpm: 60,
  });
});

test("Gemini combines finalized parts in order; offset zero is valid", async () => {
  const result = await run(
    mock(
      gemini([geminiPart("0s", "0.250s"), geminiPart("9.950s", "10s")]),
      "gemini-transcribe-1",
    ),
  );
  expect(result).toMatchObject({
    status: "estimated",
    firstStartSec: 0,
    lastEndSec: 10,
    speechWpm: 60,
  });
});

test.each([
  mock({ words: [scribeWord(-1, 1)] }),
  mock({ words: [scribeWord(1, 1)] }),
  mock({ words: [scribeWord(3, 4), scribeWord(1, 2)] }),
  mock({ words: [scribeWord(1, 2), scribeWord(1.9, 3)] }),
  mock({ words: [scribeWord(1, 2), scribeWord(3, 12.001)] }),
  mock({ words: [scribeWord(NaN, 1)] }),
  mock({ words: [{ type: "word", text: "first" }, scribeWord(2, 3)] }),
  mock({ text: "missing timestamps", words: [] }),
  mock(gemini([geminiPart("0s", "1s")], "MAX_TOKENS"), "gemini-transcribe-1"),
  mock(
    gemini([geminiPart("1s", "2s"), geminiPart("2s", "3ms")]),
    "gemini-transcribe-1",
  ),
  mock(gemini([{ text: "untimed" }]), "gemini-transcribe-1"),
])("invalid or partial page %#: no replacement time", async (provider) => {
  expect(await run(provider)).toEqual({
    status: "invalidTiming",
    speechWpm: null,
  });
});

test("no words, unavailable audio and provider errors are distinct", async () => {
  const provider = mock({ words: [] });
  for (const status of ["captureGap", "captureLimit"] as const) {
    expect(await run(provider, { status })).toEqual({
      status,
      speechWpm: null,
    });
  }
  expect(
    await estimateReadingSpeech(
      { ...page, readingPageWords: 0 },
      audio,
      provider,
      new AbortController().signal,
    ),
  ).toEqual({ status: "invalidPage", speechWpm: null });
  expect(provider.transcribe).not.toHaveBeenCalled();
  expect(await run(provider)).toEqual({ status: "noWords", speechWpm: null });
  expect(await run(mock({ words: [{ type: "audio_event" }] }))).toEqual({
    status: "noWords",
    speechWpm: null,
  });
  expect(
    await run({
      model: "scribe_v3",
      transcribe: jest.fn().mockRejectedValue(new Error()),
    }),
  ).toEqual({ status: "providerFailed", speechWpm: null });
  expect(pageWpm(page)).toBe(50);
});

test("a late success after cancellation cannot publish a speed", async () => {
  const controller = new AbortController();
  const result = estimateReadingSpeech(
    page,
    audio,
    mock({ words: [scribeWord(1, 11)] }),
    controller.signal,
  );
  controller.abort();
  expect(await result).toEqual({ status: "cancelled", speechWpm: null });
});

describe("file transports", () => {
  afterEach(() => jest.restoreAllMocks());
  test("Scribe obtains a fresh batch token and sends a file without targets", async () => {
    const fetchMock = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () =>
        Response.json({ words: [scribeWord(1, 11)] }),
      );
    const issue = jest.fn(async () => "fake-batch-token");
    const provider = scribePageTranscriber(issue, "en");
    expect(await run(provider)).toMatchObject({ speechWpm: 60 });
    await run(provider);
    expect(issue).toHaveBeenCalledTimes(2);
    const [url, opts] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://api.elevenlabs.io/v1/speech-to-text?token=fake-batch-token",
    );
    const form = opts!.body as FormData;
    expect(form.get("model_id")).toBe("scribe_v3");
    expect(form.get("timestamps_granularity")).toBe("word");
    expect(form.get("language_code")).toBe("en");
    expect(form.has("keyterms")).toBe(false);
    expect((form.get("file") as Blob).type).toBe("audio/wav");
  });
  test("Gemini sends only WAV to the relay, and rejects failed requests", async () => {
    const fetchMock = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 503 }));
    expect(await run(geminiPageTranscriber("/gemini"))).toEqual({
      status: "providerFailed",
      speechWpm: null,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/gemini",
      expect.objectContaining({ body: audio.wav, method: "POST" }),
    );
  });
});
