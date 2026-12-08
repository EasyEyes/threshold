/** @jest-environment jsdom */

import {
  centerRsvpSpeechResponseInstructions,
  hideRsvpSpeechTrialUi,
  mountRsvpSpeechTrialUi,
  prepareRsvpSpeechTrialUi,
  updateRsvpSpeechTrialUi,
} from "../components/rsvpSpeech/rsvpSpeechUi";

afterEach(() => {
  hideRsvpSpeechTrialUi();
  document.body.replaceChildren();
  jest.restoreAllMocks();
});

it("warms a detached view, and switches the trial indicator without remounting", () => {
  const ui = () => document.querySelector<HTMLElement>(".rsvp-speech-trial-ui");
  prepareRsvpSpeechTrialUi();
  expect(ui()).toBeNull();
  mountRsvpSpeechTrialUi();
  const view = ui()!;
  expect(view.dataset.phase).toBe("standby");
  expect(view.textContent).toBe("");
  updateRsvpSpeechTrialUi("recording");
  expect(view.dataset.phase).toBe("recording");
  expect(view.querySelectorAll(".lit")).toHaveLength(0);
  updateRsvpSpeechTrialUi("responding", 0.1);
  expect(view.dataset.phase).toBe("responding");
  expect(view.querySelectorAll(".lit").length).toBeGreaterThan(0);
  updateRsvpSpeechTrialUi("finishing");
  expect(view.dataset.phase).toBe("finishing");
  expect(ui()).toBe(view);
  hideRsvpSpeechTrialUi();
  expect(ui()).toBeNull();
  mountRsvpSpeechTrialUi();
  expect(ui()?.dataset.phase).toBe("standby");
  expect(ui()?.querySelectorAll(".lit")).toHaveLength(0);
});

it("centers only the existing response instructions and restores their normal layout", () => {
  document.body.innerHTML = `
    <div id="ee-html-text-layer">
      <div data-name="instructions">Translated RSVP response text</div>
      <div data-name="instructions2">Other instructions</div>
    </div>`;
  centerRsvpSpeechResponseInstructions();
  const centered = document.querySelectorAll(".rsvp-speech-response-copy");
  expect(centered).toHaveLength(1);
  expect(centered[0].textContent).toBe("Translated RSVP response text");
  hideRsvpSpeechTrialUi();
  expect(document.querySelector(".rsvp-speech-response-copy")).toBeNull();
});

it("mounts the microphone indicator without touching the existing fixation instructions", () => {
  document.body.innerHTML =
    '<div id="ee-html-text-layer"><div data-name="instructions" style="left: 6px; top: 6px">Click the center of the cross.</div></div>';
  const instructions = document.querySelector('[data-name="instructions"]')!;
  const original = instructions.outerHTML;
  mountRsvpSpeechTrialUi();
  expect(document.querySelector(".rsvp-speech-trial-mic")).not.toBeNull();
  expect(instructions.outerHTML).toBe(original);
  hideRsvpSpeechTrialUi();
  expect(instructions.outerHTML).toBe(original);
});
