/**
 * Color variables — a color can be given a name, and then used by name.
 *
 * GIVING A NAME. fontColorName gives a name to the color in the
 * fontColorRGBA of the same condition:
 *
 *   fontColorRGBA   0.33, 0.6, 0.2, 1
 *   fontColorName   Red
 *
 * The name stands for that color throughout the experiment, in every block,
 * whatever order the blocks run in.
 *
 * USING A NAME. fontColorRGBA can be a name in place of four numbers:
 *
 *   fontColorRGBA   Red
 *
 * SAVING AN ADJUSTED COLOR. When the participant adjusts a color that has a
 * name, the result is saved under that name plus a suffix that says what
 * was done to it. Red adjusted to equiluminance (adjustToEquiluminance.ts)
 * is saved as RedEq. It is saved when the block ends, so later blocks can
 * use it, and can adjust it further: RedEq, adjusted, is saved as RedEqEq.
 *
 * A name begins with a letter and has only letters, digits and underscores.
 * Any other fontColorRGBA is taken to be numbers.
 *
 * The compiler checks that every name has a color by the time it is used,
 * however the blocks are shuffled (checkFontColorNames in
 * preprocess/validateExperimentTable.ts). Even so, the adjustment that
 * would have saved a color can be skipped as the experiment runs. Then
 * fontColorOf has no color to give.
 */
import { inGlossary } from "./fontTransparency";

/** The parameter that gives a name to the color in fontColorRGBA. */
export const FONT_COLOR_NAME = "fontColorName";

type Reader = {
  read: (name: string, blockCondition: string) => unknown;
  /** Every condition of the experiment. */
  block_conditions?: string[];
};

/** A condition's font color. */
export type FontColor = {
  /**
   * The name of the color: the name in fontColorRGBA, or else the
   * condition's fontColorName. Empty if the color has no name.
   */
  name: string;
  /**
   * The color, as an "R, G, B, A" cell. Undefined if fontColorRGBA is a
   * name that has no color yet.
   */
  colorRGBA: string | undefined;
  /** Is fontColorRGBA a name, rather than numbers? */
  byName: boolean;
};

/** Is this cell a color name, rather than the numbers of a color? */
export const isColorName = (cell: unknown): cell is string =>
  typeof cell === "string" && /^\p{L}[\p{L}\p{N}_]*$/u.test(cell);

/** The colors saved by adjustments, by name, each an "R, G, B, A" cell. */
const saved = new Map<string, string>();

/** Save a color under a name. It replaces any color saved under it before. */
export const saveColor = (name: string, colorRGBA: string): void => {
  saved.set(name, colorRGBA);
};

/** What a cell says, as text. */
const textOf = (cell: unknown): string => String(cell ?? "").trim();

/** The name that the condition's fontColorName gives its color. Empty if none. */
const nameGiven = (reader: Reader, blockCondition: string): string =>
  // An experiment compiled before fontColorName existed has none.
  inGlossary(FONT_COLOR_NAME)
    ? textOf(reader.read(FONT_COLOR_NAME, blockCondition))
    : "";

/** The color that a condition's fontColorName gives this name, if any does. */
const colorGiven = (reader: Reader, name: string): string | undefined => {
  const blockCondition = (reader.block_conditions ?? []).find(
    (condition) => nameGiven(reader, condition) === name,
  );
  return blockCondition === undefined
    ? undefined
    : textOf(reader.read("fontColorRGBA", blockCondition));
};

/** The condition's font color, and the name of that color. */
export const fontColorOf = (
  reader: Reader,
  blockCondition: string,
): FontColor => {
  const colorRGBA = textOf(reader.read("fontColorRGBA", blockCondition));
  if (!isColorName(colorRGBA))
    return {
      name: nameGiven(reader, blockCondition),
      colorRGBA,
      byName: false,
    };
  return {
    name: colorRGBA,
    colorRGBA: saved.get(colorRGBA) ?? colorGiven(reader, colorRGBA),
    byName: true,
  };
};

/** Test-only: forget every saved color. */
export const resetColorVariablesForTests = (): void => {
  saved.clear();
};
