import { readPageWords, type TimedWord } from "../speech/batch/wordTimings";
import type { PageTranscriber } from "../speech/batch/transcribers";
import {
  GEMINI_WAV_BYTES,
  geminiWavParts,
  type PageRecording,
} from "./readingSpeechWav";

export interface PageTiming {
  readonly pageId: string;
  readonly readingPageWords: number;
  readonly pageDurationSec: number;
}

export interface RecordingMeasurements {
  readonly recordingStartMs: number;
  readonly recordingStopMs: number;
  readonly recordingIntervalSec: number;
  readonly recordingSec: number;
  /** Requested interval minus WAV duration; negative means a longer WAV. */
  readonly recordingDifferenceSec: number;
  readonly recordingDifferencePercent: number | null;
  readonly sampleRate: number;
  readonly recordedSamples: number;
  readonly sampleCountDifference: number | null;
  readonly missingInputSamples: number | null;
  readonly contextInterruptedSec: number | null;
  readonly trackMutedSec: number;
}

export type PageAudio = (
  | ({ status: "captured" } & PageRecording)
  | { status: "captureGap" | "captureLimit" }
) & { readonly recording?: RecordingMeasurements };

export type ReadingSpeechResult =
  | {
      status:
        | "invalidPage"
        | "captureGap"
        | "captureLimit"
        | "queueFull"
        | "noWords"
        | "invalidTiming"
        | "providerFailed"
        | "cancelled";
      speechWpm: null;
    }
  | {
      status: "success";
      firstStartSec: number;
      lastEndSec: number;
      afterSpeechSec: number;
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

// Only the first onset and final offset define the interval. Never shorten
// it by sorting or dropping words, or substitute the page or request clock.
export async function estimateReadingSpeech(
  page: PageTiming,
  audio: PageAudio,
  provider: PageTranscriber,
  signal: AbortSignal,
): Promise<ReadingSpeechResult> {
  const count = page.readingPageWords;
  if (!Number.isSafeInteger(count) || count <= 0)
    return { status: "invalidPage", speechWpm: null };
  if (audio.status !== "captured")
    return { status: audio.status, speechWpm: null };
  const seconds = audio.samples / audio.sampleRate;
  if (!Number.isFinite(seconds) || seconds <= 0)
    return { status: "captureGap", speechWpm: null };
  const cancelled = { status: "cancelled", speechWpm: null } as const;
  if (signal.aborted) return cancelled;
  let parts: PageRecording[] = [audio];
  try {
    if (
      provider.model === "gemini-transcribe-1" &&
      audio.wav.size > GEMINI_WAV_BYTES
    )
      parts = await geminiWavParts(audio);
  } catch {
    return { status: "captureGap", speechWpm: null };
  }

  const invalid = { status: "invalidTiming", speechWpm: null } as const;
  const words: TimedWord[] = [];
  let offsetSamples = 0;
  for (const part of parts) {
    if (signal.aborted) return cancelled;
    let response: unknown;
    try {
      response = await provider.transcribe(part.wav, signal);
    } catch {
      return signal.aborted
        ? cancelled
        : { status: "providerFailed", speechWpm: null };
    }
    if (signal.aborted) return cancelled;

    let local: TimedWord[];
    try {
      local = readPageWords(provider.model, response);
    } catch {
      return invalid;
    }
    if (!local.length) return { status: "noWords", speechWpm: null };
    // Anchor to the actual PCM boundary, not the preceding word's end.
    const offset = offsetSamples / audio.sampleRate;
    const first = local[0].startSec;
    const last = local[local.length - 1].endSec;
    const duration = part.samples / audio.sampleRate;
    if (part === parts[0] && (first === null || first < 0 || first >= duration))
      return invalid;
    // Keep the provider's final offset even if it rounds past the WAV end.
    if (part === parts[parts.length - 1] && (last === null || last <= 0))
      return invalid;
    for (const word of local) {
      const { startSec, endSec } = word;
      words.push({
        text: word.text,
        startSec: startSec === null ? null : offset + startSec,
        endSec: endSec === null ? null : offset + endSec,
      });
    }
    offsetSamples += part.samples;
  }
  const firstStartSec = words[0].startSec;
  const lastEndSec = words[words.length - 1].endSec;
  if (
    firstStartSec === null ||
    lastEndSec === null ||
    lastEndSec <= firstStartSec
  )
    return invalid;
  const speechDurationSec = lastEndSec - firstStartSec;
  const speechWpm = (60 * count) / speechDurationSec;
  if (!Number.isFinite(speechWpm)) return invalid;
  return {
    status: "success",
    firstStartSec,
    lastEndSec,
    afterSpeechSec: seconds - lastEndSec,
    speechDurationSec,
    speechWpm,
    words,
  };
}
