/** @jest-environment jsdom */
import { act, fireEvent, screen, within } from "@testing-library/react";
import Swal from "sweetalert2";
import {
  showFullscreenPauseOverlay,
  initFullscreenPauseOverlay,
} from "../components/fullscreenPause";
import {
  startInteractionObservation,
  stopInteractionObservation,
} from "../components/interaction/observation";
import {
  interactionInputIsBlocked,
  blockInteractionInput,
} from "../components/interaction/inputGate";
import { disposeStudyInteractions } from "../components/interaction/termination";
import { status } from "../components/status";
import { preparePopup } from "../components/popup";
import { mountParticipantApp, type ParticipantApp } from "../src/app/bootstrap";
import { createParticipantUI } from "../src/engine/participantUI";
import { showReactBreak } from "../src/features/break/showReactBreak";

jest.mock("../components/global", () => ({
  rc: {},
  status: jest.requireActual("../components/status").status,
}));
jest.mock("../components/readPhrases", () => ({
  readi18nPhrases: (key: string, language: string) =>
    ({
      T_RETURN: "Entrée",
      T_proceed: "Continuer",
      EE_LanguageDirection: language === "fa" ? "RTL" : "LTR",
    })[key],
}));
jest.mock("../components/utils", () => ({
  isFullscreen: () => false,
  setupFullscreenMonitoring: jest.fn(),
  showCursor: () => document.body.classList.remove("hide-cursor"),
  hideCursor: () => document.body.classList.add("hide-cursor"),
  safeExecuteFunc: (callback?: () => void) => callback?.(),
}));
jest.mock("../parameters/paramReader.ts", () => ({
  paramReader: { read: () => false },
}));
jest.mock("../components/globalPsychoJS", () => ({
  psychoJS: {
    eventManager: { clearKeys: jest.fn() },
    experiment: { addData: jest.fn() },
  },
}));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));
jest.mock("../components/lifetime", () => ({
  quitPsychoJS: () => {
    jest.requireActual("../components/status").status.terminated = true;
    jest
      .requireActual("../components/interaction/termination")
      .disposeStudyInteractions();
  },
  reasonPreservingCompatibilityRejection: (reason: string) => reason,
  splitTerminationColumns: (error: string) => ({ error, unmetNeeds: "" }),
  terminationProgressSuffix: () => "",
}));
jest.mock("../components/fonts", () => ({}));
jest.mock("../components/showCharacterSet", () => ({}));

let app: ParticipantApp;
let ui: ReturnType<typeof createParticipantUI>;
let host: HTMLElement;
let previous: HTMLButtonElement;
let legacy: HTMLElement;
const request = {
  title: "<strong>Pause</strong>",
  subText: "Appuyez sur Entrée",
  language: "fr",
  responseType: 2,
  minimumDurationMs: 500,
};
function start(responseType = 2, keypad?: any, language = "fr") {
  let result!: ReturnType<typeof ui.showBreak>;
  act(() => {
    result = ui.showBreak({ ...request, responseType, keypad, language });
  });
  return result;
}
const makeKeypad = () => ({
  inUse: () => true,
  receiver: { onData: jest.fn() },
});
const advance = (time = 500) => act(() => jest.advanceTimersByTime(time));
const enter = () => fireEvent.keyDown(document, { key: "Enter" });
beforeEach(() => {
  jest.useFakeTimers();
  status.terminated = false;
  status.currentFunction = "trialRoutineEnd";
  previous = document.createElement("button");
  host = document.createElement("div");
  document.body.append(previous, host);
  previous.focus();
  document.body.classList.add("hide-cursor");
  [legacy] = preparePopup("fr", "study");
  act(() => {
    app = mountParticipantApp(host)!;
  });
  ui = createParticipantUI("study", app, { breakScreen: showReactBreak });
});
afterEach(() => {
  act(() => {
    disposeStudyInteractions();
    app.unmount();
  });
  document.body.replaceChildren();
  document.body.classList.remove("hide-cursor");
  jest.useRealTimers();
});

test("B1–B3: a committed dialog waits, accepts one action, and leaves the legacy summary usable", async () => {
  const result = start();
  const dialog = screen.getByRole("dialog", { name: "Pause" });
  expect(dialog.querySelector("strong")?.textContent).toBe("Pause");
  expect(dialog.lang).toBe("fr");
  expect(document.activeElement).toBe(dialog);
  expect(legacy.style.display).not.toBe("block");
  advance(499);
  enter();
  expect(within(dialog).queryByRole("button")).toBeNull();
  expect(dialog.textContent).toBe("Pause");
  advance(1);
  expect(within(dialog).getByText(request.subText)).toBeTruthy();
  const button = within(dialog).getByRole("button", { name: "Continuer" });
  expect(document.body.classList.contains("hide-cursor")).toBe(false);
  button.focus();
  fireEvent.click(button);
  expect(enter()).toBe(true);
  expect(host.childElementCount).toBe(0);
  expect(document.activeElement).toBe(previous);
  expect(document.body.classList.contains("hide-cursor")).toBe(true);
  await expect(result).resolves.toEqual({ kind: "completed" });
  const summary = ui.showBlockSummary({ ...request, title: "Summary" });
  fireEvent.click(button);
  expect(legacy.style.display).toBe("block");
  expect(enter()).toBe(false);
  await expect(summary).resolves.toEqual({ kind: "completed" });
  expect(status.currentFunction).toBe("trialRoutineEnd");
});

test.each([499, 500])(
  "B4/B5: termination at %i ms restores input, keeps the app and never proceeds",
  async (ms) => {
    const keypad = makeKeypad();
    const original = keypad.receiver.onData;
    const result = start(6, keypad);
    const late = keypad.receiver.onData;
    advance(ms);
    status.terminated = true;
    act(() => {
      disposeStudyInteractions();
      disposeStudyInteractions();
    });
    advance(1000);
    late({ response: "return" });
    expect(keypad.receiver.onData).toBe(original);
    expect(enter()).toBe(true);
    expect(host.childElementCount).toBe(0);
    await expect(result).resolves.toEqual({ kind: "terminated" });
    act(() => app.render(<button>Debrief</button>));
    expect(within(host).getByRole("button").textContent).toBe("Debrief");
  },
);

test("B6: elapsed time includes a pause but the same visit requires a fresh action", async () => {
  const keypad = makeKeypad();
  const result = start(6, keypad);
  const dialog = screen.getByRole("dialog");
  const resume = blockInteractionInput();
  try {
    advance();
    fireEvent.click(within(dialog).getByRole("button"));
    enter();
    keypad.receiver.onData({ response: "return" });
  } finally {
    resume();
  }
  fireEvent.keyDown(document, { key: "Enter", repeat: true });
  expect(screen.getByRole("dialog")).toBe(dialog);
  expect(enter()).toBe(false);
  await expect(result).resolves.toEqual({ kind: "completed" });
});

test("B7/B8: replaced and early keypad callbacks cannot advance the new visit", async () => {
  const keypad = makeKeypad();
  const original = keypad.receiver.onData;
  const ids = new Set<string | undefined>();
  let result = start(3, keypad);
  for (let n = 0; n < 3; n++) {
    const stale = keypad.receiver.onData;
    const next = start(3, keypad);
    await expect(result).resolves.toEqual({ kind: "terminated" });
    result = next;
    ids.add(
      host.querySelector<HTMLElement>("[data-visit-id]")?.dataset.visitId,
    );
    keypad.receiver.onData({ response: "return" });
    advance();
    stale({ response: "return" });
    enter();
    keypad.receiver.onData({ response: "other" });
    expect(within(host).queryByRole("button")).toBeNull();
    expect(within(host).getByRole("dialog")).toBeTruthy();
  }
  expect(ids.size).toBe(3);
  expect(original).not.toHaveBeenCalled();
  act(() => {
    keypad.receiver.onData({ response: "Entrée" });
  });
  await expect(result).resolves.toEqual({ kind: "completed" });
  expect(keypad.receiver.onData).toBe(original);
});

test("B9: typing-only shows a localized RTL hint, leaves unrelated keys alone and restores direction on reuse", async () => {
  const first = start(0, undefined, "fa");
  advance();
  const dialog = screen.getByRole("dialog");
  expect(dialog.dir).toBe("rtl");
  expect(dialog.lang).toBe("fa");
  expect(within(dialog).queryByRole("button")).toBeNull();
  expect(within(dialog).getByText(request.subText)).toBeTruthy();
  expect(fireEvent.keyDown(document, { key: "a" })).toBe(true);
  expect(enter()).toBe(false);
  await expect(first).resolves.toEqual({ kind: "completed" });
  const second = start(1);
  advance();
  expect(enter()).toBe(true);
  expect(screen.getByRole("dialog").dir).toBe("ltr");
  fireEvent.click(within(host).getByRole("button"));
  await expect(second).resolves.toEqual({ kind: "completed" });
});

test("B10: failed mount releases the keypad and a missing input source fails without waiting", async () => {
  const keypad = makeKeypad();
  const original = keypad.receiver.onData;
  const error = new Error("render failed");
  jest.spyOn(app, "render").mockImplementationOnce(() => {
    throw error;
  });
  await expect(start(6, keypad)).resolves.toEqual({ kind: "failed", error });
  expect(keypad.receiver.onData).toBe(original);
  expect(status.currentFunction).toBe("trialRoutineEnd");
  await expect(start(3, { inUse: () => true })).resolves.toMatchObject({
    kind: "failed",
  });
  expect(enter()).toBe(true);
  expect(host.childElementCount).toBe(0);
});

test("B11: termination during mount and repeated quit leave no timer or success callback", async () => {
  const render = app.render;
  jest.spyOn(app, "render").mockImplementationOnce((screen) => {
    render(screen);
    status.terminated = true;
    disposeStudyInteractions();
  });
  await expect(start()).resolves.toEqual({ kind: "terminated" });
  await expect(start()).resolves.toEqual({ kind: "terminated" });
  advance(1000);
  expect(host.childElementCount).toBe(0);
  expect(enter()).toBe(true);
});

test("B5/B7: unmount cancels the visit and preserves a newer receiver", async () => {
  const keypad = makeKeypad();
  const result = start(6, keypad);
  advance();
  const replacement = jest.fn();
  keypad.receiver.onData = replacement;
  act(() => app.unmount());
  await expect(result).resolves.toEqual({ kind: "terminated" });
  expect(enter()).toBe(true);
  expect(keypad.receiver.onData).toBe(replacement);
});

test("B11: keypad Return cannot dismiss the break while Quit awaits feedback", async () => {
  const keypad = makeKeypad();
  const result = start(6, keypad);
  advance();
  let confirm!: () => void;
  const feedback = new Promise((resolve) => {
    confirm = () => resolve({ isConfirmed: true, value: "" });
  });
  (Swal.fire as jest.Mock).mockReturnValueOnce(feedback);
  startInteractionObservation({
    enabled: true,
    managed: true,
    rc: {},
    window,
    document,
  });
  try {
    initFullscreenPauseOverlay();
    showFullscreenPauseOverlay();
    fireEvent.click(
      document.querySelector("#ee-interaction-pause [data-action=quit]")!,
    );
    expect(Swal.fire).toHaveBeenCalledTimes(1);
    act(() => {
      keypad.receiver.onData({ response: "return" });
    });
    expect(host.querySelector("[role=dialog]")).not.toBeNull();
  } finally {
    await act(async () => {
      confirm();
      await feedback;
    });
    stopInteractionObservation();
  }
  expect(interactionInputIsBlocked()).toBe(false);
  await expect(result).resolves.toEqual({ kind: "terminated" });
  expect(host.childElementCount).toBe(0);
});

test("B7: restarting the block releases an active break without quitting or dismissing a later summary", async () => {
  const result = start();
  advance(125);
  act(() => ui.restartBlock());
  expect(host.childElementCount).toBe(0);
  await expect(result).resolves.toEqual({ kind: "restarted" });
  const summary = ui.showBlockSummary({ ...request, title: "Summary" });
  advance();
  ui.restartBlock();
  expect(legacy.style.display).toBe("block");
  enter();
  await expect(summary).resolves.toEqual({ kind: "completed" });
});
