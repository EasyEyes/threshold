import { rsvpSpeechPreflight } from "../global";
import { readi18nPhrases } from "../readPhrases";
import { renderInstructionMarkdown } from "../markdownInline.js";
import { readRsvpSpeechPhrase } from "../rsvpSpeech/rsvpSpeechPhrases";
import {
  createSpeechLevelMeter,
  createSpeechMicIcon,
  prepareRsvpSpeechTrialUi,
} from "../rsvpSpeech/rsvpSpeechUi";
import { calculateAudioSignalMetrics } from "./audioSignal";
import {
  MicrophoneError,
  openMicrophone,
  type MicrophoneSession,
  type OpenMicrophoneOptions,
} from "./microphone";
import { EnergyVoiceActivityDetector } from "./vad";

export type SpeechPreflightPhase =
  | "requestingPermission"
  | "measuringAmbient"
  | "waitingForVoice";

export type SpeechPreflightFailureCode =
  | "permissionDenied"
  | "permissionTimeout"
  | "microphoneNotFound"
  | "microphoneUnavailable"
  | "ambiguousInput"
  | "voiceNotDetected"
  | "clippedInput"
  | "unexpected";

export type SpeechPreflightResult =
  | {
      ok: true;
      sampleRate: number;
      frameDurationMs: number;
      noiseFloorAcRms: number;
      detectedVoiceAcRms: number;
    }
  | { ok: false; code: SpeechPreflightFailureCode };

export interface SpeechPreflightCopy {
  introduction: string;
  startButton: string;
  requestingPermission: string;
  measuringAmbient: string;
  waitingForVoice: string;
  success: string;
  retryButton: string;
  failures: Record<SpeechPreflightFailureCode, string>;
}

interface SpeechPreflightRuntimeOptions {
  ambientDurationMs: number;
  voiceTimeoutMs: number;
  permissionTimeoutMs: number;
  pollIntervalMs: number;
  muteRecoveryGraceMs: number;
  minimumVoiceDurationMs: number;
  speechThresholdDbAboveNoise: number;
  absoluteSpeechFloorAcRms: number;
  maximumClippedSampleRatio: number;
}

export interface RunSpeechPreflightOptions {
  signal?: AbortSignal;
  onPhaseChange?: (phase: SpeechPreflightPhase) => void;
  onInputLevel?: (
    deviceLabel: string,
    rms: number,
    ambientProgress?: number,
  ) => void;
  runtime?: Partial<SpeechPreflightRuntimeOptions>;
  openMicrophone?: (
    options?: OpenMicrophoneOptions,
  ) => Promise<MicrophoneSession>;
  now?: () => number;
  wait?: (durationMs: number, signal?: AbortSignal) => Promise<void>;
}

export interface MountRsvpSpeechPreflightOptions {
  block: number;
  language: string;
  onPassed: () => void;
  needsCheck?: boolean;
  intro?: { title?: string; text?: string; count?: string; counter?: string };
  copy?: SpeechPreflightCopy;
  runPreflight?: (
    options: RunSpeechPreflightOptions,
  ) => Promise<SpeechPreflightResult>;
}

const DEFAULT_RUNTIME_OPTIONS: SpeechPreflightRuntimeOptions = {
  ambientDurationMs: 750,
  voiceTimeoutMs: 5000,
  permissionTimeoutMs: 20000,
  pollIntervalMs: 50,
  muteRecoveryGraceMs: 1000,
  minimumVoiceDurationMs: 100,
  speechThresholdDbAboveNoise: 9,
  absoluteSpeechFloorAcRms: 0.0025,
  maximumClippedSampleRatio: 0.2,
};

export const DEFAULT_SPEECH_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  channelCount: { ideal: 1 },
  echoCancellation: { ideal: true },
  noiseSuppression: { ideal: true },
  autoGainControl: { ideal: true },
};

const PREFLIGHT_ELEMENT_ID = "rsvp-speech-preflight";

class SpeechPreflightCancelledError extends Error {
  constructor() {
    super("Speech preflight was cancelled.");
    this.name = "SpeechPreflightCancelledError";
  }
}

const throwIfAborted = (signal?: AbortSignal): void => {
  if (signal?.aborted) throw new SpeechPreflightCancelledError();
};

const defaultWait = (durationMs: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    throwIfAborted(signal);

    const handleAbort = (): void => {
      globalThis.clearTimeout(timeoutId);
      reject(new SpeechPreflightCancelledError());
    };
    const timeoutId = globalThis.setTimeout(() => {
      signal?.removeEventListener("abort", handleAbort);
      resolve();
    }, durationMs);
    signal?.addEventListener("abort", handleAbort, { once: true });
  });

const percentile = (values: number[], fraction: number): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(fraction * sorted.length) - 1),
  );
  return sorted[index];
};

const waitForUsableTrack = async (
  session: MicrophoneSession,
  config: SpeechPreflightRuntimeOptions,
  now: () => number,
  wait: (durationMs: number, signal?: AbortSignal) => Promise<void>,
  signal?: AbortSignal,
): Promise<number> => {
  const recoveryStartedAt = now();
  while (session.getHealth().state === "muted") {
    throwIfAborted(signal);
    if (now() - recoveryStartedAt >= config.muteRecoveryGraceMs) {
      throw new MicrophoneError(
        "deviceUnavailable",
        "The microphone remained muted during preflight.",
      );
    }
    await wait(config.pollIntervalMs, signal);
  }

  if (session.getHealth().state !== "ready") {
    throw new MicrophoneError(
      "deviceUnavailable",
      "The microphone stopped providing usable input during preflight.",
    );
  }
  return now() - recoveryStartedAt;
};

const waitForMicrophone = async (
  request: Promise<MicrophoneSession>,
  signal?: AbortSignal,
): Promise<MicrophoneSession> => {
  if (!signal) return request;
  throwIfAborted(signal);

  let handleAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_, reject) => {
    handleAbort = () => reject(new SpeechPreflightCancelledError());
    signal.addEventListener("abort", handleAbort, { once: true });
  });

  try {
    return await Promise.race([request, aborted]);
  } catch (error) {
    if (error instanceof SpeechPreflightCancelledError) {
      void request.then(
        (session) => session.close().catch(() => undefined),
        () => undefined,
      );
    }
    throw error;
  } finally {
    if (handleAbort) signal.removeEventListener("abort", handleAbort);
  }
};

const mapFailure = (error: unknown): SpeechPreflightFailureCode => {
  if (!(error instanceof MicrophoneError)) return "unexpected";

  switch (error.code) {
    case "permissionDenied":
      return "permissionDenied";
    case "permissionTimeout":
      return "permissionTimeout";
    case "deviceNotFound":
    case "noAudioTrack":
      return "microphoneNotFound";
    case "unsupported":
    case "deviceUnavailable":
    case "constraintsUnsupported":
    case "audioGraphUnavailable":
    case "inputEnded":
    case "sessionClosed":
      return "microphoneUnavailable";
    default:
      return "unexpected";
  }
};

export const readRsvpSpeechPreflightCopy = (
  language: string,
): SpeechPreflightCopy => ({
  introduction: readi18nPhrases("T_rsvpSpeechPreflightIntroduction", language),
  startButton: readi18nPhrases("T_rsvpSpeechPreflightStart", language),
  requestingPermission: readi18nPhrases(
    "T_rsvpSpeechPreflightRequestingPermission",
    language,
  ),
  measuringAmbient: readi18nPhrases(
    "T_rsvpSpeechPreflightMeasuringAmbient",
    language,
  ),
  waitingForVoice: readi18nPhrases(
    "T_rsvpSpeechPreflightWaitingForVoice",
    language,
  ),
  success: readi18nPhrases("T_rsvpSpeechPreflightSuccess", language),
  retryButton: readi18nPhrases("T_rsvpSpeechPreflightRetry", language),
  failures: {
    permissionDenied: readi18nPhrases(
      "T_rsvpSpeechPreflightPermissionDenied",
      language,
    ),
    permissionTimeout: readi18nPhrases(
      "T_rsvpSpeechPreflightPermissionTimeout",
      language,
    ),
    microphoneNotFound: readi18nPhrases(
      "T_rsvpSpeechPreflightMicrophoneNotFound",
      language,
    ),
    microphoneUnavailable: readi18nPhrases(
      "T_rsvpSpeechPreflightMicrophoneUnavailable",
      language,
    ),
    ambiguousInput: readi18nPhrases(
      "T_rsvpSpeechPreflightAmbiguousInput",
      language,
    ),
    voiceNotDetected: readi18nPhrases(
      "T_rsvpSpeechPreflightVoiceNotDetected",
      language,
    ),
    clippedInput: readi18nPhrases(
      "T_rsvpSpeechPreflightClippedInput",
      language,
    ),
    unexpected: readi18nPhrases(
      "T_rsvpSpeechPreflightUnexpectedError",
      language,
    ),
  },
});

export const runSpeechPreflight = async ({
  signal,
  onPhaseChange,
  onInputLevel,
  runtime,
  openMicrophone: acquireMicrophone = openMicrophone,
  now = () => performance.now(),
  wait = defaultWait,
}: RunSpeechPreflightOptions = {}): Promise<SpeechPreflightResult> => {
  const config = { ...DEFAULT_RUNTIME_OPTIONS, ...runtime };
  let session: MicrophoneSession | undefined;

  try {
    throwIfAborted(signal);
    onPhaseChange?.("requestingPermission");
    const request = acquireMicrophone({
      audioConstraints: DEFAULT_SPEECH_AUDIO_CONSTRAINTS,
      permissionTimeoutMs: config.permissionTimeoutMs,
    });
    session = await waitForMicrophone(request, signal);
    await waitForUsableTrack(session, config, now, wait, signal);

    const deviceLabel = session.track.label || "";
    const frame = new Float32Array(session.frameSize);
    const ambientLevels: number[] = [];
    let ambientZeroRatioTotal = 0;
    let ambientFrameCount = 0;

    onPhaseChange?.("measuringAmbient");
    let ambientDeadline = now() + config.ambientDurationMs;
    do {
      throwIfAborted(signal);
      ambientDeadline += await waitForUsableTrack(
        session,
        config,
        now,
        wait,
        signal,
      );
      session.readFrame(frame);
      const metrics = calculateAudioSignalMetrics(frame);
      onInputLevel?.(
        deviceLabel,
        metrics.acRms,
        1 -
          Math.max(0, ambientDeadline - now()) /
            Math.max(1, config.ambientDurationMs),
      );
      ambientLevels.push(metrics.acRms);
      ambientZeroRatioTotal += metrics.zeroSampleRatio;
      ambientFrameCount += 1;
      await wait(config.pollIntervalMs, signal);
    } while (now() < ambientDeadline);

    const noiseFloorAcRms = percentile(ambientLevels, 0.8);
    const vad = new EnergyVoiceActivityDetector({
      initialNoiseFloorRms: noiseFloorAcRms,
      absoluteSpeechFloorRms: config.absoluteSpeechFloorAcRms,
      speechThresholdDbAboveNoise: config.speechThresholdDbAboveNoise,
      minimumSpeechDurationMs: config.minimumVoiceDurationMs,
      endOfSpeechSilenceMs: 300,
      noiseFloorTimeConstantMs: 2000,
    });

    onPhaseChange?.("waitingForVoice");
    const voiceStartedAt = now();
    let voiceDeadline = voiceStartedAt + config.voiceTimeoutMs;
    let voicePausedMs = 0;
    let maximumVoiceAcRms = 0;
    let maximumClippedSampleRatio = 0;

    do {
      throwIfAborted(signal);
      const pausedMs = await waitForUsableTrack(
        session,
        config,
        now,
        wait,
        signal,
      );
      voiceDeadline += pausedMs;
      voicePausedMs += pausedMs;
      session.readFrame(frame);
      const timestampMs = now() - voiceStartedAt - voicePausedMs;
      const decision = vad.process(frame, timestampMs);
      onInputLevel?.(deviceLabel, decision.signal.acRms);
      maximumVoiceAcRms = Math.max(maximumVoiceAcRms, decision.signal.acRms);
      maximumClippedSampleRatio = Math.max(
        maximumClippedSampleRatio,
        decision.signal.clippedSampleRatio,
      );

      if (decision.speechStarted) {
        if (maximumClippedSampleRatio > config.maximumClippedSampleRatio) {
          return { ok: false, code: "clippedInput" };
        }
        return {
          ok: true,
          sampleRate: session.sampleRate,
          frameDurationMs: session.frameDurationMs,
          noiseFloorAcRms,
          detectedVoiceAcRms: maximumVoiceAcRms,
        };
      }
      await wait(config.pollIntervalMs, signal);
    } while (now() < voiceDeadline);

    const averageAmbientZeroRatio =
      ambientFrameCount === 0 ? 1 : ambientZeroRatioTotal / ambientFrameCount;
    return {
      ok: false,
      code:
        averageAmbientZeroRatio >= 0.999 && maximumVoiceAcRms === 0
          ? "ambiguousInput"
          : "voiceNotDetected",
    };
  } catch (error) {
    if (error instanceof SpeechPreflightCancelledError) throw error;
    return { ok: false, code: mapFailure(error) };
  } finally {
    await session?.close();
  }
};

interface ActivePreflightController {
  cancel: () => void;
}

let activeController: ActivePreflightController | undefined;
let checkedDeviceLabel = "";

const createSetupScreen = (language: string, counterText?: string) => {
  const root = document.createElement("section");
  root.className = "rsvp-speech-setup";
  root.lang = language;
  root.dir = "auto";
  root.tabIndex = -1;

  const panel = document.createElement("div");
  panel.className = "rsvp-speech-setup__body";
  const counter = document.createElement("span");
  counter.className = "rsvp-speech-setup__counter";
  counter.textContent = counterText ?? "";
  counter.hidden = !counterText;
  root.append(panel, counter);
  return { root, panel };
};

const createSetupBadge = () => {
  const input = document.createElement("aside");
  input.className = "rsvp-speech-setup__input";
  const icon = document.createElement("span");
  icon.className = "rsvp-speech-mic-icon";
  icon.append(createSpeechMicIcon());
  const device = document.createElement("bdi");
  const meter = createSpeechLevelMeter(10);
  const meterLabel = document.createElement("span");
  meterLabel.className = "rsvp-speech-setup__meter-label";
  input.append(icon, device, meter.element, meterLabel);
  return { input, device, meter, meterLabel };
};

const createCheckmark = () => {
  const icon = document.createElement("span");
  icon.className = "rsvp-speech-setup__check";
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "✓";
  return icon;
};

export const showRsvpSpeechPreparation = (
  language: string,
  counter?: string,
): (() => void) => {
  const message = readRsvpSpeechPhrase("T_rsvpSpeechPreparingTrial", language);
  if (!message) return () => {};
  const { root, panel } = createSetupScreen(language, counter);
  root.dataset.phase = "preparing";
  root.classList.add("rsvp-speech-preflight--preparing");
  const heading = document.createElement("h1");
  heading.className = "rsvp-speech-setup__title";
  heading.textContent = readRsvpSpeechPhrase(
    "T_rsvpSpeechPreflightSuccess",
    language,
  );
  const wait = document.createElement("div");
  wait.className = "rsvp-speech-setup__wait";
  wait.setAttribute("role", "status");
  wait.textContent = message;
  panel.append(createCheckmark(), heading, wait);
  const { input, device, meter, meterLabel } = createSetupBadge();
  device.textContent = checkedDeviceLabel;
  meter.element.hidden = meterLabel.hidden = true;
  root.append(input);
  const timer = window.setTimeout(() => document.body.append(root), 350);
  const close = (): void => {
    window.clearTimeout(timer);
    root.remove();
    window.removeEventListener("pagehide", close);
  };
  window.addEventListener("pagehide", close, { once: true });
  return close;
};

const setMessage = (
  element: HTMLElement,
  message: string,
  isError = false,
): void => {
  element.textContent = message;
  element.setAttribute("aria-live", isError ? "assertive" : "polite");
};

export const mountRsvpSpeechPreflight = ({
  block,
  language,
  onPassed,
  needsCheck = true,
  intro,
  copy = readRsvpSpeechPreflightCopy(language),
  runPreflight = runSpeechPreflight,
}: MountRsvpSpeechPreflightOptions): HTMLElement => {
  activeController?.cancel();
  document.getElementById(PREFLIGHT_ELEMENT_ID)?.remove();

  const { root: container, panel } = createSetupScreen(
    language,
    intro?.counter,
  );
  container.id = PREFLIGHT_ELEMENT_ID;
  container.dataset.phase = "intro";
  container.classList.toggle("rsvp-speech-setup--inline", !intro && needsCheck);

  const message = document.createElement("h1");
  message.id = "rsvp-speech-preflight-message";
  message.className = "rsvp-speech-setup__title";
  message.textContent = intro?.title ?? "";
  message.hidden = !intro?.title;
  const count = document.createElement("div");
  count.className = "rsvp-speech-setup__kicker";
  count.textContent = intro?.count ?? "";
  count.hidden = !intro?.count;
  const description = document.createElement("div");
  description.className = "rsvp-speech-setup__copy";
  description.innerHTML = renderInstructionMarkdown(intro?.text ?? "");
  description.hidden = !intro?.text;
  const introduction = document.createElement("p");
  introduction.className = "rsvp-speech-setup__copy";
  introduction.textContent = copy.introduction;
  introduction.hidden = !needsCheck;

  const button = document.createElement("button");
  button.type = "button";
  button.className = "rsvp-speech-setup__action";
  const proceedLabel = () => readi18nPhrases("T_proceed", language);
  button.textContent = needsCheck ? copy.startButton : proceedLabel();
  container.setAttribute("aria-label", button.textContent);

  const step = document.createElement("span");
  step.className = "rsvp-speech-setup__kicker";
  step.hidden = true;
  const progress = document.createElement("progress");
  progress.className = "rsvp-speech-setup__progress";
  progress.setAttribute("aria-labelledby", message.id);
  progress.max = 1;
  progress.value = 0;
  progress.hidden = true;

  const checkmark = createCheckmark();
  checkmark.hidden = true;
  const { input, device, meter, meterLabel } = createSetupBadge();
  meterLabel.textContent =
    readRsvpSpeechPhrase("T_rsvpSpeechPreflightInputLevel", language) ||
    (/^en(?:-|$)/i.test(language) ? "Input level" : "");
  meterLabel.hidden = !meterLabel.textContent;
  input.hidden = true;

  container.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || container.getAttribute("aria-modal") !== "true")
      return;
    event.preventDefault();
    (button.disabled || button.hidden ? container : button).focus();
  });
  panel.append(
    count,
    step,
    checkmark,
    message,
    description,
    introduction,
    progress,
    button,
  );
  container.append(input);
  document.body.appendChild(container);

  if (needsCheck) {
    rsvpSpeechPreflight.required = true;
    rsvpSpeechPreflight.status = "ready";
    rsvpSpeechPreflight.block = block;
    rsvpSpeechPreflight.lastFailureCode = undefined;
  }

  let runAbortController: AbortController | undefined;
  let cancelled = false;
  const handlePageHide = (): void => controller.cancel();

  const controller: ActivePreflightController = {
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      runAbortController?.abort();
      window.removeEventListener("pagehide", handlePageHide);
      container.remove();
      if (needsCheck && !rsvpSpeechPreflight.completed) {
        rsvpSpeechPreflight.required = false;
        rsvpSpeechPreflight.status = "cancelled";
      }
      if (activeController === controller) activeController = undefined;
    },
  };
  activeController = controller;
  window.addEventListener("pagehide", handlePageHide, { once: true });

  button.onclick = async (event): Promise<void> => {
    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
    if (cancelled || button.disabled) return;

    if (!needsCheck || rsvpSpeechPreflight.status === "checked") {
      if (needsCheck) {
        rsvpSpeechPreflight.completed = true;
        rsvpSpeechPreflight.required = false;
        rsvpSpeechPreflight.status = "passed";
        checkedDeviceLabel = device.textContent ?? "";
      }
      controller.cancel();
      onPassed();
      return;
    }

    container.classList.remove("rsvp-speech-setup--inline");
    container.dataset.phase = "permission";
    container.setAttribute("role", "dialog");
    container.setAttribute("aria-modal", "true");
    container.removeAttribute("aria-label");
    container.setAttribute("aria-labelledby", message.id);
    count.hidden = description.hidden = introduction.hidden = true;
    message.hidden = false;
    runAbortController = new AbortController();
    rsvpSpeechPreflight.status = "running";
    rsvpSpeechPreflight.lastFailureCode = undefined;
    device.textContent = "";
    meter.element.hidden = false;
    meterLabel.hidden = !meterLabel.textContent;
    button.hidden = true;
    button.disabled = true;
    container.focus();

    const offerRetry = (code: SpeechPreflightFailureCode): void => {
      container.dataset.phase = "error";
      rsvpSpeechPreflight.status = "failed";
      rsvpSpeechPreflight.lastFailureCode = code;
      setMessage(message, copy.failures[code], true);
      step.hidden = progress.hidden = input.hidden = checkmark.hidden = true;
      button.textContent = copy.retryButton;
      button.hidden = button.disabled = false;
      button.focus();
    };

    try {
      const result = await runPreflight({
        signal: runAbortController.signal,
        onPhaseChange: (phase) => {
          if (cancelled) return;
          const phaseMessage: Record<SpeechPreflightPhase, string> = {
            requestingPermission: copy.requestingPermission,
            measuringAmbient: copy.measuringAmbient,
            waitingForVoice: copy.waitingForVoice,
          };
          setMessage(message, phaseMessage[phase]);
          container.dataset.phase =
            phase === "measuringAmbient"
              ? "quiet"
              : phase === "waitingForVoice"
              ? "speak"
              : "permission";
          step.hidden = phase === "requestingPermission";
          step.textContent = `${copy.startButton} · ${
            phase === "measuringAmbient" ? "1 / 2" : "2 / 2"
          }`;
          progress.value = 0;
          progress.hidden = phase !== "measuringAmbient";
          input.hidden = phase === "requestingPermission";
          meter.update(0);
        },
        onInputLevel: (deviceLabel, rms, ambientProgress) => {
          if (cancelled) return;
          if (device.textContent !== deviceLabel)
            device.textContent = deviceLabel;
          meter.update(rms);
          if (ambientProgress !== undefined) progress.value = ambientProgress;
        },
      });
      if (cancelled) return;

      if (!result.ok) {
        offerRetry(result.code);
        return;
      }

      prepareRsvpSpeechTrialUi();
      rsvpSpeechPreflight.status = "checked";
      setMessage(message, copy.success);
      container.dataset.phase = "ready";
      checkmark.hidden = false;
      step.hidden =
        progress.hidden =
        meter.element.hidden =
        meterLabel.hidden =
          true;
      button.textContent = proceedLabel();
      button.hidden = button.disabled = false;
      button.focus();
    } catch (error) {
      if (error instanceof SpeechPreflightCancelledError || cancelled) return;
      offerRetry("unexpected");
    }
  };

  button.focus();
  return container;
};

export const cancelActiveRsvpSpeechPreflight = (): void => {
  activeController?.cancel();
};

export const isRsvpSpeechPreflightBlocking = (): boolean =>
  rsvpSpeechPreflight.required && !rsvpSpeechPreflight.completed;

export const isAutomaticSpeechResponseEnabledForBlock = (
  reader: { read: (name: string, block: number) => unknown[] },
  block: number,
): boolean =>
  reader
    .read("responseSpokenBool", block)
    .some((value) => value === true || String(value).toLowerCase() === "true");
