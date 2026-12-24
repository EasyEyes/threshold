import { readPageWords, type TimedWord } from "../speech/batch/wordTimings";
import type { PageTranscriber } from "../speech/batch/transcribers";

export interface PageTiming {
  readonly pageId: string;
  readonly readingPageWords: number;
  readonly pageDurationSec: number;
}

export type PageAudio =
  | { status: "captured"; wav: Blob; sampleRate: number; samples: number }
  | { status: "captureGap" | "captureLimit" };

export type ReadingSpeechResult =
  | {
      status:
        | "invalidPage"
        | "captureGap"
        | "captureLimit"
        | "noWords"
        | "invalidTiming"
        | "providerFailed"
        | "cancelled";
      speechWpm: null;
    }
  | {
      status: "estimated";
      firstStartSec: number;
      lastEndSec: number;
      speechDurationSec: number;
      speechWpm: number;
      words: TimedWord[];
    };

export function pageWpm({ readingPageWords, pageDurationSec }: PageTiming) {
  return Number.isSafeInteger(readingPageWords) &&
    readingPageWords > 0 &&
    Number.isFinite(pageDurationSec) &&
    pageDurationSec > 0
    ? (60 * readingPageWords) / pageDurationSec
    : null;
}

// A failed edge word invalidates the interval. Never shorten it by dropping
// words, sorting invalid offsets, or substituting the page or request clock.
export async function estimateReadingSpeech(
  page: PageTiming,
  audio: PageAudio,
  provider: PageTranscriber,
  signal: AbortSignal,
): Promise<ReadingSpeechResult> {
  const count = page.readingPageWords;
  if (pageWpm(page) === null) return { status: "invalidPage", speechWpm: null };
  if (audio.status !== "captured")
    return { status: audio.status, speechWpm: null };
  const seconds = audio.samples / audio.sampleRate;
  if (!Number.isFinite(seconds) || seconds <= 0)
    return { status: "captureGap", speechWpm: null };
  const cancelled = { status: "cancelled", speechWpm: null } as const;
  if (signal.aborted) return cancelled;
  let response: unknown;
  try {
    response = await provider.transcribe(audio.wav, signal);
  } catch {
    return signal.aborted
      ? cancelled
      : { status: "providerFailed", speechWpm: null };
  }
  if (signal.aborted) return cancelled;

  const invalid = { status: "invalidTiming", speechWpm: null } as const;
  let words: TimedWord[];
  try {
    words = readPageWords(provider.model, response);
  } catch {
    return invalid;
  }
  if (!words.length) return { status: "noWords", speechWpm: null };
  let lastEndSec = 0;
  for (const { startSec, endSec } of words) {
    if (startSec < lastEndSec || endSec <= startSec || endSec > seconds)
      return invalid;
    lastEndSec = endSec;
  }
  const firstStartSec = words[0].startSec;
  const speechDurationSec = lastEndSec - firstStartSec;
  const speechWpm = (60 * count) / speechDurationSec;
  if (!Number.isFinite(speechWpm)) return invalid;
  return {
    status: "estimated",
    firstStartSec,
    lastEndSec,
    speechDurationSec,
    speechWpm,
    words,
  };
}
