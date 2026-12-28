import { preparePageCapture } from "../components/readingSpeech/readingSpeechCapture";
import type {
  MicrophoneSession,
  MicrophoneHealthListener,
  MicrophoneAudioFrameListener,
  MicrophoneHealthState,
} from "../components/speech/microphone";

function input(rate = 48000, limit = 1000, reuse = false) {
  let onFrame!: MicrophoneAudioFrameListener;
  let onHealth!: MicrophoneHealthListener;
  let state: MicrophoneHealthState = "ready";
  let segmentId: number | undefined;
  const counts = new Map<number, number>();
  const send = (values: number[], sampleRate = rate, id = segmentId) => {
    if (id !== undefined) counts.set(id, (counts.get(id) ?? 0) + values.length);
    onFrame({
      segmentId: id,
      samples: Float32Array.from(values),
      sampleRate,
      capturedAtMs: 999,
    });
  };
  const unsubscribe = jest.fn();
  const source = {
    start: jest.fn(),
    startSegment: jest.fn((id: number) => {
      segmentId = id;
    }),
    stop: jest.fn(),
    close: jest.fn(),
    stopAndDrain: jest.fn(async () => {
      const id = segmentId;
      await Promise.resolve();
      send([1], rate, id);
      return id === undefined
        ? undefined
        : {
            inputSamples: counts.get(id)!,
            missingSamples: 0,
            contextInterruptedSec: 0,
          };
    }),
  };
  const microphone = {
    sampleRate: rate,
    subscribeToAudioFrames: async (cb: MicrophoneAudioFrameListener) => {
      onFrame = cb;
      return source;
    },
    subscribeToHealth: (cb: MicrophoneHealthListener) => {
      onHealth = cb;
      return unsubscribe;
    },
    getHealth: () => ({ state }),
  } as unknown as MicrophoneSession;
  return {
    send,
    source,
    unsubscribe,
    capture: preparePageCapture(microphone, limit, undefined, reuse),
    change(s: MicrophoneHealthState) {
      state = s;
      onHealth(microphone.getHealth());
    },
  };
}

test("one checked microphone isolates adjacent pages including final tails", async () => {
  const mic = input(48000, 1000, true);
  const capture = await mic.capture;
  for (const sample of [1, -1]) {
    mic.send([0, 0]);
    capture.start();
    mic.send([sample]);
    expect(() => capture.start()).toThrow();
    const audio = await capture.finish();
    if (audio.status !== "captured") throw Error(audio.status);
    expect(audio.samples).toBe(2);
    const bytes = Buffer.from(await audio.wav.arrayBuffer());
    expect(bytes.readInt16LE(44)).toBe(sample === 1 ? 32767 : -32768);
    expect(bytes.readInt16LE(46)).toBe(32767);
  }
  capture.cancel();
  expect(mic.source.close).toHaveBeenCalledTimes(1);
});

test("a sample count difference is measured without padding or dropping the segment", async () => {
  const mic = input(48000, 1000, true);
  const capture = await mic.capture;
  capture.start();
  mic.send([1, 2]);
  mic.source.stopAndDrain.mockResolvedValueOnce({
    inputSamples: 4,
    missingSamples: 128,
    contextInterruptedSec: 0.7,
  });
  expect(await capture.finish()).toMatchObject({
    status: "captured",
    samples: 2,
    recording: {
      sampleCountDifference: 2,
      missingInputSamples: 128,
      contextInterruptedSec: 0.7,
    },
  });
  capture.start();
  mic.send([0, 0]);
  expect(await capture.finish()).toMatchObject({
    status: "captured",
    samples: 3,
    recording: {
      sampleCountDifference: 0,
      missingInputSamples: 0,
      contextInterruptedSec: 0,
    },
  });
  capture.cancel();
});

test.each(["muted", "disabled"] as const)(
  "retains samples across a temporary %s event; duration excludes pending tail",
  async (state) => {
    const mic = input(48000, 100000, true);
    const capture = await mic.capture;
    const now = jest.spyOn(performance, "now").mockReturnValue(1000);
    try {
      capture.start();
      mic.send([1]);
      now.mockReturnValue(1200);
      mic.change(state);
      mic.send([0]);
      now.mockReturnValue(1300);
      mic.change(state);
      now.mockReturnValue(1700);
      mic.change("ready");
      mic.send(new Array(23997).fill(0));
      now.mockReturnValue(2000);
      const pending = capture.finish();
      now.mockReturnValue(9500);
      const audio = await pending;
      expect(audio).toMatchObject({
        status: "captured",
        samples: 24000,
        recording: {
          recordingStartMs: 1000,
          recordingStopMs: 2000,
          recordingIntervalSec: 1,
          recordingSec: 0.5,
          recordingDifferenceSec: 0.5,
          recordingDifferencePercent: 50,
          recordedSamples: 24000,
          sampleRate: 48000,
          trackMutedSec: 0.5,
          sampleCountDifference: 0,
          missingInputSamples: 0,
        },
      });
      expect(mic.source.stop).not.toHaveBeenCalled();
    } finally {
      now.mockRestore();
      capture.cancel();
    }
  },
);

test("records signed differences and does not divide by zero on rapid page turns", async () => {
  const mic = input(48000, 100000, true);
  const capture = await mic.capture;
  const now = jest.spyOn(performance, "now").mockReturnValue(1000);
  try {
    capture.start();
    mic.send(new Array(23999).fill(0));
    now.mockReturnValue(1250);
    expect(await capture.finish()).toMatchObject({
      status: "captured",
      recording: {
        recordingSec: 0.5,
        recordingDifferenceSec: -0.25,
        recordingDifferencePercent: -100,
      },
    });
    capture.start();
    expect(await capture.finish()).toMatchObject({
      status: "captured",
      recording: { recordingDifferencePercent: null, trackMutedSec: 0 },
    });
  } finally {
    now.mockRestore();
    capture.cancel();
  }
});

test("overlapping drains route each late tail only to its own page", async () => {
  const mic = input(48000, 1000, true);
  const capture = await mic.capture;
  capture.start();
  mic.send([-1]);
  const first = capture.finish();
  capture.start();
  mic.send([0.5]);
  mic.send([-0.5], 48000, 1);
  const second = capture.finish();
  const pages = await Promise.all([first, second]);
  const pcm = await Promise.all(
    pages.map(async (page) => {
      if (page.status !== "captured") throw Error(page.status);
      const data = Buffer.from(await page.wav.arrayBuffer());
      return Array.from({ length: page.samples }, (_, i) =>
        data.readInt16LE(44 + 2 * i),
      );
    }),
  );
  expect(pcm).toEqual([
    [-32768, -16384, 32767],
    [16384, 32767],
  ]);
  capture.cancel();
});

test("a timed out segment never contributes audio to a later page", async () => {
  const mic = input(48000, 1000, true);
  const capture = await mic.capture;
  capture.start();
  mic.send([-1]);
  mic.source.stopAndDrain.mockRejectedValueOnce(new Error("timeout"));
  expect(await capture.finish()).toEqual({ status: "captureGap" });
  capture.start();
  mic.send([-1], 48000, 1);
  mic.send([1]);
  const second = await capture.finish();
  if (second.status !== "captured") throw Error(second.status);
  expect(second.samples).toBe(2);
  const data = Buffer.from(await second.wav.arrayBuffer());
  expect(data.readInt16LE(44)).toBe(32767);
  capture.cancel();
});

test.each([44100, 48000])(
  "native %i Hz, no preflight, includes drained tail once",
  async (rate) => {
    const mic = input(rate);
    const capture = await mic.capture;
    mic.send([0.99]);
    capture.start();
    mic.send([-1, 0]);
    const pending = capture.finish();
    expect(await capture.finish()).toEqual({ status: "captureGap" });
    const result = await pending;
    if (result.status !== "captured") throw Error(result.status);
    const data = Buffer.from(await result.wav.arrayBuffer());
    expect(result.samples).toBe(3);
    expect(data.subarray(0, 4).toString()).toBe("RIFF");
    expect(data.readUInt32LE(4)).toBe(data.length - 8);
    expect(data.readUInt32LE(24)).toBe(rate);
    expect(data.readUInt16LE(22)).toBe(1);
    expect(data.readUInt16LE(34)).toBe(16);
    expect(data.readUInt32LE(40)).toBe(6);
    expect([44, 46, 48].map((i) => data.readInt16LE(i))).toEqual([
      -32768, 0, 32767,
    ]);
    expect(mic.source.close).toHaveBeenCalledTimes(1);
    expect(mic.unsubscribe).toHaveBeenCalledTimes(1);
  },
);

test.each(["ended", "closed"] as const)(
  "a %s track cannot finish a recording",
  async (state) => {
    const mic = input();
    const c = await mic.capture;
    c.start();
    mic.send([0.7]);
    mic.change(state);
    mic.change("ready");
    expect(await c.finish()).toEqual({ status: "captureGap" });
    expect(mic.source.close).toHaveBeenCalled();
  },
);

test.each([
  "badRate",
  "invalidSample",
  "failedDrain",
  "cancelDuringDrain",
  "fullBuffer",
])("%s cannot return a truncated file", async (mode) => {
  const mic = input(48000, 4);
  const c = await mic.capture;
  c.start();
  mic.send(
    [mode === "invalidSample" ? NaN : 0],
    mode === "badRate" ? 44100 : 48000,
  );
  if (mode === "failedDrain")
    mic.source.stopAndDrain.mockRejectedValueOnce(new Error());
  if (mode === "fullBuffer") mic.send([0]);
  const pending = c.finish();
  if (mode === "cancelDuringDrain") c.cancel();
  expect(await pending).toEqual({
    status: mode === "fullBuffer" ? "captureLimit" : "captureGap",
  });
  expect(mic.source.close).toHaveBeenCalledTimes(1);
  expect(mic.unsubscribe).toHaveBeenCalledTimes(1);
});
