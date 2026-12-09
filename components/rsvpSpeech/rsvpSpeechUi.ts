const svgNamespace = "http://www.w3.org/2000/svg";

export const createSpeechMicIcon = (): SVGSVGElement => {
  const icon = document.createElementNS(svgNamespace, "svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "currentColor");
  icon.setAttribute("stroke-width", "1.8");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("aria-hidden", "true");
  for (const [d, off] of [
    ["M9 6a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0z", false],
    ["M6 10v2a6 6 0 0 0 12 0v-2m-6 8v3m-3 0h6", false],
    ["M4 4l16 16", true],
  ] as const) {
    const path = document.createElementNS(svgNamespace, "path");
    path.setAttribute("d", d);
    if (off) path.classList.add("rsvp-speech-mic-off");
    icon.append(path);
  }
  return icon;
};

export const createSpeechLevelMeter = (bars: number) => {
  const element = document.createElement("span");
  element.className = "rsvp-speech-meter";
  element.setAttribute("aria-hidden", "true");
  const segments = Array.from({ length: bars }, () =>
    document.createElement("i"),
  );
  element.append(...segments);
  let shown = 0;
  const update = (rms: number) => {
    const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
    const lit = Math.max(0, Math.min(bars, Math.ceil(((db + 54) / 42) * bars)));
    if (lit === shown) return;
    shown = lit;
    segments.forEach((segment, i) => segment.classList.toggle("lit", i < lit));
  };
  return { element, update };
};

type TrialUiPhase =
  | "standby"
  | "recording"
  | "responding"
  | "finishing"
  | "unavailable";

let trialUi: ReturnType<typeof createTrialUi> | undefined;

const createTrialUi = () => {
  const root = document.createElement("div");
  root.className = "rsvp-speech-trial-ui";
  root.setAttribute("aria-hidden", "true");

  const mic = document.createElement("span");
  mic.className = "rsvp-speech-trial-mic";
  const icon = document.createElement("span");
  icon.className = "rsvp-speech-mic-icon";
  icon.append(createSpeechMicIcon());
  const meter = createSpeechLevelMeter(4);
  mic.append(icon, meter.element);

  const wait = document.createElement("span");
  wait.className = "rsvp-speech-trial-wait";
  root.append(mic, wait);
  return { root, meter, nextMeterAt: 0 };
};

// Build the detached UI while the participant is reading the check result.
export const prepareRsvpSpeechTrialUi = (): void => {
  trialUi ??= createTrialUi();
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
