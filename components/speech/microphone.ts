import { MICROPHONE_CAPTURE_WORKLET_SOURCE } from "./microphoneCaptureWorkletSource";

export type MicrophoneErrorCode =
  | "unsupported"
  | "permissionDenied"
  | "permissionTimeout"
  | "deviceNotFound"
  | "deviceUnavailable"
  | "constraintsUnsupported"
  | "noAudioTrack"
  | "audioGraphUnavailable"
  | "inputEnded"
  | "sessionClosed"
  | "invalidConfiguration"
  | "unexpected";

export class MicrophoneError extends Error {
  readonly code: MicrophoneErrorCode;
  readonly originalError?: unknown;

  constructor(
    code: MicrophoneErrorCode,
    message: string,
    originalError?: unknown,
  ) {
    super(message);
    this.name = "MicrophoneError";
    this.code = code;
    this.originalError = originalError;
  }
}

export type MicrophoneHealthState =
  | "ready"
  | "muted"
  | "disabled"
  | "ended"
  | "closed";

export interface MicrophoneHealth {
  state: MicrophoneHealthState;
  readyState: MediaStreamTrackState;
  enabled: boolean;
  muted: boolean;
}

export type MicrophoneHealthListener = (health: MicrophoneHealth) => void;

export interface MicrophoneAudioFrame {
  readonly segmentId?: number;
  readonly samples: Float32Array;
  readonly sampleRate: number;
  readonly capturedAtMs: number;
}

export type MicrophoneAudioFrameListener = (
  frame: MicrophoneAudioFrame,
) => void;

export interface MicrophoneSegmentStats {
  readonly inputSamples: number | null;
  readonly missingSamples: number | null;
  readonly contextInterruptedSec: number;
}

function sampleCounter(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

export interface MicrophoneAudioFrameSource {
  start(): void;
  /** Tagged segments may start while an earlier tail is in transit. */
  startSegment?(segmentId: number): void;
  stop(): void;
  /** Only tagged captures report the segment's input and time counters. */
  stopAndDrain?(): Promise<void | MicrophoneSegmentStats>;
  close(): void;
}

export interface MicrophoneSession {
  readonly stream: MediaStream;
  readonly track: MediaStreamTrack;
  readonly frameSize: number;
  readonly sampleRate: number;
  readonly frameDurationMs: number;
  getHealth(): MicrophoneHealth;
  getTrackSettings(): MediaTrackSettings;
  readFrame(target: Float32Array): void;
  subscribeToAudioFrames(
    listener: MicrophoneAudioFrameListener,
  ): Promise<MicrophoneAudioFrameSource>;
  subscribeToHealth(listener: MicrophoneHealthListener): () => void;
  close(): Promise<void>;
}

export interface OpenMicrophoneOptions {
  /** Cancels setup only. Once open, the caller owns the session. */
  openSignal?: AbortSignal;
  audioConstraints?: boolean | MediaTrackConstraints;
  analyserFftSize?: number;
  permissionTimeoutMs?: number;
  mediaDevices?: Pick<MediaDevices, "getUserMedia">;
  createAudioContext?: () => AudioContext;
}

const DEFAULT_ANALYSER_FFT_SIZE = 2048;
const MIN_ANALYSER_FFT_SIZE = 32;
const MAX_ANALYSER_FFT_SIZE = 32768;
const CAPTURE_FRAME_SIZE = 2048;
const CAPTURE_DRAIN_TIMEOUT_MS = 1000;

const createFloatTimeDomainBuffer = (length: number) =>
  new Float32Array(length);
const createByteTimeDomainBuffer = (length: number) => new Uint8Array(length);

const isPowerOfTwo = (value: number): boolean =>
  value > 0 && (value & (value - 1)) === 0;

const validateAnalyserFftSize = (fftSize: number): void => {
  if (
    !Number.isInteger(fftSize) ||
    !isPowerOfTwo(fftSize) ||
    fftSize < MIN_ANALYSER_FFT_SIZE ||
    fftSize > MAX_ANALYSER_FFT_SIZE
  ) {
    throw new MicrophoneError(
      "invalidConfiguration",
      `analyserFftSize must be a power of two from ${MIN_ANALYSER_FFT_SIZE} through ${MAX_ANALYSER_FFT_SIZE}.`,
    );
  }
};

const validatePermissionTimeout = (timeoutMs?: number): void => {
  if (
    timeoutMs !== undefined &&
    (!Number.isFinite(timeoutMs) || timeoutMs <= 0)
  ) {
    throw new MicrophoneError(
      "invalidConfiguration",
      "permissionTimeoutMs must be a finite positive number.",
    );
  }
};

const getDefaultMediaDevices = ():
  | Pick<MediaDevices, "getUserMedia">
  | undefined =>
  typeof navigator === "undefined" ? undefined : navigator.mediaDevices;

const createDefaultAudioContext = (): AudioContext => {
  const webkitGlobal = globalThis as typeof globalThis & {
    webkitAudioContext?: typeof AudioContext;
  };
  const AudioContextConstructor =
    typeof AudioContext === "undefined"
      ? webkitGlobal.webkitAudioContext
      : AudioContext;

  if (!AudioContextConstructor) {
    throw new MicrophoneError(
      "audioGraphUnavailable",
      "The Web Audio API is unavailable in this browser.",
    );
  }
  return new AudioContextConstructor();
};

const errorName = (error: unknown): string | undefined => {
  if (typeof error !== "object" || error === null || !("name" in error)) {
    return undefined;
  }
  return typeof error.name === "string" ? error.name : undefined;
};

const mapGetUserMediaError = (error: unknown): MicrophoneError => {
  if (error instanceof MicrophoneError) return error;

  switch (errorName(error)) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return new MicrophoneError(
        "permissionDenied",
        "Microphone permission was denied.",
        error,
      );
    case "NotFoundError":
    case "DevicesNotFoundError":
      return new MicrophoneError(
        "deviceNotFound",
        "No microphone input device was found.",
        error,
      );
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return new MicrophoneError(
        "deviceUnavailable",
        "The microphone is unavailable or could not be started.",
        error,
      );
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return new MicrophoneError(
        "constraintsUnsupported",
        "The requested microphone constraints are not supported.",
        error,
      );
    default:
      return new MicrophoneError(
        "unexpected",
        "An unexpected error occurred while opening the microphone.",
        error,
      );
  }
};

const stopAllTracks = (stream: MediaStream): void => {
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // One failed track must not prevent the remaining tracks from stopping.
    }
  }
};

const disconnectAudioNode = (node?: AudioNode): void => {
  try {
    node?.disconnect();
  } catch {
    // A disconnected node is already in the desired cleanup state.
  }
};

const closeAudioContext = async (
  audioContext?: AudioContext,
): Promise<void> => {
  if (!audioContext || audioContext.state === "closed") return;
  try {
    await audioContext.close();
  } catch {
    // Media tracks are already stopped; a close rejection must not leak cleanup.
  }
};

class BrowserMicrophoneSession implements MicrophoneSession {
  readonly stream: MediaStream;
  readonly track: MediaStreamTrack;
  readonly frameSize: number;
  readonly sampleRate: number;
  readonly frameDurationMs: number;

  private readonly audioContext: AudioContext;
  private readonly sourceNode: MediaStreamAudioSourceNode;
  private readonly analyserNode: AnalyserNode;
  private readonly floatFrame: ReturnType<typeof createFloatTimeDomainBuffer>;
  private readonly byteFrame: ReturnType<typeof createByteTimeDomainBuffer>;
  private readonly healthListeners = new Set<MicrophoneHealthListener>();
  private closePromise?: Promise<void>;
  private closed = false;
  private audioFrameSubscription?: Promise<MicrophoneAudioFrameSource>;

  constructor(
    stream: MediaStream,
    track: MediaStreamTrack,
    audioContext: AudioContext,
    sourceNode: MediaStreamAudioSourceNode,
    analyserNode: AnalyserNode,
  ) {
    this.stream = stream;
    this.track = track;
    this.audioContext = audioContext;
    this.sourceNode = sourceNode;
    this.analyserNode = analyserNode;
    this.frameSize = analyserNode.fftSize;
    this.sampleRate = audioContext.sampleRate;
    this.frameDurationMs = (this.frameSize / this.sampleRate) * 1000;
    this.floatFrame = createFloatTimeDomainBuffer(this.frameSize);
    this.byteFrame = createByteTimeDomainBuffer(this.frameSize);

    this.track.addEventListener("mute", this.handleTrackHealthChange);
    this.track.addEventListener("unmute", this.handleTrackHealthChange);
    this.track.addEventListener("ended", this.handleTrackHealthChange);
  }

  getHealth(): MicrophoneHealth {
    let state: MicrophoneHealthState;
    if (this.closed) state = "closed";
    else if (this.track.readyState === "ended") state = "ended";
    else if (!this.track.enabled) state = "disabled";
    else if (this.track.muted) state = "muted";
    else state = "ready";

    return {
      state,
      readyState: this.track.readyState,
      enabled: this.track.enabled,
      muted: this.track.muted,
    };
  }

  getTrackSettings(): MediaTrackSettings {
    return { ...this.track.getSettings() };
  }

  readFrame(target: Float32Array): void {
    if (this.closed) {
      throw new MicrophoneError(
        "sessionClosed",
        "Cannot read audio from a closed microphone session.",
      );
    }
    if (this.track.readyState === "ended") {
      throw new MicrophoneError(
        "inputEnded",
        "Cannot read audio because the microphone input has ended.",
      );
    }
    if (target.length !== this.frameSize) {
      throw new MicrophoneError(
        "invalidConfiguration",
        `Audio frame target must contain exactly ${this.frameSize} samples.`,
      );
    }

    if (typeof this.analyserNode.getFloatTimeDomainData === "function") {
      this.analyserNode.getFloatTimeDomainData(this.floatFrame);
      target.set(this.floatFrame);
      return;
    }

    this.analyserNode.getByteTimeDomainData(this.byteFrame);
    for (let index = 0; index < this.frameSize; index += 1) {
      target[index] = (this.byteFrame[index] - 128) / 128;
    }
  }

  subscribeToAudioFrames(
    listener: MicrophoneAudioFrameListener,
  ): Promise<MicrophoneAudioFrameSource> {
    if (this.closed) {
      return Promise.reject(
        new MicrophoneError(
          "sessionClosed",
          "Cannot capture audio from a closed microphone session.",
        ),
      );
    }
    if (this.audioFrameSubscription) {
      return Promise.reject(
        new MicrophoneError(
          "invalidConfiguration",
          "This microphone session already has an audio frame subscriber.",
        ),
      );
    }

    const subscription = this.createAudioFrameSubscription(listener);
    this.audioFrameSubscription = subscription;
    return subscription;
  }

  subscribeToHealth(listener: MicrophoneHealthListener): () => void {
    if (this.closed) {
      listener(this.getHealth());
      return () => undefined;
    }

    this.healthListeners.add(listener);
    try {
      listener(this.getHealth());
    } catch (error) {
      this.healthListeners.delete(listener);
      throw error;
    }
    return () => this.healthListeners.delete(listener);
  }

  close(): Promise<void> {
    this.closePromise ??= this.performClose();
    return this.closePromise;
  }

  private readonly handleTrackHealthChange = (): void => {
    this.notifyHealthListeners();
  };

  private notifyHealthListeners(): void {
    const health = this.getHealth();
    for (const listener of this.healthListeners) {
      try {
        listener(health);
      } catch {
        // One observer must not interrupt resource cleanup or other observers.
      }
    }
  }

  private async performClose(): Promise<void> {
    this.closed = true;
    this.track.removeEventListener("mute", this.handleTrackHealthChange);
    this.track.removeEventListener("unmute", this.handleTrackHealthChange);
    this.track.removeEventListener("ended", this.handleTrackHealthChange);

    if (this.audioFrameSubscription) {
      try {
        const frameSource = await this.audioFrameSubscription;
        frameSource.close();
      } catch {
        // Audio-frame setup failures do not change the remaining cleanup steps.
      }
    }

    stopAllTracks(this.stream);

    disconnectAudioNode(this.sourceNode);
    disconnectAudioNode(this.analyserNode);
    await closeAudioContext(this.audioContext);

    this.notifyHealthListeners();
    this.healthListeners.clear();
  }

  private async createAudioFrameSubscription(
    listener: MicrophoneAudioFrameListener,
  ): Promise<MicrophoneAudioFrameSource> {
    const emit = (samples: Float32Array, segmentId?: number): void => {
      if (this.closed || samples.length === 0) return;
      listener({
        ...(segmentId !== undefined && { segmentId }),
        samples,
        sampleRate: this.audioContext.sampleRate,
        capturedAtMs: performance.now(),
      });
    };

    if (
      this.audioContext.audioWorklet &&
      typeof AudioWorkletNode !== "undefined" &&
      typeof URL.createObjectURL === "function"
    ) {
      const moduleUrl = URL.createObjectURL(
        new Blob([MICROPHONE_CAPTURE_WORKLET_SOURCE], {
          type: "text/javascript",
        }),
      );
      try {
        await this.audioContext.audioWorklet.addModule(moduleUrl);
      } catch {
        URL.revokeObjectURL(moduleUrl);
        return this.createScriptProcessorSubscription(listener);
      }
      URL.revokeObjectURL(moduleUrl);
      if (this.closed) {
        throw new MicrophoneError(
          "sessionClosed",
          "The microphone session closed while audio capture was starting.",
        );
      }

      const captureNode = new AudioWorkletNode(
        this.audioContext,
        "easyeyes-microphone-capture",
        {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
          processorOptions: { frameSize: CAPTURE_FRAME_SIZE },
        },
      );
      const silentOutput = this.audioContext.createGain();
      silentOutput.gain.value = 0;
      let closed = false;
      let nextDrainId = 0;
      let segmented = false;
      let interruptedAt: number | undefined;
      let interruptedMs = 0;
      const checkContext = () => {
        if (this.audioContext.state !== "running") {
          interruptedAt ??= performance.now();
        } else if (interruptedAt !== undefined) {
          interruptedMs += performance.now() - interruptedAt;
          interruptedAt = undefined;
        }
      };
      const drains = new Map<
        number,
        (error?: Error, samples?: unknown, missing?: unknown) => void
      >();
      const handleMessage = (event: MessageEvent<unknown>): void => {
        const message = event.data;
        if (message instanceof Float32Array) emit(message);
        else if (message && typeof message === "object") {
          if (
            "type" in message &&
            message.type === "drained" &&
            "id" in message &&
            typeof message.id === "number"
          ) {
            const settle = drains.get(message.id);
            // The matching acknowledgement closes the segment. Counters
            // are observations, not a condition for accepting its audio.
            settle?.(
              undefined,
              "segmentSamples" in message ? message.segmentSamples : null,
              "missingSamples" in message ? message.missingSamples : null,
            );
          } else if (
            segmented &&
            "segmentId" in message &&
            typeof message.segmentId === "number" &&
            "samples" in message &&
            message.samples instanceof Float32Array
          )
            emit(message.samples, message.segmentId);
        }
      };
      captureNode.port.addEventListener("message", handleMessage);
      captureNode.port.start();
      this.sourceNode.connect(captureNode);
      captureNode.connect(silentOutput);
      silentOutput.connect(this.audioContext.destination);

      return {
        start: () => {
          if (!closed) captureNode.port.postMessage({ type: "start" });
        },
        startSegment: (segmentId) => {
          if (closed) throw new Error("Microphone capture is closed.");
          if (!segmented)
            this.audioContext.addEventListener("statechange", checkContext);
          segmented = true;
          interruptedAt = undefined;
          interruptedMs = 0;
          if (this.audioContext.state !== "running")
            throw new Error("Audio context is not running.");
          captureNode.port.postMessage({ type: "start", segmentId });
        },
        stop: () => {
          if (closed) return;
          // A stopped segment does not own any preceding segment's tail.
          if (!segmented)
            for (const settle of drains.values())
              settle(new Error("Microphone drain was cancelled."));
          captureNode.port.postMessage({ type: "stop" });
        },
        stopAndDrain: () => {
          if (closed || (!segmented && drains.size))
            return Promise.reject(
              new Error("Microphone capture cannot drain."),
            );
          // A later page may start before this acknowledgement arrives.
          if (segmented) checkContext();
          const contextInterruptedSec =
            (interruptedMs +
              (interruptedAt === undefined
                ? 0
                : performance.now() - interruptedAt)) /
            1000;
          return new Promise<void | MicrophoneSegmentStats>(
            (resolve, reject) => {
              const id = ++nextDrainId;
              const settle = (
                error?: Error,
                inputSamples?: unknown,
                missingSamples?: unknown,
              ): void => {
                clearTimeout(timer);
                drains.delete(id);
                if (error) reject(error);
                else if (segmented)
                  resolve({
                    inputSamples: sampleCounter(inputSamples),
                    missingSamples: sampleCounter(missingSamples),
                    contextInterruptedSec,
                  });
                else resolve();
              };
              const timer = setTimeout(
                () => settle(new Error("Microphone drain timed out.")),
                CAPTURE_DRAIN_TIMEOUT_MS,
              );
              drains.set(id, settle);
              try {
                captureNode.port.postMessage({ type: "stop-and-drain", id });
              } catch (error) {
                settle(
                  new MicrophoneError(
                    "audioGraphUnavailable",
                    "Could not drain microphone audio.",
                    error,
                  ),
                );
              }
            },
          );
        },
        close: () => {
          if (closed) return;
          closed = true;
          for (const settle of drains.values())
            settle(new Error("Microphone capture closed while draining."));
          if (segmented)
            this.audioContext.removeEventListener("statechange", checkContext);
          captureNode.port.removeEventListener("message", handleMessage);
          captureNode.port.close();
          disconnectAudioNode(captureNode);
          disconnectAudioNode(silentOutput);
        },
      };
    }

    return this.createScriptProcessorSubscription(listener);
  }

  private createScriptProcessorSubscription(
    listener: MicrophoneAudioFrameListener,
  ): MicrophoneAudioFrameSource {
    if (typeof this.audioContext.createScriptProcessor === "function") {
      const processor = this.audioContext.createScriptProcessor(
        CAPTURE_FRAME_SIZE,
        1,
        1,
      );
      const silentOutput = this.audioContext.createGain();
      silentOutput.gain.value = 0;
      let capturing = false;
      processor.onaudioprocess = (event): void => {
        if (!capturing) return;
        const input = event.inputBuffer.getChannelData(0);
        if (!this.closed && input.length > 0) {
          listener({
            samples: new Float32Array(input),
            sampleRate: this.audioContext.sampleRate,
            capturedAtMs: performance.now(),
          });
        }
      };
      this.sourceNode.connect(processor);
      processor.connect(silentOutput);
      silentOutput.connect(this.audioContext.destination);

      let closed = false;
      return {
        start: () => {
          if (!closed) capturing = true;
        },
        stop: () => {
          capturing = false;
        },
        close: () => {
          if (closed) return;
          closed = true;
          capturing = false;
          processor.onaudioprocess = null;
          disconnectAudioNode(processor);
          disconnectAudioNode(silentOutput);
        },
      };
    }

    throw new MicrophoneError(
      "audioGraphUnavailable",
      "Continuous microphone audio capture is unavailable in this browser.",
    );
  }
}

export const openMicrophone = async (
  options: OpenMicrophoneOptions = {},
): Promise<MicrophoneSession> => {
  const { openSignal } = options;
  if (openSignal?.aborted) throw openSignal.reason;
  const fftSize = options.analyserFftSize ?? DEFAULT_ANALYSER_FFT_SIZE;
  validateAnalyserFftSize(fftSize);
  validatePermissionTimeout(options.permissionTimeoutMs);

  const mediaDevices = options.mediaDevices ?? getDefaultMediaDevices();
  if (!mediaDevices || typeof mediaDevices.getUserMedia !== "function") {
    throw new MicrophoneError(
      "unsupported",
      "Microphone capture is unavailable in this browser context.",
    );
  }

  let audioContext: AudioContext;
  try {
    audioContext = (options.createAudioContext ?? createDefaultAudioContext)();
  } catch (error) {
    if (error instanceof MicrophoneError) throw error;
    throw new MicrophoneError(
      "audioGraphUnavailable",
      "The microphone audio graph could not be initialized.",
      error,
    );
  }

  let resumePromise: Promise<void>;
  try {
    resumePromise =
      audioContext.state === "suspended"
        ? audioContext.resume()
        : Promise.resolve();
  } catch (error) {
    await closeAudioContext(audioContext);
    throw new MicrophoneError(
      "audioGraphUnavailable",
      "The microphone audio graph could not be started.",
      error,
    );
  }

  let mediaRequest: Promise<MediaStream>;
  try {
    mediaRequest = mediaDevices.getUserMedia({
      audio: options.audioConstraints ?? true,
      video: false,
    });
  } catch (error) {
    await closeAudioContext(audioContext);
    throw mapGetUserMediaError(error);
  }

  let streamPromise = mediaRequest;
  if (options.permissionTimeoutMs !== undefined) {
    streamPromise = new Promise<MediaStream>((resolve, reject) => {
      let settled = false;
      const timeoutId = globalThis.setTimeout(() => {
        settled = true;
        reject(
          new MicrophoneError(
            "permissionTimeout",
            "Microphone permission was not resolved before the timeout.",
          ),
        );
      }, options.permissionTimeoutMs);

      void mediaRequest.then(
        (stream) => {
          if (settled) {
            stopAllTracks(stream);
            return;
          }
          settled = true;
          globalThis.clearTimeout(timeoutId);
          resolve(stream);
        },
        (error) => {
          if (settled) return;
          settled = true;
          globalThis.clearTimeout(timeoutId);
          reject(error);
        },
      );
    });
  }

  // Start both before the first await so transient user activation is preserved.
  const opening = Promise.allSettled([resumePromise, streamPromise]);
  // AudioContext.resume() can wait indefinitely for a gesture even after
  // getUserMedia succeeds. Release both resources on cancellation.
  let pending = opening;
  if (openSignal) {
    let abort!: () => void;
    const cancelled = new Promise<never>((_, reject) => {
      abort = () => {
        void streamPromise.then(stopAllTracks, () => {});
        void closeAudioContext(audioContext);
        reject(openSignal.reason);
      };
      openSignal.addEventListener("abort", abort, { once: true });
    });
    pending = Promise.race([opening, cancelled]).finally(() =>
      openSignal.removeEventListener("abort", abort),
    );
  }
  const [resumeResult, streamResult] = await pending;

  if (streamResult.status === "rejected") {
    await closeAudioContext(audioContext);
    throw mapGetUserMediaError(streamResult.reason);
  }

  const stream = streamResult.value;
  if (resumeResult.status === "rejected") {
    stopAllTracks(stream);
    await closeAudioContext(audioContext);
    throw new MicrophoneError(
      "audioGraphUnavailable",
      "The microphone audio graph could not be started.",
      resumeResult.reason,
    );
  }

  const track = stream.getAudioTracks()[0];
  if (!track) {
    stopAllTracks(stream);
    await closeAudioContext(audioContext);
    throw new MicrophoneError(
      "noAudioTrack",
      "The captured media stream contains no audio track.",
    );
  }
  if (track.readyState === "ended") {
    stopAllTracks(stream);
    await closeAudioContext(audioContext);
    throw new MicrophoneError(
      "inputEnded",
      "The microphone input ended before capture could begin.",
    );
  }

  let sourceNode: MediaStreamAudioSourceNode | undefined;
  let analyserNode: AnalyserNode | undefined;

  try {
    sourceNode = audioContext.createMediaStreamSource(stream);
    analyserNode = audioContext.createAnalyser();
    analyserNode.fftSize = fftSize;
    sourceNode.connect(analyserNode);
  } catch (error) {
    stopAllTracks(stream);
    disconnectAudioNode(sourceNode);
    disconnectAudioNode(analyserNode);
    await closeAudioContext(audioContext);
    if (error instanceof MicrophoneError) throw error;
    throw new MicrophoneError(
      "audioGraphUnavailable",
      "The microphone audio graph could not be initialized.",
      error,
    );
  }

  return new BrowserMicrophoneSession(
    stream,
    track,
    audioContext,
    sourceNode,
    analyserNode,
  );
};
