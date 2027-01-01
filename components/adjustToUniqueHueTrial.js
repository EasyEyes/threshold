/**
 * adjustToUniqueHueTrial — what the participant sees and does in a trial of
 * adjustToUniqueRed, adjustToUniqueYellow, adjustToUniqueGreen or
 * adjustToUniqueBlue. The method and the arithmetic are in
 * adjustToUniqueHue.ts.
 *
 * THE DISK is the patch of adjustmentStimulus.js, which also makes the
 * controls. The disk does not move or flicker: it shows one color,
 * steadily, while the participant adjusts it.
 *
 * THE SETTING is the hue angle of the disk, in proportion to its position
 * (0…1) in the range from the arc's hueMinDeg to its hueMaxDeg. It starts
 * each trial at a random position. The participant adjusts it with the
 * controls that the condition's adjustWith lists (see adjustWith.ts), and
 * presses Space when the disk has the hue that the instructions ask for.
 *
 * THE SLIDER has hueMinDeg at the left and hueMaxDeg at the right. The
 * participant drags it.
 *
 * THE ARROW KEYS ◀ ▶ are for a fine adjustment: each press moves the hue
 * by HUE_STEP_DEG (with Shift, by HUE_STEP_MORE_DEG). Without a slider, a
 * message says which of the two keys still moves the setting.
 *
 * A TRIAL begins with a moment of plain screen. It separates the trial from
 * the one before, whose disk had another color, and a press of Space during
 * it does not count: it is left over from the trial before. Then the disk
 * stays until Space.
 */
import { status } from "./global.js";
import { random } from "./rng";
import { showCursor } from "./utils.js";
import { warning } from "./errorHandling.js";
import { skipTrial } from "./skipTrialOrBlock.js";
import { isRecalibrationActive } from "./recalibration";
import { fullscreenPauseIsActive } from "./fullscreenPause.js";
import { onStudyTermination } from "./interaction/termination";
import { readi18nPhrases } from "./readPhrases.js";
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
  D65_WHITE_XYZ,
  MIN_CHROMA,
  colorAtHue,
  hueArcIsUsable,
  hueArcOf,
  hueAtPosition,
  opaqueColorRGBACell,
  recordUniqueHueSetting,
  summarizeUniqueHueBlock,
  uniqueHueOfTask,
} from "./adjustToUniqueHue.ts";

// How long the plain screen that begins a trial lasts.
const PLAIN_SCREEN_MS = 250;
// How far a press of ◀ or ▶ moves the hue angle, in deg,
const HUE_STEP_DEG = 0.5;
// and how far with Shift.
const HUE_STEP_MORE_DEG = 5;

// The phrase that says which hue to find, by the name of the hue.
const INSTRUCTION_PHRASES = {
  UniqueRed: "EE_UniqueRed",
  UniqueYellow: "EE_UniqueYellow",
  UniqueGreen: "EE_UniqueGreen",
  UniqueBlue: "EE_UniqueBlue",
};

/**
 * What to tell the participant during a trial of this condition: which hue
 * to find, and how to finish. Each phrase is read directly, as other
 * instructions are, so that the compiler's phrase analysis sees which
 * phrases this task uses.
 */
export const adjustToUniqueHueInstruction = (
  reader,
  blockCondition,
  language,
) => {
  const hue = uniqueHueOfTask(reader.read("targetTask", blockCondition));
  if (!hue) return "";
  const which = readi18nPhrases(INSTRUCTION_PHRASES[hue.colorName], language);
  const finish = readi18nPhrases("EE_SatisfiedPressSpace", language);
  return `${which}\n\n${finish}`;
};

/** What showTargetSpecsBool shows about a trial of this condition. */
export const adjustToUniqueHueSpecs = (reader, blockCondition) => {
  const targetTask = reader.read("targetTask", blockCondition);
  const screenColorRGBA = reader.read("screenColorRGBA", blockCondition);
  const arc = hueArcOf(targetTask, screenColorRGBA);
  return {
    targetTask,
    screenColorRGBA,
    targetSizeDeg: reader.read("targetSizeDeg", blockCondition),
    ...(arc && {
      hueMinDeg: arc.hueMinDeg,
      hueMaxDeg: arc.hueMaxDeg,
      lightness: arc.lightness,
      chroma: arc.chroma,
    }),
  };
};

/** The trial in progress, if any. */
let trial = null;
/** The result of a trial the participant completed, until it is saved. */
let completed = null;

/**
 * Show where the setting is: on the slider, or by the arrow keys that still
 * move it.
 */
const showSetting = () =>
  showPosition(trial, trial.position, arrowKeysThatMove(trial.position));

/**
 * Move the setting to `position` (0…1) and give the disk that hue. A color
 * outside the gamut is never shown, so if that position's color is outside
 * it (the chroma of the arc is chosen so that none is), the setting stays
 * where it was.
 */
const setPosition = (position) => {
  const wanted = Math.min(1, Math.max(0, position));
  const hueDeg = hueAtPosition(trial.arc, wanted);
  const color = colorAtHue(trial.arc, hueDeg);
  if (color) {
    trial.position = wanted;
    trial.hueDeg = hueDeg;
    trial.color = color;
    trial.stim.setColor(colorOf(color));
  } else if (!trial.warnedOutsideGamut) {
    trial.warnedOutsideGamut = true;
    warning(
      `adjustToUniqueHue: did not show hue ${hueDeg} deg because its color is outside the sRGB gamut (L* ${trial.arc.lightness}, chroma ${trial.arc.chroma}).`,
    );
  }
  showSetting();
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
  const stepDeg = event.shiftKey ? HUE_STEP_MORE_DEG : HUE_STEP_DEG;
  const arcDeg = trial.arc.hueMaxDeg - trial.arc.hueMinDeg;
  setPosition(trial.position + ((up ? 1 : -1) * stepDeg) / arcDeg);
};

/**
 * Start a trial of this condition: make the disk and the controls, at a
 * random hue. Call once the screen has the condition's screenColorRGBA. If
 * that screen leaves the disk too little chroma, the trial is skipped, with
 * a warning. `language` is that of the participant.
 */
export const beginAdjustToUniqueHueTrial = (
  reader,
  blockCondition,
  language,
) => {
  endAdjustToUniqueHueTrial();
  completed = null;
  const screenColorRGBA = reader.read("screenColorRGBA", blockCondition);
  const arc = hueArcOf(
    reader.read("targetTask", blockCondition),
    screenColorRGBA,
  );
  const position = random("adjustToUniqueHue");
  const hueDeg = arc && hueAtPosition(arc, position);
  const color = arc && hueArcIsUsable(arc) && colorAtHue(arc, hueDeg);
  if (!color) {
    warning(
      `adjustToUniqueHue: skipped the trial because screenColorRGBA "${screenColorRGBA}" leaves the disk a chroma of ${
        arc ? arc.chroma : NaN
      }, less than the ${MIN_CHROMA} that adjusting its hue needs.`,
    );
    skipTrial();
    return;
  }
  const { center, diameterPx } = patchGeometryPx(reader, blockCondition);
  trial = {
    block: status.block,
    blockCondition,
    arc,
    hueStartDeg: hueDeg,
    hueDeg,
    position,
    color,
    startedMs: performance.now(),
    spacePressed: false,
    ending: false,
    warnedOutsideGamut: false,
    ...makePatch("adjustToUniqueHuePatch", center, diameterPx, colorOf(color)),
    ...makeControls(reader, blockCondition, language, position, setPosition),
    stopWatchingTermination: onStudyTermination(endAdjustToUniqueHueTrial),
  };
  showSetting();
  setPatchVisible(trial, false);
  window.addEventListener("keydown", onKeyDown);
  // A slider needs the pointer, which a trial otherwise hides.
  if (trial.slider) showCursor();
};

/**
 * Prepare the coming frame. Call once per frame of the trial. Returns true
 * when the participant has pressed Space and the disk is off the screen.
 */
export const adjustToUniqueHueEachFrame = () => {
  if (!trial) return true;
  if (performance.now() - trial.startedMs < PLAIN_SCREEN_MS) return false;
  if (trial.ending) return true;
  // After Space, draw one frame without the disk, so that nothing that
  // follows the trial (e.g. a take-a-break popup) appears over the disk.
  trial.ending = trial.spacePressed;
  setPatchVisible(trial, !trial.ending);
  return false;
};

/** The press of Space did not count after all: go on showing the disk. */
export const resumeAdjustToUniqueHue = () => {
  if (!trial) return;
  trial.spacePressed = false;
  trial.ending = false;
};

/**
 * Remove the disk and the controls, however the trial ended. If the
 * participant completed the trial, its result is kept for
 * saveAdjustToUniqueHueTrial. Does nothing if no trial is in progress.
 */
export const endAdjustToUniqueHueTrial = () => {
  if (!trial) return;
  const ended = trial;
  trial = null;
  window.removeEventListener("keydown", onKeyDown);
  ended.stopWatchingTermination();
  ended.holder.remove();
  removePatch(ended);
  if (!ended.ending) return;
  completed = {
    block: ended.block,
    blockCondition: ended.blockCondition,
    arc: ended.arc,
    hueStartDeg: ended.hueStartDeg,
    hueDeg: ended.hueDeg,
    position: ended.position,
    color: ended.color,
  };
};

/**
 * Save the completed trial in the current row of results, and count its
 * setting toward the block's result. Does nothing for a skipped trial.
 */
export const saveAdjustToUniqueHueTrial = (experiment) => {
  if (!completed) return;
  const { block, blockCondition, arc, ...result } = completed;
  completed = null;
  recordUniqueHueSetting({ block, blockCondition, arc, hueDeg: result.hueDeg });
  // Which hue, and the two ends of the slider.
  experiment.addData("adjustToUniqueHueColorName", arc.colorName);
  experiment.addData("adjustToUniqueHueMinDeg", arc.hueMinDeg);
  experiment.addData("adjustToUniqueHueMaxDeg", arc.hueMaxDeg);
  // Where the slider started, and where the participant left it.
  experiment.addData("adjustToUniqueHueStartDeg", result.hueStartDeg);
  experiment.addData("adjustToUniqueHueDeg", result.hueDeg);
  experiment.addData("adjustToUniqueHuePosition", result.position);
  experiment.addData(
    "adjustToUniqueHueColorRGBA",
    opaqueColorRGBACell(result.color),
  );
  // The CIELAB lightness and chroma of every color of the slider, the
  // greatest chroma the gamut allowed, and the white they are relative to.
  experiment.addData("adjustToUniqueHueLightness", arc.lightness);
  experiment.addData("adjustToUniqueHueChroma", arc.chroma);
  experiment.addData("adjustToUniqueHueChromaMax", arc.chromaMax);
  experiment.addData("adjustToUniqueHueWhiteXYZ", D65_WHITE_XYZ.join(", "));
  // The screen color that gave the lightness.
  experiment.addData(
    "adjustToUniqueHueScreenColorRGB",
    arc.screenRGB.join(", "),
  );
};

/**
 * The block has ended: save one row of results per condition, with the
 * circular mean of its settings, the color that gives, and the name that
 * color was saved under.
 */
export const saveAdjustToUniqueHueBlock = (block, reader, experiment) => {
  for (const summary of summarizeUniqueHueBlock(block)) {
    experiment.addData("block", block);
    experiment.addData("block_condition", summary.blockCondition);
    experiment.addData(
      "conditionName",
      reader.read("conditionName", summary.blockCondition),
    );
    experiment.addData("adjustToUniqueHueMeanDeg", summary.hueMeanDeg);
    experiment.addData("adjustToUniqueHueMeanColorRGBA", summary.colorRGBA);
    experiment.addData("adjustToUniqueHueColorName", summary.colorName);
    // No loop: a row closed without one takes on the last trial's condition,
    // which would relabel this row.
    experiment.nextEntry([]);
  }
};
