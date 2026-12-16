import { util } from "../psychojs/src";
import { paramReader } from "../parameters/paramReader.ts";
import { colorRGBASnippetToRGBA, isBlockLabel } from "./utils";

/**
 * Color a stim of instruction text in instructionFontColorRGBA.
 *
 * This is the only color set here. Letters are drawn in fontColorRGBA (see
 * setFontGlobalState in fonts.js), and markingColorRGBA colors the fixation
 * crosshair and nothing else (see fixation.ts).
 */
export const updateColor = (stim, kind, blockOrCondition) => {
  if (kind !== "instruction")
    throw new Error(
      `updateColor: "${kind}" is not supported. Only "instruction" is.`,
    );
  updateInstructionColor(stim, blockOrCondition);
};

export const getInstructionColor = (blockOrCondition) => {
  let colorString;
  if (isBlockLabel(blockOrCondition)) {
    colorString = colorRGBASnippetToRGBA(
      paramReader.read("instructionFontColorRGBA", blockOrCondition)[0],
    );
  } else {
    colorString = colorRGBASnippetToRGBA(
      paramReader.read("instructionFontColorRGBA", blockOrCondition),
    );
  }
  const color = new util.Color(colorString);
  return color;
};
const updateInstructionColor = (instructions, blockOrCondition) => {
  const color = getInstructionColor(blockOrCondition);
  instructions.setColor(color);
};
