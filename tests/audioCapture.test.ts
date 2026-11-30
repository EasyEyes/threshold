import {
  PcmMicrophoneCapture,
  StreamingLinearResampler,
  float32ToPcm16,
} from "../components/speech/audioCapture";
import type {
  MicrophoneAudioFrameListener,
  MicrophoneHealth,
  MicrophoneSession,
} from "../components/speech/microphone";

class FakeMicrophoneSession implements MicrophoneSession {
  readonly stream = {} as MediaStream;
  readonly track = {} as MediaStreamTrack;
  readonly frameSize = 128;
  readonly sampleRate = 48000;
  readonly frameDurationMs = (this.frameSize / this.sampleRate) * 1000;
  readonly startFrameSource = jest.fn();
  readonly stopFrameSource = jest.fn();
  drainFrameSource?: () => Promise<void>;
  readonly closeFrameSource = jest.fn(() => {
    this.listener = undefined;
  });
  private listener?: MicrophoneAudioFrameListener;

  getHealth(): MicrophoneHealth {
    return {
      state: "ready",
      readyState: "live",
      enabled: true,
      muted: false,
    };
  }

  getTrackSettings(): MediaTrackSettings {
    return { sampleRate: this.sampleRate };
  }

  readFrame(): void {}

  async subscribeToAudioFrames(listener: MicrophoneAudioFrameListener) {
    this.listener = listener;
    return {
      start: this.startFrameSource,
      stop: this.stopFrameSource,
      stopAndDrain: this.drainFrameSource,
      close: this.closeFrameSource,
    };
  }

  subscribeToHealth(): () => void {
    return () => undefined;
  }

  async close(): Promise<void> {}

  emit(samples: Float32Array, capturedAtMs = 100): void {
    this.listener?.({ samples, sampleRate: this.sampleRate, capturedAtMs });
  }
}

describe("generic microphone PCM capture", () => {
  it("clips and converts normalized floating-point samples to PCM16", () => {
    expect([...float32ToPcm16(Float32Array.from([-2, -1, 0, 1, 2]))]).toEqual([
      -32768, -32768, 0, 32767, 32767,
    ]);
  });

  it("preserves streaming resampler continuity across frame boundaries", () => {
    const resampler = new StreamingLinearResampler(48000, 16000);
    const first = resampler.process(
      Float32Array.from({ length: 48 }, (_, index) => index / 100),
    );
    const second = resampler.process(
      Float32Array.from({ length: 48 }, (_, index) => (index + 48) / 100),
    );

    expect(first.length + second.length).toBe(32);
    expect(first[0]).toBeCloseTo(0);
    expect(second[0]).toBeCloseTo(0.48);
  });

  it("drops pre-onset frames and emits only while the task gate is open", async () => {
    const microphone = new FakeMicrophoneSession();
    const capture = new PcmMicrophoneCapture(microphone, {
      outputChunkDurationMs: 1,
    });
    const chunks: Int16Array[] = [];
    capture.subscribe((chunk) => chunks.push(chunk.samples));
    await capture.initialize();
    expect(microphone.startFrameSource).not.toHaveBeenCalled();

    microphone.emit(new Float32Array(48).fill(0.5));
    expect(chunks).toHaveLength(0);

    capture.start();
    expect(microphone.startFrameSource).toHaveBeenCalledTimes(1);
    microphone.emit(new Float32Array(48).fill(0.25));
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toHaveLength(16);

    capture.stop();
    expect(microphone.stopFrameSource).toHaveBeenCalledTimes(1);
    microphone.emit(new Float32Array(48).fill(0.75));
    expect(chunks).toHaveLength(1);
    await capture.close();
    expect(microphone.closeFrameSource).toHaveBeenCalledTimes(1);
  });

  it("starts local input before onset without buffering or emitting pre-onset frames", async () => {
    const microphone = new FakeMicrophoneSession();
    const capture = new PcmMicrophoneCapture(microphone, {
      outputChunkDurationMs: 1,
    });
    const chunks: Int16Array[] = [];
    capture.subscribe((chunk) => chunks.push(chunk.samples));
    await capture.initialize();

    capture.startInput();
    capture.startInput();
    expect(microphone.startFrameSource).toHaveBeenCalledTimes(1);
    microphone.emit(new Float32Array(48).fill(0.75));
    expect(chunks).toHaveLength(0);

    capture.start();
    expect(microphone.startFrameSource).toHaveBeenCalledTimes(1);
    microphone.emit(new Float32Array(48).fill(0.25));
    expect(chunks).toHaveLength(1);
    expect(Array.from(chunks[0])).toEqual(Array(16).fill(8192));
    await capture.close();
  });

  it("closes input when preparation is cancelled before the task gate opens", async () => {
    const microphone = new FakeMicrophoneSession();
    const capture = new PcmMicrophoneCapture(microphone);
    const listener = jest.fn();
    capture.subscribe(listener);
    await capture.initialize();
    capture.startInput();

    await capture.close();
    await capture.close();
    microphone.emit(new Float32Array(48));

    expect(microphone.stopFrameSource).toHaveBeenCalledTimes(1);
    expect(microphone.closeFrameSource).toHaveBeenCalledTimes(1);
    expect(listener).not.toHaveBeenCalled();
    expect(() => capture.startInput()).toThrow();
  });

  it("can stop prepared input and restart it for a later capture", async () => {
    const microphone = new FakeMicrophoneSession();
    const capture = new PcmMicrophoneCapture(microphone);
    await capture.initialize();
    capture.startInput();
    capture.stop();
    capture.stop();
    expect(microphone.stopFrameSource).toHaveBeenCalledTimes(1);

    capture.start();
    expect(microphone.startFrameSource).toHaveBeenCalledTimes(2);
    await capture.close();
    expect(microphone.stopFrameSource).toHaveBeenCalledTimes(2);
  });

  it("flushes queued tail samples after the worklet reports that it stopped", async () => {
    const microphone = new FakeMicrophoneSession();
    microphone.drainFrameSource = jest.fn(async () => {
      await Promise.resolve();
      microphone.emit(new Float32Array(12).fill(0.5));
    });
    const capture = new PcmMicrophoneCapture(microphone);
    const chunks: Int16Array[] = [];
    capture.subscribe((chunk) => chunks.push(chunk.samples));
    await capture.initialize();
    capture.start();
    microphone.emit(new Float32Array(48).fill(0.25));

    const draining = capture.stopAndDrain();
    expect(chunks).toHaveLength(0);
    await draining;

    expect(chunks.map((samples) => Array.from(samples))).toEqual([
      [...Array(16).fill(8192), ...Array(4).fill(16384)],
    ]);
    expect(microphone.stopFrameSource).not.toHaveBeenCalled();
    microphone.emit(new Float32Array(48));
    expect(chunks).toHaveLength(1);
    await capture.close();
  });

  it("uses ordinary stop when the audio frame source cannot drain", async () => {
    const microphone = new FakeMicrophoneSession();
    const capture = new PcmMicrophoneCapture(microphone);
    const listener = jest.fn();
    capture.subscribe(listener);
    await capture.initialize();
    capture.start();
    microphone.emit(new Float32Array(48));
    await capture.stopAndDrain();

    expect(microphone.stopFrameSource).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0].samples).toHaveLength(16);
    await capture.close();
  });

  it("requires initialization before starting local input", () => {
    const capture = new PcmMicrophoneCapture(new FakeMicrophoneSession());
    expect(() => capture.startInput()).toThrow();
  });
});
