export const MICROPHONE_CAPTURE_WORKLET_SOURCE = `
class EasyEyesMicrophoneCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const configuredFrameSize = options.processorOptions?.frameSize;
    this.frameSize =
      Number.isInteger(configuredFrameSize) && configuredFrameSize > 0
        ? configuredFrameSize
        : 2048;
    this.frame = new Float32Array(this.frameSize);
    this.offset = 0;
    this.capturing = false;
    this.port.onmessage = (event) => {
      if (event.data?.type === "start") {
        this.segmentId = event.data.segmentId;
        this.segmentSamples = 0;
        this.missingSamples = 0;
        this.nextFrame = undefined;
        this.frame = new Float32Array(this.frameSize);
        this.offset = 0;
        this.capturing = true;
      } else if (event.data?.type === "stop") {
        this.capturing = false;
        this.offset = 0;
      } else if (event.data?.type === "stop-and-drain") {
        this.capturing = false;
        if (this.offset > 0) {
          const tail = this.frame.slice(0, this.offset);
          this.sendFrame(tail);
        }
        this.offset = 0;
        const reply = { type: "drained", id: event.data.id };
        if (this.segmentId !== undefined) {
          reply.segmentSamples = this.segmentSamples;
          reply.missingSamples = this.missingSamples;
        }
        this.port.postMessage(reply);
      }
    };
  }

  sendFrame(samples) {
    // Streaming consumers still receive the original untagged Float32Array.
    const message = this.segmentId === undefined
      ? samples
      : { segmentId: this.segmentId, samples };
    this.port.postMessage(message, [samples.buffer]);
  }

  process(inputs, outputs) {
    const input = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    if (output) output.fill(0);
    if (!this.capturing) return true;
    if (this.segmentId !== undefined) {
      // Advance over the entire quantum, even when it has no input. This
      // counts a gap once and keeps real zero-valued samples as audio.
      const received = input?.length ?? 0;
      const frames = output?.length ?? received;
      if (this.nextFrame !== undefined && currentFrame > this.nextFrame)
        this.missingSamples += currentFrame - this.nextFrame;
      this.missingSamples += Math.max(0, frames - received);
      this.nextFrame = currentFrame + frames;
      this.segmentSamples += received;
    }
    if (!input) return true;

    let inputOffset = 0;
    while (inputOffset < input.length) {
      const count = Math.min(
        input.length - inputOffset,
        this.frameSize - this.offset,
      );
      this.frame.set(input.subarray(inputOffset, inputOffset + count), this.offset);
      this.offset += count;
      inputOffset += count;

      if (this.offset === this.frameSize) {
        const completedFrame = this.frame;
        this.sendFrame(completedFrame);
        this.frame = new Float32Array(this.frameSize);
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor(
  "easyeyes-microphone-capture",
  EasyEyesMicrophoneCaptureProcessor,
);
`;
