/**
 * adjustmentKinds — the tasks that are a kind of trial of their own.
 *
 * In most blocks, targetKind says what the trials show. Not in the blocks
 * of these tasks, in which each trial is one adjustment: the participant
 * moves a slider until a patch looks right, then presses Space. The task
 * brings its own stimulus, so its block is a kind of its own, whatever the
 * targetKind cells say:
 *
 *   targetTask              kind of block
 *   adjustToEquiluminance   adjustToEquiluminance (adjustToEquiluminance.ts)
 *   adjustToUniqueRed       adjustToUniqueHue     (adjustToUniqueHue.ts)
 *   adjustToUniqueYellow    adjustToUniqueHue
 *   adjustToUniqueGreen     adjustToUniqueHue
 *   adjustToUniqueBlue      adjustToUniqueHue
 *
 * A block is all one kind of trial, so every condition of such a block has
 * a task of that kind (the compiler checks this).
 */
import {
  ADJUST_TO_EQUILUMINANCE,
  isAdjustToEquiluminanceTask,
} from "./adjustToEquiluminance";
import {
  ADJUST_TO_UNIQUE_HUE,
  isAdjustToUniqueHueTask,
} from "./adjustToUniqueHue";

type Reader = {
  read: (name: string, blockOrCondition: string | number) => unknown;
};

/**
 * The kind of block that a condition's targetTask cell asks for, if the
 * task is a kind of its own. Undefined for any other task, and for a cell
 * that also names another task.
 */
export const adjustmentKindOfTask = (
  targetTask: unknown,
): string | undefined =>
  isAdjustToEquiluminanceTask(targetTask)
    ? ADJUST_TO_EQUILUMINANCE
    : isAdjustToUniqueHueTask(targetTask)
    ? ADJUST_TO_UNIQUE_HUE
    : undefined;

/** Is this condition an adjustment that is a kind of trial of its own? */
export const isAdjustmentCondition = (
  reader: Reader,
  blockCondition: string,
): boolean =>
  adjustmentKindOfTask(reader.read("targetTask", blockCondition)) !== undefined;

/**
 * The kind of trial a block runs. A block is all one kind, which EasyEyes
 * takes from the block's first condition. If that condition's task is a
 * kind of its own, the block is that kind, whatever its targetKind cells
 * say. Any other block is its targetKind.
 */
export const targetKindOfBlock = (reader: Reader, block: number): unknown =>
  adjustmentKindOfTask(reader.read("targetTask", `${block}_1`)) ??
  (reader.read("targetKind", block) as unknown[])[0];
