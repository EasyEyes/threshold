import { runInNewContext } from "node:vm";
import { MICROPHONE_CAPTURE_WORKLET_SOURCE } from "../components/speech/microphoneCaptureWorkletSource";

function createWorklet() {
  const messages: unknown[] = [];
  const port = {
    onmessage: (_event: { data: unknown }) => {},
    postMessage: (message: unknown) => messages.push(message),
  };
  const scope = {
    currentFrame: 0,
    Float32Array,
    AudioWorkletProcessor: class {
      readonly port = port;
    },
    registerProcessor: (
      _name: string,
      source: new (options: unknown) => unknown,
    ) => new source({ processorOptions: { frameSize: 4 } }),
  };
  const processor = runInNewContext(
    MICROPHONE_CAPTURE_WORKLET_SOURCE,
    scope,
  ) as {
    process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
  };
  return {
    messages,
    start: (segmentId?: number) =>
      port.onmessage({ data: { type: "start", segmentId } }),
    stop: () => port.onmessage({ data: { type: "stop" } }),
    drain: (id: number) =>
      port.onmessage({ data: { type: "stop-and-drain", id } }),
    feed: (...samples: number[]) => {
      processor.process([[Float32Array.from(samples)]], []);
      scope.currentFrame += samples.length;
    },
    gap: () => {
      processor.process([[]], [[new Float32Array(128)]]);
      scope.currentFrame += 128;
    },
    short: () => {
      processor.process([[Float32Array.of(1, 2)]], [[new Float32Array(4)]]);
      scope.currentFrame += 4;
    },
    skip: () => {
      scope.currentFrame += 128;
    },
  };
}

test("stops audio and sends the exact partial frame before acknowledging the drain", () => {
  const worklet = createWorklet();
  worklet.start();
  worklet.feed(1, 2, 3, 4, 5, 6);
  worklet.drain(17);
  worklet.feed(7, 8, 9, 10);
  expect(worklet.messages).toEqual([
    Float32Array.of(1, 2, 3, 4),
    Float32Array.of(5, 6),
    { type: "drained", id: 17 },
  ]);
});

test("only segmented capture tags both full and partial frames", () => {
  const worklet = createWorklet();
  worklet.start(17);
  worklet.feed(1, 2, 3, 4, 5);
  worklet.drain(1);
  worklet.start(18);
  worklet.feed(6);
  worklet.drain(2);
  worklet.start();
  worklet.feed(7);
  worklet.drain(3);
  expect(worklet.messages).toEqual([
    { segmentId: 17, samples: Float32Array.of(1, 2, 3, 4) },
    { segmentId: 17, samples: Float32Array.of(5) },
    { type: "drained", id: 1, segmentSamples: 5, missingSamples: 0 },
    { segmentId: 18, samples: Float32Array.of(6) },
    { type: "drained", id: 2, segmentSamples: 1, missingSamples: 0 },
    Float32Array.of(7),
    { type: "drained", id: 3 },
  ]);
});

test.each(["gap", "skip"] as const)(
  "a %s counts missing input once without discarding, padding or affecting the next segment",
  (mode) => {
    const worklet = createWorklet();
    worklet.start(1);
    worklet.feed(1, 2);
    worklet[mode]();
    worklet.feed(3, 4);
    worklet.drain(1);
    worklet.start(2);
    worklet.feed(0, 0);
    worklet.feed(0, 0);
    worklet.drain(2);
    expect(worklet.messages).toEqual([
      { segmentId: 1, samples: Float32Array.of(1, 2, 3, 4) },
      { type: "drained", id: 1, segmentSamples: 4, missingSamples: 128 },
      { segmentId: 2, samples: new Float32Array(4) },
      { type: "drained", id: 2, segmentSamples: 4, missingSamples: 0 },
    ]);
  },
);

test("short, missing and skipped quanta do not overlap in the counter", () => {
  const worklet = createWorklet();
  worklet.start(17);
  worklet.short();
  worklet.skip();
  worklet.gap();
  worklet.feed(3);
  worklet.gap();
  worklet.drain(1);
  expect(worklet.messages).toEqual([
    { segmentId: 17, samples: Float32Array.of(1, 2, 3) },
    { type: "drained", id: 1, segmentSamples: 3, missingSamples: 386 },
  ]);
});

test("ordinary stop discards its partial frame; draining an empty frame adds no audio", () => {
  const worklet = createWorklet();
  worklet.start();
  worklet.feed(1, 2);
  worklet.stop();
  worklet.feed(3, 4);
  worklet.start();
  worklet.drain(2);
  expect(worklet.messages).toEqual([{ type: "drained", id: 2 }]);
});
