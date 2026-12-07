/**
 * adjustToEquiluminanceTrial — what the participant sees and does in an
 * adjustToEquiluminance trial. The method and the arithmetic are in
 * adjustToEquiluminance.ts.
 *
 * THE PATCH is a disk, targetSizeDeg in diameter (default 2 deg), centered
 * at the target eccentricity (default: at fixation, the screen center). It
 * is drawn as text — one full-block character █, in Arial, clipped to a
 * circle — because text is the one stimulus whose color goes through the
 * float color pipeline (psychojs ColorPipeline.js). The patch therefore
 * shows exactly the color that the same numbers give text in a later
 * condition. A single large glyph is solid; an array of small ones leaves
 * hairlines where the glyphs meet.
 *
 * THE FLICKER alternates the patch with nothing. The screen behind the
 * patch already has the condition's screenColorRGBA, so hiding the patch
 * shows that color, with no edge between patch and screen. Each color lasts
 * a whole number of frames (framesPerColorOf), counted in frames of the
 * experiment's own animation loop.
 *
 * THE SLIDER sets a, in proportion to its position, from 0 at the left to
 * aMax at the right. It has no ticks or numbers and starts each trial at a
 * random position. The participant drags it, or presses ◀ ▶, and presses
 * Space when the flicker is weakest. As in targetTask=adjust, ▶
 * multiplies the setting by thresholdParameterScaleUp (with Shift, by
 * thresholdParameterScaleUpMore) and ◀ divides by it, so the keys give the
 * same proportional step anywhere on the slider. The slider is gray so
 * that it adds no color to the screen.
 *
 * A TRIAL begins with a moment of plain screen. It separates the trial from
 * the one before, it is when the frame rate is measured, and a press of
 * Space during it does not count: it is left over from the trial before.
 * Then the flicker runs until Space.
 */
import "./css/adjustToEquiluminance.css";
import * as visual from "../psychojs/src/visual/index.js";
import * as util from "../psychojs/src/util/index.js";
import { psychoJS } from "./globalPsychoJS.js";
import { status, targetEccentricityDeg } from "./global.js";
import { XYPxOfDeg } from "./multiple-displays/utils.ts";
import { random } from "./rng";
import { showCursor } from "./utils.js";
import { warning } from "./errorHandling.js";
import { skipTrial } from "./skipTrialOrBlock.js";
import { isRecalibrationActive } from "./recalibration";
import { fullscreenPauseIsActive } from "./fullscreenPause.js";
import { onStudyTermination } from "./interaction/termination";
import { readi18nPhrases } from "./readPhrases.js";
import { fontColorOf } from "./colorVariables.ts";
import {
  actualFlickerHz,
  frameRateHzOfIntervals,
  framesPerColorOf,
  maxScaleOfColorRGBA,
  readFlickerHz,
  recordEquiluminanceSetting,
  scaledColorRGBA,
  showsTestColor,
  summarizeEquiluminanceBlock,
} from "./adjustToEquiluminance.ts";

const BLOCK_CHARACTER = "\u2588";
const PATCH_FONT = "Arial, Helvetica, sans-serif";
// How far the ink of Arial's block character reaches from the center of its
// box, as a fraction of the font size. Used only if it cannot be measured.
const ARIAL_BLOCK_REACH = 0.35;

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
// ▶ treats a lower slider position as this one, so that it can leave zero.
const LOWEST_POSITION_TO_SCALE = 0.001;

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

const colorOf = ([r, g, b]) =>
  new util.Color(`rgb(${r * 255},${g * 255},${b * 255})`);

/**
 * How far the ink of the block character reaches from the center of its
 * box, in every direction, as a fraction of the font size. The text is
 * drawn on a canvas as wide as the character's advance and as tall as its
 * ink, so ink beyond the advance is cut off.
 */
const blockReachPerFontSize = () => {
  const referencePx = 200;
  try {
    const context = document.createElement("canvas").getContext("2d");
    context.font = `${referencePx}px ${PATCH_FONT}`;
    const m = context.measureText(BLOCK_CHARACTER);
    const inkLeft = Math.max(0, -m.actualBoundingBoxLeft);
    const inkRight = Math.min(m.width, m.actualBoundingBoxRight);
    const reach =
      Math.min(
        m.width / 2 - inkLeft,
        inkRight - m.width / 2,
        (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 2,
      ) / referencePx;
    if (Number.isFinite(reach) && reach > 0) return reach;
  } catch (e) {
    // No canvas to measure with; assume Arial.
  }
  return ARIAL_BLOCK_REACH;
};

/** Center [x, y] and diameter of the patch, in pix. */
const patchGeometryPx = (reader, blockCondition) => {
  const x = Number(targetEccentricityDeg.x) || 0;
  const y = Number(targetEccentricityDeg.y) || 0;
  const radiusDeg = Number(reader.read("targetSizeDeg", blockCondition)) / 2;
  const [center, left, right] = XYPxOfDeg(0, [
    [x, y],
    [x - radiusDeg, y],
    [x + radiusDeg, y],
  ]);
  return { center, diameterPx: Math.abs(right[0] - left[0]) };
};

/**
 * The patch: the block character, big enough to cover the disk with a
 * margin to spare, and the circle that clips it. The circle is drawn in the
 * window's own coordinates, so it stays on the patch if the window resizes.
 */
const makePatch = (center, diameterPx, color) => {
  const { PIXI } = util;
  const mask = new PIXI.Graphics();
  mask.beginFill(0xffffff);
  mask.drawCircle(center[0], center[1], diameterPx / 2);
  mask.endFill();
  psychoJS.window._rootContainer.addChild(mask);

  const marginPx = Math.max(2, 0.05 * diameterPx);
  const stim = new visual.TextStim({
    win: psychoJS.window,
    name: "adjustToEquiluminancePatch",
    text: BLOCK_CHARACTER,
    font: PATCH_FONT,
    units: "pix",
    pos: center,
    height: Math.ceil((diameterPx / 2 + marginPx) / blockReachPerFontSize()),
    wrapWidth: Infinity,
    color,
    // The text's canvas is as tall as the ink of this string.
    characterSet: BLOCK_CHARACTER,
    clipMask: mask,
    autoLog: false,
  });
  stim.setAutoDraw(true);
  return { stim, mask };
};

/**
 * Show or hide the patch for the coming frame. Done on the patch's pixi
 * object: it costs nothing, and the stim stays in the window's draw list.
 */
const setPatchVisible = (visible) => {
  if (trial.stim._pixi) trial.stim._pixi.visible = visible;
};

/** Move the slider to `position` (0…1) and give the patch that color. */
const setSliderPosition = (position) => {
  trial.position = Math.min(1, Math.max(0, position));
  trial.a = trial.position * trial.aMax;
  if (Number(trial.slider.value) !== trial.position)
    trial.slider.value = String(trial.position);
  trial.stim.setColor(colorOf(scaledColorRGBA(trial.fontColorRGBA, trial.a)));
};

/** The slider, at `position` (0…1). Styled by css/adjustToEquiluminance.css. */
const makeSlider = (position) => {
  const holder = document.createElement("div");
  holder.id = "adjust-to-equiluminance-slider";
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "1";
  slider.step = "any";
  slider.value = String(position);
  // Left is always the low end, whatever the language's direction.
  slider.dir = "ltr";
  slider.addEventListener("input", () =>
    setSliderPosition(Number(slider.value)),
  );
  holder.appendChild(slider);
  document.body.appendChild(holder);
  return { holder, slider };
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
  const scale = event.shiftKey ? trial.scaleUpMore : trial.scaleUp;
  setSliderPosition(
    up
      ? Math.max(trial.position, LOWEST_POSITION_TO_SCALE) * scale
      : trial.position / scale,
  );
};

/** The condition's value if it is a factor greater than 1, or else `fallback`. */
const scaleOf = (value, fallback) => {
  const scale = Number(value);
  return Number.isFinite(scale) && scale > 1 ? scale : fallback;
};

/**
 * Start a trial of this condition: make the patch and the slider, at a
 * random setting. Call once the screen has the condition's screenColorRGBA.
 * If the condition's font color cannot be scaled, the trial is skipped,
 * with a warning.
 */
export const beginAdjustToEquiluminanceTrial = (reader, blockCondition) => {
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
      center,
      diameterPx,
      colorOf(scaledColorRGBA(fontColorRGBA, position * aMax)),
    ),
    ...makeSlider(position),
    stopWatchingTermination: onStudyTermination(endAdjustToEquiluminanceTrial),
  };
  setPatchVisible(false);
  window.addEventListener("keydown", onKeyDown);
  // The slider needs the pointer, which a trial otherwise hides.
  showCursor();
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
    setPatchVisible(false);
    trial.ending = true;
    return false;
  }
  setPatchVisible(showsTestColor(trial.frame, trial.framesPerColor));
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
 * Remove the patch and the slider, however the trial ended. If the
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
  ended.stim.release();
  // Released, the patch no longer hides its mask, so the mask must go too.
  ended.mask.parent?.removeChild(ended.mask);
  ended.mask.destroy();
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
