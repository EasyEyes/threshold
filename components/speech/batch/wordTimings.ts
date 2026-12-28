// Times are relative to the beginning of the uploaded page, never receipt time.
export interface TimedWord {
  readonly text: string;
  readonly startSec: number | null;
  readonly endSec: number | null;
}

export type PageModel = "scribe_v3" | "gemini-transcribe-1";

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Missing transcription data.");
  return value as Record<string, unknown>;
}

function word(text: unknown, start: unknown, end: unknown): TimedWord {
  if (typeof text !== "string" || !text.trim())
    throw new Error("Missing word.");
  // Keep the original word order. An untimed word must not shift a page edge.
  return {
    text,
    startSec:
      typeof start === "number" && Number.isFinite(start) ? start : null,
    endSec: typeof end === "number" && Number.isFinite(end) ? end : null,
  };
}

function duration(value: unknown) {
  // Google REST uses protobuf Duration, including for offsets of zero.
  if (typeof value !== "string" || !/^\d+(?:\.\d{1,9})?s$/.test(value))
    return null;
  return Number(value.slice(0, -1));
}

export function readPageWords(
  model: PageModel,
  response: unknown,
): TimedWord[] {
  const data = record(response);
  const words: TimedWord[] = [];
  if (model === "scribe_v3") {
    if (!Array.isArray(data.words)) throw new Error("Missing Scribe words.");
    for (const item of data.words) {
      const w = record(item);
      if (w.type === "spacing" || w.type === "audio_event") continue;
      if (w.type !== "word") throw new Error("Unexpected Scribe word type.");
      words.push(word(w.text, w.start, w.end));
    }
    if (
      !words.length &&
      typeof data.text === "string" &&
      data.text.trim() &&
      !data.words.length
    )
      throw new Error("Transcript without timings.");
    return words;
  }

  if (!Array.isArray(data.candidates) || data.candidates.length !== 1)
    throw new Error("Expected one final candidate.");
  const candidate = record(data.candidates[0]);
  const parts = record(candidate.content).parts;
  if (candidate.finishReason !== "STOP" || !Array.isArray(parts))
    throw new Error("Incomplete transcription.");
  let hasTimings = false;
  let hasText = false;
  for (const item of parts) {
    const part = record(item);
    if (typeof part.text === "string" && part.text.trim()) hasText = true;
    if (part.audioTranscription === undefined) continue;
    const entries = record(part.audioTranscription).words;
    if (!Array.isArray(entries)) throw new Error("Missing Gemini words.");
    hasTimings = true;
    for (const entry of entries) {
      const w = record(entry);
      words.push(word(w.word, duration(w.startOffset), duration(w.endOffset)));
    }
  }
  if (!hasTimings || (hasText && !words.length))
    throw new Error("Transcript without timings.");
  return words;
}
