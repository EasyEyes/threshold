// The queue holds whole pages in RAM. The Gemini relay's smaller bound
// applies to each HTTP body (including its WAV header), not to recording.
export const READING_AUDIO_BYTES = 64 * 1024 * 1024;
export const WAV_HEADER_BYTES = 44;
export const GEMINI_WAV_BYTES = 30 * 1024 * 1024;
const maxPartSamples = (GEMINI_WAV_BYTES - WAV_HEADER_BYTES) / 2;

export interface PageRecording {
  wav: Blob;
  sampleRate: number;
  samples: number;
}

export function wavHeader(rate: number, samples: number) {
  const view = new DataView(new ArrayBuffer(WAV_HEADER_BYTES));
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

function pcmSlice(wav: Blob, start: number, end: number) {
  return wav.slice(WAV_HEADER_BYTES + start * 2, WAV_HEADER_BYTES + end * 2);
}

// Prefer a quiet 40 ms window near a balanced split to avoid cutting a word.
// No silence is removed, no samples are repeated, and no VAD alters timing.
async function splitPoint(audio: PageRecording, start: number, parts: number) {
  const { wav, samples, sampleRate } = audio;
  const center = start + Math.floor((samples - start) / parts);
  const radius = Math.floor(sampleRate / 2);
  const left = Math.max(
    center - radius,
    samples - (parts - 1) * maxPartSamples,
  );
  const right = Math.min(center + radius, start + maxPartSamples);
  const width = Math.max(1, Math.round(sampleRate * 0.04));
  if (right - left < width) return center;

  const region = new DataView(await pcmSlice(wav, left, right).arrayBuffer());
  let cut = center;
  let minEnergy = Infinity;
  for (let i = 0; i + width <= right - left; i += width) {
    let energy = 0;
    for (let j = i; j < i + width; j++)
      energy += region.getInt16(2 * j, true) ** 2;
    const candidate = left + i + Math.floor(width / 2);
    if (
      energy < minEnergy ||
      (energy === minEnergy &&
        Math.abs(candidate - center) < Math.abs(cut - center))
    ) {
      cut = candidate;
      minEnergy = energy;
    }
  }
  return cut;
}

export async function geminiWavParts(audio: PageRecording) {
  const { samples, sampleRate, wav } = audio;
  if (wav.size !== WAV_HEADER_BYTES + 2 * samples)
    throw new Error("Incomplete PCM recording.");
  const parts: PageRecording[] = [];
  let start = 0;
  while (start < samples) {
    const remaining = Math.ceil((samples - start) / maxPartSamples);
    const end =
      remaining === 1 ? samples : await splitPoint(audio, start, remaining);
    parts.push({
      samples: end - start,
      sampleRate,
      wav: new Blob(
        [wavHeader(sampleRate, end - start), pcmSlice(wav, start, end)],
        { type: "audio/wav" },
      ),
    });
    start = end;
  }
  return parts;
}
