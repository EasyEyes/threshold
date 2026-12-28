import { ReadingSpeechQueue } from "../components/readingSpeech/readingSpeechQueue";
import { PageRateLimitError } from "../components/speech/batch/retry";
import { TranscriberError } from "../components/speech/transcriber";
import { geminiPageTranscriber } from "../components/speech/batch/transcribers";
import { wavHeader } from "../components/readingSpeech/readingSpeechWav";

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
  expect((await first).status).toBe("estimated");
  expect((await queue.enqueue(timing, audio, client)).status).toBe("estimated");
  expect(client.transcribe).toHaveBeenCalledTimes(2);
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
  const samples = 48000 * 90;
  const wav = new Blob([
    wavHeader(48000, samples),
    new Uint8Array(2 * samples),
  ]);
  const queue = new ReadingSpeechQueue();
  const parts: Blob[] = [];
  let started!: () => void;
  const firstUpload = new Promise<void>((resolve) => {
    started = resolve;
  });
  const transcribe = async (part: Blob) => {
    parts.push(part);
    if (parts.length === 1) started();
    await new Promise((resolve) => setTimeout(resolve, 22000));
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
    Promise.resolve({ status: "captured", wav, sampleRate: 48000, samples }),
    { model: "gemini-transcribe-1", transcribe },
  );
  await firstUpload;
  await jest.advanceTimersByTimeAsync(67000);
  expect(parts).toHaveLength(3);
  expect(parts[0]).not.toBe(parts[1]);
  expect(parts[1]).toBe(parts[2]);
  expect(await result).toMatchObject({
    status: "estimated",
    speechDurationSec: 46,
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
test("an unresponsive provider cannot hold an upload slot after its timeout", async () => {
  const queue = new ReadingSpeechQueue();
  const client = provider();
  client.transcribe
    .mockImplementationOnce(() => new Promise(() => {}))
    .mockImplementationOnce(() => new Promise(() => {}));
  const results = [0, 1, 2].map((i) =>
    queue.enqueue({ ...timing, pageId: String(i) }, audio, client),
  );
  await jest.advanceTimersByTimeAsync(35000);
  expect((await Promise.all(results)).map((r) => r.status)).toEqual([
    "providerFailed",
    "providerFailed",
    "estimated",
  ]);
  expect(queue.size).toBe(0);
  expect(client.transcribe.mock.calls[0][1].aborted).toBe(true);
});
