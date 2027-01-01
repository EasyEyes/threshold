/**
 * adjustmentStimulus — the patch and the controls of the trials in which
 * the participant adjusts a color: adjustToEquiluminanceTrial.js and
 * adjustToUniqueHueTrial.js.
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
 * THE CONTROLS are those that the condition's adjustWith lists: a slider,
 * the arrow keys ◀ ▶, or both (adjustWith.ts). The trial itself listens to
 * the keys.
 *
 * THE SLIDER has no ticks or numbers, so the only cues to the setting are
 * the patch and where the thumb is. It is gray so that it adds no color to
 * the screen (css/adjustmentSlider.css).
 *
 * THE MESSAGE stands in for the slider when the condition has none. It
 * says which arrow keys adjust: "Adjust by pressing ◀ or ▶." At an end of
 * the range it names only the key that still moves the setting, which is
 * how the participant knows that the setting is at that end. It is just
 * above where the slider would be, in the font, size and color of the
 * instructions.
 */
import "./css/adjustmentSlider.css";
import * as visual from "../psychojs/src/visual/index.js";
import * as util from "../psychojs/src/util/index.js";
import { psychoJS } from "./globalPsychoJS.js";
import { instructionFont, targetEccentricityDeg } from "./global.js";
import { XYPxOfDeg } from "./multiple-displays/utils.ts";
import { getInstructionColor } from "./color.js";
import { renderInstructionMarkdown } from "./markdownInline.js";
import { readi18nPhrases } from "./readPhrases.js";
import { readAdjustWith } from "./adjustWith.ts";

const BLOCK_CHARACTER = "█";
const PATCH_FONT = "Arial, Helvetica, sans-serif";
// How far the ink of Arial's block character reaches from the center of its
// box, as a fraction of the font size. Used only if it cannot be measured.
const ARIAL_BLOCK_REACH = 0.35;

/** An [R, G, B] (each 0…1) as a color for a stim, at full precision. */
export const colorOf = ([r, g, b]) =>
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

/** Center [x, y] and diameter of the condition's patch, in pix. */
export const patchGeometryPx = (reader, blockCondition) => {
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
 * `name` names the stim.
 */
export const makePatch = (name, center, diameterPx, color) => {
  const { PIXI } = util;
  const mask = new PIXI.Graphics();
  mask.beginFill(0xffffff);
  mask.drawCircle(center[0], center[1], diameterPx / 2);
  mask.endFill();
  psychoJS.window._rootContainer.addChild(mask);

  const marginPx = Math.max(2, 0.05 * diameterPx);
  const stim = new visual.TextStim({
    win: psychoJS.window,
    name,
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
 * Show or hide a patch for the coming frame. Done on the patch's pixi
 * object: it costs nothing, and the stim stays in the window's draw list.
 */
export const setPatchVisible = ({ stim }, visible) => {
  if (stim._pixi) stim._pixi.visible = visible;
};

/** Take a patch off the screen, for good. */
export const removePatch = ({ stim, mask }) => {
  stim.release();
  // Released, the patch no longer hides its mask, so the mask must go too.
  mask.parent?.removeChild(mask);
  mask.destroy();
};

// The keys with which a browser moves a slider that has the focus.
const SLIDER_KEYS = [
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
];

/**
 * The slider, at `position` (0…1). Whenever the participant moves it,
 * `onMove` gets its new position. Returns the slider and the element that
 * holds it, which is the one to remove.
 */
const makeSlider = (position, onMove, withArrowKeys) => {
  const holder = document.createElement("div");
  holder.className = "adjustment-slider";
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "0";
  slider.max = "1";
  slider.step = "any";
  slider.value = String(position);
  // Left is always the low end, whatever the language's direction.
  slider.dir = "ltr";
  slider.addEventListener("input", () => onMove(Number(slider.value)));
  // A slider that was clicked has the focus, and the browser then moves it
  // with the keyboard too. A condition without the arrow keys has a slider
  // for the pointer alone.
  if (!withArrowKeys)
    slider.addEventListener("keydown", (event) => {
      if (SLIDER_KEYS.includes(event.key)) event.preventDefault();
    });
  holder.appendChild(slider);
  document.body.appendChild(holder);
  return { holder, slider };
};

/**
 * What the message says: which of the arrow keys adjust. Each phrase is
 * read directly, as other instructions are, so that the compiler's phrase
 * analysis sees which phrases this uses.
 */
const arrowKeysPhrase = ({ left, right }, language) =>
  left && right
    ? readi18nPhrases("EE_AdjustByPressingLeftOrRightArrow", language)
    : left
    ? readi18nPhrases("EE_AdjustByPressingLeftArrow", language)
    : right
    ? readi18nPhrases("EE_AdjustByPressingRightArrow", language)
    : "";

/**
 * The message, for a condition without a slider. It is instruction text,
 * so it has the font, size and color of the condition's instructions, and
 * the direction of their language. `show` has it name the arrow keys that
 * adjust. Returns that and the element, which is the one to remove.
 */
const makeMessage = (reader, blockCondition, language) => {
  const element = document.createElement("div");
  element.className = "adjustment-message";
  element.dir =
    readi18nPhrases("EE_LanguageDirection", language) === "RTL" ? "rtl" : "ltr";
  element.lang = language;
  element.style.fontFamily = instructionFont.current;
  element.style.fontSize = `${reader.read(
    "instructionFontSizePt",
    blockCondition,
  )}pt`;
  element.style.color = getInstructionColor(blockCondition).hex;
  let shown;
  const show = (keysThatMove) => {
    const phrase = arrowKeysPhrase(keysThatMove, language);
    if (phrase === shown) return;
    shown = phrase;
    element.innerHTML = renderInstructionMarkdown(phrase);
  };
  document.body.appendChild(element);
  return { element, show };
};

/**
 * The controls of a trial of this condition, for a setting that starts at
 * `position` (0…1): the slider, if the condition's adjustWith lists one, or
 * else the message that says which arrow keys adjust. Whenever the
 * participant moves the slider, `onMove` gets its new position. Returns
 * the slider or the message; the element that holds it, which is the one
 * to remove; and whether the arrow keys adjust (`arrowKeys`).
 */
export const makeControls = (
  reader,
  blockCondition,
  language,
  position,
  onMove,
) => {
  const { slider, arrowKeys } = readAdjustWith(reader, blockCondition);
  if (slider) return { ...makeSlider(position, onMove, arrowKeys), arrowKeys };
  const message = makeMessage(reader, blockCondition, language);
  return { holder: message.element, message, arrowKeys };
};

/**
 * Show where the setting is: at `position` (0…1) of the slider, or, in the
 * message, by the arrow keys that still move it (`keysThatMove`, from
 * arrowKeysThatMove).
 */
export const showPosition = ({ slider, message }, position, keysThatMove) => {
  if (slider && Number(slider.value) !== position)
    slider.value = String(position);
  message?.show(keysThatMove);
};
