/** @jest-environment jsdom */
import { readFileSync } from "node:fs";
import { blockInteractionInput } from "../components/interaction/inputGate";
import { disposeStudyInteractions } from "../components/interaction/termination";
import { status } from "../components/status";
import * as popup from "../components/popup";
import { createParticipantUI } from "../src/engine/participantUI";

// Keep the real popup, modality checks and study lifecycle. Isolate phrase
// loading, graphics and the runtime reader from the participant entry point.
jest.mock("../components/global", () => ({
  status: jest.requireActual("../components/status").status,
}));
jest.mock("../components/readPhrases", () => ({
  readi18nPhrases: () => "Entrée",
}));
jest.mock("../components/markdownInline", () => ({
  renderMarkdown: (text: string) => text,
}));
jest.mock("../components/utils", () => ({
  showCursor: () => document.body.classList.remove("hide-cursor"),
  hideCursor: () => document.body.classList.add("hide-cursor"),
  safeExecuteFunc: (callback?: () => void) => callback?.(),
}));
jest.mock("../parameters/paramReader.ts", () => ({
  paramReader: { read: () => false },
}));
jest.mock("../components/globalPsychoJS", () => ({}));
jest.mock("../components/fonts", () => ({}));
jest.mock("../components/showCharacterSet", () => ({}));

const keyName = "study";
const press = (key: string) => {
  const event = new KeyboardEvent("keydown", { key, cancelable: true });
  document.dispatchEvent(event);
  return event;
};
const makeKeypad = () => ({
  inUse: () => true,
  receiver: { onData: jest.fn() },
  onDataCallback: jest.fn(),
});
let container: HTMLElement;
let button: HTMLElement;
let hint: HTMLElement;

beforeEach(() => {
  jest.useFakeTimers();
  status.currentFunction = "trialRoutineEnd";
  status.terminated = false;
  status.retryThisTrialBool = true;
  [container, , hint, button] = popup.preparePopup("fr", keyName);
});

afterEach(() => {
  disposeStudyInteractions();
  document.body.replaceChildren();
  jest.useRealTimers();
});

// threshold.js starts the study on import. Execute the break branch of
// trialRoutineEnd with a one-second delay and include the bookkeeping below
// it, so a missing early return changes the observed trial state.
function runBreak() {
  const src = readFileSync("threshold.js", "utf8");
  const start = src.indexOf("// Check if trialBreak should be triggered");
  const end = src.indexOf("\n    };", start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const addData = jest.fn();
  const context = {
    // The two real canvases are checked in letterEarlyResponse.e2e.test.ts.
    renderEarlyLetterOffsetBeforePopup: jest.fn(),
    participantUI: createParticipantUI(keyName, undefined),
    status,
    currentBlockCreditForTrialBreak: 1,
    targetTask: { current: "identify" },
    thisExperimentInfo: { name: keyName },
    readi18nPhrases: () => "Break",
    rc: { language: { value: "fr" } },
    paramReader: { read: () => 1 },
    instructionsText: { trialBreak: () => "Proceed" },
    responseType: { current: 2 },
    keypad: { handler: undefined },
    Scheduler: { Event: { NEXT: "next", QUIT: "quit" } },
    psychoJS: { experiment: { addData } },
    fontSize: {},
  };
  const run = new Function(
    ...Object.keys(context),
    `return (async () => { ${src.slice(start, end)} })();`,
  );
  const settled = jest.fn();
  run(...Object.values(context)).then(settled, settled);
  return { settled, addData };
}

test("B1–B3: the delayed break advances once and preserves the scheduler's early return", async () => {
  const { settled, addData } = runBreak();
  await jest.advanceTimersByTimeAsync(999);
  expect(button.style.display).toBe("none");
  press("Enter");
  button.click();
  await jest.advanceTimersByTimeAsync(1);
  expect(settled).not.toHaveBeenCalled();
  expect(button.style.display).toBe("block");
  button.click();
  expect(press("Enter").defaultPrevented).toBe(false);
  await jest.advanceTimersByTimeAsync(0);
  expect(settled.mock.calls).toEqual([["next"]]);
  expect(addData).not.toHaveBeenCalled();
  expect(status.retryThisTrialBool).toBe(true);
});

test.each([
  ["B4", 999],
  ["B5", 1000],
] as const)(
  "%s: quitting at %i ms settles the break and prevents late input",
  async (_, elapsed) => {
    const { settled, addData } = runBreak();
    await jest.advanceTimersByTimeAsync(elapsed);
    expect(button.style.display).toBe(elapsed < 1000 ? "none" : "block");
    status.terminated = true;
    disposeStudyInteractions();
    await jest.advanceTimersByTimeAsync(0);
    expect(settled.mock.calls).toEqual([["quit"]]);
    await jest.advanceTimersByTimeAsync(1500);
    expect(container.style.display).toBe("none");
    if (elapsed < 1000) {
      expect(hint.style.display).toBe("none");
      expect(button.style.display).toBe("none");
    }
    expect(press("a").defaultPrevented).toBe(false);
    expect(press("Enter").defaultPrevented).toBe(false);
    expect(addData).not.toHaveBeenCalled();
  },
);

test("B5: cancelling a ready popup releases keyboard and keypad without Proceed", async () => {
  const keypad = makeKeypad();
  const previous = keypad.receiver.onData;
  const proceed = jest.fn();
  popup.showPopup(keyName, "Break", "Proceed");
  const done = popup.addPopupLogic(keyName, 6, proceed, keypad, "fr");
  const lateReturn = keypad.receiver.onData;
  disposeStudyInteractions();
  disposeStudyInteractions();
  expect(press("a").defaultPrevented).toBe(false);
  expect(press("Enter").defaultPrevented).toBe(false);
  button.click();
  lateReturn({ response: "return" });
  expect(proceed).not.toHaveBeenCalled();
  expect(keypad.receiver.onData).toBe(previous);
  expect(container.style.display).toBe("none");
  expect(status.currentFunction).toBe("trialRoutineEnd");
  await expect(done).resolves.toBe(false);
});

test("B6: paused input cannot dismiss a popup, resuming needs a fresh action", async () => {
  const keypad = makeKeypad();
  const proceed = jest.fn();
  popup.showPopup(keyName, "Break", "Proceed");
  const done = popup.addPopupLogic(keyName, 6, proceed, keypad, "fr");
  const resume = blockInteractionInput();
  try {
    press("Enter");
    button.click();
    keypad.receiver.onData({ response: "return" });
    expect(proceed).not.toHaveBeenCalled();
  } finally {
    resume();
  }
  expect(container.style.display).toBe("block");
  button.click();
  await expect(done).resolves.toBe(true);
  expect(proceed).toHaveBeenCalledTimes(1);
});

test("B7–B8: old keypad callbacks cannot close a repeat visit or overwrite a newer handler", async () => {
  const keypad = makeKeypad();
  const previous = keypad.receiver.onData;
  const proceed = jest.fn();
  let staleReturn: undefined | ((message: { response: string }) => void);
  for (let visit = 1; visit <= 3; visit++) {
    popup.showPopup(keyName, "Break", "Proceed", true);
    const done = popup.addPopupLogic(keyName, 3, proceed, keypad, "fr");
    staleReturn?.({ response: "return" });
    press("Enter");
    expect(container.style.display).toBe("block");
    expect(proceed).toHaveBeenCalledTimes(visit - 1);
    staleReturn = keypad.receiver.onData;
    staleReturn({ response: "Entrée" });
    expect(keypad.receiver.onData).toBe(previous);
    await expect(done).resolves.toBe(true);
  }
  popup.showPopup(keyName, "Summary", "Proceed", true);
  const summary = popup.addPopupLogic(keyName, 4, proceed, keypad, "fr");
  const nextHandler = jest.fn();
  keypad.receiver.onData = nextHandler;
  press("Enter");
  await expect(summary).resolves.toBe(true);
  expect(keypad.receiver.onData).toBe(nextHandler);
  expect(proceed).toHaveBeenCalledTimes(4);
});

test("B9: the typing-only summary leaves unrelated keys alone", async () => {
  popup.showPopup(keyName, "Summary", "Proceed", true);
  const done = popup.addPopupLogic(keyName, 0);
  expect(press("a").defaultPrevented).toBe(false);
  expect(button.style.display).toBe("none");
  expect(press("Enter").defaultPrevented).toBe(true);
  await expect(done).resolves.toBe(true);
  expect(press("Enter").defaultPrevented).toBe(false);
});

test("B7: replacing a delayed break cannot overwrite the summary on the same host", async () => {
  const { settled } = runBreak();
  popup.showPopup(keyName, "Summary", "Summary hint", true);
  const summary = popup.addPopupLogic(keyName, 0);
  await jest.advanceTimersByTimeAsync(1500);
  expect(settled.mock.calls).toEqual([["quit"]]);
  expect(hint.textContent).toBe("Summary hint");
  expect(button.style.display).toBe("none");
  press("Enter");
  await expect(summary).resolves.toBe(true);
});

test("B10: a keypad setup failure closes the popup and restores the breadcrumb", async () => {
  const keypad = makeKeypad();
  keypad.inUse = () => {
    throw new Error("keypad unavailable");
  };
  popup.showPopup(keyName, "Summary", "Proceed");
  await expect(
    popup.addPopupLogic(keyName, 6, null, keypad, "fr"),
  ).rejects.toThrow("keypad unavailable");
  expect(container.style.display).toBe("none");
  expect(status.currentFunction).toBe("trialRoutineEnd");
  expect(press("Enter").defaultPrevented).toBe(false);
});

test("B1: ignore a keypad Return during the minimum delay, then restore its original handler", async () => {
  const keypad = makeKeypad();
  const previous = keypad.receiver.onData;
  popup.showPopup(keyName, "Break", "", true, true);
  const done = popup.addPopupLogic(keyName, 3, null, keypad, "fr", {
    minimumDurationMs: 500,
    subText: "Proceed",
  });
  keypad.receiver.onData({ response: "return" });
  expect(previous).not.toHaveBeenCalled();
  expect(container.style.display).toBe("block");
  expect(container.dataset.ready).toBe("false");
  await jest.advanceTimersByTimeAsync(500);
  expect(container.dataset.ready).toBe("true");
  keypad.receiver.onData({ response: "return" });
  await expect(done).resolves.toBe(true);
  expect(keypad.receiver.onData).toBe(previous);
});

test("clicking Proceed restores focus and the cursor state of the previous view", async () => {
  const previous = document.createElement("button");
  document.body.prepend(previous);
  previous.focus();
  document.body.classList.add("hide-cursor");
  try {
    popup.showPopup(keyName, "Summary", "Proceed");
    const done = popup.addPopupLogic(keyName, 1);
    expect(document.body.classList.contains("hide-cursor")).toBe(false);
    button.focus();
    button.click();
    await done;
    expect(document.activeElement).toBe(previous);
    expect(document.body.classList.contains("hide-cursor")).toBe(true);
  } finally {
    document.body.classList.remove("hide-cursor");
  }
});

test("H3: select one renderer per run and preserve the legacy summary and rollback", async () => {
  const app = { render: jest.fn(), unmount: jest.fn() };
  const request = {
    title: "Break",
    subText: "Continue",
    responseType: 2,
    language: "fr",
    minimumDurationMs: 1,
  };
  const renderer = jest.fn(async () => ({ kind: "completed" }) as const);
  const pilots = { breakScreen: renderer };
  const ui = createParticipantUI(keyName, app, pilots);
  const replacement = jest.fn(async () => ({ kind: "terminated" }) as const);
  pilots.breakScreen = replacement;
  await expect(ui.showBreak(request)).resolves.toEqual({ kind: "completed" });
  expect(renderer).toHaveBeenCalledTimes(1);
  expect(replacement).not.toHaveBeenCalled();
  expect(container.style.display).not.toBe("block");
  const summary = ui.showBlockSummary({ ...request, title: "Summary" });
  expect(container.style.display).toBe("block");
  button.click();
  await expect(summary).resolves.toEqual({ kind: "completed" });
  const fallback = createParticipantUI(keyName, app);
  const pending = fallback.showBreak(request);
  expect(container.style.display).toBe("block");
  disposeStudyInteractions();
  await expect(pending).resolves.toEqual({ kind: "terminated" });
  expect(renderer).toHaveBeenCalledTimes(1);
});

test("B10: renderer failure is returned to the scheduler without a legacy retry", async () => {
  const error = new Error("mount failed");
  const ui = createParticipantUI(
    keyName,
    { render: jest.fn(), unmount: jest.fn() },
    {
      breakScreen: async () => {
        throw error;
      },
    },
  );
  await expect(
    ui.showBreak({
      title: "Break",
      subText: "Continue",
      language: "fr",
      responseType: 2,
      minimumDurationMs: 1000,
    }),
  ).resolves.toEqual({ kind: "failed", error });
  expect(container.style.display).not.toBe("block");
});

test("B5: stopping a summary quits before resetting the block counters", async () => {
  const source = readFileSync("threshold.js", "utf8");
  const start = source.indexOf(
    "// Proportion correct",
    source.indexOf("async function trialsLoopEnd()"),
  );
  const end = source.indexOf("// Reset trial counters", start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const context = {
    renderEarlyLetterOffsetBeforePopup: jest.fn(),
    participantUI: createParticipantUI(keyName, undefined),
    thisExperimentInfo: { name: keyName },
    status,
    replacePlaceholders: () => "75%",
    blockPercentCorrect: 75,
    rc: { language: { value: "fr" } },
    readi18nPhrases: () => "Summary",
    keypad: {},
    instructionsText: { trialBreak: () => "Proceed" },
    responseType: { current: 2 },
    Scheduler: { Event: { QUIT: "quit" } },
  };
  const run = new Function(
    ...Object.keys(context),
    `return (async () => { if (true) { ${source.slice(
      start,
      end,
    )} return "reset"; })();`,
  );
  const result = run(...Object.values(context));
  disposeStudyInteractions();
  await expect(result).resolves.toBe("quit");
});

test.each([125, 500])(
  "V5/B7: legacy fallback abandons a break at %i ms without quitting or affecting the summary",
  async (elapsed) => {
    const ui = createParticipantUI(keyName, undefined);
    const keypad = makeKeypad();
    const previous = keypad.receiver.onData;
    const request = {
      title: "Break",
      subText: "Proceed",
      responseType: 6,
      language: "fr",
      minimumDurationMs: 500,
      keypad,
    };
    const pending = ui.showBreak(request);
    const oldReturn = keypad.receiver.onData;
    await jest.advanceTimersByTimeAsync(elapsed);
    ui.restartBlock();
    expect(container.style.display).toBe("none");
    await expect(pending).resolves.toEqual({ kind: "restarted" });
    expect(keypad.receiver.onData).toBe(previous);
    expect(status.currentFunction).toBe("trialRoutineEnd");
    const summary = ui.showBlockSummary({ ...request, title: "Summary" });
    ui.restartBlock();
    oldReturn({ response: "return" });
    await jest.advanceTimersByTimeAsync(500);
    expect(container.style.display).toBe("block");
    press("Enter");
    await expect(summary).resolves.toEqual({ kind: "completed" });
  },
);
