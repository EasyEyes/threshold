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
import {
  WAV_HEADER_BYTES,
  wavHeader,
} from "../components/readingSpeech/readingSpeechWav";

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

const relayLimit = 30 * 1024 * 1024;
function makeLongPage() {
  const samples = 48000 * 340;
  const pcm = new Uint8Array(samples * 2).fill(1);
  // Quietest 40 ms are centered at 170.2 s, not the midpoint.
  pcm.fill(0, 170180 * 96, 170220 * 96);
  pcm[pcm.length - 1] = 123;
  return {
    status: "captured" as const,
    sampleRate: 48000,
    samples,
    wav: new Blob([wavHeader(48000, samples), pcm], {
      type: "audio/wav",
    }),
  };
}
const longPage = makeLongPage();

test.each([
  [relayLimit, 1],
  [relayLimit + 2, 2],
])("Gemini sends a %i-byte WAV in %i request(s)", async (bytes, requests) => {
  const samples = (bytes - WAV_HEADER_BYTES) / 2;
  const wav = new Blob(
    [wavHeader(48000, samples), longPage.wav.slice(WAV_HEADER_BYTES, bytes)],
    { type: "audio/wav" },
  );
  const provider = mock(
    gemini([geminiPart("1s", "2s")]),
    "gemini-transcribe-1",
  );
  const result = await run(provider, { ...longPage, samples, wav });
  expect(result.status).toBe("success");
  expect(provider.transcribe).toHaveBeenCalledTimes(requests);
  if (requests === 1)
    expect(jest.mocked(provider.transcribe).mock.calls[0][0]).toBe(wav);
});

test("large Gemini pages preserve every sample and the pause between parts", async () => {
  const recording = longPage;
  const parts: Buffer[] = [];
  const transcribe = jest.fn(async (wav: Blob) => {
    expect(wav.type).toBe("audio/wav");
    expect(wav.size).toBeLessThanOrEqual(relayLimit);
    const bytes = Buffer.from(await wav.arrayBuffer());
    expect(bytes.readUInt32LE(4)).toBe(wav.size - 8);
    expect(bytes.readUInt32LE(24)).toBe(48000);
    expect(bytes.readUInt32LE(40)).toBe(wav.size - 44);
    parts.push(bytes.subarray(44));
    return parts.length === 1
      ? gemini([geminiPart("1s", "168s")])
      : gemini([geminiPart("2s", "168.8s")]);
  });
  const result = await estimateReadingSpeech(
    { ...page, readingPageWords: 200, pageDurationSec: 340 },
    recording,
    { model: "gemini-transcribe-1", transcribe },
    new AbortController().signal,
  );
  expect(parts).toHaveLength(2);
  const original = Buffer.from(await recording.wav.arrayBuffer()).subarray(44);
  expect(Buffer.concat(parts).equals(original)).toBe(true);
  expect(result).toMatchObject({
    status: "success",
    words: [
      { startSec: 1, endSec: 168 },
      { startSec: 172.2, endSec: 339 },
    ],
    speechDurationSec: 338,
    speechWpm: (200 * 60) / 338,
  });
});

test("the relay limit does not split a direct ElevenLabs upload", async () => {
  const recording = longPage;
  const provider = mock({ words: [scribeWord(1, 99)] });
  expect(await run(provider, recording)).toMatchObject({ status: "success" });
  expect(provider.transcribe).toHaveBeenCalledTimes(1);
  expect(provider.transcribe).toHaveBeenCalledWith(
    recording.wav,
    expect.anything(),
  );
});

test.each(["noWords", "invalidTiming", "providerFailed"])(
  "never estimate from an incomplete large page: %s in the second part",
  async (status) => {
    const transcribe = jest
      .fn()
      .mockResolvedValueOnce(gemini([geminiPart("1s", "2s")]));
    if (status === "providerFailed")
      transcribe.mockRejectedValueOnce(new Error());
    else
      transcribe.mockResolvedValueOnce(
        gemini([
          status === "noWords"
            ? { audioTranscription: { words: [] } }
            : geminiPart("1s", "missing"),
        ]),
      );
    expect(
      await run({ model: "gemini-transcribe-1", transcribe }, longPage),
    ).toEqual({ status, speechWpm: null });
  },
);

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
    status: "success",
    firstStartSec: 1,
    lastEndSec: 11,
    afterSpeechSec: 1,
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
    status: "success",
    firstStartSec: 0,
    lastEndSec: 10,
    speechWpm: 60,
  });
});

test.each([
  mock({ words: [scribeWord(1, 2), scribeWord(1.9, 3)] }),
  mock({ words: [scribeWord(1, 2.95), scribeWord(1.2, 3)] }),
  mock({
    words: [
      scribeWord(1, 2),
      { type: "word", text: "middle" },
      scribeWord(2, 3),
    ],
  }),
  mock(
    gemini([
      geminiPart("1s", "2s"),
      geminiPart("1s", "?"),
      geminiPart("2s", "3s"),
    ]),
    "gemini-transcribe-1",
  ),
])(
  "only the outside word boundaries determine page speed %#",
  async (provider) => {
    const result = await run(provider);
    expect(result).toMatchObject({
      status: "success",
      firstStartSec: 1,
      lastEndSec: 3,
      speechWpm: 300,
    });
  },
);

test("keeps a final offset past the last Gemini part without trimming it", async () => {
  const transcribe = jest
    .fn()
    .mockResolvedValueOnce(gemini([geminiPart("1s", "2s")]))
    .mockResolvedValueOnce(gemini([geminiPart("1s", "170s")]));
  const result = await run(
    { model: "gemini-transcribe-1", transcribe },
    longPage,
  );
  expect(result).toMatchObject({ status: "success", lastEndSec: 340.2 });
});

test.each([
  mock({ words: [scribeWord(1, 2), scribeWord(3, 12.001)] }),
  mock(
    gemini([geminiPart("1s", "2s"), geminiPart("3s", "12.001s")]),
    "gemini-transcribe-1",
  ),
])(
  "keeps the signed difference when the last word ends past the WAV %#",
  async (provider) => {
    const result = await run(provider);
    expect(result).toMatchObject({ status: "success", lastEndSec: 12.001 });
    if (result.status === "success") {
      expect(result.afterSpeechSec).toBeCloseTo(-0.001, 6);
      expect(result.speechWpm).toBeCloseTo(600 / 11.001, 6);
    }
  },
);

test("speech estimation does not depend on the display clock", async () => {
  const result = await estimateReadingSpeech(
    { ...page, pageDurationSec: 0 },
    audio,
    mock({ words: [scribeWord(1, 2), scribeWord(10, 11)] }),
    new AbortController().signal,
  );
  expect(result).toMatchObject({ status: "success", speechWpm: 60 });
});

test.each([
  mock({ words: [scribeWord(-1, 1)] }),
  mock({ words: [scribeWord(1, 1)] }),
  mock({ words: [scribeWord(3, 4), scribeWord(1, 2)] }),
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
  test("Gemini takes a new scoped ticket per page and sends it outside the URL", async () => {
    const uploadUrl = "https://relay.run.app/v1/gemini/reading";
    const issue = jest.fn(async () => ({ token: "test-ticket", uploadUrl }));
    const send = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () =>
        Response.json(gemini([geminiPart("1s", "11s")])),
      );
    const provider = geminiPageTranscriber(issue, "fa-IR");
    expect(await run(provider)).toMatchObject({ speechWpm: 60 });
    await run(provider);
    expect(issue).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith(
      uploadUrl,
      expect.objectContaining({
        body: audio.wav,
        headers: {
          "X-Speech-Ticket": "test-ticket",
          "Content-Language": "fa-IR",
        },
      }),
    );
  });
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
