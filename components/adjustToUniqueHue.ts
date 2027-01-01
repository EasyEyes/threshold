/**
 * adjustToUniqueHue — the participant finds a unique hue: a red, yellow,
 * green or blue that looks purely that color. Unique red, for example, is
 * the red that is neither yellowish nor bluish. People differ in which
 * physical color that is.
 *
 * A condition is such a trial when its targetTask is one of four, one for
 * each hue: adjustToUniqueRed, adjustToUniqueYellow, adjustToUniqueGreen or
 * adjustToUniqueBlue. conditionTrials is the number of settings. A block of
 * such conditions is one kind of block (see adjustmentKinds.ts), whichever
 * of the four tasks its conditions have, so one block can measure several
 * hues, interleaved.
 *
 * THE DISK has one steady color, on a screen of the condition's
 * screenColorRGBA. The participant changes the hue of the disk, and nothing
 * else, until the disk has the unique hue, then presses Space. The
 * condition's adjustWith says what the participant adjusts with: a slider,
 * the arrow keys, or both (see adjustWith.ts).
 *
 * THE COLOR of the disk is given in CIELAB (white: D65) by its lightness
 * L*, its chroma C* and its hue angle h:
 *
 *   a* = C* cos(h),   b* = C* sin(h)
 *
 * h goes from red (about 25 deg) through yellow (90 deg) and green (160
 * deg) to blue (250 deg). The participant sets h along an arc of 90 deg
 * around the hue the task asks for (UNIQUE_HUES); a slider sets it in
 * proportion to its position. L* and C* are the same all along the arc:
 *
 *   L* is that of the screen color, so the disk has the nominal luminance
 *      of the screen;
 *   C* is 95% of the greatest chroma that every hue of the arc can have, at
 *      that L*, within the sRGB gamut (safeChromaOf).
 *
 * So every color of the arc can be shown as it is. No color is ever clipped
 * to fit the gamut, which would change its luminance and its hue. A screen
 * that is nearly black or nearly white leaves the disk hardly any chroma;
 * with less than MIN_CHROMA the hue cannot be adjusted (hueArcIsUsable).
 *
 * THE RESULT. Each trial yields one h. When the block ends, each
 * condition's settings are combined by their circular mean, and the color
 * with that hue, and the condition's L* and C*, is its unique hue. It is
 * saved under the name of the hue, e.g. UniqueRed, for later blocks to use
 * (see colorVariables.ts).
 *
 * This module is the arithmetic and the bookkeeping. What the participant
 * sees and does is in adjustToUniqueHueTrial.js.
 */
import { saveColor } from "./colorVariables";
import { linearToSrgb, rgbOfColorRGBA, srgbToLinear } from "./fontTransparency";

/** Names this kind of block. */
export const ADJUST_TO_UNIQUE_HUE = "adjustToUniqueHue";

/** One of the four hues that a task can ask for. */
export type UniqueHue = {
  /** The targetTask that asks for it. */
  task: string;
  /** The name that its color is saved under. */
  colorName: string;
  /** The hue angle (deg) at the left end of the slider, and at the right. */
  hueMinDeg: number;
  hueMaxDeg: number;
};

/**
 * Each arc is 90 deg, around where the hue is expected: red near 25 deg,
 * yellow 90, green 160 and blue 250. An arc that crosses 0 deg keeps going,
 * below zero, rather than jumping to 360.
 */
export const UNIQUE_HUES: readonly UniqueHue[] = [
  {
    task: "adjustToUniqueRed",
    colorName: "UniqueRed",
    hueMinDeg: -20,
    hueMaxDeg: 70,
  },
  {
    task: "adjustToUniqueYellow",
    colorName: "UniqueYellow",
    hueMinDeg: 45,
    hueMaxDeg: 135,
  },
  {
    task: "adjustToUniqueGreen",
    colorName: "UniqueGreen",
    hueMinDeg: 115,
    hueMaxDeg: 205,
  },
  {
    task: "adjustToUniqueBlue",
    colorName: "UniqueBlue",
    hueMinDeg: 205,
    hueMaxDeg: 295,
  },
];

/** The disk keeps this fraction of the greatest chroma its arc allows. */
const CHROMA_FRACTION = 0.95;
/** The arc is checked at hues no farther apart than this. */
const HUE_SAMPLING_DEG = 0.1;
/** The greatest chroma of a hue is found to within this. */
const CHROMA_TOLERANCE = 0.0001;
/**
 * The least chroma with which a hue can be adjusted. With less, the two
 * ends of the slider are only a few just-noticeable differences apart.
 */
export const MIN_CHROMA = 5;

type RGB = [number, number, number];
type Lab = [number, number, number];

/* ------------------------------ parameters ------------------------------ */

/**
 * The hue that a condition's targetTask cell asks for, if it asks for one.
 * Each is a task of its own: a cell that also names another task does not
 * ask for it.
 */
export const uniqueHueOfTask = (targetTask: unknown): UniqueHue | undefined =>
  UNIQUE_HUES.find((hue) => hue.task === targetTask);

/** Does a condition's targetTask cell ask for a unique hue? */
export const isAdjustToUniqueHueTask = (targetTask: unknown): boolean =>
  uniqueHueOfTask(targetTask) !== undefined;

/* --------------------------------- color --------------------------------- */

/** The white of CIELAB here: D65, as X, Y, Z with Y = 1. */
export const D65_WHITE_XYZ: RGB = [0.95047, 1.0, 1.08883];

const DELTA = 6 / 29;
const labF = (t: number): number =>
  t > DELTA ** 3 ? Math.cbrt(t) : t / (3 * DELTA ** 2) + 4 / 29;
const labFInverse = (t: number): number =>
  t > DELTA ? t ** 3 : 3 * DELTA ** 2 * (t - 4 / 29);

/** An sRGB color (each channel 0…1) as CIELAB [L*, a*, b*]. */
export const srgbToLab = (rgb: RGB): Lab => {
  const [r, g, b] = rgb.map(srgbToLinear);
  const x = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = 0.0193339 * r + 0.119192 * g + 0.9503041 * b;
  const fx = labF(x / D65_WHITE_XYZ[0]);
  const fy = labF(y / D65_WHITE_XYZ[1]);
  const fz = labF(z / D65_WHITE_XYZ[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
};

/**
 * A CIELAB color as sRGB. The result is not clipped: a channel below 0 or
 * above 1 says that the color is outside the sRGB gamut.
 */
export const labToSrgb = ([lightness, a, b]: Lab): RGB => {
  const fy = (lightness + 16) / 116;
  const x = D65_WHITE_XYZ[0] * labFInverse(fy + a / 500);
  const y = D65_WHITE_XYZ[1] * labFInverse(fy);
  const z = D65_WHITE_XYZ[2] * labFInverse(fy - b / 200);
  return [
    3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * y + 0.041556 * z,
    0.0556434 * x - 0.2040259 * y + 1.0572252 * z,
  ].map(linearToSrgb) as RGB;
};

/** The color with this lightness, chroma and hue angle (deg), as sRGB. */
export const lchToSrgb = (
  lightness: number,
  chroma: number,
  hueDeg: number,
): RGB => {
  const hue = (hueDeg * Math.PI) / 180;
  return labToSrgb([lightness, chroma * Math.cos(hue), chroma * Math.sin(hue)]);
};

/** Is the color within the sRGB gamut: every channel from 0 to 1? */
export const isInSrgbGamut = (rgb: number[]): boolean =>
  rgb.every(
    (channel) => Number.isFinite(channel) && channel >= 0 && channel <= 1,
  );

/**
 * The greatest chroma that this hue can have, at this lightness, within the
 * sRGB gamut. Zero if even the gray of this lightness is outside it.
 */
export const maxChromaAtHue = (lightness: number, hueDeg: number): number => {
  const inGamut = (chroma: number): boolean =>
    isInSrgbGamut(lchToSrgb(lightness, chroma, hueDeg));
  if (!inGamut(0)) return 0;
  // A chroma that is outside the gamut,
  let high = 1;
  while (inGamut(high)) high *= 2;
  // then the edge of the gamut, between it and one that is inside.
  let low = 0;
  while (high - low > CHROMA_TOLERANCE) {
    const middle = (low + high) / 2;
    if (inGamut(middle)) low = middle;
    else high = middle;
  }
  return low;
};

/** The chroma of an arc, and the greatest that the arc allows. */
type ArcChroma = { chromaMax: number; chroma: number };
const arcChromas = new Map<string, ArcChroma>();

/**
 * The chroma for an arc of hues at this lightness: 95% of the greatest
 * chroma (chromaMax) that every hue of the arc can have within the sRGB
 * gamut. The arc is checked every 0.1 deg; the 5% is for the hues between,
 * and for rounding. The same arc gets the same answer, computed once.
 */
export const safeChromaOf = (
  lightness: number,
  hueMinDeg: number,
  hueMaxDeg: number,
): ArcChroma => {
  const key = [lightness, hueMinDeg, hueMaxDeg].join();
  const known = arcChromas.get(key);
  if (known) return known;
  const steps = Math.max(
    1,
    Math.ceil(Math.abs(hueMaxDeg - hueMinDeg) / HUE_SAMPLING_DEG),
  );
  let chromaMax = Infinity;
  for (let i = 0; i <= steps; i++)
    chromaMax = Math.min(
      chromaMax,
      maxChromaAtHue(
        lightness,
        hueMinDeg + ((hueMaxDeg - hueMinDeg) * i) / steps,
      ),
    );
  const arcChroma = { chromaMax, chroma: CHROMA_FRACTION * chromaMax };
  arcChromas.set(key, arcChroma);
  return arcChroma;
};

/** The colors that the slider of a condition offers. */
export type HueArc = UniqueHue & {
  /** The screen color, as sRGB. */
  screenRGB: RGB;
  /** L* of the screen color, and of every color of the arc. */
  lightness: number;
  /** The greatest chroma that every hue of the arc can have. */
  chromaMax: number;
  /** C* of every color of the arc. */
  chroma: number;
};

/**
 * The arc of a condition with this targetTask and screenColorRGBA.
 * Undefined if the task does not ask for a unique hue, or the screen color
 * is not a color.
 */
export const hueArcOf = (
  targetTask: unknown,
  screenColorRGBA: unknown,
): HueArc | undefined => {
  const hue = uniqueHueOfTask(targetTask);
  const screenRGB = rgbOfColorRGBA(screenColorRGBA);
  if (!hue || !screenRGB) return undefined;
  const lightness = srgbToLab(screenRGB)[0];
  return {
    ...hue,
    screenRGB,
    lightness,
    ...safeChromaOf(lightness, hue.hueMinDeg, hue.hueMaxDeg),
  };
};

/** Does the arc have enough chroma for its hue to be adjusted? */
export const hueArcIsUsable = (arc: HueArc): boolean =>
  arc.chroma >= MIN_CHROMA;

/** The hue angle (deg) that slider position `position` (0…1) sets. */
export const hueAtPosition = (arc: HueArc, position: number): number =>
  arc.hueMinDeg + position * (arc.hueMaxDeg - arc.hueMinDeg);

/**
 * The color of the arc with this hue angle (deg), as sRGB. Undefined if it
 * is outside the sRGB gamut, which the chroma of the arc is chosen to
 * prevent: such a color is not to be shown, clipped or otherwise.
 */
export const colorAtHue = (arc: HueArc, hueDeg: number): RGB | undefined => {
  const rgb = lchToSrgb(arc.lightness, arc.chroma, hueDeg);
  return isInSrgbGamut(rgb) ? rgb : undefined;
};

/** An sRGB color as an opaque "R, G, B, A" cell, like fontColorRGBA. */
export const opaqueColorRGBACell = (rgb: RGB): string =>
  [...rgb, 1].map((x) => Number(x.toFixed(6))).join(", ");

/* -------------------------------- results -------------------------------- */

/**
 * The circular mean of angles (deg): the direction of the sum of their unit
 * vectors, from -180 to 180. It is the natural average of a direction: the
 * mean of 350 and 10 is 0, not 180. NaN for an empty list.
 */
export const circularMeanDeg = (anglesDeg: number[]): number => {
  if (!anglesDeg.length) return NaN;
  const radians = anglesDeg.map((angle) => (angle * Math.PI) / 180);
  const sum = (f: (x: number) => number): number =>
    radians.reduce((total, angle) => total + f(angle), 0);
  return (Math.atan2(sum(Math.sin), sum(Math.cos)) * 180) / Math.PI;
};

/**
 * The mean hue angle (deg) of settings made on this arc, written the way
 * the arc writes its angles: between hueMinDeg and hueMaxDeg, which is
 * within half a turn of the middle of the arc.
 */
export const meanHueDeg = (arc: HueArc, huesDeg: number[]): number => {
  const middle = (arc.hueMinDeg + arc.hueMaxDeg) / 2;
  const turns = (circularMeanDeg(huesDeg) - middle) / 360;
  return middle + 360 * (turns - Math.round(turns));
};

/** One trial's result. */
type Setting = {
  block: number;
  blockCondition: string;
  arc: HueArc;
  /** The hue angle that the participant set, in deg. */
  hueDeg: number;
};

/** One condition's result for a block. */
export type UniqueHueSummary = {
  blockCondition: string;
  /** The condition's settings of the hue angle, in the order they were made. */
  settings: number[];
  /** Their circular mean, in deg. */
  hueMeanDeg: number;
  /** The color with that hue, as an "R, G, B, A" cell. */
  colorRGBA: string;
  /** The name that the color was saved under. */
  colorName: string;
};

const settings: Setting[] = [];

/**
 * A block is starting. Forget any settings recorded by an earlier run of
 * it that was abandoned (a recalibration restarts the block).
 */
export const beginUniqueHueBlock = (block: number): void => {
  for (let i = settings.length - 1; i >= 0; i--)
    if (settings[i].block === block) settings.splice(i, 1);
};

export const recordUniqueHueSetting = (setting: Setting): void => {
  settings.push(setting);
};

/**
 * A block has ended. Returns each of its conditions' results, in the order
 * the conditions first ran, and saves each one's color under the name of
 * its hue. A condition without a setting (all trials skipped) has no
 * result.
 */
export const summarizeUniqueHueBlock = (block: number): UniqueHueSummary[] => {
  const byCondition = new Map<string, Setting[]>();
  for (const setting of settings) {
    if (setting.block !== block) continue;
    const sameCondition = byCondition.get(setting.blockCondition) ?? [];
    sameCondition.push(setting);
    byCondition.set(setting.blockCondition, sameCondition);
  }
  const summaries: UniqueHueSummary[] = [];
  for (const [blockCondition, ofCondition] of byCondition) {
    const { arc } = ofCondition[0];
    const values = ofCondition.map((setting) => setting.hueDeg);
    const hueMeanDeg = meanHueDeg(arc, values);
    const color = colorAtHue(arc, hueMeanDeg);
    if (!color) continue;
    const colorRGBA = opaqueColorRGBACell(color);
    saveColor(arc.colorName, colorRGBA);
    summaries.push({
      blockCondition,
      settings: values,
      hueMeanDeg,
      colorRGBA,
      colorName: arc.colorName,
    });
  }
  return summaries;
};

/** Test-only: forget every setting. */
export const resetUniqueHueForTests = (): void => {
  settings.length = 0;
};
