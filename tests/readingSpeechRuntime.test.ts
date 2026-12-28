/** @jest-environment jsdom */
import {
  mountReadingSpeech,
  endReadingSpeech,
  cancelReadingSpeech,
  readingSpeech,
} from "../components/readingSpeech/readingSpeechRuntime";
import {
  openMicrophone,
  type MicrophoneAudioFrameListener,
  type MicrophoneHealthListener,
  type MicrophoneHealthState,
  type MicrophoneSession,
} from "../components/speech/microphone";
import { runSpeechPreflight } from "../components/speech/microphoneCheck";
import { mountMicrophonePreflight } from "../components/speech/ui/microphonePreflight";
import { createSpeechCredentialProvider } from "../components/speech/speechToken";
import { scribePageTranscriber } from "../components/speech/batch/transcribers";
import { geminiPageTranscriber } from "../components/speech/batch/transcribers";

jest.mock("../components/speech/microphone", () => ({
  openMicrophone: jest.fn(),
}));
jest.mock("../components/speech/microphoneCheck", () => ({
  runSpeechPreflight: jest.fn(),
}));
jest.mock("../components/speech/ui/microphonePreflight", () => ({
  mountMicrophonePreflight: jest.fn(),
  cancelActiveMicrophonePreflight: jest.fn(),
}));
jest.mock("../components/speech/speechToken", () => ({
  createSpeechCredentialProvider: jest.fn(),
}));
jest.mock("../components/speech/batch/transcribers", () => ({
  scribePageTranscriber: jest.fn(),
  geminiPageTranscriber: jest.fn(),
}));

const options = {
  microphoneCheck: {} as { inputId?: string },
  condition: "1_1",
  provider: "elevenlabs-batch" as const,
  speechLanguage: "fa",
  instruction: "Read aloud.",
  unavailable: "Unavailable",
  language: "en",
  requestContext: () => ({
    experimentFullPath: "owner/study",
    pavloviaSessionToken: "test",
  }),
  returnToInstructions: jest.fn(),
};
afterEach(() => {
  cancelReadingSpeech();
  options.microphoneCheck = {};
  jest.restoreAllMocks();
  jest.clearAllMocks();
});
test("Gemini receives the text locale independently of the UI language", () => {
  const credentials = jest.fn();
  jest.mocked(createSpeechCredentialProvider).mockReturnValueOnce(credentials);
  mountReadingSpeech({
    ...options,
    provider: "gemini-batch",
    speechLanguage: "fa-IR",
  });
  expect(createSpeechCredentialProvider).toHaveBeenCalledWith(
    "gemini-batch",
    expect.anything(),
  );
  expect(geminiPageTranscriber).toHaveBeenCalledWith(credentials, "fa-IR");
  expect(openMicrophone).not.toHaveBeenCalled();
  expect(scribePageTranscriber).not.toHaveBeenCalled();
  expect(jest.mocked(mountMicrophonePreflight).mock.calls[0][0].intro).toEqual(
    {},
  );
});
const counts = (inputSamples = 4800) => ({
  inputSamples,
  missingSamples: 0,
  contextInterruptedSec: 0,
});
function microphone(deviceId = "built-in", groupId = "") {
  const close = jest.fn(async () => {});
  let frame!: MicrophoneAudioFrameListener;
  let segmentId = 0;
  let state: MicrophoneHealthState = "ready";
  const listeners = new Set<MicrophoneHealthListener>();
  const source = {
    start: jest.fn(),
    startSegment: jest.fn((id: number) => {
      segmentId = id;
    }),
    stop: jest.fn(),
    close: jest.fn(),
    stopAndDrain: jest.fn(async () => counts()),
  };
  const session = {
    close,
    sampleRate: 48000,
    getHealth: () => ({ state }),
    getTrackSettings: () => ({ deviceId, groupId }),
    subscribeToAudioFrames: async (cb: MicrophoneAudioFrameListener) => {
      frame = cb;
      return source;
    },
    subscribeToHealth: (cb: MicrophoneHealthListener) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  } as unknown as MicrophoneSession;
  return {
    session,
    source,
    close,
    frame: () =>
      frame({
        segmentId,
        sampleRate: 48000,
        samples: new Float32Array(4800),
        capturedAtMs: 1,
      }),
    health(next: MicrophoneHealthState) {
      state = next;
      for (const listener of listeners) listener(session.getHealth());
    },
  };
}
const result = {
  words: [{ text: "hello", type: "word", start: 0, end: 0.05 }],
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
function setup(mic = microphone()) {
  const log = jest.spyOn(console, "info").mockImplementation(() => {});
  jest.mocked(openMicrophone).mockResolvedValue(mic.session);
  jest.mocked(runSpeechPreflight).mockImplementation(async (opts) => {
    opts!.takeCheckedInput!(await opts!.openMicrophone!());
    return {
      ok: true,
      sampleRate: 48000,
      frameDurationMs: 1,
      noiseFloorAcRms: 0,
      detectedVoiceAcRms: 0.1,
    };
  });
  const transcribe = jest.fn().mockResolvedValue(result);
  jest
    .mocked(scribePageTranscriber)
    .mockReturnValue({ model: "scribe_v3", transcribe });
  mountReadingSpeech(options);
  const check = jest.mocked(mountMicrophonePreflight).mock.calls[0][0];
  return { ...mic, log, check, transcribe };
}
async function begin(mic = microphone()) {
  const test = setup(mic);
  expect(await test.check.runPreflight!({})).toMatchObject({ ok: true });
  test.check.onPassed();
  expect(test.check.language).toBe("en");
  expect(scribePageTranscriber).toHaveBeenCalledWith(
    expect.any(Function),
    "fa",
  );
  expect(options.returnToInstructions).toHaveBeenCalledTimes(1);
  return test;
}

describe("microphone check across Reading blocks", () => {
  const permissions = Object.getOwnPropertyDescriptor(navigator, "permissions");
  const nextBlock = { ...options, condition: "3_1", language: "fa" };
  const mountNext = () =>
    mountReadingSpeech({
      ...nextBlock,
      microphoneCheck: options.microphoneCheck,
    });
  const query = jest.fn();
  beforeEach(() => {
    query.mockResolvedValue({ state: "granted" });
    Object.defineProperty(navigator, "permissions", {
      configurable: true,
      value: { query },
    });
  });
  afterEach(() => {
    jest.useRealTimers();
    if (permissions)
      Object.defineProperty(navigator, "permissions", permissions);
    else Reflect.deleteProperty(navigator, "permissions");
  });

  test("a fresh stream on the same input needs no second voice check", async () => {
    const first = await begin();
    endReadingSpeech();
    expect(first.close).toHaveBeenCalledTimes(1);
    const next = microphone();
    jest.mocked(openMicrophone).mockResolvedValueOnce(next.session);
    await mountNext();
    expect(mountMicrophonePreflight).toHaveBeenCalledTimes(1);
    expect(next.source.startSegment).not.toHaveBeenCalled();
    readingSpeech!.start("3_1", 0);
    next.frame();
    readingSpeech!.finish("3_1", 0, 10, 5);
    await tick();
    expect(first.transcribe).toHaveBeenCalledTimes(1);
    expect(first.log.mock.calls[0][1].pageId).toMatch(/^3_1:0:/);
    endReadingSpeech();
    expect(next.close).toHaveBeenCalledTimes(1);
    await mountReadingSpeech({ ...options, microphoneCheck: {} });
    expect(mountMicrophonePreflight).toHaveBeenCalledTimes(2);
  });

  test.each(["denied", "prompt", undefined])(
    "permission %s restores the check without opening a stream",
    async (state) => {
      await begin();
      endReadingSpeech();
      query.mockResolvedValueOnce({ state });
      await mountNext();
      expect(mountMicrophonePreflight).toHaveBeenCalledTimes(2);
      expect(openMicrophone).toHaveBeenCalledTimes(1);
    },
  );

  test.each(["headset", "default"])(
    "a changed %s device needs a new check",
    async (id) => {
      await begin(microphone("default", "internal"));
      endReadingSpeech();
      const replacement = microphone(id, "external");
      jest.mocked(openMicrophone).mockResolvedValueOnce(replacement.session);
      await mountNext();
      expect(replacement.close).toHaveBeenCalledTimes(1);
      expect(mountMicrophonePreflight).toHaveBeenCalledTimes(2);
    },
  );

  test("recovering after a disconnect does not certify the replacement", async () => {
    const first = await begin();
    jest.mocked(openMicrophone).mockResolvedValueOnce(microphone().session);
    first.health("ended");
    await tick();
    endReadingSpeech();
    await mountNext();
    expect(openMicrophone).toHaveBeenCalledTimes(2);
    expect(mountMicrophonePreflight).toHaveBeenCalledTimes(2);
  });

  test.each(["timeout", "quit"])(
    "a late input is released after %s",
    async (reason) => {
      await begin();
      endReadingSpeech();
      jest.useFakeTimers();
      const late = microphone();
      let resolve!: (input: MicrophoneSession) => void;
      jest.mocked(openMicrophone).mockReturnValueOnce(
        new Promise((done) => {
          resolve = done;
        }),
      );
      const mounting = mountNext();
      await Promise.resolve();
      expect(openMicrophone).toHaveBeenCalledTimes(2);
      if (reason === "timeout") {
        jest.advanceTimersByTime(3000);
        await mounting;
      } else cancelReadingSpeech();
      resolve(late.session);
      await mounting;
      await Promise.resolve();
      expect(late.close).toHaveBeenCalledTimes(1);
      expect(mountMicrophonePreflight).toHaveBeenCalledTimes(
        reason === "timeout" ? 2 : 1,
      );
    },
  );
});

test("page two can finish before page one returns; both keep their own counts", async () => {
  const { close, source, log, frame, transcribe } = await begin();
  let resolve!: (value: unknown) => void;
  transcribe.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  expect(openMicrophone).toHaveBeenCalledTimes(1);
  expect(source.startSegment).not.toHaveBeenCalled();
  expect(createSpeechCredentialProvider).toHaveBeenCalledWith(
    "elevenlabs-batch",
    expect.anything(),
  );
  for (const index of [0, 1]) {
    readingSpeech!.start("1_1", index);
    frame();
    readingSpeech!.finish("1_1", index, 10 - index, 12);
    await new Promise((r) => setTimeout(r, 0));
  }
  expect(transcribe).toHaveBeenCalledTimes(2);
  expect(log.mock.calls[0][1]).toMatchObject({
    page: 2,
    readingPageWords: 9,
    status: "success",
  });
  endReadingSpeech();
  resolve(result);
  await new Promise((r) => setTimeout(r, 0));
  expect(log.mock.calls[1][1]).toMatchObject({
    page: 1,
    readingPageWords: 10,
    pageDurationSec: 12,
  });
  for (const [, result] of log.mock.calls)
    expect(result).not.toHaveProperty("pageWpm");
  expect(close).toHaveBeenCalledTimes(1);
});

test("an 88 s page at 48 kHz is not discarded at the old 8 MiB boundary", async () => {
  const { frame, source, transcribe, log } = await begin();
  source.stopAndDrain.mockResolvedValueOnce(counts(48000 * 88));
  readingSpeech!.start("1_1", 0);
  for (let i = 0; i < 880; i++) frame();
  readingSpeech!.finish("1_1", 0, 100, 88);
  await tick();
  expect(transcribe).toHaveBeenCalledTimes(1);
  expect(transcribe.mock.calls[0][0].size).toBe(44 + 48000 * 88 * 2);
  expect(log.mock.calls[0][1].status).toBe("success");
}, 20000);

test.each([true, false])(
  "retains raw recording measurements across mute and recovery (STT success: %s)",
  async (success) => {
    const { frame, health, log, source, transcribe } = await begin();
    if (!success) transcribe.mockRejectedValueOnce(new Error("provider"));
    const now = jest.spyOn(performance, "now").mockReturnValue(2000);
    source.stopAndDrain.mockResolvedValueOnce({
      inputSamples: 4850,
      missingSamples: 1200,
      contextInterruptedSec: 0.3,
    });
    readingSpeech!.start("1_1", 0);
    frame();
    const mic = document.querySelector(".rsvp-speech-trial-ui")!;
    now.mockReturnValue(2100);
    health("muted");
    expect(mic.getAttribute("data-phase")).toBe("unavailable");
    now.mockReturnValue(2400);
    health("ready");
    expect(mic.getAttribute("data-phase")).toBe("recording");
    now.mockReturnValue(3000);
    readingSpeech!.finish("1_1", 0, 10, 7);
    await tick();
    expect(source.stop).not.toHaveBeenCalled();
    expect(transcribe).toHaveBeenCalledTimes(1);
    const reported = log.mock.calls[0][1];
    expect(reported).toMatchObject({
      pageDurationSec: 7,
      recordingIntervalSec: 1,
      recordingSec: 0.1,
      recordingDifferencePercent: 90,
      trackMutedSec: 0.3,
      contextInterruptedSec: 0.3,
      missingInputSamples: 1200,
      sampleCountDifference: 50,
      status: success ? "success" : "providerFailed",
      speechWpm: success ? 12000 : null,
    });
    expect(reported).not.toHaveProperty("flags");
    expect(reported).not.toHaveProperty("wav");
    expect(reported).not.toHaveProperty("words");
  },
);

test.each(["hidden", "fullscreen", "skip"])(
  "%s only invalidates the interrupted page",
  async (event) => {
    const { frame, log, source, transcribe } = await begin();
    readingSpeech!.start("1_1", 0);
    frame();
    if (event === "hidden") {
      const hidden = jest
        .spyOn(document, "hidden", "get")
        .mockReturnValue(true);
      document.dispatchEvent(new Event("visibilitychange"));
      hidden.mockReturnValue(false);
      document.dispatchEvent(new Event("visibilitychange"));
    } else if (event === "fullscreen") {
      document.dispatchEvent(new Event("fullscreenchange"));
    } else readingSpeech!.skip();
    if (event !== "skip") {
      expect(
        document
          .querySelector(".rsvp-speech-trial-ui")
          ?.getAttribute("data-phase"),
      ).toBe("unavailable");
      readingSpeech!.finish("1_1", 0, 10, 5);
    }
    expect(source.stop).toHaveBeenCalledTimes(1);
    readingSpeech!.start("1_1", 1);
    frame();
    readingSpeech!.finish("1_1", 1, 8, 7);
    await tick();
    expect(openMicrophone).toHaveBeenCalledTimes(1);
    expect(source.startSegment).toHaveBeenCalledTimes(2);
    expect(transcribe).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      "[Reading speech]",
      expect.objectContaining({
        page: 2,
        status: "success",
        readingPageWords: 8,
      }),
    );
  },
);

test("the next page records immediately and can finish before the first tail arrives", async () => {
  const { frame, log, source, close, transcribe } = await begin();
  let release!: () => void;
  source.stopAndDrain.mockImplementationOnce(
    () =>
      new Promise<ReturnType<typeof counts>>((resolve) => {
        release = () => resolve(counts());
      }),
  );
  for (const index of [0, 1]) {
    readingSpeech!.start("1_1", index);
    frame();
    readingSpeech!.finish("1_1", index, 10 - index, 5);
  }
  expect(source.startSegment).toHaveBeenCalledTimes(2);
  endReadingSpeech();
  await tick();
  expect(log.mock.calls[0][1]).toMatchObject({ page: 2, status: "success" });
  expect(close).not.toHaveBeenCalled();
  release();
  await tick();
  expect(transcribe).toHaveBeenCalledTimes(2);
  expect(log.mock.calls[1][1]).toMatchObject({ page: 1, status: "success" });
  expect(close).toHaveBeenCalledTimes(1);
});

test("preflight cannot pass with a source that cannot flush its tail", async () => {
  const { source, check, close, transcribe, log } = setup();
  Reflect.deleteProperty(source, "stopAndDrain");
  expect(await check.runPreflight!({})).toEqual({
    ok: false,
    code: "microphoneUnavailable",
  });
  check.onCancel!();
  check.fallback!.proceed();
  expect(options.returnToInstructions).toHaveBeenCalledTimes(1);
  readingSpeech!.start("1_1", 0);
  readingSpeech!.finish("1_1", 0, 10, 5);
  expect(log.mock.calls[0][1]).toMatchObject({
    status: "unavailable",
    speechWpm: null,
  });
  expect(close).toHaveBeenCalledTimes(1);
  expect(source.close).toHaveBeenCalledTimes(1);
  expect(transcribe).not.toHaveBeenCalled();
});

test("two outstanding uploads do not prevent the next page from starting", async () => {
  const { frame, source, transcribe } = await begin();
  for (const i of [0, 1]) {
    readingSpeech!.start("1_1", i);
    frame();
    readingSpeech!.finish("1_1", i, 10, 5);
  }
  readingSpeech!.start("1_1", 2);
  expect(source.startSegment).toHaveBeenCalledTimes(3);
  frame();
  await tick();
  readingSpeech!.finish("1_1", 2, 10, 5);
  await tick();
  expect(transcribe).toHaveBeenCalledTimes(3);
});

test("rapid page turns with both uploads busy drain in order after the block ends", async () => {
  const { frame, transcribe, log } = await begin();
  const release: Array<(value: unknown) => void> = [];
  transcribe.mockImplementation(
    () => new Promise((resolve) => release.push(resolve)),
  );
  for (let i = 0; i < 5; i++) {
    readingSpeech!.start("1_1", i);
    frame();
    readingSpeech!.finish("1_1", i, 10 + i, 5);
  }
  endReadingSpeech();
  await tick();
  expect(transcribe).toHaveBeenCalledTimes(2);
  expect(log).not.toHaveBeenCalled();
  for (let i = 0; i < 5; i++) {
    release[i](result);
    await tick();
    expect(log.mock.calls[i][1]).toMatchObject({
      page: i + 1,
      readingPageWords: 10 + i,
      status: "success",
    });
    expect(log.mock.calls[i][1]).not.toHaveProperty("words");
  }
  expect(transcribe).toHaveBeenCalledTimes(5);
});

test.each(["quit", "pagehide"])(
  "%s cancels even a previous block's pending tail",
  async (event) => {
    const { frame, source, transcribe, close } = await begin();
    let release!: () => void;
    source.stopAndDrain.mockImplementationOnce(
      () =>
        new Promise<ReturnType<typeof counts>>((resolve) => {
          release = () => resolve(counts());
        }),
    );
    readingSpeech!.start("1_1", 0);
    frame();
    readingSpeech!.finish("1_1", 0, 10, 5);
    endReadingSpeech();
    if (event === "quit") cancelReadingSpeech();
    else window.dispatchEvent(new Event("pagehide"));
    release();
    await tick();
    expect(close).toHaveBeenCalledTimes(1);
    expect(transcribe).not.toHaveBeenCalled();
  },
);

test("a quit aborts an in-flight upload and ignores late success", async () => {
  const { frame, transcribe, log } = await begin();
  let release!: (value: unknown) => void;
  transcribe.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  readingSpeech!.start("1_1", 0);
  frame();
  readingSpeech!.finish("1_1", 0, 10, 5);
  await tick();
  const signal = transcribe.mock.calls[0][1];
  expect(signal.aborted).toBe(false);
  cancelReadingSpeech();
  expect(signal.aborted).toBe(true);
  release(result);
  await tick();
  expect(log.mock.calls[0][1]).toMatchObject({
    status: "cancelled",
    speechWpm: null,
  });
});

test.each(["granted", "prompt", "denied"])(
  "an ended input is replaced only for the next page (permission: %s)",
  async (state) => {
    const descriptor = Object.getOwnPropertyDescriptor(
      navigator,
      "permissions",
    );
    Object.defineProperty(navigator, "permissions", {
      configurable: true,
      value: { query: async () => ({ state }) },
    });
    try {
      const { frame, health, close, transcribe } = await begin();
      const replacement = microphone();
      jest.mocked(openMicrophone).mockResolvedValue(replacement.session);
      readingSpeech!.start("1_1", 0);
      frame();
      health("ended");
      await tick();
      expect(close).toHaveBeenCalledTimes(1);
      expect(replacement.source.startSegment).not.toHaveBeenCalled();
      readingSpeech!.finish("1_1", 0, 10, 5);
      readingSpeech!.start("1_1", 1);
      if (state === "granted") replacement.frame();
      readingSpeech!.finish("1_1", 1, 10, 5);
      await tick();
      expect(openMicrophone).toHaveBeenCalledTimes(state === "granted" ? 2 : 1);
      expect(transcribe).toHaveBeenCalledTimes(state === "granted" ? 1 : 0);
    } finally {
      if (descriptor)
        Object.defineProperty(navigator, "permissions", descriptor);
      else Reflect.deleteProperty(navigator, "permissions");
    }
  },
);
