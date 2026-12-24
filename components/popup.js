// Prepare and show/hide popups for takeABreak, proportionCorrect, etc.

import { readi18nPhrases } from "./readPhrases";
import { canClick, canType } from "./response";
import { hideCursor, safeExecuteFunc, showCursor } from "./utils";
import { status } from "./global";
import { interactionInputIsBlocked } from "./interaction/inputGate";
import { onStudyTermination } from "./interaction/termination";
import { simulateActive } from "./simulatedState";
import { renderMarkdown } from "./markdownInline";

// The host is shared by breaks and summaries, but their input and waits are not.
const activeVisits = new WeakMap();
let nextVisitId = 0;

export const preparePopup = (L, keyName) => {
  // keyName can be 'trial-break' or 'proportion-correct'
  const wrapperEle = document.createElement("div");
  wrapperEle.id = `${keyName}-container`;
  wrapperEle.className = "popup-container";

  const backgroundEle = document.createElement("div");
  backgroundEle.id = `${keyName}-background`;
  backgroundEle.className = "popup-background";
  wrapperEle.appendChild(backgroundEle);

  const popupEle = document.createElement("div");
  popupEle.id = `${keyName}-popup`;
  popupEle.className = "popup";

  const titleEle = document.createElement("h1");
  titleEle.id = `${keyName}-title`;
  titleEle.className = "popup-title";
  // titleEle.innerHTML =
  //   "Good work! Please take a brief break to relax and blink.";
  popupEle.appendChild(titleEle);

  const subTextEle = document.createElement("p");
  subTextEle.id = `${keyName}-sub-text`;
  subTextEle.className = "popup-sub-text";
  popupEle.appendChild(subTextEle);

  const continueButtonEle = document.createElement("button");
  continueButtonEle.id = `${keyName}-continue-button`;
  continueButtonEle.className = "popup-continue-button";
  continueButtonEle.innerHTML = renderMarkdown(readi18nPhrases("T_proceed", L));
  popupEle.appendChild(continueButtonEle);

  wrapperEle.appendChild(popupEle);
  document.body.appendChild(wrapperEle);

  return [wrapperEle, titleEle, subTextEle, continueButtonEle];
};

export const showPopup = (
  keyName,
  title,
  subText,
  hideProceedButton = false,
  hideSubText = false,
) => {
  const container = document.getElementById(`${keyName}-container`);
  activeVisits.get(container)?.cancel();
  document.getElementById(`${keyName}-title`).innerHTML = renderMarkdown(title);
  const hint = document.getElementById(`${keyName}-sub-text`);
  hint.innerHTML = renderMarkdown(subText);
  hint.style.display = hideSubText ? "none" : "block";
  document.getElementById(`${keyName}-continue-button`).style.display =
    hideProceedButton ? "none" : "block";
  container.style.display = "block";
};

/**
 * A break owns its timer from the instant it opens.
 * @param {string} keyName
 * @param {number} responseType
 * @param {(() => void) | null} func
 * @param {import("./keypad").KeypadHandler | undefined} keypad
 * @param {string} L
 * @param {{ minimumDurationMs: number, subText: string }} [delay]
 * @returns {Promise<boolean>} True only for Proceed.
 */
export const addPopupLogic = async (
  keyName,
  responseType,
  func = null,
  keypad = undefined,
  L,
  delay = undefined,
) => {
  const container = document.getElementById(`${keyName}-container`);
  const button = document.getElementById(`${keyName}-continue-button`);
  const hint = document.getElementById(`${keyName}-sub-text`);
  const previousFocus = document.activeElement;
  const previousFn = status.currentFunction;
  const breadcrumb = `popup:${keyName}`;
  status.currentFunction = breadcrumb;

  return new Promise((resolve, reject) => {
    let timer;
    let receiver;
    let previousHandler;
    let restoreCursor = false;
    let ready = false;
    let finished = false;
    const visit = { id: ++nextVisitId, cancel: () => finish(false) };
    activeVisits.set(container, visit);
    container.dataset.visitId = String(visit.id);
    container.dataset.ready = "false";
    const record = simulateActive
      ? {
          id: visit.id,
          kind: delay ? "break" : "summary",
          openedAtMs: performance.now(),
        }
      : null;
    if (record) (window.__simEePopupVisits ??= []).push(record);

    const finish = (proceeded, error) => {
      if (finished) return;
      finished = true;
      activeVisits.delete(container);
      unregister();
      clearTimeout(timer);
      document.removeEventListener("keydown", handleKey);
      if (receiver && receiver.onData === handleKeypad)
        receiver.onData = previousHandler;
      if (button.onclick === proceed) button.onclick = null;
      container.dataset.ready = "false";
      container.style.display = "none";
      button.style.display = "none";
      hint.style.display = "none";
      if (status.currentFunction === breadcrumb)
        status.currentFunction = previousFn;
      if (restoreCursor) hideCursor();
      if (document.activeElement === button && previousFocus?.isConnected)
        previousFocus.focus({ preventScroll: true });
      if (record) {
        record.outcome = error
          ? "failed"
          : proceeded
          ? "completed"
          : "cancelled";
        record.disposedAtMs = performance.now();
      }
      if (error) reject(error);
      else resolve(proceeded);
    };
    const acceptsInput = () =>
      ready && !finished && !status.terminated && !interactionInputIsBlocked();
    const proceed = () => {
      if (acceptsInput()) finish(true);
    };
    const handleKey = (event) => {
      if (event.key !== "Enter" || !acceptsInput()) return;
      event.preventDefault();
      event.stopPropagation();
      proceed();
    };
    const handleKeypad = (message) => {
      if (!acceptsInput() || typeof message?.response !== "string") return;
      const key = message.response.toLowerCase();
      if (
        key === "return" ||
        key === readi18nPhrases("T_RETURN", L).toLowerCase()
      )
        proceed();
    };
    const enableProceed = () => {
      if (finished) return;
      try {
        if (delay) {
          hint.innerHTML = renderMarkdown(delay.subText);
          hint.style.display = "block";
        }
        if (canClick(responseType)) {
          restoreCursor = document.body.classList.contains("hide-cursor");
          showCursor();
          button.style.display = "block";
          button.onclick = proceed;
        }
        if (canType(responseType))
          document.addEventListener("keydown", handleKey);
        ready = true;
        container.dataset.ready = "true";
        if (record) record.readyAtMs = performance.now();
      } catch (error) {
        finish(false, error);
      }
    };

    const unregister = onStudyTermination(visit.cancel);
    if (status.terminated) return visit.cancel();
    try {
      // Keep early Return messages out of the underlying trial's input queue.
      if (keypad?.inUse(status.block)) {
        receiver = keypad.receiver;
        previousHandler = receiver.onData;
        receiver.onData = handleKeypad;
      }
      if (delay) timer = setTimeout(enableProceed, delay.minimumDurationMs);
      else enableProceed();
    } catch (error) {
      finish(false, error);
    }
  }).then((proceeded) => {
    if (proceeded) safeExecuteFunc(func);
    return proceeded;
  });
};
