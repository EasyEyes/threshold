/**
 * screenColorPipeline — threshold-side wiring for the EasyEyes color
 * pipeline (psychojs/src/util/ColorPipeline.js).
 *
 * The pipeline is governed by experiment-wide (underscore) glossary
 * parameters, set by the scientist in the experiment spreadsheet:
 *
 *   _needColorSpace          ("srgb" | "display-p3", default "srgb";
 *                             formerly _screenColorSpace, still accepted)
 *   _needColorFloat16Bool    (default FALSE; formerly _screenFloat16Bool,
 *                             still accepted; needs a browser whose WebGL
 *                             drawing buffer can hold float16)
 *   _screenDitherBool        (default FALSE; works in any browser with
 *                             renderable float16 textures)
 *   _screenMeasurePrecision  ("assume8Bit" | "test1Digit" | "test2Digits",
 *                             default "assume8Bit"; resolved by
 *                             resolveScreenMeasurePrecision below and acted
 *                             on by components/displayPrecisionTest.js)
 *   _screenMeasurePrecisionBackground
 *                            (0…0.992, default 0.3333 → float16(1/3); the
 *                             gray field the test's digits sit on; resolved
 *                             by resolveScreenMeasurePrecisionBackground)
 *   _screenMeasurePrecisionFlickerBool
 *                            (default FALSE; exchange digit and background
 *                             colors repeatedly during the test)
 *   _screenMeasurePrecisionFlickerHz
 *                            (0…30, default 8; complete cycles per second)
 *   _screenMeasurePrecisionShow
 *                            ("now" | "later" | "never"; when the test shows
 *                             the participant the precision it measured)
 *
 * URL query overrides (e.g. ?_needColorSpace=display-p3&
 * _needColorFloat16Bool=TRUE&_screenDitherBool=TRUE) are honored ONLY while
 * the color instrumentation is active (?colorPipelineProbe or
 * ?colorPipelineLog): tests and manual probing need to exercise every
 * configuration against a single compiled experiment, but participant runs
 * must be controlled solely by the spreadsheet. Applied overrides are
 * console-logged, never silent.
 *
 * Must run BEFORE psychoJS.openWindow() (the WebGL context is configured at
 * window creation). After the window opens, logScreenColorPipelineReport()
 * records requested-vs-achieved state to the console, to
 * window.__EEcolorPipeline, and (when possible) to the results CSV as
 * `screenColorPipeline`. Its `detected` entry holds what the browser can
 * do (see detectedCapabilities).
 */

import {
  configureColorPipeline,
  getColorPipelineReport,
} from "../psychojs/src/util/ColorPipeline.js";
import { getGlossary } from "../parameters/glossaryRegistry";
import {
  COLOR_SPACE_NAMES,
  FLOAT16_NAMES,
  getScreenColorCapabilities,
  setColorReportRecorder,
} from "./screenColorRequirements.ts";
import {
  DEFAULT_FLICKER_HZ,
  DEFAULT_PRECISION_SHOW,
  PEDESTAL_CODE,
  parseFlickerHz,
  parsePrecisionBackground,
  parsePrecisionShow,
} from "./displayPrecisionScoring.js";

const safeGetGlossary = () => {
  try {
    return getGlossary();
  } catch (e) {
    return undefined;
  }
};

// Read an experiment-wide parameter via paramReader. The glossary-membership
// guard protects experiments served with a stale glossary that predates
// these parameters (paramReader.read throws on unknown names); such runs
// simply fall back to the pipeline-off defaults. [0] of an __ALL_BLOCKS__
// read is the first condition's value — correct for experiment-wide
// parameters, and paramReader supplies the glossary default when the
// spreadsheet leaves the column unset.
const readGlobalParam = (paramReader, name) => {
  const glossary = safeGetGlossary();
  if (!glossary || !paramReader || !(name in glossary)) return undefined;
  const value = paramReader.read(name, "__ALL_BLOCKS__");
  return Array.isArray(value) ? value[0] : value;
};

const parseBoolLike = (value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(v)) return true;
    if (["false", "0", "no", "off"].includes(v)) return false;
  }
  return undefined;
};

const parseColorSpace = (value) =>
  value === "display-p3" || value === "srgb" ? value : undefined;

const urlParam = (name) => {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.has(name) ? params.get(name) : undefined;
  } catch (e) {
    return undefined;
  }
};

const urlHas = (name) => {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.has(name) || params.has(name.toLowerCase());
  } catch (e) {
    return false;
  }
};

// URL overrides for the pipeline switches exist for the instrumentation
// workflows only (e2e tests, manual probing/photometry). colorPipelineProbe
// and colorPipelineLog themselves remain URL parameters — see
// components/colorPipelineProbe.js.
const instrumentationActive = () =>
  urlHas("colorPipelineProbe") || urlHas("colorPipelineLog");

/**
 * The in-app ColorCAL test page (components/colorPipelineTestPage.js) is
 * requested by the experiment-wide parameter _screenColorCheckBool
 * (or its URL twin, for development against experiments compiled before the
 * glossary gains the parameter). When requested, the color probe installs
 * without any URL parameter, and the _screen* URL overrides are honored so
 * the tester can re-run the same compiled experiment in every pipeline
 * configuration (e.g. the dither-off control).
 */
export const colorPipelineTestRequested = (paramReader) => {
  const fromUrl = urlParam("_screenColorCheckBool");
  if (typeof fromUrl !== "undefined")
    return fromUrl === "" || parseBoolLike(fromUrl) === true;
  return (
    parseBoolLike(readGlobalParam(paramReader, "_screenColorCheckBool")) ===
    true
  );
};

/**
 * Resolve one experiment-wide _screen* parameter: the spreadsheet value via
 * paramReader (glossary-guarded), with a URL override honored only under
 * instrumentation / the in-app test page (see instrumentationActive /
 * colorPipelineTestRequested above).
 */
const resolveScreenParam = (paramReader, name, parser) => {
  const overridesAllowed =
    instrumentationActive() || colorPipelineTestRequested(paramReader);
  if (overridesAllowed) {
    const fromUrl = urlParam(name);
    if (typeof fromUrl !== "undefined") {
      const parsed = parser(fromUrl);
      if (typeof parsed !== "undefined") {
        console.warn(
          `[EasyEyes color pipeline] ${name} = ${fromUrl} from URL override (instrumentation mode)`,
        );
        return parsed;
      }
      console.warn(
        `[EasyEyes color pipeline] ignoring invalid URL override ${name} = ${fromUrl}`,
      );
    }
  }
  const raw = readGlobalParam(paramReader, name);
  const parsed = parser(raw);
  if (typeof parsed === "undefined" && typeof raw !== "undefined" && raw !== "")
    console.warn(
      `[EasyEyes color pipeline] ignoring invalid ${name} value:`,
      raw,
    );
  return parsed;
};

/**
 * Resolve a parameter that has a new name and an old one (see NAMES in
 * screenColorRequirements.ts). A URL override under either name wins, as
 * for any _screen* parameter. Otherwise the request is in force when ANY
 * name asks for it (`asks`), since the Glossary an experiment was compiled
 * against may know only one of the names and supplies a default for each
 * name it knows.
 */
const resolveRenamedScreenParam = (paramReader, names, parser, asks) => {
  const overridesAllowed =
    instrumentationActive() || colorPipelineTestRequested(paramReader);
  if (overridesAllowed)
    for (const name of names) {
      const fromUrl = urlParam(name);
      if (typeof fromUrl === "undefined") continue;
      const parsed = parser(fromUrl);
      if (typeof parsed !== "undefined") {
        console.warn(
          `[EasyEyes color pipeline] ${name} = ${fromUrl} from URL override (instrumentation mode)`,
        );
        return parsed;
      }
      console.warn(
        `[EasyEyes color pipeline] ignoring invalid URL override ${name} = ${fromUrl}`,
      );
    }
  const values = names
    .map((name) => parser(readGlobalParam(paramReader, name)))
    .filter((value) => typeof value !== "undefined");
  return values.find(asks) ?? values[0];
};

export const configureScreenColorPipeline = (paramReader) => {
  configureColorPipeline({
    colorSpace: resolveRenamedScreenParam(
      paramReader,
      COLOR_SPACE_NAMES,
      parseColorSpace,
      (value) => value === "display-p3",
    ),
    float16Bool: resolveRenamedScreenParam(
      paramReader,
      FLOAT16_NAMES,
      parseBoolLike,
      (value) => value === true,
    ),
    ditherBool: resolveScreenParam(
      paramReader,
      "_screenDitherBool",
      parseBoolLike,
    ),
  });
};

// _screenMeasurePrecision values, normalized to the glossary's canonical
// spellings. Tolerant of the singular/plural slip (the spec text used both
// "test2Digit" and "test2Digits"); a real experiment can't reach runtime
// with an off-list value anyway, since the compiler validates against the
// glossary's categories.
const parseMeasurePrecision = (value) => {
  if (typeof value !== "string") return undefined;
  const v = value.trim().toLowerCase().replace(/s$/, "");
  if (v === "assume8bit") return "assume8Bit";
  if (v === "test1digit") return "test1Digit";
  if (v === "test2digit") return "test2Digits";
  return undefined;
};

/**
 * _screenMeasurePrecision (default assume8Bit) controls measurement of the
 * display's luminance precision: assume 8 bits, or run the perceptual
 * digit-copying test (components/displayPrecisionTest.js) with one
 * (test1Digit) or two (test2Digits) digits per precision. Resolved like the
 * other _screen* parameters: spreadsheet value (glossary-guarded, so
 * experiments served with an older glossary fall back to the default), URL
 * override only under instrumentation / the in-app test page.
 */
export const resolveScreenMeasurePrecision = (paramReader) =>
  resolveScreenParam(
    paramReader,
    "_screenMeasurePrecision",
    parseMeasurePrecision,
  ) ?? "assume8Bit";

/**
 * _screenMeasurePrecisionBackground (default 0.3333) is the gray level of
 * the field the display-precision test's digits sit on, as a fraction of
 * white's digital value; each digit is one precision increment above it.
 * Returned snapped to float16 — the value the RGBA16F buffer actually
 * holds (0.333251953125 for the default) — so what is analyzed and recorded
 * is what the display receives. Same resolution path as the other _screen*
 * parameters; falls back to PEDESTAL_CODE when the value is missing,
 * invalid, or the served glossary predates the parameter.
 */
export const resolveScreenMeasurePrecisionBackground = (paramReader) =>
  resolveScreenParam(
    paramReader,
    "_screenMeasurePrecisionBackground",
    parsePrecisionBackground,
  ) ?? PEDESTAL_CODE;

/**
 * _screenMeasurePrecisionFlickerBool (default FALSE): flicker the
 * display-precision test's digits by repeatedly exchanging each digit's
 * color with its background's, at _screenMeasurePrecisionFlickerHz complete
 * cycles per second (default 8; a cycle is foreground → background → back).
 */
export const resolveScreenMeasurePrecisionFlickerBool = (paramReader) =>
  resolveScreenParam(
    paramReader,
    "_screenMeasurePrecisionFlickerBool",
    parseBoolLike,
  ) ?? false;

export const resolveScreenMeasurePrecisionFlickerHz = (paramReader) =>
  resolveScreenParam(
    paramReader,
    "_screenMeasurePrecisionFlickerHz",
    parseFlickerHz,
  ) ?? DEFAULT_FLICKER_HZ;

/**
 * _screenMeasurePrecisionShow: when the display-precision test shows the
 * participant the precision it measured. "now" = live while the digits are
 * typed (for the scientist's own checking; a participant could game it),
 * "later" = after RETURN or Proceed, with the typed digits frozen and the
 * wrong ones crossed out, "never" = not at all. The glossary supplies the
 * default; an experiment whose glossary predates the parameter was compiled
 * when the test showed nothing, and still shows nothing.
 */
export const resolveScreenMeasurePrecisionShow = (paramReader) =>
  resolveScreenParam(
    paramReader,
    "_screenMeasurePrecisionShow",
    parsePrecisionShow,
  ) ?? DEFAULT_PRECISION_SHOW;

/**
 * What this browser can do, whether or not the experiment asks for it:
 * displayP3Gamut, canvasP3Supported, float16Supported, colorManagedBool
 * (see detectScreenColorCapabilities). Recorded for every participant so
 * the scientist can see what a color need would cost in rejected
 * computers before demanding it. Probed once per session (cached on
 * `sessionCache`, which the compatibility check shares).
 */
const detectedCapabilities = (sessionCache) => {
  try {
    return getScreenColorCapabilities(sessionCache ?? null);
  } catch (e) {
    return undefined;
  }
};

/**
 * The results columns for what this computer can do. Besides the JSON
 * report, three TRUE/FALSE columns per session let the scientist count, in
 * the Sessions table, how many computers could meet each color need. The
 * names are the ones Denis Pelli specified:
 *   supportsICCInputBool          the browser honors ICC color profiles in
 *     images (_needColorManagementBool); no value when the test could not
 *     tell. "Input" because the test shows only the input side of color
 *     management, not the conversion to the monitor.
 *   supportsFloat16RenderingBool  float16 rendering works
 *     (_needColorFloat16Bool)
 *   supportsP3Bool                the screen reports a Display-P3 gamut AND
 *     the browser can tag the canvas Display-P3: exactly what
 *     _needColorSpace=display-p3 requires (see deviceEvaluation.ts)
 * The finer detail (the two halves of P3, and whether the browser converts
 * a Display-P3 WebGL canvas to sRGB) stays in the JSON report's `detected`.
 */
const bothTrue = (a, b) =>
  typeof a === "boolean" && typeof b === "boolean" ? a && b : undefined;
export const DETECTED_COLOR_COLUMNS = {
  supportsICCInputBool: (detected) => detected.iccProfileHonoredBool,
  supportsFloat16RenderingBool: (detected) => detected.float16Supported,
  supportsP3Bool: (detected) =>
    bothTrue(detected.displayP3Gamut, detected.canvasP3Supported),
};

export const logScreenColorPipelineReport = (psychoJS, sessionCache) => {
  const report = {
    ...getColorPipelineReport(),
    detected: detectedCapabilities(sessionCache),
  };
  console.info("[EasyEyes color pipeline]", report);
  try {
    window.__EEcolorPipeline = report;
  } catch (e) {
    // non-browser context; ignore
  }
  try {
    // Lands in the current results row when the ExperimentHandler exists;
    // silently skipped otherwise (report remains on window/console).
    psychoJS.experiment.addData("screenColorPipeline", JSON.stringify(report));
    for (const [column, read] of Object.entries(DETECTED_COLOR_COLUMNS)) {
      const value = report.detected ? read(report.detected) : undefined;
      if (typeof value === "boolean")
        psychoJS.experiment.addData(column, value);
    }
  } catch (e) {
    // experiment not started yet; ignore
  }
  return report;
};

// The compatibility check records this report with its verdict (see
// RECORDING THE COLOR REPORT WITH THE VERDICT in screenColorRequirements.ts).
setColorReportRecorder(logScreenColorPipelineReport);
