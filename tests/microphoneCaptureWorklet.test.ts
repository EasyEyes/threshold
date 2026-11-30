import { runInNewContext } from "node:vm";
import { MICROPHONE_CAPTURE_WORKLET_SOURCE } from "../components/speech/microphoneCaptureWorkletSource";

function createWorklet() {
  const messages: unknown[] = [];
  const port = {
    onmessage: (_event: { data: unknown }) => {},
    postMessage: (message: unknown) => messages.push(message),
  };
  const processor = runInNewContext(MICROPHONE_CAPTURE_WORKLET_SOURCE, {
    Float32Array,
    AudioWorkletProcessor: class {
      readonly port = port;
    },
    registerProcessor: (
      _name: string,
      source: new (options: unknown) => unknown,
    ) => new source({ processorOptions: { frameSize: 4 } }),
  }) as {
    process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
  };
  return {
    messages,
    start: () => port.onmessage({ data: { type: "start" } }),
    stop: () => port.onmessage({ data: { type: "stop" } }),
    drain: (id: number) =>
      port.onmessage({ data: { type: "stop-and-drain", id } }),
    feed: (...samples: number[]) =>
      processor.process([[Float32Array.from(samples)]], []),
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
