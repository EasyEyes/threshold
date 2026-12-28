import { calculateAudioSignalMetrics } from "./audioSignal";
import {
  MicrophoneError,
  openMicrophone,
  type MicrophoneSession,
  type OpenMicrophoneOptions,
} from "./microphone";
import { EnergyVoiceActivityDetector } from "./vad";

export type SpeechPreflightPhase =
  | "requestingPermission"
  | "measuringAmbient"
  | "waitingForVoice";

export type SpeechPreflightFailureCode =
  | "permissionDenied"
  | "permissionTimeout"
  | "microphoneNotFound"
  | "microphoneUnavailable"
  | "ambiguousInput"
  | "voiceNotDetected"
  | "clippedInput"
  | "unexpected";

export type SpeechPreflightResult =
  | {
      ok: true;
      sampleRate: number;
      frameDurationMs: number;
      noiseFloorAcRms: number;
      detectedVoiceAcRms: number;
    }
  | { ok: false; code: SpeechPreflightFailureCode };

interface SpeechPreflightRuntimeOptions {
  ambientDurationMs: number;
  voiceTimeoutMs: number;
  permissionTimeoutMs: number;
  pollIntervalMs: number;
  muteRecoveryGraceMs: number;
  minimumVoiceDurationMs: number;
  speechThresholdDbAboveNoise: number;
  absoluteSpeechFloorAcRms: number;
  maximumClippedSampleRatio: number;
}

export interface RunSpeechPreflightOptions {
  /** On success only, the caller takes responsibility for closing the checked input. */
  takeCheckedInput?: (input: MicrophoneSession) => void;
  signal?: AbortSignal;
  onPhaseChange?: (phase: SpeechPreflightPhase) => void;
  onInputLevel?: (
    deviceLabel: string,
    rms: number,
    ambientProgress?: number,
  ) => void;
  runtime?: Partial<SpeechPreflightRuntimeOptions>;
  openMicrophone?: (
    options?: OpenMicrophoneOptions,
  ) => Promise<MicrophoneSession>;
  now?: () => number;
  wait?: (durationMs: number, signal?: AbortSignal) => Promise<void>;
}

const DEFAULT_RUNTIME_OPTIONS: SpeechPreflightRuntimeOptions = {
  ambientDurationMs: 750,
  voiceTimeoutMs: 5000,
  permissionTimeoutMs: 20000,
  pollIntervalMs: 50,
  muteRecoveryGraceMs: 1000,
  minimumVoiceDurationMs: 100,
  speechThresholdDbAboveNoise: 9,
  absoluteSpeechFloorAcRms: 0.0025,
  maximumClippedSampleRatio: 0.2,
};

export const DEFAULT_SPEECH_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  channelCount: { ideal: 1 },
  echoCancellation: { ideal: true },
  noiseSuppression: { ideal: true },
  autoGainControl: { ideal: true },
};

export class SpeechPreflightCancelledError extends Error {
  constructor() {
    super("Speech preflight was cancelled.");
    this.name = "SpeechPreflightCancelledError";
  }
}

const throwIfAborted = (signal?: AbortSignal): void => {
  if (signal?.aborted) throw new SpeechPreflightCancelledError();
};

const defaultWait = (durationMs: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    throwIfAborted(signal);

    const handleAbort = (): void => {
      globalThis.clearTimeout(timeoutId);
      reject(new SpeechPreflightCancelledError());
    };
    const timeoutId = globalThis.setTimeout(() => {
      signal?.removeEventListener("abort", handleAbort);
      resolve();
    }, durationMs);
    signal?.addEventListener("abort", handleAbort, { once: true });
  });

const percentile = (values: number[], fraction: number): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(fraction * sorted.length) - 1),
  );
  return sorted[index];
};

const waitForUsableTrack = async (
  session: MicrophoneSession,
  config: SpeechPreflightRuntimeOptions,
  now: () => number,
  wait: (durationMs: number, signal?: AbortSignal) => Promise<void>,
  signal?: AbortSignal,
): Promise<number> => {
  const recoveryStartedAt = now();
  while (session.getHealth().state === "muted") {
    throwIfAborted(signal);
    if (now() - recoveryStartedAt >= config.muteRecoveryGraceMs) {
      throw new MicrophoneError(
        "deviceUnavailable",
        "The microphone remained muted during preflight.",
      );
    }
    await wait(config.pollIntervalMs, signal);
  }

  if (session.getHealth().state !== "ready") {
    throw new MicrophoneError(
      "deviceUnavailable",
      "The microphone stopped providing usable input during preflight.",
    );
  }
  return now() - recoveryStartedAt;
};

const waitForMicrophone = async (
  request: Promise<MicrophoneSession>,
  signal?: AbortSignal,
): Promise<MicrophoneSession> => {
  if (!signal) return request;
  throwIfAborted(signal);

  let handleAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    handleAbort = () => reject(new SpeechPreflightCancelledError());
    signal.addEventListener("abort", handleAbort, { once: true });
  });

  try {
    return await Promise.race([request, aborted]);
  } catch (error) {
    if (error instanceof SpeechPreflightCancelledError) {
      void request.then(
        (session) => session.close().catch(() => undefined),
        () => undefined,
      );
    }
    throw error;
  } finally {
    if (handleAbort) signal.removeEventListener("abort", handleAbort);
  }
};

const mapFailure = (error: unknown): SpeechPreflightFailureCode => {
  if (!(error instanceof MicrophoneError)) return "unexpected";

  switch (error.code) {
    case "permissionDenied":
      return "permissionDenied";
    case "permissionTimeout":
      return "permissionTimeout";
    case "deviceNotFound":
    case "noAudioTrack":
      return "microphoneNotFound";
    case "unsupported":
    case "deviceUnavailable":
    case "constraintsUnsupported":
    case "audioGraphUnavailable":
    case "inputEnded":
    case "sessionClosed":
      return "microphoneUnavailable";
    default:
      return "unexpected";
  }
};

export const runSpeechPreflight = async ({
  takeCheckedInput,
  signal,
  onPhaseChange,
  onInputLevel,
  runtime,
  openMicrophone: acquireMicrophone = openMicrophone,
  now = () => performance.now(),
  wait = defaultWait,
}: RunSpeechPreflightOptions = {}): Promise<SpeechPreflightResult> => {
  const config = { ...DEFAULT_RUNTIME_OPTIONS, ...runtime };
  let session: MicrophoneSession | undefined;

  try {
    throwIfAborted(signal);
    onPhaseChange?.("requestingPermission");
    const request = acquireMicrophone({
      audioConstraints: DEFAULT_SPEECH_AUDIO_CONSTRAINTS,
      permissionTimeoutMs: config.permissionTimeoutMs,
    });
    session = await waitForMicrophone(request, signal);
    await waitForUsableTrack(session, config, now, wait, signal);

    const deviceLabel = session.track.label || "";
    const frame = new Float32Array(session.frameSize);
    const ambientLevels: number[] = [];
    let ambientZeroRatioTotal = 0;
    let ambientFrameCount = 0;

    onPhaseChange?.("measuringAmbient");
    let ambientDeadline = now() + config.ambientDurationMs;
    do {
      throwIfAborted(signal);
      ambientDeadline += await waitForUsableTrack(
        session,
        config,
        now,
        wait,
        signal,
      );
      session.readFrame(frame);
      const metrics = calculateAudioSignalMetrics(frame);
      onInputLevel?.(
        deviceLabel,
        metrics.acRms,
        1 -
          Math.max(0, ambientDeadline - now()) /
            Math.max(1, config.ambientDurationMs),
      );
      ambientLevels.push(metrics.acRms);
      ambientZeroRatioTotal += metrics.zeroSampleRatio;
      ambientFrameCount += 1;
      await wait(config.pollIntervalMs, signal);
    } while (now() < ambientDeadline);

    const noiseFloorAcRms = percentile(ambientLevels, 0.8);
    const vad = new EnergyVoiceActivityDetector({
      initialNoiseFloorRms: noiseFloorAcRms,
      absoluteSpeechFloorRms: config.absoluteSpeechFloorAcRms,
      speechThresholdDbAboveNoise: config.speechThresholdDbAboveNoise,
      minimumSpeechDurationMs: config.minimumVoiceDurationMs,
      endOfSpeechSilenceMs: 300,
      noiseFloorTimeConstantMs: 2000,
    });

    onPhaseChange?.("waitingForVoice");
    const voiceStartedAt = now();
    let voiceDeadline = voiceStartedAt + config.voiceTimeoutMs;
    let voicePausedMs = 0;
    let maximumVoiceAcRms = 0;
    let maximumClippedSampleRatio = 0;

    do {
      throwIfAborted(signal);
      const pausedMs = await waitForUsableTrack(
        session,
        config,
        now,
        wait,
        signal,
      );
      voiceDeadline += pausedMs;
      voicePausedMs += pausedMs;
      session.readFrame(frame);
      const timestampMs = now() - voiceStartedAt - voicePausedMs;
      const decision = vad.process(frame, timestampMs);
      onInputLevel?.(deviceLabel, decision.signal.acRms);
      maximumVoiceAcRms = Math.max(maximumVoiceAcRms, decision.signal.acRms);
      maximumClippedSampleRatio = Math.max(
        maximumClippedSampleRatio,
        decision.signal.clippedSampleRatio,
      );

      if (decision.speechStarted) {
        if (maximumClippedSampleRatio > config.maximumClippedSampleRatio) {
          return { ok: false, code: "clippedInput" };
        }
        const passed: SpeechPreflightResult = {
          ok: true,
          sampleRate: session.sampleRate,
          frameDurationMs: session.frameDurationMs,
          noiseFloorAcRms,
          detectedVoiceAcRms: maximumVoiceAcRms,
        };
        if (takeCheckedInput) {
          throwIfAborted(signal);
          takeCheckedInput(session);
          session = undefined;
        }
        return passed;
      }
      await wait(config.pollIntervalMs, signal);
    } while (now() < voiceDeadline);

    const averageAmbientZeroRatio =
      ambientFrameCount === 0 ? 1 : ambientZeroRatioTotal / ambientFrameCount;
    return {
      ok: false,
      code:
        averageAmbientZeroRatio >= 0.999 && maximumVoiceAcRms === 0
          ? "ambiguousInput"
          : "voiceNotDetected",
    };
  } catch (error) {
    if (error instanceof SpeechPreflightCancelledError) throw error;
    return { ok: false, code: mapFailure(error) };
  } finally {
    await session?.close();
  }
};
