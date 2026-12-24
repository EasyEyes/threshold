import { preparePageCapture } from "../components/readingSpeech/readingSpeechCapture";
import type {
  MicrophoneSession,
  MicrophoneHealthListener,
  MicrophoneAudioFrameListener,
  MicrophoneHealthState,
} from "../components/speech/microphone";

function input(rate = 48000, limit = 1000) {
  let onFrame!: MicrophoneAudioFrameListener;
  let onHealth!: MicrophoneHealthListener;
  let state: MicrophoneHealthState = "ready";
  const send = (values: number[], sampleRate = rate) =>
    onFrame({
      samples: Float32Array.from(values),
      sampleRate,
      capturedAtMs: 999,
    });
  const unsubscribe = jest.fn();
  const source = {
    start: jest.fn(),
    stop: jest.fn(),
    close: jest.fn(),
    stopAndDrain: jest.fn(async () => {
      await Promise.resolve();
      send([1]);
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
    capture: preparePageCapture(microphone, limit),
    change(s: MicrophoneHealthState) {
      state = s;
      onHealth(microphone.getHealth());
    },
  };
}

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

test.each(["muted", "ended", "disabled", "closed"] as const)(
  "a %s track invalidates even after recovery",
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
