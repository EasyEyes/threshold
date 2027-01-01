/**
 * adjustmentTasks — what threshold.js needs to run a block of adjustment
 * trials, whichever kind of adjustment it is (see adjustmentKinds.ts).
 *
 * Every kind runs the same way. The block begins. Each trial shows its
 * instructions, begins, is prepared frame by frame until the participant
 * presses Space, ends, and is saved. Then the block is saved. What differs
 * is what each step does, which is in the module of the kind:
 *
 *   adjustToEquiluminance   adjustToEquiluminanceTrial.js
 *   adjustToUniqueHue       adjustToUniqueHueTrial.js
 */
import {
  ADJUST_TO_EQUILUMINANCE,
  beginEquiluminanceBlock,
} from "./adjustToEquiluminance.ts";
import {
  adjustToEquiluminanceEachFrame,
  adjustToEquiluminanceInstruction,
  adjustToEquiluminanceSpecs,
  beginAdjustToEquiluminanceTrial,
  endAdjustToEquiluminanceTrial,
  resumeAdjustToEquiluminance,
  saveAdjustToEquiluminanceBlock,
  saveAdjustToEquiluminanceTrial,
} from "./adjustToEquiluminanceTrial.js";
import {
  ADJUST_TO_UNIQUE_HUE,
  beginUniqueHueBlock,
} from "./adjustToUniqueHue.ts";
import {
  adjustToUniqueHueEachFrame,
  adjustToUniqueHueInstruction,
  adjustToUniqueHueSpecs,
  beginAdjustToUniqueHueTrial,
  endAdjustToUniqueHueTrial,
  resumeAdjustToUniqueHue,
  saveAdjustToUniqueHueBlock,
  saveAdjustToUniqueHueTrial,
} from "./adjustToUniqueHueTrial.js";

const ADJUSTMENTS = new Map([
  [
    ADJUST_TO_EQUILUMINANCE,
    {
      /** The block is starting: (block). */
      beginBlock: beginEquiluminanceBlock,
      /** What to tell the participant during a trial: (reader, blockCondition, language). */
      instruction: (reader, blockCondition, language) =>
        adjustToEquiluminanceInstruction(language),
      /** What showTargetSpecsBool shows: (reader, blockCondition). */
      specs: adjustToEquiluminanceSpecs,
      /** Start a trial: (reader, blockCondition, language). */
      beginTrial: beginAdjustToEquiluminanceTrial,
      /** Prepare the coming frame. True once the trial is over. */
      eachFrame: adjustToEquiluminanceEachFrame,
      /** The press of Space did not count after all. */
      resume: resumeAdjustToEquiluminance,
      /** Take the trial off the screen, however it ended. */
      endTrial: endAdjustToEquiluminanceTrial,
      /** Save the completed trial: (experiment). */
      saveTrial: saveAdjustToEquiluminanceTrial,
      /** The block has ended; save its results: (block, reader, experiment). */
      saveBlock: saveAdjustToEquiluminanceBlock,
    },
  ],
  [
    ADJUST_TO_UNIQUE_HUE,
    {
      beginBlock: beginUniqueHueBlock,
      instruction: adjustToUniqueHueInstruction,
      specs: adjustToUniqueHueSpecs,
      beginTrial: beginAdjustToUniqueHueTrial,
      eachFrame: adjustToUniqueHueEachFrame,
      resume: resumeAdjustToUniqueHue,
      endTrial: endAdjustToUniqueHueTrial,
      saveTrial: saveAdjustToUniqueHueTrial,
      saveBlock: saveAdjustToUniqueHueBlock,
    },
  ],
]);

/**
 * The steps of a block of this kind, if it is a kind of adjustment.
 * Undefined for any other kind of block.
 */
export const adjustmentOfKind = (targetKind) => ADJUSTMENTS.get(targetKind);

/**
 * Take an adjustment trial off the screen, however it ended. Does nothing
 * if none is in progress.
 */
export const endAdjustmentTrial = () => {
  for (const adjustment of ADJUSTMENTS.values()) adjustment.endTrial();
};
