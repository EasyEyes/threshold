import { createMicrophoneIndicator } from "../speech/ui/microphoneIndicator";

type TrialUiPhase =
  | "standby"
  | "recording"
  | "responding"
  | "finishing"
  | "unavailable";

let trialUi: ReturnType<typeof createSpeechTrialUi> | undefined;

const createSpeechTrialUi = () => {
  const { root, meter } = createMicrophoneIndicator();
  const wait = document.createElement("span");
  wait.className = "rsvp-speech-trial-wait";
  root.append(wait);
  return { root, meter, nextMeterAt: 0 };
};

// Build the detached UI while the participant is reading the check result.
export const prepareRsvpSpeechTrialUi = (): void => {
  trialUi ??= createSpeechTrialUi();
};

export const mountRsvpSpeechTrialUi = (): void => {
  prepareRsvpSpeechTrialUi();
  const view = trialUi!;
  view.root.dataset.phase = "standby";
  view.nextMeterAt = 0;
  view.meter.update(0);
  document.body.append(view.root);
};

export const updateRsvpSpeechTrialUi = (
  phase: TrialUiPhase,
  level = 0,
): void => {
  const view = trialUi;
  if (!view?.root.isConnected) return;
  if (view.root.dataset.phase !== phase) view.root.dataset.phase = phase;
  if (phase !== "responding") return;
  const now = performance.now();
  if (now < view.nextMeterAt) return;
  view.nextMeterAt = now + 100;
  view.meter.update(level);
};

const responseClass = "rsvp-speech-response-copy";
const instructionSelector = '#ee-html-text-layer [data-name="instructions"]';

export const centerRsvpSpeechResponseInstructions = (): void => {
  document.querySelector(instructionSelector)?.classList.add(responseClass);
};

export const hideRsvpSpeechTrialUi = (): void => {
  if (trialUi?.root.isConnected) trialUi.root.remove();
  if (typeof document !== "undefined") {
    document
      .querySelector(`${instructionSelector}.${responseClass}`)
      ?.classList.remove(responseClass);
  }
};
