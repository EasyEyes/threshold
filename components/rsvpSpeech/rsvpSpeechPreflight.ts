import { rsvpSpeechPreflight } from "../global";
import {
  createCheckmark,
  createSetupBadge,
  createSetupScreen,
  mountMicrophonePreflight,
  type MicrophonePreflightOptions,
} from "../speech/ui/microphonePreflight";
import { readRsvpSpeechPhrase } from "./rsvpSpeechPhrases";
import { prepareRsvpSpeechTrialUi } from "./rsvpSpeechUi";

let checkedDeviceLabel = "";

type MountRsvpSpeechPreflightOptions = Pick<
  MicrophonePreflightOptions,
  "language" | "needsCheck" | "intro" | "copy" | "runPreflight"
> & {
  block: number;
  onPassed: () => void;
};

export const mountRsvpSpeechPreflight = ({
  block,
  onPassed,
  ...options
}: MountRsvpSpeechPreflightOptions): HTMLElement =>
  mountMicrophonePreflight({
    ...options,
    onStatus(status, failure) {
      if (status === "checked") prepareRsvpSpeechTrialUi();
      rsvpSpeechPreflight.status = status;
      if (status === "ready") {
        rsvpSpeechPreflight.required = true;
        rsvpSpeechPreflight.block = block;
      }
      if (status === "passed") rsvpSpeechPreflight.completed = true;
      if (status === "passed" || status === "cancelled")
        rsvpSpeechPreflight.required = false;
      if (status !== "cancelled") rsvpSpeechPreflight.lastFailureCode = failure;
    },
    onPassed(deviceLabel) {
      if (deviceLabel !== undefined) checkedDeviceLabel = deviceLabel;
      onPassed();
    },
  });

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

export const isAutomaticSpeechResponseEnabledForBlock = (
  reader: { read: (name: string, block: number) => unknown[] },
  block: number,
): boolean =>
  reader
    .read("responseSpokenBool", block)
    .some((value) => value === true || String(value).toLowerCase() === "true");
