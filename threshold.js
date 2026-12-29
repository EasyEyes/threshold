import { preloadStudyMedia } from "./components/mediaPreload.js";
import { configureEasyEyes } from "./psychojs/src/util/EasyEyesContext.js";
import { buildErrorContext } from "./components/errorContext.js";
import {
  buildRuntimeErrorMessage,
  formatErrorContextAsText,
} from "./components/runtimeErrorMessage.js";
import { onStudyTermination } from "./components/interaction/termination";
import { loadCSS } from "./components/cssOverlay.js";
import {
  chaosFireIfDue,
  chaosSeedFromLocation,
  createChaosState,
} from "./components/chaos.js";
import {
  parseWindowQuery,
  daisyChainRedirectURL,
} from "./components/windowUrl.js";
import { applyReturnedParticipantInfo } from "./components/participantInfo.js";
/**********************
 * EasyEyes Threshold *
 **********************/
// Load CSS files (production) and external SweetAlert2 CSS
const cssPromises = [];
if (!process.env.debug) {
  cssPromises.push(loadCSS("js/threshold.css"));
}
cssPromises.push(
  loadCSS(
    "https://cdn.jsdelivr.net/npm/sweetalert2@11/dist/sweetalert2.min.css",
  ),
);
await Promise.all(cssPromises);

import {
  reportStartOfNewBlock,
  arraysEqual,
  colorRGBASnippetToRGBA,
  colorRGBSnippetToRGB,
  debug,
  ifTrue,
  log,
  norm,
  sleep,
  getParamValueForBlockOrCondition,
  sendEmailForDebugging,
  setTargetEccentricityDeg,
  _testPxDegConversion,
  createTimingBars,
  drawTimingBars,
  getUseWordDigitBool,
  runDiagnosisReport,
  readTargetTask,
  isFullscreen,
  clearFullscreenWasLost,
  requireFullscreenForTrialInitiation,
  requestFullscreenSafe,
  totalEnabledTrialsThisBlock,
  maxViewingDistanceCmForScreenWidthDeg,
  lastConditionNamed,
  requireValidViewingDistanceCm,
} from "./components/utils.js";
import { easyEyesVersion } from "./components/easyEyesVersion.js";
import {
  initFullscreenPauseOverlay,
  fullscreenPauseIsActive,
  showFullscreenPauseOverlay,
  pauseFullscreenOverlay,
  resumeFullscreenOverlay,
} from "./components/fullscreenPause.js";

import Swal from "sweetalert2";

import * as core from "./psychojs/src/core/index.js";
import * as data from "./psychojs/src/data/index.js";
import * as util from "./psychojs/src/util/index.js";
import * as visual from "./psychojs/src/visual/index.js";
import { HTMLTextStim } from "./psychojs/src/visual/HTMLTextStim.js";
import {
  renderInstructionMarkdown,
  renderMarkdown,
  plainTextOfInstruction,
} from "./components/markdownInline.js";
import { dynamicSetSize } from "./components/dynamicSetSize.js";
import { recordHeapUsed, textureStats } from "./components/heapTelemetry";
import psychoJSPackage from "./psychojs/package.json";

const { PsychoJS } = core;
const { TrialHandler, MultiStairHandler, ExperimentHandler } = data;
const { Scheduler } = util;

////
/* -------------------------------- External -------------------------------- */
import * as jsQUEST from "./components/addons/jsQUEST.module.js";
import Stats from "stats.js";
////
/* ----------------------------------- CSS ---------------------------------- */
import "./psychojs/src/index.css";

import "./components/css/utils.css";
import "./components/css/custom.css";
import "./components/css/instructions.css";
import "./components/css/showCharacterSet.css";
import "./components/css/vocoderPhrase.css";
import "./components/css/soundCalibration.css";
import "./components/css/phraseIdentification.css";
import "./components/css/forms.css";
import "./components/css/popup.css";
import "./components/css/takeABreak.css";
import "./components/css/psychojsExtra.css";
import "./components/css/video.css";
import "./components/css/speechPreflight.css";

////
/* -------------------------------------------------------------------------- */
/* --------------------------------- Global --------------------------------- */
/* -------------------------------------------------------------------------- */
import {
  rc,
  calibrationTime,
  targetKind,
  readingCorpusArchive,
  readingWordListArchive,
  readingWordFrequencyArchive,
  readingFrequencyToWordArchive,
  readingThisBlockPages,
  readingQuestions,
  readingCurrentQuestionIndex,
  readingClickableAnswersSetup,
  readingClickableAnswersUpdate,
  readingConfig,
  status,
  resetBlockScopedStatus,
  totalTrialsThisBlock,
  totalBlocks,
  viewingDistanceCm,
  grid,
  clickedContinue,
  responseType,
  displayOptions,
  letterConfig,
  fixationConfig,
  instructionsConfig,
  instructionFont,
  readingPageIndex,
  readingPageStats,
  showConditionNameConfig,
  fontCharacterSet,
  font,
  conditionNameConfig,
  targetSpecsConfig,
  trialCounterConfig,
  timing,
  letterTiming,
  stats,
  tolerances,
  showCharacterSetResponse,
  correctAns,
  readingTiming,
  targetIsPresentBool,
  ProposedVolumeLevelFromQuest,
  maskerVolumeDbSPL,
  soundGainDBSPL,
  invertedImpulseResponse,
  whiteNoiseLevel,
  targetSoundFolder,
  maskerSoundFolder,
  speechInNoiseTargetList,
  speechInNoiseShowClickable,
  usingGaze,
  targetTask,
  questionsThisBlock,
  qaPlanThisBlock,
  thisExperimentInfo,
  vocoderPhrases,
  repeatedLettersConfig,
  vocoderPhraseCategories,
  vocoderPhraseShowClickable,
  vocoderPhraseCorrectResponse,
  rsvpReadingTargetSets,
  dummyStim,
  rsvpReadingResponse,
  phraseIdentificationResponse,
  repeatedLettersResponse,
  rsvpReadingWordsForThisBlock,
  soundCalibrationResults,
  debugBool,
  screenBackground,
  customInstructionText,
  targetTextStimConfig,
  fontSize,
  blockOrder,
  _key_resp_allKeys,
  allHzCalibrationResults,
  microphoneCalibrationResults,
  loudspeakerInfo,
  measureLuminance,
  microphoneInfo,
  needPhoneSurvey,
  needComputerSurveyBool,
  gotLoudspeakerMatch,
  keypad,
  markingShowCursorBool,
  _key_resp_event_handlers,
  cursorTracking,
  targetEccentricityDeg,
  readingCorpusDepleted,
  measureMeters,
  showTimingBarsBool,
  thresholdParacticeUntilCorrect,
  memoryTelemetry,
  skipTrialOrBlock,
  loudspeakerBrowserDetails,
  imageConfig,
  targetSoundListTrialData,
  targetSoundListFiles,
  rsvpSpeechPreflight,
} from "./components/global.js";

import {
  evaluateJSCode,
  generate_video,
} from "./components/imageAndVideoGeneration.js";

import {
  clock,
  getTinyHint,
  psychoJS,
  renderObj,
  initMouse,
} from "./components/globalPsychoJS.js";

////
/* ------------------------------- Components ------------------------------- */

import {
  createRuntimeParamReader,
  paramReader,
} from "./parameters/paramReader.ts";
export { paramReader };

import {
  logger,
  loggerText,
  hideCursor,
  showCursor,
  sampleWithoutReplacement,
  toShowCursor,
  addConditionToData,
  addTrialStaircaseSummariesToData,
  addBlockStaircaseSummariesToData,
  addApparatusInfoToData,
  areQuestionAndAnswerParametersPresent,
  isReadingWithSimultaneousQuestionAndAnswer,
} from "./components/utils.js";
import {
  buildWindowErrorHandling,
  warning,
  setActiveBlock,
  setActiveTrial,
} from "./components/errorHandling.js";

import {
  formCalibrationList,
  ifAnyCheck,
  saveCalibratorData,
  saveCheckData,
  useCalibration,
  calibrateAudio,
} from "./components/useCalibration.js";

import {
  canClick,
  canType,
  getResponseType,
  keypadActive,
  removePhraseIdentification,
  resetResponseType,
} from "./components/response.js";

import {
  addFontGeometryToOutputData,
  cleanFontName,
  loadFonts,
  setFontGlobalState,
} from "./components/fonts.js";
// NOTE: collectFontVariations / generateFontInstances / getInstancedFontName
// are no longer imported here — the legacy runtime bake path is removed.
// The eager pre-bake inside loadFonts (bakeAllFonts in
// components/fontInstancing.js) is the single source of truth.
import { loadRecruitmentServiceConfig } from "./components/recruitmentService.js";

import {
  addBeepButton,
  addProceedButton,
  getCustomInstructionText,
  getStimulusCustomInstructionPos,
  instructionsText,
  movePastFixation,
  removeBeepButton,
  removeProceedButton,
  returnOrClickProceed,
  updateInstructionFont,
  checkIfCursorIsTrackingFixation,
  resetTrackingStats,
  addHandlerForClickingFixation,
  getInstructionTextMarginPx,
} from "./components/instructions.js";
import {
  cancelActiveMicrophonePreflight,
  isMicrophonePreflightBlocking,
} from "./components/speech/ui/microphonePreflight.ts";
import {
  isAutomaticSpeechResponseEnabledForBlock,
  mountRsvpSpeechPreflight,
  showRsvpSpeechPreparation,
} from "./components/rsvpSpeech/rsvpSpeechPreflight.ts";

import {
  getCorrectSynth,
  // getWrongSynth,
  getPurrSynth,
  getReadingSound,
} from "./components/sound.js";
import {
  removeClickableCharacterSet,
  setupClickableCharacterSet,
  toggleClickedCharacters,
  updateClickableCharacterSet,
} from "./components/showCharacterSet.js";

import {
  hideForm,
  showForm,
  showExperimentEnding,
} from "./components/forms.js";

// Display extra information for the TRIAL
import {
  isTimingOK,
  showConditionName,
  updateConditionNameConfig,
  updateTargetSpecs,
  drawTargetSpecs,
  appendTargetSpecs,
} from "./components/showTrialInformation";
import {
  getTrialInfoStr,
  liveUpdateTrialCounter,
  createInstructionStimPositioner,
  getReadingQuestionTinyHintY,
  resetTrialCounterThrottle,
  incrementTrialsAttempted,
  incrementTrialsCompleted,
  incrementTrialCompletedThisBlock,
  incrementTrialCorrectThisBlock,
} from "./components/trialCounter.js";
////

import {
  _getCharacterSetBoundingBox,
  constrainLevelByThresholdParameterMax,
} from "./components/bounding.js";

import { Grid } from "./components/grid.js";
import {
  setEEState,
  SIM_PHASE,
  publishPhaseEntered,
  publishResponseAffordance,
  publishTrialStarted,
  publishBlockRestarted,
  simulateActive,
  publishBootEvent,
  publishBlockBegin,
  publishBlockEnd,
} from "./components/simulatedState.ts";
import { startSimulatedParticipant } from "./components/simulatedParticipant.ts";

// import {
//   getCanvasContext,
//   getPixelRGBA,
//   initPixelsArray,
//   readPixels,
// } from "./components/canvasContext.js";

import { populateQuestDefaults } from "./components/questValues.js";

import { generateBoundingBoxPolies } from "./components/boundingBoxes.js";

import { recordStimulusPositionsForEyetracking } from "./components/eyeTrackingFacilitation.ts";
import { getBlockPercentCorrect } from "./components/percentCorrect.ts";

// READING
import { prepareReadingQuestions } from "./components/reading.ts";
import {
  getThisBlockPages,
  loadReadingCorpus,
  addReadingStatsToOutput,
  findReadingSize,
  reportWordCounts,
  Paragraph,
  resetReadingState,
  pxToPt,
} from "./components/readingAddons.js";

// POPUP
import { preparePopup } from "./components/popup.js";
import { mountParticipantApp } from "./src/app/bootstrap";
import { createParticipantUI } from "./src/engine/participantUI";
import { isBreakDeviceStudy } from "./src/engine/breakPilot";
import { showReactBreak } from "./src/features/break/showReactBreak";
// Take a break
import {
  hideTrialBreakProgressBar,
  prepareTrialBreakProgressBar,
  showTrialBreakProgressBar,
} from "./components/takeABreak.js";

import { initializeEscHandlingDiv } from "./components/escapeHandling.js";

import {
  doubleCheckSizeToSpacing,
  readAllowedTolerances,
} from "./components/errorMeasurement.js";

/* ---------------------------------- */
// * TRIAL ROUTINES

import {
  _identify_trialInstructionRoutineEnd,
  _letter_trialRoutineFirstFrame,
  _repeatedLetters_trialRoutineFirstFrame,
  _repeatedLetters_trialRoutineEachFrame,
  _letter_trialRoutineEnd,
  _rsvpReading_trialRoutineEnd,
} from "./components/trialRoutines.js";
import { recordLoopTrailRow } from "./components/loopTrailSnapshot";

/* ---------------------------------- */

import { switchKind, switchTask } from "./components/blockTargetKind.ts";
import {
  addSkipTrialButton,
  handleResponseSkipBlockForWhom,
  handleResponseTimeoutSec,
  removeSkipTrialButton,
  skipTrial,
} from "./components/skipTrialOrBlock.js";
import { replacePlaceholders } from "./components/multiLang.js";
import {
  getPavloviaProjectName,
  incompatibleExitReason,
  quitPsychoJS,
  registerUnloadExitStamp,
} from "./components/lifetime.js";
import {
  markDurationOfSetup,
  noteDurationOfRoutine,
} from "./components/durationOf.ts";
import { registerVisibilityBreadcrumb } from "./components/visibilityBreadcrumb";
import { hideStaleCalibrationUi } from "./components/rcUiHygiene";
import { setNudgerColors } from "./components/nudgerColors.ts";
import { startPartialSaveScheduler } from "./components/partialSaveScheduler.ts";
import { registerCameraAttemptSavePreparation } from "./components/cameraAttemptTelemetry.ts";
import { registerDistanceCalibrationAttemptSavePreparation } from "./components/distanceCalibrationAttemptTelemetry.ts";
import {
  rcUnmetNeedsFromReason,
  rcMinutesSinceStart,
  rcQuitTriggerFromReason,
} from "./components/rcTermination.ts";
import { watchRcPanelSteps } from "./components/rcStepStamping.ts";
import {
  getToneInMelodyTrialData,
  initToneInMelodySoundFiles,
} from "./components/toneInMelody.js";
import {
  addTrialStaircaseSummariesToDataForSound,
  playAudioBuffer,
  playAudioBufferWithImpulseResponseCalibration,
  displayRightOrWrong,
  audioCtx,
  parseTargetSoundListFolders,
} from "./components/soundUtils.js";
import {
  getSpeechInNoiseTrialData,
  getTargetSoundListTrialData,
  initSpeechInNoiseSoundFiles,
} from "./components/speechInNoise.js";

import {
  handleLanguage,
  hideCompatibilityMessage,
  showExperimentEnding as showCompatibilityEnding,
} from "./components/compatibilityCheck.js";
import { runDeviceCompatibilityFlow } from "./components/compatibilityFlow.js";
import { effectiveProcessorCores } from "./components/processorCores.ts";
import {
  beginRendererLossWindow,
  endRendererLossWindow,
  registerRendererHealthLogging,
  rendererLostDuringTrial,
  rendererTypeOf,
} from "./components/rendererHealth";
import { flushLongTaskRecorder } from "./components/utils.js";
import {
  Fixation,
  getFixationAfterTargetOnsetBehavior,
  getFixationPos,
  getFixationVertices,
  gyrateFixation,
  gyrateRandomMotionFixation,
  isCorrectlyTrackingDuringStimulusForRsvpReading,
  moveFixation,
  shouldUndrawFixationAtTargetOffset,
} from "./components/fixation.ts";
import { logFixationXYPxAtStimulusOnset } from "./components/fixationPositionLogging";
import { VernierStim } from "./components/vernierStim.js";
import { checkCrossSessionId } from "./components/crossSession.js";
import { saveProlificInfo } from "./components/externalServices.ts";
import {
  getVocoderPhraseTrialData,
  initVocoderPhraseSoundFiles,
  vocoderPhraseRemoveClickableCategory,
  vocoderPhraseSetupClickableCategory,
} from "./components/vocoderPhrase.js";
import {
  VOCODER_TARGET_PHRASE,
  VOCODER_MASKER_PHRASE,
  VOCODER_TARGET_DISPLAY,
  resolveVocoderPhraseSpec,
} from "./components/vocoderPhraseScript.ts";
import {
  readTrialLevelLetterParams,
  getStimulusReuseCount,
  resetStimulusReuseCount,
  logHeapToFormspree,
} from "./components/letter.js";
import {
  letterClickTimeSec,
  letterResponseTimes,
} from "./components/letterResponseTiming";
import {
  readTrialLevelRepeatedLetterParams,
  registerResponseForRepeatedLetters,
} from "./components/repeatedLetters.js";
import { KeyPress } from "./psychojs/src/core/index.js";
import {
  constrainRSVPReadingSpeed,
  getThisBlockRSVPReadingWords,
  registerKeypressForRSVPReading,
  _rsvpReading_trialRoutineEachFrame,
  undrawAllRSVPReadingStims,
} from "./components/rsvpReading.js";
import {
  beginSoundBackground,
  endSoundBackground,
  preloadSoundBackgrounds,
  scheduleSoundBackgroundPhase,
  setSoundBackgroundPhase,
} from "./components/soundBackground.js";
import {
  constrainFontTransparencyLevel,
  getConditionDrawnFont,
  getFontOpacity,
  isFontTransparencyThreshold,
  readFontTransparency,
} from "./components/fontTransparency.ts";
import { fontColorOf } from "./components/colorVariables.ts";
import { ADJUST_TO_EQUILUMINANCE } from "./components/adjustToEquiluminance.ts";
import { ADJUST_TO_UNIQUE_HUE } from "./components/adjustToUniqueHue.ts";
import { targetKindOfBlock } from "./components/adjustmentKinds.ts";
import {
  adjustmentOfKind,
  endAdjustmentTrial,
} from "./components/adjustmentTasks.js";
import {
  isRsvpReadingAutomaticSpeechResponseMode,
  resolveRsvpReadingBlockResponseModes,
  resolveRsvpReadingResponseMode,
} from "./components/rsvpSpeech/rsvpSpeechMode.ts";
import {
  RSVP_SPEECH_PARAMETER_NAMES,
  closeActiveRsvpSpeechTrial,
  prepareRsvpSpeechTrial,
  prepareSimulatedRsvpSpeechTrial,
  readRsvpSpeechDiagnosticsSetting,
  readRsvpSpeechFinishSettings,
} from "./components/rsvpSpeech/rsvpSpeechRuntime.ts";
import { getActiveRsvpSpeechDiagnosticTrial } from "./components/rsvpSpeech/rsvpSpeechDiagnostics.ts";
import {
  readingSpeech,
  endReadingSpeech,
  mountReadingSpeech,
} from "./components/readingSpeech/readingSpeechRuntime.ts";
import { readReadingSpeechSettings } from "./components/readingSpeech/readingSpeechSettings.ts";
import { readRsvpSpeechPhrase } from "./components/rsvpSpeech/rsvpSpeechPhrases.ts";
import {
  hideRsvpSpeechTrialUi,
  mountRsvpSpeechTrialUi,
} from "./components/rsvpSpeech/rsvpSpeechUi.ts";
import {
  createExperimentProgressBar,
  updateExperimentProgressBar,
  showExperimentProgressBar,
  hideExperimentProgressBar,
} from "./components/progressBar.js";
import { readFontDirection, isFontLTR } from "./components/fontDirection.js";
import { logNotice, logQuest } from "./components/logging.js";
import { getBlockOrder, getBlocksTrialList } from "./components/shuffle.ts";
import { random, handlerSeed } from "./components/rng";
import {
  KeypadHandler,
  keypadRequiredInExperiment,
  needKeypadThisCondition,
} from "./components/keypad.js";
import {
  useMatlab,
  waitForSignal,
  sendMessage,
} from "./components/connectMatlab.js";
import { readi18nPhrases, useWordDigitBool } from "./components/readPhrases.js";
import { updateColor } from "./components/color.js";
import {
  configureScreenColorPipeline,
  logScreenColorPipelineReport,
  colorPipelineTestRequested,
  resolveScreenMeasurePrecisionBackground,
  resolveScreenMeasurePrecisionFlickerBool,
  resolveScreenMeasurePrecisionFlickerHz,
  resolveScreenMeasurePrecisionShow,
} from "./components/screenColorPipeline.js";
import {
  installColorPipelineProbe,
  logStimulusColor,
} from "./components/colorPipelineProbe.js";
import { showColorPipelineTestPage } from "./components/colorPipelineTestPage.js";
import {
  displayPrecisionTestMode,
  showDisplayPrecisionTest,
  recordDisplayBitDepthHints,
} from "./components/displayPrecisionTest.js";
import {
  getDelayBeforeMoviePlays,
  getLuminanceFilename,
  addMeasureLuminanceIntervals,
  measuringBlockReady,
  startStimulusLuminanceSampling,
  stopStimulusLuminanceSampling,
} from "./components/photometry.js";
import {
  defineTargetForCursorTracking,
  trackCursor,
  updateTrackCursorHz,
} from "./components/cursorTracking.ts";
import { viewingDistanceOutOfBounds } from "./components/rerunPrestimulus.js";
import {
  initRecalibration,
  getRecalibrationHooks,
  isRecalibrationActive,
} from "./components/recalibration";
import {
  getBackGrid,
  getDot,
  getFlies,
  updateMarkingStimsEveryFrame,
} from "./components/dotAndGrid.ts";
import { resolveFliesSpec } from "./components/fliesParams.ts";
import { resolveDotSpec } from "./components/markDotParams.ts";
import {
  createTransparentImage,
  showImageBegin,
  showImageEachFrame,
  showImageEnd,
} from "./components/showImage.js";
import {
  parseViewMonitorsXYDeg,
  updateNearestPointFromRc,
  XYPxOfDeg,
} from "./components/multiple-displays/utils.ts";
import { correctAnsAsArray } from "./components/scoreIdentify";
import { startMultipleDisplayRoutine } from "./components/multiple-displays/multipleDisplay.tsx";
import { Screens } from "./components/multiple-displays/globals.ts";
import {
  formatSoundOutputSelection,
  getSoundOutputSelection,
  neededSoundOutputKinds,
  soundOutputSelectionsLocked,
} from "./components/soundOutput";
import { applySoundOutputForBlock } from "./components/soundOutput";
import { registerSoundOutputTarget } from "./components/soundOutput";
import {
  styleNodeAndChildrenRecursively,
  offsetRelativelyPositionedStimuli,
} from "./components/misc.ts";
import {
  checkForBlackout,
  clearBoundingBoxCanvas,
  generateCharacterSetBoundingRects_New,
} from "./components/boundingNew.js";
import {
  okayToRetryThisTrial,
  isConditionFinished,
} from "./components/retryTrials.ts";
import { glossaryData } from "./preprocess/glossary-loader.ts";
import { readFontMetricsCharacterSet } from "./preprocess/fontPixiMetricsStringDefault";
import "./preprocess/phrases-loader.ts";
import { initGlossary, getGlossary } from "./parameters/glossaryRegistry";
import {
  ConnectionManager,
  ConnectionManagerDisplay,
  getConnectionManagerDisplay,
  handleLanguageChangeForConnectionManagerDisplay,
  initializeAndRegisterSubmodules,
} from "./components/connectAPeer.js";
import { getStimulus } from "./components/stimulusGeneration.ts";
import {
  onStimulusGeneratedVernier,
  onStimulusGeneratedLetter,
  onStimulusGeneratedRepeatedLetters,
  onStimulusGeneratedRsvpReading,
} from "./components/onStimulusGenerated.ts";
import { onStimulusGenerationFailed } from "./components/onStimulusGenerationFailed.ts";
import {
  getImageStim,
  getImageTrialData,
  getImageAdjustTrialList,
  parseImageFolders,
  parseImageQuestionAndAnswer,
  questionAndAnswerForImage,
  setAnswerValueMap,
  getAnswerValue,
  clearAnswerValueMaps,
  readTrialLevelImageParams,
  stopImageAdjust,
  imageAdjustState,
  prepareImageAdjust,
  bindImageAdjustStim,
  resetImageUsageForRestart,
  getImageAdjustReport,
} from "./components/image.js";
import {
  getQuestionAndAnswerColumnName,
  getQuestionAndAnswerResponseInstruction,
  hasQuestionAndAnswerBlockInstructions,
  isQuestionAndAnswerBlock,
  isQuestionAndAnswerCondition,
  planPureQaBlockQuestions,
  splitQuestionAndAnswerString,
} from "./components/questionAndAnswer.ts";
import { capturedVideoFrameListener } from "./components/save-snapshots/capturedVideoFrameListener";
import { withBreadcrumb } from "./components/status";
import {
  flushDialogTrace,
  installPersistentDialogTrace,
} from "./components/dialogTrace";
import {
  shouldObserveInteraction,
  shouldManageInteraction,
  startInteractionObservation,
  stopInteractionObservation,
  observeRoutine,
} from "./components/interaction/observation";
/* -------------------------------------------------------------------------- */
initGlossary(glossaryData);
installPersistentDialogTrace(() => psychoJS._experiment ?? psychoJS.experiment);
startInteractionObservation({
  enabled: shouldObserveInteraction(
    import.meta.env.DEV,
    window.location.search,
  ),
  managed: shouldManageInteraction(import.meta.env.DEV, window.location.search),
  rc,
  window,
  document,
});
const participantApp = mountParticipantApp(
  document.getElementById("participant-ui-root"),
);
if (import.meta.hot) {
  import.meta.hot.dispose(stopInteractionObservation);
  import.meta.hot.dispose(() => participantApp?.unmount());
}
// Chaos e2e (?chaos=<seed> or __SIM_OPTIONS__.chaos): throw once, at a
// deterministic point in the startup/flow sequence (the Nth distinct
// routine name), so e2e can verify every failure path ends in a specific
// recorded reason. Inert without the seed. Skips the very first stamp —
// errors before buildWindowErrorHandling cannot be recorded yet.
const chaosSeed = chaosSeedFromLocation(
  window.__SIM_OPTIONS__,
  window.location.search,
);
const chaosState = createChaosState(chaosSeed);

const setCurrentFn = (fnName) => {
  noteDurationOfRoutine(fnName);
  status.currentFunction = fnName;
  observeRoutine(fnName);
  logNotice(`In ${fnName}.`);
  if (simulateActive) setEEState({ currentFunction: fnName });
  if (chaosState) chaosFireIfDue(chaosState, fnName);
};

var videoblob = [];
var video_generated = false;
var actualStimulusLevel;
const video = document.createElement("video");
video.style.position = "absolute";
video.style.zIndex = 20000;
const source = document.createElement("source");
const loader = document.createElement("loader");
const loaderText = document.createElement("p");
let video_flag = 1;

window.jsQUEST = jsQUEST;

const fontsRequired = {};
/* -------------------------------------------------------------------------- */

//_daisyChainURLBefore
const daisyChainURLBefore = (url) => {
  const newURL = daisyChainRedirectURL(
    url,
    parseWindowQuery(window.location.search),
  );
  if (newURL) window.location = newURL;
};

const paramReaderInitialized = async (reader) => {
  const _daisyChainURLBefore = reader.read("_daisyChainURLBefore")[0];
  daisyChainURLBefore(_daisyChainURLBefore);

  // Activate the simulated participant as early as possible — before the
  // rc-initialized check, participant-ID dialogs, and calibration — so the
  // instrumentation (dialog reporter, camera stub, rc debug defaults) is in
  // place before any of those code paths run. No-op for real participants.
  const _simulated = reader
    .read("simulateParticipantBool", "__ALL_BLOCKS__")
    .some(Boolean);
  if (_simulated) {
    startSimulatedParticipant();
    // Sim-tooling handle: e2e tests drive the runtime through this (e.g.
    // Window.rebuildRenderer) — never set for real participants.
    window.__eePsychoJS = psychoJS;
    const targetKinds = reader
      .read("targetKind", "__ALL_BLOCKS__")
      .filter(Boolean);
    publishBootEvent({
      experimentName: thisExperimentInfo?.name ?? "",
      blockCount: reader._blockCount ?? 0,
      conditionCount: reader._experiment?.length ?? 0,
      targetKinds: [...new Set(targetKinds)].join(","),
      language: reader.read("_language")[0] ?? "",
      seed: window.__SIM_SEED__ ?? "",
    });
  }

  // if rc is not defined, reload the page.
  // SKIPPED for simulated runs: rc may take longer to initialize in headless
  // browsers, and the sim forces debug:true so rc exposes its own
  // "Simulate calibration and continue" button (no real measurement needed).
  if (
    !_simulated &&
    (!rc || !rc.checkInitialized() || !rc.language || !rc.language.value)
  ) {
    // Automatically reload the page without any prompts
    window.location.reload();
  }

  handleLanguage(reader.read("_language")[0], rc, true);
  // Removed to unify loading experience - spinner continues until requirements page
  // updateCSSAfterContentOfRoot(
  //   readi18nPhrases("EE_Initializing", rc.language.value),
  // );

  // Fails gracefully if not actually prolific experiment, so run always
  saveProlificInfo(thisExperimentInfo);

  setCurrentFn("paramReaderInitialized");
  // ! avoid opening windows twice
  if (typeof psychoJS._window !== "undefined") return;
  useMatlab.current = reader.read("_trackGazeExternallyBool")[0];
  if (simulateActive) setEEState({ usingGaze: useMatlab.current });
  // get debug mode from reader
  debugBool.current = reader.read("_debugBool")[0];

  // Set experiment name as early as possible so error handlers can report it
  if (thisExperimentInfo.experiment === undefined) {
    thisExperimentInfo.experiment = getPavloviaProjectName();
  }
  buildWindowErrorHandling(reader);

  if (reader.read("_participantIDGetBool")[0]) {
    const gotParticipantId = (participant, session = null, storedId) => {
      applyReturnedParticipantInfo(
        thisExperimentInfo,
        participant,
        session,
        storedId,
      );
    };

    const result = await checkCrossSessionId(
      gotParticipantId,
      rc.language.value,
      reader,
    );
    if (!result) {
      showExperimentEnding();
      return;
    }
  } else {
    thisExperimentInfo.participant = rc.id.value;
    thisExperimentInfo.setSession(1);
    thisExperimentInfo.EasyEyesID = rc.id.value;
    thisExperimentInfo.PavloviaSessionID = rc.id.value;
  }
  const segments = window.location.href.split("/");
  // log participant to debug discrepancies in Pavlovia and Prolific data
  if (reader.read("_logParticipantsBool")[0]) {
    const DataToLog = {
      logParameter: "_logParticipantsBool",
      ExperimentName: segments[segments.length - 2],
      deviceType: rc.deviceType.value,
      OS: rc.systemFamily.value === "Mac" ? "macOS" : rc.systemFamily.value,
      browser: rc.browser.value,
      browserVersion: rc.browserVersion.value,
      prolificSession: thisExperimentInfo.ProlificSessionID,
      prolificParticipantID: thisExperimentInfo.ProlificParticipantID,
      pavloviaID: thisExperimentInfo.PavloviaSessionID,
      date: util.MonotonicClock.getDateStr(),
      UTC: util.MonotonicClock.getTimeZone(),
    };

    await sendEmailForDebugging(DataToLog);
  }

  // prepareForReading(reader);

  // ! Load fonts
  await loadFonts(reader, fontsRequired);
  // NOTE: legacy `generateFontInstances` (which used css2 subsetted bytes for
  // google fonts — losing OpenType features like `zero` / `ss01` / `frac`) is
  // intentionally REMOVED here. The eager pre-bake inside `loadFonts`
  // (bakeAllFonts in components/fontInstancing.js) fetches the un-subsetted
  // source from github.com/google/fonts and is the single source of truth.

  // ! Load recruitment service config
  await loadRecruitmentServiceConfig();

  // ! Load reading corpus and preprocess
  await loadReadingCorpus(reader);
  logger("READ readingCorpusArchive", readingCorpusArchive);
  logger("READ readingWordListArchive", readingWordListArchive);
  logger("READ readingWordFrequencyArchive", readingWordFrequencyArchive);
  logger("READ readingFrequencyToWordArchive", readingFrequencyToWordArchive);

  // stats.js
  if (ifTrue(reader.read("showFPSBool", "__ALL_BLOCKS__"))) {
    stats.current = new Stats();
    stats.current.showPanel(0);
    document.body.appendChild(stats.current.dom);
    stats.current.dom.style.display = "none";
    stats.on = false;
  }

  ////
  const startExperiment = async () => {
    // // ! clean RC dom
    // if (document.querySelector("#rc-panel-holder"))
    //   document.querySelector("#rc-panel-holder").remove();

    // rc.pauseNudger();
    // // Get fullscreen
    // if (!rc.isFullscreen.value && !debug) {
    //   rc.getFullscreen();
    //   await sleep(1000);
    // }

    // Track fullscreen exits so the trial-initiation gate can catch them,
    // and show a Resume study / Quit study pause overlay whenever the
    // participant leaves fullscreen (typically by pressing Escape).
    initFullscreenPauseOverlay();

    // ! Start actual experiment
    experiment(reader.blockCount);
  };
  ////
  await startExperiment();

  // to remove initialized message
  var rootElement = document.getElementById("root");
  rootElement.classList.add("initialized");
};

configureEasyEyes({
  calibrationTime,
  viewingDistanceCm,
  Screens,
  getParamReader: () => paramReader,
  buildErrorContext,
  buildRuntimeErrorMessage,
  formatErrorContextAsText,
});

createRuntimeParamReader((reader) => {
  paramReaderInitialized(reader);
});

/* -------------------------------------------------------------------------- */

var conditionName;
var targetSpecs; // TextStim object

var trialCounter; // TextSim object
var positionInstructionStims;

var showImage; // ImageStim object

var targetImage;

// Maps 'block_condition' -> bounding rectangle around (appropriate) characterSet
// In typographic condition, the bounds are around a triplet
export var characterSetBoundingRects = {};

const experiment = (howManyBlocksAreThereInTotal) => {
  setCurrentFn("experiment");

  const uniqueBlocks = new Set(
    paramReader.conditions.map((condition) => Number(condition.block)),
  );
  // Store count for progress bar (it only needs the length)
  window.experimentProgressInfo = Array(uniqueBlocks.size);

  //variables
  var readingParagraph;
  const readingSpeechCheck = {};
  var updateReadingParagraphForQuestionAndAnswer = true;

  var key_resp;
  // var keypad;
  var fixation; ////
  var vernier;
  var flanker1, flanker2, flanker3, flanker4;
  var target;
  var showCharacterSet;

  var routineTimer, routineClock;
  var initInstructionClock,
    eduInstructionClock,
    trialInstructionClock,
    blockScheduleFinalClock;

  var dot, backGrid, flies;
  ////
  // Resources

  /* -------------------------------------------------------------------------- */

  // ! POPUPS for take a break & proportion correct
  preparePopup(rc.language.value, thisExperimentInfo.name);
  const reactBreakEnabled = simulateActive
    ? window.__SIM_OPTIONS__?.reactBreak === true
    : import.meta.env.DEV &&
      import.meta.env.MODE === "development" &&
      isBreakDeviceStudy(
        import.meta.env.VITE_VERIFY_REACT_BREAK,
        window.location,
      );
  const participantUI = createParticipantUI(
    thisExperimentInfo.name,
    participantApp,
    reactBreakEnabled ? { breakScreen: showReactBreak } : {},
  );
  prepareTrialBreakProgressBar();

  /* -------------------------------------------------------------------------- */
  initializeEscHandlingDiv();
  const _resources = [];
  blockOrder.current = getBlockOrder(paramReader);
  for (const i of blockOrder.current) {
    _resources.push({
      name: `conditions/block_${i}.csv`,
      path: `conditions/block_${i}.csv`,
    });
  }

  thisExperimentInfo.experimentFilename = paramReader.read(
    "!experimentFilename",
  )[0];

  logger("fontsRequired", fontsRequired);
  for (let i in fontsRequired) {
    logger(i, fontsRequired[i]);
    let fontSplit = fontsRequired[i].split(".");
    let fontSplit1 = fontSplit[0].split("/");
    fontSplit1.push(fontSplit[1]);
    let fontName = fontSplit1[1] + "." + fontSplit1[2];
    _resources.push({ name: fontName, path: fontsRequired[i] });
  }

  /* ---------------------------------- Sound --------------------------------- */
  const correctSynth = getCorrectSynth(psychoJS);
  const purrSynth = getPurrSynth(psychoJS);
  const readingSound = getReadingSound();
  // v1.5 block routing: the Requirements-page sink broadcasts to these on
  // selection/reconnect/per-block re-apply (soundOutput section 4).
  registerSoundOutputTarget(correctSynth.getNativeContext());
  registerSoundOutputTarget(readingSound);
  registerSoundOutputTarget(audioCtx);

  // initial background color
  screenBackground.colorRGBA = colorRGBASnippetToRGBA(
    paramReader.read("screenColorRGBA", "__ALL_BLOCKS__")[0],
  );

  // EasyEyes color pipeline (color management / Display-P3 / float16 /
  // dither). Must be configured BEFORE the window (and its WebGL context)
  // is created. Governed by the experiment-wide glossary parameters
  // _needColorSpace, _needColorFloat16Bool, and _screenDitherBool; URL
  // overrides for these exist only under ?colorPipelineProbe /
  // ?colorPipelineLog instrumentation. Inert by default.
  configureScreenColorPipeline(paramReader);

  // Open the window pre-tinted with the experiment's `screenColorRGBA`
  // (fallback: gray default) so the canvas matches UI pages from the first
  // frame.
  const initialWindowColorSnippet =
    paramReader.read("screenColorRGBA", "__ALL_BLOCKS__")[0] ||
    screenBackground.defaultColorRGBA;
  psychoJS.openWindow({
    fullscr: !debug,
    color: new util.Color(colorRGBSnippetToRGB(initialWindowColorSnippet)),
    units: "height",
    waitBlanking: true,
  });

  // TEMP-DEMO (remove after the renderer-rebuild demo — see
  // notes/TODO-renderer-rebuild-demo-temp.md): with ?killContextAtTrials in
  // the URL, pressing K destroys the WebGL context at ANY time (real
  // WEBGL_lose_context loss), so a human can watch the hands-off recovery.
  // Inert without the parameter.
  if (new URLSearchParams(window.location.search).get("killContextAtTrials")) {
    document.addEventListener("keydown", (e) => {
      if (e.key !== "k" && e.key !== "K") return;
      e.preventDefault();
      demoKillWebGLContext("keypress");
    });
  }

  logScreenColorPipelineReport(psychoJS, rc);

  // _screenColorCheckBool: the in-app ColorCAL test page needs the
  // probe regardless of URL parameters.
  installColorPipelineProbe(psychoJS, {
    force: colorPipelineTestRequested(paramReader),
  });

  // tests/e2e support (inert without the URL param): measurement-contract
  // probe pinning TextStim.measureText (tight) ≡ getBoundingBox(true)
  // inside the REAL app environment (Window, renderer, fonts).
  if (
    new URLSearchParams(window.location.search).has("textStimContract") ||
    new URLSearchParams(window.location.search).has("textstimcontract")
  ) {
    window.__textStimContract = async (cases) => {
      const out = [];
      for (const c of cases) {
        if (c.fontUrl) {
          const face = new FontFace(
            c.font,
            await (await fetch(c.fontUrl)).arrayBuffer(),
          );
          await face.load();
          document.fonts.add(face);
        }
        const stim = new visual.TextStim({
          win: psychoJS.window,
          name: "contract",
          text: c.text,
          font: c.font,
          height: c.height ?? 40,
          units: "pix",
          letterSpacing: c.letterSpacing ?? 0,
          language: c.language ?? "en",
          direction: c.direction ?? "ltr",
          wrapWidth: Infinity,
          autoLog: false,
        });
        stim._updateIfNeeded();
        const authoritative = stim.getBoundingBox(true).width;
        const cheap = stim.measureText(c.text).width;
        out.push({
          ...c,
          authoritative,
          cheap,
          diff: Math.abs(authoritative - cheap),
        });
      }
      return out;
    };
  }

  initMouse();

  // schedule the experiment:

  // Controls the big picture flow of the experiment
  const flowScheduler = new Scheduler(psychoJS);
  psychoJS.schedule(flowScheduler);

  // flowScheduler gets run if the participants presses OK
  flowScheduler.add(displayNeedsPage);
  // Screen tests (_screenMeasurePrecision, _screenColorCheckBool) run inside
  // displayNeedsPage after camera choice and before RC size/distance
  // calibration — see the calls just above setCurrentFn("rcCalibration").
  flowScheduler.add(startSoundCalibration);
  // flowScheduler.add(updateInfo); // add timeStamp // moved this function to displayNeedsPage
  flowScheduler.add(experimentInit);

  flowScheduler.add(fileRoutineBegin());
  flowScheduler.add(fileRoutineEachFrame());
  flowScheduler.add(fileRoutineEnd());
  const blocksLoopScheduler = new Scheduler(psychoJS);

  // Loop though the blocks during the experiment
  flowScheduler.add(blocksLoopBegin(blocksLoopScheduler));
  flowScheduler.add(blocksLoopScheduler);
  flowScheduler.add(blocksLoopEnd);

  // flowScheduler.add(debriefRoutineBegin());
  // flowScheduler.add(debriefRoutineEachFrame());
  // flowScheduler.add(debriefRoutineEnd());

  flowScheduler.add(quitPsychoJS, "", true, paramReader);

  logger("_resources", _resources);

  // ! START EXPERIMENT
  psychoJS
    .start({
      expName: thisExperimentInfo.name,
      expInfo: thisExperimentInfo,
      resources: [
        {
          name: "conditions/blockCount.csv",
          path: "conditions/blockCount.csv",
        },
        ..._resources,
      ],
    })
    .then(() => {
      // Arm the unload-exit stamp the moment the session exists: closes
      // during the loading window (welcome → resources → OK) previously
      // produced 0-row files — unexplained and invisible to Analyze.
      // Idempotent: the first scheduled task re-registers as a backstop.
      registerUnloadExitStamp();
      // psychoJS.start() resolves even after an early failure (e.g. a bad
      // config) — then there is no ExperimentHandler and the error dialog
      // is already up; wiring would throw a second, masking error.
      if (psychoJS.experiment) {
        flushDialogTrace();
        registerRendererHealthLogging(
          psychoJS.window._renderer?.view,
          (key, value) => psychoJS.experiment.addData(key, value),
          { window: psychoJS.window },
        );
        // Which renderer family actually ran (capability probes can't
        // say — pixi-legacy silently falls back to Canvas2D).
        psychoJS.experiment.addData(
          "canvasContextType",
          rendererTypeOf(psychoJS.window._renderer),
        );
      }
      document.body.classList.add("hide-ui-dialog");
      const _ = setInterval(async () => {
        if (psychoJS.gui._allResourcesDownloaded) {
          clearInterval(_);
          loggerText("all resources loaded");

          if (window.removeLoadingScreen) {
            window.removeLoadingScreen();
          } else {
            // Defensive fallback if first.js not loaded
            console.warn(
              "removeLoadingScreen not available, using event fallback",
            );
            window.dispatchEvent(new CustomEvent("threshold-ready-for-ui"));
          }

          // Then allow scheduler to proceed to displayNeedsPage
          if (psychoJS.gui.dialogComponent) {
            psychoJS.gui.dialogComponent.button = "OK";
            psychoJS.gui.dialogComponent.status = PsychoJS.Status.FINISHED;
          }
          if (psychoJS.gui._removeWelcomeDialogBox) {
            psychoJS.gui._removeWelcomeDialogBox();
          }
          if (psychoJS.gui.closeDialog) {
            psychoJS.gui.closeDialog();
          }
          if (psychoJS.window.adjustScreenSize) {
            psychoJS.window.adjustScreenSize();
          }
          psychoJS.eventManager.clearEvents();

          document.body.classList.remove("hide-ui-dialog");
        }
      }, 300);
    });
  // Get canvas
  // const [canvas, canvasContext] = getCanvasContext();
  // initPixelsArray(canvasContext);

  // // Demo read pixels
  // readPixels(canvasContext);
  // console.log(getPixelRGBA(10, 20, canvasContext));
  ////

  psychoJS.experimentLogger.setLevel(core.Logger.ServerLevel.EXP);
  // document.getElementById("root").style.setProperty("--after-content", "Initializing ...");
  //get and print out --after-content property of root element
  // console.log("root", document.getElementById("root").style.getPropertyValue("--after-content"));
  async function startSoundCalibration() {
    setCurrentFn("soundCalibration");
    if (!(await calibrateAudio(paramReader))) {
      quitPsychoJS(
        "",
        "",
        paramReader,
        undefined,
        undefined,
        "soundCalibrationFailed",
      );
    } else {
      // add sound calibration results
      if (soundCalibrationResults.current) {
        psychoJS.experiment.addData(
          "Cal1000HzInDb",
          soundCalibrationResults.current.inDBValues,
        );
        // psychoJS.experiment.addData(
        //   "All Hz out (dB SPL)",
        //   soundCalibrationResults.current.outDBSPLValues
        // );
        psychoJS.experiment.addData(
          "Cal1000HzOutDb",
          soundCalibrationResults.current.outDBSPL1000Values,
        );
        psychoJS.experiment.addData(
          "SoundGainParameters",
          JSON.stringify(soundCalibrationResults.current.parameters),
        );
        psychoJS.experiment.addData(
          "THD",
          soundCalibrationResults.current.thdValues,
        );
      }
      if (allHzCalibrationResults.x_conv) {
        psychoJS.experiment.addData(
          "MlsSpectrumHz",
          allHzCalibrationResults.y_conv,
        );
        psychoJS.experiment.addData(
          "MlsSpectrumFilteredDb",
          allHzCalibrationResults.x_conv,
        );
        psychoJS.experiment.addData(
          "MlsSpectrumUnfilteredHz",
          allHzCalibrationResults.y_unconv,
        ); // x and y are swapped
        psychoJS.experiment.addData(
          "MlsSpectrumUnfilteredDb",
          allHzCalibrationResults.x_unconv,
        ); // x and y are swapped
        psychoJS.experiment.addData(
          "Loudspeaker IR",
          allHzCalibrationResults.knownIr,
        );
        psychoJS.experiment.addData(
          "Loudspeaker IIR",
          invertedImpulseResponse.current,
        );
        psychoJS.experiment.addData(
          "Loudspeaker model",
          JSON.stringify(loudspeakerInfo.current),
        );
      }
      if (microphoneCalibrationResults.length > 0) {
        psychoJS.experiment.addData(
          "Microphone calibration results",
          JSON.stringify(microphoneCalibrationResults),
        );
      }
    }

    //if keypad in use, start it
    if (keypadRequiredInExperiment(paramReader) && keypad.handler) {
      await keypad.handler.initKeypad();
    }
    return Scheduler.Event.NEXT;
  }

  // Browser bit-depth hints + visual display-precision test
  // (components/displayPrecisionTest.js). The three hint columns
  // (reportedRGBBits, reportsAtLeast10BitsPerChannel, reportsHDRCapability)
  // land in EVERY experiment's results. When _screenMeasurePrecision is
  // test1Digit or test2Digits (default assume8Bit = no test), the
  // participant additionally copies a number that fades from left to right,
  // one or two digits per precision (7…12 bits); the precision scored from
  // the typed digits sets the dither LSB (ColorPipeline.setDitherLsb). Runs
  // after camera choice and before RC
  // size/distance calibration (and before the ColorCAL page) so that page
  // tests the final, chosen configuration — and so a long RC session is
  // not required just to reach the screen tests. The pipeline report is
  // re-recorded here because the boot-time logScreenColorPipelineReport
  // call precedes psychoJS.start() (no ExperimentHandler yet, so its
  // addData is skipped) and because the dither LSB may just have changed.
  // Color-pipeline params (_needColorSpace/_needColorFloat16Bool/
  // _screenDitherBool) are applied at openWindow, long before this point;
  // moving the test earlier does not change what the pipe measures.
  async function displayPrecisionTestRoutine() {
    setCurrentFn("displayPrecisionTest");
    recordDisplayBitDepthHints(psychoJS);
    const measurePrecisionMode = displayPrecisionTestMode(paramReader);
    if (measurePrecisionMode)
      await showDisplayPrecisionTest({
        psychoJS,
        rc,
        mode: measurePrecisionMode,
        // _screenMeasurePrecisionBackground: the gray field the digits sit
        // on (default float16(1/3)), resolved like the other _screen* params.
        background: resolveScreenMeasurePrecisionBackground(paramReader),
        // _screenMeasurePrecisionFlickerBool/Hz: exchange digit and
        // background colors repeatedly (default off; 8 complete cycles/s).
        flicker: resolveScreenMeasurePrecisionFlickerBool(paramReader),
        flickerHz: resolveScreenMeasurePrecisionFlickerHz(paramReader),
        // _screenMeasurePrecisionShow: show the participant the measured
        // precision now (live), later (after RETURN), or never.
        show: resolveScreenMeasurePrecisionShow(paramReader),
      });
    logScreenColorPipelineReport(psychoJS, rc);
    return Scheduler.Event.NEXT;
  }

  // Non-stimulus-driving state updates (startup, recalibration completion,
  // block start, and pure Q&A): accept a valid RC measurement; otherwise keep
  // the previous finite value and warn. Stimulus-driving boundaries validate
  // separately and skip the trial when the measurement is still invalid.
  const syncViewingDistanceCmFromRc = () => {
    try {
      viewingDistanceCm.current = requireValidViewingDistanceCm(
        rc.viewingDistanceCm,
        viewingDistanceCm.desired,
        viewingDistanceCm.max,
      );
    } catch (error) {
      warning(
        `Live viewing distance invalid; keeping previous finite value for non-stimulus layout; stimulus trials skip while invalid. Error: ${error}`,
      );
    }
    Screens[0].viewingDistanceCm = viewingDistanceCm.current;
    updateNearestPointFromRc(0, rc);
  };

  // _screenColorCheckBool: scientist's ColorCAL test page for the
  // color pipeline (_needColorSpace/_needColorFloat16Bool/_screenDitherBool),
  // shown after camera choice and before RC size/distance calibration
  // (and after the display-precision test, so it sees the chosen dither
  // LSB). No-op for ordinary experiments. Pipeline was already configured
  // at openWindow — RC does not reconfigure it.
  async function colorPipelineTestPageRoutine() {
    if (colorPipelineTestRequested(paramReader)) {
      pauseFullscreenOverlay();
      await showColorPipelineTestPage({ rc });
      resumeFullscreenOverlay();
    }
    return Scheduler.Event.NEXT;
  }

  async function displayNeedsPage() {
    // Every incomplete exit must be explained: label the pending row
    // (participant:tabClosed:<where>) whenever the page unloads while the
    // experiment is still live, before PsychoJS's `unload` sync-save uploads
    // it. Registered at the first scheduled task so every phase from here on
    // is covered.
    registerUnloadExitStamp();
    registerCameraAttemptSavePreparation(psychoJS, rc);
    registerDistanceCalibrationAttemptSavePreparation(psychoJS, rc);
    // Tab-visibility breadcrumbs, committed and partially saved at HIDE
    // time: a long-hidden tab is frozen and then DISCARDED by the browser,
    // and discarding fires no unload event — the close-time stamp alone
    // can never explain those sessions (field: 2 unexplained, stuck at
    // block-1 onset, one Prolific TIMED-OUT after 5h08m).
    registerVisibilityBreadcrumb({
      stamp: (note) => {
        const experiment = psychoJS._experiment ?? psychoJS.experiment;
        experiment?.addData?.("warning", note);
        experiment?.nextEntry?.();
      },
      save: () => {
        const experiment = psychoJS._experiment ?? psychoJS.experiment;
        if (experiment && !status.terminated && !experiment.experimentEnded)
          experiment.save?.();
      },
      enabled: () => {
        const experiment = psychoJS._experiment ?? psychoJS.experiment;
        return !status.terminated && !experiment?.experimentEnded;
      },
      getCurrentFunction: () => status.currentFunction,
    });
    // Periodic partial-result saves: uncapped async POST when RUNNING, or the
    // normal local download when piloting. Bound loss after the block-1-start
    // save: the close-time beacon may be refused over its size cap, and a hard
    // kill fires no unload event at all. Gated on the table's
    // _pavloviaSavePartialResultsBool. quitPsychoJS stops the scheduler at
    // termination, so the final save is always the last upload.
    if (
      psychoJS.getEnvironment() === ExperimentHandler.Environment.SERVER &&
      !simulateActive &&
      paramReader.read("_pavloviaSavePartialResultsBool")[0]
    ) {
      startPartialSaveScheduler({
        save: () => psychoJS.experiment.save(),
        onError: (error) =>
          warning(
            `partialResultsSaveFailed: ${
              error?.error ?? error?.message ?? String(error)
            }`,
          ),
      });
    }
    runDiagnosisReport();
    await initializeAndRegisterSubmodules();
    if (status.terminated) return Scheduler.Event.QUIT;

    if (typeof rc.setOnQuit === "function") {
      rc.setOnQuit((reason) => {
        const trigger = reason?.trigger;
        if (
          trigger === "cameraReconnectPopup" ||
          trigger === "chooseScreenQuit"
        ) {
          // Device incompatibility the participant cannot recover from:
          // labeled termination in the error column (what + RC's own detail),
          // Prolific return with the incompatible-completion code
          // (classified as Returned, no scientist review).
          showExperimentEnding();
          quitPsychoJS(
            "",
            false,
            paramReader,
            true,
            false,
            rcUnmetNeedsFromReason(
              reason,
              rcMinutesSinceStart(clock.global, performance.now()),
            ),
          );
        } else {
          // Unknown or absent trigger (old cached RC builds, or a future RC
          // hook such as an escape handler): do not quit or save here —
          // offer the Resume/Quit pause overlay, and only the participant's
          // explicit Quit study choice ends the study (labeled
          // fullscreenQuit, carrying RC's trigger when one was passed).
          showFullscreenPauseOverlay(rcQuitTriggerFromReason(reason));
        }
      });
    }

    // Disconnect telemetry (denominator for the RC-quit rate): every camera
    // disconnect that reaches RC's reconnect popup is logged, including the
    // ones the participant recovers from via Resume.
    if (typeof rc.onCameraDisconnected === "function") {
      rc.onCameraDisconnected((message, snapshot) =>
        warning(
          `rcCameraDisconnected:${snapshot?.status ?? "unknown"}:${
            snapshot?.trackReadyState ?? "unknown"
          } ${message ?? ""}`.trim(),
        ),
      );
    }
    if (typeof rc.onCameraReconnected === "function") {
      rc.onCameraReconnected(() => warning("rcCameraReconnected"));
    }

    needPhoneSurvey.current = paramReader.read("_needSmartphoneSurveyBool")[0];
    needComputerSurveyBool.current = paramReader.read(
      "_needComputerSurveyBool",
    )[0];
    await updateInfo(needPhoneSurvey.current);
    if (status.terminated) return Scheduler.Event.QUIT;

    // ! Device Compatibility flow.
    //
    // The flow first records the pre-interaction compatibility verdict and
    // sends decisive failures straight to the explanatory report. Otherwise
    // it continues through (1) the title page, (2) a preview of upcoming
    // tests, (3) camera selection when required, (4) the headphone screening
    // test when required, and (5) the consolidated compatibility report.
    // All sub-pages share a single visual chrome ("Device Compatibility"
    // eyebrow + step title + optional language selector).
    //
    // The orchestrator returns the `{ proceedButtonClicked, proceedBool,
    // mic, loudspeaker, gotLoudspeakerMatchBool }` shape, plus the outcome
    // of the latest compatibility evaluation — `terminationLabel` and
    // `unmetNeeds` — used by the incompatible exit below. It also stamps the
    // routine itself (compatibilityFlow → titlePage → compatibilityFlow) so
    // the compatibility phase is published once, in the order the participant
    // experiences it.
    const {
      proceedButtonClicked,
      proceedBool,
      mic,
      loudspeaker,
      gotLoudspeakerMatchBool,
      terminationLabel,
      unmetNeeds,
    } = await runDeviceCompatibilityFlow({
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
      needPhoneSurveyRef: needPhoneSurvey,
      needComputerSurveyBoolRef: needComputerSurveyBool,
      EasyEyesPeer,
      quitPsychoJS,
      setCurrentFn,
    });

    if (status.terminated) return Scheduler.Event.QUIT;

    // Debug: Display the value of _calibrateMicrophonesBool

    gotLoudspeakerMatch.current = gotLoudspeakerMatchBool;
    microphoneInfo.current.micFullName = mic.micFullName;
    microphoneInfo.current.micFullSerialNumber = mic.micFullSerialNumber;
    microphoneInfo.current.micrFullManufacturerName =
      mic.micrFullManufacturerName;
    microphoneInfo.current.phoneSurvey = mic.phoneSurvey;
    if (needComputerSurveyBool.current)
      loudspeakerInfo.current.loudspeakerSurvey = loudspeaker;
    else loudspeakerInfo.current = loudspeaker;

    // if _needSmartphoneSurveyBool add survey data
    if (needPhoneSurvey.current) {
      // add microphoneInfo.current.phoneSurvey
      psychoJS.experiment.addData(
        "Microphone survey",
        JSON.stringify(microphoneInfo.current.phoneSurvey),
      );
      psychoJS.experiment.nextEntry();
    }
    if (needComputerSurveyBool.current) {
      psychoJS.experiment.addData(
        "Loudspeaker survey",
        JSON.stringify(loudspeakerInfo.current.loudspeakerSurvey),
      );
      psychoJS.experiment.nextEntry();
    }

    // Sound-output selections (v1.5): the Requirements page locked these —
    // record the saved per-kind devices in one CSV row, like the survey
    // rows above. (soundOutputDevice is written per block at block start.)
    if (
      soundOutputSelectionsLocked() &&
      neededSoundOutputKinds(paramReader).length > 0
    ) {
      psychoJS.experiment.addData(
        "soundOutputLoudspeakers",
        formatSoundOutputSelection(getSoundOutputSelection("loudspeakers")),
      );
      psychoJS.experiment.addData(
        "soundOutputHeadphones",
        formatSoundOutputSelection(getSoundOutputSelection("headphones")),
      );
      psychoJS.experiment.nextEntry();
    }

    hideCompatibilityMessage();
    if (proceedButtonClicked && !proceedBool) {
      // Save first: PsychoJS.quit replaces exp-end-text with its closing message.
      // Render the final instructions afterward and let the participant's button
      // click take them to Prolific, once the incomplete session is saved.
      await quitPsychoJS(
        "",
        false,
        paramReader,
        true,
        false,
        incompatibleExitReason(terminationLabel, unmetNeeds),
        { deviceIncompatible: true },
      );
      showCompatibilityEnding(false, true, rc.language.value, {
        deviceIncompatible: true,
      });
      return;
    }

    setCurrentFn("mediaLoading");
    const calibrationTasks = formCalibrationList(paramReader);
    const mediaAbort = new AbortController();
    const stopMediaWatch = onStudyTermination(() => mediaAbort.abort());
    try {
      await preloadStudyMedia({
        reader: paramReader,
        rc,
        distance: calibrationTasks.some(
          (task) =>
            task.name === "trackDistance" ||
            (task.name === "measureDistance" && task.options?.check),
        ),
        calibrationTasks,
        // Local comparison switch for the temporary compressed URL mapping.
        compressed:
          new URLSearchParams(window.location.search).get(
            "instruction-media",
          ) !== "original",
        signal: mediaAbort.signal,
      });
      await preloadSoundBackgrounds(paramReader);
    } catch (error) {
      if (!status.terminated) throw error;
    } finally {
      stopMediaWatch();
    }
    if (status.terminated) return Scheduler.Event.QUIT;

    setCurrentFn("consentForm");
    if (simulateActive) publishPhaseEntered(SIM_PHASE.CONSENT);
    const continueExperiment = await showForm(
      paramReader.read("_consentForm")[0],
      true, // Show payment info for consent form
    );
    hideForm();

    if (!continueExperiment) {
      status.consentGiven = false;
      psychoJS.experiment.addData("consentGiven", "FALSE");
      hideForm();
      quitPsychoJS(
        "",
        "",
        paramReader,
        undefined,
        undefined,
        "consentDeclined",
      ); // quitPsychoJS contains a call to showForm for debrief form
      return;
    } else {
      if (paramReader.read("_consentForm")[0]) {
        status.consentGiven = true;
        psychoJS.experiment.addData("consentGiven", "TRUE");
      }
    }

    // Show alert before proceeding to experiment
    const saveSnapshotsBool = paramReader.read("_saveSnapshotsBool")[0];
    if (saveSnapshotsBool) {
      capturedVideoFrameListener();
    }
    const calibrateMicrophonesBool = ifTrue(
      paramReader.read(
        getGlossary()._calibrateMicrophonesBool.name,
        "__ALL_BLOCKS__",
      ),
    );
    if (calibrateMicrophonesBool && proceedBool) {
      // Email verification for microphone calibration authorship
      const authors = paramReader.read("_authors")[0];
      const authorAffiliations = paramReader.read("_authorAffiliations")[0];
      const authorEmails = paramReader.read("_authorEmails")[0];

      // Generate random 6-digit verification code (for demo purposes)
      const verificationCode = Math.floor(
        100000 + random("session") * 900000,
      ).toString();

      // Get experiment name from URL path or use default
      const experimentName = getPavloviaProjectName() || "EasyEyes Experiment";

      // Read RC_ phrases for email verification with fallbacks
      const emailSubjectTemplate =
        readi18nPhrases("RC_VerificationEmailSubject", rc.language.value) ||
        "EEE — Verify authorship for microphone calibration";
      const emailMessageTemplate =
        readi18nPhrases("RC_VerificationEmail", rc.language.value) ||
        "To calibrate microphones, please copy and paste the following code into the EEE web page:\n123456";
      const enterCodePrompt =
        readi18nPhrases("RC_VerificationEnterCode", rc.language.value) ||
        "REQUIRED. To verify authorship please enter the 6-digit code sent by email to AAA.";

      console.log(
        `Demo: Email would be sent to ${authorEmails} with code: ${verificationCode}`,
      );
      console.log(`Subject template: ${emailSubjectTemplate}`);
      console.log(`Message template: ${emailMessageTemplate}`);

      // Send verification email via Netlify function
      try {
        const emailResponse = await fetch(
          "https://easyeyes.app/.netlify/functions/email-verification/send",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              authorEmails: authorEmails,
              verificationCode: verificationCode,
              experimentName: experimentName,
              emailSubjectTemplate: emailSubjectTemplate,
              emailMessageTemplate: emailMessageTemplate,
              language: rc.language.value,
            }),
          },
        );

        if (!emailResponse.ok) {
          throw new Error(
            `Failed to send verification email: ${emailResponse.status}`,
          );
        }

        const emailResult = await emailResponse.json();
        console.log("Email sent successfully:", emailResult);
      } catch (error) {
        console.error("Email sending error:", error);
        await Swal.fire({
          title: "Email Error",
          text: "Failed to send verification email. Please check your internet connection and try again.",
          icon: "error",
          confirmButtonText: "Proceed",
        });
        showExperimentEnding();
        quitPsychoJS(
          "Email sending failed",
          false,
          paramReader,
          true,
          false,
          "emailSendFailed",
        );
        return;
      }

      // email verification with retry logic (maximum 4 attempts)
      let verificationAttempts = 0;
      const maxAttempts = 4;
      let verificationSuccess = false;

      while (verificationAttempts < maxAttempts && !verificationSuccess) {
        verificationAttempts++;

        // show email verification SweetAlert2 popup with auto-verification
        const verificationResult = await new Promise((resolve) => {
          Swal.fire({
            title: `Email Verification Required${
              verificationAttempts > 1
                ? ` (Attempt ${verificationAttempts}/${maxAttempts})`
                : ""
            }`,
            html: `
            <div style="text-align: center; margin-bottom: 20px;">
              ${
                verificationAttempts > 1
                  ? `<p style="color: #e74c3c; font-size: 0.9em; margin-bottom: 10px;"><strong>Incorrect code entered.</strong> Please try again.</p>`
                  : ""
              }
              <p style="margin-bottom: 15px;">${enterCodePrompt.replace(
                "AAA",
                authorEmails.replace(/</g, "&lt;").replace(/>/g, "&gt;"),
              )}</p>
              ${
                verificationAttempts > 1
                  ? `<p style="font-size: 0.8em; color: #888; margin-top: 10px;">Remaining attempts: ${
                      maxAttempts - verificationAttempts
                    }</p>`
                  : ""
              }
            </div>
            <input id="verification-code-input" class="swal2-input" placeholder="Enter 6-digit code" maxlength="6" inputmode="numeric" pattern="[0-9]*" style="font-size: 1em; text-align: center; letter-spacing: 0.3em; margin: 10px auto; display: block; width: 350px; padding: 15px;">
          `,
            showConfirmButton: false,
            showCancelButton: true,
            cancelButtonText: "Cancel",
            allowOutsideClick: false,
            allowEscapeKey: false,
            customClass: {
              popup: "email-verification-popup",
              title: "email-verification-title",
              htmlContainer: "email-verification-content",
            },
            didOpen: () => {
              const title = document.querySelector(".swal2-title");
              if (title) {
                title.style.textAlign = "center";
              }

              // get input element and add auto-verification listener
              const input = document.getElementById("verification-code-input");
              if (input) {
                // Focus the input
                input.focus();

                // auto-verify when 6 digits are entered
                input.addEventListener("input", (e) => {
                  const value = e.target.value;

                  e.target.value = value.replace(/[^0-9]/g, "");

                  if (e.target.value.length === 6) {
                    Swal.close();
                    resolve({ value: e.target.value });
                  }
                });

                // handle paste events
                input.addEventListener("paste", (e) => {
                  e.preventDefault();
                  const pastedText = (
                    e.clipboardData || window.clipboardData
                  ).getData("text");
                  const numericOnly = pastedText
                    .replace(/[^0-9]/g, "")
                    .slice(0, 6);
                  input.value = numericOnly;

                  if (numericOnly.length === 6) {
                    Swal.close();
                    resolve({ value: numericOnly });
                  }
                });
              }
            },
            willClose: () => {
              // if closed without entering code, check if it was cancelled
              const input = document.getElementById("verification-code-input");
              if (input && input.value.length < 6) {
                resolve({ dismiss: Swal.DismissReason.cancel });
              }
            },
          });
        });

        // handle verification result
        if (verificationResult.dismiss === Swal.DismissReason.cancel) {
          console.log("Email verification cancelled by user");
          await Swal.fire({
            title: "Verification Cancelled",
            text: "Microphone calibration requires email verification. Experiment will end.",
            icon: "warning",
            confirmButtonText: "Proceed",
          });
          showExperimentEnding();
          quitPsychoJS(
            "Email verification cancelled",
            false,
            paramReader,
            true,
            false,
            "emailVerificationCancelled",
          );
          return;
        }

        // verify the entered code
        if (verificationResult.value === verificationCode) {
          // verification successful
          verificationSuccess = true;
          console.log("Email verification successful!");
          await Swal.fire({
            title: "Authorship verified",
            icon: "success",
            confirmButtonText: "Proceed",
            allowOutsideClick: false,
            customClass: {
              title: "email-verification-success-title",
            },
            didOpen: () => {
              // center the title
              const title = document.querySelector(".swal2-title");
              if (title) {
                title.style.textAlign = "center";
              }
            },
          });

          // store verification status for later use in microphone profile
          psychoJS.experiment.addData("emailVerificationCompleted", "TRUE");
          psychoJS.experiment.addData("verifiedAuthorEmails", authorEmails);
          psychoJS.experiment.addData("verifiedAuthors", authors);
          psychoJS.experiment.addData(
            "verifiedAuthorAffiliations",
            authorAffiliations,
          );
          psychoJS.experiment.addData(
            "verificationAttempts",
            verificationAttempts,
          );
          psychoJS.experiment.nextEntry();
        } else {
          // incorrect code - check if we've reached max attempts
          console.log(
            `Incorrect verification code entered: ${verificationResult.value} (Attempt ${verificationAttempts}/${maxAttempts})`,
          );

          if (verificationAttempts >= maxAttempts) {
            // Max attempts reached - quit experiment
            await Swal.fire({
              title: "Authorship Verification Failed",
              text: `Maximum verification attempts (${maxAttempts}) exceeded. Experiment will end.`,
              icon: "error",
              confirmButtonText: "Proceed",
              customClass: {
                title: "email-verification-failed-title",
              },
              didOpen: () => {
                // center the title
                const title = document.querySelector(".swal2-title");
                if (title) {
                  title.style.textAlign = "center";
                }
              },
            });
            console.log(
              "Maximum verification attempts exceeded - quitting experiment",
            );
            showExperimentEnding();
            quitPsychoJS(
              "Email verification failed - maximum attempts exceeded",
              false,
              paramReader,
              true,
              false,
              "emailVerificationFailed",
            );
            return;
          }
          // continue loop for next attempt
        }
      }

      if (!verificationSuccess) {
        console.log("Email verification failed after maximum attempts");
        showExperimentEnding();
        quitPsychoJS(
          "Email verification failed - maximum attempts exceeded",
          false,
          paramReader,
          true,
          false,
          "emailVerificationFailed",
        );
        return;
      }
    } else {
      console.log(
        "Email verification not required - calibrateMicrophonesBool or proceedBool is false",
      );
    }

    // ! Remote Calibrator
    const experimentStarted = { current: false };
    parseViewMonitorsXYDeg(paramReader);
    await startMultipleDisplayRoutine(paramReader, rc.language.value);
    if (status.terminated) return Scheduler.Event.QUIT;
    initRecalibration({
      clearKeys: () => psychoJS.eventManager.clearKeys(),
      startCalibrationTiming: () => noteDurationOfRoutine("rcCalibration"),
      endCalibrationTiming: () => noteDurationOfRoutine("recalibrationEnd"),
      // Abandon the current block and re-schedule it from trial 1 with a
      // fresh staircase: skipBlock drains the in-progress block;
      // restartBlock re-inserts a fresh copy at endLoopIteration.
      requestRestartBlock: () => {
        if (status.block === undefined) return;
        skipTrialOrBlock.skipBlock = true;
        skipTrialOrBlock.restartBlock = true;
        skipTrialOrBlock.blockId = status.block;
        participantUI.restartBlock();
        // Deterministic sim signal: a completed recalibration flushed any
        // input the sim dispatched without changing (phase, trial), so re-arm
        // the simulated participant's dedupe (it re-acts, like a participant).
        if (simulateActive) {
          window.__recalibrationCount = (window.__recalibrationCount ?? 0) + 1;
          publishBlockRestarted(status.block, "recalibration");
        }
      },
      updateDistanceState: () => {
        syncViewingDistanceCmFromRc();
      },
      hideVideo: () => rc.showVideo(false),
    });
    // Sim-only debug surface for driving recalibration from e2e tests.
    if (simulateActive) {
      window.__recalibrationHooks = {
        ...getRecalibrationHooks(),
        isRecalibrationActive,
      };
      window.__rc = rc;
      window.__getViewingDistanceCm = () => Screens[0].viewingDistanceCm;
      window.__getBlockNumber = () => status.block;
      // Cumulative completed-trial count for a block_condition (never reset;
      // restarted blocks add a fresh set of completions on top).
      window.__getTrialCountByCondition = (bc) =>
        status.nthTrialByCondition.get(bc) ?? 0;
      window.__imageAdjustState = imageAdjustState;
      window.__skipTrialOrBlock = skipTrialOrBlock;
      // Output data rows (one per nextEntry). Copied so the test sees a
      // stable snapshot. Used to assert data shape is preserved across the
      // showImage endLoopIteration refactor.
      window.__getTrialsData = () =>
        psychoJS.experiment._trialsData.map((r) => ({ ...r }));
      // Current QUEST staircase value (the threshold estimate). Fresh per
      // block (new MultiStairHandler); after a recalibration-restart it must
      // return to the start value, proving the abandoned staircase was
      // discarded, not carried over.
      window.__getQuestValue = () =>
        currentLoop?._currentStaircase?.getQuestValue?.() ?? null;
      // Sim-only: flat status snapshot (DefaultMaps → objects) for
      // restart-reset tests.
      window.__getStatus = () => ({
        block: status.block,
        nthBlock: status.nthBlock,
        trial: status.trial,
        block_condition: status.block_condition,
        trialCorrect_thisBlock: status.trialCorrect_thisBlock,
        trialCompleted_thisBlock: status.trialCompleted_thisBlock,
        trialAttempted_thisBlock: status.trialAttempted_thisBlock,
        nthTrialCorrectThisBlockByCondition: Object.fromEntries(
          status.nthTrialCorrectThisBlockByCondition,
        ),
        nthTrialCompletedThisBlockByCondition: Object.fromEntries(
          status.nthTrialCompletedThisBlockByCondition,
        ),
        nthTrialByCondition: Object.fromEntries(status.nthTrialByCondition),
        nthTrialAttemptedByCondition: Object.fromEntries(
          status.nthTrialAttemptedByCondition,
        ),
        currentFunction: status.currentFunction,
        retryThisTrialBool: status.retryThisTrialBool,
      });
    }

    // Screen tests after camera choice (compatibility flow) and before the
    // long RC size/distance calibration. Pipeline params were applied at
    // openWindow; display-precision may update the sticky dither LSB, which
    // survives any later renderer rebuild (e.g. changeResolution).
    await displayPrecisionTestRoutine();
    if (status.terminated) return Scheduler.Event.QUIT;
    await colorPipelineTestPageRoutine();
    if (status.terminated) return Scheduler.Event.QUIT;

    setCurrentFn("rcCalibration");
    if (useCalibration(paramReader)) {
      if (simulateActive) publishPhaseEntered(SIM_PHASE.CALIBRATION);
      rc.keypadHandler.keypad = keypad.handler;
      // Sub-step breadcrumb: stamp RC's active panel task (screenSize,
      // measureDistance, …) into currentFunction so a mid-calibration exit
      // names the exact step. Stopped when the panel's callback fires.
      const stopRcStepWatch = watchRcPanelSteps(rc, setCurrentFn);
      await new Promise((resolve, reject) => {
        const unregister = onStudyTermination(() => {
          stopRcStepWatch();
          resolve();
        });
        rc.panel(
          calibrationTasks,
          "#rc-panel-holder",
          {
            debug: debug || debugBool.current || simulateActive,
            i18n: false,
          },
          async () => {
            stopRcStepWatch();
            unregister();
            if (status.terminated) return;
            if (!experimentStarted.current) {
              experimentStarted.current = true;
              rc.showVideo(false);
              rc.removePanel();
              rc.pauseGaze();
              rc._removeBackground();
              rc.removeKeypadHandler();

              if (
                rc.gazeTracker &&
                rc.gazeTracker.webgazer &&
                rc.gazeTracker.webgazer.videoParamsToReport
              ) {
                const height =
                  rc.gazeTracker.webgazer.videoParamsToReport.height;
                const width = rc.gazeTracker.webgazer.videoParamsToReport.width;
                const WxH = `${width}x${height}`;
                psychoJS.experiment.addData("cameraResolutionXY", WxH);
              }

              // Camera record from RemoteCalibrator (selection + likelyBuiltIn
              // classification + participant opinion + per-camera array).
              // Same pattern as rc.equipmentData, rc.screenData, etc.
              const cameraRecord =
                (rc.cameraData && rc.cameraData.length
                  ? rc.cameraData[rc.cameraData.length - 1]
                  : null) || rc.camera;
              if (cameraRecord && cameraRecord.value) {
                const {
                  selectedCameraName,
                  cameraIncorporation,
                  cameraIncorporationReported,
                  cameraArray,
                  cameraFindSec,
                } = cameraRecord.value;
                if (selectedCameraName !== undefined)
                  psychoJS.experiment.addData(
                    "selectedCameraName",
                    selectedCameraName,
                  );
                // Session-level: permission granted → Choose Camera first shown.
                // null means not recorded; write an empty cell, not 0.
                psychoJS.experiment.addData(
                  "cameraFindSec",
                  cameraFindSec ?? "",
                );
                if (cameraIncorporation !== undefined)
                  psychoJS.experiment.addData(
                    "cameraIncorporation",
                    cameraIncorporation,
                  );
                if (cameraIncorporationReported !== undefined)
                  psychoJS.experiment.addData(
                    "cameraIncorporationReported",
                    cameraIncorporationReported,
                  );
                if (Array.isArray(cameraArray) && cameraArray.length > 0) {
                  // Save the per-camera classification as a small table
                  // (cameraName, class, builtInScore, externalScore) using
                  // four parallel-array columns. RemoteCalibrator reports
                  // 'built-in' (hyphenated) for UI parity; remap to
                  // camelCase 'builtIn' for paper-friendly stats.
                  const toCamelClass = (c) =>
                    c === "built-in" ? "builtIn" : c;
                  const cameraNames = cameraArray.map((c) => c.name).join(", ");
                  const cameraClasses = cameraArray
                    .map((c) => toCamelClass(c.class))
                    .join(", ");
                  const builtInScores = cameraArray
                    .map((c) => c.builtInScore)
                    .join(", ");
                  const externalScores = cameraArray
                    .map((c) => c.externalScore)
                    .join(", ");
                  psychoJS.experiment.addData("cameraName", cameraNames);
                  psychoJS.experiment.addData("class", cameraClasses);
                  psychoJS.experiment.addData("builtInScore", builtInScores);
                  psychoJS.experiment.addData("externalScore", externalScores);
                }
                if (cameraArray !== undefined)
                  psychoJS.experiment.addData("cameraArray", cameraArray);
              }

              if (
                !rc.rulerUnits &&
                paramReader.read("_calibrateDistanceCheckBool")[0]
              ) {
                // participant chose None
                //end experiment
                showExperimentEnding();
                quitPsychoJS(
                  "",
                  false,
                  paramReader,
                  true,
                  false,
                  "calibrationObjectUnavailable",
                );
              }

              if (rc.preCalibrationChoice) {
                psychoJS.experiment.addData(
                  "cameraIsTopCenter",
                  rc.preCalibrationChoice,
                );
              }
              if (rc.screenSizeMeasurements) {
                const SizeCheckRequestedCm =
                  rc.calibrateTrackLengthRequestedCm?.join(", ") || "";
                const SizeCheckEstimatedPxPerCm =
                  rc.calibrateDistancePxPerCm?.join(", ") || "";
                const calibrateScreenSizeJSON = JSON.stringify({
                  experiment: psychoJS.config.experiment.name,
                  participant: thisExperimentInfo.participant,
                  date:
                    util.MonotonicClock.getDateStr() +
                    " " +
                    util.MonotonicClock.getTimeZone(),
                  json: "calibrateScreenSizeJSON",
                  SizeCheckRequestedCm: SizeCheckRequestedCm,
                  SizeCheckEstimatedPxPerCm: SizeCheckEstimatedPxPerCm,
                  ...rc.screenSizeMeasurements,
                });
                psychoJS.experiment.addData(
                  "calibrateScreenSizeJSON",
                  calibrateScreenSizeJSON,
                );
              }
              if (rc.objectMeasurements) {
                psychoJS.experiment.addData(
                  "calibrateDistanceJSON",
                  JSON.stringify(rc.objectMeasurements),
                );
              }

              if (rc.calibrationAttemptsT) {
                const calibrationAttemptsTJSON = JSON.stringify({
                  experiment: psychoJS.config.experiment.name,
                  participant: thisExperimentInfo.participant,
                  date:
                    util.MonotonicClock.getDateStr() +
                    " " +
                    util.MonotonicClock.getTimeZone(),
                  json: "distanceCalibrationJSON",
                  ...rc.calibrationAttemptsT,
                });

                psychoJS.experiment.addData(
                  "distanceCalibrationJSON",
                  calibrationAttemptsTJSON,
                );
              }

              if (rc.distanceCheckJSON) {
                const distanceCheckJSON = rc.distanceCheckJSON;

                try {
                  let blindspotRightEyeNearEdge = null;
                  let blindspotRightEyeFarEdge = null;
                  let blindspotLeftEyeNearEdge = null;
                  let blindspotLeftEyeFarEdge = null;

                  //calibrationAttempts is an object {"calibration1":{...}, "calibration2":{...}, "calibration3":{...}, "calibration4":{...}, "calibration5":{...}}
                  const calibrationAttempts = Object.values(
                    rc.calibrationAttempts,
                  );
                  if (calibrationAttempts && calibrationAttempts.length > 0) {
                    for (let i = calibrationAttempts.length - 1; i >= 0; i--) {
                      // method = blindspot-right-eye-near-edge
                      if (
                        calibrationAttempts[i].method ===
                        "blindspot-right-eye-near-edge"
                      ) {
                        blindspotRightEyeNearEdge = calibrationAttempts[i];
                      }
                      // method = blindspot-right-eye-far-edge
                      if (
                        calibrationAttempts[i].method ===
                        "blindspot-right-eye-far-edge"
                      ) {
                        blindspotRightEyeFarEdge = calibrationAttempts[i];
                      }
                      // method = blindspot-left-eye-near-edge
                      if (
                        calibrationAttempts[i].method ===
                        "blindspot-left-eye-near-edge"
                      ) {
                        blindspotLeftEyeNearEdge = calibrationAttempts[i];
                      }
                      // method = blindspot-left-eye-far-edge
                      if (
                        calibrationAttempts[i].method ===
                        "blindspot-left-eye-far-edge"
                      ) {
                        blindspotLeftEyeFarEdge = calibrationAttempts[i];
                      }
                      if (
                        blindspotRightEyeNearEdge &&
                        blindspotRightEyeFarEdge &&
                        blindspotLeftEyeNearEdge &&
                        blindspotLeftEyeFarEdge
                      ) {
                        break;
                      }
                    }
                  }

                  if (
                    blindspotRightEyeNearEdge &&
                    blindspotRightEyeFarEdge &&
                    blindspotLeftEyeNearEdge &&
                    blindspotLeftEyeFarEdge
                  ) {
                    distanceCheckJSON.rightEyeNearEdgeCm =
                      blindspotRightEyeNearEdge.spotToFixationCm;
                    distanceCheckJSON.rightEyeNearEdgeIpdVpx =
                      blindspotRightEyeNearEdge.ipdVpx;
                    distanceCheckJSON.rightEyeFarEdgeCm =
                      blindspotRightEyeFarEdge.spotToFixationCm;
                    distanceCheckJSON.rightEyeFarEdgeIpdVpx =
                      blindspotRightEyeFarEdge.ipdVpx;
                    distanceCheckJSON.leftEyeNearEdgeCm =
                      blindspotLeftEyeNearEdge.spotToFixationCm;
                    distanceCheckJSON.leftEyeNearEdgeIpdVpx =
                      blindspotLeftEyeNearEdge.ipdVpx;
                    distanceCheckJSON.leftEyeFarEdgeCm =
                      blindspotLeftEyeFarEdge.spotToFixationCm;
                    distanceCheckJSON.leftEyeFarEdgeIpdVpx =
                      blindspotLeftEyeFarEdge.ipdVpx;

                    if (
                      distanceCheckJSON.measuredFactorVpxCm &&
                      distanceCheckJSON.measuredFactorVpxCm.length > 0
                    ) {
                      let rightEyeNearEdgeDeg = [];
                      let rightEyeFarEdgeDeg = [];
                      let leftEyeNearEdgeDeg = [];
                      let leftEyeFarEdgeDeg = [];

                      for (
                        let j = 0;
                        j < distanceCheckJSON.measuredFactorVpxCm.length;
                        j++
                      ) {
                        let eyeToCameraCm_rightEyeNearEdge =
                          distanceCheckJSON.measuredFactorVpxCm[j] /
                          distanceCheckJSON.rightEyeNearEdgeIpdVpx;
                        let eyeToCameraCm_rightEyeFarEdge =
                          distanceCheckJSON.measuredFactorVpxCm[j] /
                          distanceCheckJSON.rightEyeFarEdgeIpdVpx;
                        let eyeToCameraCm_leftEyeNearEdge =
                          distanceCheckJSON.measuredFactorVpxCm[j] /
                          distanceCheckJSON.leftEyeNearEdgeIpdVpx;
                        let eyeToCameraCm_leftEyeFarEdge =
                          distanceCheckJSON.measuredFactorVpxCm[j] /
                          distanceCheckJSON.leftEyeFarEdgeIpdVpx;
                        const rightEyeNearEdgeDeg_value =
                          (2 *
                            Math.atan2(
                              0.5 * distanceCheckJSON.rightEyeNearEdgeCm,
                              eyeToCameraCm_rightEyeNearEdge,
                            ) *
                            180) /
                          Math.PI;
                        const rightEyeFarEdgeDeg_value =
                          (2 *
                            Math.atan2(
                              0.5 * distanceCheckJSON.rightEyeFarEdgeCm,
                              eyeToCameraCm_rightEyeFarEdge,
                            ) *
                            180) /
                          Math.PI;
                        const leftEyeNearEdgeDeg_value =
                          (2 *
                            Math.atan2(
                              0.5 * distanceCheckJSON.leftEyeNearEdgeCm,
                              eyeToCameraCm_leftEyeNearEdge,
                            ) *
                            180) /
                          Math.PI;
                        const leftEyeFarEdgeDeg_value =
                          (2 *
                            Math.atan2(
                              0.5 * distanceCheckJSON.leftEyeFarEdgeCm,
                              eyeToCameraCm_leftEyeFarEdge,
                            ) *
                            180) /
                          Math.PI;
                        rightEyeNearEdgeDeg.push(
                          parseFloat(rightEyeNearEdgeDeg_value.toFixed(1)),
                        );
                        rightEyeFarEdgeDeg.push(
                          parseFloat(rightEyeFarEdgeDeg_value.toFixed(1)),
                        );
                        leftEyeNearEdgeDeg.push(
                          parseFloat(leftEyeNearEdgeDeg_value.toFixed(1)),
                        );
                        leftEyeFarEdgeDeg.push(
                          parseFloat(leftEyeFarEdgeDeg_value.toFixed(1)),
                        );
                      }
                      distanceCheckJSON.rightEyeNearEdgeDeg =
                        rightEyeNearEdgeDeg;
                      distanceCheckJSON.rightEyeFarEdgeDeg = rightEyeFarEdgeDeg;
                      distanceCheckJSON.leftEyeNearEdgeDeg = leftEyeNearEdgeDeg;
                      distanceCheckJSON.leftEyeFarEdgeDeg = leftEyeFarEdgeDeg;
                    }
                  }
                } catch (e) {
                  distanceCheckJSON.error = e.message;
                }

                psychoJS.experiment.addData(
                  "distanceCheckJSON",
                  JSON.stringify({
                    experiment: psychoJS.config.experiment.name,
                    participant: thisExperimentInfo.participant,
                    date:
                      util.MonotonicClock.getDateStr() +
                      " " +
                      util.MonotonicClock.getTimeZone(),
                    json: "distanceCheckJSON",
                    ...distanceCheckJSON,
                  }),
                );
              }

              const sizeCheckJSON = rc.sizeCheckJSON;
              psychoJS.experiment.addData(
                "sizeCheckJSON",
                JSON.stringify({
                  experiment: psychoJS.config.experiment.name,
                  participant: thisExperimentInfo.participant,
                  date:
                    util.MonotonicClock.getDateStr() +
                    " " +
                    util.MonotonicClock.getTimeZone(),
                  json: "sizeCheckJSON",
                  ...sizeCheckJSON,
                }),
              );

              if (rc.rulerLength) {
                psychoJS.experiment.addData("rulerLength", rc.rulerLength);
              }

              if (rc.rulerUnits) {
                psychoJS.experiment.addData("rulerUnit", rc.rulerUnits);
              }

              // rc.pauseDistance();
              // ! clean RC dom
              if (document.querySelector("#rc-panel-holder"))
                document.querySelector("#rc-panel-holder").remove();

              rc.pauseNudger();
              // Get fullscreen
              if (!psychoJS.window._windowAlreadyInFullScreen && !debug) {
                // rc.getFullscreen();
                // await sleep(1000);
              }

              // TODO use actual nearPoint, from RC
              // displayOptions.nearPointXYDeg = [0, 0]; // TEMP
              Screens[0].nearestPointXYZPx = [0, 0]; // TEMP

              Screens[0].measurements.widthCm = rc.screenWidthCm
                ? rc.screenWidthCm.value
                : 30;
              Screens[0].measurements.widthPx = rc.displayWidthPx.value;
              Screens[0].pxPerCm =
                Screens[0].measurements.widthPx /
                Screens[0].measurements.widthCm;

              Screens[0].window = psychoJS.window;
            } else {
              warning(
                "Participant re-calibrated. You may consider discarding the trials before.",
              );
            }
            psychoJS.eventManager.clearKeys();
            resolve();
          },
          null,
          null,
        ).then(
          (result) => {
            if (result === false || status.terminated) {
              stopRcStepWatch();
              unregister();
              resolve();
            }
          },
          (error) => {
            stopRcStepWatch();
            unregister();
            reject(error);
          },
        );
      });
    } else {
      await requestFullscreenSafe(rc);
    }
    if (status.terminated) return Scheduler.Event.QUIT;
    //create Timing Bars
    createTimingBars();
    return Scheduler.Event.NEXT;
  }

  // var frameDur;
  async function updateInfo(needPhoneSurveyBool) {
    setCurrentFn("updateInfo");
    thisExperimentInfo["date"] =
      util.MonotonicClock.getDateStr() +
      " " +
      util.MonotonicClock.getTimeZone();
    thisExperimentInfo[
      "psychopyVersion"
    ] = `${psychoJSPackage.version}-threshold-prod`;

    thisExperimentInfo["deviceType"] = rc.deviceType.value;
    thisExperimentInfo["deviceSystem"] = rc.system.value;
    thisExperimentInfo["deviceSystemFamily"] = rc.systemFamily.value;
    thisExperimentInfo["deviceBrowser"] = rc.browser.value;
    thisExperimentInfo["deviceBrowserVersion"] = rc.browserVersion.value;
    thisExperimentInfo["deviceLanguage"] = rc.userLanguage.value;

    loudspeakerBrowserDetails.current.browser = rc.browser.value;
    loudspeakerBrowserDetails.current.browserVersion = rc.browserVersion.value;

    if (rc.browserVersion.value && rc.browserVersion.value.includes(".")) {
      const versionParts = rc.browserVersion.value.split(".");
      if (versionParts.length > 1) {
        const decimalPart = versionParts[0];
        if (parseInt(decimalPart) >= 100) {
          loudspeakerBrowserDetails.current.browserVersion = versionParts[0];
        } else {
          //only show the first two in the array (decimalPart[0] and decimalPart[1])
          loudspeakerBrowserDetails.current.browserVersion =
            versionParts[0] + "." + versionParts[1];
        }
      }
    }

    thisExperimentInfo[
      "psychojsWindowDimensions"
    ] = `[${psychoJS._window._size.toString()}]`;
    // store frame rate of monitor if we can measure it successfully
    thisExperimentInfo["monitorFrameRate"] =
      psychoJS.window.getActualFrameRate();
    psychoJS.experiment.addData(
      "frameRateReportedByPsychoJS",
      thisExperimentInfo["monitorFrameRate"],
    );

    if (rc.stressFps) {
      psychoJS.experiment.addData("frameRateUnderStress", rc.stressFps.value);
    } else {
      // forcedly make sure that computeRandomMHz is always available
      if (rc.performanceCompute)
        await rc.performanceCompute((result) => {
          psychoJS.experiment.addData(
            "computeRandomMHz",
            result.value.computeRandomMHz,
          );
        });
    }

    // Use the same effective count as compatibility and the preview. A missing
    // API count falls back to computeRandomMHz; unknown remains blank.
    thisExperimentInfo["hardwareConcurrency"] =
      effectiveProcessorCores(rc).cores ?? "";

    // ! add info from the URL:
    // ! disabled as we add Prolific fields in our own ways and we don't want to overwrite
    // ! EasyEyes fields with Prolific fields
    // util.addInfoFromUrl(thisExperimentInfo);

    // record Prolific related info to thisExperimentInfo

    // if (isProlificExperiment()) saveProlificInfo(thisExperimentInfo); //moved this to paramReaderInitialized

    thisExperimentInfo.experiment = getPavloviaProjectName();

    // return Scheduler.Event.NEXT;
    // save elements of thisExperimentInfo to psychoJS.experiment
    // Breadcrumb: stamp currentFunction onto every data row at flush time
    // (unless the flusher already wrote a more specific value, e.g.
    // endLoopIteration's pre-flush capture), so any truncated CSV shows
    // where the participant got to.
    {
      const origNextEntry = psychoJS.experiment.nextEntry.bind(
        psychoJS.experiment,
      );
      psychoJS.experiment.nextEntry = (...args) => {
        if (!("currentFunction" in psychoJS.experiment._currentTrialData)) {
          psychoJS.experiment.addData(
            "currentFunction",
            status.currentFunction ?? "",
          );
        }
        return origNextEntry(...args);
      };
    }
    psychoJS.experiment.addData("URL", window.location.href || "");
    // Which EasyEyes compiler build made this experiment (the compile-time
    // "Compiler updated" date). Constant per experiment: filled on the first
    // row, like URL above.
    psychoJS.experiment.addData("easyEyesVersion", easyEyesVersion());
    psychoJS.experiment.addData("expName", thisExperimentInfo.name);
    psychoJS.experiment.addData("psychopyVersion", thisExperimentInfo.version);
    psychoJS.experiment.addData(
      "hardwareConcurrency",
      thisExperimentInfo.hardwareConcurrency,
    );
    try {
      const deviceMemoryGB = navigator.deviceMemory;
      psychoJS.experiment.addData("deviceMemoryGB", deviceMemoryGB);
    } catch (e) {
      console.log("Error adding deviceMemoryGB to psychoJS.experiment", e);
    }
    psychoJS.experiment.addData("deviceType", thisExperimentInfo.deviceType);
    psychoJS.experiment.addData(
      "deviceSystem",
      thisExperimentInfo.deviceSystem,
    );
    psychoJS.experiment.addData(
      "deviceSystemFamily",
      thisExperimentInfo.deviceSystemFamily,
    );
    psychoJS.experiment.addData(
      "deviceBrowser",
      thisExperimentInfo.deviceBrowser,
    );
    psychoJS.experiment.addData(
      "deviceBrowserVersion",
      thisExperimentInfo.deviceBrowserVersion,
    );
    psychoJS.experiment.addData(
      "deviceLanguage",
      thisExperimentInfo.deviceLanguage,
    );
    psychoJS.experiment.addData(
      "psychojsWindowDimensions",
      thisExperimentInfo.psychojsWindowDimensions,
    );
    psychoJS.experiment.addData("participant", thisExperimentInfo.participant);
    psychoJS.experiment.addData("session", thisExperimentInfo.session);
    psychoJS.experiment.addData("EasyEyesID", thisExperimentInfo.EasyEyesID);
    psychoJS.experiment.addData(
      "PavloviaSessionID",
      thisExperimentInfo.PavloviaSessionID,
    );
    // psychoJS.experiment.addData("date", thisExperimentInfo.date);
    psychoJS.experiment.addData(
      "ProlificParticipantID",
      thisExperimentInfo.ProlificParticipantID,
    );
    psychoJS.experiment.addData(
      "ProlificSessionID",
      thisExperimentInfo.ProlificSessionID,
    );
    psychoJS.experiment.addData(
      "ProlificStudyID",
      thisExperimentInfo.ProlificStudyID,
    );
    try {
      psychoJS.experiment.addData("devicePixelRatio", window.devicePixelRatio);
    } catch (e) {
      console.log("Error adding devicePixelRatio to psychoJS.experiment", e);
    }
    if (needPhoneSurveyBool) psychoJS.experiment.nextEntry();
  }

  var fileClock;
  var filterClock;
  var instructionsClock;

  /* --- BOUNDING BOX --- */
  var boundingBoxPolies;
  var characterSetBoundingBoxPolies;
  var displayCharacterSetBoundingBoxPolies;
  /* --- /BOUNDING BOX --- */

  var thisConditionsFile;
  var trialClock;

  var instructions;
  var instructions2;
  // Canvas (TextStim) instructions used only for targetKind=image with
  // targetTask=adjust, where the image must be able to cover the text.
  var imageAdjustInstructions;

  instructionFont.current = paramReader.read("instructionFont")[0];
  if (paramReader.read("instructionFontSource")[0] === "file")
    instructionFont.current = cleanFontName(instructionFont.current);

  async function experimentInit() {
    setCurrentFn("experimentInit");
    if (simulateActive) publishPhaseEntered(SIM_PHASE.LOADING);
    // Initialize components for Routine "file"
    fileClock = new util.Clock();
    // Initialize components for Routine "filter"
    filterClock = new util.Clock();
    instructionsClock = new util.Clock();

    // 0 is the pre-block sentinel; filterRoutineBegin sets the real 1-based value.
    status.block = 0;
    setActiveBlock(0);
    status.nthBlock = 0;
    // Placeholder; filterRoutineBegin sets this before trialsLoopBegin reads it.
    thisConditionsFile = "conditions/block_1.csv";

    // TODO use actual nearPoint, from RC
    // displayOptions.nearPointXYDeg = [0, 0]; // TEMP
    Screens[0].nearestPointXYZPx = [0, 0]; // TEMP

    Screens[0].measurements.widthCm = rc.screenWidthCm
      ? rc.screenWidthCm.value
      : 30;
    Screens[0].measurements.widthPx = rc.displayWidthPx.value;
    Screens[0].pxPerCm =
      Screens[0].measurements.widthPx / Screens[0].measurements.widthCm;

    Screens[0].window = psychoJS.window;

    psychoJS.inputParameters = Object.keys(getGlossary()).filter(
      (p) => getGlossary()[p].type !== "obsolete",
    );

    syncViewingDistanceCmFromRc();
    addApparatusInfoToData(Screens[0], rc, psychoJS);

    // Initialize components for Routine "trial"
    trialClock = new util.Clock();

    key_resp = new core.Keyboard({
      psychoJS: psychoJS,
      clock: new util.Clock(),
      waitForStart: true,
    });

    fixation = new Fixation();
    Screens[0].fixationConfig.stim = fixation;
    vernier = new VernierStim();

    const psychojsTextStimConfig = {
      win: psychoJS.window,
      color: new util.Color("black"),
      characterSet: readFontMetricsCharacterSet(paramReader),
    };
    target = new visual.TextStim({
      name: "target",
      ...psychojsTextStimConfig,
      ...targetTextStimConfig,
    });
    flanker1 = new visual.TextStim({
      name: "flanker1",
      ...psychojsTextStimConfig,
      ...targetTextStimConfig,
    });
    flanker2 = new visual.TextStim({
      name: "flanker2",
      ...psychojsTextStimConfig,
      ...targetTextStimConfig,
    });
    flanker3 = new visual.TextStim({
      name: "flanker3",
      ...psychojsTextStimConfig,
      ...targetTextStimConfig,
    });
    flanker4 = new visual.TextStim({
      name: "flanker4",
      ...psychojsTextStimConfig,
      ...targetTextStimConfig,
    });

    showCharacterSet = new visual.TextStim({
      win: psychoJS.window,
      name: "showCharacterSet",
      text: "",
      font: "Arial",
      units: "pix",
      pos: [0, 0],
      height: 1.0,
      wrapWidth: window.innerWidth,
      ori: 0.0,
      color: new util.Color("black"),
      opacity: 1.0,
      depth: -5.0,
      autoLog: false,
    });

    trialCounter = new visual.TextStim({
      ...trialCounterConfig,
      win: psychoJS.window,
      font: instructionFont.current,
      color: new util.Color("black"),
      autoLog: false,
    });

    showImage = new visual.ImageStim({
      win: psychoJS.window,
      depth: -10.0,
    });

    targetImage = new visual.ImageStim({
      win: psychoJS.window,
      depth: -10.0,
    });

    targetSpecs = new visual.TextStim({
      ...targetSpecsConfig,
      win: psychoJS.window,
      font: instructionFont.current,
      color: new util.Color("black"),
      autoLog: false,
    });

    conditionName = new visual.TextStim({
      ...conditionNameConfig,
      win: psychoJS.window,
      font: instructionFont.current,
      color: new util.Color("black"),
      autoLog: false,
    });

    instructions = new HTMLTextStim({
      ...instructionsConfig,
      win: psychoJS.window,
      textRenderer: renderInstructionMarkdown,
      name: "instructions",
      font: instructionFont.current,
      color: "#000000",
      pos: [-window.innerWidth * 0.4, window.innerHeight * 0.4],
      alignVert: "top",
    });

    instructions2 = new HTMLTextStim({
      ...instructionsConfig,
      win: psychoJS.window,
      textRenderer: renderInstructionMarkdown,
      name: "instructions2",
      font: instructionFont.current,
      color: "#000000",
      pos: [-window.innerWidth * 0.4, -window.innerHeight * 0.4],
      alignVert: "bottom",
    });

    // For targetKind=image + targetTask=adjust the required z-order is
    // fixation > image > instructions. The DOM `instructions` overlay always
    // floats above the canvas, so these instructions are drawn on the canvas
    // instead, where the (later-added, hence higher) image can cover them.
    imageAdjustInstructions = new visual.TextStim({
      ...instructionsConfig,
      win: psychoJS.window,
      name: "imageAdjustInstructions",
      font: instructionFont.current,
      color: new util.Color("#000000"),
      pos: [-window.innerWidth * 0.4, window.innerHeight * 0.4],
      alignVert: "top",
      autoLog: false,
      autoDraw: false,
    });

    characterSetBoundingRects = generateCharacterSetBoundingRects_New(
      paramReader,
      cleanFontName,
      Screens[0].pxPerCm,
    );

    await parseImageFolders();
    await parseTargetSoundListFolders();

    dummyStim.current = new visual.TextStim({
      win: psychoJS.window,
      name: "dummy",
      text: "",
      font: "Arial",
      units: "pix",
      pos: [0, 0],
      height: 1.0,
      wrapWidth: window.innerWidth,
      ori: 0.0,
      color: new util.Color("black"),
      opacity: 0.0,
      depth: -5.0,
      autoLog: false,
      autoDraw: false,
    });

    getTinyHint();
    positionInstructionStims = createInstructionStimPositioner(
      trialCounter,
      renderObj.tinyHint,
    );
    // tinyHint shows translated phrases → direction follows the UI language.
    renderObj.tinyHint.setDirection(
      readi18nPhrases("EE_LanguageDirection", rc.language.value) === "RTL"
        ? "rtl"
        : "ltr",
      rc.language.value,
    );

    /* --- BOUNDING BOX --- */
    // Generate the bounding boxes to be displayed superimposing...
    [
      boundingBoxPolies, // ... the triplet.
      characterSetBoundingBoxPolies, // ... the triplet.
      displayCharacterSetBoundingBoxPolies, // .. the full character set displayed during response time.
    ] = generateBoundingBoxPolies(paramReader, psychoJS);
    /* --- BOUNDING BOX --- */

    /* --------------------------------- READING -------------------------------- */

    // Paragraph that will eventually be displayed during trials
    // Initiated with default values
    readingParagraph = new Paragraph(
      [],
      0,
      undefined,
      {
        win: psychoJS.window,
        name: "readingParagraph",
        text: "",
        font: "Arial",
        units: "pix",
        pos: [0, 0],
        height: undefined,
        wrapWidth: window.innerWidth, // nowrap
        ori: 0.0,
        opacity: 1.0,
        depth: 1,
        isInstruction: false,
        alignHoriz: "left",
        alignVert: "center",
        autoDraw: false,
        autoLog: false,
        padding: paramReader.read("fontPadding", "__ALL_BLOCKS__")[0],
        letterSpacing: 0,
        kerning: paramReader.read("fontKerning", "__ALL_BLOCKS__")[0],
      },
      paramReader,
    );
    /* -------------------------------------------------------------------------- */

    // Create some handy timers
    markDurationOfSetup();
    clock.global = new util.Clock(); // to track the time since experiment started
    routineTimer = new util.CountdownTimer(); // to track time remaining of each (non-slip) routine
    routineClock = new util.Clock();

    // Extra clocks for clear timing
    initInstructionClock = new util.Clock();
    eduInstructionClock = new util.Clock();
    trialInstructionClock = new util.Clock();
    blockScheduleFinalClock = new util.Clock();

    // TODO Not working
    if (rc.languageDirection.value === "RTL") {
      Object.assign(document.querySelector("canvas").style, {
        direction: "rtl",
      });
    }

    grid.current = new Grid("disabled", Screens[0], psychoJS);

    // create experiment-wide progress bar
    createExperimentProgressBar();
    hideExperimentProgressBar();

    // start matlab
    if (useMatlab.current) {
      await sendMessage(
        "Record " + thisExperimentInfo.experiment + "-",
        thisExperimentInfo.participant,
        "-gaze",
      );
      await waitForSignal("Recording", () => {
        console.log("matlab start recording");
      });
    }

    return Scheduler.Event.NEXT;
  }

  var t;
  var frameN;
  var preRenderFrameN;
  var continueRoutine;
  var fileComponents;
  var frameRemains;

  function fileRoutineBegin(snapshot) {
    return async function () {
      setCurrentFn("fileRoutineBegin");
      TrialHandler.fromSnapshot(snapshot); // ensure that .thisN vals are up to date

      //------Prepare to start Routine 'file'-------
      t = 0;
      fileClock.reset(); // clock
      frameN = -1;
      continueRoutine = true; // until we're told otherwise
      // update component parameters for each repeat
      // keep track of which components have finished
      fileComponents = [];

      for (const thisComponent of fileComponents)
        if ("status" in thisComponent)
          thisComponent.status = PsychoJS.Status.NOT_STARTED;
      return Scheduler.Event.NEXT;
    };
  }

  function fileRoutineEachFrame() {
    return async function () {
      setCurrentFn("fileRoutineEachFrame");
      //------Loop for each frame of Routine 'file'-------
      // get current time
      t = fileClock.getTime();
      frameN = frameN + 1; // number of completed frames (so 0 is the first frame)
      // update/draw components on each frame
      // Consume Escape so it does not accumulate. Quitting is a deliberate
      // choice on the fullscreen-exit pause overlay, not a side effect of Esc.
      psychoJS.eventManager.getKeys({ keyList: ["escape"] });
      if (psychoJS.experiment.experimentEnded) {
        return quitPsychoJS(
          "",
          false,
          paramReader,
          undefined,
          undefined,
          "escapeKey",
        );
      }

      // check if the Routine should terminate
      if (!continueRoutine) {
        // a component has requested a forced-end of Routine
        continueRoutine = true;
        return Scheduler.Event.NEXT;
      }

      continueRoutine = false; // reverts to True if at least one component still running
      for (const thisComponent of fileComponents)
        if (
          "status" in thisComponent &&
          thisComponent.status !== PsychoJS.Status.FINISHED
        ) {
          continueRoutine = true;
          break;
        }

      // refresh the screen if continuing
      if (continueRoutine) {
        return Scheduler.Event.FLIP_REPEAT;
      } else {
        continueRoutine = true;
        return Scheduler.Event.NEXT;
      }
    };
  }

  function fileRoutineEnd() {
    return async function () {
      setCurrentFn("fileRoutineEnd");
      //------Ending Routine 'file'-------
      for (const thisComponent of fileComponents) {
        if (typeof thisComponent.setAutoDraw === "function") {
          thisComponent.setAutoDraw(false);
        }
      }
      // the Routine "file" was not non-slip safe, so reset the non-slip timer
      routineTimer.reset();
      routineClock.reset();

      return Scheduler.Event.NEXT;
    };
  }

  function _instructionSetup(
    text,
    blockOrCondition,
    bigMargin = true,
    wrapRatio = 0.9,
    altCorner = undefined,
  ) {
    setCurrentFn("_instructionSetup");
    instructionsConfig.height = getParamValueForBlockOrCondition(
      "instructionFontSizePt",
      blockOrCondition,
    );
    const marginOffset = getInstructionTextMarginPx(bigMargin);
    const wrapWidthPx = window.innerWidth * wrapRatio - 2 * marginOffset;

    // Instruction RTL is governed by the UI *translation* language
    // (EE_LanguageDirection), not by the stimulus font's direction — the
    // instruction text comes from readi18nPhrases, i.e. the translation, so it
    // follows the translation's declared direction. (fontDirection still
    // drives stimulus direction via the global set in setFontGlobalState.)
    const languageDirection = readi18nPhrases(
      "EE_LanguageDirection",
      rc.language.value,
    );
    const isRTL = languageDirection === "RTL";
    // DOM overlay: browser bidi handles RTL punctuation/alignment natively
    // (the old canvas path needed manual punctuation flipping here).
    instructions.setDirection(isRTL ? "rtl" : "ltr", rc.language.value);

    instructions.setAlignHoriz(isRTL ? "right" : "left");

    // Default anchor pos (used when no specific corner is requested).
    const defaultPos = isRTL
      ? [
          window.innerWidth / 2 - marginOffset,
          window.innerHeight / 2 - marginOffset,
        ]
      : [
          -window.innerWidth / 2 + marginOffset,
          window.innerHeight / 2 - marginOffset,
        ];
    instructions.setPos(defaultPos);

    instructionsClock.reset(); // clock
    // t = 0;
    // frameN = -1;
    continueRoutine = true;
    instructions.setWrapWidth(wrapWidthPx);
    instructions.setText(text);
    updateColor(instructions, "instruction", blockOrCondition);
    instructions.setAutoDraw(true);
    dynamicSetSize([instructions], instructionsConfig.height);

    // If a target corner was requested, shift the anchor so the rendered
    // text block's appropriate EDGE (not the alignHoriz anchor point) lands
    // on that corner. This keeps the language-direction alignment intact
    // (e.g. LTR text remains left-aligned) but prevents the block from
    // overflowing the viewport.
    if (altCorner) {
      let textWidthPx;
      try {
        const bb = instructions.getBoundingBox();
        textWidthPx =
          bb && bb.width > 0 ? Math.min(bb.width, wrapWidthPx) : wrapWidthPx;
      } catch (e) {
        textWidthPx = wrapWidthPx;
      }
      const W = window.innerWidth;
      const H = window.innerHeight;
      const y = H / 2 - marginOffset;
      let x;
      switch (altCorner) {
        case "upperLeft":
          // Block's left edge at -W/2 + margin.
          x = isRTL
            ? -W / 2 + marginOffset + textWidthPx
            : -W / 2 + marginOffset;
          break;
        case "upperRight":
          // Block's right edge at W/2 - margin.
          x = isRTL ? W / 2 - marginOffset : W / 2 - marginOffset - textWidthPx;
          break;
        case "top":
          // Block centered horizontally.
          x = isRTL ? textWidthPx / 2 : -textWidthPx / 2;
          break;
        default:
          x = defaultPos[0];
      }
      instructions.setPos([x, y]);
    }
  }

  // Visible text of an instruction phrase: render any markdown/HTML to HTML
  // (as the DOM instruction overlays do), then extract the plain text,
  // preserving line breaks. Needed by canvas TextStims, which draw raw text.
  // Instruction setup for targetKind=image with targetTask=adjust. Unlike
  // _instructionSetup (DOM overlay, always above the canvas), this draws the
  // text on the canvas via imageAdjustInstructions, added to the draw list
  // before the image so the z-order is fixation > image > instructions.
  // Mirrors _instructionSetup's layout (margin, RTL, altCorner) with
  // wrapRatio=0.25 and its side effects (instructionsClock reset,
  // continueRoutine).
  function _imageAdjustInstructionSetup(
    text,
    blockOrCondition,
    altCorner = undefined,
  ) {
    setCurrentFn("_imageAdjustInstructionSetup");
    const heightPt = getParamValueForBlockOrCondition(
      "instructionFontSizePt",
      blockOrCondition,
    );
    const marginOffset = getInstructionTextMarginPx(false);
    const wrapWidthPx = window.innerWidth * 0.25 - 2 * marginOffset;
    const isRTL =
      readi18nPhrases("EE_LanguageDirection", rc.language.value) === "RTL";
    imageAdjustInstructions.setDirection(isRTL ? "rtl" : "ltr");
    imageAdjustInstructions.setLanguage(rc.language.value);
    imageAdjustInstructions.setAlignHoriz(isRTL ? "right" : "left");
    imageAdjustInstructions.setPos([
      isRTL
        ? window.innerWidth / 2 - marginOffset
        : -window.innerWidth / 2 + marginOffset,
      window.innerHeight / 2 - marginOffset,
    ]);

    instructionsClock.reset();
    continueRoutine = true;
    imageAdjustInstructions.setWrapWidth(wrapWidthPx);
    imageAdjustInstructions.setText(plainTextOfInstruction(text));
    updateColor(imageAdjustInstructions, "instruction", blockOrCondition);
    imageAdjustInstructions.setAutoDraw(true);
    dynamicSetSize([imageAdjustInstructions], heightPt);

    // Same corner placement as _instructionSetup (instructionForStimulusLocation):
    // shift the anchor so the rendered block's appropriate EDGE lands on the
    // requested corner, keeping the language-direction alignment intact.
    if (altCorner) {
      let textWidthPx;
      try {
        const bb = imageAdjustInstructions.getBoundingBox();
        textWidthPx =
          bb && bb.width > 0 ? Math.min(bb.width, wrapWidthPx) : wrapWidthPx;
      } catch (e) {
        textWidthPx = wrapWidthPx;
      }
      const W = window.innerWidth;
      const y = window.innerHeight / 2 - marginOffset;
      let x;
      switch (altCorner) {
        case "upperLeft":
          // Block's left edge at -W/2 + margin.
          x = isRTL
            ? -W / 2 + marginOffset + textWidthPx
            : -W / 2 + marginOffset;
          break;
        case "upperRight":
          // Block's right edge at W/2 - margin.
          x = isRTL ? W / 2 - marginOffset : W / 2 - marginOffset - textWidthPx;
          break;
        case "top":
          // Block centered horizontally.
          x = isRTL ? textWidthPx / 2 : -textWidthPx / 2;
          break;
        default:
          x = undefined;
      }
      if (typeof x === "number") imageAdjustInstructions.setPos([x, y]);
    }
  }

  async function _instructionRoutineEachFrame() {
    setCurrentFn("_instructionRoutineEachFrame");
    if (fullscreenPauseIsActive()) {
      psychoJS.eventManager.clearKeys();
      return Scheduler.Event.FLIP_REPEAT;
    }
    positionInstructionStims();

    t = instructionsClock.getTime();
    frameN = frameN + 1;

    liveUpdateTrialCounter(
      rc.language.value,
      showCounterBool,
      showViewingDistanceBool,
      undefined,
      undefined,
      status.block,
      totalBlocks.current,
      viewingDistanceCm.current,
      targetKind.current,
      trialCounter,
    );

    if (toShowCursor()) {
      continueRoutine = false;
      cancelActiveMicrophonePreflight();
      try {
        instructions.setAutoDraw(false);
        instructions2.setAutoDraw(false);
      } catch (e) {}
      removeProceedButton();
      return Scheduler.Event.NEXT;
    }

    if (
      (!continueRoutine || clickedContinue.current) &&
      !isMicrophonePreflightBlocking()
    ) {
      if (await requireFullscreenForTrialInitiation(rc)) {
        continueRoutine = true;
        clickedContinue.current = false;
        psychoJS.eventManager.clearKeys();
        if (
          !document.getElementById("threshold-proceed-button") &&
          canClick(responseType.current) &&
          targetKind.current !== "reading"
        ) {
          addProceedButton(rc.language.value, paramReader);
        }
        return Scheduler.Event.FLIP_REPEAT;
      }
      continueRoutine = true;
      clickedContinue.current = false;
      return Scheduler.Event.NEXT;
    }

    continueRoutine = true;

    if (
      !isMicrophonePreflightBlocking() &&
      keypad.handler &&
      keypad.handler.inUse(status.block) &&
      _key_resp_allKeys.current
        .map((r) => r.name)
        .some((s) =>
          [
            "return",
            readi18nPhrases("T_RETURN", rc.language.value).toLowerCase(),
          ].includes(s.toLowerCase()),
        )
    ) {
      continueRoutine = false;
      removeProceedButton();
      if (keypad.handler) {
        keypad.handler.clearKeys();
      }
    }
    switchKind(targetKind.current, {
      letter: async () => {
        if (
          canType(responseType.current) &&
          psychoJS.eventManager.getKeys({ keyList: ["return"] }).length > 0 &&
          frameN > 2
        ) {
          // measureLuminance=measure: this key press connects the ColorCAL
          // and, once connected, returns to full screen; the instructions
          // stay until both are done (see colorCALReadyForBlock).
          if (!(await measuringBlockReady(status.block))) return;
          loggerText(
            "Inside switchKind [letter] if statement of _instructionRoutineEachFrame",
          );
          continueRoutine = false;
          removeProceedButton();
        }
      },
      reading: async () => {
        if (
          psychoJS.eventManager.getKeys({ keyList: ["space"] }).length > 0 &&
          frameN > 2 &&
          !isMicrophonePreflightBlocking()
        ) {
          // Reading has no Proceed button, so SPACE is its only gesture for
          // connecting the ColorCAL and returning to full screen.
          if (!(await measuringBlockReady(status.block))) return;
          continueRoutine = false;
          removeProceedButton();
        }
      },
      sound: () => {
        if (
          psychoJS.eventManager.getKeys({ keyList: ["return"] }).length > 0 &&
          frameN > 2
        ) {
          continueRoutine = false;
          removeProceedButton();
        }
      },
      image: () => {
        if (
          psychoJS.eventManager.getKeys({ keyList: ["return"] }).length > 0 &&
          frameN > 2
        ) {
          continueRoutine = false;
          removeProceedButton();
        }
      },
      // The kinds of adjustment (components/adjustmentTasks.js) all run the
      // same way, here and below.
      [ADJUST_TO_EQUILUMINANCE]: () => {
        if (
          psychoJS.eventManager.getKeys({ keyList: ["return"] }).length > 0 &&
          frameN > 2
        ) {
          continueRoutine = false;
          removeProceedButton();
        }
      },
      [ADJUST_TO_UNIQUE_HUE]: ADJUST_TO_EQUILUMINANCE,
      vocoderPhrase: () => {
        if (
          psychoJS.eventManager.getKeys({ keyList: ["return"] }).length > 0 &&
          frameN > 2
        ) {
          continueRoutine = false;
          removeProceedButton();
        }
      },
      repeatedLetters: () => {
        if (
          canType(responseType.current) &&
          psychoJS.eventManager.getKeys({ keyList: ["return"] }).length > 0 &&
          frameN > 2
        ) {
          continueRoutine = false;
          removeProceedButton();
        }
      },
      rsvpReading: () => {
        if (
          !isMicrophonePreflightBlocking() &&
          canType(responseType.current) &&
          psychoJS.eventManager.getKeys({ keyList: ["return"] }).length > 0 &&
          frameN > 2
        ) {
          continueRoutine = false;
          removeProceedButton();
        }
      },
      movie: async () => {
        if (
          (canType(responseType.current) ||
            keypadActive(responseType.current)) &&
          psychoJS.eventManager.getKeys({ keyList: ["return"] }).length > 0 &&
          frameN > 2
        ) {
          if (!(await measuringBlockReady(status.block))) return;
          loggerText(
            "Inside switchKind [movie] if statement of _instructionRoutineEachFrame",
          );
          continueRoutine = false;
          removeProceedButton();
        }
      },
      vernier: () => {
        if (
          canType(responseType.current) &&
          psychoJS.eventManager.getKeys({ keyList: ["return"] }).length > 0 &&
          frameN > 2
        ) {
          loggerText(
            "Inside switchKind [vernier] if statement of _instructionRoutineEachFrame",
          );
          continueRoutine = false;
          removeProceedButton();
        }
      },
    });

    psychoJS.eventManager.getKeys({ keyList: ["escape"] });
    if (psychoJS.experiment.experimentEnded) {
      removeBeepButton();

      return quitPsychoJS(
        "",
        false,
        paramReader,
        undefined,
        undefined,
        "escapeKey",
      );
    }

    return Scheduler.Event.FLIP_REPEAT;
  }

  // async function _instructionRoutineEnd() {
  //   instructions.setAutoDraw(false);

  //   document.removeEventListener("click", _clickContinue);
  //   document.removeEventListener("touchend", _clickContinue);

  //   routineTimer.reset();
  //   routineClock.reset();

  //   return Scheduler.Event.NEXT;
  // }

  var blocks;
  var currentLoop;
  var trialsLoopScheduler;
  // Builds the task list (instructions + trials loop + end-of-block
  // iteration) for one block. Defined inside blocksLoopBegin and published
  // here so endLoopIteration can re-schedule the current block when a
  // recalibration requests a block restart.
  var scheduleOneBlock;
  // The current block's snapshot, stashed as each block STARTS (in
  // importConditions' "block" branch) so endLoopIteration can re-schedule a
  // fresh copy of THAT block on a recalibration restart — the blocks
  // TrialHandler iterator is already consumed by then. (Stashing at
  // scheduling time would leave it pointing at the LAST block in run order.)
  var currentBlockSnapshot;
  let responseSkipBlockForWhomRemover;

  function blocksLoopBegin(blocksLoopScheduler, snapshot) {
    return async function () {
      setCurrentFn("blocksLoopBegin");
      loggerText("blocksLoopBegin");
      TrialHandler.fromSnapshot(snapshot); // update internal variables (.thisN etc) of the loop

      // set up handler to look after randomisation of conditions etc
      const blockTrialList = getBlocksTrialList(
        paramReader,
        blockOrder.current,
      );
      blocks = new TrialHandler({
        psychoJS: psychoJS,
        nReps: 1,
        method: TrialHandler.Method.SEQUENTIAL,
        extraInfo: thisExperimentInfo,
        originPath: undefined,
        trialList: blockTrialList,
        seed: handlerSeed("blocks"),
        name: "blocks",
      });
      psychoJS.experiment.addLoop(blocks); // add the loop to the experiment

      /* -------------------------------------------------------------------------- */
      // Preset params
      // CONSERVATION OF THE BLOCK NUMBER: the first block to run is not
      // necessarily block 1 (block 1 may be disabled, and shuffling reorders
      // blocks), so preset from the first block in the run order by its
      // conserved block number rather than assuming block 1.
      const firstBlock = blockOrder.current[0];
      // ! Set current targetKind for the block
      targetKind.current = targetKindOfBlock(paramReader, firstBlock);

      // ! Set current task for the block
      // TODO support multiple target tasks in one block
      // TODO support multiple target tasks in one condition, e.g., identify,questionAndAnswer?
      targetTask.current = readTargetTask(`${firstBlock}_1`);

      /* -------------------------------------------------------------------------- */

      // Schedule all the trials in the trialList:
      scheduleOneBlock = function (blocksLoopScheduler, _thisBlock, snapshot) {
        const tasks = [];
        const argSets = [];
        const add = (task, ...args) => {
          tasks.push(task);
          argSets.push(args);
        };
        // TODO currently only works if identify is set explicitly as the target task.
        // Use thisTargetTask to use identify as the default
        // const thisTargetTask = paramReader.read(
        //   "targetTask",
        //   _thisBlock.block
        // )[0];
        // safety net: compiler should already have removed disabled conditions
        const conditions = TrialHandler.importConditions(
          psychoJS.serverManager,
          `conditions/block_${_thisBlock.block}.csv`,
        ).filter((c) =>
          paramReader.read("conditionEnabledBool", c.block_condition),
        );
        add(importConditions(snapshot, "block"));
        add(filterRoutineBegin(snapshot));
        add(filterRoutineEachFrame());
        add(filterRoutineEnd());

        // DELETE
        // if (
        //   conditions.every(
        //     (c) =>
        //       typeof c["conditionEnabledBool"] !== "undefined" &&
        //       String(c["conditionEnabledBool"]).toLowerCase() === "false",
        //   )
        // )
        //   continue;
        if (
          conditions.every(
            (c) =>
              typeof c["showImage"] !== "undefined" &&
              String(c["showImage"]).toLowerCase() !== "" &&
              paramReader.read("targetKind", c["block_condition"]) !==
                "sound" &&
              paramReader.read("targetKind", c["block_condition"]) !== "image",
          )
        ) {
          if (simulateActive)
            add(async function () {
              window.__showImageDisplayCount =
                (window.__showImageDisplayCount ?? 0) + 1;
              publishPhaseEntered(SIM_PHASE.SHOWIMAGE);
              return Scheduler.Event.NEXT;
            });
          conditions.forEach((c) => {
            add(
              showImageBegin(
                c["showImage"],
                canClick(responseType.current),
                paramReader.read("showCounterBool", c["block_condition"]),
                paramReader.read(
                  "showViewingDistanceBool",
                  c["block_condition"],
                ),
                trialCounter,
                instructions,
                targetSpecs,
                conditionName,
                paramReader.read("showConditionNameBool", c.block_condition),
                paramReader.read("conditionName", c.block_condition),
                paramReader.read("showTargetSpecsBool", c.block_condition),
                colorRGBASnippetToRGBA(
                  paramReader.read("screenColorRGBA", c["block_condition"]),
                ),
                showImage,
                rc.language.value,
                Number(
                  paramReader.read(
                    "showImageSpareFraction",
                    c["block_condition"],
                  ),
                ) || 0,
                paramReader.read("showImageWhere", c["block_condition"]) ||
                  "top",
                c["block_condition"],
              ),
            );
            add(
              showImageEachFrame(
                canType(responseType.current),
                canClick(responseType.current),
                rc.language.value,
              ),
            );
            add(showImageEnd(showImage));
          });
          // Restart seam (A-slim): give display-only showImage blocks the
          // same recalibration-restart capability as trial blocks, WITHOUT
          // the nextEntry/showCursor/stop that endLoopIteration does — those
          // would change showImage data output. performRestartIfNeeded only
          // re-schedules on a restart and is a no-op otherwise; the wrapper
          // returns NEXT so the scheduler advances.
          add(async function () {
            performRestartIfNeeded(blocksLoopScheduler);
            return Scheduler.Event.NEXT;
          });
          return { tasks, argSets };
        }

        // only when not answering questions
        switchTask(_thisBlock.targetTask, {
          detect: () => {
            switchKind(_thisBlock.targetKind, {
              sound: () => {
                add(initInstructionRoutineBegin(snapshot));
                add(initInstructionRoutineEachFrame());
                add(initInstructionRoutineEnd());
              },
            });
          },
          identify: () => {
            add(initInstructionRoutineBegin(snapshot));
            add(initInstructionRoutineEachFrame());
            add(initInstructionRoutineEnd());

            switchKind(_thisBlock.targetKind, {
              letter: () => {
                add(eduInstructionRoutineBegin(snapshot));
                add(eduInstructionRoutineEachFrame());
                add(eduInstructionRoutineEnd(snapshot));
              },
              vernier: () => {
                add(eduInstructionRoutineBegin(snapshot));
                add(eduInstructionRoutineEachFrame());
                add(eduInstructionRoutineEnd(snapshot));
              },
            });
          },

          questionAnswer: () => {
            if (
              targetKind.current === "image" ||
              hasQuestionAndAnswerBlockInstructions(
                paramReader,
                _thisBlock.block,
              )
            ) {
              add(initInstructionRoutineBegin(snapshot));
              add(initInstructionRoutineEachFrame());
              add(initInstructionRoutineEnd());
            }
          },
          questionAndAnswer: () => {
            // Reading + simultaneous questionAndAnswer needs the normal block
            // instruction routine so the reading paragraph gets set up (font,
            // pages, sizing). The image case already does the same.
            // Pure questionAndAnswer (no stimulus) has no default block
            // instructions, but the routine must still run when the
            // experimenter supplied instructionForBlock.
            if (
              targetKind.current === "image" ||
              isReadingWithSimultaneousQuestionAndAnswer(
                `${_thisBlock.block}_1`,
              ) ||
              hasQuestionAndAnswerBlockInstructions(
                paramReader,
                _thisBlock.block,
              )
            ) {
              add(initInstructionRoutineBegin(snapshot));
              add(initInstructionRoutineEachFrame());
              add(initInstructionRoutineEnd());
            }
          },
          adjust: () => {
            add(initInstructionRoutineBegin(snapshot));
            add(initInstructionRoutineEachFrame());
            add(initInstructionRoutineEnd());
          },
          [ADJUST_TO_EQUILUMINANCE]: () => {
            add(initInstructionRoutineBegin(snapshot));
            add(initInstructionRoutineEachFrame());
            add(initInstructionRoutineEnd());
          },
          [ADJUST_TO_UNIQUE_HUE]: ADJUST_TO_EQUILUMINANCE,
        });

        trialsLoopScheduler = new Scheduler(psychoJS);
        add(trialsLoopBegin(trialsLoopScheduler, snapshot));
        add(trialsLoopScheduler);
        add(trialsLoopEnd);

        // only when not answering questions
        switchTask(_thisBlock.targetTask, {
          identify: () => {
            switchKind(_thisBlock.targetKind, {
              reading: () => {
                add(blockSchedulerFinalRoutineBegin(snapshot));
                add(blockSchedulerFinalRoutineEachFrame());
                add(blockSchedulerFinalRoutineEnd());
              },
            });
          },
        });

        add(endLoopIteration(blocksLoopScheduler, snapshot));

        return { tasks, argSets };
      };

      for (const _thisBlock of blocks) {
        const snapshot = blocks.getSnapshot();
        const { tasks, argSets } = scheduleOneBlock(
          blocksLoopScheduler,
          _thisBlock,
          snapshot,
        );
        for (let i = 0; i < tasks.length; i++)
          blocksLoopScheduler.add(tasks[i], ...argSets[i]);
      }

      return Scheduler.Event.NEXT;
    };
  }

  var trialsConditions;
  var trials;
  function trialsLoopBegin(trialsLoopScheduler, snapshot) {
    return async function () {
      setCurrentFn("trialsLoopBegin");
      // setup a MultiStairTrialHandler
      trialsConditions = TrialHandler.importConditions(
        psychoJS.serverManager,
        thisConditionsFile,
      );
      trialsConditions = trialsConditions.map((condition) =>
        Object.assign(condition, { label: condition["block_condition"] }),
      );
      // safety net: compiler should already have removed disabled conditions
      trialsConditions = trialsConditions.filter(
        (c) =>
          paramReader.read("conditionEnabledBool", c.block_condition) &&
          paramReader.read("conditionTrials", c.block_condition) > 0,
      );
      // The reading PIPELINE renders one condition's pages; a reading-kind
      // PURE questionAndAnswer block (spare fraction 0) runs the generic
      // full-screen Q&A pipeline instead, which serves every condition.
      const isPureQaBlock =
        (targetTask.current === "questionAndAnswer" ||
          targetTask.current === "questionAnswer") &&
        targetKind.current !== "image" &&
        !isReadingWithSimultaneousQuestionAndAnswer(`${status.block}_1`);
      if (targetKind.current === "reading" && !isPureQaBlock)
        trialsConditions = trialsConditions.slice(0, 1);
      // Progress bar will be updated by updateExperimentProgressBar() calls
      // nTrialsTotal
      // totalTrialsThisBlock.current = trialsConditions
      //   .map((c) => paramReader.read("conditionTrials", c.block_condition))
      //   .reduce((a, b) => a + b, 0);
      const maxTrials = Math.ceil(
        paramReader.block_conditions
          .filter((bc) => Number(bc.split("_")[0]) === status.block)
          .filter((bc) => paramReader.read("conditionTrials", bc) > 0)
          .map(
            (bc) =>
              paramReader.read("conditionTrials", bc) *
              paramReader.read("thresholdAllowedTrialRatio", bc),
          )
          .reduce((a, b) => a + b, 0),
      );
      if (trialsConditions.length === 0 || maxTrials === 0) {
        return Scheduler.Event.NEXT;
      }
      switchTask(targetTask.current, {
        questionAndAnswer: () => {
          if (targetKind.current === "image") {
            trialsConditions = populateQuestDefaults(
              trialsConditions,
              paramReader,
              "sound",
            );
            trials = new data.MultiStairHandler({
              stairType: MultiStairHandler.StaircaseType.QUEST,
              psychoJS: psychoJS,
              name: "trials",
              varName: "trialsVal",
              conditions: trialsConditions,
              method: TrialHandler.Method.FULLRANDOM,
              randomSeed: handlerSeed(`trials-b${status.block}`),
              nTrials: totalTrialsThisBlock.current,
            });
          } else if (
            isReadingWithSimultaneousQuestionAndAnswer(`${status.block}_1`)
          ) {
            // Reading + simultaneous Q&A: one trial per reading page (the
            // reading pipeline serves a single condition).
            trials = new data.TrialHandler({
              psychoJS: psychoJS,
              name: "trials",
              nReps: totalTrialsThisBlock.current,
              trialList: trialsConditions,
              method: TrialHandler.Method.SEQUENTIAL,
              seed: handlerSeed(`trials-b${status.block}`),
            });
          } else {
            // Pure Q&A: ONE TRIAL PER QUESTION. The trialList repeats each
            // condition's entry once per ITS questions (conditions may have
            // different question counts — glossary questionAnswer), in the
            // plan's trial order, so conditions drop out as their questions
            // end. nReps is 1; totalTrialsThisBlock counts every question.
            trials = new data.TrialHandler({
              psychoJS: psychoJS,
              name: "trials",
              nReps: 1,
              trialList: qaPlanThisBlock.current.questions.map(
                (q) => trialsConditions[q.conditionIndex],
              ),
              method: TrialHandler.Method.SEQUENTIAL,
              seed: handlerSeed(`trials-b${status.block}`),
            });
          }
        },
        identify: () => {
          switchKind(targetKind.current, {
            reading: () => {
              trials = new data.TrialHandler({
                psychoJS: psychoJS,
                name: "trials",
                nReps: totalTrialsThisBlock.current,
                trialList: trialsConditions,
                method: TrialHandler.Method.SEQUENTIAL,
                seed: handlerSeed(`trials-b${status.block}`),
              });
            },
            letter: () => {
              trialsConditions = populateQuestDefaults(
                trialsConditions,
                paramReader,
                targetKind.current,
              );
              trials = new data.MultiStairHandler({
                stairType: MultiStairHandler.StaircaseType.QUEST,
                psychoJS: psychoJS,
                name: "trials",
                varName: "trialsVal",
                conditions: trialsConditions,
                method: TrialHandler.Method.FULLRANDOM,
                randomSeed: handlerSeed(`trials-b${status.block}`),
                nTrials: maxTrials,
              });

              Screens[0].fixationConfig.show = true;
            },
            repeatedLetters: () => {
              trialsConditions = populateQuestDefaults(
                trialsConditions,
                paramReader,
                targetKind.current,
              );
              // trialsConditions = duplicateConditionsOfTargetKind(
              //   trialsConditions,
              //   2,
              //   "repeatedLetters"
              // );
              trials = new data.MultiStairHandler({
                stairType: MultiStairHandler.StaircaseType.QUEST,
                psychoJS: psychoJS,
                name: "trials",
                varName: "trialsVal",
                conditions: trialsConditions,
                method: TrialHandler.Method.FULLRANDOM,
                randomSeed: handlerSeed(`trials-b${status.block}`),
                nTrials: maxTrials,
              });
              Screens[0].fixationConfig.show = true;
            },
            rsvpReading: () => {
              trialsConditions = populateQuestDefaults(
                trialsConditions,
                paramReader,
                targetKind.current,
              );
              trials = new data.MultiStairHandler({
                stairType: MultiStairHandler.StaircaseType.QUEST,
                psychoJS: psychoJS,
                name: "trials",
                varName: "trialsVal",
                conditions: trialsConditions,
                method: TrialHandler.Method.FULLRANDOM,
                randomSeed: handlerSeed(`trials-b${status.block}`),
                nTrials: maxTrials,
              });
              Screens[0].fixationConfig.show = true;
            },
            sound: () => {
              trialsConditions = populateQuestDefaults(
                trialsConditions,
                paramReader,
                "sound",
              );

              trials = new data.MultiStairHandler({
                stairType: MultiStairHandler.StaircaseType.QUEST,
                psychoJS: psychoJS,
                name: "trials",
                varName: "trialsVal",
                conditions: trialsConditions,
                method: TrialHandler.Method.FULLRANDOM,
                randomSeed: handlerSeed(`trials-b${status.block}`),
                nTrials: totalTrialsThisBlock.current,
              });
            },
            image: () => {
              trialsConditions = populateQuestDefaults(
                trialsConditions,
                paramReader,
                targetKind.current,
              );
              trials = new data.MultiStairHandler({
                stairType: MultiStairHandler.StaircaseType.QUEST,
                psychoJS: psychoJS,
                name: "trials",
                varName: "trialsVal",
                conditions: trialsConditions,
                method: TrialHandler.Method.FULLRANDOM,
                randomSeed: handlerSeed(`trials-b${status.block}`),
                nTrials: totalTrialsThisBlock.current,
              });
            },
            vocoderPhrase: () => {
              trialsConditions = populateQuestDefaults(
                trialsConditions,
                paramReader,
                "sound",
              );
              trials = new data.MultiStairHandler({
                stairType: MultiStairHandler.StaircaseType.QUEST,
                psychoJS: psychoJS,
                name: "trials",
                varName: "trialsVal",
                conditions: trialsConditions,
                method: TrialHandler.Method.FULLRANDOM,
                randomSeed: handlerSeed(`trials-b${status.block}`),
                nTrials: maxTrials,
              });
            },
            movie: () => {
              trialsConditions = populateQuestDefaults(
                trialsConditions,
                paramReader,
                "movie",
              );
              trials = new data.MultiStairHandler({
                stairType: MultiStairHandler.StaircaseType.QUEST,
                psychoJS: psychoJS,
                name: "trials",
                varName: "trialsVal",
                conditions: trialsConditions,
                method: TrialHandler.Method.FULLRANDOM,
                randomSeed: handlerSeed(`trials-b${status.block}`),
                nTrials: maxTrials,
              });
              logger("trials", trials);
              Screens[0].fixationConfig.show = true;
            },
            vernier: () => {
              trialsConditions = populateQuestDefaults(
                trialsConditions,
                paramReader,
                "vernier",
              );
              trials = new data.MultiStairHandler({
                stairType: MultiStairHandler.StaircaseType.QUEST,
                psychoJS: psychoJS,
                name: "trials",
                varName: "trialsVal",
                conditions: trialsConditions,
                method: TrialHandler.Method.FULLRANDOM,
                randomSeed: handlerSeed(`trials-b${status.block}`),
                nTrials: maxTrials,
              });
              Screens[0].fixationConfig.show = true;
            },
          });
        },
        detect: () => {
          switchKind(targetKind.current, {
            sound: () => {
              trialsConditions = populateQuestDefaults(
                trialsConditions,
                paramReader,
                "sound",
              );

              trials = new data.MultiStairHandler({
                stairType: MultiStairHandler.StaircaseType.QUEST,
                psychoJS: psychoJS,
                name: "trials",
                varName: "trialsVal",
                conditions: trialsConditions,
                method: TrialHandler.Method.FULLRANDOM,
                randomSeed: handlerSeed(`trials-b${status.block}`),
                nTrials: totalTrialsThisBlock.current,
              });
            },
          });
        },
        adjust: () => {
          // Adjust procedure: participant uses arrow keys to set the
          // thresholdParameter to a subjective threshold. No Quest, so we use
          // TrialHandler for each targetKind that supports adjust.
          trials = new data.TrialHandler({
            psychoJS: psychoJS,
            name: "trials",
            nReps: 1,
            trialList: getImageAdjustTrialList(trialsConditions, paramReader),
            method: TrialHandler.Method.SEQUENTIAL,
            seed: handlerSeed(`trials-b${status.block}`),
          });
        },
        [ADJUST_TO_EQUILUMINANCE]: () => {
          // Each setting is a trial. No Quest, so the block's trials are
          // listed, conditionTrials of each condition, and randomly
          // interleaved.
          trials = new data.TrialHandler({
            psychoJS: psychoJS,
            name: "trials",
            nReps: 1,
            trialList: getImageAdjustTrialList(trialsConditions, paramReader),
            method: TrialHandler.Method.RANDOM,
            seed: handlerSeed(`trials-b${status.block}`),
          });
        },
        [ADJUST_TO_UNIQUE_HUE]: ADJUST_TO_EQUILUMINANCE,
      });

      trialCounter.setText("");
      trialCounter.setAutoDraw(false);

      renderObj.tinyHint.setText("");
      renderObj.tinyHint.setAutoDraw(false);
      // Unreachable in principle: the compiler requires targetKind whenever
      // targetTask resolves to a stimulus task, and targetTask whenever no
      // questionAndAnswer is present (see _targetKindRequired_t and
      // _targetTaskPresent_t in preprocess/experimentFileChecks.ts). Safety net
      // for tables compiled before those checks existed.
      if (!trials) {
        warning(
          `Unable to determine block routine from targetTask="${targetTask.current}" targetKind="${targetKind.current}". Skipping block ${status.block}.`,
        );
        return Scheduler.Event.NEXT;
      }
      psychoJS.experiment.addLoop(trials); // add the loop to the experiment
      currentLoop = trials;

      //initialize sound files:
      if (targetKind.current === "vocoderPhrase") {
        await initVocoderPhraseSoundFiles(trialsConditions);
      } else if (targetKind.current === "sound") {
        if (targetTask.current === "identify") {
          //init trial sound data
          var speechInNoiseConditions = trialsConditions.filter(
            (condition) => condition["targetTask"] == "identify",
          );
          await initSpeechInNoiseSoundFiles(
            speechInNoiseConditions.length
              ? speechInNoiseConditions
              : trialsConditions,
          );
        } else {
          //init trial sound data
          var toneInMelodyConditions = trialsConditions.filter(
            (condition) => condition["targetTask"] == "detect",
          );
          await initToneInMelodySoundFiles(
            toneInMelodyConditions.length
              ? toneInMelodyConditions
              : trialsConditions,
          );
        }
      }

      // Schedule all the trials in the trialList:
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      for (const _trial of trials) {
        const snapshot = trials.getSnapshot();
        trialsLoopScheduler.add(importConditions(snapshot, "trial"));
        // Instructions
        if (
          !isQuestionAndAnswerBlock(paramReader, status.block) ||
          targetKind.current === "image" ||
          isReadingWithSimultaneousQuestionAndAnswer(`${status.block}_1`)
        ) {
          trialsLoopScheduler.add(trialInstructionRoutineBegin(snapshot));
          trialsLoopScheduler.add(trialInstructionRoutineEachFrame());
          trialsLoopScheduler.add(trialInstructionRoutineEnd());
        } else {
          // Q&A blocks skip the instruction routine, where the per-trial
          // instrumentation resets live — run them on their own.
          trialsLoopScheduler.add(trialPerTrialResetRoutineBegin());
        }
        // Trials
        trialsLoopScheduler.add(trialRoutineBegin(snapshot));
        trialsLoopScheduler.add(trialRoutineEachFrame(snapshot));
        trialsLoopScheduler.add(trialRoutineEnd(snapshot));
        // END LOOP
        trialsLoopScheduler.add(
          endLoopIteration(trialsLoopScheduler, snapshot),
        );
      }
      return Scheduler.Event.NEXT;
    };
  }

  // NEXT runs tasks without painting. After an early answer the letter has
  // left the draw list, but its last frame would stay behind an awaited popup.
  function renderEarlyLetterOffsetBeforePopup() {
    if (targetKind.current === "letter" && letterRespondedEarly)
      psychoJS.window.render();
  }

  async function trialsLoopEnd() {
    setCurrentFn("trialsLoopEnd");
    if (readingSpeech) endReadingSpeech();
    const blockConditionsThisBlock = paramReader.block_conditions.filter(
      (bc) => Number(bc.split("_")[0]) === status.block,
    );
    const blockPercentCorrect = getBlockPercentCorrect(
      (bc) => paramReader.read("showPercentCorrectBool", bc),
      blockConditionsThisBlock,
      (bc) => status.nthTrialCorrectThisBlockByCondition.get(bc),
      (bc) => status.nthTrialCompletedThisBlockByCondition.get(bc),
    );
    if (
      !isQuestionAndAnswerBlock(paramReader, status.block) &&
      targetTask.current !== "adjust" &&
      (targetKind.current === "letter" ||
        targetKind.current == "sound" ||
        targetKind.current === "image" ||
        targetKind.current === "repeatedLetters" ||
        targetKind.current === "rsvpReading" ||
        targetKind.current === "movie" ||
        targetKind.current === "vernier") &&
      // Suppress the popup for a block abandoned mid-run by a recalibration
      // restart: its partial results are discarded (a fresh copy re-runs).
      !(
        skipTrialOrBlock.restartBlock &&
        skipTrialOrBlock.blockId === status.block
      ) &&
      // Spec: show if showPercentCorrectBool is TRUE for ANY condition in
      // this block, reporting percent correct across only the flagged
      // conditions. Null if no trials completed in them (no NaN% popup).
      blockPercentCorrect !== null
    ) {
      // Proportion correct
      renderEarlyLetterOffsetBeforePopup();
      const result = await participantUI.showBlockSummary({
        title: replacePlaceholders(
          readi18nPhrases("T_proportionCorrectPopup", rc.language.value),
          `${blockPercentCorrect}`,
        ),
        subText: instructionsText.trialBreak(
          rc.language.value,
          responseType.current,
        ),
        responseType: responseType.current,
        keypad: keypad.handler,
        language: rc.language.value,
      });
      if (status.terminated || result.kind === "terminated")
        return Scheduler.Event.QUIT;
      if (result.kind === "failed") throw result.error;
    }
    // Reset trial counters
    status.trialCorrect_thisBlock = 0;
    status.trialCompleted_thisBlock = 0;
    status.nthTrialCorrectThisBlockByCondition.clear();
    status.nthTrialCompletedThisBlockByCondition.clear();
    // A block of adjustments: each condition's result, e.g. its equiluminant
    // color or its unique hue. A block abandoned for recalibration has none;
    // it runs again from the start.
    if (
      !(
        skipTrialOrBlock.restartBlock &&
        skipTrialOrBlock.blockId === status.block
      )
    )
      adjustmentOfKind(targetKind.current)?.saveBlock(
        status.block,
        paramReader,
        psychoJS.experiment,
      );
    addBlockStaircaseSummariesToData(currentLoop, psychoJS, Screens[0]);

    // terminate loop
    psychoJS.experiment.removeLoop(trials);
    return Scheduler.Event.NEXT;
  }

  async function blocksLoopEnd() {
    setCurrentFn("blocksLoopEnd");
    psychoJS.experiment.removeLoop(blocks);

    // Update progress bar - all blocks completed (100%)
    const fontDirection = readFontDirection(
      paramReader,
      status.block_condition,
    );
    const instructionLocationRaw = paramReader.read(
      "instructionForStimulusLocation",
      status.block_condition,
    );
    const instructionLocation = Array.isArray(instructionLocationRaw)
      ? instructionLocationRaw[0]
      : instructionLocationRaw;
    updateExperimentProgressBar(fontDirection, instructionLocation);

    return Scheduler.Event.NEXT;
  }

  // An extra routine after all the trials are finished
  // Currently made solely for the reading task
  function blockSchedulerFinalRoutineBegin(snapshot) {
    return async function () {
      setCurrentFn("blockSchedulerFinalRoutineBegin");
      loggerText("blockSchedulerFinalRoutineBegin");

      // Stop drawing reading pages
      readingParagraph.setAutoDraw(false);

      // ? Check for response type first
      showCursor();

      TrialHandler.fromSnapshot(snapshot);
      blockScheduleFinalClock.reset();
      frameN = -1;
      continueRoutine = true;

      if (paramReader.read("readingNumberOfQuestions", status.block)[0] > 0) {
        const nonEmptyPages = [
          ...readingThisBlockPages.get(status.block + "_1"),
        ].filter((s) => s.length);
        // const somePagesEmpty =
        //   nonEmptyPages.length < readingThisBlockPages.length;
        // if (somePagesEmpty && !readingCorpusDepleted.current)
        //   warning("someEmptyPages != readingCorpusDepleted");
        const numberOfQuestions = paramReader.read(
          "readingNumberOfQuestions",
          status.block,
        )[0];
        const numberOfAnswers = paramReader.read(
          "readingNumberOfPossibleAnswers",
          status.block,
        )[0];
        const corpus = paramReader.read("readingCorpus", status.block)[0];
        const freqDict = readingFrequencyToWordArchive[corpus];
        readingQuestions.current = prepareReadingQuestions(
          numberOfQuestions,
          numberOfAnswers,
          nonEmptyPages, // readingThisBlockPages,
          freqDict,
          responseType.current,
          targetKind.current,
          paramReader.read(
            "rsvpReadingRequireUniqueWordsBool",
            status.block,
          )[0],
          paramReader.read("readingCorpusFoils", status.block)[0] || "",
          paramReader.read("readingCorpusFoilsExclude", status.block)[0],
          corpus,
          paramReader.read("readingCorpusTargetsExclude", status.block)[0],
        );
        readingCurrentQuestionIndex.current = 0;
        readingClickableAnswersSetup.current = false;
        readingClickableAnswersUpdate.current = false;

        // Reading response instructions
        const customInstructions = getCustomInstructionText(
          "response",
          paramReader,
          status.block_condition,
        );

        const instructionsText =
          customInstructions && customInstructions.length > 0
            ? customInstructions
            : readi18nPhrases("T_readingTaskQuestionPrompt", rc.language.value);
        _instructionSetup(instructionsText, status.block, false, 1.0);
        updateColor(instructions, "instruction", status.block_condition);
        instructions.setAutoDraw(true);

        showConditionName(conditionName, targetSpecs);
      }

      return Scheduler.Event.NEXT;
    };
  }

  function blockSchedulerFinalRoutineEachFrame() {
    setCurrentFn("blockSchedulerFinalRoutineEachFrame");
    const updateTrialInfo = () => {
      // trialCounter
      let trialCounterStr = getTrialInfoStr(
        rc.language.value,
        showCounterBool,
        showViewingDistanceBool,
        readingCurrentQuestionIndex.current + 1,
        paramReader.read("readingNumberOfQuestions", status.block)[0],
        status.block,
        totalBlocks.current,
        viewingDistanceCm.current,
        targetKind.current === "reading" ? "letter" : targetKind.current,
      );
      trialCounter.setText(trialCounterStr);
      trialCounter.setPos([window.innerWidth / 2, -window.innerHeight / 2]);
      updateColor(trialCounter, "instruction", status.block);
      trialCounter.setAutoDraw(showCounterBool);

      // tinyHint
      renderObj.tinyHint.setText("");
      updateColor(renderObj.tinyHint, "instruction", status.block);
      renderObj.tinyHint.setAutoDraw(false);
    };

    return async function () {
      if (paramReader.read("readingNumberOfQuestions", status.block)[0] <= 0)
        return Scheduler.Event.NEXT;

      t = blockScheduleFinalClock.getTime();
      frameN = frameN + 1;

      // Display actual question
      // SETUP
      if (!readingClickableAnswersSetup.current) {
        readingClickableAnswersSetup.current = true;

        const thisQuestion =
          readingQuestions.current[readingCurrentQuestionIndex.current];
        logger(
          `%c${thisQuestion.correctAnswer}`,
          `color: red; font-size: 1.5rem; font-family: ${font.name}`,
        );

        updateTrialInfo();
        setupClickableCharacterSet(
          [thisQuestion.correctAnswer, ...thisQuestion.foils].sort(),
          font.name,
          font.letterSpacing,
          "bottom",
          showCharacterSetResponse,
          (clickedWord) => {
            readingClickableAnswersUpdate.current = true;
            const correct = clickedWord === thisQuestion.correctAnswer;
            psychoJS.experiment.addData(
              "readWordIdentifiedBool",
              correct ? "TRUE" : "FALSE",
            );
            addConditionToData(
              paramReader,
              status.block_condition,
              psychoJS.experiment,
            );
            psychoJS.experiment.nextEntry();
            if (correct) correctSynth.play();
          },
          "readingAnswer",
          targetKind.current,
          status.block,
          responseType.current,
        );

        readingCurrentQuestionIndex.current++;
      }

      // UPDATE
      if (readingClickableAnswersUpdate.current) {
        readingClickableAnswersUpdate.current = false;

        if (
          readingCurrentQuestionIndex.current >= readingQuestions.current.length
        )
          return Scheduler.Event.NEXT;

        const thisQuestion =
          readingQuestions.current[readingCurrentQuestionIndex.current];
        logger(
          `%c${thisQuestion.correctAnswer}`,
          `color: red; font-size: 1.5rem; font-family: ${font.name}`,
        );

        updateTrialInfo();
        updateClickableCharacterSet(
          [thisQuestion.correctAnswer, ...thisQuestion.foils].sort(),
          showCharacterSetResponse,
          (clickedWord) => {
            readingClickableAnswersUpdate.current = true;
            const correct = clickedWord === thisQuestion.correctAnswer;
            psychoJS.experiment.addData(
              "readWordIdentifiedBool",
              correct ? "TRUE" : "FALSE",
            );
            // TODO don't call nextEntry() on the last question?
            addConditionToData(
              paramReader,
              status.block_condition,
              psychoJS.experiment,
            );
            if (correct) correctSynth.play();
            const lastQuestion =
              readingCurrentQuestionIndex.current ===
              readingQuestions.current.length;
            if (!lastQuestion) psychoJS.experiment.nextEntry();
          },
          "readingAnswer",
          targetKind.current,
          status.block,
          responseType.current,
          paramReader.read("fontTrackingForLetters", status.block)[0],
        );

        readingCurrentQuestionIndex.current++;
      }

      psychoJS.eventManager.getKeys({ keyList: ["escape"] });
      if (psychoJS.experiment.experimentEnded) {
        return quitPsychoJS(
          "",
          false,
          paramReader,
          undefined,
          undefined,
          "escapeKey",
        );
      }

      // Continue?
      if (!continueRoutine) {
        continueRoutine = true;
        return Scheduler.Event.NEXT;
      }
      continueRoutine = true;
      // if (
      //   readingCurrentQuestionIndex.current >= readingQuestions.current.length
      // )
      //   continueRoutine = false;
      return Scheduler.Event.FLIP_REPEAT;
    };
  }

  function removeTrialResponseControls() {
    removeClickableCharacterSet(showCharacterSetResponse, showCharacterSet);
    vocoderPhraseRemoveClickableCategory(showCharacterSetResponse);
    removePhraseIdentification();
  }

  function blockSchedulerFinalRoutineEnd() {
    return async function () {
      setCurrentFn("blockSchedulerFinalRoutineEnd");
      loggerText("blockSchedulerFinalRoutineEnd");
      removeTrialResponseControls();
      return Scheduler.Event.NEXT;
    };
  }

  /* -------------------------------------------------------------------------- */
  /*                                  NEW BLOCK                                 */
  /* -------------------------------------------------------------------------- */
  var filterComponents;
  function filterRoutineBegin(snapshot) {
    return async function () {
      setCurrentFn("filterRoutineBegin");
      TrialHandler.fromSnapshot(snapshot); // ensure that .thisN vals are up to date

      showCursor();

      status.block = snapshot.block;
      setActiveBlock(status.block);
      console.log(
        `%c====== Block ${status.block}, ${psychoJS.config.experiment.name}======`,
        "background: orange; color: white; padding: 1rem",
      );
      status.nthBlock += 1;
      totalBlocks.current = paramReader.blockCount;
      resetTrialCounterThrottle(); // counter paints fresh at block start

      if (simulateActive)
        publishBlockBegin({
          block: status.block,
          blockTotal: snapshot.nTotal,
          nthBlock: status.nthBlock ?? 0,
          // Read this block's own kind/task: `targetKind.current` is
          // re-preset further down this routine, so at this point it still
          // holds the PREVIOUS block's kind, and the event projection would
          // then overwrite the correct value published via setEEState below.
          targetKind: paramReader.read("targetKind", status.block)[0] ?? "",
          targetTask: readTargetTask(`${status.block}_1`) ?? "",
        });

      if (simulateActive) {
        setEEState({
          conditionState: "begin",
          conditionName: status.block_condition,
          targetKind: paramReader.read("targetKind", status.block_condition),
          targetTask: paramReader.read("targetTask", status.block_condition),
          conditionEnabled: paramReader.read(
            "conditionEnabledBool",
            status.block_condition,
          ),
        });
      }

      const fontDirection = readFontDirection(
        paramReader,
        status.block_condition,
      );
      const instructionLocationRaw = paramReader.read(
        "instructionForStimulusLocation",
        status.block_condition,
      );
      const instructionLocation = Array.isArray(instructionLocationRaw)
        ? instructionLocationRaw[0]
        : instructionLocationRaw;
      updateExperimentProgressBar(fontDirection, instructionLocation);

      // show the experiment progress bar during this block's instructions if any
      // condition in the block requests it (refined per-condition once trials begin)
      const showProgressBarInBlock = paramReader
        .read("showProgressBarBool", status.block)
        .some((v) => v === true);
      if (showProgressBarInBlock) showExperimentProgressBar();
      else hideExperimentProgressBar();

      psychoJS.fontRenderMaxPx = paramReader.read(
        "fontRenderMaxPx",
        status.block,
      )[0];

      // WIP "CSV: REMOVE, ALPHABETIZE, AND ADD PARAMETERS"
      // const screenDimensionsPx = [
      //   Screens[0].measurements.widthPx,
      //   Screens[0].measurements.heightPx,
      // ];
      // const screenDimensionsDeg = [
      //   xyDegOfPx(screenDimensionsPx[0], true),
      //   xyDegOfPx(screenDimensionsPx[1], true),
      // ];
      // psychoJS.experiment.addData("screenDimensionsDeg", screenDimensionsDeg);

      reportStartOfNewBlock(status.block, psychoJS.experiment);

      useWordDigitBool.current = getUseWordDigitBool(paramReader, status.block);

      setTargetEccentricityDeg(paramReader, status.block);

      // Reset some reading state before the new block.
      resetReadingState(readingParagraph);

      // FONT
      setFontGlobalState(status.block, paramReader);

      if (status.nthBlock === 1 || paramReader.read("_saveEachBlockBool")[0]) {
        logger("Saving csv at start of block!");
        if (
          !paramReader
            .read("simulateParticipantBool", "__ALL_BLOCKS__")
            .some(Boolean)
        ) {
          psychoJS.experiment.save();
        }
      }

      //save rc.newObjectTestDistanceData to a experiment data
      if (rc.newObjectTestDistanceData) {
        psychoJS.experiment.addData(
          "distanceObjectCm",
          rc.newObjectTestDistanceData.value,
        );
        if (rc.newObjectTestDistanceData) {
          psychoJS.experiment.addData(
            "objectName",
            rc.newObjectTestDistanceData.objectName,
          );
        }
        if (rc.newObjectTestDistanceData) {
          psychoJS.experiment.addData(
            "objectSuggestion",
            rc.newObjectTestDistanceData.objectSuggestion,
          );
        }
        // psychoJS.experiment.addData(
        //   "distance1InterpupillaryPx",
        //   rc.newObjectTestDistanceData.faceMeshSamplesPage3
        //     .toString()
        //     .replace(/,/g, ", "),
        // );
        // psychoJS.experiment.addData(
        //   "distance1FactorCmPx",
        //   rc.newObjectTestDistanceData.distance1FactorCmPx,
        // );
        // psychoJS.experiment.addData(
        //   "distance2InterpupillaryPx",
        //   rc.newObjectTestDistanceData.faceMeshSamplesPage4
        //     .toString()
        //     .replace(/,/g, ", "),
        // );
        // psychoJS.experiment.addData(
        //   "distance2FactorCmPx",
        //   rc.newObjectTestDistanceData.distance2FactorCmPx,
        // );
        psychoJS.experiment.addData(
          "factorVpxCm",
          rc.averageObjectTestCalibrationFactor,
        );
        psychoJS.experiment.addData(
          "ObjectTestCameraPositionSurvey",
          rc.newObjectTestDistanceData.page0Option,
        );
        // psychoJS.experiment.addData(
        //   "viewingDistanceByObject1Cm",
        //   rc.newObjectTestDistanceData.viewingDistanceByObject1Cm,
        // );
        // psychoJS.experiment.addData(
        //   "viewingDistanceByObject2Cm",
        //   rc.newObjectTestDistanceData.viewingDistanceByObject2Cm,
        // );
      }

      if (rc.blindspotData) {
        if (rc.blindspotData.viewingDistanceByBlindSpot1Cm) {
          psychoJS.experiment.addData(
            "viewingDistanceByBlindspot1Cm",
            rc.blindspotData.viewingDistanceByBlindSpot1Cm,
          );
        }
        if (rc.blindspotData.viewingDistanceByBlindSpot2Cm) {
          psychoJS.experiment.addData(
            "viewingDistanceByBlindspot2Cm",
            rc.blindspotData.viewingDistanceByBlindSpot2Cm,
          );
        }
        if (rc.blindspotData.factorVpxCm) {
          psychoJS.experiment.addData(
            "factorVpxCm",
            rc.blindspotData.factorVpxCm,
          );
        }
      }

      // Save camera info to experiment data
      if (rc.availableCameras) {
        if (rc.availableCameras.length > 0) {
          psychoJS.experiment.addData(
            "availableCameras",
            rc.availableCameras.map((c) => c.label),
          );
        }
      }

      if (rc.measurementHistory && rc.measurementHistory.length > 0) {
        const measurementHistory = rc.measurementHistory.join("\n");
        psychoJS.experiment.addData(
          "viewingDistanceMeasurementHistory",
          measurementHistory,
        );
      }

      if (rc.selectedCamera) {
        psychoJS.experiment.addData("selectedCamera", rc.selectedCamera.label);
      }

      if (keypad.handler && keypad.handler.inUse(status.block)) {
        keypad.handler.start();
      } else {
        if (keypad.handler) {
          keypad.handler.stop();
        }
      }

      updateInstructionFont(paramReader, status.block, [
        instructions,
        instructions2,
        trialCounter,
      ]);

      // PRESETS
      targetKind.current = targetKindOfBlock(paramReader, status.block);
      // TODO support more
      targetTask.current = readTargetTask(`${status.block}_1`);
      // TODO move to per-trial location when (if?) move to supporting fixation pos by condition rather than just per block
      Screens[0].fixationConfig.nominalPos = getFixationPos(
        status.block,
        paramReader,
      );
      Screens[0].fixationConfig.pos = Screens[0].fixationConfig.nominalPos;
      ////

      //------Prepare to start Routine 'filter'-------
      t = 0;
      filterClock.reset(); // clock
      frameN = -1;
      continueRoutine = true; // until we're told otherwise

      // update component parameters for each repeat
      // status.block++
      thisConditionsFile = `conditions/block_${status.block}.csv`;

      /* -------------------------------------------------------------------------- */
      // ! Viewing distance
      viewingDistanceCm.desired = paramReader.read(
        "viewingDistanceDesiredCm",
        status.block,
      )[0];

      const screenWidthPx = Screens[0].window._size[0];
      const pxPerCm = Screens[0].pxPerCm;
      const screenWidthCm = screenWidthPx / pxPerCm;
      viewingDistanceCm.max = maxViewingDistanceCmForScreenWidthDeg(
        screenWidthCm,
        paramReader.read("needScreenWidthDeg", status.block)[0],
      );

      syncViewingDistanceCmFromRc();
      /* -------------------------------------------------------------------------- */
      const getTotalTrialsThisBlock = () =>
        totalEnabledTrialsThisBlock(paramReader, status.block);
      // Get total trials for this block
      switchTask(targetTask.current, {
        questionAndAnswer: () => {
          if (targetKind.current === "image") {
            totalTrialsThisBlock.current = getTotalTrialsThisBlock();
          } else if (
            isReadingWithSimultaneousQuestionAndAnswer(`${status.block}_1`)
          ) {
            // Reading + simultaneous questionAndAnswer renders one (or more)
            // page(s) of text, and all questions are asked within each page's
            // trial (in the spare section), one at a time. So the number of
            // trials is the number of reading pages, NOT the number of
            // questions (which is how the generic full-screen Q&A counts).
            // Provisional: readingPages can be -1 (read to the end of the
            // corpus), so the reading branch of the switchKind below replaces
            // this with the number of pages actually prepared.
            totalTrialsThisBlock.current = Math.max(
              0,
              paramReader.read("readingPages", status.block)[0],
            );
          } else {
            // also, prep questions
            questionsThisBlock.current = [];
            // Drop maps left over from an earlier Q&A block, so a free-form
            // question at the same index can't inherit a stale .value map.
            clearAnswerValueMaps("standard|");
            // Gather EVERY condition's questions, randomly interleaved in
            // TRIAL order (one trial per question, MultiStairHandler-
            // FULLRANDOM-style scheduling; conditions may have different
            // question counts and drop out as their questions end).
            // trialsLoopBegin repeats each condition's trialList entry once
            // per its questions, per the stashed plan's conditionIndex.
            const qaPlan = planPureQaBlockQuestions({
              readAll: (name) => paramReader.read(name, status.block),
              conditionTrials: paramReader.read(
                "conditionTrials",
                status.block,
              ),
              shuffleAnswers: paramReader.read(
                "questionAnswerShuffleAnswersBool",
                status.block,
              )[0],
              shuffleQuestions: paramReader.read(
                "questionAnswerShuffleQuestionsBool",
                status.block,
              )[0],
            });
            qaPlanThisBlock.current = qaPlan;
            qaPlan.questions.forEach((question, index) => {
              setAnswerValueMap(`standard|${index}`, question.valueMap);
              questionsThisBlock.current.push(question.text);
            });
            // One trial per question: the counter and trial-break check
            // count every question in the block, across all conditions.
            totalTrialsThisBlock.current = qaPlan.totalTrials;
          }
        },
        identify: () => {
          switchKind(targetKind.current, {
            vocoderPhrase: () => {
              totalTrialsThisBlock.current = getTotalTrialsThisBlock();
            },
            image: () => {
              totalTrialsThisBlock.current = getTotalTrialsThisBlock();
            },
            sound: () => {
              totalTrialsThisBlock.current = getTotalTrialsThisBlock();
            },
            reading: () => {
              // Provisional; readingPages can be -1 (read to the end of the
              // corpus). Replaced by the number of pages actually prepared,
              // in the reading branch of the switchKind below.
              totalTrialsThisBlock.current = Math.max(
                0,
                paramReader.read("readingPages", status.block)[0],
              );
            },
            letter: () => {
              totalTrialsThisBlock.current = getTotalTrialsThisBlock();
            },
            repeatedLetters: () => {
              totalTrialsThisBlock.current = getTotalTrialsThisBlock();
            },
            rsvpReading: () => {
              totalTrialsThisBlock.current = getTotalTrialsThisBlock();
            },
            movie: () => {
              totalTrialsThisBlock.current = getTotalTrialsThisBlock();
            },
            vernier: () => {
              totalTrialsThisBlock.current = getTotalTrialsThisBlock();
            },
          });
        },
        detect: () => {
          switchKind(targetKind.current, {
            sound: () => {
              totalTrialsThisBlock.current = getTotalTrialsThisBlock();
            },
          });
        },
        adjust: () => {
          totalTrialsThisBlock.current = getTotalTrialsThisBlock();
        },
        [ADJUST_TO_EQUILUMINANCE]: () => {
          totalTrialsThisBlock.current = getTotalTrialsThisBlock();
        },
        [ADJUST_TO_UNIQUE_HUE]: ADJUST_TO_EQUILUMINANCE,
      });

      // keep track of which components have finished
      filterComponents = [];

      // ! Set block params
      // stats.js
      if (ifTrue(paramReader.read("showFPSBool", status.block))) {
        stats.current.dom.style.display = "block";
        stats.on = true;
      } else if (stats.current && stats.current.dom) {
        stats.current.dom.style.display = "none";
        stats.on = false;
      }

      // RC
      // if (ifTrue(paramReader.read("calibrateTrackGazeBool", status.block))) {
      //   rc.resumeGaze();
      //   loggerText("[RC] resuming gaze");
      // } else {
      //   rc.pauseGaze();
      //   loggerText("[RC] pausing gaze");
      // }

      // V1.5: route this block's audio to the Requirements-page device and
      // remind the participant when the demanded kind changes (put on /
      // take off headphones); the block's rows name the device in the
      // soundOutputDevice column. Replaces the V1 per-block Swal popup.
      await applySoundOutputForBlock({
        block: status.block,
        paramReader,
        rc,
        saveToOutputCSVFn: (label, value) =>
          psychoJS.experiment.addData(label, value),
      });

      for (const thisComponent of filterComponents)
        if ("status" in thisComponent)
          thisComponent.status = PsychoJS.Status.NOT_STARTED;
      return Scheduler.Event.NEXT;
    };
  }

  function filterRoutineEachFrame() {
    return async function () {
      setCurrentFn("filterRoutineEachFrame");

      //------Loop for each frame of Routine 'filter'-------
      // get current time
      t = filterClock.getTime();
      frameN = frameN + 1; // number of completed frames (so 0 is the first frame)
      // update/draw components on each frame
      // Consume Escape so it does not accumulate. Quitting is a deliberate
      // choice on the fullscreen-exit pause overlay, not a side effect of Esc.
      psychoJS.eventManager.getKeys({ keyList: ["escape"] });
      if (psychoJS.experiment.experimentEnded) {
        return quitPsychoJS(
          "",
          false,
          paramReader,
          undefined,
          undefined,
          "escapeKey",
        );
      }

      // check if the Routine should terminate
      if (!continueRoutine) {
        // a component has requested a forced-end of Routine
        continueRoutine = true;
        return Scheduler.Event.NEXT;
      }

      continueRoutine = false; // reverts to True if at least one component still running
      for (const thisComponent of filterComponents)
        if (
          "status" in thisComponent &&
          thisComponent.status !== PsychoJS.Status.FINISHED
        ) {
          continueRoutine = true;
          break;
        }

      // refresh the screen if continuing
      if (continueRoutine) {
        return Scheduler.Event.FLIP_REPEAT;
      } else {
        return Scheduler.Event.NEXT;
      }
    };
  }

  function filterRoutineEnd() {
    return async function () {
      setCurrentFn("filterRoutineEnd");
      //------Ending Routine 'filter'-------
      for (const thisComponent of filterComponents) {
        if (typeof thisComponent.setAutoDraw === "function") {
          thisComponent.setAutoDraw(false);
        }
      }
      // the Routine "filter" was not non-slip safe, so reset the non-slip timer
      routineTimer.reset();
      routineClock.reset();

      if (simulateActive) publishBlockEnd(status.block);
      if (simulateActive) setEEState({ conditionState: "end" });
      if (simulateActive) setEEState({ schedulerEvent: "NEXT" });

      return Scheduler.Event.NEXT;
    };
  }

  /* ------------------------- Block Init Instructions ------------------------ */
  // BLOCK 1st INSTRUCTION
  // Show all conditionNames in this block (where showConditionNameBool is true)
  // as a stacked list on block-instruction screens, where block_condition is
  // still undefined. Reads by block number → array across all conditions.
  function _showConditionNamesForBlock() {
    const show = paramReader.read("showConditionNameBool", status.block);
    const names = paramReader.read("conditionName", status.block);
    const toShow = names.filter((_, i) => show[i]);
    if (toShow.length) {
      showConditionNameConfig.show = true;
      showConditionNameConfig.name = toShow.join("\n");
      showConditionNameConfig.showTargetSpecs = false;
      showConditionName(conditionName, targetSpecs);
    } else {
      conditionName.setAutoDraw(false);
    }
  }

  function initInstructionRoutineBegin(snapshot) {
    // NOTE: this sync body runs ONCE at schedule time (the .add() call),
    // not per block — per-block publishes belong in the returned closure.
    return async function () {
      setCurrentFn("initInstructionRoutineBegin");
      loggerText("initInstructionRoutineBegin");
      if (simulateActive) {
        publishPhaseEntered(SIM_PHASE.INSTRUCTIONS);
        publishResponseAffordance({ validCharsTyped: " " });
      }
      // Clear tinyHint text at the start of each block to prevent carryover from previous blocks
      if (renderObj.tinyHint && renderObj.tinyHint._autoDraw) {
        renderObj.tinyHint.setText("");
        renderObj.tinyHint.setAutoDraw(false);
        if (renderObj.tinyHint._needUpdate) return Scheduler.Event.FLIP_REPEAT;
      }
      loggerText(
        `initInstructionRoutineBegin targetKind ${targetKind.current}`,
      );
      TrialHandler.fromSnapshot(snapshot);
      if (
        targetKind.current === "reading" &&
        paramReader.read("setResolution", status.block_condition) !== 0
      ) {
        //update resolution
        try {
          psychoJS.window.changeScaleMode("nearest", 0, "pxPerCm");
        } catch (error) {
          warning(
            `Error when trying to change resolution in initInstructionRoutineBegin, setResolution. Error: ${error}`,
          );
        }
      }
      initInstructionClock.reset(); // clock
      frameN = -1;
      continueRoutine = true;
      clickedContinue.current = false;
      cancelActiveMicrophonePreflight();
      rsvpSpeechPreflight.required = false;
      rsvpSpeechPreflight.block = undefined;

      const L = rc.language.value;

      _showConditionNamesForBlock();

      responseType.current = getResponseType(
        paramReader.read("responseClickedBool", status.block)[0],
        paramReader.read("responseTypedBool", status.block)[0],
        needKeypadThisCondition(paramReader, status.block),
        paramReader.read("responseSpokenBool", status.block)[0],
        undefined,
        paramReader.read("responseSpokenBool", status.block)[0],
      );

      // set default background color for instructions
      screenBackground.colorRGBA = colorRGBASnippetToRGBA(
        paramReader.read("screenColorRGBA", status.block)[0],
      );
      psychoJS.window.color = new util.Color(screenBackground.colorRGBA);
      // Redundant since Window's color attribute gained an onChange that
      // sets _needUpdate (psychojs/src/core/Window.js);
      psychoJS.window._needUpdate = true;
      // A block of adjustments or of questions leaves the nudger on. Until
      // the first trial of this block, it has the colors of this block.
      setNudgerColors(rc, paramReader, status.block);

      thresholdParameter = paramReader.read(
        "thresholdParameter",
        status.block,
      )[0];

      const shouldRunRsvpSpeechPreflight =
        targetKind.current === "rsvpReading" &&
        !simulateActive &&
        !rsvpSpeechPreflight.completed &&
        isAutomaticSpeechResponseEnabledForBlock(paramReader, status.block);
      let rsvpSpeechIntro;
      let readingSpeechSettings;
      let blockInstruction;
      const readBlockInstruction = () =>
        (blockInstruction ??= getCustomInstructionText(
          "block",
          paramReader,
          status.block,
        ));

      // Block #1 prepends the initial sound-check instructions. snapshot.block is
      // 1-based (getBlocksTrialList), so block #1 is `=== 1`.
      const initialInstructions =
        snapshot.block === 1 ? instructionsText.initial(L) : "";

      switchKind(targetKind.current, {
        vocoderPhrase: () => {
          //setup instruction
          const instr = instructionsText.vocoderPhraseBegin(L);
          _instructionSetup(
            initialInstructions + instr,
            status.block,
            true,
            1.0,
          );
        },
        image: () => {
          //setup instruction
          const instr = instructionsText.imageBegin(
            L,
            totalTrialsThisBlock.current,
            targetTask.current,
          );
          _instructionSetup(instr, status.block, true, 1.0);
        },
        [ADJUST_TO_EQUILUMINANCE]: () => {
          adjustmentOfKind(targetKind.current).beginBlock(status.block);
          // What to do is said during each trial, beside the patch.
          _instructionSetup(
            returnOrClickProceed(L, responseType.current),
            status.block,
            true,
            1.0,
          );
        },
        [ADJUST_TO_UNIQUE_HUE]: ADJUST_TO_EQUILUMINANCE,
        sound: () => {
          const instr =
            targetTask.current == "identify"
              ? instructionsText.speechInNoiseBegin(L)
              : instructionsText.soundBegin(L);
          _instructionSetup(
            initialInstructions + instr,
            status.block,
            true,
            1.0,
          );
        },
        letter: () => {
          const letterBlockInstructionText =
            initialInstructions +
            instructionsText.initialByThresholdParameter(
              thresholdParameter,
              L,
              responseType.current,
              totalTrialsThisBlock.current,
            ) +
            instructionsText.initialEnd(L, responseType.current);
          _instructionSetup(
            letterBlockInstructionText,
            status.block,
            true,
            1.0,
          );
        },
        repeatedLetters: () => {
          const repeatedLettersBlockInstructs =
            initialInstructions +
            instructionsText.initialByThresholdParameter(
              thresholdParameter,
              L,
              responseType.current,
              totalTrialsThisBlock.current,
            ) +
            instructionsText.initialEnd(L, responseType.current);
          _instructionSetup(
            repeatedLettersBlockInstructs,
            status.block,
            true,
            1.0,
          );
        },
        rsvpReading: () => {
          renderObj.tinyHint.setAutoDraw(false);
          rsvpReadingResponse.responseTypeForCurrentBlock =
            resolveRsvpReadingBlockResponseModes({
              responseSpokenBool: paramReader.read(
                "responseSpokenBool",
                status.block,
              ),
              responseSpokenToExperimenterBool: paramReader.read(
                "responseSpokenToExperimenterBool",
                status.block,
              ),
            });
          const totalTrials = paramReader
            .read("conditionTrials", status.block)
            .reduce((a, b) => a + b);
          const automaticSpeechModes =
            rsvpReadingResponse.responseTypeForCurrentBlock.filter((mode) =>
              isRsvpReadingAutomaticSpeechResponseMode(mode),
            );
          const automaticSpeechOnly =
            automaticSpeechModes.length > 0 &&
            automaticSpeechModes.length ===
              rsvpReadingResponse.responseTypeForCurrentBlock.length;
          let rsvpReadingBlockInstructs =
            initialInstructions +
            (automaticSpeechOnly
              ? instructionsText.rsvpReadingAutomaticSpeechBegin(
                  L,
                  responseType.current,
                  totalTrials,
                )
              : instructionsText.initialByThresholdParameter(
                  "timing",
                  L,
                  responseType.current,
                  totalTrials,
                ));
          if (automaticSpeechModes.length > 0 && !automaticSpeechOnly) {
            rsvpReadingBlockInstructs +=
              "\n" + instructionsText.rsvpReadingAutomaticSpeechResponse(L);
          }
          if (automaticSpeechOnly && !simulateActive) {
            const count = readi18nPhrases(
              "T_thresholdRsvpReadingBeginBlock",
              L,
            ).split(/\r?\n/, 1)[0];
            rsvpSpeechIntro = {
              title:
                readRsvpSpeechPhrase("T_rsvpSpeechReadingTitle", L) ||
                (/^en(?:-|$)/i.test(L) ? "Read the words aloud" : ""),
              count: /\[\[(xxx|n11)\]\]/i.test(count)
                ? plainTextOfInstruction(
                    replacePlaceholders(count, totalTrials),
                  )
                : "",
              text: instructionsText.rsvpReadingAutomaticSpeechResponse(L),
            };
          }
          _instructionSetup(rsvpReadingBlockInstructs, status.block, true, 1.0);
          rsvpReadingWordsForThisBlock.current = getThisBlockRSVPReadingWords(
            paramReader,
            status.block,
          );
        },
        reading: () => {
          // The block instruction announces how many pages the participant
          // will read, so it is set up AFTER the pages are constructed
          // (below), when the count is known. It can differ from the nominal
          // readingPages: -1 asks for as many pages as the corpus supplies,
          // and even a positive readingPages can run out of corpus.

          renderObj.tinyHint.setText(
            paramReader.read("showPageTurnInstructionBool", status.block)[0]
              ? readi18nPhrases("T_readingNextPage", rc.language.value)
              : "",
          );
          updateColor(renderObj.tinyHint, "instruction", status.block);
          renderObj.tinyHint.setPos([0, -window.innerHeight / 2]);
          renderObj.tinyHint.setAutoDraw(true);

          // instructions.setAutoDraw(false)
          instructions2.setAutoDraw(false);
          // fixation.setAutoDraw(false);
          target.setAutoDraw(false);
          flanker1.setAutoDraw(false);
          flanker2.setAutoDraw(false);
          flanker3.setAutoDraw(false);
          flanker4.setAutoDraw(false);

          readingParagraph.setCurrentCondition(status.block + "_1");

          readingParagraph.setFont(font.name);
          readingParagraph.setLetterSpacingByProportion(font.letterSpacing);

          // psychoJS.window.color = new util.Color(colorRGBSnippetToRGB(
          //   screenBackground.colorRGB
          // ))
          // psychoJS.window._needUpdate = true; // ! dangerous

          fontCharacterSet.current = String(
            paramReader.read("fontCharacterSet", status.block)[0],
          ).split("");

          // LTR or RTL
          const fontDirection = readFontDirection(paramReader, status.block);
          readingParagraph.setAlignHoriz(
            isFontLTR(fontDirection) ? "left" : "right",
          );

          // Nominal number of lines of text per page
          const readingLinesPerPage = paramReader.read(
            "readingLinesPerPage",
            status.block,
          )[0];
          readingParagraph.setLinesPerPage(readingLinesPerPage);

          // POS
          const posDeg = [
            paramReader.read("targetEccentricityXDeg", status.block)[0],
            paramReader.read("targetEccentricityYDeg", status.block)[0],
          ];
          const posPx = XYPxOfDeg(0, posDeg);
          readingParagraph.setPos(posPx);

          // FONT CHARACTER SET
          readingParagraph.setCharacterSetRect(
            characterSetBoundingRects[status.block + "_1"],
          );

          // HEIGHT
          readingConfig.height = findReadingSize(
            paramReader.read("readingSetSizeBy", status.block)[0],
            paramReader,
            readingParagraph,
            "block",
          );
          readingParagraph.setHeight(readingConfig.height);
          fontSize.current = readingConfig.height;

          // LINE SPACING
          psychoJS.experiment.addData(
            "readingLineSpacingPx",
            readingParagraph.getLineSpacing(),
          );

          // Construct this block pages
          getThisBlockPages(paramReader, status.block, readingParagraph);
          const firstCondition = status.block + "_1";

          // One page is one trial. When readingPages is -1 the page count is
          // known only now, after pagination, so it sets the trial count. A
          // blank page means the corpus ran out (only possible when
          // readingPages ≥ 0); it is skipped at runtime, so don't count it.
          const pagesThisBlock = readingThisBlockPages
            .get(firstCondition)
            .filter((p) => p !== "").length;
          totalTrialsThisBlock.current = pagesThisBlock;
          psychoJS.experiment.addData("readingPagesActual", pagesThisBlock);
          const readingPagesRequested = paramReader.read(
            "readingPages",
            status.block,
          )[0];
          if (pagesThisBlock === 0)
            warning(
              `Reading corpus "${
                paramReader.read("readingCorpus", status.block)[0]
              }" yielded no pages of text, so this block has no trials.`,
            );
          else if (
            readingPagesRequested >= 0 &&
            pagesThisBlock < readingPagesRequested
          )
            warning(
              `Reading reached the end of the corpus. Showing ${pagesThisBlock} page(s) instead of the requested readingPages=${readingPagesRequested}.`,
            );

          readingSpeechSettings = readReadingSpeechSettings(paramReader, {
            condition: firstCondition,
            targetKind: targetKind.current,
            targetTask: targetTask.current,
            simulated: simulateActive,
            hasPageQuestion: areQuestionAndAnswerParametersPresent,
            hasCustomInstruction: () => !!readBlockInstruction().length,
            pages: pagesThisBlock,
            language: L,
          });
          _instructionSetup(
            initialInstructions +
              (readingSpeechSettings?.instruction ??
                instructionsText.readingEdu(L, pagesThisBlock)),
            status.block,
            true,
            1.0,
          );

          const longestReadingLineLength = Math.max(
            ...readingThisBlockPages
              .get(firstCondition) // TODO make `reading` correctly handle multiple interleaved conditions
              .map((p) => p.split("\n"))
              .flat()
              .map((s) => s.length),
          );
          const widestReadingPageMask = readingThisBlockPages
            .get(firstCondition)
            .map((page) =>
              page
                .split("\n")
                .some((l) => l.length == longestReadingLineLength),
            );
          const widestReadingPage = readingThisBlockPages
            .get(firstCondition)
            .filter((p, i) => widestReadingPageMask[i])
            .pop();
          // Position the pages of the reading paragraph based on the size of the widest page of text in this block.
          // ie `readingBlockWidthPx = maxPixPerLine` (as calculated by setting the stim to this text)
          readingParagraph.setWidestText(widestReadingPage);
          // Use consistent nLines per page w/in a block -- but may be limited
          // (ie by the screen size) to be fewer than the nominal, `readingLinesPerPage`
          if (
            readingConfig.actualLinesPerPage &&
            readingConfig.actualLinesPerPage !== readingLinesPerPage
          )
            readingParagraph.setLinesPerPage(readingConfig.actualLinesPerPage);
        },
        movie: () => {
          loggerText("inside movie");
          _instructionSetup(initialInstructions, status.block, true, 1.0);
        },
        vernier: () => {
          const vernierBlockInstructionText =
            initialInstructions +
            instructionsText.vernierBegin(
              L,
              responseType.current,
              totalTrialsThisBlock.current,
            ) +
            instructionsText.vernierInitialEnd(L, responseType.current);
          _instructionSetup(
            vernierBlockInstructionText,
            status.block,
            true,
            1.0,
          );
        },
      });

      const useRsvpSpeechIntro =
        rsvpSpeechIntro !== undefined &&
        !getCustomInstructionText("block", paramReader, status.block) &&
        !paramReader.read("showViewingDistanceBool", status.block)[0] &&
        (shouldRunRsvpSpeechPreflight || canClick(responseType.current));
      clickedContinue.current = false;
      if (
        !document.getElementById("threshold-proceed-button") &&
        canClick(responseType.current) &&
        targetKind.current !== "reading" &&
        !shouldRunRsvpSpeechPreflight &&
        !useRsvpSpeechIntro
      )
        addProceedButton(rc.language.value, paramReader);

      if (
        keypad.handler &&
        keypad.handler.inUse(status.block) &&
        targetKind.current !== "reading"
      ) {
        await keypad.handler.update([], "sans-serif", undefined, true);
      }

      if (
        targetKind.current !== "image" &&
        !adjustmentOfKind(targetKind.current)
      ) {
        addBeepButton(L, correctSynth);
      }

      psychoJS.eventManager.clearKeys();
      if (keypad.handler) {
        keypad.handler.clearKeys(status.block_condition);
      }

      // reset takeABreak state
      currentBlockCreditForTrialBreak = 0;
      hideTrialBreakProgressBar();

      showCounterBool = paramReader.read("showCounterBool", status.block)[0];
      showViewingDistanceBool = paramReader.read(
        "showViewingDistanceBool",
        status.block,
      )[0];
      let trialCounterStr = getTrialInfoStr(
        L,
        showCounterBool,
        showViewingDistanceBool,
        undefined,
        undefined,
        status.block,
        totalBlocks.current,
        viewingDistanceCm.current,
        targetKind.current,
      );
      trialCounter.setText(trialCounterStr);
      positionInstructionStims(true);

      updateColor(trialCounter, "instruction", status.block);
      trialCounter.setAutoDraw(true);

      customInstructionText.current = readBlockInstruction();
      if (customInstructionText.current.length)
        _instructionSetup(
          customInstructionText.current,
          status.block,
          true,
          1.0,
        );

      if (shouldRunRsvpSpeechPreflight || useRsvpSpeechIntro) {
        mountRsvpSpeechPreflight({
          block: status.block,
          language: L,
          needsCheck: shouldRunRsvpSpeechPreflight,
          intro: useRsvpSpeechIntro
            ? {
                ...rsvpSpeechIntro,
                counter: showCounterBool ? trialCounterStr : undefined,
              }
            : undefined,
          onPassed: () => {
            clickedContinue.current = true;
          },
        });
      } else if (readingSpeechSettings) {
        await mountReadingSpeech({
          ...readingSpeechSettings,
          microphoneCheck: readingSpeechCheck,
          requestContext: () => ({
            experimentFullPath: psychoJS.config?.experiment?.fullpath ?? "",
            pavloviaSessionToken: psychoJS.config?.session?.token ?? "",
          }),
          // Return to Reading's instructions. Only its normal Space handler
          // initiates the block (including any requested ColorCAL setup).
          returnToInstructions: () => psychoJS.eventManager.clearKeys(),
        });
      }

      // _testPxDegConversion();
      return Scheduler.Event.NEXT;
    };
  }

  function initInstructionRoutineEachFrame() {
    return () => {
      setCurrentFn("initInstructionRoutineEachFrame");
      if (customInstructionText.current.includes("#NONE")) {
        removeProceedButton();
        if (!isMicrophonePreflightBlocking()) return Scheduler.Event.NEXT;
      }
      return _instructionRoutineEachFrame();
    };
  }

  function initInstructionRoutineEnd() {
    return async function () {
      setCurrentFn("initInstructionRoutineEnd");
      cancelActiveMicrophonePreflight();
      instructions.setAutoDraw(false);
      conditionName.setAutoDraw(false);
      if (keypad.handler) {
        keypad.handler.clearKeys();
      }
      // if (keypadActive(responseType.current)) keypad.handler.stop(); // Necessary??

      removeBeepButton();

      psychoJS.experiment.addData(
        "initInstructionRoutineDurationFromBeginSec",
        initInstructionClock.getTime(),
      );
      psychoJS.experiment.addData(
        "initInstructionRoutineDurationFromPreviousEndSec",
        routineClock.getTime(),
      );

      /* ----------------------------------- RC ----------------------------------- */
      if (rc.viewingDistanceData.length || rc.screenData.length)
        saveCalibratorData(paramReader, rc, psychoJS);
      if (ifAnyCheck(paramReader)) saveCheckData(rc, psychoJS);

      initInstructionClock.reset();
      routineTimer.reset();
      routineClock.reset();

      return Scheduler.Event.NEXT;
    };
  }

  /* ------------------------- Block Edu Instructions ------------------------- */

  function eduInstructionRoutineBegin(snapshot) {
    return async function () {
      setCurrentFn("eduInstructionRoutineBegin");
      eduInstructionClock.reset();

      TrialHandler.fromSnapshot(snapshot);

      clickedContinue.current = false;
      _showConditionNamesForBlock();
      if (
        !document.getElementById("threshold-proceed-button") &&
        canClick(responseType.current)
      )
        addProceedButton(rc.language.value, paramReader);

      thresholdParameter = paramReader.read(
        "thresholdParameter",
        status.block,
      )[0];
      switchKind(targetKind.current, {
        letter: () => {
          // IDENTIFY
          _instructionSetup(
            instructionsText.edu(thresholdParameter, rc.language.value),
            status.block,
            true,
            1.0,
          );
          instructionsConfig.height = getParamValueForBlockOrCondition(
            "instructionFontSizePt",
            status.block,
          );
        },
        rsvpReading: () =>
          loggerText("TODO rsvpLetter eduInstructionRoutineBegin"),
        movie: () => {
          // IDENTIFY
          _instructionSetup(
            instructionsText.edu("spacingDeg", rc.language.value),
            status.block,
            true,
            1.0,
          );

          instructions2.setAutoDraw(false);

          instructionsConfig.height = getParamValueForBlockOrCondition(
            "instructionFontSizePt",
            status.block,
          );
          dynamicSetSize([instructions], instructionsConfig.height);

          var h = 50;

          fixation.setVertices(getFixationVertices(h));
          fixation.setLineWidth(5);
          fixation.setPos([0, 0]);
          fixation.setColor(
            colorRGBASnippetToRGBA(
              paramReader.read("markingColorRGBA", status.block)[0],
            ),
          );
          fixation.setAutoDraw(true);
        },
        vernier: () => {
          _instructionSetup(
            instructionsText.edu(thresholdParameter, rc.language.value),
            status.block,
            true,
            1.0,
          );
          instructions2.setAutoDraw(false);
          instructionsConfig.height = getParamValueForBlockOrCondition(
            "instructionFontSizePt",
            status.block,
          );
          dynamicSetSize([instructions], instructionsConfig.height);
          fixation.setAutoDraw(false);
          vernier.setAutoDraw(false);
        },
      });

      psychoJS.eventManager.clearKeys();
      if (keypad.handler) {
        keypad.handler.clearKeys();
      }

      // if (keypadActive(responseType.current)) {
      //   if (keypad.handler) {
      //     keypad.handler.start();
      //   }
      // }
      return Scheduler.Event.NEXT;
    };
  }

  function eduInstructionRoutineEachFrame() {
    return () => {
      setCurrentFn("eduInstructionRoutineEachFrame");
      if (customInstructionText.current) {
        customInstructionText.current = "";
        removeProceedButton();
        return Scheduler.Event.NEXT;
      }
      return _instructionRoutineEachFrame();
    };
  }

  function eduInstructionRoutineEnd() {
    return async function () {
      setCurrentFn("eduInstructionRoutineEnd");
      instructions.setAutoDraw(false);
      conditionName.setAutoDraw(false);
      // if (keypadActive(responseType.current)) {
      //   if (keypad.handler) {
      //     keypad.handler.stop();
      //   }
      // }

      switchKind(targetKind.current, {
        reading: () => {
          // READING
        },
        letter: () => {
          instructions2.setAutoDraw(false);

          target.setAutoDraw(false);
          flanker1.setAutoDraw(false);
          flanker2.setAutoDraw(false);
          flanker3.setAutoDraw(false);
          flanker4.setAutoDraw(false);

          psychoJS.experiment.addData(
            "eduInstructionRoutineDurationFromBeginSec",
            eduInstructionClock.getTime(),
          );
          psychoJS.experiment.addData(
            "eduInstructionRoutineDurationFromPreviousEndSec",
            routineClock.getTime(),
          );
        },
        rsvpReading: () => {
          loggerText("TODO rsvpReading eduInstructionRoutineEnd");
        },
        vernier: () => {
          instructions2.setAutoDraw(false);
          vernier.setAutoDraw(false);
          vernier.status = PsychoJS.Status.NOT_STARTED;
        },
      });

      fixation.setAutoDraw(false);
      eduInstructionClock.reset();
      routineTimer.reset();
      routineClock.reset();

      return Scheduler.Event.NEXT;
    };
  }

  // function blockInstructionRoutineBegin(snapshot) {
  //   return async function () {
  //     TrialHandler.fromSnapshot(snapshot);
  //     _instructionSetup(instructionsText.block(snapshot.block + 1), snapshot.block+1);

  //     clickedContinue.current = false;
  //     document.addEventListener("click", _clickContinue);
  //     document.addEventListener("touchend", _clickContinue);

  //     return Scheduler.Event.NEXT;
  //   };
  // }

  // function blockInstructionRoutineEachFrame() {
  //   return _instructionRoutineEachFrame;
  // }

  // function blockInstructionRoutineEnd() {
  //   return _instructionRoutineEnd;
  // }

  var level;

  var validAns = [];
  var [targetCharacter, ...flankerCharacters] = ["", []];
  var showCounterBool;
  var showViewingDistanceBool;

  var showBoundingBox;
  var showCharacterSetBoundingBox;
  var stimulusParameters;
  var stimulusComputedBool;
  var thresholdParameter;

  var trialComponents;
  var allFlankers, flankersUsed, numFlankersNeeded;

  // Credit
  var currentBlockCreditForTrialBreak = 0;

  // Used in getStimulus for targetKind=letter
  var letterTextStims, letterCharacters;

  // TEMP-DEMO (remove after the renderer-rebuild demo — see
  // notes/TODO-renderer-rebuild-demo-temp.md): with ?killContextAtTrials=3,8
  // in the URL, REALLY destroy the WebGL context (WEBGL_lose_context) at the
  // start of those trials, so a human can watch the hands-off recovery:
  // drawing dies, then rebuildRenderer swaps in a fresh canvas immediately
  // and the run continues. Inert without the parameter.
  let demoTrialsSinceStart = 0;
  function demoKillWebGLContext(trigger) {
    try {
      const renderer = psychoJS.window?._renderer;
      // pixi's WebGLRenderer exposes its context as .gl; fall back to the
      // canvas (explicit type — getContext() with no args throws in Firefox).
      const gl =
        renderer?.gl ??
        renderer?.view?.getContext?.("webgl2") ??
        renderer?.view?.getContext?.("webgl");
      const ext = gl?.getExtension?.("WEBGL_lose_context");
      if (ext?.loseContext) {
        ext.loseContext();
        console.warn(
          `[renderer-rebuild-demo] destroyed the WebGL context (${trigger}, real loss event) — the renderer rebuilds immediately`,
        );
      } else {
        console.warn(
          `[renderer-rebuild-demo] no WebGL context to destroy (${trigger}; Canvas2D renderer? try a WebGL-capable browser window)`,
        );
      }
    } catch (e) {
      console.warn("[renderer-rebuild-demo] context kill failed:", e);
    }
  }

  function maybeKillContextForDemo() {
    const param = new URLSearchParams(window.location.search).get(
      "killContextAtTrials",
    );
    if (!param) return;
    demoTrialsSinceStart++;
    const kills = param.split(",").map(Number).filter(Number.isFinite);
    if (kills.includes(demoTrialsSinceStart))
      demoKillWebGLContext(`trial ${demoTrialsSinceStart} of [${param}]`);
  }

  // Q&A blocks skip the instruction routine; the per-trial instrumentation
  // resets must still run. Scheduled like the other begins — the begin is
  // invoked at scheduling time, so the work lives in the returned closure,
  // which runs once per trial at its true boundary.
  // Sample the pre-trial heap triple and reset the afterDrawing/lateness
  // fields (those are re-sampled per letter trial only; the reset stops a
  // non-letter trial from inheriting a previous letter trial's values).
  // Runs at EVERY trial boundary: instruction end for gated trials, the
  // per-trial reset routine for Q&A blocks (which skip the instruction
  // routine).
  const sampleHeapBeforeDrawing = () => {
    if (typeof performance.memory === "undefined") return;
    memoryTelemetry.heapUsedBeforeDrawingMB =
      performance.memory.usedJSHeapSize / 1024 / 1024;
    memoryTelemetry.heapTotalBeforeDrawingMB =
      performance.memory.totalJSHeapSize / 1024 / 1024;
    memoryTelemetry.heapLimitBeforeDrawingMB =
      performance.memory.jsHeapSizeLimit / 1024 / 1024;
    memoryTelemetry.heapUsedAfterDrawingMB = undefined;
    memoryTelemetry.heapTotalAfterDrawingMB = undefined;
    memoryTelemetry.heapLimitAfterDrawingMB = undefined;
    memoryTelemetry.heapTotalPreLatenessMB = undefined;
    memoryTelemetry.heapTotalPostLatenessMB = undefined;
  };

  function trialPerTrialResetRoutineBegin() {
    return async function () {
      resetTrackingStats();
      resetStimulusReuseCount();
      flushLongTaskRecorder();
      maybeKillContextForDemo();
      sampleHeapBeforeDrawing();
      return Scheduler.Event.NEXT;
    };
  }

  let showedFirstSpeechPreparation = false;

  // Runs before every trial to set up for the trial
  function trialInstructionRoutineBegin(snapshot) {
    return async function () {
      // Per-trial reset MUST live in this closure: the scheduler runs the
      // begin-function's synchronous part for every trial of the block in
      // one burst before any trial body, while this closure runs once per
      // trial, at its true boundary (after the previous row is pushed).
      resetTrackingStats();
      resetStimulusReuseCount();
      // Reset the long-task census for this trial.
      flushLongTaskRecorder();
      maybeKillContextForDemo();
      let rsvpSpeechPreparationPromise;
      // Publish trial metadata for the simulated participant. Inside the
      // returned async function so status.trial is already updated by
      // importConditions. No-op for real participants.
      if (simulateActive) {
        publishPhaseEntered(SIM_PHASE.FIXATION);
        publishTrialStarted(
          status.trial,
          status.block_condition,
          status.condition?.conditionTrials ?? "",
        );
      }
      // Clear tinyHint text at the start of each trial to prevent carryover from previous trials
      if (renderObj.tinyHint && renderObj.tinyHint._autoDraw) {
        renderObj.tinyHint.setText("");
        renderObj.tinyHint.setAutoDraw(false);
        if (renderObj.tinyHint._needUpdate) return Scheduler.Event.FLIP_REPEAT;
      }
      // ! distance
      // reset tracking target distance
      showTimingBarsBool.current = paramReader.read(
        "showTimingBarsBool",
        status.block_condition,
      );
      viewingDistanceCm.desired = paramReader.read(
        "viewingDistanceDesiredCm",
        status.block_condition,
      );
      const screenWidthPx = Screens[0].window._size[0];
      const pxPerCm = Screens[0].pxPerCm;
      const screenWidthCm = screenWidthPx / pxPerCm;
      const needScreenWidthDeg = paramReader.read(
        "needScreenWidthDeg",
        status.block,
      );
      viewingDistanceCm.max = maxViewingDistanceCmForScreenWidthDeg(
        screenWidthCm,
        Math.max(...needScreenWidthDeg),
      );
      rc.setViewingDistanceAllowedPreciseBool(
        paramReader.read(
          "viewingDistanceAllowedPreciseBool",
          status.block_condition,
        ),
      );

      if (rc.setViewingDistanceAllowedHeadRotationDeg) {
        rc.setViewingDistanceAllowedHeadRotationDeg(
          paramReader.read(
            "viewingDistanceAllowedHeadRotationDeg",
            status.block_condition,
          ),
        );
      }
      trialComponents = [];
      //only for reading
      if (
        targetKind.current === "reading" &&
        paramReader.read("setResolution", status.block_condition) !== 0
      ) {
        const setResolution = paramReader.read(
          "setResolution",
          status.block_condition,
        );
        const setResolutionUnit = paramReader.read(
          "setResolutionUnit",
          status.block_condition,
        );
        const setResolutionSmoothingBool = paramReader.read(
          "setResolutionSmoothingBool",
          status.block_condition,
        );
        try {
          psychoJS.window.changeScaleMode(
            setResolutionSmoothingBool ? "linear" : "nearest",
            setResolution,
            setResolutionUnit,
          );
        } catch (error) {
          warning(
            `Error when trying to change resolution in trialInstructionRoutineBegin for reading, setResolution. Error: ${error}`,
          );
        }
      }
      if (
        ifTrue(paramReader.read("calibrateDistanceBool", status.block)) &&
        !rc.calibrationSimulatedBool
      ) {
        loggerText("[RC] resuming distance");

        if (rc.setDistanceDesired) {
          // rc.pauseNudger();
          rc.setDistanceDesired(
            Math.min(viewingDistanceCm.desired, viewingDistanceCm.max),
            paramReader.read(
              "viewingDistanceAllowedRatio",
              status.block_condition,
            ) == 0
              ? 99
              : paramReader.read(
                  "viewingDistanceAllowedRatio",
                  status.block_condition,
                ),
            paramReader.read("needKeypadBeyondCm", status.block_condition),
          );
        }

        updateNearestPointFromRc(0, rc);
        try {
          viewingDistanceCm.current = requireValidViewingDistanceCm(
            rc.viewingDistanceCm,
            viewingDistanceCm.desired,
            viewingDistanceCm.max,
          );
          Screens[0].viewingDistanceCm = viewingDistanceCm.current;
        } catch (error) {
          warning(
            `Failed to get viable stimulus (trialInstructionRoutineBegin viewing-distance validation failed), skipping trial. Error: ${error}`,
          );
          skipTrial();
          return Scheduler.Event.NEXT;
        }

        // The nudger covers the screen: give it this condition's colors.
        setNudgerColors(rc, paramReader, status.block_condition);
        rc.resumeDistance(paramReader.read("_showIrisesBool")[0] || false);
        rc.resumeNudger();
        // A pause/restore (Escape, laptop sleep) can leave RC's tracking
        // UI (camera video + circle) leaked over the experiment, covering
        // and click-eating response words. Clear it every trial.
        hideStaleCalibrationUi(rc);
      }
      setCurrentFn("trialInstructionRoutineBegin");
      markingShowCursorBool.current = paramReader.read(
        "markingShowCursorBool",
        status.block_condition,
      );
      if (!markingShowCursorBool.current) {
        hideCursor();
      }
      // Check fullscreen and if not, get fullscreen
      if (!isFullscreen()) {
        await requestFullscreenSafe(rc);
        await sleep(1000);
      }
      clearFullscreenWasLost();
      trialInstructionClock.reset();
      TrialHandler.fromSnapshot(snapshot);

      // Number of responses required before the current (psychojs) trial ends
      // For all current targetKinds this is 1.
      responseType.numberOfResponses =
        targetKind.current === "repeatedLetters" ? 2 : 1;

      logQuest(
        `NEW TRIAL ${status.block_condition} ${
          psychoJS.config.experiment.name ? psychoJS.config.experiment.name : ""
        }`,
      );

      const letterSetResponseType = (rsvpReadingBool = false) => {
        // ! responseType
        // AKA prestimulus=false, ie the instructions we use at response-time
        responseType.original = getResponseType(
          paramReader.read("responseClickedBool", status.block_condition),
          paramReader.read("responseTypedBool", status.block_condition),
          needKeypadThisCondition(paramReader, status.block_condition),
          paramReader.read("responseSpokenBool", status.block_condition),
          paramReader.read(
            "responseMustTrackContinuouslyBool",
            status.block_condition,
          ),
          paramReader.read(
            "responseSpokenToExperimenterBool",
            status.block_condition,
          ) && rsvpReadingBool,
          false,
        );
        // AKA prestimulus=true, ie the instructions we use at fixation tracking-time
        responseType.current = getResponseType(
          paramReader.read("responseClickedBool", status.block_condition),
          paramReader.read("responseTypedBool", status.block_condition),
          needKeypadThisCondition(paramReader, status.block_condition),
          paramReader.read("responseSpokenBool", status.block_condition),
          paramReader.read(
            "responseMustTrackContinuouslyBool",
            status.block_condition,
          ),
          paramReader.read(
            "responseSpokenToExperimenterBool",
            status.block_condition,
          ) && rsvpReadingBool,
        );
        if (canClick(responseType.current) && markingShowCursorBool.current)
          showCursor();
      };

      // MultiStair path shared by every staircase-driven kind: resolve the
      // current condition from the active staircase's name.
      const adoptStaircaseCondition = () => {
        const c = lastConditionNamed(
          snapshot.handler.getConditions(),
          trials._currentStaircase._name,
        );
        if (c) {
          status.condition = c;
          status.block_condition = c["block_condition"];
        }
      };
      switchKind(targetKind.current, {
        vocoderPhrase: () => {
          adoptStaircaseCondition();
        },
        image: () => {
          if (trials instanceof MultiStairHandler) {
            adoptStaircaseCondition();
          } else {
            // TrialHandler path (e.g. targetTask=adjust): use current trial.
            status.condition = snapshot.getCurrentTrial();
            status.block_condition = trials.thisTrial.block_condition;
          }
          letterSetResponseType();
        },
        [ADJUST_TO_EQUILUMINANCE]: () => {
          status.condition = snapshot.getCurrentTrial();
          status.block_condition = trials.thisTrial.block_condition;
          letterSetResponseType();
        },
        [ADJUST_TO_UNIQUE_HUE]: ADJUST_TO_EQUILUMINANCE,
        sound: () => {
          adoptStaircaseCondition();
        },
        reading: () => {
          status.condition = snapshot.getCurrentTrial();
          status.block_condition = trials.thisTrial.block_condition;
        },
        letter: () => {
          adoptStaircaseCondition();
          letterSetResponseType();
        },
        rsvpReading: () => {
          t;
          adoptStaircaseCondition();
          letterSetResponseType(true);
        },
        repeatedLetters: () => {
          adoptStaircaseCondition();
          letterSetResponseType();
        },
        movie: () => {
          adoptStaircaseCondition();
          letterSetResponseType();
        },
        vernier: () => {
          adoptStaircaseCondition();
          letterSetResponseType();
        },
      });

      //if showProgressBarBool, show status bar
      const showProgressBarBool = paramReader.read(
        "showProgressBarBool",
        status.block_condition,
      );
      if (showProgressBarBool) showExperimentProgressBar();
      else hideExperimentProgressBar();

      /* --------------------------------- PUBLIC --------------------------------- */

      const reader = paramReader;
      const BC = status.block_condition;
      thresholdParameter = reader.read("thresholdParameter", BC);

      // ! trigger fake error
      if (reader.read("errorBool", BC)) {
        reader.read("xyz", BC);
      }
      let proposedLevel;
      if (
        (targetKind.current === "sound" || thresholdParameter) &&
        currentLoop?._currentStaircase
      ) {
        proposedLevel = currentLoop._currentStaircase.getQuestValue();
        psychoJS.experiment.addData("levelProposedByQUEST", proposedLevel);
        proposedLevel = constrainLevelByThresholdParameterMax(
          proposedLevel,
          paramReader,
          status.block_condition,
        );
      }

      setTargetEccentricityDeg(reader, BC);

      screenBackground.colorRGBA = colorRGBASnippetToRGBA(
        reader.read("screenColorRGBA", BC),
      );

      showCounterBool = reader.read("showCounterBool", BC);
      showViewingDistanceBool = reader.read("showViewingDistanceBool", BC);

      fontCharacterSet.current = String(
        reader.read("fontCharacterSet", BC),
      ).split("");
      fontCharacterSet.where = reader.read("showCharacterSetWhere", BC);

      showBoundingBox = reader.read("showBoundingBoxBool", BC);
      showCharacterSetBoundingBox = reader.read(
        "showCharacterSetBoundingBoxBool",
        BC,
      );

      if (
        keypad.handler &&
        keypad.handler.inUse(BC) &&
        paramReader.read("targetKind", status.block_condition) !== "rsvpReading"
      ) {
        const fontDirection = readFontDirection(reader, BC);
        // Reading pages accept no letter responses — SPACE (a control
        // button) turns pages — so the keypad shows controls only; the
        // end-of-block questions screen sets the answer words when it mounts
        // (see components/showCharacterSet.js syncKeypadToAnswerOptions).
        const alphabet =
          targetKind.current === "reading"
            ? []
            : isFontLTR(fontDirection)
            ? [...fontCharacterSet.current]
            : [...fontCharacterSet.current].reverse();
        await keypad.handler.update(alphabet, "sans-serif", BC, true);
        if (keypad.handler.inUse(BC) && !keypad.handler.acceptingResponses) {
          keypad.handler.start();
        }
      }

      showConditionNameConfig.show = paramReader.read(
        "showConditionNameBool",
        BC,
      );
      showConditionNameConfig.name = paramReader.read("conditionName", BC);
      showConditionNameConfig.showTargetSpecs = paramReader.read(
        "showTargetSpecsBool",
        BC,
      );

      /* --------------------------------- /PUBLIC -------------------------------- */

      usingGaze.current = paramReader.read("calibrateTrackGazeBool", BC);

      // used in multiple kinds
      letterConfig.markingOnsetAfterTargetOffsetSecs = reader.read(
        "markingOnsetAfterTargetOffsetSecs",
        BC,
      );

      letterConfig.targetDurationSec = reader.read("targetDurationSec", BC);
      letterConfig.delayBeforeStimOnsetSec = reader.read(
        "markingOffsetBeforeTargetOnsetSecs",
        BC,
      );

      // if to add fake connections
      font.medialShapeResponse = reader.read("fontMedialShapeResponseBool", BC);
      font.medialShapeTarget = reader.read("fontMedialShapeTargetBool", BC);
      font.fontPositionalShapeResponse = reader.read(
        "fontPositionalShapeResponse",
        BC,
      );

      /* -------------------------------------------------------------------------- */
      // set background color
      psychoJS.window.color = new util.Color(screenBackground.colorRGBA);
      // Redundant since Window's color attribute gained an onChange that
      // sets _needUpdate (psychojs/src/core/Window.js)
      psychoJS.window._needUpdate = true;
      /* -------------------------------------------------------------------------- */

      showTimingBarsBool.current = paramReader.read(
        "showTimingBarsBool",
        status.block_condition,
      );

      switchKind(targetKind.current, {
        vocoderPhrase: () => {
          //change instructions
          _instructionSetup(
            instructionsText.trial.fixate["vocoderPhrase"](rc.language.value),
            status.block_condition,
            false,
            1.0,
          );

          ProposedVolumeLevelFromQuest.current = proposedLevel * 20;

          // Use dbSPL from speaker-calibration, or from `soundGainDBSPL` parameter if undefined
          soundGainDBSPL.current =
            typeof soundGainDBSPL.current !== "undefined"
              ? soundGainDBSPL.current
              : paramReader.read("soundGainDBSPL", status.block_condition);

          psychoJS.experiment.addData(
            "usedSoundGainDBSPL",
            soundGainDBSPL.current,
          );

          whiteNoiseLevel.current = paramReader.read(
            "targetSoundNoiseDBSPL",
            status.block_condition,
          );
          targetSoundFolder.current = paramReader.read(
            "targetSoundFolder",
            status.block_condition,
          );
          maskerVolumeDbSPL.current = paramReader.read(
            "maskerSoundDBSPL",
            status.block_condition,
          );
          maskerSoundFolder.current = paramReader.read(
            "maskerSoundFolder",
            status.block_condition,
          );
          updateTargetSpecs({
            targetSoundDBSPL: "-INF",
            maskerSoundDBSPL: maskerVolumeDbSPL.current,
            soundGainDBSPL: soundGainDBSPL.current,
            noiseSoundDBSPL: whiteNoiseLevel.current,
            targetSoundFolder: targetSoundFolder.current,
            maskerSoundFolder: maskerSoundFolder.current,
          });
          trialComponents.push(key_resp);
          trialComponents.push(trialCounter);
          trialComponents.push(renderObj.tinyHint);
        },
        sound: () => {
          _instructionSetup(
            instructionsText.trial.fixate["sound"](rc.language.value),
            status.block_condition,
            false,
            1.0,
          );

          ProposedVolumeLevelFromQuest.current = proposedLevel * 20;
          if (
            paramReader.read("thresholdParameter", status.block_condition) !==
            "targetSoundDBSPL"
          ) {
            ProposedVolumeLevelFromQuest.current = paramReader.read(
              "targetSoundDBSPL",
              status.block_condition,
            );
          }

          // Use dbSPL from speaker-calibration, or from `soundGainDBSPL` parameter if undefined
          soundGainDBSPL.current =
            typeof soundGainDBSPL.current !== "undefined"
              ? soundGainDBSPL.current
              : paramReader.read("soundGainDBSPL", status.block_condition);
          psychoJS.experiment.addData(
            "usedSoundGainDBSPL",
            soundGainDBSPL.current,
          );

          whiteNoiseLevel.current = paramReader.read(
            "targetSoundNoiseDBSPL",
            status.block_condition,
          );
          targetSoundFolder.current = paramReader.read(
            "targetSoundFolder",
            status.block_condition,
          );

          if (targetTask.current == "detect") {
            maskerVolumeDbSPL.current = paramReader.read(
              "maskerSoundDBSPL",
              status.block_condition,
            );
            maskerSoundFolder.current = paramReader.read(
              "maskerSoundFolder",
              status.block_condition,
            );
            updateTargetSpecs({
              targetSoundDBSPL: "-INF",
              maskerSoundDBSPL: maskerVolumeDbSPL.current,
              soundGainDBSPL: soundGainDBSPL.current,
              noiseSoundDBSPL: whiteNoiseLevel.current,
              targetSoundFolder: targetSoundFolder.current,
              maskerSoundFolder: maskerSoundFolder.current,
            });
          } else if (targetTask.current == "identify") {
            updateTargetSpecs({
              targetSoundDBSPL: "-INF",
              soundGainDBSPL: soundGainDBSPL.current,
              noiseSoundDBSPL: whiteNoiseLevel.current,
              targetSoundFolder: targetSoundFolder.current,
            });
          }

          trialComponents.push(key_resp);
          trialComponents.push(trialCounter);
          trialComponents.push(renderObj.tinyHint);
        },

        image: () => {
          const fixateInstructionsText = instructionsText.trial.fixate["image"](
            rc.language.value,
            paramReader.read("responseMustTrackContinuouslyBool", BC)
              ? 3
              : responseType.current,
            targetTask.current,
          );
          if (targetTask.current === "adjust") {
            _imageAdjustInstructionSetup(
              fixateInstructionsText,
              status.block_condition,
            );
          } else {
            _instructionSetup(
              fixateInstructionsText,
              status.block_condition,
              false,
              0.25,
            );
          }

          clickedContinue.current = false;
          fixation.tStart = t;
          fixation.frameNStart = frameN;
          readTrialLevelImageParams(BC);
          // When a questionAndAnswer is shown simultaneously with the image, the
          // screen is divided into a target section and a spare section
          // (targetImageSpareFraction > 0): treat the target section as the
          // screen so fixation (and thus the image and fixation marks, at their
          // normal size) is placed within it via sub-screen remapping in
          // getFixationPos. We scope this to the Q&A case only; without a
          // questionAndAnswer the spare section has no use, so the image keeps
          // the normal full-screen fixation. Recompute each trial to track the
          // condition.
          const targetImageSection = areQuestionAndAnswerParametersPresent(BC)
            ? {
                spareFraction: imageConfig.targetImageSpareFraction,
                where: imageConfig.targetImageWhere,
              }
            : undefined;
          Screens[0].fixationConfig.nominalPos = getFixationPos(
            status.block,
            paramReader,
            targetImageSection,
          );
          Screens[0].fixationConfig.pos = Screens[0].fixationConfig.nominalPos;
          // For targetTask=adjust, start collecting keypresses right away so
          // they aren't lost while the image loads. The image stim will be
          // bound to the adjust session once it's available in
          // trialRoutineEachFrame.
          if (targetTask.current === "adjust" && !imageAdjustState.active) {
            prepareImageAdjust(BC);
          }
          addHandlerForClickingFixation(reader);
          fixation._updateStaticState(paramReader, BC);

          fixation.update(
            paramReader,
            BC,
            40, //TODO: used to be stimulusParameters.heightPx? but we get the heightPx after fixation click now. The value above is an arbitrary value.
            [0, 0], // same as above
          );
          fixation.setPos(Screens[0].fixationConfig.pos);
          psychoJS.experiment.addData(
            "markingFixationHotSpotRadiusPx",
            Screens[0].fixationConfig.markingFixationHotSpotRadiusPx,
          );

          updateTargetSpecs({
            targetSizeDeg: imageConfig.targetSizeDeg,
            targetDurationSec: imageConfig.targetDurationSec,
            targetEccentricityXDeg: imageConfig.targetEccentricityXDeg,
            targetEccentricityYDeg: imageConfig.targetEccentricityYDeg,
            thresholdParameter: imageConfig.thresholdParameter,
            targetSizeIsHeightBool: imageConfig.targetSizeIsHeightBool,
            targetImageFolder: imageConfig.targetImageFolder,
            targetImageReplacementBool: imageConfig.targetImageReplacementBool,
          });

          trialComponents.push(key_resp);
          trialComponents.push(trialCounter);
          trialComponents.push(renderObj.tinyHint);
          // In trialComponents so it is undrawn by the standard trial-end and
          // skip/next-trial cleanup passes.
          if (targetTask.current === "adjust")
            trialComponents.push(imageAdjustInstructions);
        },

        [ADJUST_TO_EQUILUMINANCE]: () => {
          const adjustment = adjustmentOfKind(targetKind.current);
          _instructionSetup(
            adjustment.instruction(paramReader, BC, rc.language.value),
            status.block_condition,
            false,
            0.25,
          );
          // Nothing is scored in this kind of trial: it has no QUEST level
          // and no right answer.
          level = undefined;
          key_resp.corr = undefined;
          correctAns.current = [];
          updateTargetSpecs(adjustment.specs(paramReader, BC));
        },
        [ADJUST_TO_UNIQUE_HUE]: ADJUST_TO_EQUILUMINANCE,

        reading: () => {
          loggerText("READING TASK INSTRUCTIONS BEGIN");
          t = 0;
          instructionsClock.reset(); // clock
          frameN = -1;
          // continueRoutine = true;

          // tinyHint
          renderObj.tinyHint.setText(
            paramReader.read(
              "showPageTurnInstructionBool",
              status.block_condition,
            ) &&
              !isReadingWithSimultaneousQuestionAndAnswer(
                status.block_condition,
              )
              ? readi18nPhrases("T_readingNextPage", rc.language.value)
              : "",
          );
          updateColor(
            renderObj.tinyHint,
            "instruction",
            status.block_condition,
          );
          renderObj.tinyHint.setAutoDraw(true);

          // The page is drawn in fontColorRGBA at the condition's fixed
          // fontTransparency, as rsvpReading draws its words (see
          // fontTransparency.ts and Paragraph in readingAddons.js). Report
          // the same two values that rsvpReading reports.
          const { fontTransparency, fontOpacity } = getConditionDrawnFont(
            paramReader,
            BC,
            font.colorRGBA,
          );
          psychoJS.experiment.addData(
            "actualFontTransparency",
            fontTransparency,
          );
          psychoJS.experiment.addData(
            "actualFontEffectiveTransparency",
            fontOpacity,
          );

          updateTargetSpecs(
            {
              filename: thisExperimentInfo.experimentFilename,
              fontTransparency: Number(fontTransparency.toPrecision(4)),
            },
            "reading",
            reader,
            BC,
          );

          readingParagraph.setCurrentCondition(status.block_condition);

          defineTargetForCursorTracking(readingParagraph);

          trialComponents.push(key_resp);
          // trialComponents.push(...readingParagraph.stims);
          // trialComponents.push(readingParagraph.boundingBoxVisualRect);
          trialComponents.push(trialCounter);
          trialComponents.push(renderObj.tinyHint);
        },
        letter: () => {
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* ----------------- LETTER Trial Instruction Routine BEGIN ----------------- */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */

          // TODO figure out a way to gracefully incorporate "responseMustTrackCrosshairBool" into responseType. Temp adhoc fix (just in this case) is to use 3.
          _instructionSetup(
            instructionsText.trial.fixate["spacingDeg"](
              rc.language.value,
              paramReader.read("responseMustTrackContinuouslyBool", BC)
                ? 3
                : responseType.current,
            ),
            status.block_condition,
            false,
            0.25,
          );

          fixation.tStart = t;
          fixation.frameNStart = frameN;
          // fixation.setAutoDraw(true);

          clickedContinue.current = false;
          drawTimingBars(showTimingBarsBool.current, "fixation", true);
          drawTimingBars(showTimingBarsBool.current, "target", false);
          drawTimingBars(showTimingBarsBool.current, "TargetRequest", false);
          drawTimingBars(showTimingBarsBool.current, "gap", false);
          addHandlerForClickingFixation(reader);

          TrialHandler.fromSnapshot(snapshot); // ensure that .thisN vals are up to date

          // let proposedLevel = currentLoop._currentStaircase.getQuestValue();
          // TODO
          // ! where are the other font information?

          // update component parameters for each repeat
          Screens[0].measurements.widthCm = rc.screenWidthCm
            ? rc.screenWidthCm.value
            : 30;
          Screens[0].measurements.widthPx = rc.displayWidthPx.value;
          Screens[0].pxPerCm =
            Screens[0].measurements.widthPx / Screens[0].measurements.widthCm;
          if (!rc.screenWidthCm)
            console.warn(
              "[Screen Width] Using arbitrary screen width. Enable RC.",
            );

          readTrialLevelLetterParams(reader, BC);
          readAllowedTolerances(tolerances, reader, BC);
          updateTargetSpecs({}, "letter", reader, BC);

          validAns = String(reader.read("fontCharacterSet", BC))
            .toLowerCase()
            .split("");

          showCharacterSetBoundingBox = reader.read(
            "showCharacterSetBoundingBoxBool",
            BC,
          );

          const atLeastTwoFlankersNeeded =
            thresholdParameter === "spacingDeg" &&
            letterConfig.spacingRelationToSize !== "typographic";
          const fourFlankersNeeded = [
            "horizontalAndVertical",
            "radialAndTangential",
          ].includes(letterConfig.spacingDirection);
          numFlankersNeeded = atLeastTwoFlankersNeeded
            ? fourFlankersNeeded
              ? 4
              : 2
            : 0;
          allFlankers = [flanker1, flanker2, flanker3, flanker4];
          flankersUsed = allFlankers.slice(0, numFlankersNeeded);
          const unusedFlanksers = allFlankers.filter(
            (f) => !flankersUsed.includes(f),
          );
          unusedFlanksers.forEach((f) => {
            if (f && f.setAutoDraw) f.setAutoDraw(false);
          });

          const numberOfTargetsAndFlankers = fourFlankersNeeded ? 5 : 3;
          /* ------------------------------ Pick triplets ----------------------------- */
          if (fontCharacterSet.current.length < numberOfTargetsAndFlankers)
            throw new Error(
              `[EasyEyes experiment configuration error] You must have ${numberOfTargetsAndFlankers} characters in your character set for this block_condition, however, the researcher only put ${fontCharacterSet.current.length}.`,
            );
          [targetCharacter, ...flankerCharacters] = sampleWithoutReplacement(
            fontCharacterSet.current,
            numberOfTargetsAndFlankers,
          );
          if (
            letterConfig.spacingRelationToSize === "typographic" &&
            paramReader.read("EasyEyesLettersVersion", BC) === 1
          ) {
            // combine  [targetCharacter, ...flankerCharacters] into a single string
            const targetAndFlankers = [
              flankerCharacters[0],
              targetCharacter,
              flankerCharacters[1],
            ].join("");
            characterSetBoundingRects[BC] = _getCharacterSetBoundingBox(
              [targetAndFlankers],
              font.name,
              psychoJS.window,
              1,
              reader.read("fontSizeReferencePx", BC),
              font.padding,
              0,
              font.kerning,
              readFontMetricsCharacterSet(reader, BC),
            );
          }
          correctAns.current = [targetCharacter.toLowerCase()];
          logger(
            `%c${flankerCharacters[0]} ${targetCharacter} ${flankerCharacters[1]}`,
            `color: red; font-size: 1.5rem; font-family: "${font.name}"`,
          );

          // Package the textStims needed for targetKind=letter stimuli
          letterTextStims = {};
          letterTextStims["target"] = target;
          for (let i = 0; i < flankersUsed.length; i++)
            letterTextStims[`flanker${i + 1}`] = flankersUsed[i];
          // Package the characters needed for targetKind=letter stimuli
          letterCharacters = {};
          letterCharacters["target"] = targetCharacter;
          for (let i = 0; i < flankerCharacters.length; i++)
            letterCharacters[`flanker${i + 1}`] = flankerCharacters[i];
          /* -------------------------------------------------------------------------- */

          // DISPLAY OPTIONS
          Screens[0].window = psychoJS.window;

          psychoJS.experiment.addData(
            "spacingRelationToSize",
            letterConfig.spacingRelationToSize,
          );

          fixation._updateStaticState(paramReader, BC);

          try {
            const extraInfoForStimulusGeneration = {
              proposedLevel,
              characterSetBoundingRect:
                characterSetBoundingRects[status.block_condition],
              textStims: letterTextStims,
              characters: letterCharacters,
              stage: "beforeFixation",
              frameN: frameN,
              t: t,
            };
            const stimulusResults = getStimulus(
              status.block_condition,
              paramReader,
              extraInfoForStimulusGeneration,
            );
            ({ level, stimulusParameters } = stimulusResults);
            target = stimulusResults.stims.target;
            flanker1 = stimulusResults.stims.flanker1 ?? flanker1;
            flanker2 = stimulusResults.stims.flanker2 ?? flanker2;
            flanker3 = stimulusResults.stims.flanker3 ?? flanker3;
            flanker4 = stimulusResults.stims.flanker4 ?? flanker4;
            flankersUsed = [flanker1, flanker2, flanker3, flanker4].slice(
              0,
              flankersUsed.length,
            );
            // Keep the textStims registry current from this BEGIN
            // generation (fontPreRender=buffer pre-renders the real stims
            // here): the tracking gate's regeneration must receive THESE
            // stims as oldStim to reuse them instead of re-rasterizing.
            letterTextStims = {};
            letterTextStims["target"] = target;
            for (let i = 0; i < flankersUsed.length; i++)
              letterTextStims[`flanker${i + 1}`] = flankersUsed[i];
            if (
              paramReader.read("EasyEyesLettersVersion", BC) === 2 &&
              stimulusResults.characterSetBoundingRect
            )
              characterSetBoundingRects[status.block_condition] =
                stimulusResults.characterSetBoundingRect;
            let newLetterConfig, newLetterTiming;
            ({
              letterConfig: newLetterConfig,
              letterTiming: newLetterTiming,
              preRenderFrameN,
            } = onStimulusGeneratedLetter(
              stimulusResults,
              paramReader,
              status.block_condition,
              psychoJS,
              Screens[0],
              viewingDistanceCm.current,
              letterCharacters,
              trialComponents,
              extraInfoForStimulusGeneration.stage,
            ));
            Object.assign(letterConfig, newLetterConfig);
            Object.assign(letterTiming, newLetterTiming);
          } catch (e) {
            onStimulusGenerationFailed("letter", {
              error: e,
              level,
              debug,
              screen: Screens[0],
              block_condition: status.block_condition,
              reader: paramReader,
              characters: letterCharacters,
              viewingDistanceCm: viewingDistanceCm.current,
            });
            return Scheduler.Event.NEXT;
          }

          fixation.update(
            paramReader,
            BC,
            40, //TODO: used to be stimulusParameters.heightPx? but we get the heightPx after fixation click now. The value above is an arbitrary value.
            [0, 0], // same as above
          );
          fixation.setPos(Screens[0].fixationConfig.pos);
          psychoJS.experiment.addData(
            "markingFixationHotSpotRadiusPx",
            Screens[0].fixationConfig.markingFixationHotSpotRadiusPx,
          );

          showCharacterSet.setPos([0, 0]);
          showCharacterSet.setText("");
          // showCharacterSet.setText(getCharacterSetShowText(validAns))

          trialComponents.push(key_resp);
          trialComponents.push(...fixation.stims);
          // trialComponents.push(target);
          // trialComponents.push(...flankersUsed);
          trialComponents.push(showCharacterSet);
          trialComponents.push(trialCounter);
          trialComponents.push(renderObj.tinyHint);

          psychoJS.experiment.addData(
            "trialInstructionBeginDurationSec",
            trialInstructionClock.getTime(),
          );

          // tinyHint
          renderObj.tinyHint.setAutoDraw(false);

          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* ------------------ LETTER Trial Instruction Routine END ------------------ */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
        },
        repeatedLetters: () => {
          // Read relevant trial-level parameters (and save to letterConfig? repeatedLettersConfig?)
          TrialHandler.fromSnapshot(snapshot); // ensure that .thisN vals are up to date
          readAllowedTolerances(tolerances, reader, BC);
          readTrialLevelLetterParams(reader, BC);
          readTrialLevelRepeatedLetterParams(reader, BC);
          updateTargetSpecs({}, "repeatedLetters", reader, BC);

          validAns = String(reader.read("fontCharacterSet", BC))
            .toLowerCase()
            .split("");
          // Set up instructions
          // TODO figure out a way to gracefully incorporate "responseMustTrackCrosshairBool" into responseType. Temp adhoc fix (just in this case) is to use 3.
          _instructionSetup(
            instructionsText.trial.fixate["spacingDeg"](
              rc.language.value,
              paramReader.read("responseMustTrackContinuouslyBool", BC)
                ? 3
                : responseType.current,
            ),
            status.block_condition,
            false,
            0.25,
          );

          clickedContinue.current = false;
          addHandlerForClickingFixation(reader);

          try {
            const stimulusResults = getStimulus(
              status.block_condition,
              paramReader,
              {
                proposedLevel,
                characterSetBoundingRect: characterSetBoundingRects[BC],
                previousStims: repeatedLettersConfig.stims,
              },
            );

            // Process the generated stimulus (the factory released the
            // previous trial's stims via previousStims)
            repeatedLettersConfig.stims = stimulusResults.stims;
            repeatedLettersConfig.level = stimulusResults.level;
            repeatedLettersConfig.stimulusParameters =
              stimulusResults.stimulusParameters;

            // Post-process the stimulus
            onStimulusGeneratedRepeatedLetters(
              stimulusResults,
              paramReader,
              status.block_condition,
              fontCharacterSet,
              correctAns.current,
            );
          } catch (error) {
            onStimulusGenerationFailed("repeatedLetters", { error });
            return Scheduler.Event.NEXT;
          }

          // FACTOR could this be a seperate updateFixation fn? exact same code called elsewhere?
          // Update fixation
          fixation.update(
            paramReader,
            BC,
            100, // stimulusParameters.heightPx,
            XYPxOfDeg(0, [targetEccentricityDeg.x, targetEccentricityDeg.y]),
          );
          Screens[0].fixationConfig.pos = Screens[0].fixationConfig.nominalPos;
          fixation.setPos(Screens[0].fixationConfig.pos);
          fixation.tStart = t;
          fixation.frameNStart = frameN;
          psychoJS.experiment.addData(
            "markingFixationHotSpotRadiusPx",
            Screens[0].fixationConfig.markingFixationHotSpotRadiusPx,
          );

          // Add stims to trialComponents
          trialComponents.push(...repeatedLettersConfig.stims);
          trialComponents.push(...fixation.stims);
          trialComponents.push(key_resp);

          trialComponents.push(showCharacterSet);
          trialComponents.push(trialCounter);
          trialComponents.push(renderObj.tinyHint);
        },
        rsvpReading: () => {
          renderObj.tinyHint.setAutoDraw(false);
          TrialHandler.fromSnapshot(snapshot); // ensure that .thisN vals are up to date

          readAllowedTolerances(tolerances, reader, BC);
          readTrialLevelLetterParams(reader, BC);
          clickedContinue.current = false;
          rsvpReadingResponse.displayStatus = false;
          addHandlerForClickingFixation(reader);

          drawTimingBars(showTimingBarsBool.current, "fixation", true);
          drawTimingBars(showTimingBarsBool.current, "target", false);
          drawTimingBars(showTimingBarsBool.current, "TargetRequest", false);
          drawTimingBars(showTimingBarsBool.current, "gap", false);

          rsvpReadingResponse.responseType = resolveRsvpReadingResponseMode({
            responseSpokenBool: paramReader.read("responseSpokenBool", BC),
            responseSpokenToExperimenterBool: paramReader.read(
              "responseSpokenToExperimenterBool",
              BC,
            ),
          });

          const rsvpReadingNumberOfWords = paramReader.read(
            "rsvpReadingNumberOfWords",
            status.block_condition,
          );
          const rsvpReadingWordsPerScreen = paramReader.read(
            "rsvpReadingWordsPerScreen",
            status.block_condition,
          );
          const rsvpReadingWordsTestedPerScreen = paramReader.read(
            "rsvpReadingWordsTestedPerScreen",
            status.block_condition,
          );
          const screensPerTrial = Math.ceil(
            rsvpReadingNumberOfWords / rsvpReadingWordsPerScreen,
          );
          const expectedTestedWords =
            screensPerTrial * rsvpReadingWordsTestedPerScreen;

          let durationSec;
          // The condition's fixed fontTransparency, unless QUEST controls it.
          let fontTransparency = readFontTransparency(paramReader, BC);
          if (
            paramReader.read("thresholdParameter", BC) === "targetDurationSec"
          ) {
            level = constrainRSVPReadingSpeed(
              proposedLevel,
              rsvpReadingNumberOfWords,
            );
            psychoJS.experiment.addData("level", level);
            durationSec = Math.pow(10, level);
          } else if (isFontTransparencyThreshold(paramReader, BC)) {
            // QUEST measures a transparency threshold at fixed duration.
            level = constrainFontTransparencyLevel(proposedLevel);
            psychoJS.experiment.addData("level", level);
            fontTransparency = Math.pow(10, level);
            durationSec = paramReader.read("targetDurationSec", BC);
          } else {
            durationSec = paramReader.read("targetDurationSec", BC);
          }
          // Effective transparency: fontTransparency times fontColorRGBA's A.
          const fontOpacity = getFontOpacity(font.colorRGBA, fontTransparency);

          psychoJS.experiment.addData(
            "rsvpReadingWordDurationSec",
            durationSec,
          );
          psychoJS.experiment.addData("rsvpWordDurationSec", durationSec);
          psychoJS.experiment.addData(
            "actualFontTransparency",
            fontTransparency,
          );
          psychoJS.experiment.addData(
            "actualFontEffectiveTransparency",
            fontOpacity,
          );

          // Get the words
          const thisTrialWords =
            rsvpReadingWordsForThisBlock.current[status.block_condition][0];
          if (thisTrialWords.targetWords.every((s) => s === "")) {
            warning(
              `Trial (rsvpReading) skipped, due to finding no target words to display.`,
            );
            skipTrial();
            return Scheduler.Event.NEXT;
          }
          const actualTestedWords = thisTrialWords.targetWords.length;
          if (actualTestedWords !== expectedTestedWords)
            warning(
              `rsvpReading: expected ${expectedTestedWords} tested words but got ${actualTestedWords}. Using the target sequence: ` +
                thisTrialWords.targetWords.join(","),
            );
          rsvpReadingTargetSets.numberOfIdentifications = actualTestedWords;
          rsvpReadingTargetSets.numberOfSets = actualTestedWords;

          // Get the stimuli.
          // While stimulus might change with viewing distance (eg sized by deg) the words will not.
          try {
            // Generate stimulus using centralized function
            const stimulusState = {
              thisTrialWords,
              durationSec,
              fontOpacity,
            };
            const stimulusResults = getStimulus(
              status.block_condition,
              paramReader,
              stimulusState,
            );

            // Process the generated stimulus
            const processedStimulus = onStimulusGeneratedRsvpReading(
              stimulusResults,
              rsvpReadingTargetSets.numberOfIdentifications,
              level,
              paramReader,
              status.block_condition,
              psychoJS,
              rsvpReadingResponse.responseType,
              durationSec,
            );

            if (processedStimulus) {
              // Update with processed results
              Object.assign(
                rsvpReadingTargetSets,
                processedStimulus.rsvpReadingTargetSets,
              );
              Object.assign(
                rsvpReadingResponse,
                processedStimulus.rsvpReadingResponse,
              );
              correctAns.current = processedStimulus.correctAns.current;
            }
          } catch (error) {
            onStimulusGenerationFailed("rsvpReading", { error });
            return Scheduler.Event.NEXT;
          }

          if (
            isRsvpReadingAutomaticSpeechResponseMode(
              rsvpReadingResponse.responseType,
            )
          ) {
            if (simulateActive) {
              prepareSimulatedRsvpSpeechTrial({
                blockCondition: status.block_condition,
                trialNumber: Number(status.trial),
              });
            } else {
              rsvpSpeechPreparationPromise = prepareRsvpSpeechTrial({
                ...readRsvpSpeechFinishSettings(
                  paramReader,
                  status.block_condition,
                ),
                blockCondition: status.block_condition,
                diagnosticsEnabled: readRsvpSpeechDiagnosticsSetting(
                  paramReader,
                  status.block_condition,
                  psychoJS.config?.experiment?.status,
                  window.location.search,
                ),
                trialNumber: Number(status.trial),
                provider: paramReader.read(
                  RSVP_SPEECH_PARAMETER_NAMES.provider,
                  status.block_condition,
                ),
                targetWords: thisTrialWords.targetWords,
                conditionLanguage: paramReader.read("fontLanguage", BC) || "en",
                targetKeytermBiasEnabled: paramReader.read(
                  RSVP_SPEECH_PARAMETER_NAMES.targetKeytermBiasEnabled,
                  status.block_condition,
                ),
                maximumResponseBeyondFinalWordSec: paramReader.read(
                  RSVP_SPEECH_PARAMETER_NAMES.responseTimeoutSec,
                  status.block_condition,
                ),
                finalizationTimeoutSec: paramReader.read(
                  RSVP_SPEECH_PARAMETER_NAMES.finalizationTimeoutSec,
                  status.block_condition,
                ),
                stimulusDurationMs:
                  thisTrialWords.screens.length * durationSec * 1000,
                requestTokenContext: () => ({
                  experimentFullPath:
                    psychoJS.config?.experiment?.fullpath ?? "",
                  pavloviaSessionToken: psychoJS.config?.session?.token ?? "",
                }),
              });
            }
          }

          // Set up instructions
          // TODO figure out a way to gracefully incorporate "responseMustTrackCrosshairBool" into responseType. Temp adhoc fix (just in this case) is to use 3.
          _instructionSetup(
            instructionsText.trial.fixate["spacingDeg"](
              rc.language.value,
              paramReader.read("responseMustTrackContinuouslyBool", BC)
                ? 3
                : responseType.current,
            ),
            status.block_condition,
            false,
            0.25,
          );

          // FACTOR updateFixation ...
          // Update fixation
          fixation.update(
            paramReader,
            BC,
            100, // stimulusParameters.heightPx,
            XYPxOfDeg(0, [targetEccentricityDeg.x, targetEccentricityDeg.y]),
          );
          Screens[0].fixationConfig.pos = Screens[0].fixationConfig.nominalPos;
          fixation.setPos(Screens[0].fixationConfig.pos);
          fixation.tStart = t;
          fixation.frameNStart = frameN;
          psychoJS.experiment.addData(
            "markingFixationHotSpotRadiusPx",
            Screens[0].fixationConfig.markingFixationHotSpotRadiusPx,
          );
          // ... updateTrial

          updateTargetSpecs(
            {
              filename: thisExperimentInfo.experimentFilename,
              targetWordDurationSec: durationSec,
              fontTransparency: Number(fontTransparency.toPrecision(4)),
              rsvpReadingNumberOfWords: rsvpReadingNumberOfWords,
              rsvpReadingResponseModality: rsvpReadingResponse.responseType,
            },
            "rsvpReading",
            paramReader,
            BC,
          );
          trialCounter.setAutoDraw(showCounterBool);

          // Add stims to trialComponents
          trialComponents.push(...fixation.stims);
          trialComponents.push(key_resp);
          trialComponents.push(showCharacterSet);
          trialComponents.push(trialCounter);
          trialComponents.push(renderObj.tinyHint);
          // trialComponents.push(...rsvpReadingFeedback.stims);
        },
        movie: () => {
          level = currentLoop._currentStaircase.getQuestValue();

          validAns = String(reader.read("fontCharacterSet", BC))
            .toLowerCase()
            .split("");
          var [targetCharacter] = sampleWithoutReplacement(
            fontCharacterSet.current,
            1,
          );
          logger(
            `%c${targetCharacter}`,
            `color: red; font-size: 1.5rem; font-family: "${font.name}"`,
          );
          correctAns.current = [targetCharacter.toLowerCase()];

          video_generated = false;
          loader.setAttribute("id", "loader");
          loaderText.setAttribute("id", "loaderText");
          document.body.appendChild(loader);
          document.body.appendChild(loaderText);
          loaderText.innerHTML = renderMarkdown(
            readi18nPhrases("T_generatingMovie", rc.language.value),
          );
          //generate movie
          loggerText("Generate movie here");
          updateTargetSpecs({}, "movie", paramReader, status.block_condition);
          //var F = new Function(paramReader.read("computeImageJS", BC))();
          let computeTotalSecStartTime = performance.now();
          var questSuggestedLevel = currentLoop._currentStaircase.quantile(
            currentLoop._currentStaircase._jsQuest.quantileOrder,
          );
          evaluateJSCode(
            paramReader,
            status,
            Screens[0],
            targetCharacter,
            questSuggestedLevel,
            psychoJS,
          ).then(([imageNit, movieHz, actualStimulusLevelTemp]) => {
            //observer should not be allowed to respond before actualStimulusLevel has retured.
            //i.e. before the movie has generated
            actualStimulusLevel = actualStimulusLevelTemp;
            let moviePQEncodedBool = paramReader.read("moviePQEncodedBool", BC);
            generate_video(
              imageNit,
              movieHz,
              psychoJS,
              moviePQEncodedBool,
            ).then((data) => {
              videoblob = data;
              let computeTotalSecEndTime = performance.now();
              psychoJS.experiment.addData(
                "computeTotalSec",
                (computeTotalSecEndTime - computeTotalSecStartTime) / 1000,
              );
              document.body.removeChild(loader);
              document.body.removeChild(loaderText);
              video_generated = true;
              fixation.tStart = t;
              fixation.frameNStart = frameN;
              clickedContinue.current = false;
              // FACTOR updateFixation ...
              fixation.update(
                paramReader,
                BC,
                100,
                XYPxOfDeg(0, [
                  targetEccentricityDeg.x,
                  targetEccentricityDeg.y,
                ]),
              );
              Screens[0].fixationConfig.pos =
                Screens[0].fixationConfig.nominalPos;
              fixation.setPos(Screens[0].fixationConfig.pos);
              psychoJS.experiment.addData(
                "markingFixationHotSpotRadiusPx",
                Screens[0].fixationConfig.markingFixationHotSpotRadiusPx,
              );
              addHandlerForClickingFixation(paramReader);
              // ... updateFixation
            });
          });
          trialCounter.setAutoDraw(showCounterBool);
          showCharacterSet.setPos([0, 0]);

          trialComponents.push(key_resp);
          trialComponents.push(...fixation.stims);

          trialComponents.push(showCharacterSet);
          trialComponents.push(trialCounter);
          trialComponents.push(renderObj.tinyHint);
        },
        vernier: () => {
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* ----------------- vernier Trial Instruction Routine BEGIN ----------------- */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */

          _instructionSetup(
            instructionsText.trial.fixate["spacingDeg"](
              rc.language.value,
              paramReader.read("responseMustTrackContinuouslyBool", BC)
                ? 3
                : responseType.current,
            ),
            status.block_condition,
            false,
            0.25,
          );

          TrialHandler.fromSnapshot(snapshot); // ensure that .thisN vals are up to date
          // update component parameters for each repeat
          Screens[0].measurements.widthCm = rc.screenWidthCm
            ? rc.screenWidthCm.value
            : 30;
          Screens[0].measurements.widthPx = rc.displayWidthPx.value;
          Screens[0].pxPerCm =
            Screens[0].measurements.widthPx / Screens[0].measurements.widthCm;
          if (!rc.screenWidthCm)
            console.warn(
              "[Screen Width] Using arbitrary screen width. Enable RC.",
            );
          // FACTOR is readAllowedTolerances targetKind independent?
          readAllowedTolerances(tolerances, reader, status.block_condition);

          // FACTOR updateFixation ...
          const targetEccentricityXYPx = XYPxOfDeg(0, [
            targetEccentricityDeg.x,
            targetEccentricityDeg.y,
          ]);
          fixation.update(paramReader, BC, 100, targetEccentricityXYPx);
          fixation.tStart = t;
          fixation.frameNStart = frameN;
          // fixation.setAutoDraw(true);
          Screens[0].fixationConfig.pos = Screens[0].fixationConfig.nominalPos;
          fixation.setPos(Screens[0].fixationConfig.pos);
          psychoJS.experiment.addData(
            "markingFixationHotSpotRadiusPx",
            Screens[0].fixationConfig.markingFixationHotSpotRadiusPx,
          );
          addHandlerForClickingFixation(paramReader);
          clickedContinue.current = false;
          // ... updateFixation

          ///

          try {
            let correctAnsNew;
            ({ vernier } = getStimulus(BC, reader, { proposedLevel, vernier }));
            ({
              validAns,
              correctAns: correctAnsNew,
              level,
            } = onStimulusGeneratedVernier(
              vernier,
              reader,
              status.block_condition,
              readi18nPhrases("T_identifyVernierLeft", rc.language.value),
              readi18nPhrases("T_identifyVernierRight", rc.language.value),
              psychoJS,
            ));
            Object.assign(correctAns, correctAnsNew);
          } catch (error) {
            onStimulusGenerationFailed("vernier", { error });
            return Scheduler.Event.NEXT;
          }

          // Update trialCounter
          trialCounter.setAutoDraw(showCounterBool);

          // Update showCharacterSet
          showCharacterSet.setPos([0, 0]);
          showCharacterSet.setText("");

          /* -------------------------------------------------------------------------- */

          // DISPLAY OPTIONS
          Screens[0].window = psychoJS.window;

          // trialComponents.push(key_resp);
          trialComponents.push(...fixation.stims);
          trialComponents.push(showCharacterSet);
          trialComponents.push(trialCounter);
          trialComponents.push(renderObj.tinyHint);
          trialComponents.push(...vernier.stims);

          psychoJS.experiment.addData(
            "trialInstructionBeginDurationSec",
            trialInstructionClock.getTime(),
          );

          drawTimingBars(showTimingBarsBool.current, "fixation", true); // Undrawn in ./components/trialRoutines/_identify_trialInstructionRoutineEnd()
          drawTimingBars(showTimingBarsBool.current, "target", false); // Drawn (and undrawn again) in trialRoutineEachFrame
          drawTimingBars(showTimingBarsBool.current, "TargetRequest", false);
          drawTimingBars(showTimingBarsBool.current, "gap", false); // Drawn in trialInstructionRoutineEnd

          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* ------------------ vernier Trial Instruction Routine END ------------------ */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
          /* -------------------------------------------------------------------------- */
        },
      });

      // switchKind callbacks cannot return from this outer routine. Honor a
      // failed-stimulus skip before shared geometry (especially getBackGrid)
      // can consume the same invalid measurement and crash.
      if (toShowCursor()) {
        if (markingShowCursorBool.current) showCursor();
        removeProceedButton();
        return Scheduler.Event.NEXT;
      }

      const customInstructions = getCustomInstructionText(
        "stimulus",
        paramReader,
        status.block_condition,
      );
      if (customInstructions.length) {
        const customInstructionsCorner = getStimulusCustomInstructionPos(
          paramReader,
          status.block_condition,
        );
        if (targetKind.current === "image" && targetTask.current === "adjust") {
          _imageAdjustInstructionSetup(
            customInstructions,
            status.block_condition,
            customInstructionsCorner,
          );
        } else {
          _instructionSetup(
            customInstructions,
            status.block_condition,
            false,
            0.25,
            customInstructionsCorner,
          );
        }
      }

      /* --------------------------------- PUBLIC --------------------------------- */
      if (
        !(
          targetKind.current === "letter" &&
          reader.read("EasyEyesLettersVersion", BC) === 2
        )
      ) {
        psychoJS.experiment.addData("level", level);
      }

      updateInstructionFont(paramReader, BC, [
        instructions,
        instructions2,
        imageAdjustInstructions,
        trialCounter,
      ]);

      grid.current.update(
        grid.units ?? reader.read("showGrid", BC),
        Screens[0],
      );

      // Condition Name and Specs
      drawTargetSpecs(targetSpecs, conditionName, BC);

      // Replace = release the old + construct the new: the factories
      // release the previous instances (only an explicit release disposes
      // GPU geometry — pixi keeps every rendered geometry until then).
      flies = getFlies(resolveFliesSpec(reader, status.block_condition), flies);
      dot = getDot(resolveDotSpec(reader, status.block_condition), dot);
      backGrid = getBackGrid(
        reader.read("markGrid", status.block_condition),
        backGrid,
      );
      if (dot) trialComponents.push(dot.stim);
      if (backGrid) trialComponents.push(...backGrid.stims);

      // totalTrialsThisBlock.current = snapshot.nTotal;
      let trialCounterStr = getTrialInfoStr(
        rc.language.value,
        showCounterBool,
        showViewingDistanceBool,
        status.trialCompleted_thisBlock + 1,
        totalTrialsThisBlock.current,
        status.block,
        totalBlocks.current,
        viewingDistanceCm.current,
        targetKind.current,
      );
      trialCounter.setText(trialCounterStr);
      trialCounter.setFont(instructionFont.current);
      trialCounter.setHeight(trialCounterConfig.height);
      positionInstructionStims(true);
      updateColor(trialCounter, "instruction", BC);
      trialCounter.setAutoDraw(showCounterBool);

      // // Make sure counter,specs,cond name are included, so they get cleaned up l8er
      if (showConditionNameConfig.show) trialComponents.push(conditionName);
      if (showConditionNameConfig.showTargetSpecs)
        trialComponents.push(targetSpecs);
      if (showCounterBool) trialComponents.push(trialCounter);

      for (const thisComponent of trialComponents)
        if ("status" in thisComponent)
          thisComponent.status = PsychoJS.Status.NOT_STARTED;

      psychoJS.eventManager.clearKeys();
      if (keypad.handler) {
        keypad.handler.clearKeys(status.block_condition);
      }

      if (paramReader.read("showTakeABreakCreditBool", status.block_condition))
        showTrialBreakProgressBar(currentBlockCreditForTrialBreak);
      else hideTrialBreakProgressBar();

      addSkipTrialButton();

      if (
        targetKind.current === "letter" &&
        letterConfig?.thresholdParameter === "spacingDeg"
      )
        doubleCheckSizeToSpacing(target, flanker1, stimulusParameters);
      if (rsvpSpeechPreparationPromise) {
        const closePreparation = !showedFirstSpeechPreparation
          ? showRsvpSpeechPreparation(
              rc.language.value,
              showCounterBool ? trialCounterStr : undefined,
            )
          : undefined;
        showedFirstSpeechPreparation = true;
        try {
          if (!(await rsvpSpeechPreparationPromise)) {
            removeSkipTrialButton();
            skipTrial();
          } else mountRsvpSpeechTrialUi();
        } finally {
          closePreparation?.();
        }
      }
      /* --------------------------------- \PUBLIC -------------------------------- */
      return Scheduler.Event.NEXT;
    };
  }

  function trialInstructionRoutineEachFrame() {
    return async function () {
      setCurrentFn("trialInstructionRoutineEachFrame");
      // Frozen while RC owns the screen for mid-experiment recalibration.
      // MUST return FLIP_REPEAT: any other value pops this task off the
      // psychoJS Scheduler (Scheduler.js: state !== FLIP_REPEAT → next task).
      if (isRecalibrationActive()) return Scheduler.Event.FLIP_REPEAT;
      if (fullscreenPauseIsActive()) {
        psychoJS.eventManager.clearKeys();
        return Scheduler.Event.FLIP_REPEAT;
      }
      if (toShowCursor()) {
        if (markingShowCursorBool.current) showCursor();
        removeProceedButton();
        return Scheduler.Event.NEXT;
      }

      if (
        targetKind.current === "reading" &&
        paramReader.read("setResolutionUnit", status.block_condition) ===
          "pxPerDeg" &&
        paramReader.read("setResolution", status.block_condition) !== 0
      ) {
        const setResolution = paramReader.read(
          "setResolution",
          status.block_condition,
        );
        const setResolutionUnit = paramReader.read(
          "setResolutionUnit",
          status.block_condition,
        );
        const setResolutionSmoothingBool = paramReader.read(
          "setResolutionSmoothingBool",
          status.block_condition,
        );
        try {
          psychoJS.window.changeScaleMode(
            setResolutionSmoothingBool ? "linear" : "nearest",
            setResolution,
            setResolutionUnit,
          );
        } catch (error) {
          warning(
            `Error when trying to change resolution in trialInstructionRoutineEachFrame, setResolutionUnit, setResolution. Error: ${error}`,
          );
        }
      }

      t = instructionsClock.getTime();
      frameN = frameN + 1;

      handleResponseTimeoutSec(frameN, t);

      positionInstructionStims();

      liveUpdateTrialCounter(
        rc.language.value,
        showCounterBool,
        showViewingDistanceBool,
        status.trialCompleted_thisBlock + 1,
        totalTrialsThisBlock.current,
        status.block,
        totalBlocks.current,
        viewingDistanceCm.current,
        targetKind.current,
        trialCounter,
      );

      if (
        /Dynamic/.test(
          grid.units ?? paramReader.read("showGrid", status.block_condition),
        )
      )
        grid.current.update(
          grid.units ?? paramReader.read("showGrid", status.block_condition),
          Screens[0],
        );
      const letterEachFrame = () => {
        generalEachFrame();

        // Determine whether to do a stimulus generation at this later point
        const isFixationMovingThisTrial =
          paramReader.read(
            "markingFixationMotionRadiusDeg",
            status.block_condition,
          ) > 0 &&
          paramReader.read(
            "markingFixationMotionSpeedDegPerSec",
            status.block_condition,
          ) > 0;
        const isLetterVersion2 =
          paramReader.read("EasyEyesLettersVersion", status.block_condition) ==
          2;
        // TODO if fixation is still in V2, shouldn't we just generate the stimulus in trialInstructionRoutineBegin?
        // Either fixation is still and we haven't yet generated the stimulus,
        // or moving but we now know where it's going to stop
        const isFixationFinalPositionKnown =
          (!isFixationMovingThisTrial && !stimulusComputedBool) ||
          Screens[0].fixationConfig.fixationPosAfterDelay !== undefined;
        const isReadyForAfterFixationGen =
          isLetterVersion2 && isFixationFinalPositionKnown;
        // If viewing distance is out of bounds, unless (isLetterVersion2 && isFixationMovingThisTrial && !isFixationFinalPositionKnown)
        const hasViewingDistanceChanged =
          viewingDistanceOutOfBounds(
            viewingDistanceCm.current,
            paramReader.read(
              "viewingDistanceAllowedRatio",
              status.block_condition,
            ),
          ) &&
          !(
            isLetterVersion2 &&
            isFixationMovingThisTrial &&
            !isFixationFinalPositionKnown
          );
        if (isReadyForAfterFixationGen || hasViewingDistanceChanged) {
          try {
            let proposedLevel = currentLoop._currentStaircase.getQuestValue();
            proposedLevel = constrainLevelByThresholdParameterMax(
              proposedLevel,
              paramReader,
              status.block_condition,
            );
            const stage = "afterFixation";
            const stimulusResults = getStimulus(
              status.block_condition,
              paramReader,
              {
                proposedLevel,
                characterSetBoundingRect:
                  characterSetBoundingRects[status.block_condition],
                textStims: letterTextStims,
                characters: letterCharacters,
                stage,
                frameN: frameN,
                t: t,
              },
            );
            level = stimulusResults.level;
            target = stimulusResults.stims.target;
            flanker1 = stimulusResults.stims.flanker1 ?? flanker1;
            flanker2 = stimulusResults.stims.flanker2 ?? flanker2;
            flanker3 = stimulusResults.stims.flanker3 ?? flanker3;
            flanker4 = stimulusResults.stims.flanker4 ?? flanker4;
            flankersUsed = [flanker1, flanker2, flanker3, flanker4].slice(
              0,
              flankersUsed.length,
            );
            psychoJS.experiment.addData(
              "numberOfTimesStimulusReused",
              getStimulusReuseCount(),
            );
            // Keep the textStims registry current, so a subsequent
            // regeneration (re-armed tracking gate) receives THESE stims
            // as oldStim — enabling reuse instead of re-rasterization.
            letterTextStims = {};
            letterTextStims["target"] = target;
            for (let i = 0; i < flankersUsed.length; i++)
              letterTextStims[`flanker${i + 1}`] = flankersUsed[i];
            let newLetterConfig, newLetterTiming;
            ({
              letterConfig: newLetterConfig,
              preRenderFrameN,
              letterTiming: newLetterTiming,
            } = onStimulusGeneratedLetter(
              stimulusResults,
              paramReader,
              status.block_condition,
              psychoJS,
              Screens[0],
              viewingDistanceCm.current,
              letterCharacters,
              trialComponents,
              stage,
            ));
            Object.assign(letterConfig, newLetterConfig);
            Object.assign(letterTiming, newLetterTiming);
            stimulusComputedBool = true;
            Screens[0].fixationConfig.fixationPosAfterDelay = undefined;
          } catch (e) {
            stimulusComputedBool = true;
            onStimulusGenerationFailed("letter", {
              error: e,
              level,
              debug,
              screen: Screens[0],
              block_condition: status.block_condition,
              reader: paramReader,
              characters: letterCharacters,
              viewingDistanceCm: viewingDistanceCm.current,
            });
            return Scheduler.Event.NEXT;
          }
        }

        // TODO is this necessary? Why end the experiment?
        // if (level === "target is offscreen") {
        //   //end experiment;
        //   const text = `Target is offscreen.<br>
        //   Target location: ${stimulusParameters.targetEccentricityDeg} deg<br>
        //   Target location: ${stimulusParameters.targetEccentricityPx} px<br>
        //   Screen rect: ${stimulusParameters.screenRectDeg} deg<br>
        //   Screen rect: ${stimulusParameters.screenRectPx} px<br>
        //   Viewing distance: ${viewingDistanceCm.current} cm
        //   `;
        //   psychoJS.gui.dialog({
        //     error: text,
        //     showOK: true,
        //   });
        //   quitPsychoJS("", false, paramReader, !isProlificExperiment(), false);
        //   showExperimentEnding(true, isProlificExperiment(), rc.language.value);
        //   return Scheduler.Event.QUIT;
        // }

        if (frameN === preRenderFrameN + 1) {
          [target, ...flankersUsed].forEach((c) => {
            // c._updateIfNeeded();
            // c.refresh();
            // c.setAutoDraw(false);
            // c.setOpacity(1);
            c.status = PsychoJS.Status.NOT_STARTED;
          });
          letterTiming.preRenderEndSec = performance.now() / 1000;
        }
        if (paramReader.read("_trackGazeExternallyBool")[0])
          recordStimulusPositionsForEyetracking(
            target,
            "trialInstructionRoutineEachFrame",
          );
      };
      const generalEachFrame = () => {
        if (showConditionNameConfig.showTargetSpecs) {
          targetSpecsConfig.pos[0] = -window.innerWidth / 2;
          targetSpecsConfig.pos[1] = -window.innerHeight / 2;
          if (targetSpecs.status === PsychoJS.Status.NOT_STARTED) {
            // keep track of start time/frame for later
            targetSpecs.tStart = t; // (not accounting for frame time here)
            targetSpecs.frameNStart = frameN; // exact frame index
          }
          targetSpecs.setAutoDraw(true);
        }
        // Move the fixation each frame
        if (
          Screens[0].fixationConfig.markingFixationMotionRadiusDeg > 0 &&
          Screens[0].fixationConfig.markingFixationMotionSpeedDegPerSec > 0
        ) {
          if (
            paramReader.read(
              "markingFixationMotionPath",
              status.block_condition,
            ) === "circle"
          ) {
            gyrateFixation(fixation);
          } else {
            gyrateRandomMotionFixation(fixation);
          }
        }
        fixation.setAutoDraw(true);

        if (
          paramReader.read(
            "responseMustTrackContinuouslyBool",
            status.block_condition,
          )
        ) {
          checkIfCursorIsTrackingFixation(t, paramReader);
        }
      };

      switchKind(targetKind.current, {
        vocoderPhrase: () => {
          if (
            psychoJS.eventManager.getKeys({ keyList: ["space"] }).length > 0
          ) {
            // loggerText("trialInstructionRoutineEachFrame enter HIT");
            continueRoutine = false;
          }
        },
        sound: () => {
          if (
            psychoJS.eventManager.getKeys({ keyList: ["space"] }).length > 0
          ) {
            // loggerText("trialInstructionRoutineEachFrame enter HIT");
            continueRoutine = false;
          }
        },
        image: () => {
          generalEachFrame();
          // For targetTask=adjust, skip the per-trial fixation/space-to-start
          // step and go directly into the trial routine.
          if (targetTask.current === "adjust") {
            continueRoutine = false;
          }
        },
        // The adjustment begins at once; there is no step to request it.
        [ADJUST_TO_EQUILUMINANCE]: () => {
          continueRoutine = false;
        },
        [ADJUST_TO_UNIQUE_HUE]: ADJUST_TO_EQUILUMINANCE,
        reading: () => {
          continueRoutine = false;
        },
        letter: letterEachFrame,
        repeatedLetters: generalEachFrame,
        rsvpReading: generalEachFrame,
        movie: () => {
          generalEachFrame();
          if (video_generated == true) {
            // if (
            //   paramReader.read(
            //     "responseMustTrackContinuouslyBool",
            //     status.block_condition,
            //   )
            // )
            // fixation.setAutoDraw(true);
          }
        },
        vernier: generalEachFrame,
      });

      if (showConditionNameConfig.show) {
        updateConditionNameConfig(conditionNameConfig, false);
        if (conditionName.status === PsychoJS.Status.NOT_STARTED) {
          conditionName.tStart = t;
          conditionName.frameNStart = frameN;
        }
        conditionName.setAutoDraw(true);
      }

      if (psychoJS.experiment.experimentEnded) {
        return quitPsychoJS(
          "",
          false,
          paramReader,
          undefined,
          undefined,
          "escapeKey",
        );
      }
      // Escape exits fullscreen (browser default) and is handled by the
      // pause overlay. Do not quit or save here.
      psychoJS.eventManager.getKeys({ keyList: ["escape"] });

      if (
        Screens[0].fixationConfig.show &&
        paramReader.read(
          "markingFixationStrokeThickening",
          status.block_condition,
        ) !== 1
      )
        fixation.boldIfCursorNearFixation();

      // BackGrid and Dot and flies
      if (flies && flies.status === PsychoJS.Status.NOT_STARTED) {
        flies.draw();
      }
      if (backGrid && backGrid.status === PsychoJS.Status.NOT_STARTED)
        backGrid.draw();
      if (dot && dot.status === PsychoJS.Status.NOT_STARTED) dot.draw();
      updateMarkingStimsEveryFrame(
        dot,
        flies && flies.status === PsychoJS.Status.STARTED ? flies : undefined,
      );

      if (!continueRoutine || clickedContinue.current) {
        if (await requireFullscreenForTrialInitiation(rc)) {
          continueRoutine = true;
          clickedContinue.current = false;
          psychoJS.eventManager.clearKeys();
          showCursor();
          return Scheduler.Event.FLIP_REPEAT;
        }
        continueRoutine = true;
        clickedContinue.current = false;
        return Scheduler.Event.NEXT;
      }

      continueRoutine = true;
      if (
        (canType(responseType.current) &&
          psychoJS.eventManager.getKeys({ keyList: ["space"] }).length > 0) ||
        (keypad.handler && keypad.handler.endRoutine(status.block_condition))
      ) {
        if (await requireFullscreenForTrialInitiation(rc)) {
          psychoJS.eventManager.clearKeys();
          showCursor();
          return Scheduler.Event.FLIP_REPEAT;
        }
        continueRoutine = false;
        movePastFixation();
      }

      return Scheduler.Event.FLIP_REPEAT;
    };
  }

  function trialInstructionRoutineEnd() {
    return async function () {
      stimulusComputedBool = false;
      //print to the console heap memory if it is available
      if (typeof performance.memory !== "undefined") {
        sampleHeapBeforeDrawing();
        memoryTelemetry.heapSampleLiveBool = recordHeapUsed(
          memoryTelemetry.heapUsedBeforeDrawingMB,
        );
        console.log(
          "%c[BEFORE DRAWING] Used JS heap size Before:%c %d MB %cTotal JS heap size:%c %d MB %cJS heap size limit:%c %d MB",
          "color: inherit;",
          "color: red;",
          memoryTelemetry.heapUsedBeforeDrawingMB,
          "color: inherit;",
          "color: red;",
          memoryTelemetry.heapTotalBeforeDrawingMB,
          "color: inherit;",
          "color: red;",
          memoryTelemetry.heapLimitBeforeDrawingMB,
        );
      } else {
        console.log("Performance memory API is not supported in this browser.");
        memoryTelemetry.heapSampleLiveBool = false;
      }
      drawTimingBars(showTimingBarsBool.current, "gap", true);

      setCurrentFn("trialInstructionRoutineEnd");
      loggerText("trialInstructionRoutineEnd");

      if (keypad.handler) {
        keypad.handler.clearKeys(status.block_condition);
        // TODO disable keypad control keys
        keypad.handler.setSensitive();
      }

      removeSkipTrialButton();
      // rc.pauseDistance();
      if (toShowCursor()) {
        removeProceedButton();
        if (markingShowCursorBool.current) showCursor();
        psychoJS.experiment.addData(
          "trialInstructionRoutineDurationFromPreviousEndSec",
          routineClock.getTime(),
        );
        routineTimer.reset();
        routineClock.reset();
        return Scheduler.Event.NEXT;
      }

      // Undraw backGrid and dot
      if (
        flies &&
        !paramReader.read(
          "markingFixationDuringTargetBool",
          status.block_condition,
        )
      )
        flies.draw(false);
      if (backGrid && backGrid.status === PsychoJS.Status.STARTED)
        backGrid.draw(false);
      if (dot && dot.status === PsychoJS.Status.STARTED) dot.draw(false);

      const offsetRequiredFromFixationMotion =
        Screens[0].fixationConfig.markingFixationMotionRadiusDeg > 0 &&
        Screens[0].fixationConfig.markingFixationMotionSpeedDegPerSec > 0;
      const offsetStimsOrSkipTrial = (stims, label) => {
        try {
          // Shift stims from screen-center-relative to fixation-relative.
          // Uses displacement to preserve per-stim relative layout.
          offsetRelativelyPositionedStimuli(
            stims,
            Screens[0].fixationConfig.pos,
            [0, 0],
          );
        } catch (e) {
          warning(
            `Skipped trial: failed to offset ${label} stims to fixation. ${
              e.message || e
            }`,
          );
          skipTrial();
        }
      };
      switchKind(targetKind.current, {
        vocoderPhrase: () => {
          return Scheduler.Event.NEXT;
        },
        sound: () => {
          return Scheduler.Event.NEXT;
        },
        reading: () => {
          // READING
          return Scheduler.Event.NEXT;
        },
        image: () => {
          fixation.setAutoDraw(false);
        },
        letter: () => {
          // Recalculate stimulus at final fixation position & viewing distance, for EasyEyesVersion === 1
          // QUESTION should this also be conditional on offsetRequiredFromFixationMotion?
          if (
            paramReader.read(
              "EasyEyesLettersVersion",
              status.block_condition,
            ) === 1
          ) {
            try {
              let proposedLevel = currentLoop._currentStaircase.getQuestValue();
              proposedLevel = constrainLevelByThresholdParameterMax(
                proposedLevel,
                paramReader,
                status.block_condition,
              );
              const stage = "afterFixation";
              const stimulusResults = getStimulus(
                status.block_condition,
                paramReader,
                {
                  proposedLevel,
                  characterSetBoundingRect:
                    characterSetBoundingRects[status.block_condition],
                  textStims: letterTextStims,
                  characters: letterCharacters,
                  stage, // TODO not necessary for EasyEyesLettersVersion == 1?
                  frameN: frameN,
                  t: t,
                },
              );
              target = stimulusResults.stims.target;
              flanker1 = stimulusResults.stims.flanker1 ?? flanker1;
              flanker2 = stimulusResults.stims.flanker2 ?? flanker2;
              flanker3 = stimulusResults.stims.flanker3 ?? flanker3;
              flanker4 = stimulusResults.stims.flanker4 ?? flanker4;
              flankersUsed = [flanker1, flanker2, flanker3, flanker4].slice(
                0,
                flankersUsed.length,
              );

              let newLetterConfig, newLetterTiming;
              ({
                letterConfig: newLetterConfig,
                letterTiming: newLetterTiming,
                preRenderFrameN,
              } = onStimulusGeneratedLetter(
                stimulusResults,
                paramReader,
                status.block_condition,
                psychoJS,
                Screens[0],
                viewingDistanceCm.current,
                letterCharacters,
                trialComponents,
                stage,
              ));
              Object.assign(letterConfig, newLetterConfig);
              Object.assign(letterTiming, newLetterTiming);
            } catch (e) {
              onStimulusGenerationFailed("letter", {
                error: e,
                level,
                debug,
                screen: Screens[0],
                block_condition: status.block_condition,
                reader: paramReader,
                characters: letterCharacters,
                viewingDistanceCm: viewingDistanceCm.current,
              });
              // TODO do we need to Event.NEXT, in addition to the skipTrial() called in the on..Failed above?
            }
          }
          _identify_trialInstructionRoutineEnd(instructions, fixation);
        },
        repeatedLetters: () => {
          _identify_trialInstructionRoutineEnd(instructions, fixation);
          if (offsetRequiredFromFixationMotion) {
            offsetStimsOrSkipTrial(
              repeatedLettersConfig.stims,
              "repeatedLetters",
            );
          }
        },
        rsvpReading: () => {
          if (
            isRsvpReadingAutomaticSpeechResponseMode(
              rsvpReadingResponse.responseType,
            )
          )
            getActiveRsvpSpeechDiagnosticTrial()?.mark("fixationAccepted");
          _identify_trialInstructionRoutineEnd(instructions, fixation);
          if (offsetRequiredFromFixationMotion) {
            const stimsToOffset = [
              ...rsvpReadingTargetSets.current.stims,
              ...rsvpReadingTargetSets.upcoming.map((s) => s.stims).flat(),
            ];
            offsetStimsOrSkipTrial(stimsToOffset, "rsvpReading");
          }
        },
        movie: () => {
          _identify_trialInstructionRoutineEnd(instructions, fixation);
        },
        vernier: () => {
          _identify_trialInstructionRoutineEnd(instructions, fixation);
          offsetStimsOrSkipTrial([vernier], "vernier");
        },
      });

      // DEBUG not set in missing rows
      psychoJS.experiment.addData(
        "trialInstructionRoutineDurationFromBeginSec",
        trialInstructionClock.getTime(),
      );
      // DEBUG not set in missing rows
      psychoJS.experiment.addData(
        "trialInstructionRoutineDurationFromPreviousEndSec",
        routineClock.getTime(),
      );

      routineTimer.reset();
      routineClock.reset();
      return Scheduler.Event.NEXT;
    };
  }

  var letterRespondedEarly;
  function trialRoutineBegin(snapshot) {
    return async function () {
      setCurrentFn("trialRoutineBegin");
      // The stimulus-loss window: a context death between now (gate
      // passed) and the trial's validity check invalidates the trial.
      beginRendererLossWindow();
      trialClock.reset(); // clock
      // ie time from the user clicking/pressing space (actually, the end of the previous `trialRoutineEnd`), to the start of `trialRoutineBegin`
      psychoJS.experiment.addData(
        "clickToTrialPreparationDelaySec",
        routineClock.getTime(),
      );
      removeProceedButton(); // just in case
      // const now = new Date();
      // // Get UTC offset in minutes and convert to hours
      // const offsetMinutes = now.getTimezoneOffset();
      // const offsetHours = -offsetMinutes / 60; // Note: getTimezoneOffset() returns inverse of what we want
      // const offsetSign = offsetHours >= 0 ? "+" : "";

      // // e.g. "April 30, 2025, 5:30:12 PM, UTC+5" or "April 30, 2025, 5:30:12 PM, UTC-3"
      // const dateStr =
      //   now.toLocaleString("en-US", {
      //     month: "long",
      //     day: "numeric",
      //     year: "numeric",
      //     hour: "numeric",
      //     minute: "numeric",
      //     second: "numeric",
      //     hour12: true,
      //     timeZone: "UTC",
      //   }) + `, UTC${offsetSign}${offsetHours}`;

      // // seconds since 1970-01-01 00:00:00 UTC, with millisecond precision
      // psychoJS.experiment.addData("Date", dateStr);
      const posixSec = new Date().getTime() / 1000;
      const posixSecMs = posixSec.toFixed(3);
      psychoJS.experiment.addData("PosixSec", posixSecMs);
      // Read fresh: cursorTracking.target is assigned during stimulus
      // generation, after experiment() startup.
      const target = cursorTracking.target;
      const fontNominalSizePx =
        target && typeof target.getHeight === "function"
          ? target.getHeight()
          : undefined;
      addFontGeometryToOutputData(
        characterSetBoundingRects[status.block_condition],
        psychoJS,
        fontNominalSizePx,
        typeof fontNominalSizePx !== "undefined"
          ? pxToPt(fontNominalSizePx)
          : undefined,
      );
      // For targetTask=adjust, keep the distance nudger active during the
      // trial so the participant maintains correct viewing distance while
      // adjusting the image. Likewise in a block of adjustments
      // (components/adjustmentTasks.js).
      if (
        targetTask.current !== "adjust" &&
        !adjustmentOfKind(targetKind.current)
      ) {
        rc.pauseNudger();
      }
      if (toShowCursor()) {
        showCursor();
        endSoundBackground();
        return Scheduler.Event.NEXT;
      }

      logFixationXYPxAtStimulusOnset(Screens[0], (name, value) =>
        psychoJS.experiment.addData(name, value),
      );

      TrialHandler.fromSnapshot(snapshot); // ensure that .thisN vals are up to date

      hideCursor();
      frameN = -1;

      // Set fixation status to not started. Will redraw at start
      // of trial (ie trialRoutineEachFrame) if `markingFixationDuringTargetBool`
      fixation.status = PsychoJS.Status.NOT_STARTED;

      /* -------------------------------------------------------------------------- */
      // Reading + simultaneous questionAndAnswer renders the page like a normal
      // reading trial (the question is shown later, in the spare section), so
      // skip the generic full-screen Q&A short-circuit below for that case.
      if (
        isQuestionAndAnswerCondition(paramReader, status.block_condition) &&
        !isReadingWithSimultaneousQuestionAndAnswer(status.block_condition)
      ) {
        // Set up showConditionNameConfig for questionAndAnswer blocks
        // (normally done in trialInstructionRoutineBegin, which is skipped for Q&A)
        showConditionNameConfig.show = paramReader.read(
          "showConditionNameBool",
          status.block_condition,
        );
        showConditionNameConfig.name = paramReader.read(
          "conditionName",
          status.block_condition,
        );
        showConditionNameConfig.showTargetSpecs = paramReader.read(
          "showTargetSpecsBool",
          status.block_condition,
        );
        updateTargetSpecs({
          targetKind: targetKind.current,
          targetTask: targetTask.current,
        });
        drawTargetSpecs(targetSpecs, conditionName, status.block_condition);

        // Per-condition instruction font, as trialInstructionRoutineBegin does
        // for stimulus trials — instructionForResponse, the trial counter and
        // the modal title all honor this condition's instructionFont.
        updateInstructionFont(paramReader, status.block_condition, [
          instructions,
          instructions2,
          trialCounter,
        ]);

        // trialInstructionRoutineBegin (skipped for pure Q&A) normally
        // publishes trial metadata for the simulated participant.
        if (simulateActive)
          publishTrialStarted(
            status.trial,
            status.block_condition,
            totalTrialsThisBlock.current,
          );

        // Pure Q&A skips trialInstructionRoutineBegin, which normally
        // initializes these flags for the response-frame counter update.
        showCounterBool = paramReader.read(
          "showCounterBool",
          status.block_condition,
        );
        showViewingDistanceBool = paramReader.read(
          "showViewingDistanceBool",
          status.block_condition,
        );
        if (showCounterBool) {
          trialCounter.setText(
            getTrialInfoStr(
              rc.language.value,
              true,
              showViewingDistanceBool,
              status.trial,
              // Per showCounterBool glossary spec the counter reports the
              // block's TRIAL count ("Trial 31 of 120 ... if the block has
              // three conditions with 40 trials each"). For pure Q&A this
              // equals the question count (set in filterRoutineBegin); for
              // image+QA it's the sum of conditionTrials. Using the question
              // count here instead made image+QA read "Trial 1 of 1".
              totalTrialsThisBlock.current,
              status.block,
              totalBlocks.current,
              viewingDistanceCm.current,
              targetKind.current,
            ),
          );
          trialCounter.setFont(instructionFont.current);
          trialCounter.setHeight(trialCounterConfig.height);
          trialCounter.setPos([window.innerWidth / 2, -window.innerHeight / 2]);
          updateColor(trialCounter, "instruction", status.block_condition);
          trialCounter.setAutoDraw(true);
        }

        if (targetKind.current !== "image") {
          continueRoutine = true;
          return Scheduler.Event.NEXT;
        }
      }
      /* -------------------------------------------------------------------------- */

      // Validate before any target setup consumes a reading page or launches
      // asynchronous sound/image preparation. Pure Q&A returned above: its
      // presentation does not depend on viewing distance.
      if (ifTrue(paramReader.read("calibrateDistanceBool", status.block))) {
        updateNearestPointFromRc(0, rc);
        try {
          viewingDistanceCm.current = requireValidViewingDistanceCm(
            rc.viewingDistanceCm,
            viewingDistanceCm.desired,
            viewingDistanceCm.max,
          );
          Screens[0].viewingDistanceCm = viewingDistanceCm.current;
        } catch (error) {
          warning(
            `Failed to get viable stimulus (trialRoutineBegin viewing-distance validation failed), skipping trial. Error: ${error}`,
          );
          skipTrial();
          return Scheduler.Event.NEXT;
        }
      }

      // Any target kind with a stimulus; a pure questionAndAnswer page is
      // itself the response screen.
      await beginSoundBackground();

      switchKind(targetKind.current, {
        vocoderPhrase: async () => {
          vocoderPhrases.target = resolveVocoderPhraseSpec(
            paramReader.read("targetSoundPhrase", status.block_condition),
            VOCODER_TARGET_PHRASE,
            VOCODER_TARGET_DISPLAY,
          );
          vocoderPhrases.masker = resolveVocoderPhraseSpec(
            paramReader.read("maskerSoundPhrase", status.block_condition),
            VOCODER_MASKER_PHRASE,
          );
          // temporary: get ProposedVolumeLevelFromQuest.current from the file if tresholdParameter is not "targetSoundDBSPL"
          if (
            paramReader.read("thresholdParameter", status.block_condition) !==
            "targetSoundDBSPL"
          ) {
            ProposedVolumeLevelFromQuest.current = paramReader.read(
              "targetSoundDBSPL",
              status.block_condition,
            );
          }

          const {
            trialSound,
            categoriesChosen,
            allCategories,
            targetVolumeDbSPL,
          } = await getVocoderPhraseTrialData(
            vocoderPhrases.target.words,
            vocoderPhrases.masker.words,
            status.condition.block_condition,
            ProposedVolumeLevelFromQuest.current,
            whiteNoiseLevel.current,
            soundGainDBSPL.current,
            maskerVolumeDbSPL.current,
            paramReader.read("targetSoundChannels", status.block_condition),
          );

          ProposedVolumeLevelFromQuest.adjusted = targetVolumeDbSPL;
          const chosenCategoryKeys = Object.keys(categoriesChosen);
          correctAns.current = [];
          chosenCategoryKeys.map((category) => {
            correctAns.current.push(
              category + "_" + categoriesChosen[category],
            );
          });
          vocoderPhraseCategories.chosen = categoriesChosen;
          vocoderPhraseCategories.all = allCategories;
          updateTargetSpecs({
            targetSoundDBSPL: ProposedVolumeLevelFromQuest.adjusted,
            maskerSoundDBSPL: maskerVolumeDbSPL.current,
            soundGainDBSPL: soundGainDBSPL.current,
            noiseSoundDBSPL: whiteNoiseLevel.current,
            targetSoundFolder: targetSoundFolder.current,
            maskerSoundFolder: maskerSoundFolder.current,
          });
          if (showConditionNameConfig.showTargetSpecs) {
            drawTargetSpecs(
              targetSpecs,
              conditionName,
              status.block_condition,
              {
                skipConditionName: true,
              },
            );
          }
          if (allHzCalibrationResults.component.iir_no_bandpass) {
            const showImageFileName = paramReader.read(
              "showImage",
              status.block_condition,
            );
            playAudioBufferWithImpulseResponseCalibration(
              trialSound,
              allHzCalibrationResults.component.iir_no_bandpass,
              null,
              null,
              showImageFileName === "" ? null : showImage,
              showImageFileName === "" ? null : showImageFileName,
            );
          } else playAudioBuffer(trialSound);
          setSoundBackgroundPhase("stimulus");
          scheduleSoundBackgroundPhase("response", trialSound?.duration);
        },

        sound: async () => {
          var trialSoundBuffer;
          targetTask.current = paramReader.read(
            "targetTask",
            status.block_condition,
          );

          if (
            paramReader.read("thresholdParameter", status.block_condition) !==
            "targetSoundDBSPL"
          ) {
            ProposedVolumeLevelFromQuest.current = paramReader.read(
              "targetSoundDBSPL",
              status.block_condition,
            );
          }

          const isTargetSoundListCondition =
            paramReader.read("targetSoundList", status.block_condition) !== "";
          if (targetTask.current == "identify") {
            if (isTargetSoundListCondition) {
              await getTargetSoundListTrialData(
                status.condition.block_condition,
                ProposedVolumeLevelFromQuest.current,
                whiteNoiseLevel.current,
                soundGainDBSPL.current,
                paramReader.read(
                  "targetSoundNoiseBool",
                  status.block_condition,
                ),
              );

              ProposedVolumeLevelFromQuest.adjusted =
                targetSoundListTrialData.targetVolume;
              trialSoundBuffer = targetSoundListTrialData.trialSound.file;
              console.log("trialSoundBuffer", trialSoundBuffer);
              correctAns.current = [
                targetSoundListTrialData.trialSound.names[0].toLowerCase(),
                targetSoundListTrialData.trialSound.names[1].toLowerCase(),
              ];
              //list of possible targets (names of files in )
              speechInNoiseTargetList.current = Object.keys(
                targetSoundListFiles[status.block_condition],
              );
            } else {
              const { targetList, trialSound, correctAnsIndex, targetVolume } =
                await getSpeechInNoiseTrialData(
                  status.condition.block_condition,
                  ProposedVolumeLevelFromQuest.current,
                  whiteNoiseLevel.current,
                  soundGainDBSPL.current,
                  paramReader.read(
                    "targetSoundNoiseBool",
                    status.block_condition,
                  ),
                );

              ProposedVolumeLevelFromQuest.adjusted = targetVolume;
              trialSoundBuffer = trialSound;
              correctAns.current = [
                targetList[correctAnsIndex]["name"].toLowerCase(),
              ];
              speechInNoiseTargetList.current = targetList.map(
                (target) => target["name"],
              );
            }

            updateTargetSpecs({
              targetSoundDBSPL: ProposedVolumeLevelFromQuest.adjusted,
              soundGainDBSPL: soundGainDBSPL.current,
              noiseSoundDBSPL: whiteNoiseLevel.current,
              targetSoundFolder: targetSoundFolder.current,
            });
            if (showConditionNameConfig.showTargetSpecs) {
              drawTargetSpecs(
                targetSpecs,
                conditionName,
                status.block_condition,
                {
                  skipConditionName: true,
                },
              );
            }
          } else {
            //target is present half the time
            targetIsPresentBool.current = random("stimuli") < 0.5;
            let fontCharacterSet = paramReader.read(
              "fontCharacterSet",
              status.block_condition,
            );
            if (fontCharacterSet === "") {
              fontCharacterSet = "yn";
            }
            correctAns.current = [
              targetIsPresentBool.current
                ? fontCharacterSet[0] === "\uD83D"
                  ? "up"
                  : fontCharacterSet[0]
                : fontCharacterSet[0] === "\uD83D"
                ? "down"
                : fontCharacterSet[1],
            ];

            const { trialSoundMelody, targetVolume } =
              await getToneInMelodyTrialData(
                status.condition.block_condition,
                targetIsPresentBool.current,
                ProposedVolumeLevelFromQuest.current,
                maskerVolumeDbSPL.current,
                whiteNoiseLevel.current,
                soundGainDBSPL.current,
                paramReader.read(
                  "targetSoundNoiseBool",
                  status.block_condition,
                ),
              );
            trialSoundBuffer = trialSoundMelody;
            ProposedVolumeLevelFromQuest.adjusted = targetIsPresentBool.current
              ? targetVolume
              : ProposedVolumeLevelFromQuest.current;
            updateTargetSpecs({
              targetSoundDBSPL: targetIsPresentBool.current
                ? ProposedVolumeLevelFromQuest.adjusted
                : "-INF",
              maskerSoundDBSPL: maskerVolumeDbSPL.current,
              soundGainDBSPL: soundGainDBSPL.current,
              noiseSoundDBSPL: whiteNoiseLevel.current,
              targetSoundFolder: targetSoundFolder.current,
              maskerSoundFolder: maskerSoundFolder.current,
            });
            if (showConditionNameConfig.showTargetSpecs) {
              drawTargetSpecs(
                targetSpecs,
                conditionName,
                status.block_condition,
                {
                  skipConditionName: true,
                },
              );
            }
          }
          if (
            allHzCalibrationResults.component.iir_no_bandpass &&
            !isTargetSoundListCondition
          ) {
            const showImageFileName = paramReader.read(
              "showImage",
              status.block_condition,
            );
            playAudioBufferWithImpulseResponseCalibration(
              trialSoundBuffer,
              allHzCalibrationResults.component.iir_no_bandpass,
              null,
              null,
              showImageFileName === "" ? null : showImage,
              showImageFileName === "" ? null : showImageFileName,
            );
          } else playAudioBuffer(trialSoundBuffer);
          setSoundBackgroundPhase("stimulus");
          scheduleSoundBackgroundPhase("response", trialSoundBuffer?.duration);
          showCursor();
        },
        image: async () => {
          const BC = status.block_condition;
          const trialData = await getImageTrialData(BC);
          imageConfig.currentImageFileName = trialData.fileName;
          imageConfig.currentImageFile = trialData.imageFile;
          imageConfig.currentImageFullFileName = trialData.fullName;
          targetImage = await getImageStim();
        },
        reading: () => {
          // skip if using Safari
          if (rc.browser.value !== "Safari") readingSound.play();
          reportWordCounts(paramReader, psychoJS.experiment);
        },
        letter: () => {
          if (snapshot.getCurrentTrial().trialsVal)
            logger("Level", snapshot.getCurrentTrial().trialsVal);

          responseType.current = resetResponseType(
            responseType.original,
            responseType.current,
            paramReader.read(
              "responseMustTrackContinuouslyBool",
              status.block_condition,
            ),
          );
          if (paramReader.read("_trackGazeExternallyBool")[0])
            recordStimulusPositionsForEyetracking(target, "trialRoutineBegin");
        },
        repeatedLetters: () => {
          // TODO Same as letter. factor out?
          responseType.current = resetResponseType(
            responseType.original,
            responseType.current,
            paramReader.read(
              "responseMustTrackContinuouslyBool",
              status.block_condition,
            ),
          );
        },
        rsvpReading: () => {
          responseType.current = resetResponseType(
            responseType.original,
            responseType.current,
            paramReader.read(
              "responseMustTrackContinuouslyBool",
              status.block_condition,
            ) ||
              paramReader.read(
                "responseSpokenToExperimenterBool",
                status.block_condition,
              ),
          );
          reportWordCounts(paramReader, psychoJS.experiment);
        },
        movie: () => {
          responseType.current = resetResponseType(
            responseType.original,
            responseType.current,
            paramReader.read(
              "responseMustTrackContinuouslyBool",
              status.block_condition,
            ),
          );
          measureLuminance.movieValues = paramReader
            .read("movieValues", status.block_condition)
            .split(",");
          //remove empty strings
          measureLuminance.movieValues =
            measureLuminance.movieValues.filter(Boolean);
          const movieHz = paramReader.read("movieHz", status.block_condition);
          const movieSec = paramReader.read("movieSec", status.block_condition);
          measureLuminance.movieSec =
            measureLuminance.movieValues.length > 0
              ? measureLuminance.movieValues.length * (1 / movieHz)
              : movieSec;
        },
        vernier: () => {
          responseType.current = resetResponseType(
            responseType.original,
            responseType.current,
            paramReader.read(
              "responseMustTrackContinuouslyBool",
              status.block_condition,
            ),
          );
          logger("responseType.current", responseType.current);
          if (paramReader.read("_trackGazeExternallyBool")[0])
            recordStimulusPositionsForEyetracking(target, "trialRoutineBegin");
        },
      });
      letterRespondedEarly = false;

      ////

      //------Prepare to start Routine 'trial'-------
      t = 0;
      frameN = -1;
      continueRoutine = true; // until we're told otherwise

      key_resp.status = PsychoJS.Status.NOT_STARTED; // ? Why we don't need this to run before?
      key_resp.keys = [];
      key_resp.rt = [];
      _key_resp_allKeys.current = [];

      if (targetKind.current === "letter")
        showCharacterSetResponse.onsetTime = undefined;
      showCharacterSetResponse.alreadyClickedCharacters = [];

      switchKind(targetKind.current, {
        rsvpReading: () => {
          const instr = instructionsText.trial.respond(
            "rsvpReading",
            rc.language.value,
            responseType.current,
          );
          _instructionSetup(instr, status.block_condition, false, 1.0);
        },
        vocoderPhrase: () => {
          // change instruction
          const instr = instructionsText.trial.respond(
            "vocoderPhrase",
            rc.language.value,
          );
          _instructionSetup(instr, status.block_condition, false, 1.0);
        },
        sound: () => {
          const instr =
            targetTask.current == "identify"
              ? instructionsText.trial.respond(
                  "speechInNoise",
                  rc.language.value,
                )
              : instructionsText.trial.respond("sound", rc.language.value);
          _instructionSetup(instr, status.block_condition, false, 1.0);
        },
        letter: () => {
          _instructionSetup(
            instructionsText.trial.respond(
              thresholdParameter,
              rc.language.value,
              responseType.current,
            ),
            status.block_condition,
            false,
            1.0,
          );
        },
        vernier: () => {
          _instructionSetup(
            instructionsText.trial.respond(
              thresholdParameter,
              rc.language.value,
              responseType.current,
            ),
            status.block_condition,
            false,
            1.0,
          );
        },
        image: () => {},
      });
      // Glossary: instructionForResponse #NONE suppresses ALL response
      // instructions for this condition, including the default set up above.
      // Empty the text now (before any show-logic runs); the custom-text
      // replacement in trialRoutineEachFrame skips #NONE there. Mirrored in
      // the instructionForResponse glossary spec.
      if (
        !["reading"].includes(targetKind.current) &&
        getCustomInstructionText(
          "response",
          paramReader,
          status.block_condition,
        ).includes("#NONE")
      ) {
        instructions.setText("");
      }
      // image+adjust instructions live on the canvas (imageAdjustInstructions,
      // set up in trialInstructionRoutineBegin) and persist through the trial;
      // the DOM instructions overlay is always hidden here.
      instructions.setAutoDraw(false);
      // An adjustment: the patch and the slider appear now, and the
      // instructions stay up while the participant adjusts.
      const adjustment = adjustmentOfKind(targetKind.current);
      if (adjustment) {
        adjustment.beginTrial(paramReader, status.block_condition);
        instructions.setAutoDraw(true);
      }

      // // ! set background color
      // psychoJS.window.color = new util.Color(
      //   colorRGBSnippetToRGB(screenBackground.colorRGB)
      // )

      /* -------------------------------------------------------------------------- */
      // ! TEMP set reading text
      // readingParagraph.setText()

      // Controls changes at the trial level
      // A trial for reading is a "page" which  means the only thing
      // that should change here is the text on the page, allgi
      // other attributes remaining constant
      // EDIT Since Feb 2025, we calculate font size by the page in order to cope with changing viewing distance
      switchKind(targetKind.current, {
        // HEIGHT
        reading: () => {
          readingConfig.height = findReadingSize(
            paramReader.read("readingSetSizeBy", status.block_condition),
            paramReader,
            readingParagraph,
            "condition",
          );
          readingParagraph.setHeight(readingConfig.height);
          // TEXT. A missing page (index past the end) is treated like the
          // blank page that marks a depleted corpus, and skipped below.
          const thisReadingPage =
            readingThisBlockPages.get(status.block_condition)[
              readingPageIndex.current
            ] ?? "";
          readingParagraph.setText(thisReadingPage);
          readingParagraph._spawnStims();

          psychoJS.experiment.addData(
            "readingLineSpacingPx",
            readingParagraph.getLineSpacing(),
          );

          trialComponents.push(...readingParagraph.stims);

          // AUTO DRAW
          readingParagraph.setAutoDraw(true);
          setSoundBackgroundPhase("stimulus");

          readingPageIndex.current++;
          if (thisReadingPage === "") {
            readingCorpusDepleted.set(status.block_condition, true);
            const totalPages = readingThisBlockPages.get(
              status.block_condition,
            ).length;
            const nonEmptyPages = readingThisBlockPages
              .get(status.block_condition)
              .filter((p) => p !== "").length;
            warning(
              `Reading trial reached end of corpus. Showing ${nonEmptyPages} page(s) instead of the requested ${totalPages}.`,
            );
            skipTrial();
          }
        },
      });
      /* -------------------------------------------------------------------------- */
      // addApparatusInfoToData(Screens[0], rc, psychoJS, stimulusParameters);

      // ie time spent in `trialRoutineBegin`
      psychoJS.experiment.addData(
        "trialBeginDurationSec",
        trialClock.getTime(),
      );
      trialClock.reset(); // clock

      psychoJS.experiment.addData(
        "viewingDistancePredictedCm",
        viewingDistanceCm.current,
      );

      // Publish response affordance for the simulated participant. By this
      // point correctAns.current is set (letter/vernier in trialInstruction-
      // RoutineBegin; sound/vocoder above). Gated by simulateActive at the
      // CALL SITE so the 5 paramReader.read() calls below are skipped entirely
      // for real participants (no per-trial cost).
      if (simulateActive) {
        publishPhaseEntered(SIM_PHASE.RESPONSE);
        publishResponseAffordance({
          validCharsTyped: fontCharacterSet.current,
          correctResponse: correctAns.current,
          simulationModel: paramReader.read(
            "simulationModel",
            status.block_condition,
          ),
          trialLevel: snapshot?.getCurrentTrial?.()?.trialsVal ?? "",
          simulationThreshold: paramReader.read(
            "simulationThreshold",
            status.block_condition,
          ),
          simulationBeta: paramReader.read(
            "simulationBeta",
            status.block_condition,
          ),
          simulationDelta: paramReader.read(
            "simulationDelta",
            status.block_condition,
          ),
          thresholdProportionCorrect: paramReader.read(
            "thresholdProportionCorrect",
            status.block_condition,
          ),
        });
      }

      // Reading and rsvpReading are multi-page tasks, not single-response
      // trials. publishResponseAffordance above sets phase=RESPONSE, which
      // is correct for letter/vernier/sound/etc. but misleading for reading
      // — the sim needs phase=READING so it dispatches space to advance
      // pages / wait through RSVP presentation, and clicks answers when
      // the response screen appears later.
      if (
        simulateActive &&
        (targetKind.current === "reading" ||
          targetKind.current === "rsvpReading")
      )
        publishPhaseEntered(SIM_PHASE.READING);

      return Scheduler.Event.NEXT;
    };
  }
  var frameRemains;
  var timeWhenRespondable;
  var rsvpEndRoutineAtT;
  var customResponseInstructionsDisplayed;
  var durationExccessSec;
  function trialRoutineEachFrame(snapshot) {
    return async function () {
      setCurrentFn("trialRoutineEachFrame");
      // Frozen while RC owns the screen for mid-experiment recalibration.
      // MUST return FLIP_REPEAT: any other value pops this task off the
      // psychoJS Scheduler (Scheduler.js: state !== FLIP_REPEAT → next task).
      if (isRecalibrationActive()) return Scheduler.Event.FLIP_REPEAT;
      if (fullscreenPauseIsActive()) {
        psychoJS.eventManager.clearKeys();
        return Scheduler.Event.FLIP_REPEAT;
      }
      //------Loop for each frame of Routine 'trial'-------
      // get current time
      t = trialClock.getTime();
      //t = performance.now() / 1000;
      frameN = frameN + 1; // number of completed frames (so 0 is the first frame)
      ////
      if (stats.on) stats.current.begin();
      ////
      // aka to skip trial or skip block
      if (toShowCursor()) {
        showCursor();
        removeTrialResponseControls();
        // RSVP words are autoDraw stims that are normally undrawn later in this
        // per-frame loop. Skipping short-circuits that, so erase any word still
        // on screen to avoid it lingering into the next block.
        endSoundBackground();
        if (targetKind.current === "rsvpReading") {
          undrawAllRSVPReadingStims();
          if (
            isRsvpReadingAutomaticSpeechResponseMode(
              rsvpReadingResponse.responseType,
            )
          ) {
            instructions.setAutoDraw(false);
            void closeActiveRsvpSpeechTrial();
          }
        }
        return Scheduler.Event.NEXT;
      }

      // An adjustment is the whole trial: the patch stays, or flickers,
      // until the participant presses Space.
      const adjustment = adjustmentOfKind(targetKind.current);
      if (adjustment) {
        if (psychoJS.experiment.experimentEnded) {
          return quitPsychoJS(
            "",
            false,
            paramReader,
            undefined,
            undefined,
            "escapeKey",
          );
        }
        // Escape leaves full screen, which the pause overlay handles.
        psychoJS.eventManager.getKeys({ keyList: ["escape"] });
        positionInstructionStims();
        if (stats.on) stats.current.end();
        if (!adjustment.eachFrame()) return Scheduler.Event.FLIP_REPEAT;
        // The keys of this trial are not for whatever comes next.
        psychoJS.eventManager.clearKeys();
        // Like any response, Space counts only in full screen.
        if (await requireFullscreenForTrialInitiation(rc)) {
          adjustment.resume();
          return Scheduler.Event.FLIP_REPEAT;
        }
        return Scheduler.Event.NEXT;
      }

      // Reading + simultaneous questionAndAnswer draws the page like a normal
      // reading trial (and does NOT erase the reading paragraph), so it must
      // skip the generic full-screen Q&A handling below.
      if (
        isQuestionAndAnswerCondition(paramReader, status.block_condition) &&
        !isReadingWithSimultaneousQuestionAndAnswer(status.block_condition)
      ) {
        if (showConditionNameConfig.showTargetSpecs && !targetSpecs._autoDraw) {
          targetSpecs.setAutoDraw(true);
          targetSpecs._needUpdate = true;
          return Scheduler.Event.FLIP_REPEAT;
        }

        if (showConditionNameConfig.show && !conditionName._autoDraw) {
          showConditionName(conditionName, targetSpecs);
          conditionName._needUpdate = true;
          return Scheduler.Event.FLIP_REPEAT;
        }

        if (trialComponents && updateReadingParagraphForQuestionAndAnswer) {
          for (const component of trialComponents) {
            if (component._name?.includes("readingParagraph")) {
              component.setAutoDraw(false);
              component.setText("");
              updateReadingParagraphForQuestionAndAnswer = false;
              return Scheduler.Event.FLIP_REPEAT;
            }
          }
        }

        liveUpdateTrialCounter(
          rc.language.value,
          showCounterBool,
          showViewingDistanceBool,
          status.trial, // Current question/trial number
          // Block trial count (see getTrialInfoStr call in trialRoutineBegin
          // for rationale): question count is wrong for image+QA.
          totalTrialsThisBlock.current, // Total trials/questions number
          status.block,
          totalBlocks.current,
          viewingDistanceCm.current,
          targetKind.current,
          trialCounter,
        );

        if (targetKind.current !== "image") {
          continueRoutine = true;
          if (frameN <= 1) {
            return Scheduler.Event.FLIP_REPEAT;
          }
          return Scheduler.Event.NEXT;
        }
      }

      /* -------------------------------------------------------------------------- */
      const delayBeforeStimOnsetSec =
        targetKind.current === "letter" ||
        targetKind.current === "repeatedLetters" ||
        targetKind.current === "vernier"
          ? letterConfig.delayBeforeStimOnsetSec
          : targetKind.current === "image"
          ? imageConfig.delayBeforeStimOnsetSec
          : 0;
      /* -------------------------------------------------------------------------- */
      if (frameN === 0) {
        rsvpEndRoutineAtT = undefined;
        customResponseInstructionsDisplayed = false;
        switch (targetKind.current) {
          case "rsvpReading":
            timeWhenRespondable = rsvpReadingTargetSets.upcoming.length
              ? rsvpReadingTargetSets.upcoming[
                  rsvpReadingTargetSets.upcoming.length - 1
                ].stopTime
              : rsvpReadingTargetSets.current.stopTime;
            break;
          case "letter":
          case "repeatedLetters":
            timeWhenRespondable =
              delayBeforeStimOnsetSec +
              letterConfig.markingOnsetAfterTargetOffsetSecs +
              letterConfig.targetDurationSec;
            break;
          default:
            timeWhenRespondable = 0;
        }
        if (
          paramReader.read("responseAllowedEarlyBool", status.block_condition)
        )
          timeWhenRespondable = 0;

        durationExccessSec =
          -0.0309 +
          0.0046 * letterConfig.targetDurationSec +
          0.6157 * psychoJS.window.monitorFramePeriod;
        frameRemains =
          delayBeforeStimOnsetSec +
          letterConfig.targetDurationSec -
          0.6157 * psychoJS.window.monitorFramePeriod; // most of one frame period left
        // !
        // TODO this is misleading, ie in `letter` targetKind the stimulus onset isn't until the target is drawn
        //     if `delayBeforeStimOnsetSec !== 0` then this `clickToStimulusOnsetSec` would be `delayBeforeStimOnsetSec` early to the stimulus
        //     actually being drawn.
        psychoJS.experiment.addData(
          "clickToStimulusOnsetSec",
          (timing.clickToStimulusOnsetSec = routineClock.getTime()),
        );
        letterTiming.trialFirstFrameSec = t;
        switchKind(targetKind.current, {
          letter: () => {
            _letter_trialRoutineFirstFrame(
              paramReader,
              thresholdParameter,
              targetSpecs,
              conditionName,
              target,
              flankersUsed,
            );
          },
          repeatedLetters: () => {
            _repeatedLetters_trialRoutineFirstFrame(paramReader);
          },
          sound: () => {
            if (targetTask.current == "detect") {
              //only accepts y or n
              let fontCharacterSet = paramReader.read(
                "fontCharacterSet",
                status.block_condition,
              );
              if (fontCharacterSet === "") {
                fontCharacterSet = "yn";
              }
              if (fontCharacterSet[0] === "\uD83D") {
                validAns = ["up", "down"];
              } else validAns = [fontCharacterSet[0], fontCharacterSet[1]];
            }
          },
          vocoderPhrase: () => {
            //only clickable
            responseType.current = 1;
          },
          reading: () => {
            if (
              readingSpeech &&
              readingThisBlockPages.get(status.block_condition)?.[
                readingPageIndex.current - 1
              ]
            )
              readingSpeech.start(
                status.block_condition,
                readingPageIndex.current - 1,
              );
            // VERIFY if we actually need "space" also included. Including here to be conservative?
            const spaceStrs = [
              "space",
              readi18nPhrases("T_SPACE", rc.language.value),
            ];
            // READING Only accepts SPACE
            if (!validAns.length || !spaceStrs.includes(validAns[0]))
              validAns = spaceStrs;
            // If correctAns isn't set, or doesn't include all variations of "space"
            if (
              !correctAns.current.length ||
              !spaceStrs.every((s) => correctAns.current.includes(s))
            )
              correctAns.current = spaceStrs;
          },
          rsvpReading: () => {
            //only clickable
            // responseType.current = 1;
          },
          movie: () => {
            // _letter_trialRoutineFirstFrame(
            //   paramReader,
            //   thresholdParameter,
            //   targetSpecs,
            //   conditionName,
            //   target,
            //   flanker1,
            //   flanker2
            // );
            // play the movie only for the first frame ( not needed here )
            //video.attributes
            //video.style.zIndex = "1000009";
            //video.style.position = "absolute";
            //set continueRoutine = false once movie is over
          },
          vernier: () => {},
        });
        // Photometer sampling of the canvas-drawn stimulus (see photometry.js).
        // Time zero is the requested target onset: the letter is drawn once
        // t >= delayBeforeStimOnsetSec; the reading page is drawn by this
        // first frame. trialRoutineEnd stops a sampler that is still running.
        if (
          targetKind.current === "letter" ||
          targetKind.current === "reading"
        ) {
          const isLetter = targetKind.current === "letter";
          startStimulusLuminanceSampling(status.block_condition, {
            onsetMs:
              performance.now() +
              Math.max(0, delayBeforeStimOnsetSec - t) * 1000,
            targetDurationSec: isLetter
              ? letterConfig.targetDurationSec
              : Infinity,
            windowEndSec: isLetter
              ? letterConfig.targetDurationSec +
                letterConfig.markingOnsetAfterTargetOffsetSecs
              : Infinity,
            filename: getLuminanceFilename(
              thisExperimentInfo.experiment,
              status.block,
              paramReader.read("conditionName", status.block_condition),
              status.trial,
            ),
          });
        }
      }
      /* -------------------------------------------------------------------------- */
      // *key_resp* updates
      if (
        (targetKind.current === "sound" ||
          targetKind.current === "reading" ||
          canType(responseType.current)) &&
        targetKind.current !== "image"
        // || (simulated &&
        //   simulated[status.block] &&
        //   simulated[status.block][status.block_condition])
      ) {
        if (
          targetKind.current === "sound" ||
          (t >= timeWhenRespondable &&
            key_resp.status === PsychoJS.Status.NOT_STARTED)
        ) {
          // keep track of start time/frame for later
          key_resp.tStart = t; // (not accounting for frame time here)
          key_resp.frameNStart = frameN; // exact frame index
          // TODO Use PsychoJS clock if possible
          // Reset together with PsychoJS
          showCharacterSetResponse.onsetTime = performance.now();

          // keyboard checking is just starting
          psychoJS.window.callOnFlip(function () {
            key_resp.clock.reset();
          }); // t=0 on next screen flip
          psychoJS.window.callOnFlip(function () {
            key_resp.start();
          }); // start on screen flip
          psychoJS.window.callOnFlip(function () {
            key_resp.clearEvents();
          });
        }
        // Input from keyboard
        if (key_resp.status === PsychoJS.Status.STARTED) {
          // ////
          // /* --- SIMULATED --- */
          // if (
          //   simulated &&
          //   simulated[status.block] &&
          //   simulated[status.block][status.block_condition]
          // ) {
          //   return simulateObserverResponse(
          //     simulatedObserver[status.block_condition],
          //     key_resp,
          //     psychoJS
          //   );
          // }
          // /* --- /SIMULATED --- */

          let keyList; // Keys listened for this trial
          if (targetKind.current === "rsvpReading") {
            keyList = ["up", "down"];
          } else if (targetKind.current === "vernier") {
            keyList = ["left", "right"];
          } else {
            keyList = validAns;
          }
          // logger("keyList", keyList);
          let theseKeys = key_resp.getKeys({
            keyList: keyList,
            waitRelease: false,
          });
          _key_resp_allKeys.current.push(...theseKeys);

          if (
            targetKind.current === "rsvpReading" &&
            !isRsvpReadingAutomaticSpeechResponseMode(
              rsvpReadingResponse.responseType,
            )
          )
            registerKeypressForRSVPReading(_key_resp_allKeys.current);
          if (targetKind.current === "repeatedLetters") {
            theseKeys.forEach((k) => {
              registerResponseForRepeatedLetters(
                k.name,
                k.rt,
                correctAns.current,
                correctSynth,
                showCharacterSetResponse.alreadyClickedCharacters,
              );
            });
          }
          showCharacterSetResponse.alreadyClickedCharacters.push(
            ...theseKeys.map((k) => k.name),
          );
        }
      } else if (
        targetKind.current === "letter" &&
        t >= timeWhenRespondable &&
        showCharacterSetResponse.onsetTime === undefined
      ) {
        // Click-only trials reach the same response window without starting
        // the keyboard. Set the onset once, even across multiple frames.
        showCharacterSetResponse.onsetTime = performance.now();
      }
      // Input from clickable character set
      // *showCharacterSetResponse* updates
      if (
        showCharacterSetResponse.current.length &&
        targetKind.current !== "image"
      ) {
        if (targetKind.current === "vocoderPhrase")
          vocoderPhraseCorrectResponse.current =
            showCharacterSetResponse.current;

        const responses = [...showCharacterSetResponse.current];
        const isLetter = targetKind.current === "letter";
        const rts = showCharacterSetResponse.clickTime.map((clickTime, i) =>
          isLetter
            ? letterClickTimeSec(clickTime, showCharacterSetResponse.onsetTime)
            : (clickTime - showCharacterSetResponse.onsetTime[i]) / 1000,
        );
        key_resp.keys.push(...responses);
        key_resp.rt.push(...rts);
        const clickedKeypresses = responses.map((letter, i) => {
          const key = new KeyPress(undefined, undefined, letter);
          if (isLetter) key.rt = rts[i];
          return key;
        });
        _key_resp_allKeys.current.push(...clickedKeypresses);

        if (targetKind.current === "repeatedLetters") {
          showCharacterSetResponse.current.forEach((r, i) => {
            registerResponseForRepeatedLetters(
              r,
              rts[i],
              correctAns.current,
              correctSynth,
              showCharacterSetResponse.alreadyClickedCharacters,
            );
          });
        }

        // TODO update how already clicked characters are shown, ie for repeatedLetters
        showCharacterSetResponse.alreadyClickedCharacters.push(
          ...showCharacterSetResponse.current,
        );
        showCharacterSetResponse.current = [];
        showCharacterSetResponse.clickTime = [];
      }

      if (
        showCharacterSet.status === PsychoJS.Status.STARTED &&
        targetKind.current !== "vocoderPhrase" &&
        targetKind.current !== "image"
      )
        toggleClickedCharacters();
      // Check if the (set of clickable charset and keyboard) inputs constitute an end-of-trial
      // for regimes which require a single response to QUEST
      // TODO consolidate all endtrial/correctness logic into one place, ie generalize to include rsvpReading,repeatedLetters
      const uniqueResponses = new Set(
        _key_resp_allKeys.current.map((k) => k.name),
      );
      const isTargetSoundListCondition =
        paramReader.read("targetSoundList", status.block_condition) !== "";
      if (
        uniqueResponses.size >= responseType.numberOfResponses &&
        targetKind.current !== "rsvpReading"
      ) {
        // The characters with which the participant responded
        const participantResponse = [...uniqueResponses].slice(
          uniqueResponses.size - responseType.numberOfResponses,
        );
        let responseCorrect;
        if (targetKind.current === "vocoderPhrase") {
          responseCorrect = arraysEqual(
            vocoderPhraseCorrectResponse.current.sort(),
            correctAnsAsArray(correctAns.current).sort(),
          );
        } else if (targetKind.current === "repeatedLetters") {
          responseCorrect = participantResponse.some((r) =>
            correctAns.current.includes(r),
          );
        } else if (targetKind.current === "vernier") {
          const choice = participantResponse[0].toLowerCase();
          const leftKeys = [
            "left",
            readi18nPhrases("T_identifyVernierLeft", rc.language.value),
          ].map((s) => s.toLowerCase());
          const pickedLeft = leftKeys.includes(choice);
          const pickedRight = !pickedLeft;
          const wasLeft = vernier.directionBool;
          const wasRight = !wasLeft;
          responseCorrect =
            (wasLeft && pickedLeft) || (wasRight && pickedRight);
        } else if (
          targetKind.current === "sound" &&
          isTargetSoundListCondition
        ) {
          const names = targetSoundListTrialData.trialSound.names.map((t) =>
            t.toLowerCase(),
          );
          responseCorrect = participantResponse.some((r) =>
            names.includes(r.toLowerCase()),
          );
        } else {
          responseCorrect = arraysEqual(
            participantResponse.sort(),
            correctAnsAsArray(correctAns.current).sort(),
          );
        }

        // In letter&repeatedLetter, mark target end time if
        // response was given before specified target duration.
        if (
          letterTiming.targetFinishSec === undefined &&
          ["letter", "repeatedLetters"].includes(targetKind.current)
        ) {
          const targetStim =
            targetKind.current === "letter"
              ? target
              : repeatedLettersConfig.stims[0];
          letterRespondedEarly = true;
          // Repeated letters use trial time. A single letter uses the page
          // clock and may still need its onset confirmed on this frame.
          if (targetKind.current === "repeatedLetters")
            letterTiming.targetFinishSec = t;
          endRendererLossWindow(); // stimulus over: latch the loss verdict
          letterTiming.blackoutDetectedBool =
            letterConfig.thresholdAllowedBlackoutBool
              ? false
              : checkForBlackout(
                  psychoJS.window._renderer.gl,
                  stimulusParameters.targetAndFlankersXYPx[0],
                  paramReader.read(
                    "showTimingBarsBool",
                    status.block_condition,
                  ),
                );
          targetStim.frameNEnd = frameN;
          targetStim.frameNFinishConfirmed = frameN;
        }

        // Was this correct?
        if (simulateActive) setEEState({ responseCorrect });
        if (responseCorrect) {
          // Play correct audio
          if (
            targetKind.current === "sound" ||
            targetKind.current === "vocoderPhrase"
          ) {
            if (status.trial === status.condition.conditionTrials) {
              instructions.setAutoDraw(false);
              conditionName.setAutoDraw(false);
              targetSpecs.setAutoDraw(false);
            }
            await displayRightOrWrong(
              true,
              rc.language.value,
              status.trial === status.condition.conditionTrials,
            );
            // correctSynth.play();
            incrementTrialCorrectThisBlock(status.block_condition);
          }
          switchKind(targetKind.current, {
            letter: () => {
              correctSynth.play();
              incrementTrialCorrectThisBlock(status.block_condition);
            },
            movie: () => {
              correctSynth.play();
              incrementTrialCorrectThisBlock(status.block_condition);
            },
            vernier: () => {
              correctSynth.play();
              incrementTrialCorrectThisBlock(status.block_condition);
            },
          });
          // CORRECT
          key_resp.corr = 1;
          if (targetKind.current === "repeatedLetters")
            key_resp.corr = participantResponse.map((r) =>
              correctAns.current.includes(r) ? 1 : 0,
            );
        } else {
          if (
            paramReader.read(
              "responseNegativeFeedbackBool",
              status.block_condition,
            ) &&
            (targetKind.current === "vocoderPhrase" ||
              targetKind.current === "sound")
          ) {
            if (status.trial === status.condition.conditionTrials) {
              instructions.setAutoDraw(false);
              conditionName.setAutoDraw(false);
              targetSpecs.setAutoDraw(false);
            }
            await displayRightOrWrong(
              false,
              rc.language.value,
              status.trial === status.condition.conditionTrials,
            );
            // wrongSynth.play();
          }

          if (targetKind.current === "repeatedLetters") {
            key_resp.corr = participantResponse.map((r) => 0);
          } else {
            // INCORRECT
            key_resp.corr = 0;
          }
          // Play wrong audio
          // wrongSynth.play();
        }

        removeTrialResponseControls();
        continueRoutine = false;
      }
      // *trialCounter* updates
      if (t >= 0.0 && trialCounter.status === PsychoJS.Status.NOT_STARTED) {
        // keep track of start time/frame for later
        trialCounter.tStart = t; // (not accounting for frame time here)
        trialCounter.frameNStart = frameN; // exact frame index
        trialCounter.setAutoDraw(true);
      }
      // *tinyHint* updates
      if (
        t >= 0.0 &&
        renderObj.tinyHint.status === PsychoJS.Status.NOT_STARTED &&
        targetKind.current !== "rsvpReading"
      ) {
        // keep track of start time/frame for later
        renderObj.tinyHint.tStart = t; // (not accounting for frame time here)
        renderObj.tinyHint.frameNStart = frameN; // exact frame index
        renderObj.tinyHint.setAutoDraw(true);
      }
      let responseTinyHintY;
      if (
        targetKind.current === "reading" &&
        isReadingWithSimultaneousQuestionAndAnswer(status.block_condition)
      ) {
        responseTinyHintY = getReadingQuestionTinyHintY(
          paramReader.read("targetImageWhere", status.block_condition),
          paramReader.read("targetImageSpareFraction", status.block_condition),
          window.innerHeight,
        );
      }
      positionInstructionStims(false, responseTinyHintY);

      // TODO improve code style/logic
      if (showConditionNameConfig.showTargetSpecs) {
        targetSpecsConfig.pos[0] = -window.innerWidth / 2;
        targetSpecsConfig.pos[1] = -window.innerHeight / 2;
        // *targetSpecs* updates
        if (t >= 0.0) {
          targetSpecs.setPos(targetSpecsConfig.pos);
          targetSpecs.setAutoDraw(true);
        }
      }

      if (showConditionNameConfig.show) {
        updateConditionNameConfig(
          conditionNameConfig,
          showConditionNameConfig.showTargetSpecs,
          targetSpecs,
        );
        // *targetSpecs* updates
        if (t >= 0.0) {
          conditionName.setPos(conditionNameConfig.pos);
          conditionName.setAutoDraw(true);
        }
      }

      // *fixation* updates

      const afterTargetOnsetBehavior = getFixationAfterTargetOnsetBehavior(
        paramReader.read(
          "markingFixationAfterTargetOnset",
          status.block_condition,
        ),
      );
      const afterTargetOffsetBool = shouldUndrawFixationAtTargetOffset(
        paramReader.read(
          "markingFixationAfterTargetOffsetBool",
          status.block_condition,
        ),
      );

      if (
        t >= 0.0 &&
        fixation.status === PsychoJS.Status.NOT_STARTED &&
        paramReader.read(
          "markingFixationDuringTargetBool",
          status.block_condition,
        ) &&
        targetKind.current !== "sound" &&
        targetKind.current !== "vocoderPhrase" &&
        afterTargetOnsetBehavior.showFixation
      ) {
        // keep track of start time/frame for later
        fixation.tStart = t; // (not accounting for frame time here)
        fixation.frameNStart = frameN; // exact frame index
        fixation.setAutoDraw(true);
      } else if (
        fixation.status === PsychoJS.Status.STARTED &&
        paramReader.read(
          "markingFixationDuringTargetBool",
          status.block_condition,
        ) &&
        afterTargetOnsetBehavior.showFixation
      ) {
        const isRsvp = targetKind.current === "rsvpReading";
        const rsvpStimulusFinished =
          isRsvp &&
          typeof rsvpReadingTargetSets.current === "undefined" &&
          rsvpReadingTargetSets.upcoming.length === 0;

        if (rsvpStimulusFinished) {
          // Target offset for RSVP: undraw per markingFixationAfterTargetOffsetBool
          if (afterTargetOffsetBool) {
            fixation.setAutoDraw(false);
          }
        } else {
          // Stimulus still active — handle fixation motion
          const isMovingFixation =
            Screens[0].fixationConfig.markingFixationMotionRadiusDeg > 0 &&
            Screens[0].fixationConfig.markingFixationMotionSpeedDegPerSec > 0;

          if (afterTargetOnsetBehavior.moveFixation && isMovingFixation) {
            showCursor();
            if (afterTargetOnsetBehavior.moveOrigin) {
              // continueMovingAsOrigin: move both visual and origin.
              // Target must track the moving origin each frame.
              moveFixation(fixation, paramReader);
              // Offset target stims to follow the moving fixation position.
              // Uses displacement (not absolute positioning) to preserve
              // per-stim relative layout (letter spacing, word layout, etc.).
              {
                const targetStims = (() => {
                  switch (targetKind.current) {
                    case "letter":
                      return [target, ...flankersUsed];
                    case "image":
                      return [targetImage];
                    case "vernier":
                      return [vernier];
                    case "repeatedLetters":
                      return repeatedLettersConfig.stims;
                    case "rsvpReading":
                      return rsvpReadingTargetSets.current
                        ? [
                            ...rsvpReadingTargetSets.current.stims,
                            ...rsvpReadingTargetSets.upcoming
                              .map((s) => s.stims)
                              .flat(),
                          ]
                        : [];
                    default:
                      return [];
                  }
                })();
                if (targetStims.length > 0) {
                  offsetRelativelyPositionedStimuli(
                    targetStims,
                    Screens[0].fixationConfig.pos,
                    fixation.previousPos,
                  );
                }
              }
            } else {
              // continueMovingButIndependently: move visual only,
              // origin (fixationConfig.pos) stays at freeze point.
              // Dispatches correctly on markingFixationMotionPath
              // (circle vs randomWalk).
              moveFixation(fixation, paramReader, false);
            }
            fixation.boldIfCursorNearFixation();
            updateMarkingStimsEveryFrame(dot, flies);
          }

          // RSVP-specific: continuous tracking during stimulus
          if (
            isRsvp &&
            paramReader.read(
              "responseMustTrackContinuouslyBool",
              status.block_condition,
            )
          ) {
            showCursor();
            const tracking = isCorrectlyTrackingDuringStimulusForRsvpReading(
              fixation,
              t,
            );
            if (!tracking) {
              warning("Skipped trial, due to failure to track fixation.");
              skipTrial();
              return Scheduler.Event.NEXT;
            }
          }
        }
      }
      if (flies) {
        const stimulusFinished =
          typeof rsvpReadingTargetSets.current === "undefined" &&
          rsvpReadingTargetSets.upcoming.length === 0;
        if (stimulusFinished) {
          flies.draw(false);
        }
      }
      updateMarkingStimsEveryFrame(
        dot,
        fixation.status === PsychoJS.Status.STARTED ? flies : undefined,
      );

      switch (targetKind.current) {
        case "repeatedLetters":
          // Continue after done displaying stimuli, when enough responses have been registered
          _repeatedLetters_trialRoutineEachFrame(
            t,
            frameN,
            delayBeforeStimOnsetSec,
            frameRemains,
            targetSpecs,
            conditionName,
            showCharacterSet,
            instructions,
          );
          break;
        case "rsvpReading":
          continueRoutine = _rsvpReading_trialRoutineEachFrame(
            t,
            frameN,
            instructions,
            rc.language.value,
          );
          break;
        case "movie":
          // Play the movie here
          if (videoblob.length > 0 && video_flag == 1) {
            video.setAttribute("src", videoblob);
            document.body.appendChild(video);

            const delayBeforeMovieForLuminanceMeasuringMs =
              getDelayBeforeMoviePlays(status.block_condition);
            if (delayBeforeMovieForLuminanceMeasuringMs != 0) {
              setTimeout(() => {
                logger(
                  "addMeasureLuminanceIntervals called 2",
                  performance.now(),
                );
                video.play();
                setSoundBackgroundPhase("stimulus");
                video_flag = 0;
              }, delayBeforeMovieForLuminanceMeasuringMs);
            } else {
              video.play();
              setSoundBackgroundPhase("stimulus");
              video_flag = 0;
            }
            logger(
              "delayBeforeMovieForLuminanceMeasuringMs",
              delayBeforeMovieForLuminanceMeasuringMs,
            );
            measureLuminance.movieStart =
              performance.now() + delayBeforeMovieForLuminanceMeasuringMs;
            logger(
              "addMeasureLuminanceIntervals called 1",
              measureLuminance.movieStart,
            );
            addMeasureLuminanceIntervals(status.block_condition);
          }

          // if movie is done register responses

          video.onended = function () {
            // continueRoutine = false;
            setSoundBackgroundPhase("response");
            video_flag = 1;
            videoblob = [];
            // loggerText("played");
            document.body.removeChild(video);
            if (
              paramReader.read("measureLuminance", status.block_condition) !==
              "off"
            ) {
              const luminanceFilename = getLuminanceFilename(
                thisExperimentInfo.experiment,
                status.block,
                paramReader.read("conditionName", status.block_condition),
                status.trial,
              );
              logger("measureLuminance.records", measureLuminance.records);
              psychoJS.experiment.saveCSV(
                measureLuminance.records,
                luminanceFilename,
                false,
                true,
              );

              measureLuminance.records = [];
              measureLuminance.currentMovieValueIndex = 0;
            }
          };
          break;
        case "image":
          //set autodraw = false if imageConfig.targetDurationSec is reached
          // For targetTask=adjust, the image stays visible until the
          // participant confirms with SPACE.
          // When a questionAndAnswer is shown simultaneously, the image stays
          // visible until the participant answers (handled below), so duration
          // is overridden and we don't hide it on targetDurationSec here.
          if (
            targetTask.current !== "adjust" &&
            !areQuestionAndAnswerParametersPresent(status.block_condition) &&
            targetImage.status === PsychoJS.Status.STARTED &&
            t >= imageConfig.targetDurationSec + delayBeforeStimOnsetSec
          ) {
            targetImage.setAutoDraw(false);
            targetImage.setImage(createTransparentImage());
            if (afterTargetOffsetBool) fixation.setAutoDraw(false);
            setSoundBackgroundPhase("response");
            // continueRoutine = false;
          }
          break;
      }

      if (targetKind.current === "vernier") {
        // *target* updates

        if (
          vernier.status === PsychoJS.Status.STARTED &&
          !letterTiming.targetStartSec
        ) {
          letterTiming.targetStartSec = t;
          readingTiming.onsets.push(clock.global.getTime());
          vernier.frameNDrawnConfirmed = frameN;
          letterTiming.targetDrawnConfirmedTimestamp = performance.now();
          letterTiming.crosshairClickedTimestamp =
            clickedContinue.timestamps[clickedContinue.timestamps.length - 1];

          drawTimingBars(showTimingBarsBool.current, "target", true);
        }
        if (
          t >= delayBeforeStimOnsetSec &&
          vernier.status === PsychoJS.Status.NOT_STARTED
        ) {
          // keep track of start time/frame for later
          vernier.tStart = t; // (not accounting for frame time here)
          vernier.frameNStart = frameN; // exact frame index
          vernier.setAutoDraw(true);
          setSoundBackgroundPhase("stimulus");
          drawTimingBars(showTimingBarsBool.current, "TargetRequest", true);
        }
        if (
          vernier.status === PsychoJS.Status.FINISHED &&
          !letterTiming.targetFinishSec
        ) {
          letterTiming.targetFinishSec = t;
          endRendererLossWindow(); // stimulus over: latch the loss verdict
          vernier.frameNFinishConfirmed = frameN;

          if (showConditionNameConfig.showTargetSpecs) {
            const thisDuration =
              letterTiming.targetFinishSec - letterTiming.targetStartSec;
            appendTargetSpecs(
              "targetOnsetSec",
              Math.round(thisDuration * 100.0) / 100,
              `[${isTimingOK(
                Math.abs(thisDuration - letterConfig.targetDurationSec),
                0.02,
              )}]`,
            );
            drawTargetSpecs(targetSpecs, conditionName, status.block_condition);
          }
        }
        if (vernier.status === PsychoJS.Status.STARTED && t >= frameRemains) {
          vernier.setAutoDraw(false);
          setSoundBackgroundPhase("response");
          drawTimingBars(showTimingBarsBool.current, "target", false);
          drawTimingBars(showTimingBarsBool.current, "TargetRequest", false);
          vernier.status = PsychoJS.Status.NOT_STARTED;
          vernier.frameNEnd = frameN;
          // Play purr sound
          // purrSynth.play();

          setTimeout(() => {
            showCursor();
          }, 500);
        }
      }

      if (targetKind.current === "image") {
        if (
          t >= delayBeforeStimOnsetSec &&
          targetImage.status === PsychoJS.Status.NOT_STARTED
        ) {
          targetImage.setAutoDraw(true);
          setSoundBackgroundPhase("stimulus");
          // Record the frame at which the image first starts drawing. We use this
          // to guarantee the image has actually been flipped to screen at least
          // once before launching a simultaneous questionAndAnswer modal (whose
          // blocking await would otherwise freeze the canvas before the first
          // flip, leaving the image invisible).
          targetImage.frameNStart = frameN;
          if (targetTask.current === "adjust") {
            // Bind the fresh image stim to the adjust session. prepareImageAdjust
            // was called earlier in trialInstructionRoutineBegin, so the keydown
            // listener is already attached and any early keypresses have been
            // accumulated (px) for application at bind.
            if (!imageAdjustState.active) {
              // Fallback: prepare now if it somehow wasn't prepared earlier.
              prepareImageAdjust(status.block_condition);
            }
            bindImageAdjustStim(targetImage);
          }
        }
        // For targetTask=adjust, keep the fixation crosshair drawn on top of
        // the image. The PIXI root container does not honor zIndex
        // (sortableChildren is off), so draw order is determined by child
        // order. The image is added to the root container after the fixation,
        // and is re-added to the end whenever its position changes (e.g. on
        // every arrow keypress during adjust). To prevent the image from
        // hiding the cross — particularly when the participant adjusts the
        // eccentricity to small values that overlap the fixation — we move
        // the fixation stims to the end of the root container's children each
        // frame, so they are always rendered last.
        if (
          targetTask.current === "adjust" &&
          targetImage.status === PsychoJS.Status.STARTED &&
          fixation.status === PsychoJS.Status.STARTED
        ) {
          const rootContainer = psychoJS.window?._rootContainer;
          if (rootContainer) {
            for (const stim of fixation.stims) {
              if (
                stim?._pixi &&
                rootContainer.children.indexOf(stim._pixi) >= 0
              ) {
                rootContainer.addChild(stim._pixi);
              }
            }
          }
        }
      }

      if (targetKind.current === "letter") {
        // *target* updates
        if (paramReader.read("_trackGazeExternallyBool")[0])
          recordStimulusPositionsForEyetracking(
            target,
            "trialRoutineEachFrame",
          );
        if (
          target.status === PsychoJS.Status.STARTED &&
          !letterTiming.targetStartSec
        ) {
          letterTiming.targetDrawnConfirmedTimestamp = performance.now();
          if (typeof performance.memory !== "undefined") {
            memoryTelemetry.heapTotalPostLatenessMB =
              performance.memory.totalJSHeapSize / 1024 / 1024;
            console.log(
              "heapTotalPostLatenessMB",
              memoryTelemetry.heapTotalPostLatenessMB,
            );
          }
          letterTiming.targetStartSec = performance.now() / 1000;
          readingTiming.onsets.push(clock.global.getTime());
          target.frameNDrawnConfirmed = frameN;
          drawTimingBars(showTimingBarsBool.current, "target", true);
          drawTimingBars(showTimingBarsBool.current, "gap", false);
          // Color-pipeline report for this presentation (inert without
          // ?colorPipelineLog). Read here, at targetDrawnConfirmed, because
          // the buffer now holds a frame that included the target.
          logStimulusColor(
            targetKind.current,
            stimulusParameters?.targetAndFlankersXYPx?.[0] ?? [0, 0],
            { trial: status.trial, condition: status.block_condition },
          );
        }
        if (
          letterRespondedEarly &&
          letterTiming.targetStartSec !== undefined &&
          letterTiming.targetFinishSec === undefined
        ) {
          letterTiming.targetFinishSec = performance.now() / 1000;
        }
        if (
          t >= delayBeforeStimOnsetSec &&
          target.status === PsychoJS.Status.NOT_STARTED
        ) {
          // keep track of start time/frame for later
          target.tStart = t; // (not accounting for frame time here)
          target.frameNStart = frameN; // exact frame index
          // target.setAutoDraw(true);
          target.setOpacity(1);
          target.status = PsychoJS.Status.STARTED;
          setSoundBackgroundPhase("stimulus");

          // FUTURE stimulus-drawn event/signal?
          if (paramReader.read("showBoundingBoxBool", status.block_condition)) {
            const boundingBoxes = trialComponents.filter((c) =>
              c.name.includes("boundingBox"),
            );
            boundingBoxes.forEach((bb) => bb.setAutoDraw(true));
          }

          letterTiming.targetRequestedTimestamp = performance.now();

          //print to the console heap memory if it is available
          if (typeof performance.memory !== "undefined") {
            memoryTelemetry.heapUsedAfterDrawingMB =
              performance.memory.usedJSHeapSize / 1024 / 1024;
            memoryTelemetry.heapTotalAfterDrawingMB =
              performance.memory.totalJSHeapSize / 1024 / 1024;
            memoryTelemetry.heapLimitAfterDrawingMB =
              performance.memory.jsHeapSizeLimit / 1024 / 1024;
            memoryTelemetry.heapTotalPreLatenessMB =
              performance.memory.totalJSHeapSize / 1024 / 1024;
            console.log(
              "%c[AFTER DRAWING] Used JS heap size:%c %d MB %cTotal JS heap size:%c %d MB %cJS heap size limit:%c %d MB",
              "color: inherit;",
              "color: red;",
              memoryTelemetry.heapUsedAfterDrawingMB,
              "color: inherit;",
              "color: red;",
              memoryTelemetry.heapTotalAfterDrawingMB,
              "color: inherit;",
              "color: red;",
              memoryTelemetry.heapLimitAfterDrawingMB,
              "heapTotalPreLatenessMB",
              memoryTelemetry.heapTotalPreLatenessMB,
            );
          } else {
            console.log(
              "Performance memory API is not supported in this browser.",
            );
          }
          drawTimingBars(showTimingBarsBool.current, "TargetRequest", true);
        }
        if (
          target.status === PsychoJS.Status.FINISHED &&
          !letterTiming.targetFinishSec
        ) {
          target.frameNFinishConfirmed = frameN;
        }

        // FUTURE stimulus-undrawn signal?
        if (
          letterTiming.targetStartSec &&
          target.status === PsychoJS.Status.STARTED &&
          performance.now() / 1000 >=
            frameRemains + letterTiming.targetStartSec - delayBeforeStimOnsetSec
        ) {
          letterTiming.blackoutDetectedBool =
            letterConfig.thresholdAllowedBlackoutBool
              ? false
              : checkForBlackout(
                  psychoJS.window._renderer.gl,
                  stimulusParameters.targetAndFlankersXYPx[0],
                  paramReader.read(
                    "showTimingBarsBool",
                    status.block_condition,
                  ),
                );

          target.setAutoDraw(false);
          setSoundBackgroundPhase("response");
          letterTiming.targetFinishSec = performance.now() / 1000;
          endRendererLossWindow(); // stimulus over: latch the loss verdict
          drawTimingBars(showTimingBarsBool.current, "target", false);
          drawTimingBars(showTimingBarsBool.current, "TargetRequest", false);
          trialComponents
            .filter((s) => s.name.includes("boundingBox"))
            .forEach((c) => c.setAutoDraw(false));

          target.frameNEnd = frameN;
          // clear bounding box canvas
          clearBoundingBoxCanvas();
          if (afterTargetOffsetBool) fixation.setAutoDraw(false);

          // Heap columns are written in trialRoutineEnd for every
          // targetKind (long field runs are not only letters).

          // report to formspree if _logFontBool is True
          if (paramReader.read("_logFontBool")[0]) {
            logHeapToFormspree(
              memoryTelemetry.heapUsedBeforeDrawingMB,
              memoryTelemetry.heapTotalBeforeDrawingMB,
              memoryTelemetry.heapLimitBeforeDrawingMB,
              memoryTelemetry.heapUsedAfterDrawingMB,
              memoryTelemetry.heapTotalAfterDrawingMB,
              memoryTelemetry.heapLimitAfterDrawingMB,
              memoryTelemetry.heapTotalPreLatenessMB,
              memoryTelemetry.heapTotalPostLatenessMB,
            );
          }

          // Play purr sound
          // purrSynth.play();
          if (showConditionNameConfig.showTargetSpecs) {
            const thisDuration =
              letterTiming.targetFinishSec - letterTiming.targetStartSec;
            appendTargetSpecs(
              "measuredDurationSec",
              thisDuration !== undefined ? thisDuration : "undefined",
            );
            const thisLateness =
              (letterTiming.targetDrawnConfirmedTimestamp -
                letterTiming.targetRequestedTimestamp) /
              1000;
            appendTargetSpecs(
              "measuredLatenessSec",
              thisLateness !== undefined ? thisLateness : "undefined",
            );
            drawTargetSpecs(targetSpecs, conditionName, status.block_condition);
          }

          setTimeout(() => {
            showCursor();
          }, 500);
        }
        // flankers update
        flankersUsed.forEach((f) => {
          if (
            t >= delayBeforeStimOnsetSec &&
            f.status === PsychoJS.Status.NOT_STARTED
          ) {
            // keep track of start time/frame for later
            f.tStart = performance.now() / 1000; // (not accounting for frame time here)
            f.frameNStart = frameN; // exact frame index
            // f.setAutoDraw(true);
            f.setOpacity(1);
            f.status = PsychoJS.Status.STARTED;
          }
          if (
            letterTiming.targetStartSec &&
            f.status === PsychoJS.Status.STARTED &&
            performance.now() / 1000 >=
              frameRemains +
                letterTiming.targetStartSec -
                delayBeforeStimOnsetSec
          ) {
            f.setAutoDraw(false);
          }
        });
      }

      if (psychoJS.experiment.experimentEnded) {
        return quitPsychoJS(
          "",
          false,
          paramReader,
          undefined,
          undefined,
          "escapeKey",
        );
      }
      // Escape exits fullscreen (browser default) and is handled by the
      // pause overlay. Do not quit or save here.
      psychoJS.eventManager.getKeys({ keyList: ["escape"] });

      // updateBoundingBoxPolies(
      //   t,
      //   frameRemains,
      //   frameN,
      //   showBoundingBox,
      //   showCharacterSetBoundingBox,
      //   boundingBoxPolies,
      //   characterSetBoundingBoxPolies,
      //   displayCharacterSetBoundingBoxPolies[status.block_condition],
      //   letterConfig.spacingRelationToSize,
      //   timeWhenRespondable,
      //   thresholdParameter,
      // );
      /* -------------------------------------------------------------------------- */

      // SHOW CharacterSet AND INSTRUCTIONS
      switchKind(targetKind.current, {
        vocoderPhrase: () => {
          showCursor();
          instructions.setAutoDraw(true);
          // TODO show if simulated
          if (vocoderPhraseShowClickable.current) {
            // keep track of start time/frame for later
            showCharacterSet.tStart = t; // (not accounting for frame time here)
            showCharacterSet.frameNStart = frameN; // exact frame index
            showCharacterSet.setAutoDraw(true);
            vocoderPhraseShowClickable.current = false;
            vocoderPhraseSetupClickableCategory(
              vocoderPhraseCategories,
              showCharacterSetResponse,
              vocoderPhrases.target.display,
            );
          }
        },
        sound: () => {
          instructions.setAutoDraw(true);
          //speech in noise setup clickable characters
          // *showCharacterSet* updates
          if (
            targetTask.current == "identify" &&
            speechInNoiseTargetList.current &&
            speechInNoiseShowClickable.current
          ) {
            validAns = [""];
            speechInNoiseShowClickable.current = false;
            // keep track of start time/frame for later
            showCharacterSet.tStart = t; // (not accounting for frame time here)
            showCharacterSet.frameNStart = frameN; // exact frame index
            showCharacterSet.setAutoDraw(true);
            setupClickableCharacterSet(
              speechInNoiseTargetList.current,
              font.name,
              0, // letter spacing not applicable
              "bottom",
              showCharacterSetResponse,
              null,
              "",
              "sound",
              status.block_condition,
              responseType.current,
            );
            speechInNoiseTargetList.current = undefined;
          }
        },
        letter: () => {
          // *showCharacterSet* updates
          if (
            t >=
              delayBeforeStimOnsetSec +
                letterConfig.markingOnsetAfterTargetOffsetSecs +
                letterConfig.targetDurationSec +
                0.1 &&
            showCharacterSet.status === PsychoJS.Status.NOT_STARTED
          ) {
            // keep track of start time/frame for later
            showCharacterSet.tStart = t; // (not accounting for frame time here)
            showCharacterSet.frameNStart = frameN; // exact frame index
            showCharacterSet.setAutoDraw(true);
            let triplet = target.text;
            try {
              triplet = flanker1.text + target.text + flanker2.text;
            } catch (e) {
              console.error("Error getting triplet", e);
            }

            setupClickableCharacterSet(
              fontCharacterSet.current,
              font.name,
              0, // letter spacing not applicable
              fontCharacterSet.where,
              showCharacterSetResponse,
              null,
              "",
              targetKind.current,
              status.block_condition,
              responseType.current,
              triplet,
            );

            instructions.tSTart = t;
            instructions.frameNStart = frameN;
            instructions.setAutoDraw(true);
            setSoundBackgroundPhase("response");
          }
        },
        movie: () => {
          // *showCharacterSet* updates

          if (
            t >=
              delayBeforeStimOnsetSec +
                letterConfig.markingOnsetAfterTargetOffsetSecs +
                measureLuminance.movieSec &&
            showCharacterSet.status === PsychoJS.Status.NOT_STARTED
          ) {
            // keep track of start time/frame for later
            showCharacterSet.tStart = t; // (not accounting for frame time here)
            showCharacterSet.frameNStart = frameN; // exact frame index
            showCharacterSet.setAutoDraw(true);
            setupClickableCharacterSet(
              fontCharacterSet.current,
              font.name,
              0, // letter spacing not applicable
              fontCharacterSet.where,
              showCharacterSetResponse,
              null,
              "",
              targetKind.current,
              status.block_condition,
              responseType.current,
            );

            // instructions.setText(
            //   "Please identify the orientation by selecting a letter.\n V means vertical, H means horizontal, R means tilted right, and L means tilted left."
            // );
            updateColor(instructions, "instruction", status.block_condition);
            instructions.tSTart = t;
            instructions.frameNStart = frameN;
            instructions.setAutoDraw(true);
            setSoundBackgroundPhase("response");
          }
        },
        vernier: () => {
          // *showCharacterSet* updates
          if (
            t >=
              delayBeforeStimOnsetSec +
                letterConfig.markingOnsetAfterTargetOffsetSecs +
                letterConfig.targetDurationSec &&
            showCharacterSet.status === PsychoJS.Status.NOT_STARTED &&
            canClick(responseType.current)
          ) {
            // keep track of start time/frame for later
            showCharacterSet.tStart = t; // (not accounting for frame time here)
            showCharacterSet.frameNStart = frameN; // exact frame index
            showCharacterSet.setAutoDraw(true);

            setupClickableCharacterSet(
              validAns,
              font.name,
              0, // letter spacing not applicable
              fontCharacterSet.where,
              showCharacterSetResponse,
              null,
              "",
              targetKind.current,
              status.block_condition,
              responseType.current,
            );
            instructions.tSTart = t;
            instructions.frameNStart = frameN;
            instructions.setAutoDraw(true);
            setSoundBackgroundPhase("response");
          }
        },
      });

      //TODO: support async function in switchKind (doesnt work well currently)
      if (targetKind.current === "image") {
        if (targetTask.current === "adjust") {
          // Adjust task: end the trial once the participant presses SPACE.
          if (imageAdjustState.finished) {
            // Compute the report BEFORE stopImageAdjust clears the state.
            // For eccentricity, the reported value is derived from the
            // image's actual on-screen position via
            // deg = atan(onScreenOffsetCm / viewingDistanceCm), not from
            // keypress counting (see getImageAdjustReport).
            const adjustReport = getImageAdjustReport();
            stopImageAdjust();
            if (adjustReport.parameter) {
              const adjustedColumn = `threshold${adjustReport.parameter
                .charAt(0)
                .toUpperCase()}${adjustReport.parameter.slice(1)}`;
              psychoJS.experiment.addData(adjustedColumn, adjustReport.value);
              // maxAllowedEccDeg: the most extreme
              // thresholdTargetEccentricityXDeg the participant could have
              // produced with the whole image still on the screen.
              if (
                typeof adjustReport.maxAllowedEccDeg === "number" &&
                isFinite(adjustReport.maxAllowedEccDeg)
              )
                psychoJS.experiment.addData(
                  "maxAllowedEccDeg",
                  adjustReport.maxAllowedEccDeg,
                );
            }
            targetImage.setAutoDraw(false);
            targetImage.setImage(createTransparentImage());
            if (afterTargetOffsetBool) fixation.setAutoDraw(false);
            showCursor();
            continueRoutine = false;
          }
        } else if (
          areQuestionAndAnswerParametersPresent(status.block_condition)
        ) {
          // Simultaneous image + questionAndAnswer: show the question in the
          // spare section (targetImageSpareFraction/targetImageWhere) and keep
          // the image visible in the target section until the participant
          // answers. targetDurationSec is ignored.
          //
          // The Q&A modal is a blocking await, which freezes the PsychoJS render
          // loop. We must therefore wait until the image is actually painted
          // before launching it. PsychoJS uploads the texture lazily: for a cold
          // image, targetImage._texture.width stays 0 for the first frame(s) and
          // the sprite isn't positioned/drawn until it resolves. A naive
          // onset+N gate could freeze before that happens, leaving the FIRST
          // image blank. So we gate on the texture being ready, plus two more
          // frames to guarantee a paint, with a generous frame fallback so a
          // problem image can never hang the trial.
          if (targetImage.status === PsychoJS.Status.STARTED) {
            const imageReady =
              targetImage._pixi !== undefined &&
              targetImage._texture !== undefined &&
              targetImage._texture.width > 0;
            if (imageReady && typeof targetImage._readyFrameN !== "number") {
              targetImage._readyFrameN = frameN;
            }
            const paintedEnough =
              typeof targetImage._readyFrameN === "number" &&
              frameN >= targetImage._readyFrameN + 2;
            const fallback =
              typeof targetImage.frameNStart === "number" &&
              frameN >= targetImage.frameNStart + 60;
            if (paintedEnough || fallback) {
              showCursor();
              setSoundBackgroundPhase("response");
              parseImageQuestionAndAnswer(status.block_condition);
              key_resp.corr = await questionAndAnswerForImage(
                status.block_condition,
                {
                  spareFraction: imageConfig.targetImageSpareFraction,
                  where: imageConfig.targetImageWhere,
                  backdrop: false,
                },
              );
              targetImage.setAutoDraw(false);
              targetImage.setImage(createTransparentImage());
              if (afterTargetOffsetBool) fixation.setAutoDraw(false);
              continueRoutine = false;
            }
          }
        } else if (
          t >=
          imageConfig.delayBeforeStimOnsetSec +
            imageConfig.targetDurationSec +
            imageConfig.delayAfterStimOnsetSec +
            0.1
        ) {
          showCursor();
          setSoundBackgroundPhase("response");
          parseImageQuestionAndAnswer(status.block_condition);
          key_resp.corr = await questionAndAnswerForImage(
            status.block_condition,
          );
          continueRoutine = false;
        }
      } else if (
        targetKind.current === "reading" &&
        isReadingWithSimultaneousQuestionAndAnswer(status.block_condition)
      ) {
        // Simultaneous reading + questionAndAnswer: keep the page of text drawn
        // in the target section and present the question(s) in the spare
        // section, one at a time, until they are all answered. This reuses the
        // same spare-section modal as image + questionAndAnswer
        // (questionAndAnswerForImage with spareFraction/where), so the text
        // above stays visible the whole time. targetDurationSec is ignored.
        //
        // The Q&A modal is a blocking await that freezes the render loop, so we
        // wait until the reading paragraph has actually been drawn (its stims
        // exist and autoDraw is on), plus two more frames to guarantee a paint,
        // before launching it — otherwise the first question could appear over
        // a blank page.
        if (
          !readingParagraph._qaStarted &&
          readingParagraph._autoDraw &&
          readingParagraph.stims &&
          readingParagraph.stims.length > 0
        ) {
          if (typeof readingParagraph._qaReadyFrameN !== "number")
            readingParagraph._qaReadyFrameN = frameN;
          if (frameN >= readingParagraph._qaReadyFrameN + 2) {
            readingParagraph._qaStarted = true;
            const spareFraction = Math.max(
              0,
              Math.min(
                1,
                Number(
                  paramReader.read(
                    "targetImageSpareFraction",
                    status.block_condition,
                  ),
                ) || 0,
              ),
            );
            const whereRaw = paramReader.read(
              "targetImageWhere",
              status.block_condition,
            );
            const where = ["top", "bottom", "left", "right"].includes(whereRaw)
              ? whereRaw
              : "top";
            showCursor();
            setSoundBackgroundPhase("response");
            parseImageQuestionAndAnswer(status.block_condition, {
              skipIdentify: true,
            });
            key_resp.corr = await questionAndAnswerForImage(
              status.block_condition,
              {
                spareFraction: spareFraction,
                where: where,
                backdrop: false,
              },
            );
            readingParagraph.setAutoDraw(false);
            readingParagraph._qaStarted = false;
            readingParagraph._qaReadyFrameN = undefined;
            continueRoutine = false;
          }
        }
      }

      /* -------------------------------------------------------------------------- */

      // check if the Routine should terminate
      if (!continueRoutine) {
        if (await requireFullscreenForTrialInitiation(rc)) {
          continueRoutine = true;
          _key_resp_allKeys.current = [];
          key_resp.keys = [];
          key_resp.rt = [];
          psychoJS.eventManager.clearKeys();
          return Scheduler.Event.FLIP_REPEAT;
        }
        // a component has requested a forced-end of Routine
        removeTrialResponseControls();
        continueRoutine = true;
        return Scheduler.Event.NEXT;
      }

      continueRoutine = false; // reverts to True if at least one component still running

      if (trialComponents)
        for (const thisComponent of trialComponents)
          if (
            "status" in thisComponent &&
            thisComponent.status !== PsychoJS.Status.FINISHED
          ) {
            continueRoutine = true;
            break;
          }

      ////
      if (stats.on) stats.current.end();
      ////

      if (
        t >= timeWhenRespondable &&
        !customResponseInstructionsDisplayed &&
        !["reading"].includes(targetKind.current)
      ) {
        const customInstructions = getCustomInstructionText(
          "response",
          paramReader,
          status.block_condition,
        );
        // #NONE suppresses response instructions (already emptied at
        // trialRoutineBegin); only real replacement text is set up here.
        if (customInstructions.length && !customInstructions.includes("#NONE"))
          _instructionSetup(
            customInstructions,
            status.block_condition,
            false,
            1.0,
          );
        customResponseInstructionsDisplayed = true;
      }

      // refresh the screen if continuing
      if (continueRoutine) {
        return Scheduler.Event.FLIP_REPEAT;
      } else {
        continueRoutine = true;
        return Scheduler.Event.NEXT;
      }
    };
  }

  function trialRoutineEnd(snapshot) {
    return async function () {
      setCurrentFn("trialRoutineEnd");
      if (
        targetKind.current === "rsvpReading" &&
        isRsvpReadingAutomaticSpeechResponseMode(
          rsvpReadingResponse.responseType,
        )
      ) {
        instructions.setAutoDraw(false);
        hideRsvpSpeechTrialUi();
      }
      endSoundBackground();
      // An adjustment: take down the patch, the slider and the instructions,
      // however the trial ended.
      endAdjustmentTrial();
      if (adjustmentOfKind(targetKind.current)) instructions.setAutoDraw(false);
      // Memory telemetry for EVERY targetKind: heap-column validity plus the
      // renderer's texture cache (invisible to the heap columns). Sampled at
      // trial end so non-letter kinds (reading, rsvp, image, movie, vernier)
      // report it too — long runs of any kind must be observable.
      if (typeof performance.memory !== "undefined") {
        memoryTelemetry.heapSampleLiveBool = recordHeapUsed(
          performance.memory.usedJSHeapSize / 1024 / 1024,
        );
        // Sampled at trialInstructionRoutineEnd (beforeDrawing, every kind)
        // and at target draw (afterDrawing/lateness, letters only — blank
        // cells for other kinds). Written here so every CSV carries them.
        psychoJS.experiment.addData(
          "heapUsedBeforeDrawing (MB)",
          memoryTelemetry.heapUsedBeforeDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapTotalBeforeDrawing (MB)",
          memoryTelemetry.heapTotalBeforeDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapLimitBeforeDrawing (MB)",
          memoryTelemetry.heapLimitBeforeDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapUsedAfterDrawing (MB)",
          memoryTelemetry.heapUsedAfterDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapTotalAfterDrawing (MB)",
          memoryTelemetry.heapTotalAfterDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapLimitAfterDrawing (MB)",
          memoryTelemetry.heapLimitAfterDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapTotalPreLateness (MB)",
          memoryTelemetry.heapTotalPreLatenessMB,
        );
        psychoJS.experiment.addData(
          "heapTotalPostLateness (MB)",
          memoryTelemetry.heapTotalPostLatenessMB,
        );

        // Consolidated unit-suffixed names — the replacement set. The
        // legacy " (MB)" columns above dual-write until the Analyzer reads
        // these; then remove the legacy set.
        // heapLimitMB: jsHeapSizeLimit is constant per page load, so one
        // column replaces the before/after pair. heapTotalDrawnConfirmedMB:
        // total heap when the target is confirmed on screen (renamed from
        // heapTotalPostLateness; the "pre" twin duplicated
        // heapTotalAfterDrawing by construction and is dropped).
        psychoJS.experiment.addData(
          "heapUsedBeforeDrawingMB",
          memoryTelemetry.heapUsedBeforeDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapTotalBeforeDrawingMB",
          memoryTelemetry.heapTotalBeforeDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapLimitMB",
          memoryTelemetry.heapLimitBeforeDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapUsedAfterDrawingMB",
          memoryTelemetry.heapUsedAfterDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapTotalAfterDrawingMB",
          memoryTelemetry.heapTotalAfterDrawingMB,
        );
        psychoJS.experiment.addData(
          "heapTotalDrawnConfirmedMB",
          memoryTelemetry.heapTotalPostLatenessMB,
        );
      } else {
        memoryTelemetry.heapSampleLiveBool = false;
      }
      const textures = textureStats(psychoJS.window?._renderer);
      if (textures) {
        memoryTelemetry.textureCacheCount = textures.count;
        memoryTelemetry.textureCacheMB = Math.round(textures.mb * 10) / 10;
      }
      psychoJS.experiment.addData(
        "heapSampleLiveBool",
        memoryTelemetry.heapSampleLiveBool,
      );
      psychoJS.experiment.addData(
        "textureCacheCount",
        memoryTelemetry.textureCacheCount,
      );
      psychoJS.experiment.addData(
        "textureCacheMB",
        memoryTelemetry.textureCacheMB,
      );
      // Reading samples until the page is turned; a letter sampler is
      // normally finished already (its window ends before the response).
      stopStimulusLuminanceSampling();
      ////
      clearBoundingBoxCanvas();
      speechInNoiseShowClickable.current = true;
      vocoderPhraseShowClickable.current = true;
      grid.current.hide();
      grid.units = undefined;
      if (flies) {
        // Undraw only; the reference is kept so the next trial's getFlies
        // releases it (dropping it here would hide it from the factory).
        flies.draw(false);
      }

      if (Screens[0].fixationConfig.nominalPos)
        Screens[0].fixationConfig.pos = Screens[0].fixationConfig.nominalPos;

      if (toShowCursor()) {
        showCursor();
        if (trialComponents)
          trialComponents
            .filter((c) => typeof c.setAutoDraw === "function")
            .forEach((c) => c.setAutoDraw(false));
        readingSpeech?.skip();
        // A skipped trial is not a completed trial: retry it if allowed,
        // so skipped trials don't consume the block's trial budget and end
        // the block early (bug: NaN% popup mid-block). Skipping the block
        // is not retriable (okayToRetryThisTrial returns false).
        const okToRetrySkippedTrial =
          currentLoop instanceof MultiStairHandler &&
          okayToRetryThisTrial(status, paramReader, skipTrialOrBlock);
        if (okToRetrySkippedTrial) {
          currentLoop.addTrial(status.block_condition);
          psychoJS.experiment.addData("retryingThisTrialBool", true);
        } else {
          incrementTrialsCompleted(status.block_condition, paramReader);
          psychoJS.experiment.addData("retryingThisTrialBool", false);
        }
        if (currentLoop instanceof MultiStairHandler) {
          currentLoop._nextTrial();
        }
        routineTimer.reset();
        routineClock.reset();
        key_resp.corr = undefined;
        key_resp.stop();
        return Scheduler.Event.NEXT;
      }

      /* -------------------------------------------------------------------------- */
      // ! question and answer
      const isQACondition = isQuestionAndAnswerCondition(
        paramReader,
        status.block_condition,
      );
      if (
        isQACondition &&
        targetKind.current !== "image" &&
        !isReadingWithSimultaneousQuestionAndAnswer(status.block_condition)
      ) {
        updateReadingParagraphForQuestionAndAnswer = true;
        if (paramReader.read("showProgressBarBool", status.block_condition))
          showExperimentProgressBar();
        else hideExperimentProgressBar();
        if (
          ifTrue(paramReader.read("calibrateDistanceBool", status.block)) &&
          !rc.calibrationSimulatedBool
        ) {
          loggerText("[RC] resuming distance");

          if (rc.setDistanceDesired) {
            // rc.pauseNudger();
            rc.setDistanceDesired(
              Math.min(viewingDistanceCm.desired, viewingDistanceCm.max),
              paramReader.read(
                "viewingDistanceAllowedRatio",
                status.block_condition,
              ) == 0
                ? 99
                : paramReader.read(
                    "viewingDistanceAllowedRatio",
                    status.block_condition,
                  ),
              paramReader.read("needKeypadBeyondCm", status.block_condition),
            );
          }

          syncViewingDistanceCmFromRc();

          // The nudger covers the screen: give it this condition's colors.
          setNudgerColors(rc, paramReader, status.block_condition);
          rc.resumeDistance(paramReader.read("_showIrisesBool")[0] || false);
          rc.resumeNudger();
          // Same pause/restore leak guard as the reading site above.
          hideStaleCalibrationUi(rc);
        }
        // TEXT|New York|This is a free form text answer question. Please put the name of your favorite city here.
        // CHOICE|Apple|This is an example multiple choice question. Please select your favorite fruit.|Apple|Banana|Watermelon|Strawberry
        // 0     |1    |2                                                                              |3
        let correctAnswer, question, answers;

        let thisQuestionAndAnswer =
          questionsThisBlock.current[status.trial - 1];

        if (!thisQuestionAndAnswer) {
          console.error("thisQuestionAndAnswer is undefined!");
          console.error(
            "questionsThisBlock.current.length=",
            questionsThisBlock.current?.length,
          );
          console.error("Expected index (status.trial - 1)=", status.trial - 1);
        }

        const questionComponents = thisQuestionAndAnswer
          ? splitQuestionAndAnswerString(thisQuestionAndAnswer)
          : [];

        const choiceQuestionBool = questionComponents.length > 3;

        // ! shortcut
        const questionAndAnswerShortcut = questionComponents[0];
        // ! correct answer
        correctAnswer = questionComponents[1];
        // ! question
        question = questionComponents[2];
        // ! answers
        if (choiceQuestionBool) {
          answers = questionComponents.slice(3).filter((c) => c.length);
        } else {
          // freeform / TEXT
          answers = "";
        }

        let html = "";
        const inputOptions = new Map();

        if (choiceQuestionBool) {
          // html += `<div class="question">${question}</div>`
          html += '<div class="threshold-answers-set">';
          for (let i = 0; i < answers.length; i++) {
            html += `<button class="threshold-button threshold-answer" data-answer="${answers[i]}">${answers[i]}</button>`;
          }
          html += "</div>";
          ////
          for (const ans of answers) {
            inputOptions.set(ans, ans);
          }
        } else {
          html += `<input type="text" class="threshold-answer">`;
          ////
        }
        const fontDirection = readFontDirection(
          paramReader,
          status.block_condition,
        );
        // questionAnswerLayout=horizontal lays the answers out in a row
        // instead of the default column (see .qa-answers-horizontal in
        // popup.css).
        const horizontalAnswersBool =
          paramReader.read("questionAnswerLayout", status.block_condition) ===
          "horizontal";

        // Restore fullscreen before presenting the question
        if (!isFullscreen()) {
          await requestFullscreenSafe(rc);
          clearFullscreenWasLost();
        }

        // showCursor();
        // instructionForResponse reminds the participant how to respond;
        // it must show with every question, regardless of task. Shown via
        // the normal instruction stim (backdrop:false keeps it visible
        // alongside the modal), exactly like other tasks' response
        // instructions.
        const responseInstruction = getQuestionAndAnswerResponseInstruction(
          paramReader,
          status.block_condition,
        );
        if (responseInstruction)
          _instructionSetup(
            responseInstruction,
            status.block_condition,
            false,
            1.0,
          );
        const result = await withBreadcrumb("questionAndAnswerSwal", () =>
          Swal.fire({
            title: question,
            // html: html,
            input: choiceQuestionBool ? "radio" : "textarea",
            inputOptions: inputOptions,
            inputAttributes: {
              autocapitalize: "off",
            },
            showCancelButton: false,
            showDenyButton: false,
            showConfirmButton: true,
            allowEnterKey: false,
            allowOutsideClick: false,
            allowEscapeKey: false,
            stopKeydownPropagation: false,
            // Match image+QA (threshold.js ~8798, showImage.js:289): no Swal
            // backdrop, so the normal CANVAS stims (trialCounter, targetSpecs,
            // conditionName) remain visible during the question. This makes pure
            // Q&A render the counter exactly like image+QA — single mechanism,
            // no parallel rendering. (The previous author disabled this pending
            // a cleanup of leftover drawn stims; see notes in
            // DONE-showCounterBool-questionAndAnswer-wrong-total.md.)
            backdrop: false,
            customClass: {
              confirmButton: `threshold-button${
                choiceQuestionBool ? " hidden-button" : ""
              }`,
              container: [
                isFontLTR(fontDirection) ? "" : "right-to-left",
                horizontalAnswersBool ? "qa-answers-horizontal" : "",
              ]
                .filter(Boolean)
                .join(" "),
              title: isFontLTR(fontDirection) ? "" : "right-to-left",
            },
            // showClass: {
            //   popup: "swal2-show",
            //   backdrop: "swal2-backdrop-show",
            //   icon: "swal2-icon-show",
            // },
            // hideClass: {
            //   popup: "swal2-hide",
            //   backdrop: "swal2-backdrop-hide",
            //   icon: "swal2-icon-hide",
            // },
            showClass: {
              popup: "fade-in",
              backdrop: "swal2-backdrop-hide",
              icon: "swal2-icon-show",
            },
            hideClass: {
              popup: "",
              backdrop: "swal2-backdrop-hide",
              icon: "swal2-icon-hide",
            },
            didOpen: () => {
              if (choiceQuestionBool) {
                const _ = setInterval(() => {
                  // FUTURE handle skip block more elegently?
                  // Check for block skip request during questionAnswer
                  if (skipTrialOrBlock.skipBlock) {
                    clearInterval(_);
                    Swal.close();
                    return;
                  }

                  const radioInputs =
                    document.querySelectorAll(".swal2-radio input");

                  for (const e of radioInputs) {
                    if (e.checked) {
                      clearInterval(_);
                      document
                        .getElementsByClassName("swal2-confirm")[0]
                        .click();
                    }
                  }
                }, 200);
              } else {
                // FUTURE handle skip block more elegently?
                // For text input questions, also check for block skip
                const blockSkipChecker = setInterval(() => {
                  if (toShowCursor()) {
                    clearInterval(blockSkipChecker);
                    Swal.close();
                    return;
                  }
                }, 200);
              }
              const questionAndAnswers = document.querySelector(".swal2-title");
              if (questionAndAnswers) {
                questionAndAnswers.style.fontFamily = instructionFont.current;
                questionAndAnswers.style.font = instructionFont.current;
              }
              // Only push the text color inline; the popup background stays
              // white via popup.css (any `background-color` here becomes inline
              // `!important` and would force the modal gray).
              styleNodeAndChildrenRecursively(
                document.querySelector(".swal2-popup"),
                {
                  color: colorRGBASnippetToRGBA(
                    paramReader.read(
                      "instructionFontColorRGBA",
                      status.block_condition,
                    ),
                  ),
                },
              );
            },
            // preConfirm: (value) => {
            //   if (choiceQuestionBool && !value) {
            //     Swal.showValidationMessage("You must select an answer.");
            //     return false;
            //   }
            // },
          }),
        );

        logger("questionAndAnswer RESULT", result);

        // The response instruction only accompanies the question modal.
        if (responseInstruction) instructions.setAutoDraw(false);

        if (result) {
          const answer = result.value ?? "";
          // columnName = nickname & "-" & conditionName
          const columnName = getQuestionAndAnswerColumnName(
            questionAndAnswerShortcut || question,
            paramReader.read("conditionName", status.block_condition),
          );
          psychoJS.experiment.addData(columnName, answer);
          // psychoJS.experiment.addData(
          //   `${questionAndAnswerShortcut || question}CorrectAnswer`,
          //   correctAnswer
          // );
          psychoJS.experiment.addData(
            "questionAndAnswerNickname",
            questionAndAnswerShortcut,
          );
          psychoJS.experiment.addData("questionAndAnswerQuestion", question);
          psychoJS.experiment.addData(
            "questionAndAnswerCorrectAnswer",
            correctAnswer,
          );
          psychoJS.experiment.addData("questionAndAnswerResponse", answer);
          // Record the value of the chosen answer (new questionAnswer
          // format): columnName.value. Free-form questions have no value
          // map, so no .value column is written.
          const answerValue = getAnswerValue(
            `standard|${status.trial - 1}`,
            answer,
          );
          if (answerValue !== undefined) {
            psychoJS.experiment.addData(columnName + ".value", answerValue);
          }
          if (
            answer === correctAnswer &&
            paramReader.read(
              "responsePositiveFeedbackBool",
              status.block_condition,
            )
          ) {
            correctSynth.play();
          }
        }
        if (showConditionNameConfig.showTargetSpecs)
          targetSpecs.setAutoDraw(false);
        if (showConditionNameConfig.show) conditionName.setAutoDraw(false);
        //progress bar updates only when blocks complete

        // continueRoutine = true;
        // return Scheduler.Event.NEXT;
      } else {
        if (showConditionNameConfig.showTargetSpecs)
          targetSpecs.setAutoDraw(false);
        if (showConditionNameConfig.show) conditionName.setAutoDraw(false);

        // ! ending trial routine
        // Non-finite level = stimulus generation failed silently (NaN
        // propagation; field crashes were Arabic-script triplets). The
        // psychojs QUEST chokepoint already refuses to poison the posterior;
        // here we also refuse the trial: warn, and retry it if allowed so
        // the block's budget isn't consumed by a garbage trial. (Other value
        // sources — sound volume, movie level — are rejected at the same
        // chokepoint, with a console error.)
        if (
          currentLoop instanceof MultiStairHandler &&
          typeof level === "number" &&
          !isFinite(level)
        ) {
          warning(
            `Non-finite stimulus level ${level}; response not given to QUEST, trial retried.`,
          );
          const okToRetryNonFinite = okayToRetryThisTrial(
            status,
            paramReader,
            skipTrialOrBlock,
          );
          if (okToRetryNonFinite) {
            currentLoop.addTrial(status.block_condition);
            psychoJS.experiment.addData("retryingThisTrialBool", true);
          } else {
            incrementTrialsCompleted(status.block_condition, paramReader);
            psychoJS.experiment.addData("retryingThisTrialBool", false);
          }
          currentLoop._nextTrial();
          key_resp.corr = undefined;
          key_resp.stop();
          routineTimer.reset();
          routineClock.reset();
          return Scheduler.Event.NEXT;
        }
        for (const thisComponent of trialComponents) {
          if (typeof thisComponent.setAutoDraw === "function") {
            thisComponent.setAutoDraw(false);
          }
        }
        // An early response removes the letter here, before the scheduled
        // offset can clear its timing bars. A break may start on this trial.
        if (
          targetKind.current === "letter" &&
          letterRespondedEarly &&
          showTimingBarsBool.current
        ) {
          drawTimingBars(true, "target", false);
          drawTimingBars(true, "TargetRequest", false);
        }

        // was no response the correct answer?!
        if (key_resp.keys == []) {
          console.error("[key_resp.keys] No response error.");
        }

        // NOTE Only means what it's called in `reading` mode
        timing.stimulusOnsetToOffset =
          routineClock.getTime() - timing.clickToStimulusOnsetSec;
        if (readingSpeech && targetKind.current === "reading")
          readingSpeech.finish(
            status.block_condition,
            trials.thisRepN,
            readingPageStats.readingPageWords.get(status.block_condition)[
              trials.thisRepN
            ],
            timing.stimulusOnsetToOffset,
          );

        const aCorrectResponseGiven =
          !!key_resp.corr ||
          (Symbol.iterator in Object(key_resp.corr) &&
            key_resp.corr.some((r) => r)) ||
          (targetKind.current === "rsvpReading" &&
            phraseIdentificationResponse.correct.some((r) => r));

        // Determine whether to retry trial based on practicing
        const justPracticingSoRetryTrial =
          // practice requested
          paramReader.read(
            "thresholdPracticeUntilCorrectBool",
            status.block_condition,
          ) &&
          // not finished practice yet, ie haven't had any correct yet
          !thresholdParacticeUntilCorrect.doneWithPractice.get(
            status.block_condition,
          );
        const doneWithPracticeSoResetQuest =
          justPracticingSoRetryTrial &&
          // this response was correct;
          aCorrectResponseGiven;
        if (doneWithPracticeSoResetQuest)
          thresholdParacticeUntilCorrect.doneWithPractice.set(
            status.block_condition,
            true,
          );
        const okToRetryThisTrial = okayToRetryThisTrial(
          status,
          paramReader,
          skipTrialOrBlock,
        );
        status.retryThisTrialBool =
          (justPracticingSoRetryTrial || status.retryThisTrialBool) &&
          okToRetryThisTrial;

        // store data for psychoJS.experiment (ExperimentHandler)
        // update the trial handler
        switchKind(targetKind.current, {
          vocoderPhrase: () => {
            addTrialStaircaseSummariesToDataForSound(currentLoop, psychoJS);
            //report values to quest
            if (
              currentLoop instanceof MultiStairHandler &&
              currentLoop.nRemaining !== 0
            ) {
              // A context loss inside the trial's stimulus window
              // invalidates it.
              const isTrialGood = !rendererLostDuringTrial();
              const isConditionNowFinished = isConditionFinished(
                status.block_condition,
                paramReader,
                status,
                isTrialGood,
              );
              const trialKind =
                (isTrialGood ? "good" : "bad") +
                (justPracticingSoRetryTrial ? "practice" : "trial");
              psychoJS.experiment.addData("trialKind", trialKind);
              currentLoop.addResponse(
                key_resp.corr,
                ProposedVolumeLevelFromQuest.adjusted / 20,
                isTrialGood,
                doneWithPracticeSoResetQuest,
                status.retryThisTrialBool,
                isConditionNowFinished,
              );
            }
          },
          image: () => {
            //temp
            if (currentLoop instanceof MultiStairHandler) {
              currentLoop._nextTrial();
            }
            incrementTrialCompletedThisBlock(status.block_condition);
            if (
              targetTask.current === "adjust" &&
              imageConfig.currentImageFullFileName
            ) {
              psychoJS.experiment.addData(
                "targetImageFileName",
                imageConfig.currentImageFullFileName,
              );
            }
          },
          sound: () => {
            addTrialStaircaseSummariesToDataForSound(currentLoop, psychoJS);
            //report values to quest
            if (
              currentLoop instanceof MultiStairHandler &&
              currentLoop.nRemaining !== 0
            ) {
              // A context loss inside the trial's stimulus window
              // invalidates it.
              const isTrialGood = !rendererLostDuringTrial();
              const isConditionNowFinished = isConditionFinished(
                status.block_condition,
                paramReader,
                status,
                isTrialGood,
              );
              const trialKind =
                (isTrialGood ? "good" : "bad") +
                (justPracticingSoRetryTrial ? "practice" : "trial");
              psychoJS.experiment.addData("trialKind", trialKind);

              currentLoop.addResponse(
                key_resp.corr,
                ProposedVolumeLevelFromQuest.adjusted / 20,
                isTrialGood,
                doneWithPracticeSoResetQuest,
                status.retryThisTrialBool,
                isConditionNowFinished,
              );
            }
          },
          reading: () => {
            addReadingStatsToOutput(
              trials.thisRepN,
              psychoJS,
              status.block_condition,
            );
          },
          letter: () => {
            // Capture the responding staircase BEFORE addResponse advances
            // MultiStairHandler._currentStaircase to the next condition.
            const stairThatResponds =
              currentLoop instanceof MultiStairHandler
                ? currentLoop._currentStaircase
                : null;
            _letter_trialRoutineEnd(
              target,
              currentLoop,
              false,
              key_resp.corr,
              level,
              letterRespondedEarly,
              doneWithPracticeSoResetQuest,
              justPracticingSoRetryTrial,
            );
            if (simulateActive && stairThatResponds)
              recordLoopTrailRow(
                stairThatResponds,
                currentLoop,
                status.block_condition,
              );
            if (paramReader.read("_trackGazeExternallyBool")[0])
              recordStimulusPositionsForEyetracking(target, "trialRoutineEnd");
          },
          repeatedLetters: () => {
            const numberOfResponses = repeatedLettersResponse.current.length;
            for (let i = 0; i < numberOfResponses; i++) {
              const thisResponse = repeatedLettersResponse.current.shift();
              const thisResponseTime = repeatedLettersResponse.rt.shift();
              psychoJS.experiment.addData(
                `repatedLetters-${i}-RESPONSE`,
                thisResponse,
              );
              psychoJS.experiment.addData(
                `repeatedLetters-${i}-RESPONSE${thisResponse}-TimeOfResponse`,
                thisResponseTime,
              );
            }
            _letter_trialRoutineEnd(
              repeatedLettersConfig.stims[0],
              currentLoop,
              false,
              repeatedLettersResponse.correct,
              level,
              letterRespondedEarly,
            );
            repeatedLettersResponse.current = [];
            repeatedLettersResponse.correct = [];
            repeatedLettersResponse.rt = [];
          },
          rsvpReading: () => {
            _rsvpReading_trialRoutineEnd(
              currentLoop,
              level,
              doneWithPracticeSoResetQuest,
              paramReader,
            );
          },
          movie: () => {
            addTrialStaircaseSummariesToData(currentLoop, psychoJS);
            if (
              currentLoop instanceof MultiStairHandler &&
              currentLoop.nRemaining !== 0
            ) {
              // A context loss inside the trial's stimulus window
              // invalidates it.
              const isTrialGood = !rendererLostDuringTrial();
              const isConditionNowFinished = isConditionFinished(
                status.block_condition,
                paramReader,
                status,
                isTrialGood,
              );

              const trialKind =
                (isTrialGood ? "good" : "bad") +
                (justPracticingSoRetryTrial ? "practice" : "trial");
              psychoJS.experiment.addData("trialKind", trialKind);

              currentLoop.addResponse(
                key_resp.corr,
                // intensity
                //Math.log10(targetContrast)
                actualStimulusLevel,
                isTrialGood,
                doneWithPracticeSoResetQuest,
                status.retryThisTrialBool,
                isConditionNowFinished,
              );
              // }
            }
          },
          vernier: () => {
            addTrialStaircaseSummariesToData(currentLoop, psychoJS);
            if (
              currentLoop instanceof MultiStairHandler &&
              currentLoop.nRemaining !== 0
            ) {
              // A context loss inside the trial's stimulus window
              // invalidates it.
              const isTrialGood = !rendererLostDuringTrial();
              const isConditionNowFinished = isConditionFinished(
                status.block_condition,
                paramReader,
                status,
                isTrialGood,
              );
              const trialKind =
                (isTrialGood ? "good" : "bad") +
                (justPracticingSoRetryTrial ? "practice" : "trial");
              psychoJS.experiment.addData("trialKind", trialKind);

              currentLoop.addResponse(
                key_resp.corr,
                level,
                isTrialGood,
                doneWithPracticeSoResetQuest,
                status.retryThisTrialBool,
                isConditionNowFinished,
              );
            }
          },
          [ADJUST_TO_EQUILUMINANCE]: () => {
            // An adjustment is neither right nor wrong, so practicing until
            // correct (thresholdPracticeUntilCorrectBool) does not apply.
            status.retryThisTrialBool = false;
            adjustmentOfKind(targetKind.current).saveTrial(psychoJS.experiment);
            // How long the participant took to adjust.
            psychoJS.experiment.addData(
              "trialRoutineDurationFromBeginSec",
              trialClock.getTime(),
            );
          },
          [ADJUST_TO_UNIQUE_HUE]: ADJUST_TO_EQUILUMINANCE,
        });

        psychoJS.experiment.addData(
          "key_resp.keys",
          _key_resp_allKeys.current.map((k) => k.name).toString(),
        );
        psychoJS.experiment.addData("key_resp.corr", key_resp.corr);
        psychoJS.experiment.addData("correctAns", correctAns.current);
        if (targetKind.current === "letter") {
          const times = letterResponseTimes(_key_resp_allKeys.current);
          if (times !== undefined)
            psychoJS.experiment.addData("key_resp.rt", times);
        } else if (key_resp.keys.length) {
          psychoJS.experiment.addData("key_resp.rt", key_resp.rt.toString());
        }
        if (key_resp.keys.length) {
          // ie time from the end to `trialRoutineBegin` to the start of `trialRoutineEnd`
          psychoJS.experiment.addData(
            "trialRoutineDurationFromBeginSec",
            trialClock.getTime(),
          );
          // ie time from the end of the previous trial to the end of this trial
          psychoJS.experiment.addData(
            "trialRoutineDurationFromPreviousEndSec",
            routineClock.getTime(),
          );
        }
      }

      key_resp.stop();
      // the Routine "trial" was not non-slip safe, so reset the non-slip timer
      routineTimer.reset();
      routineClock.reset();

      // Increase takeABreakCredit
      currentBlockCreditForTrialBreak += paramReader.read(
        "takeABreakTrialCredit",
        status.block_condition,
      );
      //progress bar updates only when blocks complete
      // Toggle takeABreak credit progressBar
      if (paramReader.read("showTakeABreakCreditBool", status.block_condition))
        showTrialBreakProgressBar(currentBlockCreditForTrialBreak);
      else hideTrialBreakProgressBar();

      // Check if trialBreak should be triggered
      if (
        !["questionAnswer", "questionAndAnswer"].includes(targetTask.current) &&
        currentBlockCreditForTrialBreak >= 1
      ) {
        currentBlockCreditForTrialBreak -= 1;

        renderEarlyLetterOffsetBeforePopup();
        const result = await participantUI.showBreak({
          title: readi18nPhrases("T_takeABreakPopup", rc.language.value),
          subText: instructionsText.trialBreak(
            rc.language.value,
            responseType.current,
          ),
          minimumDurationMs:
            paramReader.read(
              "takeABreakMinimumDurationSec",
              status.block_condition,
            ) * 1000,
          responseType: responseType.current,
          keypad: keypad.handler,
          language: rc.language.value,
        });
        if (status.terminated || result.kind === "terminated")
          return Scheduler.Event.QUIT;
        if (result.kind === "failed") throw result.error;
        // Proceed and restart both return before the trial counter and retry
        // writes. For a restart the scheduler drains the abandoned block.
        return Scheduler.Event.NEXT;
      }

      // if trialBreak is ongoing
      else if (totalTrialsThisBlock.current === status.trial)
        hideTrialBreakProgressBar();

      if (!status.retryThisTrialBool) {
        incrementTrialsCompleted(status.block_condition, paramReader);
      }
      psychoJS.experiment.addData(
        "retryingThisTrialBool",
        status.retryThisTrialBool,
      );
      status.retryThisTrialBool = false;
      fontSize.current = "Reset at end of trial.";

      return Scheduler.Event.NEXT;
    };
  }

  // Reset block-scoped state so a recalibration-restarted block starts fresh.
  function resetBlockStateForRestart(blockConditions) {
    resetBlockScopedStatus();
    // The rerun re-serves the same trial numbers; a skip consumed before the
    // restart must not fire again.
    skipTrialOrBlock.skipTrial = false;
    thresholdParacticeUntilCorrect.doneWithPractice.clear();
    if (imageAdjustState.active) stopImageAdjust();
    resetImageUsageForRestart(blockConditions);
  }

  // Re-schedule a fresh copy of the current block when a mid-experiment
  // recalibration requested a restart. Returns true if it did (so callers
  // can suppress scheduler.stop()). Shared by endLoopIteration (trial blocks)
  // and the showImage branch boundary (display-only blocks, which have no
  // endLoopIteration of their own). Deliberately does NOT call nextEntry —
  // adding it here would change showImage data output; showImage blocks keep
  // their existing data shape because no row is pushed by this seam.
  function performRestartIfNeeded(scheduler) {
    if (
      scheduler === blocksLoopScheduler &&
      skipTrialOrBlock.restartBlock &&
      skipTrialOrBlock.blockId === status.block &&
      currentBlockSnapshot
    ) {
      skipTrialOrBlock.restartBlock = false;
      warning(
        `Block ${status.block} restarted after mid-experiment recalibration: any earlier rows for this block were collected at the previous viewing distance.`,
      );
      // Undo the abandoned block's nthBlock increment; filterRoutineBegin
      // re-increments it, so the restart stays a REDO of the same block.
      status.nthBlock -= 1;
      resetBlockStateForRestart(
        paramReader.block_conditions.filter(
          (bc) => Number(bc.split("_")[0]) === status.block,
        ),
      );
      const { tasks, argSets } = scheduleOneBlock(
        blocksLoopScheduler,
        // The block's own attributes (its snapshot, stashed at block start).
        currentBlockSnapshot.getCurrentTrial(),
        currentBlockSnapshot,
      );
      // unshift in reverse so the block's tasks land in order at the front.
      for (let i = tasks.length - 1; i >= 0; i--)
        blocksLoopScheduler.unshift(tasks[i], ...argSets[i]);
      return true;
    }
    return false;
  }

  function endLoopIteration(scheduler, snapshot) {
    // ------Prepare for next entry------
    return async function () {
      // Breadcrumb: the routine the participant was in when this row flushed,
      // captured before setCurrentFn overwrites it with the flusher's name.
      psychoJS.experiment.addData(
        "currentFunction",
        status.currentFunction ?? "",
      );
      setCurrentFn("endLoopIteration");
      const restarting = performRestartIfNeeded(scheduler);
      if (toShowCursor()) {
        showCursor();
        if (
          !restarting &&
          typeof snapshot !== "undefined" &&
          snapshot.finished
        ) {
          scheduler.stop();
        }
        psychoJS.experiment.nextEntry(snapshot);
        return Scheduler.Event.NEXT;
      }

      if (typeof snapshot !== "undefined") {
        // ------Check if user ended loop early------
        if (snapshot.finished) {
          // Check for and save orphaned data
          if (psychoJS.experiment.isEntryEmpty()) {
            psychoJS.experiment.nextEntry(snapshot);
          }
          if (!restarting) scheduler.stop();
        } else {
          const thisTrial = snapshot.getCurrentTrial();
          if (
            typeof thisTrial === "undefined" ||
            !("isTrials" in thisTrial) ||
            thisTrial.isTrials
          ) {
            psychoJS.experiment.nextEntry(snapshot);
          }
        }
        return Scheduler.Event.NEXT;
      }
    };
  }

  function importConditions(currentLoopSnapshot, snapshotType) {
    return async function () {
      setCurrentFn("importConditions");
      if (snapshotType === "trial") {
        // ! update trial counter
        // dangerous
        status.trial = currentLoopSnapshot.thisN;
        setActiveTrial(status.trial);

        // Progress bar updates only when blocks complete, not on individual trials

        const parametersToExcludeFromData = [
          "_calibrateDistanceCheckCm",
          "_calibrateDistanceCheckLengthCm",
        ];
        const currentTrial = currentLoopSnapshot.getCurrentTrial();
        const BC =
          currentTrial?.["trials.label"] ??
          currentTrial?.["label"] ??
          undefined;
        const conditionName = BC
          ? paramReader.read("conditionName", BC)
          : undefined;
        const condition = BC ? BC.split("_")[1] : undefined;
        console.log(
          `%c====== blk ${status.block}, trl ${status.trial}, cnd ${condition}, ${conditionName}, ${psychoJS.config.experiment.name} ======`,
          "background: purple; color: white; padding: 1rem",
        );

        // Undraw lingering components
        if (trialComponents && trialComponents.length)
          trialComponents.forEach((s) => {
            if (s && s.setAutoDraw) s.setAutoDraw(false);
          });
        trialComponents = [];

        try {
          instructions.setAutoDraw(false);
          instructions2.setAutoDraw(false);
        } catch (e) {}

        if (currentTrial === undefined) {
          warning(
            "PsychoJS call currentLoopSNapshot.getCurrentTrial failed, currentTrial is undefined",
          );
          return Scheduler.Event.NEXT;
        }
        // Format of currentTrial is different for "reading" vs "rsvpReading", "letter", etc
        status.block_condition = BC;
        incrementTrialsAttempted(BC);
        addConditionToData(
          paramReader,
          BC,
          psychoJS.experiment,
          parametersToExcludeFromData,
        );
        // Update sampling rate for cursor tracking, as it can vary by condition
        updateTrackCursorHz(paramReader);
        setFontGlobalState(status.block_condition, paramReader);
        // fontColorRGBA can be the name of a color (colorVariables.ts).
        // Report the color it stands for in this trial. A name with no
        // color yet has nothing to show, so the trial is skipped.
        const fontColor = fontColorOf(paramReader, status.block_condition);
        if (fontColor.byName && fontColor.colorRGBA === undefined) {
          warning(
            `fontColorRGBA: skipped the trial because no color has been saved under the name "${fontColor.name}".`,
          );
          skipTrial();
        } else if (fontColor.byName) {
          psychoJS.experiment.addData(
            "actualFontColorRGBA",
            fontColor.colorRGBA,
          );
        }
        psychoJS.fontRenderMaxPx = paramReader.read(
          "fontRenderMaxPx",
          status.block_condition,
        );
      } else if (snapshotType === "block") {
        status.block_condition = undefined;
        // Reset skipBlock / restartBlock at each block start (restartBlock is
        // normally cleared in endLoopIteration, but clear here too so a stale
        // flag can't survive into a later block).
        skipTrialOrBlock.skipBlock = false;
        skipTrialOrBlock.restartBlock = false;
        // A consumed trial skip is matched by (trial, block) number, so it
        // must not survive into a re-run of those numbers.
        skipTrialOrBlock.skipTrial = false;
        // Stash THIS block's snapshot at block start so a mid-block
        // recalibration restart re-schedules the right block.
        currentBlockSnapshot = currentLoopSnapshot;
      } else if (snapshotType !== "trial" && snapshotType !== "block") {
        console.log(
          "%c====== Unknown Snapshot ======",
          "background: red; color: white; padding: 1rem",
        );
      }
      // }

      // Begin tracking the cursor, if _saveCursorPositionBool
      trackCursor(paramReader);

      logger(`this ${snapshotType}`, currentLoopSnapshot.getCurrentTrial());
      psychoJS.importAttributes(currentLoopSnapshot.getCurrentTrial());

      if (responseSkipBlockForWhomRemover) responseSkipBlockForWhomRemover();
      responseSkipBlockForWhomRemover = handleResponseSkipBlockForWhom();

      return Scheduler.Event.NEXT;
    };
  }
};
