import type { PageTranscriber } from "../speech/batch/transcribers";
import { withPageRetries } from "../speech/batch/retry";
import { READING_AUDIO_BYTES } from "./readingSpeechWav";
import {
  estimateReadingSpeech,
  type PageAudio,
  type PageTiming,
  type RecordingMeasurements,
  type ReadingSpeechResult,
} from "./readingSpeechMetrics";

type Job = {
  size: number;
  release?: (abort: boolean) => void;
  finish: (result: ReadingSpeechResult, abort?: boolean) => void;
};

const cancelled = { status: "cancelled", speechWpm: null } as const;

// Budget each actual request: a Gemini part or the full ElevenLabs WAV.
// Allow 15 s beyond the upload and transcription budget for credentials and transit.
function uploadTimeoutMs(wavBytes: number) {
  const mib = Math.ceil(wavBytes / (1024 * 1024));
  return 30000 + 5000 * mib + 15000;
}

// A page enters pending before its worklet tail arrives. Ready WAVs then
// take upload slots in FIFO order, independent of the current block.
export class ReadingSpeechQueue {
  private pending = new Set<Job>();
  private ready: Array<() => void> = [];
  private active = 0;
  private bytes = 0;
  private onIdle?: () => void;
  private closing?: Promise<void>;

  constructor(private readonly maxBytes = READING_AUDIO_BYTES) {}

  get size() {
    return this.pending.size;
  }

  enqueue(
    page: PageTiming,
    audio: Promise<PageAudio>,
    provider: PageTranscriber,
  ) {
    return new Promise<
      ReadingSpeechResult & { recording?: RecordingMeasurements }
    >((resolve) => {
      // Keep measurements available even if transcription fails. Do not retain the WAV.
      let recording: RecordingMeasurements | undefined;
      const job: Job = {
        size: 0,
        finish: (result, abort = false) => {
          if (!this.pending.delete(job)) return;
          this.bytes -= job.size;
          job.release?.(abort);
          resolve(recording ? { ...result, recording } : result);
          if (!this.size) this.onIdle?.();
        },
      };
      this.pending.add(job);
      void audio.then(
        (data) => {
          if (!this.pending.has(job)) return;
          recording = data.recording;
          if (data.status !== "captured") {
            job.finish({ status: data.status, speechWpm: null });
            return;
          }
          if (this.bytes + data.wav.size > this.maxBytes) {
            job.finish({ status: "queueFull", speechWpm: null });
            return;
          }
          job.size = data.wav.size;
          this.bytes += job.size;
          this.ready.push(() => this.upload(job, page, data, provider));
          this.pump();
        },
        () => job.finish({ status: "captureGap", speechWpm: null }),
      );
    });
  }

  private pump() {
    while (this.active < 2 && this.ready.length) this.ready.shift()!();
  }

  private upload(
    job: Job,
    page: PageTiming,
    audio: PageAudio,
    provider: PageTranscriber,
  ) {
    this.active++;
    const controller = new AbortController();
    // Waiting for a slot must not consume this page's request timeout.
    let timeout: ReturnType<typeof setTimeout>;
    const armTimeout = (delayMs: number, wavBytes: number) => {
      const limitMs = uploadTimeoutMs(wavBytes);
      if (delayMs > 2147483647 - limitMs)
        throw new RangeError("Invalid retry delay");
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        job.finish({ status: "providerFailed", speechWpm: null }, true);
      }, delayMs + limitMs);
    };
    armTimeout(0, job.size);
    job.release = (abort) => {
      clearTimeout(timeout);
      if (abort) controller.abort();
      this.active--;
      this.pump();
    };
    void estimateReadingSpeech(
      page,
      audio,
      withPageRetries(provider, armTimeout),
      controller.signal,
    ).then(job.finish, () =>
      job.finish({ status: "providerFailed", speechWpm: null }),
    );
  }

  cancel() {
    this.ready.length = 0;
    for (const job of this.pending) job.finish(cancelled, true);
  }

  // A single deadline includes pending tails, waiting pages and retries.
  flush() {
    if (!this.size) return;
    if (!this.closing) {
      this.closing = new Promise<void>((resolve) => {
        const deadline = setTimeout(() => this.cancel(), 10000);
        this.onIdle = () => {
          clearTimeout(deadline);
          this.onIdle = undefined;
          this.closing = undefined;
          resolve();
        };
      });
    }
    return this.closing;
  }
}
