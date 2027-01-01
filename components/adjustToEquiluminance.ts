/**
 * adjustToEquiluminance — the participant finds the intensity at which a
 * color has the same luminance as the screen background, by heterochromatic
 * flicker photometry.
 *
 * A patch alternates between the condition's screenColorRGBA and a test
 * color, about adjustToEquiluminanceDesiredHz times a second (default 15).
 * At that rate vision follows luminance flicker much better than color
 * flicker, so the flicker looks weakest when the two colors have the same
 * luminance. The participant adjusts the test color to make the flicker as
 * weak as possible, then presses Space. The condition's adjustWith says
 * what the participant adjusts with: a slider, the arrow keys, or both (see
 * adjustWith.ts).
 *
 * A condition is such a trial when its targetTask is adjustToEquiluminance.
 * conditionTrials is the number of settings. A block of such conditions is
 * a kind of block of its own (see adjustmentKinds.ts).
 *
 * THE TEST COLOR is the condition's font color (the numbers in
 * fontColorRGBA, or the color that it names) with its light multiplied by
 * "a", which is what the participant sets:
 *
 *   light(test) = a * light(font),   a from 0 to aMax = 1 / max(light(font))
 *
 * An RGB value is not an amount of light (see fontTransparency.ts), so the
 * multiplication is done on light and the result converted back to an RGB
 * value. (light(font) is what the Glossary calls fontColorLinearRGBA.) All
 * three channels get the same factor, so the test color keeps the
 * chromaticity of the font color and its luminance is proportional to a.
 * Multiplying the RGB values themselves would shift the chromaticity as a
 * changes. At aMax the strongest channel is at full strength.
 *
 * The test color keeps the A of the font color, but the patch shows it
 * opaque. A mixes a color with the screen behind it, which would weaken
 * the flicker without moving the setting at which it is weakest.
 *
 * THE FLICKER shows each color for the same whole number of frames
 * (framesPerColorOf), so the rate achieved (actualFlickerHz) is only
 * roughly the rate desired.
 *
 * THE RESULT. Each trial yields one a. When the block ends, each
 * condition's settings are combined by their geometric mean, and that mean
 * gives the condition's equiluminant color: the font color scaled by it.
 * If the font color has a name, the equiluminant color is saved under that
 * name plus "Eq", for later blocks to use: Red gives RedEq (see
 * colorVariables.ts).
 *
 * This module is the arithmetic and the bookkeeping. What the participant
 * sees and does is in adjustToEquiluminanceTrial.js.
 */
import { saveColor } from "./colorVariables";
import {
  alphaOfColorRGBA,
  inGlossary,
  linearToSrgb,
  rgbOfColorRGBA,
  srgbToLinear,
} from "./fontTransparency";

/** The targetTask that asks for the task. Also names this kind of block. */
export const ADJUST_TO_EQUILUMINANCE = "adjustToEquiluminance";
const FLICKER_HZ_PARAM = "adjustToEquiluminanceDesiredHz";
const DEFAULT_FLICKER_HZ = 15;
/** Added to the name of a color to name its equiluminant version. */
export const EQUILUMINANCE_SUFFIX = "Eq";

type Reader = {
  read: (name: string, blockOrCondition: string | number) => unknown;
};
type RGB = [number, number, number];
type RGBA = [number, number, number, number];

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

const mean = (values: number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/* ------------------------------ parameters ------------------------------ */

/**
 * Does a condition's targetTask cell ask for the task? It is a task of its
 * own: a cell that also names another task does not ask for it.
 */
export const isAdjustToEquiluminanceTask = (targetTask: unknown): boolean =>
  targetTask === ADJUST_TO_EQUILUMINANCE;

/** The desired flicker rate: full cycles (both colors) per second. */
export const readFlickerHz = (
  reader: Reader,
  blockCondition: string,
): number => {
  if (!inGlossary(FLICKER_HZ_PARAM)) return DEFAULT_FLICKER_HZ;
  const hz = Number(reader.read(FLICKER_HZ_PARAM, blockCondition));
  return Number.isFinite(hz) && hz > 0 ? hz : DEFAULT_FLICKER_HZ;
};

/* -------------------------------- flicker -------------------------------- */

/**
 * The frame rate, from the times (ms) between successive frames. A frame
 * that arrives late spans two or more refreshes, so the estimate averages
 * only the intervals near the median. Undefined without a usable interval.
 */
export const frameRateHzOfIntervals = (
  intervalsMs: number[],
): number | undefined => {
  const usable = intervalsMs
    .filter((ms) => Number.isFinite(ms) && ms > 0)
    .sort((x, y) => x - y);
  if (!usable.length) return undefined;
  const median = usable[Math.floor(usable.length / 2)];
  const onTime = usable.filter((ms) => ms > 0.5 * median && ms < 1.5 * median);
  return 1000 / mean(onTime);
};

/**
 * How many frames to show each color for, so that a cycle of both colors
 * comes as close as possible, as a ratio, to the requested rate. At least 1.
 */
export const framesPerColorOf = (
  frameRateHz: number,
  flickerHz: number,
): number => {
  const exact = frameRateHz / 2 / flickerHz;
  if (!Number.isFinite(exact) || exact <= 0) return 1;
  const floor = Math.floor(exact);
  const ceil = Math.ceil(exact);
  return Math.log10(ceil / exact) > Math.log10(exact / floor) ? floor : ceil;
};

/** The flicker rate that framesPerColor frames of each color gives. */
export const actualFlickerHz = (
  frameRateHz: number,
  framesPerColor: number,
): number => frameRateHz / (2 * framesPerColor);

/**
 * Does flicker frame number `frame` (0, 1, 2, …) show the test color? The
 * test color comes first, then the screen color, and so on.
 */
export const showsTestColor = (
  frame: number,
  framesPerColor: number,
): boolean => Math.floor(frame / framesPerColor) % 2 === 0;

/* --------------------------------- color --------------------------------- */

/** The light (0…1) of the color's R, G and B. Undefined if not a color. */
const lightOfColorRGBA = (colorRGBA: unknown): RGB | undefined => {
  const rgb = rgbOfColorRGBA(colorRGBA);
  return rgb && (rgb.map(srgbToLinear) as RGB);
};

/**
 * aMax: the scale that brings the font color's strongest channel to full
 * strength. Undefined for black, which has no light to scale, and for a
 * cell that is not a color.
 */
export const maxScaleOfColorRGBA = (
  fontColorRGBA: unknown,
): number | undefined => {
  const light = lightOfColorRGBA(fontColorRGBA);
  const strongest = light ? Math.max(...light) : 0;
  return strongest > 0 ? 1 / strongest : undefined;
};

/**
 * The test color: fontColorRGBA with its light multiplied by a, and its A
 * unchanged. Undefined if fontColorRGBA is not a color or a is not a number.
 */
export const scaledColorRGBA = (
  fontColorRGBA: unknown,
  a: number,
): RGBA | undefined => {
  const light = lightOfColorRGBA(fontColorRGBA);
  if (!light || !Number.isFinite(a)) return undefined;
  const [r, g, b] = light.map((channel) =>
    clamp01(linearToSrgb(clamp01(a * channel))),
  );
  return [r, g, b, alphaOfColorRGBA(fontColorRGBA)];
};

/** The color as an "R, G, B, A" cell, like fontColorRGBA. */
export const colorRGBACell = (colorRGBA: RGBA): string =>
  colorRGBA.map((x) => Number(x.toFixed(6))).join(", ");

/* ---------------------------- the arrow keys ---------------------------- */

/**
 * The lowest position that the arrow keys reach, where a position is a as
 * a fraction of aMax (0…1). The keys take proportional steps, which could
 * neither reach zero nor leave it. Below this position the test color is
 * all but black.
 */
export const LOWEST_KEY_POSITION = 0.001;

/**
 * The position after a press of ▶ (`up`) or of ◀. As in targetTask=adjust,
 * ▶ multiplies the setting by `scale` and ◀ divides by it, so a press is
 * the same proportional step anywhere in the range. The keys stop at the
 * ends of their range, LOWEST_KEY_POSITION and 1. A slider can set a lower
 * position: ◀ leaves it there, and ▶ treats it as the lowest, so that it
 * can leave zero.
 */
export const positionAfterArrowKey = (
  position: number,
  up: boolean,
  scale: number,
): number =>
  up
    ? Math.min(1, Math.max(position, LOWEST_KEY_POSITION) * scale)
    : Math.min(position, Math.max(LOWEST_KEY_POSITION, position / scale));

/* -------------------------------- results -------------------------------- */

/**
 * The geometric mean, the natural average of a scale factor. Zero if any
 * value is zero. NaN for an empty list.
 */
export const geometricMean = (values: number[]): number =>
  Math.exp(mean(values.map(Math.log)));

/** One trial's result. */
type Setting = {
  block: number;
  blockCondition: string;
  /** The name of the font color. Empty if it has none. */
  fontColorName: string;
  /** The font color, as an "R, G, B, A" cell. */
  fontColorRGBA: unknown;
  a: number;
};

/** One condition's result for a block. */
export type EquiluminanceSummary = {
  blockCondition: string;
  /** The condition's settings of a, in the order they were made. */
  settings: number[];
  aGeomean: number;
  /** The font color scaled by aGeomean, as an "R, G, B, A" cell. */
  testColorRGBA: string;
  /** The name testColorRGBA was saved under. Empty if it was not saved. */
  colorName: string;
};

const settings: Setting[] = [];

/**
 * A block is starting. Forget any settings recorded by an earlier run of
 * it that was abandoned (a recalibration restarts the block).
 */
export const beginEquiluminanceBlock = (block: number): void => {
  for (let i = settings.length - 1; i >= 0; i--)
    if (settings[i].block === block) settings.splice(i, 1);
};

export const recordEquiluminanceSetting = (setting: Setting): void => {
  settings.push(setting);
};

/**
 * A block has ended. Returns each of its conditions' results, in the order
 * the conditions first ran, and saves the equiluminant version of each font
 * color that has a name. A condition without a setting (all trials skipped)
 * has no result.
 */
export const summarizeEquiluminanceBlock = (
  block: number,
): EquiluminanceSummary[] => {
  const byCondition = new Map<string, Setting[]>();
  for (const setting of settings) {
    if (setting.block !== block) continue;
    const sameCondition = byCondition.get(setting.blockCondition) ?? [];
    sameCondition.push(setting);
    byCondition.set(setting.blockCondition, sameCondition);
  }
  const summaries: EquiluminanceSummary[] = [];
  for (const [blockCondition, ofCondition] of byCondition) {
    const { fontColorName, fontColorRGBA } = ofCondition[0];
    const values = ofCondition.map((setting) => setting.a);
    const aGeomean = geometricMean(values);
    const testColor = scaledColorRGBA(fontColorRGBA, aGeomean);
    if (!testColor) continue;
    const testColorRGBA = colorRGBACell(testColor);
    const colorName = fontColorName && fontColorName + EQUILUMINANCE_SUFFIX;
    if (colorName) saveColor(colorName, testColorRGBA);
    summaries.push({
      blockCondition,
      settings: values,
      aGeomean,
      testColorRGBA,
      colorName,
    });
  }
  return summaries;
};

/** Test-only: forget every setting. */
export const resetEquiluminanceForTests = (): void => {
  settings.length = 0;
};
