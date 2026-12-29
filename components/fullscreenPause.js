/**
 * Fullscreen-exit pause overlay.
 *
 * When the participant leaves fullscreen (typically by pressing Escape) the
 * browser exits fullscreen normally. We detect the exit via the
 * `fullscreenchange` listener registered in setupFullscreenMonitoring() and
 * show a modal with two buttons:
 *
 *   • Resume study  → re-request fullscreen and continue where they were
 *   • Quit study    → save data and end the study via quitPsychoJS
 *
 * RemoteCalibrator intentional exits are ignored: Choose Screen
 * (`rc._inChooseScreenMode`), camera-permission chrome
 * (`rc._awaitingCameraPermission`), and the low-resolution warning
 * (`rc._inResolutionWarning`). Camera permission is also tracked by a
 * `getUserMedia` guard installed here for older RC builds.
 *
 * i18n: participant-facing copy comes from
 * `EE_StudyPausedTitle`, `EE_StudyPausedBody`, `EE_ResumeStudy`,
 * `EE_QuitStudy`, and `EE_WhyQuit`. English fallbacks below match the
 * phrase-table strings and are used only when a lookup fails. Popup `dir`
 * follows `EE_LanguageDirection` so button order matches the Consent page:
 * affirmative (Resume) on the left for LTR, on the right for RTL.
 */

import Swal from "sweetalert2";
import { observeFullscreenPause } from "./interaction/observation";
import {
  interactionManagementEnabled,
  getInteractionSnapshot,
  subscribeInteraction,
} from "./interaction/observation";
import { createPauseController } from "./interaction/pauseController";
import { presentPause } from "./interaction/pausePresenter";
import {
  blockInteractionInput,
  interactionInputIsBlocked,
} from "./interaction/inputGate";

import { rc, status } from "./global";
import { paramReader } from "../parameters/paramReader.ts";
import {
  quitPsychoJS,
  reasonPreservingCompatibilityRejection,
  splitTerminationColumns,
  terminationProgressSuffix,
} from "./lifetime.js";
import { psychoJS } from "./globalPsychoJS.js";
import {
  clearFullscreenWasLost,
  isFullscreen,
  requestFullscreenSafe,
  requestNativeFullscreen,
  setupFullscreenMonitoring,
  showCursor,
} from "./utils.js";
import {
  getLanguageDirection,
  getParticipantLanguage,
  phraseOrNull,
} from "./runtimeErrorMessage.js";
import { renderMarkdown, renderPhraseMarkdown } from "./markdownInline.js";
import { fullscreenQuitLabel } from "./rcTermination.ts";

/**
 * English fallbacks used when the phrase table has not yet been updated
 * with these keys. Once the latest phrase-table version is out, phraseOrNull
 * will pick up the participant's language automatically.
 */
const ENGLISH_TEXT = {
  EE_ResumeStudy: "Resume study",
  EE_QuitStudy: "Quit study",
  EE_WhyQuit:
    "We’re sorry to see you go. Would you be willing to share why? " +
    "Your feedback helps us improve.",
  EE_ok: "OK",
  EE_StudyPausedTitle: "Study paused",
  EE_StudyPausedBody:
    "You exited full-screen mode, so the study is paused. " +
    "Click **Resume study** to continue or **Quit study** to end your session.",
};

const phrase = (key, language) =>
  phraseOrNull(key, language) ?? ENGLISH_TEXT[key] ?? key;

let _overlayOpen = false;
let _pauseFullscreenOverlay = false;
let _managedPause = null;
let _stopManagedSubscription = null;
let _releaseInteractionHost = null;
let _removeManagedEscape = null;
export const pauseFullscreenOverlay = () => {
  _pauseFullscreenOverlay = true;
};
export const resumeFullscreenOverlay = () => {
  _pauseFullscreenOverlay = false;
  _managedPause?.reconcile();
};

/**
 * True while RemoteCalibrator intentionally left fullscreen (Choose Screen,
 * camera-permission chrome, or low-resolution warning). Host pause overlay
 * must not fire.
 *
 * Prefer RC's `isIntentionalFullscreenExit()` when present; also honor the
 * underlying flags used by current/older RC builds. Camera permission is
 * tracked by wrapping `getUserMedia` in `initFullscreenPauseOverlay` so we
 * do not depend on a newer RC release for that path alone.
 */
export const isRcIntentionalFullscreenExit = () => {
  try {
    if (typeof rc?.isIntentionalFullscreenExit === "function") {
      return !!rc.isIntentionalFullscreenExit();
    }
    return !!(
      rc?._inChooseScreenMode ||
      rc?._awaitingCameraPermission ||
      rc?._inResolutionWarning
    );
  } catch (_e) {
    return false;
  }
};

/**
 * True while the pause overlay or quit-feedback prompt is showing. Other
 * code that reacts to keypresses can consult this to no-op while paused.
 */
export const fullscreenPauseIsActive = () =>
  _overlayOpen || _quitInFlight || !!_managedPause?.isActive();

let _getUserMediaWrapped = false;
let _getUserMediaDepth = 0;

/**
 * Mark camera-permission getUserMedia as an intentional fullscreen exit.
 * Many browsers leave fullscreen while the permission prompt is showing;
 * we restore fullscreen (unless Choose Screen is active) before clearing.
 */
const _installCameraPermissionFullscreenGuard = () => {
  if (_getUserMediaWrapped) return;
  if (!navigator.mediaDevices?.getUserMedia) return;

  _getUserMediaWrapped = true;
  const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(
    navigator.mediaDevices,
  );

  navigator.mediaDevices.getUserMedia = async (...args) => {
    _getUserMediaDepth += 1;
    if (rc) rc._awaitingCameraPermission = true;
    try {
      return await originalGetUserMedia(...args);
    } finally {
      _getUserMediaDepth = Math.max(0, _getUserMediaDepth - 1);
      if (_getUserMediaDepth === 0) {
        try {
          if (
            rc &&
            !isFullscreen() &&
            !rc._inChooseScreenMode &&
            !interactionManagementEnabled()
          ) {
            await requestFullscreenSafe(rc);
          }
        } catch (_e) {
          // requestFullscreenSafe logs failures itself.
        }
        if (rc) rc._awaitingCameraPermission = false;
      }
    }
  };
};

/**
 * Install the fullscreen-exit pause overlay. Call once during experiment
 * startup, after `rc` and `quitPsychoJS` are available. Idempotent.
 */
export const initFullscreenPauseOverlay = () => {
  if (interactionManagementEnabled() && !_managedPause) {
    _managedPause = createPauseController({
      snapshot: getInteractionSnapshot,
      host: () => ({
        terminated: status.terminated,
        suppressed: _pauseFullscreenOverlay,
        intentional: isRcIntentionalFullscreenExit(),
        recovering: rc.gazeTracker?.isCameraDisconnected?.() === true,
      }),
      fullscreen: isFullscreen,
      requestFullscreen: requestNativeFullscreen,
      clearInput: () => {
        try {
          psychoJS.eventManager.clearKeys();
        } catch {}
      },
      acknowledgeFullscreen: clearFullscreenWasLost,
      beginInterruption: observeFullscreenPause,
      blockInput: blockInteractionInput,
      present: (actions) => {
        showCursor();
        const language = getParticipantLanguage();
        return presentPause(
          document,
          {
            titleHtml: renderPhraseMarkdown(
              phrase("EE_StudyPausedTitle", language),
            ),
            bodyHtml: renderPhraseMarkdown(
              phrase("EE_StudyPausedBody", language),
            ),
            resume: phrase("EE_ResumeStudy", language),
            quit: phrase("EE_QuitStudy", language),
            language,
            direction: getLanguageDirection(language),
          },
          actions,
        );
      },
      quit: _handleQuit,
    });
    _releaseInteractionHost = rc.attachInteractionHost?.({
      handlesFullscreenRecovery: true,
      isInputBlocked: interactionInputIsBlocked,
      allowsInputEvent: (event) =>
        !!event.target?.closest?.(
          _quitInFlight ? ".ee-why-quit-popup" : "#ee-interaction-pause",
        ),
    });
    const onEscape = (event) => {
      if (_managedPause?.isPresenting()) return;
      if (
        event.key !== "Escape" ||
        status.terminated ||
        _pauseFullscreenOverlay ||
        isRcIntentionalFullscreenExit()
      )
        return;
      if (rc.gazeTracker?.isCameraDisconnected?.()) return;
      // Preserve native fullscreen exit, but prevent RC's own Escape handlers
      // from cancelling the page before the fullscreenchange debounce fires.
      event.stopImmediatePropagation();
      if (!isFullscreen()) _managedPause?.request();
    };
    window.addEventListener("keydown", onEscape, true);
    _removeManagedEscape = () =>
      window.removeEventListener("keydown", onEscape, true);
    _stopManagedSubscription = subscribeInteraction((snapshot) => {
      _managedPause?.reconcile();
      if (snapshot.lifecycle !== "active") {
        _managedPause?.stop();
        _managedPause = null;
        _releaseInteractionHost?.();
        _releaseInteractionHost = null;
        _removeManagedEscape?.();
        _removeManagedEscape = null;
        _stopManagedSubscription?.();
        _stopManagedSubscription = null;
      }
    });
  }
  _installCameraPermissionFullscreenGuard();
  setupFullscreenMonitoring(_onFullscreenExit, isRcIntentionalFullscreenExit);
};

/**
 * Public entry point: open the pause overlay immediately. Use when a
 * separate mechanism (e.g. RemoteCalibrator's onQuit hook) already knows
 * the participant wants to leave fullscreen, so we skip the
 * fullscreenchange debounce and go straight to Resume/Quit. Idempotent.
 * `rcQuitTrigger` (from rcQuitTriggerFromReason) rides the Quit label as
 * fullscreenQuit(rc:<trigger>) — empty for a genuine participant Esc exit.
 */
let _rcQuitTrigger = "";
export const showFullscreenPauseOverlay = (rcQuitTrigger = "") => {
  _rcQuitTrigger = typeof rcQuitTrigger === "string" ? rcQuitTrigger : "";
  _onFullscreenExit();
};

/**
 * Debounced fullscreen-exit callback. `setupFullscreenMonitoring` invokes
 * this ~300 ms after the participant leaves fullscreen and it has stayed
 * exited, ignoring brief exits during RemoteCalibrator's own UI.
 */
const _onFullscreenExit = () => {
  // Consume the RC trigger whatever happens below, so a trigger from one
  // overlay request can never ride a later, unrelated Quit.
  const rcQuitTrigger = _rcQuitTrigger;
  _rcQuitTrigger = "";
  // A quit is already in progress (feedback prompt open or termination
  // running): never re-offer Resume/Quit after the participant has chosen
  // Quit — and never fire a new Swal, which would dismiss the open
  // why-quit prompt and race its quitPsychoJS.
  if (_quitInFlight) return;
  if (
    interactionManagementEnabled() &&
    getInteractionSnapshot()?.lifecycle !== "active"
  )
    return;
  if (_managedPause) {
    _managedPause.request(rcQuitTrigger);
    return;
  }
  if (_pauseFullscreenOverlay) return;
  if (_overlayOpen) return;
  // Fullscreen could have been re-entered during the debounce window; if so,
  // there is nothing to pause.
  if (isFullscreen()) return;
  // RemoteCalibrator Choose Screen / camera permission: not a study pause.
  if (isRcIntentionalFullscreenExit()) return;
  // The experiment is ending: quitPsychoJS itself leaves fullscreen before
  // the final upload, so this exit is ours, not the participant's. Showing
  // Resume/Quit here put a "Quit study" button next to the saving indicator;
  // a participant who pressed it during a slow upload re-entered
  // quitPsychoJS with isCompleted=false, overwriting a finished session as
  // "fullscreenExit (block 31/31, trial 6/6)" (Compare3Languages131).
  if (status.terminated) return;

  _overlayOpen = true;
  const closeObservation = observeFullscreenPause();
  const language = getParticipantLanguage();
  const direction = getLanguageDirection(language);
  const title = phrase("EE_StudyPausedTitle", language);
  const body = phrase("EE_StudyPausedBody", language);
  const resumeLabel = phrase("EE_ResumeStudy", language);
  const quitLabel = phrase("EE_QuitStudy", language);

  // The participant needs to be able to click Resume/Quit. Trials normally
  // hide the cursor.
  showCursor();
  try {
    psychoJS.eventManager.clearKeys();
  } catch (_e) {
    // Event manager may not exist yet during early startup.
  }

  Swal.fire({
    title: renderPhraseMarkdown(title),
    html: renderPhraseMarkdown(body),
    showConfirmButton: true,
    showDenyButton: true,
    showCancelButton: false,
    // Do not let the participant dismiss without choosing: they either
    // Resume or Quit.
    allowOutsideClick: false,
    allowEscapeKey: false,
    focusConfirm: true,
    heightAuto: false,
    reverseButtons: false,
    confirmButtonText: resumeLabel,
    denyButtonText: quitLabel,
    // Use Bootstrap styles so the buttons match the rest of the runtime UI.
    buttonsStyling: false,
    customClass: {
      popup: "ee-fullscreen-pause-popup",
      confirmButton:
        "btn btn-success ee-fullscreen-pause-btn ee-fullscreen-pause-resume-btn",
      denyButton:
        "btn btn-danger ee-fullscreen-pause-btn ee-fullscreen-pause-quit-btn",
    },
    didDestroy: closeObservation,
    didOpen: (popup) => {
      popup.setAttribute("dir", direction);
      popup.setAttribute("lang", language);
      const actions = popup.querySelector(".swal2-actions");
      if (actions) {
        // Keep DOM order Confirm then Deny; let `dir` choose the visual side
        // (Consent does the same with Yes then No under body `dir`).
        actions.style.direction = direction;
        actions.style.flexDirection = "row";
      }
    },
  }).then(async (result) => {
    _overlayOpen = false;
    if (result.isConfirmed) {
      await _handleResume();
    } else if (result.isDenied) {
      await _handleQuit(rcQuitTrigger);
    } else {
      // Overlay dismissed without either action (should not happen because
      // outside-click and Escape are disabled). Restore fullscreen so the
      // participant is not left in a half-broken state.
      await _handleResume();
    }
  });
};

const _handleResume = async () => {
  try {
    await requestFullscreenSafe(rc);
  } catch (_e) {
    // requestFullscreenSafe logs failures itself.
  }
  // Whether or not the fullscreen request succeeded, clear the lost-flag so
  // requireFullscreenForTrialInitiation stops blocking trial input. If the
  // browser refused fullscreen (rare) another fullscreenchange will fire
  // when it exits again, re-opening this overlay.
  clearFullscreenWasLost();
};

const _askWhyQuit = async () => {
  const language = getParticipantLanguage();
  const direction = getLanguageDirection(language);
  const question = phrase("EE_WhyQuit", language);
  // Keys pressed while the prompt is up must not reach the still-live
  // experiment: PsychoJS's EventManager buffers every window keydown
  // regardless of target, so a stray response key could be scored as a
  // trial answer mid-quit (completing a trial, whose nextEntry would commit
  // the pre-stamped audit row alongside trial data). SweetAlert already
  // contains keys typed inside its input; this blocks the rest at capture.
  // Only propagation is stopped — the textarea's default typing action and
  // Tab (SweetAlert's focus trap) keep working.
  const blockKeys = (event) => {
    if (event.key === "Tab") return;
    event.stopImmediatePropagation();
  };
  const KEY_EVENT_TYPES = ["keydown", "keyup", "keypress"];
  const unblockKeys = () => {
    for (const type of KEY_EVENT_TYPES)
      window.removeEventListener(type, blockKeys, true);
  };
  for (const type of KEY_EVENT_TYPES)
    window.addEventListener(type, blockKeys, true);
  try {
    psychoJS.eventManager.clearKeys();
  } catch (_e) {
    // Event manager may not exist during early startup.
  }
  // The pause controller has closed. Keypad messages bypass DOM capture,
  // so keep the underlying interaction blocked during the feedback prompt.
  const releaseInput = blockInteractionInput();
  try {
    const result = await Swal.fire({
      html: renderMarkdown(question),
      input: "textarea",
      inputAttributes: { "aria-label": question },
      showConfirmButton: true,
      showCancelButton: false,
      allowOutsideClick: false,
      allowEscapeKey: false,
      focusConfirm: false,
      heightAuto: false,
      confirmButtonText: phrase("EE_ok", language),
      buttonsStyling: false,
      customClass: {
        popup: "ee-why-quit-popup",
        confirmButton: "btn btn-success ee-why-quit-confirm-btn",
      },
      didOpen: (popup) => {
        popup.setAttribute("dir", direction);
        popup.setAttribute("lang", language);
      },
    });
    return result.isConfirmed && typeof result.value === "string"
      ? result.value.trim()
      : "";
  } catch (e) {
    console.warn("Why-quit feedback popup failed:", e);
    return "";
  } finally {
    releaseInput();
    unblockKeys();
  }
};

const _experiment = () => psychoJS._experiment ?? psychoJS.experiment;

/**
 * Stage the quit audit outside the live trial row. A real unload applies and
 * commits it; the happy path writes whyQuit and quitPsychoJS's audit to the
 * then-current row. Asynchronous commits (visibility breadcrumbs, trials,
 * telemetry) therefore cannot detach the quit reason from its feedback.
 */
const _stageQuitAudit = (rcQuitTrigger) => {
  try {
    const reason = reasonPreservingCompatibilityRejection(
      fullscreenQuitLabel(rcQuitTrigger) + terminationProgressSuffix(),
    );
    const { unmetNeeds, error } = splitTerminationColumns(reason);
    status.fullscreenQuitAudit = {
      ...(unmetNeeds ? { unmetNeeds } : {}),
      error,
      currentFunction: status.currentFunction ?? "",
      experimentCompleteBool: false,
      whyQuit: "",
    };
  } catch (e) {
    console.warn("Staging quit audit failed:", e);
  }
};

/** True from the Quit choice until its termination settles. */
let _quitInFlight = false;

const _handleQuit = async (rcQuitTrigger) => {
  _quitInFlight = true;
  try {
    _stageQuitAudit(rcQuitTrigger);
    const whyQuit = await _askWhyQuit();
    try {
      if (status.fullscreenQuitAudit)
        status.fullscreenQuitAudit.whyQuit = whyQuit;
      _experiment().addData("whyQuit", whyQuit);
    } catch (e) {
      console.warn("Saving why-quit feedback failed:", e);
    }
    try {
      await quitPsychoJS(
        "",
        false,
        paramReader,
        undefined,
        undefined,
        reasonPreservingCompatibilityRejection(
          fullscreenQuitLabel(rcQuitTrigger),
        ),
        status.compatibilityUnmetNeeds?.length
          ? { deviceIncompatible: true }
          : undefined,
      );
    } catch (e) {
      console.warn("quitPsychoJS from fullscreen-pause overlay failed:", e);
    }
  } finally {
    _quitInFlight = false;
  }
};
