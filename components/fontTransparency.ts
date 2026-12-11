/**
 * fontTransparency — how transparent the font (text) is drawn.
 *
 * Glossary: fontTransparency (default 1, range 0 to 1) scales the "A" of
 * fontColorRGBA. With color A and fontTransparency a, the text is drawn with
 * effective transparency t = a*A.
 *
 * ("transparency" is the glossary's word; a larger value is MORE opaque.)
 *
 * THE MIX IS DONE ON LIGHT, NOT ON RGB VALUES. Colors are specified as RGB
 * values of the screen's color space (sRGB or Display P3), and an RGB value
 * is not an amount of light: the screen emits light(v), the color space's
 * transfer curve (srgbToLinear; sRGB and Display P3 share it). Each fully
 * covered pixel emits, per channel,
 *
 *   t * light(font) + (1 - t) * light(screen)
 *
 * so the text's contrast with the screen is proportional to t, and a font
 * color with the screen's luminance keeps it at every transparency. Mixing
 * the RGB values instead (as CSS opacity does) is a different stimulus: its
 * contrast is not proportional to t, and colored text with the screen's
 * luminance comes out darker than the screen at every t between 0 and 1.
 *
 * This assumes the display follows that transfer curve, as any luminance
 * computed from an RGB value does. The browser's color management makes it
 * so as far as the display's ICC profile is accurate.
 *
 * HOW IT IS DRAWN (getDrawnFont). The mixed light is converted back to an
 * RGB value and the text is drawn OPAQUE in that color. The mix is with the
 * condition's screenColorRGBA, so the text must sit on the plain screen:
 * anything else behind it is covered, not seen through.
 *
 * fontTransparency affects only text. targetContrast is a separate
 * parameter that has no effect on text.
 *
 * WHICH TEXT. Every kind of reading draws its text this way: rsvpReading
 * (rsvpReading.js) and ordinary reading (the Paragraph of readingAddons.js,
 * through getConditionDrawnFont). The compiler refuses fontTransparency on
 * any other targetKind (checkFontTransparencyUsable in
 * preprocess/validateExperimentTable.ts).
 *
 * thresholdParameter=fontTransparency hands the value to QUEST, which works
 * in log10 units: level = log10(fontTransparency). Only rsvpReading has a
 * QUEST threshold; ordinary reading uses the condition's fixed value.
 */
import { getGlossary } from "../parameters/glossaryRegistry";

const TRANSPARENCY_PARAM = "fontTransparency";

type Reader = { read: (name: string, blockCondition: string) => unknown };

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

// A compiled experiment runs against the glossary version it was compiled
// with, and reading a parameter that glossary lacks throws. Experiments
// compiled before fontTransparency existed must keep running unchanged.
export const inGlossary = (name: string): boolean => {
  try {
    return name in getGlossary();
  } catch {
    return false;
  }
};

/**
 * The "A" of an "R, G, B, A" color cell, clamped to 0…1. A color with no
 * fourth number, or one that isn't a number, is opaque.
 */
export const alphaOfColorRGBA = (colorRGBA: unknown): number => {
  const alpha = parseFloat(String(colorRGBA ?? "").split(",")[3]);
  return Number.isFinite(alpha) ? clamp01(alpha) : 1;
};

/**
 * The condition's fixed fontTransparency, clamped to 0…1. It is 1 (no
 * effect) when the experiment's glossary predates the parameter.
 */
export const readFontTransparency = (
  reader: Reader,
  blockCondition: string,
): number => {
  if (!inGlossary(TRANSPARENCY_PARAM)) return 1;
  const value = Number(reader.read(TRANSPARENCY_PARAM, blockCondition));
  return Number.isFinite(value) ? clamp01(value) : 1;
};

/** Is QUEST controlling this condition's fontTransparency? */
export const isFontTransparencyThreshold = (
  reader: Reader,
  blockCondition: string,
): boolean =>
  reader.read("thresholdParameter", blockCondition) === TRANSPARENCY_PARAM;

/**
 * QUEST's proposed level (log10 of fontTransparency), restricted to what
 * can be shown: transparency cannot exceed 1, so the level cannot exceed 0.
 * The returned level is the one to report back to QUEST. A non-finite
 * proposal is passed through for the trial-end guard to reject.
 */
export const constrainFontTransparencyLevel = (proposedLevel: number): number =>
  Math.min(proposedLevel, 0);

/**
 * Effective transparency of the text: fontTransparency times the "A" of
 * fontColorRGBA. getDrawnFont turns it into what the stim is given.
 */
export const getFontOpacity = (
  fontColorRGBA: unknown,
  fontTransparency: number,
): number =>
  alphaOfColorRGBA(fontColorRGBA) *
  (Number.isFinite(fontTransparency) ? clamp01(fontTransparency) : 1);

type RGB = [number, number, number];

/**
 * The transfer curve shared by sRGB and Display P3: an RGB value (0…1) to
 * linear light (0…1), and back. The same curve as in
 * colorPipelineDemoMath.js, repeated here so that the stimulus does not
 * depend on the demo code.
 */
export const srgbToLinear = (value: number): number =>
  value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);

export const linearToSrgb = (light: number): number =>
  light <= 0.0031308 ? 12.92 * light : 1.055 * Math.pow(light, 1 / 2.4) - 0.055;

/**
 * The "R, G, B" of an "R, G, B, A" color cell, each clamped to 0…1.
 * Undefined unless all three are numbers.
 */
export const rgbOfColorRGBA = (colorRGBA: unknown): RGB | undefined => {
  const [r, g, b] = String(colorRGBA ?? "")
    .split(",")
    .map((s) => parseFloat(s));
  return [r, g, b].every(Number.isFinite)
    ? [clamp01(r), clamp01(g), clamp01(b)]
    : undefined;
};

/**
 * The RGB value whose light is, channel by channel,
 * opacity * light(font) + (1 - opacity) * light(screen).
 */
export const mixInLinearLight = (
  fontRGB: RGB,
  screenRGB: RGB,
  opacity: number,
): RGB => {
  const mix = (font: number, screen: number): number =>
    linearToSrgb(
      opacity * srgbToLinear(font) + (1 - opacity) * srgbToLinear(screen),
    );
  return [
    mix(fontRGB[0], screenRGB[0]),
    mix(fontRGB[1], screenRGB[1]),
    mix(fontRGB[2], screenRGB[2]),
  ];
};

/**
 * How to draw text of fontColorRGBA at effective transparency `fontOpacity`
 * (getFontOpacity) on a screen of screenColorRGBA: the "R, G, B, A" color
 * and the opacity to give the stim.
 *
 * Between 0 and 1 the text is drawn opaque, in the linear-light mix of the
 * font and screen colors. At 1 the font color is passed on exactly as
 * specified, and at 0 the stim gets opacity 0, so nothing is drawn; neither
 * needs the screen color.
 */
export const getDrawnFont = (
  fontColorRGBA: unknown,
  screenColorRGBA: unknown,
  fontOpacity: number,
): { colorRGBA: string; opacity: number } => {
  const asSpecified = String(fontColorRGBA);
  const opacity = Number.isFinite(fontOpacity) ? clamp01(fontOpacity) : 1;
  if (opacity === 0 || opacity === 1)
    return { colorRGBA: asSpecified, opacity };
  const fontRGB = rgbOfColorRGBA(fontColorRGBA);
  const screenRGB = rgbOfColorRGBA(screenColorRGBA);
  // A color that is not three numbers cannot be mixed. The compiler rejects
  // such cells, so this is not expected; leave the blend to the stim's own
  // opacity, which works on whatever the stim makes of the color.
  if (!fontRGB || !screenRGB) return { colorRGBA: asSpecified, opacity };
  const [r, g, b] = mixInLinearLight(fontRGB, screenRGB, opacity);
  return { colorRGBA: `${r}, ${g}, ${b}, 1`, opacity: 1 };
};

/** How a condition's text is drawn, and the transparency behind it. */
export type ConditionDrawnFont = {
  /** The "R, G, B, A" color to give the stim. */
  colorRGBA: string;
  /** The opacity to give the stim. */
  opacity: number;
  /** The condition's fixed fontTransparency. */
  fontTransparency: number;
  /** Effective transparency: fontTransparency times fontColorRGBA's A. */
  fontOpacity: number;
};

/**
 * How to draw a condition's text when its fontTransparency is the fixed
 * value in the table (QUEST is not controlling it): fontColorRGBA at that
 * transparency, on the condition's screenColorRGBA.
 *
 * `fontColorRGBA` is the color itself, four numbers: a color name has
 * already been replaced by its color (fontColorOf in colorVariables.ts).
 */
export const getConditionDrawnFont = (
  reader: Reader,
  blockCondition: string,
  fontColorRGBA: unknown,
): ConditionDrawnFont => {
  const fontTransparency = readFontTransparency(reader, blockCondition);
  const fontOpacity = getFontOpacity(fontColorRGBA, fontTransparency);
  return {
    ...getDrawnFont(
      fontColorRGBA,
      reader.read("screenColorRGBA", blockCondition),
      fontOpacity,
    ),
    fontTransparency,
    fontOpacity,
  };
};
