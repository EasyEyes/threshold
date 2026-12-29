import { ReadingSpeechQueue } from "../components/readingSpeech/readingSpeechQueue";
import { PageRateLimitError } from "../components/speech/batch/retry";
import { TranscriberError } from "../components/speech/transcriber";
import {
  geminiPageTranscriber,
  scribePageTranscriber,
} from "../components/speech/batch/transcribers";
import {
  WAV_HEADER_BYTES,
  wavHeader,
} from "../components/readingSpeech/readingSpeechWav";

const timing = { pageId: "2_1:0", readingPageWords: 10, pageDurationSec: 8 };
const audio = Promise.resolve({
  status: "captured" as const,
  wav: new Blob(["1234"]),
  sampleRate: 48000,
  samples: 96000,
});
const ok = { words: [{ type: "word", text: "test", start: 0, end: 1 }] };
const provider = () => ({
  model: "scribe_v3" as const,
  transcribe: jest.fn().mockResolvedValue(ok),
});

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("one deadline for pending tails, active and queued pages; no late submissions", async () => {
  const queue = new ReadingSpeechQueue();
  const client = provider();
  client.transcribe.mockImplementation(() => new Promise(() => {}));
  expect(queue.flush()).toBeUndefined();
  const results = [0, 1, 2].map((i) =>
    queue.enqueue({ ...timing, pageId: String(i) }, audio, client),
  );
  results.push(queue.enqueue(timing, new Promise(() => {}), client));
  const deadline = queue.flush();
  await jest.advanceTimersByTimeAsync(9999);
  expect(queue.size).toBe(4);
  expect(queue.flush()).toBe(deadline);
  await jest.advanceTimersByTimeAsync(1);
  await deadline;
  expect(queue.size).toBe(0);
  expect(client.transcribe).toHaveBeenCalledTimes(2);
  for (const [, signal] of client.transcribe.mock.calls)
    expect(signal.aborted).toBe(true);
  for (const result of await Promise.all(results))
    expect(result.status).toBe("cancelled");
});

test("byte budget is shared, reports overflow, and is reclaimed", async () => {
  const queue = new ReadingSpeechQueue(4);
  const client = provider();
  const first = queue.enqueue(timing, audio, client);
  const second = queue.enqueue(timing, audio, client);
  expect((await second).status).toBe("queueFull");
  expect((await first).status).toBe("success");
  expect((await queue.enqueue(timing, audio, client)).status).toBe("success");
  expect(client.transcribe).toHaveBeenCalledTimes(2);
});

const MiB = 1024 * 1024;
function recording(bytes: number) {
  const samples = (bytes - WAV_HEADER_BYTES) / 2;
  const wav = new Blob(
    [wavHeader(48000, samples), new Uint8Array(2 * samples)],
    { type: "audio/wav" },
  );
  return { status: "captured" as const, wav, samples, sampleRate: 48000 };
}

test.each([
  ["gemini-transcribe-1", MiB, 50000],
  ["gemini-transcribe-1", MiB + 2, 55000],
  ["gemini-transcribe-1", 30 * MiB, 195000],
  ["scribe_v3", MiB + 2, 55000],
  ["scribe_v3", 31 * MiB, 200000],
] as const)(
  "%s: %i WAV bytes time out at %i ms",
  async (model, bytes, timeoutMs) => {
    const queue = new ReadingSpeechQueue();
    const transcribe = jest
      .fn()
      .mockImplementation(() => new Promise(() => {}));
    const result = queue.enqueue(timing, Promise.resolve(recording(bytes)), {
      model,
      transcribe,
    });
    await jest.advanceTimersByTimeAsync(timeoutMs - 1);
    const signal = transcribe.mock.calls[0][1];
    expect(signal.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
    expect((await result).status).toBe("providerFailed");
    expect(transcribe).toHaveBeenCalledTimes(1);
  },
);

test("a slow ElevenLabs upload finishes once without splitting or renewing the token", async () => {
  const queue = new ReadingSpeechQueue();
  const token = jest.fn().mockResolvedValue("ticket");
  const post = jest.spyOn(globalThis, "fetch").mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60000));
    return Response.json(ok);
  });
  const result = queue.enqueue(
    timing,
    Promise.resolve(recording(32 * MiB)),
    scribePageTranscriber(token, "en"),
  );
  await jest.advanceTimersByTimeAsync(60000);
  expect((await result).status).toBe("success");
  expect(token).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledTimes(1);
  const body = post.mock.calls[0][1]?.body as FormData;
  expect((body.get("file") as Blob).size).toBe(32 * MiB);
});

test("429 respects Retry-After and requests a fresh ticket for the same recording", async () => {
  const queue = new ReadingSpeechQueue();
  const issue = jest.fn().mockResolvedValue({
    token: "ticket",
    uploadUrl: "https://relay.example/reading",
  });
  const post = jest
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "Retry-After": "60" } }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  const result = queue.enqueue(
    timing,
    audio,
    geminiPageTranscriber(issue, "fa-IR"),
  );
  await jest.advanceTimersByTimeAsync(59999);
  expect(issue).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(1);
  expect(issue).toHaveBeenCalledTimes(2);
  expect(post.mock.calls[0][1]?.body).toBe(post.mock.calls[1][1]?.body);
  expect((await result).status).toBe("providerFailed");
});
test("each part has its own deadline and only the throttled part is retried", async () => {
  const samples = 48000 * 330;
  const queue = new ReadingSpeechQueue();
  const parts: Blob[] = [];
  let started!: () => void;
  const firstUpload = new Promise<void>((resolve) => {
    started = resolve;
  });
  const transcribe = async (part: Blob) => {
    parts.push(part);
    if (parts.length === 1) started();
    // Each half is just over 15 MiB and gets its own 125 s budget.
    await new Promise((resolve) => setTimeout(resolve, 124000));
    if (parts.length === 2)
      throw new PageRateLimitError(new Response(null, { status: 429 }));
    return {
      candidates: [
        {
          finishReason: "STOP",
          content: {
            parts: [
              {
                audioTranscription: {
                  words: [{ word: "one", startOffset: "1s", endOffset: "2s" }],
                },
              },
            ],
          },
        },
      ],
    };
  };
  const result = queue.enqueue(
    timing,
    Promise.resolve(recording(WAV_HEADER_BYTES + 2 * samples)),
    { model: "gemini-transcribe-1", transcribe },
  );
  await firstUpload;
  await jest.advanceTimersByTimeAsync(373000);
  expect(parts).toHaveLength(3);
  expect(parts[0]).not.toBe(parts[1]);
  expect(parts[1]).toBe(parts[2]);
  expect(await result).toMatchObject({
    status: "success",
    speechDurationSec: 166,
  });
});

test("transient credentials get two backoffs; ambiguous upload failures are not retried", async () => {
  const queue = new ReadingSpeechQueue();
  const client = provider();
  client.transcribe.mockRejectedValue(
    new TranscriberError("credentialFailure", "busy", { retryable: true }),
  );
  const result = queue.enqueue(timing, audio, client);
  await jest.advanceTimersByTimeAsync(1499);
  expect(client.transcribe).toHaveBeenCalledTimes(2);
  await jest.advanceTimersByTimeAsync(1);
  expect((await result).status).toBe("providerFailed");
  expect(client.transcribe).toHaveBeenCalledTimes(3);
  client.transcribe.mockRejectedValue(new TypeError("fetch failed"));
  expect((await queue.enqueue(timing, audio, client)).status).toBe(
    "providerFailed",
  );
  expect(client.transcribe).toHaveBeenCalledTimes(4);
});
test("cancelling during backoff cannot start another upload", async () => {
  const queue = new ReadingSpeechQueue();
  const client = provider();
  client.transcribe.mockRejectedValue(
    new PageRateLimitError(new Response(null, { status: 429 })),
  );
  const result = queue.enqueue(timing, audio, client);
  await jest.advanceTimersByTimeAsync(100);
  queue.cancel();
  await jest.advanceTimersByTimeAsync(35000);
  expect((await result).status).toBe("cancelled");
  expect(client.transcribe).toHaveBeenCalledTimes(1);
});
test("a timed-out ElevenLabs upload releases its slot for the next page", async () => {
  const queue = new ReadingSpeechQueue();
  const client = provider();
  client.transcribe
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockImplementationOnce(() => new Promise(() => {}));
  const results = [0, 1, 2].map((i) =>
    queue.enqueue({ ...timing, pageId: String(i) }, audio, client),
  );
  await jest.advanceTimersByTimeAsync(49999);
  expect(client.transcribe).toHaveBeenCalledTimes(2);
  expect(client.transcribe.mock.calls[0][1].aborted).toBe(false);
  await jest.advanceTimersByTimeAsync(1);
  expect((await Promise.all(results)).map((r) => r.status)).toEqual([
    "providerFailed",
    "providerFailed",
    "success",
  ]);
  expect(queue.size).toBe(0);
  expect(client.transcribe.mock.calls[0][1].aborted).toBe(true);
});
