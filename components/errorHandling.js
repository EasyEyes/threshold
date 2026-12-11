import { psychoJS } from "./globalPsychoJS.js";
import { status, rc } from "./global";
import { quitPsychoJS } from "./lifetime.js";
import { showCursor } from "./utils.js";
import { exitPageMode } from "./pageMode";
import * as sentry from "./sentry";
import { simulateActive, setEEState } from "./simulatedState";
import Swal from "sweetalert2";
import { buildErrorContext } from "./errorContext.js";
import { formatErrorContextAsText } from "./runtimeErrorMessage.js";
import { setRcBoundaryWarningHandler } from "./multiple-displays/utils.ts";
import { serializeError } from "../psychojs/src/util/errorSerialization.js";

// Where the trial counter used by error reports lives; re-exported so callers
// keep importing it from here.
export { setActiveBlock, setActiveTrial } from "./errorContext.js";

/**
 * Check if an error contains any useful diagnostic content.
 * Covers: Error objects with message/stack, string errors, and explicit message/stack args.
 * @param {unknown} error - The error value (could be Error, string, object, etc.)
 * @param {string} message - Pre-extracted message string
 * @param {string} stack - Pre-extracted stack string
 * @returns {boolean} True if there's any diagnostic content
 */
const hasErrorContent = (error, message = "", stack = "") => {
  // Error objects with message or stack
  if (error && typeof error === "object" && (error.message || error.stack))
    return true;
  // Non-empty extracted message
  if (message && message.trim()) return true;
  // Non-empty extracted stack
  if (stack && stack.trim()) return true;
  // String errors
  if (error && typeof error === "string" && error.trim()) return true;
  // Non-standard error objects with useful string representation
  if (
    error &&
    typeof error === "object" &&
    !(
      typeof PromiseRejectionEvent !== "undefined" &&
      error instanceof PromiseRejectionEvent
    ) &&
    String(error) !== "[object Object]"
  )
    return true;
  return false;
};

/**
 * Get a descriptive string from any error value, even non-Error rejections.
 * @param {unknown} error - The error value
 * @returns {string} A human-readable description
 */
const describeError = (error) => {
  if (!error) return "Unknown error (falsy value)";
  if (error instanceof Error) return error.message || error.toString();
  if (typeof error === "string") return error;
  if (typeof error === "number" || typeof error === "boolean")
    return String(error);
  // For objects, try to get a meaningful description
  if (typeof error === "object") {
    if (error.message) return String(error.message);
    const str = String(error);
    if (str !== "[object Object]") return str;
    try {
      return JSON.stringify(error);
    } catch {
      return "Unknown error object";
    }
  }
  return String(error);
};

/** An Error, or an error that lost its prototype on the way here (JSON,
 *  postMessage, another realm): a non-empty string `message` is the mark. */
const isErrorLike = (value) => {
  if (value instanceof Error) return true;
  return (
    !!value &&
    typeof value === "object" &&
    typeof value.message === "string" &&
    value.message.trim() !== ""
  );
};

/**
 * The cause inside a psychojs `{ origin, context, error }` rejection, when
 * it carries one (an error, or a non-empty string); otherwise null. The
 * envelope itself has neither message nor stack, so it reads as empty.
 * @param {unknown} reason - The rejection value
 * @returns {object | string | null}
 */
const rejectionCause = (reason) => {
  if (!reason || typeof reason !== "object") return null;
  const cause = reason.error;
  if (isErrorLike(cause)) return cause;
  return typeof cause === "string" && cause.trim() ? cause : null;
};

/**
 * Human text for a rejection: the cause's message, then where it was thrown.
 * @param {unknown} reason - The rejection value
 * @param {string} fallback - Text for any non-envelope rejection
 * @returns {string}
 */
const describeRejection = (reason, fallback) => {
  const cause = rejectionCause(reason);
  if (cause === null) return fallback;
  const text = isErrorLike(cause)
    ? cause.message || describeError(cause)
    : cause;
  const site = [reason.origin, reason.context].filter(Boolean).join(" — ");
  return site ? `${text} [${site}]` : text;
};

/**
 * Capture a synthetic stack trace for non-Error rejections.
 * This provides at least the location where the error was caught.
 * @returns {string} A stack trace string
 */
const captureSyntheticStack = () => {
  try {
    return new Error("Captured at unhandled rejection handler").stack || "";
  } catch {
    return "";
  }
};

/*
 * Last crash's specifics, remembered when a global error/rejection/dialog
 * error is caught, so BOTH the crash row's `error` cell (full JSON) and the
 * final quit row's `error` cell can carry a specific label
 * `_crash:<currentFunction>:<ErrorType>:<topStackFrame>` instead of the
 * routine name alone. Values are sanitized + capped; cleared by
 * rememberCrash(null).
 */
const lastCrash = { errorType: "", topFrame: "" };

const sanitizeLabelPart = (v, cap = 60) =>
  String(v ?? "")
    .replace(/[^\w$.<>-]/g, "")
    .slice(0, cap);

export const rememberCrash = (error) => {
  try {
    if (!error) {
      lastCrash.errorType = "";
      lastCrash.topFrame = "";
      return;
    }
    lastCrash.errorType = sanitizeLabelPart(
      error.name || (error instanceof Error ? "Error" : "Error"),
      40,
    );
    const stack = String(error.stack || "");
    const m = /at\s+(?:async\s+)?([^\s(]+)/.exec(stack);
    lastCrash.topFrame = m ? sanitizeLabelPart(m[1], 80) : "";
  } catch (_) {
    /* label stays as-is */
  }
};

/**
 * True when the error comes from a browser-extension script, not from
 * EasyEyes code (all extension URL schemes contain "extension://"). Field
 * case: a participant's OneTrust cookie-scraper extension threw
 * "gtmObject is not defined" on the page and the crash handler killed the
 * study at titlePage. Extension errors are not ours and not actionable —
 * logged as a warning, never fatal.
 */
export const isExtensionScriptError = (source, stack) =>
  /extension:\/\//i.test(String(source || "")) ||
  /extension:\/\//i.test(String(stack || ""));

export const crashTerminationLabel = () => {
  const fn = status.currentFunction ?? "?";
  if (!lastCrash.errorType && !lastCrash.topFrame) return `_crash:${fn}`;
  const parts = [fn, lastCrash.errorType || "Error"];
  if (lastCrash.topFrame) parts.push(lastCrash.topFrame);
  return `_crash:${parts.join(":")}`;
};

const saveErrorData = (errorMessage) => {
  try {
    // The crash row carries the full technical report in `error`; the final
    // quit row (crashQuit below) carries the `_crash:…` label in `error` —
    // the column Shiny links to the EasyEyes Error Table.
    psychoJS.experiment.addData("error", errorMessage);
    psychoJS.experiment.addData(
      "currentFunction",
      status.currentFunction ?? "",
    );
    psychoJS.experiment.nextEntry();
    psychoJS.experiment.save();
  } catch (exception) {
    console.error("Failed to save error data:", exception);
  }
};

/**
 * Hide the experiment canvas and stale UI so the error dialog is the only thing visible.
 * Safe to call even if the window/renderer haven't been created yet.
 */
const hideExperimentUI = () => {
  try {
    // Hide the PIXI canvas (renderer view)
    const rendererView = psychoJS?.window?._renderer?.view;
    if (rendererView) {
      rendererView.style.display = "none";
    }
  } catch (e) {
    // Non-critical — best effort
    console.warn("Could not hide renderer view:", e);
  }

  // Remove the title page if it's still showing (error before participant clicked Proceed).
  // The title page is a fixed full-screen overlay that would obscure the error dialog.
  try {
    const titlePage = document.getElementById("easyeyes-title-page");
    if (titlePage) {
      titlePage.remove();
    }
  } catch (e) {
    console.warn("Could not clean up title page:", e);
  }

  // Remove the compatibility check page if it's still showing (error during compat check).
  // #compatibility-title is appended directly to body; #msg-container holds the grey
  // content box. Both are created by displayCompatibilityMessage().
  try {
    document.getElementById("compatibility-title")?.remove();
    document.getElementById("msg-container")?.remove();
  } catch (e) {
    console.warn("Could not clean up compatibility check:", e);
  }

  // Dismiss any consent/debrief form (z-index 1000005+ covers the error dialog at 1000000).
  try {
    document.getElementById("form-container")?.remove();
    document.getElementById("consent-page-title")?.remove();
  } catch (e) {
    console.warn("Could not clean up form:", e);
  }

  // Dismiss any SweetAlert2 modal (Q&A panel, sound output selection, etc.)
  // so it doesn't sit on top of the error dialog.
  try {
    if (Swal.isVisible()) {
      Swal.close();
    }
    // Remove any lingering Swal DOM if .close() didn't fully clean up.
    document.querySelectorAll(".swal2-container").forEach((el) => el.remove());
  } catch (e) {
    console.warn("Could not dismiss SweetAlert2 modal:", e);
  }

  // Reset grey-background styling left by an HTML page (title/compat/form).
  try {
    exitPageMode();
    document.body.style.backgroundColor = "";
    document.body.style.overflow = "";
  } catch (e) {
    console.warn("Could not reset background styles:", e);
  }
};

export const buildWindowErrorHandling = (paramReader) => {
  // Termination audit for the error-dialog OK: the crash row above already
  // carries the code; the final quit row must carry it too, so last-row-only
  // readers see why the session ended.
  const crashQuit = () =>
    quitPsychoJS("", false, paramReader, true, false, crashTerminationLabel());

  // Route PsychoJS's own error dialogs (e.g. psychoJS.start's catch — the
  // scheduler is started by requestAnimationFrame, so those errors never
  // reach window.onerror) through the same audited pipeline: otherwise the
  // experiment dies silently with no recorded reason.
  const gui = psychoJS._gui;
  if (gui?.dialog && !gui.dialog._eeHooked) {
    const originalDialog = gui.dialog.bind(gui);
    const hookedDialog = (options) => {
      // Only audit while the experiment is live: dialogs from psychoJS.quit()
      // (e.g. benign teardown errors) must keep their old no-op behavior.
      if (
        options?.error &&
        !options.onOK &&
        psychoJS._experiment &&
        !psychoJS._experiment.experimentEnded
      ) {
        rememberCrash(options.error);
        saveErrorData(JSON.stringify(serializeError(options.error)));
        psychoJS._scheduler.stop();
        hideExperimentUI();
        originalDialog({ ...options, showOK: true, onOK: crashQuit });
        return;
      }
      return originalDialog(options);
    };
    hookedDialog._eeHooked = true;
    gui.dialog = hookedDialog;
  }

  window.onerror = (message, source, lineno, colno, error) => {
    showCursor();

    // The experiment is already ending with a recorded termination reason;
    // a late error (e.g. RemoteCalibrator teardown throwing during quit)
    // must not stop the quit path, add rows, or stack a second reason.
    if (status.terminated) {
      sentry.captureError(error, "Post-termination onerror ignored", {
        message,
      });
      return true;
    }

    // Another script the participant installed (browser extension) failed
    // on our page — not ours, not actionable, never fatal.
    if (isExtensionScriptError(source, error?.stack)) {
      warning(`ignoredExtensionError: ${String(message || "").slice(0, 120)}`);
      return true;
    }

    if (
      !hasErrorContent(error, message) ||
      error === null ||
      error === undefined
    ) {
      const described = describeError(error);
      warning(`Skipped empty onerror: ${described}`);
      sentry.captureError(
        error instanceof Error ? error : new Error(described),
        "Skipping empty onerror",
        {
          rejectionValue: described,
          originalMessage: message,
          rejectionType: error === null ? "null" : typeof error,
        },
      );
      return true;
    }

    const contextData = buildErrorContext(paramReader);
    const contextText = formatErrorContextAsText(contextData);

    const errorDescription = error?.message || describeError(error);
    let errorObject = {
      message: message || "",
      source: source || "",
      lineno: lineno || 0,
      colno: colno || 0,
      error: errorDescription + contextText,
      stack: error?.stack || "",
    };
    const errorMessage = JSON.stringify(errorObject);

    rememberCrash(error);
    sentry.captureError(error, message, { ...errorObject, contextData });
    saveErrorData(errorMessage);
    document.body.setAttribute("data-error", errorMessage);

    // Stop the scheduler immediately so the trial loop can't recreate
    // UI elements (e.g. Q&A Swal) while the error dialog is showing.
    psychoJS._scheduler.stop();
    hideExperimentUI();

    // Wait for OK rather than quitting on a timer: the participant has to be
    // able to read the message, and forward it to us, before it disappears.
    psychoJS._gui.dialog({
      error: errorDescription,
      showOK: true,
      onOK: crashQuit,
      addErrorToPsychoJS: false,
    });

    return true;
  };

  window.onunhandledrejection = (event) => {
    showCursor();

    const cause = rejectionCause(event.reason);
    const error = isErrorLike(cause) ? cause : event.reason;
    const message = isErrorLike(cause)
      ? error.message || ""
      : typeof cause === "string"
      ? cause
      : error?.message || "";
    const stack = error?.stack || "";

    // Already terminating: see window.onerror above.
    if (status.terminated) {
      sentry.captureError(error, "Post-termination rejection ignored", {
        message,
      });
      return true;
    }

    // Browser-extension rejection: see window.onerror above.
    if (isExtensionScriptError("", stack)) {
      warning(`ignoredExtensionError: ${String(message || "").slice(0, 120)}`);
      return true;
    }

    rememberCrash(error);

    if (
      !hasErrorContent(error, message, stack) ||
      error === null ||
      error === undefined
    ) {
      const described = describeError(error);
      warning(`Skipped empty promise rejection: ${described}`);
      sentry.captureError(
        error instanceof Error ? error : new Error(described),
        "Skipping empty promise rejection",
        {
          rejectionValue: described,
          rejectionType: error === null ? "null" : typeof error,
          hadMessage: !!message,
          hadStack: !!stack,
        },
      );
      return true;
    }

    const contextData = buildErrorContext(paramReader);
    const contextText = formatErrorContextAsText(contextData);

    // Use message if available, otherwise describe the error value
    const errorDescription = describeRejection(
      event.reason,
      message || describeError(error),
    );
    // Use original stack if available, otherwise capture a synthetic one
    const effectiveStack = stack || captureSyntheticStack();

    let errorObject = {
      error: errorDescription + contextText,
      stack: effectiveStack,
    };
    const errorMessage = JSON.stringify(errorObject);
    sentry.captureError(error, message, { ...errorObject, contextData });

    saveErrorData(errorMessage);
    document.body.setAttribute("data-error", errorMessage);

    // Stop the scheduler immediately so the trial loop can't recreate
    // UI elements (e.g. Q&A Swal) while the error dialog is showing.
    psychoJS._scheduler.stop();
    hideExperimentUI();
    psychoJS._gui.dialog({
      error: errorDescription,
      showOK: true,
      onOK: crashQuit,
      addErrorToPsychoJS: false,
    });

    return true;
  };
};

/**
 * Log a non-fatal error as a warning, so the experimenter can know that some unspecified behavior occured.
 * @param {string} message Message describing this non-fatal error
 */
export const warning = (message) => {
  try {
    let fullMessage = "";
    if (psychoJS?.experiment?._thisEntry.hasOwnProperty("warning")) {
      fullMessage += psychoJS.experiment._thisEntry["warning"] + "\n";
    }
    fullMessage += message;
    psychoJS.experiment.addData("warning", fullMessage);
    console.warn(message);
    if (simulateActive) setEEState({ skipReason: message });
  } catch (exception) {
    const failureMessage =
      "Failed to add warning: " +
      message +
      " to experiment data. Perhaps psychoJS.experiment is undefined.";
    sentry.captureError(exception, failureMessage);
  }
};
// Route rc-boundary canary warnings into output data.
setRcBoundaryWarningHandler(warning);
