import { float32ToPcm16 } from "../speech/audioCapture";
import type {
  MicrophoneSegmentStats,
  MicrophoneSession,
} from "../speech/microphone";
import type { PageAudio, RecordingMeasurements } from "./readingSpeechMetrics";
import { wavHeader } from "./readingSpeechWav";

type Segment = {
  id: number;
  chunks: ArrayBuffer[];
  samples: number;
  startMs: number;
  mutedAtMs?: number;
  mutedMs: number;
  failure?: "captureGap" | "captureLimit";
};

function measureRecording(
  page: Segment,
  stopMs: number,
  sampleRate: number,
  stats: MicrophoneSegmentStats | void,
): RecordingMeasurements {
  const interval = (stopMs - page.startMs) / 1000;
  const duration = page.samples / sampleRate;
  const difference = interval - duration;
  // These observations can describe the same interruption. Never sum them
  // or use them to stretch the recording or adjust a provider timestamp.
  return {
    recordingStartMs: page.startMs,
    recordingStopMs: stopMs,
    recordingIntervalSec: interval,
    recordingSec: duration,
    recordingDifferenceSec: difference,
    recordingDifferencePercent:
      interval > 0 ? (100 * difference) / interval : null,
    sampleRate,
    recordedSamples: page.samples,
    sampleCountDifference:
      stats?.inputSamples == null ? null : stats.inputSamples - page.samples,
    missingInputSamples: stats?.missingSamples ?? null,
    contextInterruptedSec: stats?.contextInterruptedSec ?? null,
    trackMutedSec:
      (page.mutedMs +
        (page.mutedAtMs === undefined ? 0 : stopMs - page.mutedAtMs)) /
      1000,
  };
}

// Only the currently displayed page accepts new input. A completed page may
// still receive its own tagged worklet tail until its drain is acknowledged.
export async function preparePageCapture(
  session: MicrophoneSession,
  maxPcmBytes: number,
  onLevel?: (peak: number) => void,
  reuseSource = false,
  onAvailabilityChange?: (available: boolean) => void,
) {
  const { sampleRate } = session;
  if (
    !Number.isSafeInteger(maxPcmBytes) ||
    maxPcmBytes <= 0 ||
    maxPcmBytes > 0xffffffff - 36 ||
    !Number.isSafeInteger(sampleRate) ||
    sampleRate <= 0
  )
    throw new RangeError("Invalid capture configuration.");

  let nextId = 0;
  let active: Segment | undefined;
  let disposed = false;
  const segments = new Map<number, Segment>();

  function invalidate(page: Segment, status: "captureGap" | "captureLimit") {
    if (page.failure) return;
    page.failure = status;
    page.chunks.length = 0;
    if (active === page) {
      source.stop();
      onAvailabilityChange?.(false);
    }
  }

  const source = await session.subscribeToAudioFrames((frame) => {
    const page = reuseSource
      ? segments.get(frame.segmentId ?? -1)
      : segments.get(1);
    if (!page || page.failure) return;
    if (frame.sampleRate !== sampleRate) return invalidate(page, "captureGap");
    if ((page.samples + frame.samples.length) * 2 > maxPcmBytes)
      return invalidate(page, "captureLimit");
    let peak = 0;
    for (const sample of frame.samples) {
      if (!Number.isFinite(sample)) return invalidate(page, "captureGap");
      if (onLevel) peak = Math.max(peak, Math.abs(sample));
    }
    const pcm = float32ToPcm16(frame.samples);
    const bytes = new DataView(new ArrayBuffer(pcm.byteLength));
    for (let i = 0; i < pcm.length; i++) bytes.setInt16(i * 2, pcm[i], true);
    page.chunks.push(bytes.buffer);
    page.samples += pcm.length;
    onLevel?.(peak);
  });
  if (reuseSource && (!source.stopAndDrain || !source.startSegment)) {
    source.close();
    throw new Error("Microphone cannot isolate page audio.");
  }
  const unsubscribe = session.subscribeToHealth(({ state }) => {
    if (!active || active.failure) return;
    if (state === "ended" || state === "closed")
      return invalidate(active, "captureGap");
    if (state !== "ready") {
      active.mutedAtMs ??= performance.now();
      onAvailabilityChange?.(false);
    } else if (active.mutedAtMs !== undefined) {
      active.mutedMs += performance.now() - active.mutedAtMs;
      active.mutedAtMs = undefined;
      onAvailabilityChange?.(true);
    }
  });

  function discard() {
    if (!active) return;
    const page = active;
    active = undefined;
    segments.delete(page.id);
    if (!page.failure) source.stop();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    active = undefined;
    for (const page of segments.values()) invalidate(page, "captureGap");
    segments.clear();
    unsubscribe();
    source.close();
  }
  return {
    start() {
      if (active || disposed || (!reuseSource && nextId))
        throw new Error("Capture already used.");
      if (session.getHealth().state !== "ready")
        throw new Error("Microphone unavailable.");
      const page: Segment = {
        id: ++nextId,
        chunks: [],
        samples: 0,
        mutedMs: 0,
        startMs: performance.now(),
      };
      if (reuseSource) source.startSegment!(page.id);
      else source.start();
      active = page;
      segments.set(page.id, page);
    },
    discard,
    cancel: dispose,
    async finish(): Promise<PageAudio> {
      const page = active;
      if (!page) return { status: "captureGap" };
      active = undefined;
      try {
        if (page.failure) return { status: page.failure };
        if (!source.stopAndDrain) return { status: "captureGap" };
        // Freeze the command interval before waiting for this segment's tail.
        const stopMs = performance.now();
        const stats = await source.stopAndDrain();
        if (page.failure) return { status: page.failure };
        const recording = measureRecording(page, stopMs, sampleRate, stats);
        if (!page.samples) return { status: "captureGap", recording };
        const wav = new Blob(
          [wavHeader(sampleRate, page.samples), ...page.chunks],
          {
            type: "audio/wav",
          },
        );
        return {
          status: "captured",
          wav,
          sampleRate,
          samples: page.samples,
          recording,
        };
      } catch {
        return { status: "captureGap" };
      } finally {
        // A timeout retires the ID, even if its last frame arrives much later.
        segments.delete(page.id);
        if (!reuseSource) dispose();
      }
    },
  };
}
