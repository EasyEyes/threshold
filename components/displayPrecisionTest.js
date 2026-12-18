/**
 * displayPrecisionTest — visual measurement of the display's EFFECTIVE
 * luminance precision, gated by the experiment-wide parameter
 * _screenMeasurePrecision (default assume8Bit = no test; test1Digit and
 * test2Digits run the perceptual test with one or two digits per
 * precision). threshold.js runs it inside displayNeedsPage after camera
 * choice and before RC size/distance calibration (and before the
 * _screenColorCheckBool ColorCAL page, so that page measures the
 * pipeline in its final, chosen configuration).
 *
 * WHY. The noisy-bit dither's amplitude (ColorPipeline ditherLsb) must
 * equal the output pipe's own quantization step — 1/255 on an
 * 8-bit-effective pipe, 1/1023 on a 10-bit-effective one (see
 * tests/e2e/COLOR_PIPELINE_PHOTOMETER_PROTOCOL.md, Test 7). Browser hints
 * (screen.colorDepth, (min-color: 10), (dynamic-range: high)) are reports,
 * not measurements, and cannot distinguish a native 10-bit panel from a
 * dithered (FRC) 8-bit one — so we don't try. We MEASURE the effective
 * precision, whatever produces it, and size the dither to match.
 *
 * HOW. Requires a real float16 (RGBA16F) drawing buffer — otherwise the
 * sub-8-bit codes are quantized in our own backbuffer before reaching the
 * display, so the test would characterize the browser, not the panel. If
 * the buffer is not float16 (Safari/Firefox/old Chrome, or the request was
 * declined) the test refuses to run, keeps the compiled dither default, and
 * records valid:false. When it does run, it SUSPENDS our own dither (it
 * would synthesize the very sub-LSB steps we are trying to measure) and
 * shows a number in bold Arial, up to 216 pt (288 px) and as large as the
 * canvas allows, fading left to right: each precision level contributes
 * 1 digit (test1Digit; 6 digits) or 2 digits (test2Digits; 12 digits,
 * guessing rate 1% instead of 10%). A digit's code
 * is one precision-LSB above a gray PEDESTAL — 1/127 (7 bit), 1/255 (8),
 * 1/511 (9), 1/1023 (10), 1/2047 (11), 1/4095 (12) — NzOT on true black:
 * near black those steps are a minuscule, ICC-profile- and
 * black-level-dependent amount of light (a true-black laptop shows nothing;
 * a mismatched profile or a raised-black panel lifts them), whereas on an
 * above-toe pedestal the same code step lands on a steeper, consistent
 * part of the transfer curve and stays visible without depending on the
 * display profile. The pedestal is the experiment-wide parameter
 * _screenMeasurePrecisionBackground (default 0.3333 → float16(1/3) =
 * PEDESTAL_CODE), which sits ON the code grid of every plausible pipe depth
 * — a mid-code pedestal lets sub-LSB steps cross a rounding boundary and
 * read as full codes, inflating the measured precision, so the compiler
 * cautions about any value other than 0, 1/3, or 2/3 and the result records
 * pedestalOnCodeGrid. It still measures a code-space step (what the dither
 * operates on).
 *
 * THE PAGE (layout in displayPrecisionLayout.js). The participant copies
 * the fading number: the typed number is set in the same font and size
 * directly under the target, left aligned with it, one line below (single
 * line spacing), so each typed digit sits under the digit it answers.
 * EE_LookHere and EE_TypeHere label the two numbers from their left, and
 * EE_typeNumberToMeasurePrecision gives the instructions above them. Digits
 * are typed or clicked (on-screen buttons 0…9 for non-Latin keyboards;
 * Backspace/Delete and an on-screen ⌫ erase) and are always LTR, in every
 * language. RETURN or the Proceed button ends the page.
 *
 * FLICKER (_screenMeasurePrecisionFlickerBool, default FALSE; rate
 * _screenMeasurePrecisionFlickerHz, default 8 complete cycles per second).
 * The two colors of each digit — its own (pedestal + step) and its
 * background's (pedestal) — are exchanged repeatedly: half a cycle showing
 * the digit one step above the field, the other half showing a step-colored
 * cell with a pedestal-colored digit cut out of it. The cells are rectangles
 * that tile the number, colored through the same float filter as the text.
 * The visual system is most sensitive to contrast that alternates at a few
 * Hz, so flicker may lower the edge threshold and let fainter steps be
 * reported. Swaps happen at most once per displayed frame; the achieved
 * rate is recorded (flicker.hzMeasured).
 *
 * DRAWING (buildScene). Through the float text path every digit costs a
 * filter pass (a switch of render target) on every frame, and Window.render
 * then waits for the GPU: a lot of work per frame on a high-resolution
 * float16 canvas (under software rendering it held an 8 Hz flicker to
 * 0.5 Hz). So each of the two frames is drawn ONCE, by that same path, into
 * a float16 texture, and the page then only shows one texture or the other:
 * one unfiltered sprite, redrawn when the frame changes. Before trusting the
 * copies the page checks them, value for value, against the live rendering
 * on this computer, and keeps the live rendering if they differ
 * (result.rendering says which was used).
 *
 * FACE TRACKING (faceTrackingHold.js). In a study that calibrates viewing
 * distance the camera is already on, and from the "Download resources" page
 * on RemoteCalibrator's camera loop runs its face model up to about 30 times
 * a second, although nothing uses the result yet. That work shares the GPU
 * with this page and can leave room for only a few screen updates a second,
 * which turns the flicker slow and irregular. The model is held off while
 * this page is up and released when it ends (result.faceTrackingPaused says
 * whether there was anything to hold).
 *
 * SCORING AND RESULT (scoreDisplayPrecisionResponse). Each typed digit is
 * right or wrong by position. test1Digit reports the highest precision at
 * which that digit and all brighter ones are right; test2Digits reports the
 * highest precision at which both digits are right, whatever happened at
 * lower precisions. ColorPipeline.setDitherLsb() then pins the dither
 * amplitude to the reported precision before dither resumes.
 * _screenMeasurePrecisionShow decides whether the participant sees it
 * (EE_ShowMeasuredPrecision): "now" shows it live while typing, with the
 * wrong digits crossed out (for the scientist's own checking; a participant
 * could game it); "later" waits for RETURN or Proceed, then freezes the
 * typed number, crosses out its wrong digits, shows the precision, and
 * waits for a second RETURN or Proceed; "never" shows nothing.
 *
 * Results CSV columns: reportedRGBBits, reportsAtLeast10BitsPerChannel,
 * reportsHDRCapability (browser hints — written for every experiment by
 * recordDisplayBitDepthHints), displayPrecisionValid,
 * displayPrecisionBackground (the pedestal actually used),
 * displayPrecisionFlickerBool, displayPrecisionFlickerHz (achieved rate),
 * displayPrecisionTargetString, displayPrecisionResponse,
 * displayPrecisionDigitsCorrect (how many typed digits are right),
 * displayPrecisionBits, displayPrecisionLsb, screenDitherLsb, and the full
 * displayPrecisionTest JSON. The final pipeline state (including the chosen
 * ditherLsb) also lands in the screenColorPipeline column.
 *
 * Simulated runs (simulateParticipantBool) auto-submit the two brightest
 * levels' digits after a short delay — the deterministic 8-bit answer, so
 * the dither keeps its compiled 1/255 default and unattended e2e runs
 * never block — and, when the result is shown "later", move on from it the
 * same way. e2e can also drive the page via
 * window.__EEdisplayPrecisionSubmit.
 */

import * as visual from "../psychojs/src/visual/index.js";
import * as util from "../psychojs/src/util/index.js";
import { PIXI } from "../psychojs/src/util/Pixi.js";
import {
  getColorPipelineReport,
  readDrawingBufferRect,
  setDitherLsb,
  suspendDither,
  resumeDither,
  syncTextColorFilter,
} from "../psychojs/src/util/ColorPipeline.js";
import { resolveScreenMeasurePrecision } from "./screenColorPipeline.js";
import { readi18nPhrases } from "./readPhrases.js";
import { renderMarkdown } from "./markdownInline.js";
import { simulateActive } from "./simulatedState";
import {
  DEFAULT_FLICKER_HZ,
  DEFAULT_PRECISION_SHOW,
  DISPLAY_PRECISION_LEVELS,
  PEDESTAL_CODE,
  digitsPerLevelForMode,
  browserBitDepthHints,
  fillMeasuredPrecision,
  flickerPhaseAt,
  isOnCodeGrid,
  parseFlickerHz,
  parsePrecisionBackground,
  parsePrecisionShow,
  randomTargetDigits,
  scoreDisplayPrecisionResponse,
  toAsciiDigits,
} from "./displayPrecisionScoring.js";
import {
  fitPrecisionLayout,
  placePrecisionLabels,
  precisionNumberRects,
} from "./displayPrecisionLayout.js";
import { holdFaceTracking } from "./faceTrackingHold.js";

// Preferred digit height: 216 pt at the CSS reference density of
// 96 px/inch (1 pt = 4/3 px). The height actually used is the largest that
// lets the number fit beside its label and both numbers fit between the
// instructions and the buttons (fitPrecisionLayout).
const DIGIT_HEIGHT_PX = 288;
// Smallest digit height. Below this the page overflows instead.
const DIGIT_HEIGHT_MIN_PX = 48;
// Space kept free at the left and right edges of the canvas.
const DIGIT_SIDE_MARGIN_PX = 48;
// Space kept free at the bottom edge of the canvas.
const BOTTOM_MARGIN_PX = 24;
// Widely available font, bold. Arial's digits share one (tabular) advance
// width, so digits set one per slot line up like a single typed number.
const FONT_FAMILY = "Arial, Helvetica, sans-serif";
// Instructions, labels and the result, in rem: double the former 1.25.
// Eased down on a small canvas, never below MIN_TEXT_PX.
const TEXT_REM = 2.5;
const MIN_TEXT_PX = 12;
// The mark under the next digit to type: how far below the baseline it
// ends. Steady and dim, so that it does not draw the eye from the faint
// number just above it.
const CARET_ZONE_PX = 16;
// A static page is redrawn this often, in case something else drew on the
// canvas.
const KEEP_ALIVE_MS = 250;
// A second RETURN this soon after the result appears is taken for a key
// bounce or a double click, not for "I have read it".
const REVIEW_GUARD_MS = 350;

const UI_FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
// Dim text (dark adaptation: no bright chrome on this page).
const TEXT_COLOR = "#aaa";
const TYPED_COLOR = "#fff";
const WRONG_COLOR = "#f0392b";
const SVG_NS = "http://www.w3.org/2000/svg";

// The gray pedestal the digits sit on comes from the experiment-wide
// parameter _screenMeasurePrecisionBackground (resolved by
// screenColorPipeline.resolveScreenMeasurePrecisionBackground, passed in as
// `background`). Its default, float16(1/3) = 0.333251953125, is
// PEDESTAL_CODE, defined with its full rationale (off the sRGB toe, on the
// 8- and 10-bit code grids, float16-exact) in displayPrecisionScoring.js —
// shared with the ColorCAL transfer-function test (Test 9), which measures
// exactly these codes with a photometer.

const PAGE_ID = "display-precision-test-page";

// English fallbacks for phrase sets that predate these keys
// (readi18nPhrases throws on unknown names).
const FALLBACK_INSTRUCTIONS =
  "Type the very faint number into the space below it. Then press **Return** or click **Proceed**.";
const FALLBACK_LOOK_HERE = "Look here:";
const FALLBACK_TYPE_HERE = "Type here (or click below):";
const FALLBACK_PROCEED = "Proceed";
const FALLBACK_RESULT =
  "Thank you. With your help, the screen achieved [[NN]] bits per channel.";

const phraseOrFallback = (name, lang, fallback) => {
  try {
    const phrase = readi18nPhrases(name, lang);
    if (typeof phrase === "string" && phrase.trim()) return phrase;
  } catch (e) {
    // Phrase (or language) not in this experiment's phrase set.
  }
  return fallback;
};

/** [0,1] RGB triplet → the "rgb(...)" string EasyEyes feeds to util.Color,
 * keeping full float precision (same convention as colorPipelineProbe). */
const rgbString = ([r, g, b]) => `rgb(${r * 255},${g * 255},${b * 255})`;

/**
 * The test mode requested by _screenMeasurePrecision: "test1Digit" or
 * "test2Digits", or null when the experiment assumes 8-bit precision
 * (assume8Bit, the default — also the fallback for experiments served with
 * a glossary that predates the parameter).
 */
export const displayPrecisionTestMode = (paramReader) => {
  const mode = resolveScreenMeasurePrecision(paramReader);
  return mode === "test1Digit" || mode === "test2Digits" ? mode : null;
};

/**
 * Write the browser's bit-depth hints into the study results — for EVERY
 * experiment, tested or not (they cost nothing and contextualize any
 * precision measurement). Names follow the hint sources:
 *   reportedRGBBits                = screen.colorDepth
 *   reportsAtLeast10BitsPerChannel = matchMedia("(min-color: 10)").matches
 *   reportsHDRCapability           = matchMedia("(dynamic-range: high)").matches
 */
export const recordDisplayBitDepthHints = (psychoJS) => {
  const hints = browserBitDepthHints();
  try {
    psychoJS.experiment.addData("reportedRGBBits", hints.reportedRGBBits);
    psychoJS.experiment.addData(
      "reportsAtLeast10BitsPerChannel",
      hints.reportsAtLeast10BitsPerChannel,
    );
    psychoJS.experiment.addData(
      "reportsHDRCapability",
      hints.reportsHDRCapability,
    );
  } catch (e) {
    // ExperimentHandler unavailable; the hints remain in the console.
  }
  console.info("[EasyEyes display precision] browser bit-depth hints", hints);
  return hints;
};

/**
 * The digits of the stimulus font as fractions of the font size: how far
 * one digit advances the pen (the widest of the ten, though Arial's are all
 * alike), and how far the ink of the ten reaches above and below the
 * baseline. Measured with the same canvas font machinery PIXI rasterizes
 * with; typical Arial values when measurement is unavailable (non-browser).
 */
const measureDigitsPerEm = () => {
  const perEm = { advance: 0.556, inkAscent: 0.72, inkDescent: 0.02 };
  try {
    const SIZE = 1000;
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.font = `bold ${SIZE}px ${FONT_FAMILY}`;
    let advance = 0;
    let ascent = 0;
    let descent = 0;
    for (const digit of "0123456789") {
      const m = ctx.measureText(digit);
      advance = Math.max(advance, m.width);
      ascent = Math.max(ascent, m.actualBoundingBoxAscent);
      descent = Math.max(descent, m.actualBoundingBoxDescent);
    }
    if (Number.isFinite(advance) && advance > 0) perEm.advance = advance / SIZE;
    if (Number.isFinite(ascent) && ascent > 0) {
      perEm.inkAscent = ascent / SIZE;
      perEm.inkDescent =
        Number.isFinite(descent) && descent > 0 ? descent / SIZE : 0;
    }
  } catch (e) {
    /* keep the typical values */
  }
  return perEm;
};

const el = (tag, style = {}, text = "") => {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  if (text) node.textContent = text;
  return node;
};

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// Dim button chrome (dark adaptation: no bright UI on this page).
const dimButtonStyle = {
  background: "#222",
  color: "#aaa",
  border: "1px solid #555",
  borderRadius: "6px",
  cursor: "pointer",
  pointerEvents: "auto",
};

/** A red X the size of one digit, for a wrong typed digit. */
const makeWrongMark = () => {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("preserveAspectRatio", "none");
  Object.assign(svg.style, {
    position: "absolute",
    left: "0",
    display: "none",
    overflow: "visible",
    pointerEvents: "none",
  });
  for (const [x1, x2] of [
    [12, 88],
    [88, 12],
  ]) {
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", x1);
    line.setAttribute("y1", 3);
    line.setAttribute("x2", x2);
    line.setAttribute("y2", 97);
    line.setAttribute("stroke", WRONG_COLOR);
    line.setAttribute("stroke-linecap", "round");
    // Keep the stroke the same width however the X is stretched.
    line.setAttribute("vector-effect", "non-scaling-stroke");
    svg.appendChild(line);
  }
  return svg;
};

/**
 * Mount the response UI and return its handle. The page is transparent —
 * the fading number lives on the PsychoJS canvas beneath — and deliberately
 * DIM so it does not fight the participant's dark adaptation.
 *
 * It holds the instructions, the two labels, the typed number (one slot per
 * target digit, in the stimulus font), the result line, the digit buttons
 * 0…9 with ⌫, and Proceed. `layout(canvasRect)` sizes and places all of it
 * on the canvas and returns where the target number must be drawn; call it
 * again when the canvas changes size. Everything is anchored to the CANVAS
 * rect (not the viewport): in a fullscreen run the two coincide, but in
 * windowed/debug/simulated runs the canvas may not fill the viewport.
 *
 * The numbers and the digit buttons are always LTR — numbers are written
 * left to right in every supported language — while the instructions,
 * labels and result follow their language's direction (dir=auto).
 *
 * `score(typed)` is scoreDisplayPrecisionResponse bound to the target, which
 * the UI never sees. `response` resolves with the typed digits when the
 * participant is done: on RETURN or Proceed, or, when show is "later", on
 * the second one (the first freezes the number and shows the result).
 *
 * @returns {{response: Promise<string>, layout: Function, remove: Function}}
 */
const mountResponseUi = ({
  targetLength,
  show,
  score,
  instructionsHtml,
  lookHereLabel,
  typeHereLabel,
  proceedLabel,
  resultPhrase,
  autoSubmitText,
}) => {
  let typed = "";
  // "typing" → ("review", when show is "later" →) "done"
  let stage = "typing";
  let reviewSince = 0;
  let advancePx = 0;
  let resolveResponse;
  const response = new Promise((resolve) => {
    resolveResponse = resolve;
  });

  const page = el("div", {
    position: "fixed",
    inset: "0",
    zIndex: "99990",
    background: "transparent",
    pointerEvents: "none",
    // Shown by the first layout().
    visibility: "hidden",
  });
  page.id = PAGE_ID;
  page.dataset.eeDisplayPrecisionPage = "";

  const textStyle = {
    position: "absolute",
    color: TEXT_COLOR,
    background: "transparent",
    fontFamily: UI_FONT,
  };

  const instructions = el("div", {
    ...textStyle,
    lineHeight: "1.35",
    textAlign: "center",
    pointerEvents: "auto",
  });
  // Translated phrase; **bold** marks key/button names. RTL languages lay
  // the sentence out RTL.
  instructions.dir = "auto";
  instructions.innerHTML = instructionsHtml;
  page.appendChild(instructions);

  // Each label ends at the number it refers to.
  const makeLabel = (text) => {
    const label = el("div", {
      ...textStyle,
      lineHeight: "1.25",
      textAlign: "right",
      pointerEvents: "none",
    });
    label.dir = "auto";
    label.textContent = text;
    page.appendChild(label);
    return label;
  };
  const lookHere = makeLabel(lookHereLabel);
  lookHere.dataset.eeDisplayPrecisionLookHere = "";
  const typeHere = makeLabel(typeHereLabel);
  typeHere.dataset.eeDisplayPrecisionTypeHere = "";

  // The typed number: one slot per target digit, so that a typed digit sits
  // under its target digit whatever the font's kerning would do.
  const typedRow = el("div", {
    position: "absolute",
    color: TYPED_COLOR,
    fontFamily: FONT_FAMILY,
    fontWeight: "bold",
    whiteSpace: "nowrap",
    pointerEvents: "none",
    userSelect: "none",
  });
  typedRow.dir = "ltr";
  typedRow.dataset.eeDisplayPrecisionTyped = "";
  const slots = [];
  for (let i = 0; i < targetLength; i++) {
    const slot = el("div", {
      position: "absolute",
      top: "0",
      textAlign: "center",
    });
    slot.dataset.eeDisplayPrecisionSlot = String(i);
    const digit = el("span");
    const mark = makeWrongMark();
    slot.append(digit, mark);
    typedRow.appendChild(slot);
    slots.push({ slot, digit, mark });
  }
  const caret = el("div", {
    position: "absolute",
    background: TEXT_COLOR,
    borderRadius: "2px",
  });
  typedRow.appendChild(caret);
  page.appendChild(typedRow);

  // Typing goes to an invisible field: a real one, so that every keyboard,
  // input method and paste delivers its digits. The slots show them.
  const input = el("input", {
    position: "absolute",
    left: "0",
    top: "0",
    width: "1px",
    height: "1px",
    margin: "0",
    padding: "0",
    border: "0",
    opacity: "0",
    fontSize: "16px",
    pointerEvents: "none",
  });
  input.type = "text";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.inputMode = "numeric";
  input.dir = "ltr";
  input.setAttribute("aria-label", typeHereLabel);
  input.dataset.eeDisplayPrecisionInput = "";
  page.appendChild(input);

  // Under the typed number: the result line, then the digit buttons and
  // Proceed, which share a line when the canvas is wide enough.
  const below = el("div", { position: "absolute", pointerEvents: "none" });
  const result = el("div", {
    color: TEXT_COLOR,
    fontFamily: UI_FONT,
    lineHeight: "1.35",
    textAlign: "left",
  });
  result.dir = "auto";
  result.dataset.eeDisplayPrecisionResult = "";
  if (show !== "never") below.appendChild(result);
  const controls = el("div", {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
  });
  below.appendChild(controls);
  page.appendChild(below);

  const render = () => {
    const marking = show === "now" || stage === "review";
    const scored = marking ? score(typed) : null;
    for (let i = 0; i < slots.length; i++) {
      const wrong = marking && i < typed.length && !scored.digitRight[i];
      slots[i].digit.textContent = typed[i] ?? "";
      slots[i].mark.style.display = wrong ? "block" : "none";
      if (wrong) slots[i].slot.dataset.eeDisplayPrecisionWrong = "";
      else delete slots[i].slot.dataset.eeDisplayPrecisionWrong;
    }
    const editing = stage === "typing";
    caret.style.display =
      editing && typed.length < targetLength ? "block" : "none";
    caret.style.left = `${(typed.length + 0.1) * advancePx}px`;
    result.textContent =
      scored && scored.effectiveBits
        ? fillMeasuredPrecision(resultPhrase, scored.effectiveBits)
        : "";
    for (const button of padButtons) {
      button.disabled = !editing;
      button.style.opacity = editing ? "1" : "0.35";
      button.style.cursor = editing ? "pointer" : "default";
    }
    typedRow.dataset.value = typed;
    page.dataset.eeDisplayPrecisionStage = stage;
  };

  const setTyped = (value) => {
    if (stage !== "typing") return;
    typed = toAsciiDigits(value).slice(0, targetLength);
    render();
  };

  const finish = () => {
    if (stage === "done") return;
    stage = "done";
    try {
      delete window.__EEdisplayPrecisionSubmit;
    } catch (e) {
      /* ignore */
    }
    resolveResponse(typed);
  };

  // RETURN or Proceed. `force` skips the key-bounce guard (simulation, e2e).
  const proceedNow = ({ force = false } = {}) => {
    if (stage === "typing") {
      // "later": freeze the number and show how it did. With nothing typed
      // there is nothing to show.
      if (show === "later" && typed.length > 0) {
        stage = "review";
        reviewSince = performance.now();
        render();
        return;
      }
      finish();
    } else if (stage === "review") {
      if (!force && performance.now() - reviewSince < REVIEW_GUARD_MS) return;
      finish();
    }
  };

  // On-screen digits 0…9 plus ⌫, as on the crowding-response screen, so
  // the test works on computers with non-Latin keyboards. ⌫ (erase left)
  // is language-neutral; there is no translated Delete phrase.
  const digitRow = el("div", { display: "flex", pointerEvents: "auto" });
  digitRow.dir = "ltr";
  const padButtons = [];
  const digitButton = (label) => {
    const button = el(
      "button",
      {
        ...dimButtonStyle,
        padding: "8px 0",
        fontFamily: FONT_FAMILY,
        fontWeight: "bold",
        lineHeight: "1.2",
      },
      label,
    );
    // Keep the input focused: a plain click would steal focus on
    // mousedown and bounce it back through the blur guard.
    button.addEventListener("mousedown", (e) => e.preventDefault());
    padButtons.push(button);
    digitRow.appendChild(button);
    return button;
  };
  for (let d = 0; d <= 9; d++) {
    const button = digitButton(String(d));
    button.dataset.eeDisplayPrecisionDigit = String(d);
    button.addEventListener("click", () => {
      setTyped(typed + String(d));
      input.focus();
    });
  }
  const deleteButton = digitButton("⌫");
  deleteButton.dataset.eeDisplayPrecisionDelete = "";
  deleteButton.setAttribute("aria-label", "Delete");
  deleteButton.addEventListener("click", () => {
    setTyped(typed.slice(0, -1));
    input.focus();
  });
  controls.appendChild(digitRow);

  const proceed = el(
    "button",
    { ...dimButtonStyle, padding: "10px 24px", fontSize: "1.1rem" },
    proceedLabel,
  );
  proceed.dataset.eeDisplayPrecisionProceed = "";
  proceed.addEventListener("mousedown", (e) => e.preventDefault());
  proceed.addEventListener("click", () => {
    proceedNow();
    input.focus();
  });
  controls.appendChild(proceed);

  // Keep the response digits out of the experiment's own key listeners
  // (PsychoJS event manager, escape handling): stop propagation here, and
  // the caller clears the PsychoJS event buffer after the page closes.
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      // Not a held key: one press, one step.
      if (!e.repeat) proceedNow();
    } else if (e.key === "Backspace" || e.key === "Delete") {
      e.preventDefault();
      setTyped(typed.slice(0, -1));
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing) {
      // A digit key, in any script. ("F1" is not one: one character only.)
      const digit = [...e.key].length === 1 ? toAsciiDigits(e.key) : "";
      if (digit.length === 1) {
        e.preventDefault();
        setTyped(typed + digit);
      }
    }
  });
  input.addEventListener("keyup", (e) => e.stopPropagation());
  // Whatever reaches the field some other way: an input method, a paste,
  // an on-screen keyboard.
  input.addEventListener("input", () => {
    const arrived = toAsciiDigits(input.value);
    input.value = "";
    if (arrived) setTyped(typed + arrived);
  });
  // Typing is this page's whole point: reclaim focus if a stray click on
  // the canvas steals it (button clicks still land — click fires after
  // the refocus timeout, and the buttons suppress mousedown focus theft).
  input.addEventListener("blur", () =>
    setTimeout(() => {
      if (stage !== "done" && document.body.contains(input)) input.focus();
    }, 0),
  );

  /** The widest line of a label as it wraps now, and the label's height. */
  const measureLabel = (label, fontPx, maxWidthPx) => {
    label.style.fontSize = `${fontPx}px`;
    label.style.width = "";
    label.style.maxWidth = `${maxWidthPx}px`;
    const range = document.createRange();
    range.selectNodeContents(label);
    const lines = [...range.getClientRects()];
    const width = lines.length
      ? Math.max(...lines.map((r) => r.right)) -
        Math.min(...lines.map((r) => r.left))
      : label.offsetWidth;
    return { width, height: label.offsetHeight };
  };

  /**
   * Size and place everything for a canvas at `canvasRect` (viewport
   * coordinates), and return the layout of the target number, in canvas
   * coordinates (see fitPrecisionLayout).
   */
  const layout = (canvasRect) => {
    const W = canvasRect.width;
    const H = canvasRect.height;
    const rem =
      parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const sidePx = Math.round(Math.min(DIGIT_SIDE_MARGIN_PX, W * 0.04));
    const topMarginPx = Math.round(clamp(H * 0.03, 8, 40));
    const bottomMarginPx = Math.round(clamp(H * 0.025, 8, BOTTOM_MARGIN_PX));
    // The full text size on any canvas of about 1330 × 770 px or more.
    const textPx = Math.max(
      MIN_TEXT_PX,
      Math.min(TEXT_REM * rem, W * 0.03, H * 0.052),
    );
    const perEm = measureDigitsPerEm();

    const instructionsWidthPx = Math.min(W - 2 * sidePx, 34 * textPx);
    Object.assign(instructions.style, {
      fontSize: `${textPx}px`,
      width: `${instructionsWidthPx}px`,
      left: `${Math.round(canvasRect.left + (W - instructionsWidthPx) / 2)}px`,
      top: `${Math.round(canvasRect.top + topMarginPx)}px`,
    });
    const topPx =
      topMarginPx + instructions.offsetHeight + Math.round(0.6 * textPx);

    // The buttons follow the text size.
    const padFontPx = Math.round(clamp(0.9 * textPx, 16, 36));
    for (const button of padButtons) {
      button.style.fontSize = `${padFontPx}px`;
      button.style.minWidth = `${Math.round(1.55 * padFontPx)}px`;
    }
    digitRow.style.gap = `${Math.round(clamp(padFontPx / 4.5, 3, 8))}px`;
    controls.style.gap = `${Math.round(0.3 * textPx)}px ${Math.round(
      0.6 * textPx,
    )}px`;
    result.style.fontSize = `${textPx}px`;
    result.style.marginBottom = `${Math.round(0.3 * textPx)}px`;
    const belowGapPx = Math.round(0.35 * textPx);

    /** Height of the block under the typed number, at this width. */
    const measureBelow = (widthPx) => {
      below.style.width = `${widthPx}px`;
      // Reserve the result line at its tallest, so that nothing moves when
      // the result appears.
      result.style.minHeight = "";
      result.textContent = fillMeasuredPrecision(resultPhrase, 12);
      result.style.minHeight = `${result.offsetHeight}px`;
      return below.offsetHeight;
    };

    // The label column, the digit size and the width left for the block
    // under the numbers depend on each other, so settle them in a few
    // passes. Labels start at the text size and shrink only if the lower
    // one would run off the canvas.
    let labelPx = textPx;
    let fit = null;
    let previous = null;
    let labels = null;
    let labelWidthPx = 0;
    let belowLeftPx = sidePx;
    for (let pass = 0; pass < 16; pass++) {
      const labelMaxPx = Math.max(5 * labelPx, Math.min(0.2 * W, 9 * labelPx));
      const look = measureLabel(lookHere, labelPx, labelMaxPx);
      const type = measureLabel(typeHere, labelPx, labelMaxPx);
      labelWidthPx = Math.ceil(Math.max(look.width, type.width)) + 1;
      const labelGapPx = Math.round(0.5 * labelPx);
      const numberLeftPx = previous
        ? previous.numberLeftPx
        : sidePx + labelWidthPx + labelGapPx;
      // Start under the number, unless the buttons need more room.
      belowLeftPx = Math.max(
        sidePx,
        Math.min(numberLeftPx, W - sidePx - digitRow.offsetWidth),
      );
      const belowHeightPx = measureBelow(W - sidePx - belowLeftPx);
      fit = fitPrecisionLayout({
        canvasWidthPx: W,
        canvasHeightPx: H,
        digitCount: targetLength,
        advancePerEm: perEm.advance,
        inkAscentPerEm: perEm.inkAscent,
        inkDescentPerEm: perEm.inkDescent,
        labelWidthPx,
        labelGapPx,
        topPx,
        belowPx: CARET_ZONE_PX + belowGapPx + belowHeightPx + bottomMarginPx,
        sideMarginPx: sidePx,
        maxDigitHeightPx: DIGIT_HEIGHT_PX,
        minDigitHeightPx: DIGIT_HEIGHT_MIN_PX,
      });
      labels = placePrecisionLabels({
        layout: fit,
        lookHeightPx: look.height,
        typeHeightPx: type.height,
        gapPx: Math.round(0.2 * labelPx),
      });
      if (labels.typeBottomPx > H - bottomMarginPx && labelPx > MIN_TEXT_PX) {
        labelPx = Math.max(MIN_TEXT_PX, labelPx * 0.9);
        previous = null;
        continue;
      }
      const settled =
        previous !== null &&
        fit.digitHeightPx === previous.digitHeightPx &&
        Math.abs(fit.numberLeftPx - previous.numberLeftPx) < 0.5;
      if (settled) break;
      previous = fit;
    }

    const h = fit.digitHeightPx;
    advancePx = fit.advancePx;
    for (const [label, labelTopPx] of [
      [lookHere, labels.lookTopPx],
      [typeHere, labels.typeTopPx],
    ])
      Object.assign(label.style, {
        maxWidth: "",
        width: `${labelWidthPx}px`,
        left: `${Math.round(canvasRect.left + fit.labelLeftPx)}px`,
        top: `${Math.round(canvasRect.top + labelTopPx)}px`,
      });

    // The typed number: single line spacing, so a line is one font size
    // tall. Find where the font puts its baseline in such a line, and hang
    // the line so that the baseline lands one font size below the target's.
    Object.assign(typedRow.style, {
      fontSize: `${h}px`,
      lineHeight: `${h}px`,
      width: `${fit.numberWidthPx}px`,
      height: `${h}px`,
      left: `${canvasRect.left + fit.numberLeftPx}px`,
    });
    const probeLine = el("div", {
      position: "absolute",
      left: "0",
      top: "0",
      visibility: "hidden",
    });
    const probe = el("span", {
      display: "inline-block",
      width: "0",
      height: "0",
      verticalAlign: "baseline",
    });
    probeLine.append(probe, "0");
    typedRow.appendChild(probeLine);
    const baselineInLinePx =
      probe.getBoundingClientRect().bottom -
      probeLine.getBoundingClientRect().top;
    probeLine.remove();
    typedRow.style.top = `${
      canvasRect.top + fit.typedBaselinePx - baselineInLinePx
    }px`;
    const strokePx = Math.max(3, Math.round(0.04 * h));
    slots.forEach(({ slot, mark }, i) => {
      Object.assign(slot.style, {
        left: `${i * advancePx}px`,
        width: `${advancePx}px`,
        height: `${h}px`,
      });
      // The X covers the digit's ink.
      Object.assign(mark.style, {
        top: `${baselineInLinePx - fit.inkAscentPx}px`,
        width: `${advancePx}px`,
        height: `${fit.inkAscentPx}px`,
      });
      for (const line of mark.children)
        line.setAttribute("stroke-width", strokePx);
    });
    const caretThickPx = Math.max(3, Math.round(0.015 * h));
    Object.assign(caret.style, {
      top: `${baselineInLinePx + CARET_ZONE_PX - caretThickPx}px`,
      width: `${0.8 * advancePx}px`,
      height: `${caretThickPx}px`,
    });

    Object.assign(below.style, {
      left: `${Math.round(canvasRect.left + belowLeftPx)}px`,
      top: `${Math.round(
        canvasRect.top + fit.belowTopPx + CARET_ZONE_PX + belowGapPx,
      )}px`,
    });

    render();
    const geometry = {
      ...fit,
      canvasLeftPx: canvasRect.left,
      canvasTopPx: canvasRect.top,
      canvasWidthPx: W,
      canvasHeightPx: H,
      textPx,
      labelPx,
      labelWidthPx,
    };
    // For e2e: where the page put things.
    page.dataset.eeDisplayPrecisionGeometry = JSON.stringify(geometry);
    page.style.visibility = "visible";
    if (stage !== "done") input.focus();
    return geometry;
  };

  document.body.appendChild(page);

  // e2e hook: type `text` (if given) and press RETURN. When the result is
  // shown "later", a second call moves on from it.
  window.__EEdisplayPrecisionSubmit = (text) => {
    if (typeof text === "string") setTyped(text);
    proceedNow({ force: true });
  };

  // Simulated participant: deterministic auto-response after a short
  // delay (long enough for e2e to observe the mounted page), and the same
  // delay again on the result, when it is shown "later".
  if (typeof autoSubmitText === "string") {
    const act = () => {
      if (stage === "done") return;
      if (stage === "typing") setTyped(autoSubmitText);
      proceedNow({ force: true });
      if (stage === "review") setTimeout(act, 600);
    };
    setTimeout(act, 600);
  }

  return { response, layout, remove: () => page.remove() };
};

/** Baseline of a drawn digit stim, in canvas y (CSS px down from the top). */
const baselineOf = (stim) => {
  const text = stim._pixi;
  const { ascent } = PIXI.TextMetrics.measureFont(text.style.toFontString());
  return text.getBounds().y + (text.style.padding || 0) + ascent;
};

/**
 * Draw the target number at `layout` and return the scene that shows it:
 * setPhase(0 | 1) picks the frame (1 = digit and cell colors exchanged, when
 * flickering), render() puts it on the canvas, destroy() frees it.
 *
 * The digits are TextStims, so their color takes the float text path that
 * experiment text takes. Each frame is drawn once into a float16 texture
 * that covers the number (everything else on the canvas is the plain
 * pedestal, which is the renderer's clear color), and render() then draws
 * only that texture: see DRAWING at the top of this file. `prerendered` is
 * false when the textures did not reproduce the live rendering exactly, or
 * could not be made; the scene then renders live, as it always used to.
 *
 * @param {object} p
 * @param {object} p.win - the PsychoJS Window
 * @param {object} p.layout - from the response UI's layout()
 * @param {string} p.targetString
 * @param {number} p.digitsPerLevel
 * @param {number} p.pedestal
 * @param {boolean} p.flickerEnabled
 * @returns {{prerendered: boolean, setPhase: Function, render: Function,
 *   destroy: Function}}
 */
const buildScene = ({
  win,
  layout,
  targetString,
  digitsPerLevel,
  pedestal,
  flickerEnabled,
}) => {
  const renderer = win._renderer;
  const root = win._rootContainer;
  const [W, H] = win.size;
  const resolution = renderer.resolution || 1;
  const gray = (code) => new util.Color(rgbString([code, code, code]));
  const pedestalColor = gray(pedestal);
  const { cells: cellRects, strip } = precisionNumberRects({
    layout,
    digitCount: targetString.length,
    resolution,
    canvasWidthPx: W,
    canvasHeightPx: H,
  });

  // Canvas coordinates (y down from the top edge) → PsychoJS pix (origin at
  // the center, y up).
  const toPix = (x, y) => [x - W / 2, H / 2 - y];

  const digits = [];
  const stepColors = [];
  const cells = [];
  let live = true;
  const releaseLive = () => {
    if (!live) return;
    live = false;
    for (const stim of digits) {
      try {
        stim.release();
      } catch (e) {
        /* ignore */
      }
    }
    for (const cell of cells) {
      const filters = cell.filters ? cell.filters.slice() : [];
      if (cell.parent) cell.parent.removeChild(cell);
      cell.filters = null;
      cell.destroy();
      for (const filter of filters) {
        try {
          filter.destroy();
        } catch (e) {
          /* already destroyed */
        }
      }
    }
  };

  try {
    for (let i = 0; i < targetString.length; i++) {
      const v = DISPLAY_PRECISION_LEVELS[Math.floor(i / digitsPerLevel)].value;
      // One precision-LSB above the pedestal: if the display resolves this
      // code step, the digit is one code brighter than the field and faintly
      // visible; if not, it quantizes back to the pedestal and vanishes.
      const stepColor = gray(pedestal + v);
      const stim = new visual.TextStim({
        win,
        name: `displayPrecisionDigit-${i}`,
        text: targetString[i],
        font: FONT_FAMILY,
        bold: true,
        units: "pix",
        height: layout.digitHeightPx,
        pos: toPix(
          layout.numberLeftPx + (i + 0.5) * layout.advancePx,
          layout.targetBaselinePx,
        ),
        color: stepColor,
        wrapWidth: Infinity,
        autoLog: false,
      });
      digits.push(stim);
      stepColors.push(stepColor);
      stim.setAutoDraw(true);
    }
    // A stim is placed by the center of its box, and the layout is in
    // baselines: move the digits so that their baseline is the layout's.
    const downPx = layout.targetBaselinePx - baselineOf(digits[0]);
    for (const stim of digits) {
      stim.setPos([stim.pos[0], stim.pos[1] - downPx]);
      stim.draw();
    }

    // Flicker cells: the "background" half of each digit's color exchange.
    // White rectangles under the digits, colored by the float filter that
    // colors the text, so their color is as exact as the digit's.
    if (flickerEnabled) {
      const under = root.getChildIndex(digits[0]._pixi);
      cellRects.forEach((rect, i) => {
        const cell = new PIXI.Sprite(PIXI.Texture.WHITE);
        cells.push(cell);
        cell.name = `displayPrecisionCell-${i}`;
        cell.position.set(rect.x - W / 2, H / 2 - (rect.y + rect.height));
        cell.width = rect.width;
        cell.height = rect.height;
        syncTextColorFilter(cell, stepColors[i], 1);
        cell.visible = false;
        root.addChildAt(cell, under);
      });
    }
  } catch (e) {
    // Leave nothing half-drawn on the canvas.
    releaseLive();
    throw e;
  }

  // Phase 0: each digit carries its step and the cells are absent (the
  // ordinary display). Phase 1: the two colors exchanged. With the float
  // color path a color change is a uniform write — no re-rasterization.
  const applyPhase = (phase) => {
    for (let i = 0; i < digits.length; i++) {
      digits[i].setColor(phase ? pedestalColor : stepColors[i]);
      if (cells[i]) cells[i].visible = phase === 1;
    }
  };

  const phases = flickerEnabled ? [0, 1] : [0];
  const textures = [];
  const sprites = [];
  let stage = null;
  const showSprite = (phase) => {
    sprites.forEach((sprite, p) => {
      sprite.visible = p === phase;
    });
  };
  const releaseCopies = () => {
    for (const sprite of sprites.splice(0)) sprite.destroy();
    for (const texture of textures.splice(0)) texture.destroy(true);
    if (stage) stage.destroy();
    stage = null;
  };

  let prerendered = false;
  try {
    // Draw each frame once, by the live path, into its own float16
    // texture: the part of the scene inside the strip, pixel for pixel.
    for (const phase of phases) {
      applyPhase(phase);
      const texture = PIXI.RenderTexture.create({
        width: strip.width,
        height: strip.height,
        resolution,
        type: PIXI.TYPES.HALF_FLOAT,
        scaleMode: PIXI.SCALE_MODES.NEAREST,
      });
      textures.push(texture);
      renderer.render(root, {
        renderTexture: texture,
        clear: true,
        transform: new PIXI.Matrix(1, 0, 0, 1, -strip.x, -strip.y),
      });
    }
    stage = new PIXI.Container();
    for (const texture of textures) {
      const sprite = new PIXI.Sprite(texture);
      sprite.position.set(strip.x, strip.y);
      stage.addChild(sprite);
      sprites.push(sprite);
    }

    // Trust the copies only if they reproduce the live rendering on this
    // computer, value for value: across the middle of the digits, along the
    // strip's top and bottom rows, and just outside the strip (where the
    // copy relies on the clear color).
    const gl = renderer.gl;
    const row = (y) => {
      const x = Math.round(strip.x * resolution);
      const width = Math.max(1, Math.round(strip.width * resolution));
      const fromTop = Math.round(y * resolution);
      return readDrawingBufferRect(
        gl,
        x,
        gl.drawingBufferHeight - 1 - fromTop,
        width,
        1,
      );
    };
    const onePx = 1 / resolution;
    const rows = [
      layout.targetBaselinePx - layout.inkAscentPx / 2,
      strip.y + onePx,
      strip.y + strip.height - 2 * onePx,
      strip.y >= 2 * onePx
        ? strip.y - 2 * onePx
        : strip.y + strip.height + onePx,
    ];
    const same = (a, b) => {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    };
    prerendered = phases.every((phase) => {
      applyPhase(phase);
      renderer.render(root);
      const liveRows = rows.map(row);
      showSprite(phase);
      renderer.render(stage);
      return rows.every((y, i) => same(liveRows[i], row(y)));
    });
    if (!prerendered)
      console.warn(
        "[EasyEyes display precision] the pre-rendered number does not match the live rendering on this computer; rendering live",
      );
  } catch (e) {
    prerendered = false;
    console.warn(
      "[EasyEyes display precision] could not pre-render the number; rendering live",
      e,
    );
  }

  if (prerendered) releaseLive();
  else releaseCopies();
  const setPhase = prerendered ? showSprite : applyPhase;
  setPhase(0);

  return {
    prerendered,
    setPhase,
    render: () => {
      if (prerendered) renderer.render(stage);
      else win.render();
    },
    destroy: () => {
      releaseLive();
      releaseCopies();
    },
  };
};

/**
 * Run the visual display-precision test. Resolves with the result object
 * (also published as window.__EEdisplayPrecision and written to the
 * results CSV); resolves null when the window/renderer is unavailable.
 * Restores everything it touched (window color, page chrome, dither) even
 * on error.
 *
 * @param {{psychoJS: any, rc?: any, mode?: "test1Digit"|"test2Digits",
 *   background?: number, flicker?: boolean, flickerHz?: number,
 *   show?: "now"|"later"|"never"}} options —
 *   `background` is the resolved _screenMeasurePrecisionBackground
 *   (0…1−1/127; default PEDESTAL_CODE); `flicker`/`flickerHz` are the
 *   resolved _screenMeasurePrecisionFlickerBool/Hz (default off / 8); `show`
 *   is the resolved _screenMeasurePrecisionShow.
 */
export const showDisplayPrecisionTest = async ({
  psychoJS,
  rc,
  mode = "test1Digit",
  background = PEDESTAL_CODE,
  flicker = false,
  flickerHz = DEFAULT_FLICKER_HZ,
  show = DEFAULT_PRECISION_SHOW,
} = {}) => {
  const win = psychoJS?.window;
  if (!win || !win._renderer) {
    console.warn(
      "[EasyEyes display precision] test requested but no window/renderer; skipped",
    );
    return null;
  }

  const language = rc?.language?.value ?? "en";
  const hints = browserBitDepthHints();
  const digitsPerLevel = digitsPerLevelForMode(mode);
  const showMode = parsePrecisionShow(show) ?? DEFAULT_PRECISION_SHOW;

  // The pedestal, as the RGBA16F buffer will hold it (float16-snapped), so
  // the value recorded is the value displayed. An out-of-range or malformed
  // value falls back to the default rather than aborting the test.
  const parsedBackground = parsePrecisionBackground(background);
  const pedestal = parsedBackground ?? PEDESTAL_CODE;
  if (parsedBackground === undefined)
    console.warn(
      `[EasyEyes display precision] invalid background ${background}; using the default ${PEDESTAL_CODE}`,
    );
  const pedestalOnCodeGrid = isOnCodeGrid(pedestal);
  if (!pedestalOnCodeGrid)
    console.warn(
      `[EasyEyes display precision] background ${pedestal} is not on the 8-/10-bit code grid (0, 1/3, 2/3): on an 8-bit display, sub-8-bit digits can round up to a whole code and the measured precision may be overestimated`,
    );

  // Flicker: exchange each digit's color with its background's, at hz
  // complete cycles per second (two swaps per cycle).
  const flickerEnabled = flicker === true;
  const parsedHz = parseFlickerHz(flickerHz);
  const hz = parsedHz ?? DEFAULT_FLICKER_HZ;
  if (flickerEnabled && parsedHz === undefined)
    console.warn(
      `[EasyEyes display precision] invalid flicker rate ${flickerHz} Hz; using the default ${DEFAULT_FLICKER_HZ} Hz`,
    );

  // Float16 guard. The measurement is only trustworthy on a real RGBA16F
  // drawing buffer: without it, the sub-8-bit digit codes are quantized to
  // 8 bits in OUR backbuffer before they ever reach the display, so the
  // test would characterize the browser's buffer, not the panel — and any
  // "precision" it reported would be an artifact. _needColorFloat16Bool is
  // Chromium-122+ only, so Safari/Firefox/old Chrome land here even when the
  // scientist requested it. Refuse to run, keep the safe compiled dither
  // default, and record the reason — never publish a bogus measurement.
  const bootReport = getColorPipelineReport();
  if (!bootReport.float16Backbuffer) {
    const result = {
      mode,
      digitsPerLevel,
      pedestal,
      pedestalOnCodeGrid,
      flicker: { enabled: flickerEnabled, hz },
      show: showMode,
      valid: false,
      float16Achieved: false,
      skippedReason:
        "float16 drawing buffer unavailable (needs Chrome/Edge ≥ 122 with _needColorFloat16Bool=TRUE); kept the default dither LSB",
      hints,
      simulated: simulateActive === true,
      pipelineDuringTest: bootReport,
    };
    try {
      psychoJS.experiment.addData("displayPrecisionValid", false);
      psychoJS.experiment.addData(
        "displayPrecisionTest",
        JSON.stringify(result),
      );
    } catch (e) {
      // ExperimentHandler unavailable; result remains on window/console.
    }
    try {
      window.__EEdisplayPrecision = result;
    } catch (e) {
      /* non-browser context */
    }
    console.warn(
      `[EasyEyes display precision] ${result.skippedReason}`,
      result,
    );
    return result;
  }

  const targetString = randomTargetDigits(
    DISPLAY_PRECISION_LEVELS.length * digitsPerLevel,
  );

  // Dither OFF for the duration: it would synthesize sub-LSB steps
  // regardless of the display (we would be re-measuring our own dither).
  // Float16 stays on — it is part of the pipe under test only insofar as it
  // REMOVES the 8-bit chokepoints we control, leaving the display's own
  // quantization as the one being measured.
  const ditherWasActive = suspendDither();
  const savedColor = win._color;

  // The compatibility/calibration flow leaves the page chrome gray via the
  // easyeyes-gray-bg class (background #eee !important — it beats the inline
  // color the Window setter writes). Lift the class for the duration so the
  // area around the canvas matches the dim pedestal, not light gray.
  const grayBgWasOnBody = document.body.classList.contains("easyeyes-gray-bg");
  const grayBgWasOnHtml =
    document.documentElement.classList.contains("easyeyes-gray-bg");
  document.body.classList.remove("easyeyes-gray-bg");
  document.documentElement.classList.remove("easyeyes-gray-bg");

  // RemoteCalibrator's face model OFF the GPU for the duration: left
  // running, it takes the frames the flicker needs (see FACE TRACKING at
  // the top of this file).
  const faceTracking = holdFaceTracking(rc);

  let ui = null;
  let scene = null;
  let stopped = false;
  let rafId = 0;
  let resizeTimer = 0;
  let onResize = null;
  try {
    // Gray pedestal (_screenMeasurePrecisionBackground) through the float
    // background path; this also sets the body's inline background to the
    // same gray, and makes it the renderer's clear color. Digits are drawn
    // one code-step brighter than this pedestal (see buildScene).
    win.color = new util.Color(rgbString([pedestal, pedestal, pedestal]));
    win.render();
    win.render();

    ui = mountResponseUi({
      targetLength: targetString.length,
      show: showMode,
      score: (typed) =>
        scoreDisplayPrecisionResponse(targetString, typed, digitsPerLevel),
      // International Phrases mark emphasis (key and button names) with
      // MarkDown bold — **Return**, **Proceed** — because ALL CAPS has no
      // equivalent in non-Latin alphabets; the phrases endpoint may serve
      // them pre-converted to <strong>. renderMarkdown (the codebase-wide
      // phrase renderer) handles both.
      instructionsHtml: renderMarkdown(
        phraseOrFallback(
          "EE_typeNumberToMeasurePrecision",
          language,
          FALLBACK_INSTRUCTIONS,
        ),
      ),
      lookHereLabel: phraseOrFallback(
        "EE_LookHere",
        language,
        FALLBACK_LOOK_HERE,
      ),
      typeHereLabel: phraseOrFallback(
        "EE_TypeHere",
        language,
        FALLBACK_TYPE_HERE,
      ),
      proceedLabel: phraseOrFallback("T_proceed", language, FALLBACK_PROCEED),
      resultPhrase: phraseOrFallback(
        "EE_ShowMeasuredPrecision",
        language,
        FALLBACK_RESULT,
      ),
      // The simulated participant reports the two brightest levels — the
      // deterministic 8-bit answer, keeping the compiled 1/255 default.
      autoSubmitText: simulateActive
        ? targetString.slice(0, 2 * digitsPerLevel)
        : undefined,
    });

    // Anchor the response UI to the canvas: that is where the number is.
    // In a fullscreen run the canvas covers the viewport, so this equals
    // viewport-centering; in windowed/simulated runs it keeps the typed
    // number under the target.
    const canvasRect = () =>
      (
        win._renderer.view ?? document.querySelector("canvas")
      )?.getBoundingClientRect?.() ?? {
        left: 0,
        top: 0,
        width: window.innerWidth,
        height: window.innerHeight,
      };

    // Lay the page out for the canvas as it is now, and draw the number
    // there. Again whenever the window changes size.
    let flickerPhase = 0;
    let redraw = true;
    const build = () => {
      if (scene) scene.destroy();
      scene = null;
      scene = buildScene({
        win,
        layout: ui.layout(canvasRect()),
        targetString,
        digitsPerLevel,
        pedestal,
        flickerEnabled,
      });
      scene.setPhase(flickerPhase);
      redraw = true;
    };
    build();
    onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (stopped) return;
        try {
          build();
        } catch (e) {
          console.warn(
            "[EasyEyes display precision] could not redraw the page after the window changed size",
            e,
          );
        }
      }, 150);
    };
    window.addEventListener("resize", onResize);

    // Show the frame the clock calls for (2·hz phase changes per second,
    // so swaps are frame-quantized), drawing only when the frame changes,
    // and count the swaps to report the rate actually achieved.
    const flickerStart = performance.now();
    let flickerSwaps = 0;
    let lastRenderAt = -Infinity;
    const loop = () => {
      if (stopped) return;
      rafId = requestAnimationFrame(loop);
      if (!scene) return;
      const now = performance.now();
      if (flickerEnabled) {
        const phase = flickerPhaseAt((now - flickerStart) / 1000, hz);
        if (phase !== flickerPhase) {
          flickerPhase = phase;
          flickerSwaps++;
          scene.setPhase(phase);
          redraw = true;
        }
      }
      if (redraw || now - lastRenderAt >= KEEP_ALIVE_MS) {
        scene.render();
        lastRenderAt = now;
        redraw = false;
      }
    };
    loop();

    const pipelineDuringTest = getColorPipelineReport();

    const typed = await ui.response;

    const score = scoreDisplayPrecisionResponse(
      targetString,
      typed,
      digitsPerLevel,
    );
    // Size the noisy-bit dither to the measured output-pipe quantization
    // step. Sticky: renderer re-creations (changeResolution etc.) rebuild
    // the filter from this config value.
    setDitherLsb(score.chosenDitherLsb);

    // Achieved flicker rate: complete cycles (two swaps) per second over the
    // time the page was up. Frame-quantized swaps make this a little below
    // the request when hz does not divide the refresh rate.
    const flickerSec = (performance.now() - flickerStart) / 1000;
    const flickerInfo = {
      enabled: flickerEnabled,
      hz,
      swaps: flickerSwaps,
      hzMeasured:
        flickerEnabled && flickerSec > 0
          ? Number((flickerSwaps / 2 / flickerSec).toFixed(3))
          : null,
    };

    const result = {
      mode,
      digitsPerLevel,
      pedestal,
      pedestalOnCodeGrid,
      flicker: flickerInfo,
      show: showMode,
      rendering: scene && scene.prerendered ? "prerendered" : "live",
      faceTrackingPaused: faceTracking.held,
      valid: true,
      float16Achieved: true,
      targetString,
      levelValues: DISPLAY_PRECISION_LEVELS.map((l) => l.value),
      ...score,
      hints,
      ditherWasActive,
      simulated: simulateActive === true,
      pipelineDuringTest,
    };

    try {
      const experiment = psychoJS.experiment;
      experiment.addData("displayPrecisionValid", true);
      experiment.addData("displayPrecisionBackground", pedestal);
      experiment.addData("displayPrecisionFlickerBool", flickerEnabled);
      experiment.addData(
        "displayPrecisionFlickerHz",
        flickerEnabled ? flickerInfo.hzMeasured ?? hz : "",
      );
      experiment.addData("displayPrecisionTargetString", targetString);
      experiment.addData("displayPrecisionResponse", score.response);
      experiment.addData("displayPrecisionDigitsCorrect", score.digitsCorrect);
      experiment.addData("displayPrecisionBits", score.effectiveBits ?? "");
      experiment.addData("displayPrecisionLsb", score.effectiveLsb ?? "");
      experiment.addData("screenDitherLsb", score.chosenDitherLsb);
      experiment.addData("displayPrecisionTest", JSON.stringify(result));
    } catch (e) {
      // ExperimentHandler unavailable; result remains on window/console.
    }

    try {
      window.__EEdisplayPrecision = result;
    } catch (e) {
      /* non-browser context */
    }
    console.info(
      `[EasyEyes display precision] ${mode} target=${targetString} typed=${
        score.response
      } digitsCorrect=${score.digitsCorrect} levelsCorrect=${
        score.levelsCorrect
      } → ${
        score.effectiveBits
          ? `≥${score.effectiveBits}-bit-effective`
          : "unknown"
      } display; ditherLsb=${score.chosenDitherLsb}`,
      result,
    );
    return result;
  } finally {
    stopped = true;
    faceTracking.release();
    cancelAnimationFrame(rafId);
    clearTimeout(resizeTimer);
    if (onResize) window.removeEventListener("resize", onResize);
    try {
      delete window.__EEdisplayPrecisionSubmit;
    } catch (e) {
      /* ignore */
    }
    if (ui) ui.remove();
    if (scene) {
      try {
        scene.destroy();
      } catch (e) {
        /* ignore */
      }
    }
    try {
      win.color = savedColor;
    } catch (e) {
      /* ignore */
    }
    if (grayBgWasOnBody) document.body.classList.add("easyeyes-gray-bg");
    if (grayBgWasOnHtml)
      document.documentElement.classList.add("easyeyes-gray-bg");
    if (ditherWasActive) resumeDither();
    try {
      win.render();
      win.render();
    } catch (e) {
      /* ignore */
    }
    // Response keystrokes must not leak into the next routine's buffer.
    try {
      psychoJS.eventManager.clearEvents();
    } catch (e) {
      /* ignore */
    }
  }
};
