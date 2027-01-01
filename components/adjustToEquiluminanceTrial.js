/**
 * adjustToEquiluminanceTrial — what the participant sees and does in an
 * adjustToEquiluminance trial. The method and the arithmetic are in
 * adjustToEquiluminance.ts.
 *
 * THE PATCH is the disk of adjustmentStimulus.js, which also makes the
 * controls.
 *
 * THE FLICKER alternates the patch with nothing. The screen behind the
 * patch already has the condition's screenColorRGBA, so hiding the patch
 * shows that color, with no edge between patch and screen. Each color lasts
 * a whole number of frames (framesPerColorOf), counted in frames of the
 * experiment's own animation loop.
 *
 * THE SETTING is a, in proportion to its position (0…1) in the range from
 * 0 to aMax. It starts each trial at a random position. The participant
 * adjusts it with the controls that the condition's adjustWith lists (see
 * adjustWith.ts), and presses Space when the flicker is weakest.
 *
 * THE SLIDER has 0 at the left and aMax at the right, and no ticks or
 * numbers. The participant drags it. It is gray so that it adds no color to
 * the screen.
 *
 * THE ARROW KEYS. As in targetTask=adjust, ▶ multiplies the setting by
 * thresholdParameterScaleUp (with Shift, by thresholdParameterScaleUpMore)
 * and ◀ divides by it, so the keys give the same proportional step
 * anywhere in the range (positionAfterArrowKey). Without a slider, a
 * message says which of the two keys still moves the setting.
 *
 * A TRIAL begins with a moment of plain screen. It separates the trial from
 * the one before, it is when the frame rate is measured, and a press of
 * Space during it does not count: it is left over from the trial before.
 * Then the flicker runs until Space.
 */
import { psychoJS } from "./globalPsychoJS.js";
import { status } from "./global.js";
import { random } from "./rng";
import { showCursor } from "./utils.js";
import { warning } from "./errorHandling.js";
import { skipTrial } from "./skipTrialOrBlock.js";
import { isRecalibrationActive } from "./recalibration";
import { fullscreenPauseIsActive } from "./fullscreenPause.js";
import { onStudyTermination } from "./interaction/termination";
import { readi18nPhrases } from "./readPhrases.js";
import { fontColorOf } from "./colorVariables.ts";
import { arrowKeysThatMove } from "./adjustWith.ts";
import {
  colorOf,
  makeControls,
  makePatch,
  patchGeometryPx,
  removePatch,
  setPatchVisible,
  showPosition,
} from "./adjustmentStimulus.js";
import {
  LOWEST_KEY_POSITION,
  actualFlickerHz,
  frameRateHzOfIntervals,
  framesPerColorOf,
  maxScaleOfColorRGBA,
  positionAfterArrowKey,
  readFlickerHz,
  recordEquiluminanceSetting,
  scaledColorRGBA,
  showsTestColor,
  summarizeEquiluminanceBlock,
} from "./adjustToEquiluminance.ts";

// How long the plain screen that begins a trial lasts.
const PLAIN_SCREEN_MS = 250;
// Used only if the frame rate could not be measured.
const USUAL_FRAME_RATE_HZ = 60;
// A gap this long between frames is a pause (e.g. the fullscreen overlay),
// not part of the flicker.
const PAUSE_MS = 250;

// As in targetTask=adjust, ▶ multiplies the setting by the condition's
// thresholdParameterScaleUp (with Shift, thresholdParameterScaleUpMore), and
// ◀ divides by it. These are used if the condition's value is not a factor
// greater than 1.
const SCALE_UP = 1.05;
const SCALE_UP_MORE = 1.2;

/**
 * What to tell the participant, before the block and during each trial.
 * Read directly, as other instructions are, so that the compiler's phrase
 * analysis sees which phrase this task uses.
 */
export const adjustToEquiluminanceInstruction = (language) =>
  readi18nPhrases("EE_adjustSliderToMinimizeFlicker", language);

/** What showTargetSpecsBool shows about a trial of this condition. */
export const adjustToEquiluminanceSpecs = (reader, blockCondition) => ({
  adjustToEquiluminanceDesiredHz: readFlickerHz(reader, blockCondition),
  fontColorRGBA: fontColorOf(reader, blockCondition).colorRGBA,
  screenColorRGBA: reader.read("screenColorRGBA", blockCondition),
  targetSizeDeg: reader.read("targetSizeDeg", blockCondition),
});

/** The trial in progress, if any. */
let trial = null;
/** The result of a trial the participant completed, until it is saved. */
let completed = null;

/**
 * Show where the setting is: on the slider, or by the arrow keys that still
 * move it.
 */
const showSetting = () =>
  showPosition(
    trial,
    trial.position,
    arrowKeysThatMove(trial.position, LOWEST_KEY_POSITION),
  );

/** Move the setting to `position` (0…1) and give the patch that color. */
const setPosition = (position) => {
  trial.position = Math.min(1, Math.max(0, position));
  trial.a = trial.position * trial.aMax;
  showSetting();
  trial.stim.setColor(colorOf(scaledColorRGBA(trial.fontColorRGBA, trial.a)));
};

const onKeyDown = (event) => {
  if (!trial || isRecalibrationActive() || fullscreenPauseIsActive()) return;
  if (event.key === " " || event.code === "Space") {
    event.preventDefault();
    // A held key does not count, nor does a press during the plain screen.
    if (!event.repeat && performance.now() - trial.startedMs >= PLAIN_SCREEN_MS)
      trial.spacePressed = true;
    return;
  }
  const up = event.key === "ArrowRight";
  if (!up && event.key !== "ArrowLeft") return;
  // With Ctrl or Command, an arrow key is a shortcut (e.g. skip the block).
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  // The slider itself must not also act on the key.
  event.preventDefault();
  // The condition may leave the arrow keys out (adjustWith).
  if (!trial.arrowKeys) return;
  const scale = event.shiftKey ? trial.scaleUpMore : trial.scaleUp;
  setPosition(positionAfterArrowKey(trial.position, up, scale));
};

/** The condition's value if it is a factor greater than 1, or else `fallback`. */
const scaleOf = (value, fallback) => {
  const scale = Number(value);
  return Number.isFinite(scale) && scale > 1 ? scale : fallback;
};

/**
 * Start a trial of this condition: make the patch and the controls, at a
 * random setting. Call once the screen has the condition's screenColorRGBA.
 * If the condition's font color cannot be scaled, the trial is skipped,
 * with a warning. `language` is that of the participant.
 */
export const beginAdjustToEquiluminanceTrial = (
  reader,
  blockCondition,
  language,
) => {
  endAdjustToEquiluminanceTrial();
  completed = null;
  const { name: fontColorName, colorRGBA: fontColorRGBA } = fontColorOf(
    reader,
    blockCondition,
  );
  const aMax = maxScaleOfColorRGBA(fontColorRGBA);
  if (aMax === undefined) {
    warning(
      `adjustToEquiluminance: skipped the trial because fontColorRGBA "${fontColorRGBA}" is black or not a color, so it has no intensity to adjust.`,
    );
    skipTrial();
    return;
  }
  const position = random("adjustToEquiluminance");
  const { center, diameterPx } = patchGeometryPx(reader, blockCondition);
  trial = {
    block: status.block,
    blockCondition,
    fontColorName,
    fontColorRGBA,
    requestedHz: readFlickerHz(reader, blockCondition),
    scaleUp: scaleOf(
      reader.read("thresholdParameterScaleUp", blockCondition),
      SCALE_UP,
    ),
    scaleUpMore: scaleOf(
      reader.read("thresholdParameterScaleUpMore", blockCondition),
      SCALE_UP_MORE,
    ),
    aMax,
    aStart: position * aMax,
    a: position * aMax,
    position,
    startedMs: performance.now(),
    frameIntervalsMs: [],
    flickering: false,
    frame: 0,
    spacePressed: false,
    ending: false,
    lastFrameMs: undefined,
    flickerMs: 0,
    flickerFrames: 0,
    ...makePatch(
      "adjustToEquiluminancePatch",
      center,
      diameterPx,
      colorOf(scaledColorRGBA(fontColorRGBA, position * aMax)),
    ),
    ...makeControls(reader, blockCondition, language, position, setPosition),
    stopWatchingTermination: onStudyTermination(endAdjustToEquiluminanceTrial),
  };
  showSetting();
  setPatchVisible(trial, false);
  window.addEventListener("keydown", onKeyDown);
  // A slider needs the pointer, which a trial otherwise hides.
  if (trial.slider) showCursor();
};

/**
 * The plain screen that begins the trial. Returns true once it is over, and
 * the flicker's frame count has been set from the measured frame rate.
 */
const plainScreenIsOver = (nowMs) => {
  trial.frameIntervalsMs.push(1000 / psychoJS.window.getActualFrameRate());
  if (nowMs - trial.startedMs < PLAIN_SCREEN_MS) return false;
  trial.frameRateHz =
    frameRateHzOfIntervals(trial.frameIntervalsMs) ?? USUAL_FRAME_RATE_HZ;
  trial.framesPerColor = framesPerColorOf(trial.frameRateHz, trial.requestedHz);
  trial.flickering = true;
  return true;
};

/**
 * Prepare the coming frame. Call once per frame of the trial. Returns true
 * when the participant has pressed Space and the patch is off the screen.
 */
export const adjustToEquiluminanceEachFrame = () => {
  if (!trial) return true;
  const nowMs = performance.now();
  if (!trial.flickering && !plainScreenIsOver(nowMs)) return false;
  if (trial.ending) return true;
  if (trial.spacePressed) {
    // Draw one frame without the patch, so that nothing that follows the
    // trial (e.g. a take-a-break popup) appears over a frozen patch.
    setPatchVisible(trial, false);
    trial.ending = true;
    return false;
  }
  setPatchVisible(trial, showsTestColor(trial.frame, trial.framesPerColor));
  if (trial.lastFrameMs !== undefined && nowMs - trial.lastFrameMs < PAUSE_MS) {
    trial.flickerMs += nowMs - trial.lastFrameMs;
    trial.flickerFrames += 1;
  }
  trial.lastFrameMs = nowMs;
  trial.frame += 1;
  return false;
};

/** The press of Space did not count after all: go on flickering. */
export const resumeAdjustToEquiluminance = () => {
  if (!trial) return;
  trial.spacePressed = false;
  trial.ending = false;
  trial.lastFrameMs = undefined;
};

/**
 * Remove the patch and the controls, however the trial ended. If the
 * participant completed the trial, its result is kept for
 * saveAdjustToEquiluminanceTrial. Does nothing if no trial is in progress.
 */
export const endAdjustToEquiluminanceTrial = () => {
  if (!trial) return;
  const ended = trial;
  trial = null;
  window.removeEventListener("keydown", onKeyDown);
  ended.stopWatchingTermination();
  ended.holder.remove();
  removePatch(ended);
  if (!ended.ending) return;
  const cycles = ended.flickerFrames / (2 * ended.framesPerColor);
  completed = {
    block: ended.block,
    blockCondition: ended.blockCondition,
    fontColorName: ended.fontColorName,
    fontColorRGBA: ended.fontColorRGBA,
    a: ended.a,
    aStart: ended.aStart,
    aMax: ended.aMax,
    frameRateHz: ended.frameRateHz,
    framesPerColor: ended.framesPerColor,
    actualHz: actualFlickerHz(ended.frameRateHz, ended.framesPerColor),
    measuredHz: ended.flickerMs > 0 ? cycles / (ended.flickerMs / 1000) : "",
  };
};

/**
 * Save the completed trial in the current row of results, and count its
 * setting toward the block's result. Does nothing for a skipped trial.
 */
export const saveAdjustToEquiluminanceTrial = (experiment) => {
  if (!completed) return;
  const result = completed;
  completed = null;
  recordEquiluminanceSetting({
    block: result.block,
    blockCondition: result.blockCondition,
    fontColorName: result.fontColorName,
    fontColorRGBA: result.fontColorRGBA,
    a: result.a,
  });
  experiment.addData("adjustToEquiluminanceA", result.a);
  experiment.addData("adjustToEquiluminanceAStart", result.aStart);
  experiment.addData("adjustToEquiluminanceAMax", result.aMax);
  experiment.addData("adjustToEquiluminanceFrameRateHz", result.frameRateHz);
  experiment.addData(
    "adjustToEquiluminanceFramesPerColor",
    result.framesPerColor,
  );
  // The rate that the frame count gives, which the Glossary's
  // adjustToEquiluminanceDesiredHz says to report under this name,
  experiment.addData("adjustToEquiluminanceHz", result.actualHz);
  // and the rate that the frames, as timed, in fact gave.
  experiment.addData("adjustToEquiluminanceMeasuredHz", result.measuredHz);
};

/**
 * The block has ended: save one row of results per condition, with the
 * geometric mean of its settings, the equiluminant color that gives, and
 * the name that color was saved under, if its font color has a name.
 */
export const saveAdjustToEquiluminanceBlock = (block, reader, experiment) => {
  for (const summary of summarizeEquiluminanceBlock(block)) {
    experiment.addData("block", block);
    experiment.addData("block_condition", summary.blockCondition);
    experiment.addData(
      "conditionName",
      reader.read("conditionName", summary.blockCondition),
    );
    experiment.addData("adjustToEquiluminanceAGeomean", summary.aGeomean);
    experiment.addData(
      "adjustToEquiluminanceTestColorRGBA",
      summary.testColorRGBA,
    );
    experiment.addData("adjustToEquiluminanceColorName", summary.colorName);
    // No loop: a row closed without one takes on the last trial's condition,
    // which would relabel this row.
    experiment.nextEntry([]);
  }
};
