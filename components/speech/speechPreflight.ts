import { rsvpSpeechPreflight } from "../global";
import { readi18nPhrases } from "../readPhrases";
import { renderInstructionMarkdown } from "../markdownInline.js";
import { readRsvpSpeechPhrase } from "../rsvpSpeech/rsvpSpeechPhrases";
import {
  createSpeechLevelMeter,
  createSpeechMicIcon,
  prepareRsvpSpeechTrialUi,
} from "../rsvpSpeech/rsvpSpeechUi";
import {
  runSpeechPreflight,
  SpeechPreflightCancelledError,
  type RunSpeechPreflightOptions,
  type SpeechPreflightFailureCode,
  type SpeechPreflightPhase,
  type SpeechPreflightResult,
} from "./microphoneCheck";
export {
  DEFAULT_SPEECH_AUDIO_CONSTRAINTS,
  runSpeechPreflight,
  type RunSpeechPreflightOptions,
  type SpeechPreflightFailureCode,
  type SpeechPreflightPhase,
  type SpeechPreflightResult,
} from "./microphoneCheck";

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

const PREFLIGHT_ELEMENT_ID = "rsvp-speech-preflight";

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
