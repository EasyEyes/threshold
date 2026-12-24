import { float32ToPcm16 } from "../speech/audioCapture";
import type { MicrophoneSession } from "../speech/microphone";
import type { PageAudio } from "./readingSpeechMetrics";

function wavHeader(rate: number, samples: number) {
  const view = new DataView(new ArrayBuffer(44));
  function tag(offset: number, text: string) {
    for (let i = 0; i < text.length; i++)
      view.setUint8(offset + i, text.charCodeAt(i));
  }
  tag(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, samples * 2, true);
  return view.buffer;
}

// Single-page capture. The caller owns the session and closes it after drain.
// No audio from device checks or time spent waiting for the page is retained.
export async function preparePageCapture(
  session: MicrophoneSession,
  maxPcmBytes: number,
  onLevel?: (peak: number) => void,
) {
  const { sampleRate } = session;
  if (
    !Number.isSafeInteger(maxPcmBytes) ||
    maxPcmBytes <= 0 ||
    maxPcmBytes > 0xffffffff - 36 ||
    !Number.isSafeInteger(sampleRate) ||
    sampleRate <= 0
  )
    throw new RangeError("Invalid capture configuration.");
  const chunks: ArrayBuffer[] = [];
  let samples = 0;
  let active = false;
  let stopped = false;
  let failure: "captureGap" | "captureLimit" | undefined;
  function invalidate(status: "captureGap" | "captureLimit") {
    failure ??= status;
    chunks.length = 0;
  }
  const source = await session.subscribeToAudioFrames((frame) => {
    if (!active || failure) return;
    if (
      frame.sampleRate !== sampleRate ||
      session.getHealth().state !== "ready"
    )
      return invalidate("captureGap");
    if ((samples + frame.samples.length) * 2 > maxPcmBytes)
      return invalidate("captureLimit");
    let peak = 0;
    for (const sample of frame.samples) {
      if (!Number.isFinite(sample)) return invalidate("captureGap");
      peak = Math.max(peak, Math.abs(sample));
    }
    const pcm = float32ToPcm16(frame.samples);
    const bytes = new DataView(new ArrayBuffer(pcm.byteLength));
    for (let i = 0; i < pcm.length; i++) bytes.setInt16(i * 2, pcm[i], true);
    chunks.push(bytes.buffer);
    samples += pcm.length;
    onLevel?.(peak);
  });
  const unsubscribe = session.subscribeToHealth(({ state }) => {
    if (active && state !== "ready") invalidate("captureGap");
  });

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    active = false;
    stopped = true;
    chunks.length = 0;
    unsubscribe();
    source.close();
  }
  return {
    start() {
      if (active || stopped) throw new Error("Capture already used.");
      active = true;
      if (session.getHealth().state !== "ready") invalidate("captureGap");
      if (!failure) source.start();
    },
    cancel() {
      invalidate("captureGap");
      dispose();
    },
    async finish(): Promise<PageAudio> {
      if (!active || stopped) return { status: "captureGap" };
      stopped = true;
      try {
        // Keep accepting the partial final frame until the worklet acknowledges.
        if (!source.stopAndDrain) invalidate("captureGap");
        else if (!failure) await source.stopAndDrain();
        if (failure) return { status: failure };
        if (!samples || session.getHealth().state !== "ready")
          return { status: "captureGap" };
        const wav = new Blob([wavHeader(sampleRate, samples), ...chunks], {
          type: "audio/wav",
        });
        return { status: "captured", wav, sampleRate, samples };
      } catch {
        return { status: "captureGap" };
      } finally {
        dispose();
      }
    },
  };
}
