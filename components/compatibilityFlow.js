import { onStudyTermination } from "./interaction/termination";
/**
 * EasyEyes Device-Compatibility Flow
 *
 * The initial evaluation is recorded before any interactive step, so an early
 * exit cannot hide an unmet need. Decisive failures go straight to the
 * explanatory compatibility report. Otherwise the participant proceeds through:
 *
 *   1. Title page
 *   2. Preview of known facts and upcoming tests
 *   3. Camera selection, when distance calibration requires it
 *   4. Headphone check, when required
 *   5. Final compatibility report, re-evaluated after those steps
 *
 * All sub-pages share one visual chrome. The preview and final report use the
 * same ✓/✗ known-device-facts checklist from compatibilityUI.js.
 */

import Swal from "sweetalert2";
import { readi18nPhrases } from "./readPhrases";
import { isFullscreen, requestFullscreenSafe } from "./utils";
import {
  checkSystemCompatibility,
  shouldRejectEarlyCompatibility,
  createCameraPageLanguageMenu,
  displayCompatibilityMessage,
  handleCantReadQROnError,
  hideCompatibilityMessage,
  showExperimentEnding,
} from "./compatibilityCheck";
import {
  buildKnownFactsList,
  COMPAT_LIST_FONT_SIZE,
  COMPAT_LIST_LINE_HEIGHT,
  fillPhrase,
  getCompatibilityBodyTopOffset,
  isLanguageRTL as isRTL,
  mountCompatibilityChrome,
  renderPhraseHTML,
  neutralizeEnlargedInlineIcons,
  resolvePaperRulerAlert,
  styleCompatListItemGrid,
  summarizeKnownDeviceFacts,
  tryReadPhrase,
  willCalibrateDistance,
  willCalibrateScreenSize,
} from "./compatibilityUI";
import {
  _needSoundOutput,
  headphoneCheckIsNeeded,
  renderHeadphoneCheckSummary,
  runHeadphoneCheck,
} from "./headphoneCheck";
import { status } from "./global";
import {
  publishPhaseEntered,
  SIM_PHASE,
  simulateActive,
} from "./simulatedState.ts";
import { showTitlePage } from "./titlePage.js";
import { prepareScreenColorCapabilities } from "./screenColorRequirements.ts";
import { formCalibrationList } from "./useCalibration";
import { renderMarkdown } from "./markdownInline.js";
import { neededSoundOutputKinds } from "./soundOutput";
import { runSoundOutputSelectionStep } from "./soundOutput";
import {
  runSoundOutputBlock0Page,
  startSoundOutputReconnectWatch,
} from "./soundOutput";

// Id reserved by this module's preview-page body container. The shared page
// chrome (title / language menu / shield) ids live in `compatibilityUI.js`.
const PREVIEW_PAGE_ID = "compatibility-preview-page";

// ---------------------------------------------------------------------------
// Plan: which sub-tests will the orchestrator actually run, in order? Driven
// entirely by the spreadsheet parameters. Each entry has a stable `id` and a
// translation key `labelKey`; the visible label is resolved at render time
// so the plan re-translates when the participant flips the language.
// ---------------------------------------------------------------------------
// Rejection-shaped result: the caller's incompatibility exit (ending page +
// quitPsychoJS + Prolific incompatible-submission code) treats it exactly
// like a failed requirement. `terminationLabel` names the specific failure
// (empty when none — the caller derives the generic "incompatible" from
// the failed needs, and never emits "incompatible" without them);
// `unmetNeeds` are this evaluation's failed underscore glossary parameters.
const rejectionResult = (terminationLabel = "", unmetNeeds = []) => ({
  proceedButtonClicked: true,
  proceedBool: false,
  mic: {},
  loudspeaker: {},
  gotLoudspeakerMatchBool: false,
  terminationLabel,
  unmetNeeds,
});

const buildTestPlan = (paramReader) => {
  const plan = [];

  if (willCalibrateDistance(paramReader)) {
    plan.push({
      id: "chooseCamera",
      labelKey: "EE_compatibilityTestChooseCamera",
    });
  }
  _needSoundOutput.current =
    paramReader.read("_needSoundOutput")?.[0] || "headphone";

  // Sound-output device selection (v1.5): one Requirements-page row per
  // needed kind, after camera, before the headphone check (so the check
  // runs on the selected device).
  if (neededSoundOutputKinds(paramReader).length > 0) {
    plan.push({
      id: "soundOutput",
      labelKey: "RC_SoundOutput",
    });
  }

  if (headphoneCheckIsNeeded(_needSoundOutput.current)) {
    plan.push({
      id: "headphoneCheck",
      labelKey:
        _needSoundOutput.current === "headphone"
          ? "EE_compatibilityTestHeadphoneCheckHeadphone"
          : "EE_compatibilityTestHeadphoneCheckLoudspeaker",
    });
  }

  // Always-on final compatibility report (browser, OS, screen, memory, ...).
  // plan.push({
  //   id: "compatibilityReport",
  //   labelKey: "EE_compatibilityTestReport",
  // });

  return plan;
};

// ---------------------------------------------------------------------------
// Preview page. Resolves when the participant clicks "Run tests".
// Uses the shared chrome so it visually matches every other page in the flow.
// ---------------------------------------------------------------------------
const showCompatibilityPreviewPage = ({
  paramReader,
  rc,
  testPlan,
  knownFacts,
}) =>
  new Promise((resolve) => {
    const chrome = mountCompatibilityChrome({
      paramReader,
      rc,
      showEyebrow: false,
      stepTitle:
        tryReadPhrase(
          "EE_compatibilityTitle1of2",
          rc?.language?.value || "en",
        ) ||
        tryReadPhrase("EE_compatibilityTitle", rc?.language?.value || "en") ||
        "",
      onLanguageChange: (newLang) => {
        chrome.setStepTitle(
          tryReadPhrase("EE_compatibilityTitle1of2", newLang) ||
            tryReadPhrase("EE_compatibilityTitle", newLang) ||
            "",
        );
        translatePreviewBody();
      },
    });

    // ----- Body container (mirrors displayCompatibilityMessage's
    //       msg-container so left/right alignment matches the final page). -----
    const page = document.createElement("div");
    page.id = PREVIEW_PAGE_ID;
    page.style.display = "flex";
    page.style.flexDirection = "column";
    page.style.position = "absolute";
    // Sync with the chrome's shield + language-menu stacking. On phones the
    // body starts lower because the language menu stacks below the title.
    page.style.top = getCompatibilityBodyTopOffset();
    page.style.right = "20vw";
    page.style.left = "20vw";
    page.style.minWidth = "60vw";
    page.style.zIndex = "10001";
    page.style.backgroundColor = "#eee";
    page.style.lineHeight = "1.5";

    const SECTION_TITLE_FONT_SIZE = "1.5rem";
    const SECTION_TITLE_FONT_WEIGHT = "500";
    const SECTION_TITLE_LINE_HEIGHT = "1.4";

    const knownTitle = document.createElement("h2");
    knownTitle.style.margin = "0 0 0.5rem 0";
    knownTitle.style.fontSize = SECTION_TITLE_FONT_SIZE;
    knownTitle.style.fontWeight = SECTION_TITLE_FONT_WEIGHT;
    knownTitle.style.lineHeight = SECTION_TITLE_LINE_HEIGHT;
    // List typography and marker-column geometry shared with the final
    // report page via compatibilityUI (COMPAT_LIST_* / styleCompatListItemGrid).
    const knownList = document.createElement("ul");
    knownList.style.listStyle = "none";
    knownList.style.padding = "0";
    knownList.style.margin = "0 0 1.5rem 0";
    knownList.style.fontSize = COMPAT_LIST_FONT_SIZE;
    knownList.style.lineHeight = COMPAT_LIST_LINE_HEIGHT;

    // Numbered manually (marker spans) instead of by the browser so the
    // numbers share the ✓ list's marker-column geometry exactly.
    const planList = document.createElement("ol");
    planList.style.listStyle = "none";
    planList.style.padding = "0";
    planList.style.margin = "0px 0px 0.8rem";
    planList.style.fontSize = COMPAT_LIST_FONT_SIZE;
    planList.style.lineHeight = COMPAT_LIST_LINE_HEIGHT;

    // Extra requirements folded into the numbered list alongside the test
    // steps: the credit card (screen-size calibration) and the paper / ruler
    // alert. Resolved at render time so a cached Size skip hides the credit
    // card on page 1 the same way it does on page 2.
    const paperRulerAlert = resolvePaperRulerAlert(paramReader);

    const note = document.createElement("p");
    note.style.fontStyle = "italic";
    note.style.opacity = "0.85";
    note.style.margin = "0 0 0 0";

    // The "Run remaining checks" button sits where the section heading used
    // to be, directly above the numbered list of remaining checks.
    const buttonWrapper = document.createElement("div");
    buttonWrapper.style.display = "flex";
    buttonWrapper.style.alignItems = "center";
    buttonWrapper.style.gap = "1rem";
    buttonWrapper.style.margin = "0 0 0.75rem 0";
    const runButton = document.createElement("button");
    runButton.classList.add("btn", "btn-success");
    runButton.style.width = "fit-content";
    runButton.style.padding = "10px";
    runButton.style.minWidth = "9rem";
    runButton.style.fontWeight = "bold";
    // Visually match the section title above (1.5rem, weight 500). Bold white
    // text on the green button reads larger than it measures, so a slightly
    // smaller physical size gives the visual match.
    runButton.style.fontSize = "1.3rem";
    buttonWrapper.appendChild(runButton);

    // Prolific compatibility-check footnote. Mirrors the block that
    // `displayCompatibilityMessage` renders on the final compatibility page so
    // participants see the rationale (and Prolific policy URL + study URL) up
    // front, instead of only after the tests run.
    // Pinned to the bottom of the viewport, sharing the page title's 3rem
    // inset from the screen edge (same margin horizontally and vertically).
    // 57ch caps the line length so the footnote wraps into a narrow block.
    const prolificPolicy = document.createElement("div");
    prolificPolicy.id = "prolific-policy-preview";
    prolificPolicy.style.fontSize = "0.9rem";
    prolificPolicy.style.position = "fixed";
    prolificPolicy.style.bottom = "3rem";
    prolificPolicy.style.maxWidth = "57ch";
    prolificPolicy.style.zIndex = "10001";

    const prolificRule = document.createElement("p");
    prolificRule.id = "prolific-rule-preview";
    prolificRule.style.marginBottom = "2px";
    prolificPolicy.appendChild(prolificRule);

    const prolificPolicyUrl = document.createElement("p");
    prolificPolicyUrl.innerHTML =
      "https://researcher-help.prolific.com/en/article/4ae222";
    prolificPolicyUrl.style.pointerEvents = "none";
    // No trailing margin so the block ends exactly 3rem above the screen edge.
    prolificPolicyUrl.style.marginBottom = "0";
    prolificPolicy.appendChild(prolificPolicyUrl);

    // Study URL deliberately omitted from the preview page: the page is
    // not in full-screen mode, so the participant can read the URL straight
    // out of the browser's address bar -- repeating it here is redundant.

    page.appendChild(knownTitle);
    page.appendChild(knownList);
    page.appendChild(buttonWrapper);
    page.appendChild(planList);
    page.appendChild(note);
    page.appendChild(prolificPolicy);

    const translatePreviewBody = () => {
      const lang = rc.language.value;
      const rtl = isRTL(lang);
      page.style.direction = rtl ? "rtl" : "ltr";
      page.style.textAlign = rtl ? "right" : "left";

      const hasTests = testPlan.length > 0;

      // One numbered list of every remaining check / requirement. The credit
      // card and paper items slot in right after the camera item (or lead the
      // list if there is no camera step), before the sound/headphone steps.
      planList.innerHTML = "";
      const addPlanItem = (html) => {
        if (!html) return;
        const li = document.createElement("li");
        styleCompatListItemGrid(li);
        const marker = document.createElement("span");
        marker.textContent = `${planList.childElementCount + 1}.`;
        marker.style.textAlign = "start";
        const content = document.createElement("span");
        content.innerHTML = html;
        neutralizeEnlargedInlineIcons(content);
        li.appendChild(marker);
        li.appendChild(content);
        planList.appendChild(li);
      };
      const addRequirementItems = () => {
        if (willCalibrateScreenSize(paramReader))
          addPlanItem(
            renderMarkdown(
              tryReadPhrase("EE_compatibilityNeedCreditCard", lang) || "",
            ),
          );
        if (paperRulerAlert) {
          const rawPhrase =
            tryReadPhrase(paperRulerAlert.phraseKey, lang) || "";
          addPlanItem(
            renderPhraseHTML(fillPhrase(rawPhrase, paperRulerAlert.params)),
          );
        }
      };
      if (!testPlan.some((s) => s.id === "chooseCamera")) addRequirementItems();
      testPlan.forEach((step) => {
        addPlanItem(
          renderMarkdown(tryReadPhrase(step.labelKey, lang) || step.labelKey),
        );
        if (step.id === "chooseCamera") addRequirementItems();
      });
      planList.style.display = planList.childElementCount > 0 ? "" : "none";

      const anyIssue = knownFacts.some((f) => !f.ok);
      knownTitle.innerHTML = renderMarkdown(
        tryReadPhrase("EE_compatibilityPreviewKnownTitle", lang) || "",
      );

      // Same builder as the final report page, so the two pages' checklists
      // stay pixel-identical.
      knownList.innerHTML = buildKnownFactsList(knownFacts, lang).innerHTML;

      // Shown only when a known check has already failed. When everything is
      // fine so far we show nothing, to avoid worrying the participant.
      if (anyIssue) {
        note.style.display = "";
        note.innerHTML = renderMarkdown(
          tryReadPhrase("EE_compatibilityPreviewNoteHasIssues", lang) || "",
        );
      } else {
        note.style.display = "none";
        note.innerHTML = "";
      }

      // Mirror the prolific-policy footnote rendered on the final compatibility
      // page (`displayCompatibilityMessage` in compatibilityCheck.js). The
      // horizontal inset tracks the page title (left: 3rem, right in RTL).
      prolificPolicy.style.textAlign = rtl ? "right" : "left";
      prolificPolicy.style.direction = rtl ? "rtl" : "ltr";
      if (rtl) {
        prolificPolicy.style.right = "3rem";
        prolificPolicy.style.left = "";
      } else {
        prolificPolicy.style.left = "3rem";
        prolificPolicy.style.right = "";
      }
      prolificRule.innerHTML = renderMarkdown(
        tryReadPhrase("EE_ProlificCompatibilityRule", lang) || "",
      );

      runButton.textContent = hasTests
        ? tryReadPhrase("EE_compatibilityPreviewRunButton", lang) || ""
        : tryReadPhrase("T_proceed", lang) || "";
    };
    translatePreviewBody();

    document.body.prepend(page);
    runButton.focus({ preventScroll: true });

    let done = false;
    let unregister = () => {};
    const onClick = () => {
      if (done) return;
      done = true;
      unregister();
      runButton.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown, true);
      page.remove();
      chrome.unmount();
      resolve();
    };
    const onKeyDown = (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      }
    };
    unregister = onStudyTermination(onClick);
    runButton.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown, true);
  });

// ---------------------------------------------------------------------------
// Step: camera selection (RemoteCalibrator). Mirrors the original threshold.js
// snippet exactly, so RC continues to drive the up-to-three-page Choose
// Camera → Choose Screen → Camera Resolution sub-flow. We just provide the
// language menu and the keypad handler bridge.
// ---------------------------------------------------------------------------
export const runCameraSelectionStep = async ({
  paramReader,
  rc,
  keypad,
  psychoJS,
}) => {
  const calibrationTasks = formCalibrationList(paramReader);
  const trackDistanceTask = calibrationTasks.find(
    (t) => (typeof t === "string" ? t : t.name) === "trackDistance",
  );
  if (!trackDistanceTask || typeof rc.selectCamera !== "function") return true;

  const tdOpts =
    (typeof trackDistanceTask === "object" && trackDistanceTask.options) || {};

  // RC's Choose Camera page assumes fullscreen: its commit handlers used to
  // silently ignore every click while windowed, stranding participants on
  // an unresponsive page (field: 148 sessions closed at compatChooseCamera;
  // reload sometimes fixed it). RC now self-heals — a windowed commit click
  // enters fullscreen and proceeds — but we usually still hold the Proceed
  // click's activation, so requesting fullscreen up front keeps the common
  // path one click shorter with any RC build.
  if (!isFullscreen()) await requestFullscreenSafe(rc);

  if (status.terminated) return "rc:cameraSelectionCancelled";
  rc.keypadHandler.keypad = keypad.handler;

  const cameraPageLanguageMenu = createCameraPageLanguageMenu(paramReader, rc);
  try {
    const cameraResult = await rc.selectCamera(tdOpts);
    // Host-side termination while the chooser was open: nothing
    // camera-specific to report.
    if (status.terminated) return "rc:cameraSelectionCancelled";
    // RC RESOLVES (not rejects) when the participant ends at the no-camera
    // page: { selectedCamera: null, experimentEnded: true, cameraArray,
    // …cameraFindTiming }. Continuing as if a camera had been chosen makes
    // the panel pre-flight re-prompt camera selection at calibration —
    // the participant is then asked forever (field: 12 sessions closed at
    // compatChooseCamera). Older RC builds resolve undefined on success.
    if (
      cameraResult &&
      (cameraResult.experimentEnded === true ||
        cameraResult.selectedCamera === null)
    ) {
      logCameraTelemetry(psychoJS, cameraResult, rc);
      return "rc:noCameraDetected";
    }
    return true;
  } catch (e) {
    // A browser-side failure (e.g. permission denied in an embedded
    // iframe rejects with TypeError "not granted") must end as a failed
    // requirement, not an unhandled rejection crashing the session.
    console.error("[compatChooseCamera] Camera selection failed:", e);
    logCameraTelemetry(psychoJS, null, rc);
    return "rc:selectCameraFailed";
  } finally {
    cameraPageLanguageMenu?.remove();
  }
};

// Camera facts RC already knows — from the selectCamera RESULT when it
// resolved (it spreads in cameraArray and the cameraFindTiming fields),
// or from rc.cameraFindTiming after a rejection — logged on every FAILURE
// path of the step. Field evidence (Acuity24FontsAddSloan3): all 12
// sessions stranded at the camera page logged zero camera columns,
// because only the panel-completion callback logged them. No-op without a
// PsychoJS experiment (tests, early callers).
export const logCameraTelemetry = (psychoJS, cameraResult, rc) => {
  const experiment = psychoJS?.experiment;
  // Bound method: ExperimentHandler.addData writes this._currentTrialData —
  // a detached `const addData = experiment.addData` call throws on `this`
  // and the catch below silently swallowed it (field: every rc:noCameraDetected
  // exit logged zero camera columns for want of telemetry).
  const addData = experiment?.addData?.bind(experiment);
  if (typeof addData !== "function") return;
  try {
    const array =
      (cameraResult &&
        Array.isArray(cameraResult.cameraArray) &&
        cameraResult.cameraArray) ||
      (Array.isArray(rc?.cameraArray) && rc.cameraArray) ||
      null;
    if (array && array.length) {
      addData("cameraName", array.map((c) => c.name ?? "").join(", "));
      addData(
        "class",
        array
          .map((c) => (c.class === "built-in" ? "builtIn" : c.class))
          .join(", "),
      );
      addData(
        "builtInScore",
        array.map((c) => c.builtInScore ?? "").join(", "),
      );
      addData(
        "externalScore",
        array.map((c) => c.externalScore ?? "").join(", "),
      );
      addData("cameraArray", JSON.stringify(array));
    }
    const findSec =
      cameraResult?.cameraFindSec ?? rc?.cameraFindTiming?.cameraFindSec;
    if (findSec != null) addData("cameraFindSec", findSec);
    const timing =
      (cameraResult &&
      (cameraResult.cameraPermissionSec != null ||
        cameraResult.cameraStartupError != null)
        ? cameraResult
        : null) ?? rc?.cameraFindTiming;
    if (timing && typeof timing === "object")
      addData("cameraFindTiming", JSON.stringify(timing));
  } catch {
    /* telemetry must never break the termination path */
  }
};

// ---------------------------------------------------------------------------
// Step: headphone check. Logs the verdict to PsychoJS and returns the result
// so the orchestrator can fold it into the final compatibility report.
// The page styling is owned by `headphoneCheck.js`, which mounts the same
// `mountCompatibilityChrome` so it lines up with the rest of the flow.
// ---------------------------------------------------------------------------
const runHeadphoneCheckStep = async ({ paramReader, rc, psychoJS }) => {
  if (!headphoneCheckIsNeeded(_needSoundOutput.current)) return null;
  try {
    const result = await runHeadphoneCheck({
      requirement: _needSoundOutput.current,
      paramReader,
      rc,
    });
    if (psychoJS) {
      psychoJS.experiment.addData("HeadphoneCheck", JSON.stringify(result));
      psychoJS.experiment.nextEntry();
    }
    return result;
  } catch (e) {
    console.error("Headphone check failed to run:", e);
    return null;
  }
};

// ---------------------------------------------------------------------------
// Step: final compatibility report. Uses the supplied initial evaluation,
// or evaluates now after camera/headphone checks. Forwards every dependency
// that the page still needs (PsychoJS, KeypadHandler, ConnectionManager,
// etc.). Folds the headphone-check result into the report notes when present.
// ---------------------------------------------------------------------------
const runFinalCompatibilityReportStep = async ({
  paramReader,
  rc,
  psychoJS,
  measureMeters,
  headphoneCheckResult,
  initialCompMsg = null,
  keypad,
  KeypadHandler,
  _key_resp_event_handlers,
  _key_resp_allKeys,
  ConnectionManager,
  ConnectionManagerDisplay,
  getConnectionManagerDisplay,
  handleLanguageChangeForConnectionManagerDisplay,
  keypadRequiredInExperiment,
  needPhoneSurveyRef,
  needComputerSurveyBoolRef,
  EasyEyesPeer,
  quitPsychoJS,
}) => {
  const headphoneCheckRan = !!(
    headphoneCheckResult && headphoneCheckResult.ran
  );
  const headphoneCheckMeetsRequirement =
    !headphoneCheckRan || headphoneCheckResult.meetsRequirement;

  const compMsg =
    initialCompMsg ??
    (await checkSystemCompatibility(
      paramReader,
      rc.language.value,
      rc,
      true,
      psychoJS,
      measureMeters,
      // The initial check already honored _needBrowserActualName. Reuse the
      // resolved identity instead of asking a write-in participant twice.
      "allowSpoofing",
      headphoneCheckMeetsRequirement,
      {
        cameraEvaluatedBool: willCalibrateDistance(paramReader),
        headphoneCheckEvaluatedBool: headphoneCheckRan,
      },
    ));
  if (status.terminated) return rejectionResult();

  // Closure that re-renders the headphone-check summary in any language.
  // Passed to `displayCompatibilityMessage`, which folds it into the friendly
  // ✓/✗ device-facts checklist (NOT appended as a trailing note) so the
  // participant's language dropdown / refresh button can refresh it in place.
  const getHeadphoneCheckSummary = headphoneCheckRan
    ? (lang) => {
        const summary = renderHeadphoneCheckSummary(headphoneCheckResult, lang);
        return summary ? "\n\n" + summary : "";
      }
    : null;

  // TODO: hook these up once the spreadsheet wiring lands. They mirror the
  // values that used to be assembled inline in threshold.js.
  const needAnySmartphone = false;
  const needCalibratedSmartphoneMicrophone = false;

  const needCalibratedSound = (
    paramReader.read("_needCalibratedSound")?.[0] || ""
  ).split(",");

  let compatibilityCheckPeer = null;
  if (needPhoneSurveyRef.current || needAnySmartphone) {
    const params = {
      text: readi18nPhrases("RC_smartphoneOkThanks", rc.language.value),
      onError: () => {
        Swal.fire({
          allowOutsideClick: false,
          html: renderPhraseHTML(
            readi18nPhrases("RC_cantDrawQR", rc.language.value),
          ),
          icon: "error",
          confirmButtonText: readi18nPhrases(
            "RC_cantConnectPhone_Button",
            rc.language.value,
          ),
        }).then(async (result) => {
          if (!result.isConfirmed) return;
          const { mic, loudspeaker } = await handleCantReadQROnError(
            rc,
            psychoJS,
            needPhoneSurveyRef.current,
            needCalibratedSound,
            needComputerSurveyBoolRef.current,
          );
          if (needPhoneSurveyRef.current) {
            psychoJS.experiment.addData(
              "Microphone survey",
              JSON.stringify(mic.phoneSurvey),
            );
            psychoJS.experiment.nextEntry();
          }
          if (needComputerSurveyBoolRef.current) {
            psychoJS.experiment.addData(
              "Loudspeaker survey",
              JSON.stringify(loudspeaker),
            );
            psychoJS.experiment.nextEntry();
          }
          showExperimentEnding();
          quitPsychoJS("", true, paramReader);
        });
      },
    };
    compatibilityCheckPeer = new EasyEyesPeer.ExperimentPeer(params);
    await compatibilityCheckPeer.init();
  }
  if (status.terminated) return rejectionResult();

  return await displayCompatibilityMessage(
    compMsg.notes,
    paramReader,
    rc,
    compMsg.promptRefresh,
    compMsg.proceed,
    compatibilityCheckPeer,
    needAnySmartphone,
    needCalibratedSmartphoneMicrophone,
    needComputerSurveyBoolRef.current,
    needCalibratedSound,
    psychoJS,
    quitPsychoJS,
    keypad,
    KeypadHandler,
    _key_resp_event_handlers,
    _key_resp_allKeys,
    ConnectionManager.handler,
    ConnectionManagerDisplay,
    getConnectionManagerDisplay,
    handleLanguageChangeForConnectionManagerDisplay,
    keypadRequiredInExperiment,
    getHeadphoneCheckSummary,
    headphoneCheckMeetsRequirement,
    compMsg.unmetNeeds,
    compMsg.evaluation,
  );
};

// ---------------------------------------------------------------------------
// Public orchestrator. Records the initial verdict, then either settles a
// decisive rejection or runs title → preview → camera → headphone → final
// report. Every result carries terminationLabel/unmetNeeds so threshold.js
// can preserve the current verdict in the results file.
// ---------------------------------------------------------------------------
//
// `needPhoneSurveyRef` / `needComputerSurveyBoolRef` are the global
// `{ current: ... }` refs from `components/global.js`; threshold.js passes
// them straight through.
//
// `EasyEyesPeer` and `quitPsychoJS` are passed in (rather than imported) to
// keep this module loosely coupled to the lifecycle / global script tag.
export const runDeviceCompatibilityFlow = async ({
  paramReader,
  rc,
  psychoJS,
  measureMeters,
  keypad,
  KeypadHandler,
  _key_resp_event_handlers,
  _key_resp_allKeys,
  ConnectionManager,
  ConnectionManagerDisplay,
  getConnectionManagerDisplay,
  handleLanguageChangeForConnectionManagerDisplay,
  keypadRequiredInExperiment,
  needPhoneSurveyRef,
  needComputerSurveyBoolRef,
  EasyEyesPeer,
  quitPsychoJS,
  // threshold.js's routine stamp: status.currentFunction plus the side
  // channels every other startup routine gets (interaction-phase telemetry,
  // log notice, sim EE state, chaos injection). Bare assignment when absent.
  setCurrentFn = (fnName) => {
    status.currentFunction = fnName;
  },
}) => {
  const testPlan = buildTestPlan(paramReader);
  // Own the routine stamp for the whole flow: the gate below runs before any
  // participant-facing page, and threshold.js no longer stamps it beforehand.
  setCurrentFn("compatibilityFlow");
  if (simulateActive) publishPhaseEntered(SIM_PHASE.COMPATIBILITY);
  const reportDependencies = {
    paramReader,
    rc,
    psychoJS,
    measureMeters,
    keypad,
    KeypadHandler,
    _key_resp_event_handlers,
    _key_resp_allKeys,
    ConnectionManager,
    ConnectionManagerDisplay,
    getConnectionManagerDisplay,
    handleLanguageChangeForConnectionManagerDisplay,
    keypadRequiredInExperiment,
    needPhoneSurveyRef,
    needComputerSurveyBoolRef,
    EasyEyesPeer,
    quitPsychoJS,
  };

  // The ICC color-management test (_needColorManagementBool) decodes an
  // image, and the device evaluation is synchronous so that a verdict is
  // published the moment it is known. Finish the test here, before the
  // first verdict. A few milliseconds; never rejects; at most 3 s.
  await prepareScreenColorCapabilities(rc);

  // Record the initial verdict before any interactive step can be abandoned.
  // Decisive failures skip title/camera and go straight to the same
  // explanatory report used at the end of the full flow.
  const initialCompMsg = await checkSystemCompatibility(
    paramReader,
    rc.language.value,
    rc,
    true,
    psychoJS,
    measureMeters,
    paramReader.read("_needBrowserActualName")[0],
    true,
  );
  if (status.terminated) return rejectionResult("", initialCompMsg.unmetNeeds);
  let previewEvaluation = initialCompMsg.evaluation;
  if (shouldRejectEarlyCompatibility(initialCompMsg)) {
    const earlyReport = await runFinalCompatibilityReportStep({
      ...reportDependencies,
      headphoneCheckResult: null,
      initialCompMsg,
    });
    if (!earlyReport.proceedBool) return earlyReport;
    previewEvaluation = earlyReport.evaluation;
    hideCompatibilityMessage();
  }

  const knownFacts = summarizeKnownDeviceFacts(
    previewEvaluation,
    rc.language.value,
  );
  setCurrentFn("titlePage");
  await showTitlePage(paramReader, rc);
  if (status.terminated) return rejectionResult();
  setCurrentFn("compatibilityFlow");
  if (simulateActive) publishPhaseEntered(SIM_PHASE.COMPATIBILITY);

  await showCompatibilityPreviewPage({
    paramReader,
    rc,
    testPlan,
    knownFacts,
  });

  if (status.terminated) return rejectionResult();
  if (testPlan.some((s) => s.id === "chooseCamera")) {
    status.currentFunction = "compatChooseCamera";
    const cameraResult = await runCameraSelectionStep({
      paramReader,
      rc,
      keypad,
      psychoJS,
    });
    if (status.terminated || cameraResult !== true) {
      // cameraResult is a specific label (rc:noCameraDetected, …) or true
      // when termination happened concurrently — never a generic verdict.
      return rejectionResult(
        typeof cameraResult === "string" ? cameraResult : "",
      );
    }
  }

  if (status.terminated) return rejectionResult();

  // Sound-output selection (v1.5). Participant Quit returns a
  // rejection-shaped result: the caller's existing incompatibility path
  // (ending page + quitPsychoJS + Prolific redirect) handles it exactly
  // like a failed requirement.
  if (testPlan.some((s) => s.id === "soundOutput")) {
    status.currentFunction = "compatSoundOutput";
    const proceeded = await runSoundOutputSelectionStep({ paramReader, rc });
    if (!proceeded) {
      // Participant pressed Quit on the sound-output selection page: a
      // specific, explainable rejection — no failed glossary need exists,
      // so it must not borrow the generic "incompatible".
      return rejectionResult("soundOutput:selectionQuit");
    }
  }

  const headphoneCheckResult = testPlan.some((s) => s.id === "headphoneCheck")
    ? ((status.currentFunction = "compatHeadphoneCheck"),
      await runHeadphoneCheckStep({ paramReader, rc, psychoJS }))
    : null;

  // Note: the caller (threshold.js) is responsible for the post-result
  // bookkeeping -- copying mic / loudspeaker into the global refs, writing
  // survey rows to PsychoJS, hiding the message, and quitting on rejection.
  // We return the same shape that `displayCompatibilityMessage` always
  // returned so the caller's existing flow keeps working unchanged.
  if (status.terminated) return rejectionResult();
  const reportResult = await runFinalCompatibilityReportStep({
    ...reportDependencies,
    headphoneCheckResult,
  });

  // Block 0 (compat exit): route all sound — the calibration library's
  // lazily created contexts AND the live registered targets — to the device
  // the Requirements page saved for block 0, telling the participant which
  // device the study will use. Only compatible participants get here; the
  // watch then guards the routed device for the rest of the session.
  if (status.terminated) return rejectionResult();
  if (reportResult.proceedBool) {
    const proceeded = await runSoundOutputBlock0Page({ paramReader, rc });
    if (status.terminated || !proceeded) return rejectionResult();
    startSoundOutputReconnectWatch({ paramReader, rc, quitPsychoJS });
  }

  return reportResult;
};
