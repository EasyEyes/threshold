import { createMicrophoneIndicator } from "../speech/ui/microphoneIndicator";
import { openMicrophone, type MicrophoneSession } from "../speech/microphone";
import { runSpeechPreflight } from "../speech/microphoneCheck";
import {
  mountMicrophonePreflight,
  cancelActiveMicrophonePreflight,
} from "../speech/ui/microphonePreflight";
import {
  createSpeechCredentialProvider,
  type SpeechTokenRequestContext,
} from "../speech/speechToken";
import {
  geminiPageTranscriber,
  scribePageTranscriber,
} from "../speech/batch/transcribers";
import { preparePageCapture } from "./readingSpeechCapture";
import { READING_AUDIO_BYTES, WAV_HEADER_BYTES } from "./readingSpeechWav";
import type { PageAudio } from "./readingSpeechMetrics";

import { ReadingSpeechQueue } from "./readingSpeechQueue";
import type { ReadingSpeechSettings } from "./readingSpeechSettings";

type BlockOptions = ReadingSpeechSettings & {
  microphoneCheck: { inputId?: string };
  requestContext: () => SpeechTokenRequestContext;
  returnToInstructions: () => void;
};

// The browser's default input can refer to a different device next block.
function inputId(input: MicrophoneSession) {
  try {
    const { deviceId, groupId } = input.getTrackSettings();
    if (deviceId === "default" || deviceId === "communications")
      return groupId ? "group:" + groupId : undefined;
    return deviceId || undefined;
  } catch {
    // Unknown identity requires a new check, not a failed Reading block.
    return;
  }
}

const constraints: MediaTrackConstraints = {
  channelCount: { ideal: 1 },
  echoCancellation: { ideal: false },
  noiseSuppression: { ideal: false },
  autoGainControl: { ideal: true },
};

let attempt = 0;
// Uploads belong to the experiment, not the block owning the microphone.
const requests = new ReadingSpeechQueue();
export function flushReadingSpeech() {
  return requests.flush();
}
export let readingSpeech: ReturnType<typeof createBlock> | undefined;
export function endReadingSpeech() {
  if (!readingSpeech) return;
  readingSpeech.close();
  readingSpeech = undefined;
  if (!requests.size)
    window.removeEventListener("pagehide", cancelReadingSpeech);
}

export function cancelReadingSpeech() {
  if (!readingSpeech && !requests.size) return;
  requests.cancel();
  endReadingSpeech();
  window.removeEventListener("pagehide", cancelReadingSpeech);
}

export async function mountReadingSpeech(options: BlockOptions) {
  try {
    endReadingSpeech();
    readingSpeech = createBlock(options);
    window.addEventListener("pagehide", cancelReadingSpeech);
    await readingSpeech.mount();
  } catch {
    cancelActiveMicrophonePreflight();
    endReadingSpeech();
    console.warn("Reading speech setup unavailable");
  }
}

function createBlock({
  condition,
  language,
  provider: selected,
  speechLanguage,
  unavailable,
  microphoneCheck,
  requestContext,
  returnToInstructions,
}: BlockOptions) {
  let mic: MicrophoneSession | undefined;
  let capture: Awaited<ReturnType<typeof preparePageCapture>> | undefined;
  const drains = new Set<Promise<PageAudio>>();
  let unsubscribe: (() => void) | undefined;
  let recovering = false;
  let reopening: AbortController | undefined;
  let current:
    | { index: number; pageId: string; recording: boolean }
    | undefined;
  let closed = false;
  let enabled = false;

  const ui = createMicrophoneIndicator();
  const credentials = createSpeechCredentialProvider(selected, {
    requestContext,
  });
  const google = selected === "gemini-batch";
  const provider = google
    ? geminiPageTranscriber(credentials, speechLanguage)
    : scribePageTranscriber(
        async (signal) => (await credentials(signal)).token,
        speechLanguage,
      );

  function releaseInput() {
    unsubscribe?.();
    unsubscribe = undefined;
    const previous = capture;
    const input = mic;
    capture = undefined;
    mic = undefined;
    const release = () => {
      previous?.cancel();
      void input?.close().catch(() => {});
    };
    if (drains.size && requests.size)
      void Promise.allSettled(drains).then(release);
    else release();
  }

  function interrupt() {
    if (!current?.recording) return;
    current.recording = false;
    capture?.discard();
    ui.root.dataset.phase = "unavailable";
  }
  function visibility() {
    if (document.hidden) interrupt();
    else void recover();
  }
  function close() {
    if (closed) return;
    closed = true;
    reopening?.abort();
    interrupt();
    current = undefined;
    document.removeEventListener("visibilitychange", visibility);
    document.removeEventListener("fullscreenchange", fullscreen);
    navigator.mediaDevices?.removeEventListener("devicechange", recover);
    ui.root.remove();
    releaseInput();
  }
  function fullscreen() {
    if (!document.fullscreenElement) interrupt();
  }

  async function prepareInput(input: MicrophoneSession, signal?: AbortSignal) {
    if (closed || signal?.aborted) {
      await input.close();
      return false;
    }
    mic = input;
    try {
      const ready = await preparePageCapture(
        input,
        READING_AUDIO_BYTES - WAV_HEADER_BYTES,
        undefined,
        true,
        (available) => {
          ui.root.dataset.phase = available ? "recording" : "unavailable";
        },
      );
      if (closed || signal?.aborted || input.getHealth().state !== "ready") {
        ready.cancel();
        if (mic === input) releaseInput();
        return false;
      }
      capture = ready;
      unsubscribe = input.subscribeToHealth(({ state }) => {
        if (state !== "ended" && state !== "closed") return;
        delete microphoneCheck.inputId;
        interrupt();
        releaseInput();
        void recover();
      });
      document.addEventListener("visibilitychange", visibility);
      document.addEventListener("fullscreenchange", fullscreen);
      navigator.mediaDevices?.addEventListener("devicechange", recover);
      return true;
    } catch {
      if (mic === input) releaseInput();
      return false;
    }
  }

  async function openGrantedInput(signal?: AbortSignal) {
    const permission = await navigator.permissions?.query({
      name: "microphone" as PermissionName,
    });
    if (
      permission?.state !== "granted" ||
      closed ||
      document.hidden ||
      signal?.aborted
    )
      return;
    return openMicrophone({
      openSignal: signal,
      audioConstraints: constraints,
      permissionTimeoutMs: 20000,
    });
  }

  // Only the result of a participant's check survives a block, not the stream.
  async function reopenCheckedInput(expected: string) {
    reopening = new AbortController();
    const { signal } = reopening;
    async function reopen() {
      const input = await openGrantedInput(signal);
      if (!input) return false;
      if (
        closed ||
        signal.aborted ||
        document.hidden ||
        inputId(input) !== expected
      ) {
        await input.close();
        return false;
      }
      return prepareInput(input, signal);
    }
    // A suspended audio context can require a new participant gesture.
    let timer: number | undefined;
    const timeout = new Promise<false>((resolve) => {
      timer = window.setTimeout(() => {
        reopening?.abort();
        releaseInput();
        resolve(false);
      }, 3000);
    });
    try {
      return await Promise.race([reopen(), timeout]);
    } catch {
      return false;
    } finally {
      window.clearTimeout(timer);
      reopening = undefined;
    }
  }

  // Only replace an ended track if permission is still granted. No prompt,
  // wait or mid-page restart when a device comes back.
  async function recover() {
    if (closed || !enabled || mic || recovering || document.hidden) return;
    recovering = true;
    try {
      const input = await openGrantedInput();
      if (input) await prepareInput(input);
    } catch {
      // Another device change or page boundary can retry without blocking.
    } finally {
      recovering = false;
    }
  }
  async function submit(
    pageId: string,
    index: number,
    count: number,
    duration: number,
    audio: Promise<PageAudio>,
  ) {
    const timing = {
      pageId,
      readingPageWords: count,
      pageDurationSec: duration,
    };
    try {
      const result = await requests.enqueue(timing, audio, provider);
      console.info("[Reading speech]", {
        ...timing,
        ...result.recording,
        page: index + 1,
        model: provider.model,
        status: result.status,
        speechWpm: result.speechWpm,
        ...(result.status === "success" && {
          firstStartSec: result.firstStartSec,
          lastEndSec: result.lastEndSec,
          speechDurationSec: result.speechDurationSec,
          beforeSpeechSec: result.firstStartSec,
          afterSpeechSec: result.afterSpeechSec,
        }),
      });
    } catch {
      console.warn("[Reading speech]", pageId, "unavailable");
    } finally {
      if (!readingSpeech && !requests.size)
        window.removeEventListener("pagehide", cancelReadingSpeech);
    }
  }
  return {
    close,
    async mount() {
      if (microphoneCheck.inputId) {
        const ready = await reopenCheckedInput(microphoneCheck.inputId);
        if (closed) return;
        if (ready && capture) {
          enabled = true;
          returnToInstructions();
          return;
        }
        delete microphoneCheck.inputId;
      }
      mountMicrophonePreflight({
        language,
        // Use the full-page check with just its shared microphone instructions.
        intro: {},
        onCancel: releaseInput,
        fallback: { message: unavailable, proceed: returnToInstructions },
        onPassed: () => {
          if (closed) return;
          if (mic) microphoneCheck.inputId = inputId(mic);
          enabled = true;
          void recover();
          returnToInstructions();
        },
        async runPreflight(options) {
          let checked: MicrophoneSession | undefined;
          const result = await runSpeechPreflight({
            ...options,
            takeCheckedInput: (input) => {
              checked = input;
            },
            openMicrophone: (opts) =>
              openMicrophone({ ...opts, audioConstraints: constraints }),
          });
          if (!result.ok) return result;
          if (!checked || !(await prepareInput(checked, options.signal)))
            return { ok: false, code: "microphoneUnavailable" };
          return result;
        },
      });
    },
    start(bc: string, index: number) {
      if (closed || condition !== bc) return;
      interrupt();
      current = {
        index,
        pageId: condition + ":" + index + ":" + ++attempt,
        recording: false,
      };
      if (!enabled || document.hidden) return;
      ui.root.dataset.phase = "unavailable";
      document.body.append(ui.root);
      if (!capture) {
        void recover();
        return;
      }
      try {
        capture.start();
        current.recording = true;
        ui.root.dataset.phase = "recording";
      } catch {
        // A muted input may be ready at the next page boundary.
      }
    },
    finish(bc: string, index: number, count: number, duration: number) {
      const page = current;
      if (!page) return;
      if (bc !== condition || page.index !== index) interrupt();
      current = undefined;
      ui.root.remove();
      if (!page.recording || !capture) {
        console.info("[Reading speech]", {
          pageId: page.pageId,
          status: "unavailable",
          speechWpm: null,
        });
        return;
      }
      const drain = capture.finish();
      drains.add(drain);
      const release = () => drains.delete(drain);
      void drain.then(release, release);
      void submit(page.pageId, index, count, duration, drain);
    },
    skip() {
      interrupt();
      ui.root.remove();
      current = undefined;
    },
  };
}
