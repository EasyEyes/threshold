import type { MicrophoneSession } from "../components/speech/microphone";
import * as elevenLabsAdapter from "../components/speech/elevenLabsRealtimeTranscriber";
import * as deepgramAdapter from "../components/speech/deepgramRealtimeTranscriber";
import { DeepgramRealtimeTranscriber } from "../components/speech/deepgramRealtimeTranscriber";
import { ElevenLabsRealtimeTranscriber } from "../components/speech/elevenLabsRealtimeTranscriber";
import {
  GoogleChirp3Transcriber,
  GoogleGeminiLiveTranscriber,
} from "../components/speech/googleRelayTranscriber";
import { SpeechSessionError } from "../components/speech/speechSession";
import type {
  SpeechSessionState,
  SpeechUtteranceResult,
  SpeechSessionListener,
} from "../components/speech/speechSession";
import type {
  PcmAudioChunk,
  StreamingTranscriber,
} from "../components/speech/transcriber";
import {
  RsvpSpeechController,
  RsvpSpeechControllerError,
  type RsvpSpeechCapturePort,
  type RsvpSpeechControllerDependencies,
  type RsvpSpeechSessionPort,
  type RsvpSpeechTrialConfiguration,
} from "../components/rsvpSpeech/rsvpSpeechController";
import { createRsvpSpeechDiagnosticTrial } from "../components/rsvpSpeech/rsvpSpeechDiagnostics";

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
};

const makeResult = (utteranceId = "1_1-1"): SpeechUtteranceResult => ({
  utteranceId,
  text: "cat dog fish",
  committedSegments: [{ text: "cat dog fish", receivedAtMs: 140 }],
  startedAtMs: 100,
  completedAtMs: 140,
  durationMs: 40,
  finalizationTrigger: "providerVad",
});

const makeConfiguration = (
  overrides: Partial<RsvpSpeechTrialConfiguration> = {},
): RsvpSpeechTrialConfiguration => ({
  utteranceId: "1_1-1",
  provider: "elevenlabs",
  targetWords: ["cat", "dog", "fish"],
  languageCode: "en",
  targetKeytermBiasEnabled: true,
  maximumResponseDurationMs: 6_000,
  finalizationTimeoutMs: 3_000,
  requestTokenContext: () => ({
    experimentFullPath: "owner/study",
    pavloviaSessionToken: "session-token",
  }),
  ...overrides,
});

class FakeCapture implements RsvpSpeechCapturePort {
  readonly initialize = jest.fn(async (): Promise<void> => undefined);
  readonly startInput = jest.fn(() => undefined);
  readonly start = jest.fn((): void => undefined);
  readonly stop = jest.fn(() => undefined);
  readonly close = jest.fn(async () => undefined);
  private listener?: (chunk: PcmAudioChunk) => void;

  subscribe(listener: (chunk: PcmAudioChunk) => void): () => void {
    this.listener = listener;
    return jest.fn(() => {
      this.listener = undefined;
    });
  }

  emit(chunk: PcmAudioChunk): void {
    this.listener?.(chunk);
  }
}

class FakeSession implements RsvpSpeechSessionPort {
  private listener?: SpeechSessionListener;
  subscribe(listener: SpeechSessionListener): () => void {
    this.listener = listener;
    return () => {
      this.listener = undefined;
    };
  }
  readonly requestCommit = jest.fn(() => {
    this.state = "finalizing";
  });
  emitText(text: string, settled = true): void {
    this.listener?.({
      type: "partial",
      utteranceId: "1_1-1",
      text,
      settled,
      receivedAtMs: performance.now(),
    });
  }
  disconnectBeforeCapture(): void {
    this.state = "failed";
    this.listener?.({
      type: "error",
      error: new SpeechSessionError("transcriberFailure", "Connection lost"),
    });
  }
  state: SpeechSessionState = "idle";
  readonly events: string[];
  readonly connect = jest.fn(async (): Promise<unknown> => {
    this.events.push("session.connect");
    this.state = "ready";
    return {};
  });
  readonly pushAudio = jest.fn(() => true);
  readonly allowProviderFinalization = jest.fn(() => {
    this.events.push("session.allowProviderFinalization");
    this.state = "finalizing";
  });
  readonly cancelUtterance = jest.fn(() => {
    this.events.push("session.cancelUtterance");
    this.state = "closed";
    this.pending?.reject(new Error("cancelled"));
  });
  readonly close = jest.fn(async () => {
    this.events.push("session.close");
    this.state = "closed";
  });
  private pending?: ReturnType<typeof deferred<SpeechUtteranceResult>>;

  constructor(events: string[] = []) {
    this.events = events;
  }

  beginUtterance(utteranceId: string): Promise<SpeechUtteranceResult> {
    this.events.push(`session.begin:${utteranceId}`);
    this.state = "listening";
    this.pending = deferred<SpeechUtteranceResult>();
    return this.pending.promise;
  }

  complete(result = makeResult()): void {
    this.state = "ready";
    this.pending?.resolve(result);
  }

  fail(error = new Error("provider failed")): void {
    this.state = "failed";
    this.pending?.reject(error);
  }
}

const makeMicrophone = () =>
  ({
    close: jest.fn(async () => undefined),
    getHealth: jest.fn(() => ({
      state: "ready",
      readyState: "live",
      enabled: true,
      muted: false,
    })),
    subscribeToHealth: jest.fn(() => jest.fn()),
  }) as unknown as MicrophoneSession;

const makeHarness = (
  overrides: {
    microphone?: MicrophoneSession;
    capture?: FakeCapture;
    session?: FakeSession;
    dependencies?: Partial<RsvpSpeechControllerDependencies>;
  } = {},
) => {
  const microphone = overrides.microphone ?? makeMicrophone();
  const capture = overrides.capture ?? new FakeCapture();
  const session = overrides.session ?? new FakeSession();
  const transcriber = {} as StreamingTranscriber;
  const seenConfigurations: Readonly<RsvpSpeechTrialConfiguration>[] = [];
  const dependencies: RsvpSpeechControllerDependencies = {
    openMicrophone: jest.fn(async () => microphone),
    createCapture: jest.fn(() => capture),
    createTranscriber: jest.fn((configuration) => {
      seenConfigurations.push(configuration);
      return transcriber;
    }),
    createSession: jest.fn(() => session),
    ...overrides.dependencies,
  };

  return {
    microphone,
    capture,
    session,
    dependencies,
    seenConfigurations,
  };
};

describe("RsvpSpeechController", () => {
  it.each([
    "silence",
    "manual",
    "finishPhrase",
    "allTargetsCorrect",
    "responseCap",
  ] as const)(
    "records the actual %s decision and keeps the original provider result",
    async (reason) => {
      jest.useFakeTimers();
      const harness = makeHarness();
      const diagnostics = createRsvpSpeechDiagnosticTrial({
        blockCondition: "1_1",
        trialNumber: 1,
        provider: "gemini-live",
        targetWords: ["cat", "dog", "fish"],
      });
      const controller = new RsvpSpeechController(
        makeConfiguration({
          provider: "gemini-live",
          diagnostics,
          maximumResponseDurationMs: 20000,
          finishPhrase: "Quit",
        }),
        harness.dependencies,
      );
      try {
        await controller.prepare();
        controller.startCapture();
        harness.capture.emit(quietChunk());
        controller.allowProviderFinalization();
        expect(controller.hasRequestedFinish).toBe(false);
        if (reason === "manual") controller.finishResponse();
        if (reason === "silence") jest.advanceTimersByTime(8000);
        if (reason === "finishPhrase") {
          harness.session.emitText("cat Quit", false);
          expect(diagnostics.record.finishReason).toBeUndefined();
          expect(controller.hasRequestedFinish).toBe(false);
          harness.session.emitText("cat Quit");
          jest.advanceTimersByTime(0);
          expect(diagnostics.record.firstInterimFinishPhrase?.text).toBe(
            "cat Quit",
          );
          expect(diagnostics.record.firstSettledFinishPhrase?.text).toBe(
            "cat Quit",
          );
        }
        if (reason === "allTargetsCorrect") {
          harness.session.emitText("cat dog fish");
          jest.advanceTimersByTime(0);
        }
        if (reason === "responseCap") {
          for (let second = 0; second < 20; second++) {
            harness.capture.emit({
              ...quietChunk(),
              samples: Int16Array.from({ length: 1600 }, (_, i) =>
                i % 2 ? 16000 : -16000,
              ),
            });
            jest.advanceTimersByTime(1000);
          }
        }
        expect(diagnostics.record.finishReason).toBe(reason);
        expect(controller.hasRequestedFinish).toBe(true);
        expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
        expect(diagnostics.record.timings.providerFinalRequested).toBeDefined();
        const now = performance.now();
        harness.session.complete({
          ...makeResult(),
          completedAtMs: now,
          text: "Cat, Quit.",
          committedSegments: [{ text: "Cat, Quit.", receivedAtMs: now }],
        });
        await controller.waitForResult();
        expect(diagnostics.record.providerResult?.text).toBe("Cat, Quit.");
        expect(JSON.stringify(diagnostics.record)).not.toContain(
          "session-token",
        );
      } finally {
        await controller.close();
        jest.useRealTimers();
      }
    },
  );
  it("rejects unscorable normalized targets before opening the microphone", () => {
    expect(
      () =>
        new RsvpSpeechController(makeConfiguration({ targetWords: ["..."] })),
    ).toThrow(expect.objectContaining({ code: "invalidConfiguration" }));
  });

  it.each(["muted", "ended", "disabled"] as const)(
    "does not score a %s microphone as a silent participant",
    async (state) => {
      const harness = makeHarness();
      let reportHealth:
        | Parameters<MicrophoneSession["subscribeToHealth"]>[0]
        | undefined;
      jest
        .spyOn(harness.microphone, "subscribeToHealth")
        .mockImplementation((listener) => {
          reportHealth = listener;
          return jest.fn();
        });
      const controller = new RsvpSpeechController(
        makeConfiguration(),
        harness.dependencies,
      );
      await controller.prepare();
      controller.startCapture();
      const failed = expect(controller.waitForResult()).rejects.toMatchObject({
        code: "captureFailed",
      });
      reportHealth!({
        state,
        readyState: state === "ended" ? "ended" : "live",
        enabled: state !== "disabled",
        muted: state === "muted",
      });
      await failed;
      expect(controller.state).toBe("failed");
      expect(harness.session.requestCommit).not.toHaveBeenCalled();
      await controller.close();
    },
  );
  afterEach(() => {
    jest.useRealTimers();
  });

  const quietChunk = (): PcmAudioChunk => ({
    samples: new Int16Array(1600),
    sampleRate: 16000,
    capturedAtMs: performance.now(),
  });

  it("handles Space only after presentation and removes its handler on completion", async () => {
    const originalWindow = Object.getOwnPropertyDescriptor(
      globalThis,
      "window",
    );
    const listeners = new Map<string, (event: KeyboardEvent) => void>();
    const fakeWindow = {
      addEventListener: jest.fn(
        (type: string, listener: (event: KeyboardEvent) => void) =>
          listeners.set(type, listener),
      ),
      removeEventListener: jest.fn((type: string) => listeners.delete(type)),
    };
    Object.defineProperty(globalThis, "window", {
      value: fakeWindow,
      configurable: true,
    });
    const harness = makeHarness();
    const diagnostics = createRsvpSpeechDiagnosticTrial({
      blockCondition: "1_1",
      trialNumber: 1,
      provider: "elevenlabs",
      targetWords: ["cat", "dog", "fish"],
    });
    const controller = new RsvpSpeechController(
      makeConfiguration({ diagnostics }),
      harness.dependencies,
    );
    try {
      await controller.prepare();
      controller.startCapture();
      harness.capture.emit(quietChunk());
      expect(listeners.has("keydown")).toBe(false);
      controller.allowProviderFinalization();
      const handler = listeners.get("keydown")!;
      const preventDefault = jest.fn();
      for (const ignored of [
        { code: "KeyA" },
        { defaultPrevented: true },
        { repeat: true },
        { isComposing: true },
        { shiftKey: true },
        { altKey: true },
        { ctrlKey: true },
        { metaKey: true },
        { target: { tagName: "INPUT" } },
        { target: { tagName: "TEXTAREA" } },
        { target: { tagName: "SELECT" } },
        { target: { tagName: "BUTTON" } },
        { target: { isContentEditable: true } },
      ]) {
        handler({
          code: "Space",
          target: { tagName: "BODY" },
          preventDefault,
          ...ignored,
        } as unknown as KeyboardEvent);
      }
      expect(harness.session.requestCommit).not.toHaveBeenCalled();
      expect(diagnostics.record.finishReason).toBeUndefined();
      expect(controller.hasRequestedFinish).toBe(false);
      handler({
        code: "Space",
        target: { tagName: "BODY" },
        preventDefault,
      } as unknown as KeyboardEvent);
      expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
      expect(diagnostics.record.finishReason).toBe("space");
      expect(controller.hasRequestedFinish).toBe(true);
      expect(preventDefault).toHaveBeenCalledTimes(1);
      expect(listeners.has("keydown")).toBe(false);
      handler({
        code: "Space",
        target: { tagName: "BODY" },
        preventDefault,
      } as unknown as KeyboardEvent);
      expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
      expect(preventDefault).toHaveBeenCalledTimes(1);
    } finally {
      await controller.close();
      if (originalWindow)
        Object.defineProperty(globalThis, "window", originalWindow);
      else Reflect.deleteProperty(globalThis, "window");
    }
  });

  it("does not fabricate a response when capture produces no PCM", async () => {
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    controller.allowProviderFinalization();
    const failed = expect(controller.waitForResult()).rejects.toMatchObject({
      code: "transcriptionFailed",
    });
    controller.finishResponse();
    await failed;
    expect(harness.session.requestCommit).not.toHaveBeenCalled();
    await controller.close();
  });

  it("commits once, after the last queued audio chunk reaches the provider", async () => {
    const drain = deferred<void>();
    const capture = Object.assign(new FakeCapture(), {
      stopAndDrain: jest.fn(() => drain.promise),
    });
    const harness = makeHarness({ capture });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    controller.allowProviderFinalization();
    expect(controller.finishResponse()).toBe(true);
    expect(controller.finishResponse()).toBe(false);
    expect(harness.session.requestCommit).not.toHaveBeenCalled();
    capture.emit(quietChunk());
    drain.resolve(undefined);
    await drain.promise;

    expect(harness.session.pushAudio).toHaveBeenCalledTimes(1);
    expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
    expect(harness.session.pushAudio.mock.invocationCallOrder[0]).toBeLessThan(
      harness.session.requestCommit.mock.invocationCallOrder[0],
    );
    await controller.close();
  });

  it("does not commit if the trial is closed while the microphone is draining", async () => {
    const drain = deferred<void>();
    const capture = Object.assign(new FakeCapture(), {
      stopAndDrain: jest.fn(() => drain.promise),
    });
    const harness = makeHarness({ capture });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    capture.emit(quietChunk());
    controller.allowProviderFinalization();
    expect(controller.finishResponse()).toBe(true);

    await controller.close();
    drain.resolve(undefined);
    await drain.promise;

    expect(harness.session.cancelUtterance).toHaveBeenCalledTimes(1);
    expect(harness.session.requestCommit).not.toHaveBeenCalled();
    expect(controller.state).toBe("closed");
  });

  it("does not start draining if the trial is already closing", async () => {
    const capture = Object.assign(new FakeCapture(), {
      stopAndDrain: jest.fn(async () => undefined),
    });
    const harness = makeHarness({ capture });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    capture.emit(quietChunk());
    controller.allowProviderFinalization();

    const closing = controller.close();
    expect(controller.finishResponse()).toBe(false);
    await closing;

    expect(capture.stopAndDrain).not.toHaveBeenCalled();
    expect(harness.session.requestCommit).not.toHaveBeenCalled();
  });

  it("cancels the utterance rather than committing incomplete audio when the drain fails", async () => {
    const capture = Object.assign(new FakeCapture(), {
      stopAndDrain: jest.fn().mockRejectedValue(new Error("Drain timed out")),
    });
    const harness = makeHarness({ capture });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    capture.emit(quietChunk());
    controller.allowProviderFinalization();
    expect(controller.finishResponse()).toBe(true);
    await expect(controller.waitForResult()).rejects.toThrow();

    expect(harness.session.cancelUtterance).toHaveBeenCalledTimes(1);
    expect(harness.session.requestCommit).not.toHaveBeenCalled();
    await controller.close();
  });

  it("keeps recording through presentation and starts both response limits at final-word offset", async () => {
    jest.useFakeTimers();
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration({ maximumResponseDurationMs: 20000 }),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    harness.capture.emit(quietChunk());
    harness.session.emitText("cat");
    jest.advanceTimersByTime(30000);
    expect(harness.session.requestCommit).not.toHaveBeenCalled();
    controller.allowProviderFinalization();
    jest.advanceTimersByTime(7950);
    expect(harness.session.requestCommit).not.toHaveBeenCalled();
    jest.advanceTimersByTime(50);
    expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
    expect(harness.capture.stop).toHaveBeenCalled();
    await controller.close();
  });

  it("uses the same eight-second silence window for no response and restarts it for new speech", async () => {
    jest.useFakeTimers();
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration({ maximumResponseDurationMs: 20000 }),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    harness.capture.emit(quietChunk());
    controller.allowProviderFinalization();
    jest.advanceTimersByTime(7000);
    harness.capture.emit({
      ...quietChunk(),
      samples: Int16Array.from({ length: 1600 }, (_, i) =>
        i % 2 ? 16000 : -16000,
      ),
    });
    jest.advanceTimersByTime(7950);
    expect(harness.session.requestCommit).not.toHaveBeenCalled();
    jest.advanceTimersByTime(50);
    expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
    await controller.close();
  });

  it("ends continuous speech at the absolute cap", async () => {
    jest.useFakeTimers();
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration({ maximumResponseDurationMs: 20000 }),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    controller.allowProviderFinalization();
    for (let second = 0; second < 20; second++) {
      harness.capture.emit({
        ...quietChunk(),
        samples: Int16Array.from({ length: 1600 }, (_, i) =>
          i % 2 ? 16000 : -16000,
        ),
      });
      jest.advanceTimersByTime(1000);
    }
    expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
    await controller.close();
  });

  it("requires settled all-correct scoring and 800ms confirmation; completion is gated during presentation", async () => {
    jest.useFakeTimers();
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration({ maximumResponseDurationMs: 20000 }),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    harness.capture.emit(quietChunk());
    expect(controller.finishResponse()).toBe(false);
    harness.session.emitText("cat dog fish", false);
    controller.allowProviderFinalization();
    jest.advanceTimersByTime(1000);
    expect(harness.session.requestCommit).not.toHaveBeenCalled();
    harness.session.emitText("cat dog fish");
    jest.advanceTimersByTime(850);
    expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
    await controller.close();
  });

  it.each(["cat dog fish", "cat I don't know"])(
    "finishes Gemini promptly, but only after presentation: %s",
    async (text) => {
      jest.useFakeTimers();
      const harness = makeHarness();
      const controller = new RsvpSpeechController(
        makeConfiguration({ provider: "gemini-live" }),
        harness.dependencies,
      );
      await controller.prepare();
      controller.startCapture();
      harness.capture.emit(quietChunk());
      harness.session.emitText(text);
      jest.advanceTimersByTime(1_000);
      expect(harness.session.requestCommit).not.toHaveBeenCalled();
      harness.session.emitText(text, false);
      controller.allowProviderFinalization();
      jest.advanceTimersByTime(50);
      expect(harness.session.requestCommit).not.toHaveBeenCalled();
      harness.session.emitText(text);
      jest.advanceTimersByTime(0);
      expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
      harness.session.complete({ ...makeResult(), text });
      await expect(controller.waitForResult()).resolves.toMatchObject({ text });
    },
  );

  it("finishes on a settled form of I'm done, not on a near miss or interim result", async () => {
    jest.useFakeTimers();
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration({ provider: "gemini-live", finishPhrase: "I'm done" }),
      harness.dependencies,
    );
    try {
      await controller.prepare();
      controller.startCapture();
      harness.capture.emit(quietChunk());
      controller.allowProviderFinalization();

      harness.session.emitText("cat I'm down");
      jest.advanceTimersByTime(0);
      expect(harness.session.requestCommit).not.toHaveBeenCalled();

      harness.session.emitText("cat I am done", false);
      jest.advanceTimersByTime(0);
      expect(harness.session.requestCommit).not.toHaveBeenCalled();

      harness.session.emitText("cat I am done");
      jest.advanceTimersByTime(0);
      expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
      harness.session.complete({ ...makeResult(), text: "cat I am done" });
      await expect(controller.waitForResult()).resolves.toMatchObject({
        text: "cat I am done",
      });
    } finally {
      await controller.close();
      jest.useRealTimers();
    }
  });

  it.each(["finish key", "silence window"])(
    "keeps an empty Gemini result after the %s",
    async (ending) => {
      jest.useFakeTimers();
      const harness = makeHarness();
      const controller = new RsvpSpeechController(
        makeConfiguration({
          provider: "gemini-live",
          maximumResponseDurationMs: 20000,
        }),
        harness.dependencies,
      );
      await controller.prepare();
      controller.startCapture();
      harness.capture.emit(quietChunk());
      controller.allowProviderFinalization();
      if (ending === "finish key")
        expect(controller.finishResponse()).toBe(true);
      else jest.advanceTimersByTime(8000);
      expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
      harness.session.complete({
        ...makeResult(),
        text: "",
        committedSegments: [],
      });
      await expect(controller.waitForResult()).resolves.toMatchObject({
        text: "",
      });
    },
  );

  it("does not reject an empty Gemini result because of input energy", async () => {
    jest.useFakeTimers();
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration({ provider: "gemini-live" }),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    const samples = Int16Array.from({ length: 1600 }, (_, i) =>
      Math.round(1000 * Math.sin((2 * Math.PI * 180 * i) / 16000)),
    );
    for (let i = 0; i < 3; i++) {
      harness.capture.emit({ ...quietChunk(), samples });
      jest.advanceTimersByTime(105);
    }
    controller.allowProviderFinalization();
    controller.finishResponse();
    harness.session.complete({
      ...makeResult(),
      text: "",
      committedSegments: [],
    });
    await expect(controller.waitForResult()).resolves.toMatchObject({
      text: "",
    });
  });

  it.each(["muted", "ended"] as const)(
    "invalidates Gemini if the microphone becomes %s during drain",
    async (state) => {
      const drain = deferred<void>();
      const capture = Object.assign(new FakeCapture(), {
        stopAndDrain: () => drain.promise,
      });
      const harness = makeHarness({ capture });
      let reportHealth!: Parameters<MicrophoneSession["subscribeToHealth"]>[0];
      jest
        .spyOn(harness.microphone, "subscribeToHealth")
        .mockImplementation((listener) => {
          reportHealth = listener;
          return jest.fn();
        });
      const controller = new RsvpSpeechController(
        makeConfiguration({ provider: "gemini-live" }),
        harness.dependencies,
      );
      await controller.prepare();
      controller.startCapture();
      harness.capture.emit(quietChunk());
      harness.session.emitText("cat");
      controller.allowProviderFinalization();
      controller.finishResponse();
      const failed = expect(controller.waitForResult()).rejects.toMatchObject({
        code: "captureFailed",
      });
      reportHealth({
        state,
        readyState: state === "muted" ? "live" : "ended",
        enabled: true,
        muted: state === "muted",
      });
      drain.resolve(undefined);
      await failed;
      expect(harness.session.requestCommit).not.toHaveBeenCalled();
    },
  );

  it("finishes a partial answer on the spoken command and waits for provider output", async () => {
    jest.useFakeTimers();
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    harness.capture.emit(quietChunk());
    controller.allowProviderFinalization();
    harness.session.emitText("cat I don't know");
    jest.advanceTimersByTime(50);
    expect(harness.session.requestCommit).toHaveBeenCalledTimes(1);
    expect(controller.state).toBe("finalizing");
    harness.session.complete({ ...makeResult(), text: "cat I don't know" });
    await controller.waitForResult();
    expect(controller.state).toBe("completed");
  });
  it("prepares one trial while keeping the audio gate closed", async () => {
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );

    await controller.prepare();

    expect(controller.state).toBe("ready");
    expect(harness.capture.initialize).toHaveBeenCalledTimes(1);
    expect(harness.capture.startInput).toHaveBeenCalledTimes(1);
    expect(harness.capture.start).not.toHaveBeenCalled();
    expect(harness.session.events).not.toContain("session.begin:1_1-1");
    expect(harness.session.connect).toHaveBeenCalledTimes(1);
  });

  it("initializes microphone capture without waiting for provider readiness", async () => {
    const connection = deferred<unknown>();
    const session = new FakeSession();
    session.connect.mockImplementationOnce(() => connection.promise);
    const harness = makeHarness({ session });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );

    const preparation = controller.prepare();
    await Promise.resolve();
    await Promise.resolve();

    expect(harness.capture.initialize).toHaveBeenCalledTimes(1);
    expect(harness.capture.startInput).toHaveBeenCalledTimes(1);
    expect(controller.state).toBe("preparing");
    connection.resolve({});
    await preparation;
    expect(controller.state).toBe("ready");
  });

  it.each(["preparing", "ready"])(
    "does not start capture if Chirp disconnects while %s",
    async (phase) => {
      const h = makeHarness();
      const initialized = deferred<void>();
      const micReady = deferred<void>();
      h.capture.initialize.mockImplementationOnce(() => {
        initialized.resolve();
        return micReady.promise;
      });
      const controller = new RsvpSpeechController(
        makeConfiguration({ provider: "chirp3" }),
        h.dependencies,
      );
      const preparing = controller.prepare();
      await initialized.promise;
      if (phase === "ready") {
        micReady.resolve();
        await preparing;
      }
      h.session.disconnectBeforeCapture();
      if (phase === "preparing") {
        micReady.resolve();
        await expect(preparing).rejects.toMatchObject({
          code: "preparationFailed",
        });
      }
      expect(controller.state).toBe("failed");
      expect(() => controller.startCapture()).toThrow(controller.failure);
      expect(h.capture.start).not.toHaveBeenCalled();
      await controller.close();
      expect(h.microphone.close).toHaveBeenCalledTimes(1);
    },
  );

  it("copies only this trial's target words into immutable provider configuration", async () => {
    const targetWords = ["cat", "dog", "fish"];
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration({ targetWords }),
      harness.dependencies,
    );
    targetWords[0] = "changed-after-construction";

    await controller.prepare();

    expect(harness.seenConfigurations).toHaveLength(1);
    expect(harness.seenConfigurations[0].targetWords).toEqual([
      "cat",
      "dog",
      "fish",
    ]);
    expect(Object.isFrozen(harness.seenConfigurations[0].targetWords)).toBe(
      true,
    );
  });

  it.each([
    ["elevenlabs", ElevenLabsRealtimeTranscriber],
    ["deepgram", DeepgramRealtimeTranscriber],
    ["chirp3", GoogleChirp3Transcriber],
    ["gemini-live", GoogleGeminiLiveTranscriber],
  ] as const)(
    "constructs the selected %s adapter",
    async (provider, Adapter) => {
      const harness = makeHarness();
      let selectedTranscriber: StreamingTranscriber | undefined;
      const controller = new RsvpSpeechController(
        makeConfiguration({ provider }),
        {
          ...harness.dependencies,
          createTranscriber: undefined,
          createSession: (transcriber) => {
            selectedTranscriber = transcriber;
            return harness.session;
          },
        },
      );

      await controller.prepare();

      expect(selectedTranscriber).toBeInstanceOf(Adapter);
      await controller.close();
    },
  );

  it("starts capture synchronously after opening the utterance", async () => {
    const events: string[] = [];
    const capture = new FakeCapture();
    capture.start.mockImplementation(() => {
      events.push("capture.start");
    });
    const session = new FakeSession(events);
    const harness = makeHarness({ capture, session });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();

    controller.startCapture();

    expect(controller.state).toBe("capturing");
    expect(events).toEqual([
      "session.connect",
      "session.begin:1_1-1",
      "capture.start",
    ]);
  });

  it("forwards PCM only through the active trial session", async () => {
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();
    const chunk: PcmAudioChunk = {
      samples: new Int16Array([1, 2, 3]),
      sampleRate: 16_000,
      capturedAtMs: 123,
    };

    harness.capture.emit(chunk);

    expect(harness.session.pushAudio).toHaveBeenCalledWith(chunk);
  });

  it("allows finalization without stopping capture and cleans up after the result", async () => {
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();

    controller.allowProviderFinalization();

    expect(controller.state).toBe("finalizing");
    expect(harness.capture.stop).not.toHaveBeenCalled();
    harness.session.complete();
    await expect(controller.waitForResult()).resolves.toEqual(makeResult());
    expect(controller.state).toBe("completed");
    expect(harness.capture.close).toHaveBeenCalledTimes(1);
    expect(harness.session.close).toHaveBeenCalledTimes(1);
    expect(harness.microphone.close).toHaveBeenCalledTimes(1);
  });

  it("closes every acquired resource when preparation fails", async () => {
    const microphone = makeMicrophone();
    const capture = new FakeCapture();
    const session = new FakeSession();
    session.connect.mockRejectedValueOnce(new Error("connection failed"));
    const harness = makeHarness({ microphone, capture, session });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );

    await expect(controller.prepare()).rejects.toMatchObject({
      code: "preparationFailed",
    });

    expect(controller.state).toBe("failed");
    expect(capture.start).not.toHaveBeenCalled();
    expect(session.close).toHaveBeenCalledTimes(1);
    expect(microphone.close).toHaveBeenCalledTimes(1);
  });

  it("turns a capture-start failure into a terminal technical failure", async () => {
    const capture = new FakeCapture();
    capture.start.mockImplementationOnce(() => {
      throw new Error("capture failed");
    });
    const harness = makeHarness({ capture });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();

    expect(() => controller.startCapture()).toThrow(RsvpSpeechControllerError);
    expect(controller.state).toBe("failed");
    expect(controller.failure?.code).toBe("captureFailed");
    expect(harness.session.cancelUtterance).toHaveBeenCalledTimes(1);
  });

  it("configures 1.5 seconds of silence for the RSVP ElevenLabs connection", async () => {
    const Adapter = ElevenLabsRealtimeTranscriber;
    const constructor = jest
      .spyOn(elevenLabsAdapter, "ElevenLabsRealtimeTranscriber")
      .mockImplementation((options) => new Adapter(options));
    const harness = makeHarness();
    const controller = new RsvpSpeechController(makeConfiguration(), {
      ...harness.dependencies,
      createTranscriber: undefined,
    });
    try {
      await controller.prepare();
      const options = constructor.mock.calls[0][0];
      const url = new URL(
        elevenLabsAdapter.buildElevenLabsRealtimeUrl("test-token", options),
      );
      expect(url.searchParams.get("commit_strategy")).toBe("vad");
      expect(url.searchParams.get("vad_silence_threshold_secs")).toBe("1.5");
      expect(
        elevenLabsAdapter.DEFAULT_ELEVENLABS_VAD_CONFIG.silenceThresholdSecs,
      ).toBe(0.5);
    } finally {
      constructor.mockRestore();
      await controller.close();
    }
  });

  it.each([
    [undefined, "1500"],
    [700, "700"],
  ])(
    "configures the RSVP Deepgram silence threshold (%s)",
    async (override, expected) => {
      const Adapter = DeepgramRealtimeTranscriber;
      const constructor = jest
        .spyOn(deepgramAdapter, "DeepgramRealtimeTranscriber")
        .mockImplementation((options) => new Adapter(options));
      const harness = makeHarness();
      const controller = new RsvpSpeechController(
        makeConfiguration({
          provider: "deepgram",
          deepgramEndpointingMs: override,
        }),
        { ...harness.dependencies, createTranscriber: undefined },
      );
      try {
        await controller.prepare();
        const url = new URL(
          deepgramAdapter.buildDeepgramRealtimeUrl(
            constructor.mock.calls[0][0],
          ),
        );
        expect(url.searchParams.get("endpointing")).toBe(expected);
      } finally {
        constructor.mockRestore();
        await controller.close();
      }
    },
  );

  it("does not start the response during preparation or while input is already running", async () => {
    jest.useFakeTimers();
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration({ maximumResponseDurationMs: 2000 }),
      harness.dependencies,
    );
    try {
      await controller.prepare();
      jest.advanceTimersByTime(10_000);
      expect(controller.state).toBe("ready");
      expect(harness.capture.startInput).toHaveBeenCalledTimes(1);
      expect(harness.capture.start).not.toHaveBeenCalled();
      expect(harness.session.events).not.toContain("session.begin:1_1-1");
      expect(harness.session.pushAudio).not.toHaveBeenCalled();

      controller.startCapture();
      expect(harness.session.events).toContain("session.begin:1_1-1");
      expect(harness.capture.startInput).toHaveBeenCalledTimes(1);
      harness.session.complete();
      await controller.waitForResult();
    } finally {
      await controller.close();
      jest.useRealTimers();
    }
  });

  it("handles an input-start failure before exposing a stimulus", async () => {
    const capture = new FakeCapture();
    capture.startInput.mockImplementationOnce(() => {
      throw new Error("input failed");
    });
    const harness = makeHarness({ capture });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );

    await expect(controller.prepare()).rejects.toMatchObject({
      code: "preparationFailed",
    });
    expect(capture.start).not.toHaveBeenCalled();
    expect(capture.close).toHaveBeenCalledTimes(1);
    expect(harness.microphone.close).toHaveBeenCalledTimes(1);
    expect(harness.session.events).not.toContain("session.begin:1_1-1");
  });

  it("does not start input if cancelled while capture initialization is pending", async () => {
    const initialization = deferred<void>();
    const capture = new FakeCapture();
    capture.initialize.mockImplementationOnce(() => initialization.promise);
    const harness = makeHarness({ capture });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    const preparation = controller.prepare();
    await Promise.resolve();
    expect(capture.initialize).toHaveBeenCalledTimes(1);
    const closing = controller.close();
    initialization.resolve();

    await expect(preparation).rejects.toMatchObject({ code: "closed" });
    await closing;
    expect(capture.startInput).not.toHaveBeenCalled();
    expect(capture.close).toHaveBeenCalledTimes(1);
  });

  it("reports provider failure separately from a participant response", async () => {
    const harness = makeHarness();
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    await controller.prepare();
    controller.startCapture();

    harness.session.fail();

    await expect(controller.waitForResult()).rejects.toMatchObject({
      code: "transcriptionFailed",
    });
    expect(controller.state).toBe("failed");
    expect(harness.capture.close).toHaveBeenCalledTimes(1);
    expect(harness.session.close).toHaveBeenCalledTimes(1);
    expect(harness.microphone.close).toHaveBeenCalledTimes(1);
  });

  it("waits for late preparation resources and closes them on cancellation", async () => {
    const microphoneRequest = deferred<MicrophoneSession>();
    const connection = deferred<unknown>();
    const microphone = makeMicrophone();
    const session = new FakeSession();
    session.connect.mockImplementationOnce(() => connection.promise);
    const harness = makeHarness({
      microphone,
      session,
      dependencies: {
        openMicrophone: () => microphoneRequest.promise,
      },
    });
    const controller = new RsvpSpeechController(
      makeConfiguration(),
      harness.dependencies,
    );
    const preparation = controller.prepare();

    const firstClose = controller.close();
    const secondClose = controller.close();
    microphoneRequest.resolve(microphone);
    connection.resolve({});

    await expect(preparation).rejects.toMatchObject({ code: "closed" });
    await expect(firstClose).resolves.toBeUndefined();
    await expect(secondClose).resolves.toBeUndefined();
    expect(controller.state).toBe("closed");
    expect(microphone.close).toHaveBeenCalledTimes(1);
    expect(session.close).toHaveBeenCalledTimes(1);
  });

  it("isolates provider configuration across consecutive trial controllers", async () => {
    const first = makeHarness();
    const second = makeHarness();
    const firstController = new RsvpSpeechController(
      makeConfiguration({ utteranceId: "trial-1", targetWords: ["one"] }),
      first.dependencies,
    );
    const secondController = new RsvpSpeechController(
      makeConfiguration({ utteranceId: "trial-2", targetWords: ["two"] }),
      second.dependencies,
    );

    await firstController.prepare();
    await secondController.prepare();

    expect(first.seenConfigurations[0].targetWords).toEqual(["one"]);
    expect(second.seenConfigurations[0].targetWords).toEqual(["two"]);
    await firstController.close();
    expect(secondController.state).toBe("ready");
    await secondController.close();
  });

  it.each([
    ["empty utterance", { utteranceId: " " }],
    ["empty targets", { targetWords: [] }],
    ["blank target", { targetWords: ["cat", " "] }],
    ["empty language", { languageCode: " " }],
    ["invalid duration", { maximumResponseDurationMs: 0 }],
  ])("rejects %s before acquiring resources", (_, overrides) => {
    expect(
      () =>
        new RsvpSpeechController(
          makeConfiguration(overrides as Partial<RsvpSpeechTrialConfiguration>),
        ),
    ).toThrow(RsvpSpeechControllerError);
  });
});
