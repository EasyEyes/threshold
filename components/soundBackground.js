import JSZip from "jszip";
import { fetchMedia } from "./mediaPreload.js";
import {
  adjustSoundDbSPL,
  audioCtx,
  setWaveFormToZeroDbSPL,
} from "./soundUtils.js";
import { soundGainDBSPL, status } from "./global.js";
import { paramReader } from "../parameters/paramReader.ts";
import {
  matchingSoundBackgroundArchiveEntries,
  parseSoundBackground,
  parseSoundBackgroundDuring,
  soundBackgroundGainDb,
  soundBackgroundMediaPath,
} from "./soundBackgroundRef.ts";

// Cache promises, not just completed buffers, so concurrent conditions cannot
// decode the same required sound twice. Rejected promises are evicted.
const bufferPromises = new Map();
const archivePromises = new Map();
let source = null;
let gain = null;
let token = 0;
let phase = "preStimulus";
let during = parseSoundBackgroundDuring("");

// Ramping avoids a click when the sound switches on or off.
const RAMP_SEC = 0.01;
const applyPhase = () => {
  if (!gain) return;
  const now = audioCtx.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(during.has(phase) ? 1 : 0, now + RAMP_SEC);
};

/** Call as the trial moves to preStimulus, stimulus, or response. */
export const setSoundBackgroundPhase = (next) => {
  if (phase === next) return;
  phase = next;
  applyPhase();
};

/** Switch phase after delaySec, unless this trial has ended by then. */
export const scheduleSoundBackgroundPhase = (next, delaySec) => {
  if (!Number.isFinite(delaySec)) return;
  const mine = token;
  setTimeout(() => {
    if (mine === token) setSoundBackgroundPhase(next);
  }, delaySec * 1000);
};

const cachedPromise = (cache, key, create) => {
  const cached = cache.get(key);
  if (cached) return cached;
  const promise = create();
  cache.set(key, promise);
  promise.catch(() => cache.delete(key));
  return promise;
};

const loadArchive = (ref) => {
  const path = soundBackgroundMediaPath(ref);
  return cachedPromise(archivePromises, path, async () => {
    const response = await fetchMedia(path);
    return new JSZip().loadAsync(await response.arrayBuffer());
  });
};

const bufferKey = (ref) =>
  `${ref.kind}:${soundBackgroundMediaPath(ref)}:${ref.file}`;

const loadBuffer = (ref) => {
  const key = bufferKey(ref);
  return cachedPromise(bufferPromises, key, async () => {
    let arrayBuffer;
    if (ref.kind === "loose") {
      const response = await fetchMedia(soundBackgroundMediaPath(ref));
      arrayBuffer = await response.arrayBuffer();
    } else {
      const zip = await loadArchive(ref);
      const matches = matchingSoundBackgroundArchiveEntries(
        Object.keys(zip.files),
        ref.file,
      );
      const archivePath = soundBackgroundMediaPath(ref);
      if (matches.length === 0)
        throw new Error(
          `soundBackground: ${ref.file} was not found in ${archivePath}`,
        );
      if (matches.length > 1)
        throw new Error(
          `soundBackground: ambiguous archive member ${ref.file} in ${archivePath}`,
        );
      arrayBuffer = await zip.files[matches[0]].async("arraybuffer");
    }
    // A rejected decode rejects preload: a study must never silently run
    // without its required background-sound manipulation.
    return audioCtx.decodeAudioData(arrayBuffer.slice(0));
  });
};

const requiredReferences = (values) => {
  const refs = [];
  for (const value of Array.isArray(values) ? values : [values]) {
    if (typeof value !== "string" || !value.trim()) continue;
    const ref = parseSoundBackground(value);
    if (!ref)
      throw new Error(`soundBackground: invalid audio reference ${value}`);
    refs.push(ref);
  }
  return refs;
};

export const preloadSoundBackgrounds = async (reader) => {
  let values = [];
  try {
    values = reader.read("soundBackground", "__ALL_BLOCKS__");
  } catch {
    return;
  }
  await Promise.all(requiredReferences(values).map((ref) => loadBuffer(ref)));
};

const scaledBuffer = (audioBuffer, gainDb) => {
  const out = audioCtx.createBuffer(
    audioBuffer.numberOfChannels,
    audioBuffer.length,
    audioBuffer.sampleRate,
  );
  for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
    const samples = Array.from(audioBuffer.getChannelData(c));
    setWaveFormToZeroDbSPL(samples);
    adjustSoundDbSPL(samples, gainDb);
    out.copyToChannel(Float32Array.from(samples), c);
  }
  return out;
};

export const beginSoundBackground = async () => {
  endSoundBackground();
  const mine = token;
  phase = "preStimulus";
  during = parseSoundBackgroundDuring(
    paramReader.read("soundBackgroundDuring", status.block_condition),
  );
  const value = paramReader.read("soundBackground", status.block_condition);
  const [ref] = requiredReferences(value);
  if (!ref) return;
  const audioBuffer = await loadBuffer(ref);
  const desired = paramReader.read(
    "soundBackgroundDBSPL",
    status.block_condition,
  );
  const played = scaledBuffer(
    audioBuffer,
    soundBackgroundGainDb(desired, soundGainDBSPL.current),
  );
  if (mine !== token) return;
  if (audioCtx.state === "suspended") void audioCtx.resume();
  const next = audioCtx.createBufferSource();
  next.buffer = played;
  next.loop = true;
  const nextGain = audioCtx.createGain();
  nextGain.gain.value = 0;
  next.connect(nextGain);
  nextGain.connect(audioCtx.destination);
  next.start();
  if (mine !== token) {
    try {
      next.stop();
    } catch {
      // The trial already ended.
    }
    next.disconnect();
    nextGain.disconnect();
    return;
  }
  source = next;
  gain = nextGain;
  applyPhase();
};

export const endSoundBackground = () => {
  token++;
  if (!source) return;
  try {
    source.stop();
  } catch {
    // Already stopped.
  }
  try {
    source.disconnect();
    gain?.disconnect();
  } catch {
    // Already disconnected.
  }
  source = null;
  gain = null;
};
