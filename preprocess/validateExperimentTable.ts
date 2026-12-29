/**
 * validateExperimentTable.ts — experiment-table validation for the EasyEyes
 * compiler. Every rule that inspects the experimenter's table (and nothing
 * else) lives here.
 *
 * HOW TO ADD A CHECK
 * Follow the AUTHORING ALERTS rules in alerts.ts.
 * 1. Write `checkSomething(t: ExperimentTable): Alert[]` below,
 *    building messages with makeAlert and the message helpers
 *    (columnsHint, valueAtColumn, alertParameter, alertValue).
 * 2. Add it to the TABLE_CHECKS registry — that is the ONLY wiring step.
 * 3. Add one scenario to tests/validationGreenSnapshot.test.ts Part B;
 *    the scenario-count guard enforces this.
 */
import {
  type Offender,
  type Alert,
  makeAlert,
  IMPROPER_GLOSSARY_FONT_PIXI_METRICS_STRING_DEFAULT,
  OBSOLETE_PARAMETER,
} from "./alerts";
import { ExperimentTable } from "./experimentTable";
import { readingSpeechConditions } from "./readingSpeech";
import {
  conditionIndexToColumnName,
  getNoncontiguousValues,
  isBlockShuffleGroupingParam,
  isNewFormatQuestionParam,
  isNumeric,
  isQuestionParam,
  levDist,
  limitedEnumerate,
  valuesContiguous,
  verballyEnumerate,
} from "./utils";
import { getGlossary } from "../parameters/glossaryRegistry";
import type { GlossaryEntry } from "./compilerDataTypes";
import {
  ADJUST_TO_EQUILUMINANCE,
  EQUILUMINANCE_SUFFIX,
  isAdjustToEquiluminanceTask,
} from "../components/adjustToEquiluminance";
import {
  ADJUST_TO_UNIQUE_HUE,
  MIN_CHROMA,
  UNIQUE_HUES,
  hueArcIsUsable,
  hueArcOf,
  uniqueHueOfTask,
} from "../components/adjustToUniqueHue";
import { adjustmentKindOfTask } from "../components/adjustmentKinds";
import {
  defaultQuestGamma,
  questCriterionError,
} from "../components/questMath";
import { FONT_COLOR_NAME, isColorName } from "../components/colorVariables";
import { FLOAT16_NAMES } from "../components/screenColorRequirements";
import {
  hasLigatureContradiction,
  variantLigaturesToFeatureEntries,
} from "../components/fontVariantLigatures";
import { validateFeatureSettingsString } from "./opentypeFeatures";
import {
  checkVectorValue,
  describeVectorType,
  diagnosticVectorReason,
  isLegalVectorElement,
  isVectorType,
  parseVectorType,
} from "./vectors";
import { parseVectorElement } from "../components/vectorParsing";
import {
  VOCODER_TARGET_PHRASE,
  VOCODER_MASKER_PHRASE,
  resolveVocoderPhrase,
  validateVocoderPhrase,
  type VocoderPhraseProblem,
} from "../components/vocoderPhraseScript";
import { _superMatching } from "./experimentFileChecks";
import {
  annotateInvisibleCharacters,
  codePointLabel,
  containsInvisibleCharacters,
  isHiddenBlank,
  revealInvisibleCharacters,
  stripBlankEnds,
  stripBlanks,
} from "./parameterName";
import { parseFontPixiMetricsStringDefault } from "./fontPixiMetricsStringDefault";
import { splitQuestionAndAnswerString } from "../components/questionAndAnswer";
import {
  alertDeleted,
  alertInserted,
  alertOffendingValuesLabel,
  alertParameter,
  alertValue,
  alertValueHtml,
  alertValues,
  escapeAlertHtml,
} from "./alertHtml";

/** "Check column C" / "Check columns C and E" — the dominant hint idiom. */
export const columnsHint = (conditionIndices: number[]): string =>
  `Check column${conditionIndices.length > 1 ? "s" : ""} ${verballyEnumerate(
    conditionIndices.map(conditionIndexToColumnName),
  )}`;

/** `abc (column C)` — for hints that report offending values. */
export const valueAtColumn = (
  value: string | number,
  conditionIndex: number,
): string =>
  `${alertValue(value)} (column ${conditionIndexToColumnName(conditionIndex)})`;

/** "abc (column C) and 5 (column E)" */
export const valuesAtColumns = (pairs: [string | number, number][]): string =>
  verballyEnumerate(pairs.map(([v, i]) => valueAtColumn(v, i)));

type ConditionParameterCell = {
  value: string;
  column: number;
  instance?: number;
};

/** All instances of a condition parameter, including shadowed duplicates. */
const conditionParameterCells = (
  t: ExperimentTable,
  name: string,
): ConditionParameterCell[] => {
  if (!t.isDuplicate(name))
    return t.effectiveValues(name).map((value, column) => ({ value, column }));
  const defaultValue = (t.glossary(name)?.default as string) ?? "";
  return t.allRawRows(name).flatMap((row, rowIndex) =>
    Array.from({ length: t.conditionCount }, (_, column) => ({
      value: stripBlankEnds(row[column + 2] ?? "") || defaultValue,
      column,
      instance: rowIndex + 1,
    })),
  );
};

const getCategoriesFromString = (str: string) =>
  str
    .split(",")
    .map((s) => s.trim())
    .filter((x) => x);

// The runtime reads these categories ignoring case.
const CASE_INSENSITIVE_CATEGORICAL = new Set(["soundBackgroundDuring"]);
const isCategory = (g: GlossaryEntry, item: string) =>
  CASE_INSENSITIVE_CATEGORICAL.has(g.name)
    ? g.categories.some((c) => c.toLowerCase() === item.toLowerCase())
    : g.categories.includes(item);

/**
 * A value that failed category/boolean/number validation may be a valid
 * value corrupted by an invisible character (NBSP, zero-width, …) or a
 * whitespace slip typed by a spreadsheet app. When deleting every
 * blank/invisible character makes the subject match the candidate exactly,
 * explain that, revealing each invisible character as a red U+XXXX label,
 * and name the candidate to copy. Null when the failure isn't explained
 * that way.
 */
const explainInvisibleDifference = (
  subject: string,
  candidate: string,
  options: { caseFold?: boolean; label?: string } = {},
): string | null => {
  if (subject === candidate) return null;
  const fold = (s: string) =>
    options.caseFold ? stripBlanks(s).toLowerCase() : stripBlanks(s);
  if (fold(subject) !== fold(candidate)) return null;
  const codes = [...subject].flatMap((ch, i) =>
    isHiddenBlank(ch) ? [`${codePointLabel(ch)} at character ${i + 1}`] : [],
  );
  const label = options.label ?? `the valid category ${alertValue(candidate)}`;
  return (
    `Value ${alertValueHtml(
      annotateInvisibleCharacters(subject),
    )} differs from ${label} ` +
    `only in invisible characters${
      codes.length ? ` (${codes.join(", ")})` : " or whitespace"
    }.`
  );
};

/**
 * Wrong-type hint sentences for every offender whose value is a valid
 * category, TRUE/FALSE, or number — scalar or vector/matrix element —
 * apart from blanks and invisible characters.
 */
const invisibleValueHints = (values: string[], g: GlossaryEntry): string => {
  const hints = new Set<string>();
  const maybe = (h: string | null) => {
    if (h) hints.add(h);
  };
  for (const value of values) {
    if (value === "") continue;
    if (g.type === "boolean") {
      for (const b of ["TRUE", "FALSE"])
        maybe(
          explainInvisibleDifference(value, b, {
            caseFold: true,
            label: alertValue(b),
          }),
        );
    } else if (g.type === "categorical" || g.type === "multicategorical") {
      const badItems = getCategoriesFromString(value).filter(
        (item) => !isCategory(g, item),
      );
      for (const item of badItems)
        for (const c of g.categories)
          maybe(explainInvisibleDifference(item, c));
    } else {
      // Numbers (scalar or vector/matrix elements): deleting every blank
      // may reveal the intended value, e.g. "4\u200B2" → 42.
      const vectorSpec = parseVectorType(g.type);
      const legal = vectorSpec
        ? (t: string) => isLegalVectorElement(t, vectorSpec.elementType)
        : (t: string) => _typeCheck(g)(t);
      for (const token of vectorSpec ? value.split(/[;,]/) : [value]) {
        const subject = vectorSpec ? stripBlankEnds(token) : token;
        if (legal(subject)) continue;
        const candidate = stripBlanks(subject);
        if (candidate && candidate !== subject && legal(candidate))
          maybe(
            explainInvisibleDifference(subject, candidate, {
              label: `the number ${alertValue(candidate)}`,
            }),
          );
      }
    }
  }
  return [...hints].join(" ");
};

const similarlySpelledCandidates = (
  proposedParameter: string,
  parameters: string[],
  numberOfCandidatesToReturn = 3,
): string[] => {
  // Avoid presenting an unrelated name as a likely correction. Allow roughly
  // one edit per three characters, with at least one edit for short names.
  const maxDistance = Math.max(1, Math.floor(proposedParameter.length / 3));
  const candidates = parameters
    .map((name) => ({
      name,
      distance: levDist(proposedParameter, name.replace(/@/g, "9")),
    }))
    .filter(({ distance }) => distance <= maxDistance)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, numberOfCandidatesToReturn)
    .map(({ name }) => name);
  // "@" appears in glossary keys for parameter variants; display as "9".
  return candidates.map((c) => c.replace(/@/g, "9"));
};

// Glossary defects outside this study must not block its compilation.
const studyGlossaryEntries = (t: ExperimentTable): GlossaryEntry[] =>
  t.params
    .map((name) => t.glossary(name))
    .filter((entry): entry is GlossaryEntry => entry !== undefined);

const checkGlossaryParametersProper = (t: ExperimentTable): Alert[] => {
  return [
    ..._areGlossaryParametersValidTypes(t),
    ..._isFontPixiMetricsStringDefaultValid(t),
  ];
};

/**
 * The fontPixiMetricsString default lists a metrics string per fontLanguage,
 * e.g. "ar, ٱغ, ja, 高黒". Every language named must be one EasyEyes knows,
 * otherwise its metrics string could never reach a condition.
 */
const _isFontPixiMetricsStringDefaultValid = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("fontPixiMetricsString")) return [];
  const { unrecognizedLanguages, unpairedLanguage } =
    parseFontPixiMetricsStringDefault(
      (getGlossary()["fontPixiMetricsString"]?.default as string) ?? "",
    );
  if (!unrecognizedLanguages.length && unpairedLanguage === null) return [];
  return [
    IMPROPER_GLOSSARY_FONT_PIXI_METRICS_STRING_DEFAULT(
      unrecognizedLanguages,
      unpairedLanguage,
    ),
  ];
};

const _areGlossaryParametersValidTypes = (t: ExperimentTable): Alert[] => {
  const validTypes = [
    "integer",
    "numerical",
    "boolean",
    "text",
    "obsolete",
    "categorical",
    "multicategorical",
  ];
  const offendingParams = studyGlossaryEntries(t).filter(
    (p) =>
      !validTypes.includes(p["type"] as string) &&
      !isVectorType(p["type"] as string),
  );
  if (!offendingParams.length) return [];
  const names = offendingParams.map((p) => p["name"]) as string[];
  const types = offendingParams.map((p) => p["type"]) as string[];
  const plural = names.length > 1;
  const nameTypeMessage = verballyEnumerate(
    names.map((n, i) => `${alertParameter(n)} (${alertValue(types[i])})`),
  );
  return [
    makeAlert({
      name: "Type in glossary is unsupported",
      message: `${nameTypeMessage} ${plural ? "have" : "has"} invalid type${
        plural ? "s" : ""
      }. Please contact the EasyEyes team.`,
      hint: "",
      parameters: names,
    }),
  ];
};

// Setting both overrides the same axis; the result is undefined.
const FONT_GAUNTLET_HINT = `<a href="https://fontgauntlet.com/" target="_blank" rel="noopener">Dinamo Font Gauntlet</a> reports and demonstrates your variable font's axes of variation, and the range and default of each axis.`;

// Vector/matrix-typed parameters may have an empty default when empty has a
// documented optional meaning (e.g. fontColorFlankersRGBA). A nonempty default
// must be valid: an empty table cell falls back to it, and a bad default would
// otherwise surface as type errors against the scientist's own empty cells.
// Scoped to vector/matrix types only — pre-existing scalar defaults are not
// policed.
const checkGlossaryVectorDefaults = (t: ExperimentTable): Alert[] => {
  const bad: { name: string; type: string; def: string; reason: string }[] = [];
  for (const entry of studyGlossaryEntries(t)) {
    const spec = parseVectorType(entry["type"] as string);
    if (!spec) continue;
    const def = (entry["default"] as string) ?? "";
    if (def.trim() === "") continue;
    const result = checkVectorValue(spec, def);
    if (!result.ok)
      bad.push({
        name: entry["name"] as string,
        type: entry["type"] as string,
        def,
        reason: result.reason as string,
      });
  }
  return bad.map((b) =>
    makeAlert({
      name: "Vector default in glossary is invalid",
      message: `The glossary default ${alertValue(b.def)} for ${alertParameter(
        b.name,
      )} does not match its type ${alertValue(
        b.type,
      )}, which requires ${describeVectorType(
        parseVectorType(b.type)!,
      )}: ${diagnosticVectorReason(b.reason)}.`,
      hint: "Please contact the EasyEyes team.",
      parameters: [b.name],
    }),
  );
};

const checkFontWeightAndWghtConflict = (t: ExperimentTable): Alert[] => {
  if (
    !t.params.includes("fontWeight") &&
    !t.params.includes("fontVariableSettings")
  )
    return [];
  const fontWeight = t.effectiveValues("fontWeight");
  const fontVariableSettings = t.effectiveValues("fontVariableSettings");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    const hasWeight = fontWeight[i] !== "" && fontWeight[i] !== undefined;
    const hasWghtInSettings =
      fontVariableSettings[i] &&
      fontVariableSettings[i]
        .toLowerCase()
        .replace(/["']/g, "")
        .includes("wght");
    if (hasWeight && hasWghtInSettings) off.push(i);
  }
  if (!off.length) return [];
  return [
    makeAlert({
      name: `fontWeight and fontVariableSettings "wght" conflict`,
      message: `Cannot use both ${alertParameter(
        "fontWeight",
      )} and ${alertParameter("fontVariableSettings")} ${alertValue(
        "wght",
      )} in the same condition.`,
      hint: `${columnsHint(off)}. ${FONT_GAUNTLET_HINT}`,
      parameters: ["fontWeight", "fontVariableSettings"],
    }),
  ];
};

// Only letter/repeatedLetters run the runtime blackout check; missing
// targetKind is treated as letter (the default).
const checkBlackoutScreenColorConflict = (t: ExperimentTable): Alert[] => {
  const blackoutAllowed = t.effectiveValues("thresholdAllowedBlackoutBool");
  const screenColors = t.effectiveValues("screenColorRGBA");
  const targetKinds = t.effectiveValues("targetKind");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (String(blackoutAllowed[i]).toUpperCase() === "TRUE") continue;
    const kind = String(targetKinds[i] || "letter");
    if (kind !== "letter" && kind !== "repeatedLetters") continue;
    const rgb = String(screenColors[i])
      .split(",")
      .slice(0, 3)
      .map((s) => parseFloat(s));
    if (rgb.length === 3 && rgb.every((v) => v === 0)) off.push(i);
  }
  if (!off.length) return [];
  return [
    makeAlert({
      name: "Background color conflicts with blackout detection",
      message: `Blackout detection is on (${alertParameter(
        "thresholdAllowedBlackoutBool",
      )} is ${alertValue("FALSE")}) but ${alertParameter(
        "screenColorRGBA",
      )} is pure black ${alertValue(
        "0,0,0,1",
      )} in the same condition. On a black screen every trial looks like a blackout, so every trial would be discarded.`,
      hint: `Set ${alertParameter(
        "screenColorRGBA",
      )} to a dark gray (e.g. ${alertValue(
        "0.004, 0.004, 0.004, 1",
      )}, i.e. about 1/256) to enable blackout detection, or set ${alertParameter(
        "thresholdAllowedBlackoutBool",
      )} to ${alertValue("TRUE")} to skip it. ${columnsHint(off)}.`,
      parameters: ["thresholdAllowedBlackoutBool", "screenColorRGBA"],
    }),
  ];
};

const checkImpulseResponsePairs = (t: ExperimentTable): Alert[] => {
  const hasLoudspeaker =
    t.params.includes("_calibrateSoundSimulateLoudspeaker") &&
    t.colBOrDefault("_calibrateSoundSimulateLoudspeaker").trim() !== "";
  const hasMicrophone =
    t.params.includes("_calibrateSoundSimulateMicrophone") &&
    t.colBOrDefault("_calibrateSoundSimulateMicrophone").trim() !== "";
  if (hasLoudspeaker === hasMicrophone) return [];
  return [
    makeAlert({
      name: "Missing paired impulse response file",
      message:
        "Sound simulation requires both loudspeaker and microphone impulse/frequency response files.",
      hint: `You must provide values for both ${alertParameter(
        "_calibrateSoundSimulateLoudspeaker",
      )} and ${alertParameter(
        "_calibrateSoundSimulateMicrophone",
      )}, or neither. Sound simulation requires both to function correctly.`,
      parameters: [
        "_calibrateSoundSimulateLoudspeaker",
        "_calibrateSoundSimulateMicrophone",
      ],
    }),
  ];
};

// A nonzero offset lets participants move their eyes to the "peripheral"
// target before onset, collapsing its eccentricity to zero.
const checkMarkingOffsetZeroForPeripheralTarget = (
  t: ExperimentTable,
): Alert[] => {
  const offset = t.effectiveValues("markingOffsetBeforeTargetOnsetSecs");
  const xs = t.effectiveValues("targetEccentricityXDeg");
  const ys = t.effectiveValues("targetEccentricityYDeg");
  const off: { i: number; x: boolean; y: boolean }[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    const o = Number(offset[i]),
      x = Number(xs[i]),
      y = Number(ys[i]);
    // Non-numeric values are the type checker's job, not this check's.
    if (!Number.isFinite(o) || !Number.isFinite(x) || !Number.isFinite(y))
      continue;
    if (o !== 0 && (x !== 0 || y !== 0))
      off.push({ i, x: x !== 0, y: y !== 0 });
  }
  if (!off.length) return [];
  // Cite only the eccentricity components that cause the peripherality.
  const hintParts = off.map(({ i, x, y }) => {
    const terms = [
      `${alertParameter("markingOffsetBeforeTargetOnsetSecs")}=${offset[i]}`,
      ...(x ? [`${alertParameter("targetEccentricityXDeg")}=${xs[i]}`] : []),
      ...(y ? [`${alertParameter("targetEccentricityYDeg")}=${ys[i]}`] : []),
    ];
    return `column ${conditionIndexToColumnName(i)} (${terms.join(", ")})`;
  });
  return [
    makeAlert({
      name: "Non-zero markingOffsetBeforeTargetOnsetSecs set for peripheral target",
      message: `To prevent peeking (ie participants changing fixation before target onset), ${alertParameter(
        "markingOffsetBeforeTargetOnsetSecs",
      )} must be 0 in peripheral conditions.`,
      hint: "Check " + verballyEnumerate(hintParts) + ".",
      parameters: [
        "markingOffsetBeforeTargetOnsetSecs",
        ...(off.some((o) => o.x) ? ["targetEccentricityXDeg"] : []),
        ...(off.some((o) => o.y) ? ["targetEccentricityYDeg"] : []),
      ],
    }),
  ];
};

// The distance CHECK runs after a distance calibration, which only happens
// when some condition enables calibrateDistanceBool.
const checkCalibrateDistanceCheckRequiresDistance = (
  t: ExperimentTable,
): Alert[] => {
  const wantsCheck =
    t.colBOrDefault("_calibrateDistanceCheckBool").toUpperCase() === "TRUE";
  if (!wantsCheck) return [];
  const calibrates = t
    .effectiveValues("calibrateDistanceBool")
    .some((v) => v.toUpperCase() === "TRUE");
  if (calibrates) return [];
  return [
    makeAlert({
      name: "Invalid combination of parameters",
      message: "To check distance tracking you must enable it.",
      hint: `${alertParameter(
        "_calibrateDistanceCheckBool",
      )} requires ${alertParameter("calibrateDistanceBool")}.`,
      parameters: ["_calibrateDistanceCheckBool", "calibrateDistanceBool"],
    }),
  ];
};

// The float16 need has a new name and an old one (see NAMES in
// components/screenColorRequirements.ts). It is requested when either name
// is TRUE, and messages use the name this Glossary knows (new name first).
const float16Requested = (t: ExperimentTable): boolean =>
  FLOAT16_NAMES.some((name) => t.colBOrDefault(name).toUpperCase() === "TRUE");
const float16Name = (t: ExperimentTable): string =>
  FLOAT16_NAMES.find((name) => t.glossary(name)) ??
  FLOAT16_NAMES[FLOAT16_NAMES.length - 1];

// Noisy-bit dithering (_screenDitherBool) needs the full-precision (float16)
// drawing path (_needColorFloat16Bool): dithering an image that has already been
// rounded to 8 bits adds visible noise without adding any precision, which is
// worse than not dithering at all.
const checkScreenDitherRequiresFloat16 = (t: ExperimentTable): Alert[] => {
  const wantsDither =
    t.colBOrDefault("_screenDitherBool").toUpperCase() === "TRUE";
  if (!wantsDither) return [];
  if (float16Requested(t)) return [];
  const float16 = float16Name(t);
  return [
    makeAlert({
      name: `_screenDitherBool=TRUE requires ${float16}=TRUE`,
      message: `Noisy-bit dithering needs the full-precision (float16) drawing path. Dithering an image that has already been rounded to 8 bits adds visible noise without adding any precision, which is worse than not dithering at all.`,
      hint: `Set ${alertParameter(float16)} to ${alertValue(
        "TRUE",
      )} (needs Chrome or Edge version 122 or later), or set ${alertParameter(
        "_screenDitherBool",
      )} to ${alertValue("FALSE")}.`,
      parameters: ["_screenDitherBool", float16],
    }),
  ];
};

// The visual display-precision test (_screenMeasurePrecision = test1Digit |
// test2Digits) presents digits at code increments smaller than one 8-bit step
// and asks whether the DISPLAY resolves them. That only works with the
// full-precision (float16) drawing path (_needColorFloat16Bool): on an 8-bit
// buffer those increments are rounded off before they reach the display, so
// the test would characterize the browser's own buffer, not the display, and
// could never report more than 8 bits. (Tolerant of the singular/plural slip
// test2Digit/test2Digits, matching resolveScreenMeasurePrecision.)
const checkScreenMeasurePrecisionRequiresFloat16 = (
  t: ExperimentTable,
): Alert[] => {
  const mode = t.colBOrDefault("_screenMeasurePrecision").trim().toLowerCase();
  const wantsTest =
    mode.startsWith("test1digit") || mode.startsWith("test2digit");
  if (!wantsTest) return [];
  if (float16Requested(t)) return [];
  const float16 = float16Name(t);
  return [
    makeAlert({
      name: `_screenMeasurePrecision test requires ${float16}=TRUE`,
      message: `The display-precision test presents digits at increments smaller than one 8-bit step and asks whether the display can show them. That needs the full-precision (float16) drawing path; on an 8-bit buffer the digits are rounded off before they reach the display, so the test would measure the browser's own buffer, not the display.`,
      hint: `Set ${alertParameter(float16)} to ${alertValue(
        "TRUE",
      )} (needs Chrome or Edge version 122 or later), or set ${alertParameter(
        "_screenMeasurePrecision",
      )} to ${alertValue("assume8Bit")}.`,
      parameters: ["_screenMeasurePrecision", float16],
    }),
  ];
};

// _screenMeasurePrecisionBackground: the gray field the display-precision
// test's digits sit on, each digit one precision increment above it. It must
// be a number from 0 (black) to 1 − 1/127, so the brightest digit stays
// within white. It should also sit on the display's code grid: 0, 1/3, and
// 2/3 are the only values on the grid of every even bit depth (3 divides
// 2^b − 1 for even b). Anywhere else, sub-8-bit digit increments can cross a
// rounding boundary on an 8-bit display and show up as whole codes, so the
// display reads as more precise than it is — hence a caution (not an error:
// the scientist may want exactly that for a demonstration) whenever a test
// mode is actually requested.
const MAX_MEASURE_PRECISION_BACKGROUND = 1 - 1 / 127;
const checkScreenMeasurePrecisionBackground = (t: ExperimentTable): Alert[] => {
  const raw = t.colBOrDefault("_screenMeasurePrecisionBackground").trim();
  if (raw === "") return [];
  const value = Number(raw);
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    value > MAX_MEASURE_PRECISION_BACKGROUND
  )
    return [
      makeAlert({
        name: "Invalid _screenMeasurePrecisionBackground",
        message: `${alertParameter(
          "_screenMeasurePrecisionBackground",
        )} must be a number from ${alertValue(0)} (black) to ${alertValue(
          MAX_MEASURE_PRECISION_BACKGROUND.toFixed(3),
        )}, so that the brightest digit (background + 1/127) stays within white. Got ${alertValue(
          raw,
        )}.`,
        hint: `Use the default ${alertValue(
          0.3333,
        )} (one third), or ${alertValues([
          0, 0.6667,
        ])} — the values on the code grid of every display bit depth.`,
        parameters: ["_screenMeasurePrecisionBackground"],
      }),
    ];
  const mode = t.colBOrDefault("_screenMeasurePrecision").trim().toLowerCase();
  const wantsTest =
    mode.startsWith("test1digit") || mode.startsWith("test2digit");
  if (!wantsTest) return [];
  const onGrid = [0, 1 / 3, 2 / 3].some((g) => Math.abs(value - g) <= 5e-4);
  if (onGrid) return [];
  return [
    makeAlert({
      kind: "warning",
      name: "_screenMeasurePrecisionBackground is off the display's code grid",
      message: `A background of ${alertValue(
        raw,
      )} falls between the codes of an 8-bit display (×255 = ${(
        value * 255
      ).toFixed(
        2,
      )}). Sub-8-bit digit increments can then cross a rounding boundary and appear as a whole code, so an 8-bit display can read as 10-bit: the measured precision may be overestimated.`,
      hint: `Use ${alertValue(0.3333)} (the default), ${alertValue(
        0,
      )}, or ${alertValue(
        0.6667,
      )} — the only values on the code grid of every bit depth — unless you are deliberately demonstrating this effect.`,
      parameters: [
        "_screenMeasurePrecisionBackground",
        "_screenMeasurePrecision",
      ],
    }),
  ];
};

// _screenMeasurePrecisionFlickerBool/Hz: the display-precision test can
// exchange each digit's color with its background's repeatedly. A complete
// cycle is two swaps and a swap happens at most once per displayed frame, so
// a 60 Hz display cannot cycle faster than 30 Hz: the rate must be a number
// in (0, 30]. Flicker without a test mode does nothing — a caution.
const MAX_MEASURE_PRECISION_FLICKER_HZ = 30;
const checkScreenMeasurePrecisionFlicker = (t: ExperimentTable): Alert[] => {
  const errors: Alert[] = [];
  const rawHz = t.colBOrDefault("_screenMeasurePrecisionFlickerHz").trim();
  if (rawHz !== "") {
    const hz = Number(rawHz);
    if (
      !Number.isFinite(hz) ||
      hz <= 0 ||
      hz > MAX_MEASURE_PRECISION_FLICKER_HZ
    )
      errors.push(
        makeAlert({
          name: "Invalid _screenMeasurePrecisionFlickerHz",
          message: `${alertParameter(
            "_screenMeasurePrecisionFlickerHz",
          )} must be a number greater than ${alertValue(
            0,
          )} and at most ${alertValue(
            MAX_MEASURE_PRECISION_FLICKER_HZ,
          )}: a complete flicker cycle is two color swaps, and a display refreshing at 60 Hz can swap at most once per frame. Got ${alertValue(
            rawHz,
          )}.`,
          hint: `Use the default ${alertValue(
            8,
          )}, or any rate up to ${alertValue(
            MAX_MEASURE_PRECISION_FLICKER_HZ,
          )} Hz.`,
          parameters: ["_screenMeasurePrecisionFlickerHz"],
        }),
      );
  }
  const wantsFlicker =
    t.colBOrDefault("_screenMeasurePrecisionFlickerBool").toUpperCase() ===
    "TRUE";
  if (!wantsFlicker) return errors;
  const mode = t.colBOrDefault("_screenMeasurePrecision").trim().toLowerCase();
  const wantsTest =
    mode.startsWith("test1digit") || mode.startsWith("test2digit");
  if (!wantsTest)
    errors.push(
      makeAlert({
        kind: "warning",
        name: "_screenMeasurePrecisionFlickerBool without a precision test",
        message: `${alertParameter(
          "_screenMeasurePrecisionFlickerBool",
        )} is ${alertValue("TRUE")}, but ${alertParameter(
          "_screenMeasurePrecision",
        )} is ${alertValue(mode || "unset")} (${alertValue(
          "assume8Bit",
        )}), so no display-precision test runs and the flicker has no effect.`,
        hint: `Set ${alertParameter("_screenMeasurePrecision")} to ${alertValue(
          "test1Digit",
        )} or ${alertValue("test2Digits")}, or set ${alertParameter(
          "_screenMeasurePrecisionFlickerBool",
        )} to ${alertValue("FALSE")}.`,
        parameters: [
          "_screenMeasurePrecisionFlickerBool",
          "_screenMeasurePrecision",
        ],
      }),
    );
  return errors;
};

const checkViewMonitorsXYDeg = (t: ExperimentTable): Alert[] => {
  const viewMonitorsXYDeg = t.conditionValues("viewMonitorsXYDeg");
  if (!viewMonitorsXYDeg.some((v) => v !== "")) return [];
  const errorList: Alert[] = [];
  /**
   * There can be zero or more xy coordinates, separated by semicolons.
   * Each coordinate consists of two comma-separated numbers.
   * Each number must be in the range ±180 deg.
   * Spaces between tokens are ignored, as are leading and trailing spaces.
   * Missing numbers are a fatal error.
   */
  const invalid = (block: number): Alert =>
    makeAlert({
      name: "Invalid parameter value",
      message: `The value for the parameter ${alertParameter(
        "viewMonitorsXYDeg",
      )} in block ${block} is invalid.`,
      hint: "Please correct the value and try again.",
      parameters: ["viewMonitorsXYDeg"],
    });
  viewMonitorsXYDeg.forEach((val: string, i: number) => {
    if (val === "") return;
    const xyDegs = val.split(";");
    xyDegs.forEach((xyDeg: string) => {
      const xy = xyDeg.split(",");
      if (xy.length !== 2) {
        errorList.push(invalid(i + 1));
      } else {
        if (isNaN(Number(xy[0])) || isNaN(Number(xy[1]))) {
          errorList.push(invalid(i + 1));
        } else {
          if (
            Number(xy[0]) < -180 ||
            Number(xy[0]) > 180 ||
            Number(xy[1]) < -180 ||
            Number(xy[1]) > 180
          ) {
            errorList.push(invalid(i + 1));
          }
        }
      }
    });
  });
  return errorList;
};

const checkParametersAlphabetical = (t: ExperimentTable): Alert[] => {
  const p = t.params;
  for (let i = 1; i < p.length; i++)
    if (p[i].toLowerCase() < p[i - 1].toLowerCase())
      return [
        makeAlert({
          name: "Parameters aren't alphabetical",
          message:
            "Uh oh! Looks like your parameters are out of order. Keeping everything alphabetical will make working with your experiment file easier.",
          hint: `Sort your parameters into alphabetical order. Try starting with ${alertParameter(
            p[i],
          )} &#8212 that's the first misplaced parameter we found.`,
          parameters: [p[i]],
        }),
      ];
  return [];
};

const checkParametersDuplicated = (t: ExperimentTable): Alert[] => {
  const e: Alert[] = [];
  for (const n of t.params)
    if (t.isDuplicate(n))
      e.push(
        makeAlert({
          name: "Parameter is duplicated",
          message: `The parameter ${alertParameter(
            n,
          )} appears more than once! Unintended behavior lurks ahead...`,
          hint: "Each parameter may only be set once per experiment file, so there's no ambiguity in which value to use.",
          parameters: [n],
        }),
      );
  return e;
};

/**
 * The suggested replacement for an unrecognized parameter name, as an
 * inline git-style diff for the parenthetical: the correct word reads first
 * and unbroken — shared characters plain, added characters in green brought
 * in — with the deleted characters struck red pushed to the outside edge,
 * where they don't interrupt it. Returns null when the names are too
 * different to diff usefully (a scatter of colors would obscure more than
 * it shows).
 */
const diffSuggestion = (name: string, suggestion: string): string | null => {
  // Common prefix and suffix of the two names
  let p = 0;
  while (p < name.length && p < suggestion.length && name[p] === suggestion[p])
    p++;
  let s = 0;
  while (
    s < name.length - p &&
    s < suggestion.length - p &&
    name[name.length - 1 - s] === suggestion[suggestion.length - 1 - s]
  )
    s++;
  const deletion = name.slice(p, name.length - s);
  const insertion = suggestion.slice(p, suggestion.length - s);
  // Diff only when it is small relative to the suggestion: an edit or two,
  // not a rewrite.
  const similar =
    deletion.length + insertion.length <= Math.ceil(suggestion.length / 2) + 1;
  if (!similar) return null;
  const shared0 = suggestion.slice(0, p);
  const shared1 = suggestion.slice(suggestion.length - s);
  // Deletions render invisible characters as plain code-point labels; the
  // struck span is already red, so nesting red-in-red would be noise.
  const struck = (t: string) =>
    t ? alertDeleted(revealInvisibleCharacters(t)) : "";
  const green = (t: string) => (t ? alertInserted(t) : "");
  // The parenthetical echoes the suggestion as plain text (not the
  // alert-parameter span): only the standalone suggestion above is a
  // glossary link, the diff echo must stay click-less.
  const correctWord = `${escapeAlertHtml(shared0)}${green(
    insertion,
  )}${escapeAlertHtml(shared1)}`;
  return p === 0
    ? `${struck(deletion)}${correctWord}`
    : `${correctWord}${struck(deletion)}`;
};

// Older source files still use these recruitment metadata keys. They remain
// valid inputs even when the active glossary snapshot does not list them.
const recruitmentMetadataParameters = new Set([
  "_participantRecruitmentService",
  "_online2ProlificProjectID",
  "_prolific1ProjectID",
  "_prolificProjectID",
]);

const checkParametersRecognized = (t: ExperimentTable): Alert[] => {
  const e: Alert[] = [];
  const gl = getGlossary();
  for (const n of t.params) {
    if (recruitmentMetadataParameters.has(n)) continue;
    if (gl[n]?.type === "obsolete") {
      e.push(OBSOLETE_PARAMETER(n));
      continue;
    }
    if (n in gl || _superMatching(n)) continue;
    const closest = similarlySpelledCandidates(
      n,
      Object.keys(gl).filter((name) => gl[name].type !== "obsolete"),
    );
    // The parameters field already identifies the supplied name. Reveal any
    // invisible characters in the hint so the spelling difference is visible.
    const diff = closest.length ? diffSuggestion(n, closest[0]) : null;
    const reveal = containsInvisibleCharacters(n)
      ? `The name ${annotateInvisibleCharacters(
          n,
        )} contains an invisible character (shown in red). `
      : "";
    e.push(
      makeAlert({
        name: "Parameter is unrecognized",
        message:
          "This parameter is not defined in the Parameter Glossary." +
          (closest.length
            ? ` The closest supported parameter is ${alertParameter(
                closest[0],
              )}${diff ? ` (${diff})` : ""} &#8212 is that what you meant?`
            : ""),
        hint: `${reveal}${
          closest.length > 1
            ? `Other similarly spelled parameters: ${verballyEnumerate(
                closest.slice(1).map((name) => alertParameter(name)),
              )}. `
            : closest.length === 0
            ? "No similarly spelled supported parameters were found. Check the parameter name in the Parameter Glossary. "
            : ""
        }All parameters are case-sensitive.`,
        parameters: [n],
      }),
    );
  }
  return e;
};
// DISABLED — not in TABLE_CHECKS. The glossary has availability set for many
// params but none are "now" (values look like defaults/descriptions), so
// registering would emit false "not yet supported" errors for standard params.
// TODO: register once the deployed glossary adds availability: "now".
const checkParametersCurrentlySupported = (t: ExperimentTable): Alert[] =>
  t.params
    .filter((n) => n in getGlossary())
    .filter((n) => {
      const a = getGlossary()[n].availability;
      return a && a !== "now";
    })
    .map((n) =>
      makeAlert({
        name: "Parameter is not yet supported",
        message: `Apologies from the EasyEyes team! The parameter ${alertParameter(
          n,
        )} isn't supported yet. We hope to implement the parameter ${getGlossary()[
          n
        ]?.availability}.`,
        hint: `Unfortunately, you won't be able to use this parameter at this time. Please, try again later. If the parameter is important to you, we'd encourage you to reach out to the <a href="mailto:easyeyes.team@gmail.com?subject=Please add support for ${n}.">EasyEyes team</a>.`,
        parameters: [n],
      }),
    );

const checkAuthorizedEmailsValid = (t: ExperimentTable): Alert[] => {
  if (t.colB("_calibrateMicrophonesBool").toUpperCase() !== "TRUE") return [];
  const invalid = (): Alert =>
    makeAlert({
      name: "The author email is invalid",
      message: `Each microphone calibration is stamped with ${alertParameter(
        "_authorEmails",
      )}.`,
      hint: `Include parameter ${alertParameter(
        "_authorEmails",
      )} with a valid email (or several separated by semicolon).`,
      parameters: ["_authorEmails"],
    });
  const emails = t.colB("_authorEmails");
  if (!emails) return [invalid()];
  for (const e of emails.split(";")) if (!e.includes("@")) return [invalid()];
  return [];
};

const _COMMA_PARAMS = new Map([
  ["markDot", 7],
  ["markGrid", 7],
  ["markFlies", 10],
  ["fixationOriginXYScreen", 2],
]);

// _needWebGL is typed `text` in the glossary, so the generic type check
// accepts anything; validate the "version, textureSize, portSize" triple
// explicitly. REVISIT: vector types ARE implemented and validated
// generically (preprocess/vectors.ts) — once the glossary type of
// _needWebGL changes from `text` to `3*numerical`, delete this check.
const NEED_WEBGL_SPEC = parseVectorType("3*numerical");
const checkNeedWebGL = (t: ExperimentTable): Alert[] => {
  if (!NEED_WEBGL_SPEC || !t.params.includes("_needWebGL")) return [];
  const value = t.colB("_needWebGL");
  if (value === "") return []; // glossary defaults apply
  const result = checkVectorValue(NEED_WEBGL_SPEC, value);
  if (result.ok) return [];
  return [
    makeAlert({
      name: "_needWebGL is not three numbers",
      message: `${alertParameter(
        "_needWebGL",
      )} expects three numbers — WebGL version, textureSize, portSize — ie ${alertValue(
        "2, 8192, 16384",
      )}.`,
      hint: `The value ${alertValue(
        value,
      )} is not a comma-separated list of three numbers (${diagnosticVectorReason(
        result.reason,
      )}).`,
      parameters: ["_needWebGL"],
    }),
  ];
};
const checkCommaSeparatedStringsOfCorrectLength = (
  t: ExperimentTable,
): Alert[] => {
  const e: Alert[] = [];
  for (const [name, expected] of _COMMA_PARAMS) {
    if (!t.params.includes(name)) continue;
    const offenders: Array<Offender<number>> = [];
    t.conditionValues(name).forEach((s, i) => {
      if (!s) return;
      const len = s.split(",").length;
      if (len !== expected)
        offenders.push({ columnNumber: i, offendingValue: len });
    });
    if (offenders.length)
      e.push(
        makeAlert({
          name: "Parameter value is a comma-separated string of the incorrect length.",
          message: `${name} expects a string of ${expected} values, ie a string with ${
            expected - 1
          } commas`,
          hint:
            "Incorrect number of values provided: " +
            verballyEnumerate(
              offenders.map(
                (o) =>
                  `expected ${expected}, got ${
                    o.offendingValue
                  } (column ${conditionIndexToColumnName(o.columnNumber)})`,
              ),
            ),
          parameters: [name],
        }),
      );
  }
  return e;
};

const checkTrackingOnForMovingFixation = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("markingFixationMotionRadiusDeg")) return [];
  const r = t.effectiveValues("markingFixationMotionRadiusDeg");
  const tr = t.effectiveValues("responseMustTrackContinuouslyBool");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++)
    if (Number(r[i]) !== 0 && tr[i].toLowerCase() !== "true") off.push(i);
  return off.length
    ? [
        makeAlert({
          name: "Tracking required for moving fixation",
          message: `When the fixation is moving, the final location is indeterminate. Set ${alertParameter(
            "responseMustTrackContinuouslyBool",
          )} to ${alertValue(
            "TRUE",
          )} to enable tracking, during which the stimulus can be pre-computed in a known location.`,
          hint: columnsHint(off),
          parameters: [
            "responseMustTrackContinuouslyBool",
            "markingFixationMotionRadiusDeg",
          ],
        }),
      ]
    : [];
};

const checkConditionsBeginInSecondColumn = (t: ExperimentTable): Alert[] => {
  const off: string[] = [];
  for (const n of t.params)
    if (!n.startsWith("_") && t.colB(n) !== "") off.push(n);
  return off.length
    ? [
        makeAlert({
          name: "Non-underscore parameters provided in underscore parameter column",
          message:
            "These parameters are forbidden to use column B. Column B is reserved for underscore parameters.",
          hint: `For parameters ${limitedEnumerate(
            off.map((name) => alertParameter(name)),
          )}, select all the cells from column B and rightward, and shift them all one column to the right, to begin at column C.`,
          parameters: off,
        }),
      ]
    : [];
};

const checkUnderscoreParams = (t: ExperimentTable): Alert[] => {
  const unreg = new Set(["_about"]);
  const off: string[] = [];
  for (const n of t.params) {
    if (!n.startsWith("_") || unreg.has(n)) continue;
    if (t.conditionValues(n).some((v) => v !== "")) off.push(n);
  }
  return off.map((n) =>
    makeAlert({
      name: "_Underscore parameter incorrectly formatted",
      message: `Experiment-scope parameters, such as ${alertParameter(
        n,
      )}, start with an underscore and require at most one value, as they don't vary across conditions.`,
      hint: `Make sure that you give ${alertParameter(
        n,
      )} a value for only the first column.`,
      parameters: [n],
    }),
  );
};

const _languageStatement = `<br><br>This may not be your fault, as the definition of “_language” changed on July 19, 2026. It used to accept only a language name, like “English”, and now it only accepts a BCP-47 language code, like “en”.<br><br>• If you provided a language name, please change it to a language code. Some popular ones are: Arabic ar, Chinese (Simplified) zh-Hans, Chinese (Traditional) zh-Hant, English en, French fr, Hebrew he, Hindi hi, Italian it, Japanese ja, Persian fa, Russian, ru, Spanish es. Look up “_language” in the Glossary to see the [[NN]] language codes currently supported.<br><br>• If you provided a legal BCP-47 code not yet supported by EasyEyes, ask us to add it: denis.pelli@nyu.edu SUBJECT:EasyEyes.<br>`;

const checkParameterTypes = (
  t: ExperimentTable,
  sourceTable?: ExperimentTable,
): Alert[] => {
  const e: Alert[] = [];
  const numberOfLanguageCodes = t.glossary("_language")?.categories?.length;
  for (const n of t.params) {
    const g = t.glossary(n);
    if (!g || !g.type) continue;
    // For underscore params: type-check ALL instances' col B (duplicates included)
    const vals: { value: string; block: number; instance?: number }[] =
      n.startsWith("_")
        ? t.allColBValues(n).map((v) => ({ value: v, block: 0 }))
        : t.isDuplicate(n)
        ? // Duplicated condition param: type-check EVERY instance, not just
          // the surviving one — otherwise the scientist could delete the
          // wrong copy and meet a hidden error on the next compile.
          t.allRawRows(n).flatMap((row, ri) =>
            Array.from({ length: t.conditionCount }, (_, ci) => ({
              value:
                stripBlankEnds(row[ci + 2] ?? "") ||
                ((g.default as string) ?? ""),
              block: ci + 1,
              instance: ri + 1,
            })),
          )
        : t.effectiveValues(n).map((v, i) => ({ value: v, block: i + 1 }));
    const vectorSpec = parseVectorType(g.type);
    const offenders = vals.filter((d) =>
      n === "_language"
        ? d.value !== "" && !g.categories.includes(d.value)
        : !_typeCheck(g)(d.value),
    );
    if (offenders.length) {
      const offendingMessage = offenders.map((o) => {
        const columnLabel =
          o.block >= 1 ? conditionIndexToColumnName(o.block - 1) : "B";
        let sourceValue = "";
        if (sourceTable) {
          if (n.startsWith("_")) {
            sourceValue = sourceTable.allColBValues(n)[0] ?? "";
          } else if (o.instance) {
            sourceValue = stripBlankEnds(
              sourceTable.allRawRows(n)[o.instance - 1]?.[o.block + 1] ?? "",
            );
          } else {
            sourceValue = sourceTable.effectiveValue(n, o.block - 1);
          }
        }
        const resolution =
          sourceValue.includes("~") && sourceValue !== o.value
            ? ` (resolved from ${alertValue(sourceValue)})`
            : "";
        const reason = vectorSpec
          ? `: ${diagnosticVectorReason(
              checkVectorValue(vectorSpec, o.value).reason,
            )}`
          : "";
        const instance = o.instance ? ` (instance ${o.instance})` : "";
        return ` ${alertValue(
          o.value,
        )}${resolution} [column ${columnLabel}]${instance}${reason}`;
      });
      const erroneousValuesLabel = alertOffendingValuesLabel(
        "erroneous",
        offenders.map((o) =>
          o.block >= 1 ? conditionIndexToColumnName(o.block - 1) : "B",
        ),
      );
      // fontLanguage: friendlier message; codes are experimental.
      if (n === "fontLanguage") {
        const codes = alertValues(offenders.map((o) => o.value));
        e.push(
          makeAlert({
            name: "Unsupported fontLanguage code",
            message: `Sorry, the language code ${codes} is not yet supported by the ${alertParameter(
              "fontLanguage",
            )} parameter. Write to denis.pelli@nyu.edu to ask that it be added.`,
            hint: `${erroneousValuesLabel}: ${offendingMessage}.`,
            parameters: ["fontLanguage"],
          }),
        );
        continue;
      }
      let message = vectorSpec
        ? `All values for the parameter ${alertParameter(
            n,
          )} must be ${describeVectorType(vectorSpec)} (type ${alertValue(
            g.type,
          )}).`
        : `All values for the parameter ${alertParameter(
            n,
          )} must be ${alertValue(g.type)}.`;
      if (g.categories) {
        message =
          message + ` Valid categories are: ${alertValues(g.categories)}.`;
      }
      let languageStatement = "";
      if (n === "_language" && numberOfLanguageCodes) {
        languageStatement = _languageStatement.replace(
          "[[NN]]",
          numberOfLanguageCodes.toString(),
        );
      }
      e.push(
        makeAlert({
          name: "Parameter contains values of the wrong type",
          message,
          hint: `${erroneousValuesLabel}: ${offendingMessage}. ${languageStatement}${invisibleValueHints(
            offenders.map((o) => o.value),
            g,
          )}`,
          parameters: [n],
        }),
      );
    }
  }
  return e;
};

const _typeCheck = (g: GlossaryEntry): ((s: string) => boolean) => {
  const vectorSpec = parseVectorType(g.type);
  if (vectorSpec) return (s) => checkVectorValue(vectorSpec, s).ok;
  switch (g.type) {
    case "integer":
      return (s) => s === "" || (isNumeric(s) && Number.isInteger(Number(s)));
    case "numerical":
      return (s) => s === "" || isNumeric(s);
    case "boolean":
      return (s) =>
        s === "" || s.toLowerCase() === "true" || s.toLowerCase() === "false";
    case "categorical":
    case "multicategorical":
      return (s) =>
        s === "" || getCategoriesFromString(s).every((c) => isCategory(g, c));
    default:
      return () => true;
  }
};

const LEGACY_RGBA_PARAMS = ["markDot", "markGrid", "markFlies"];
const RGBA_CHANNELS = ["R", "G", "B", "A"];

type ColorCell = { value: string; column: number; instance?: number };

/** Include shadowed duplicate rows so no invalid color survives a compile-fix cycle. */
const colorCells = (t: ExperimentTable, name: string): ColorCell[] => {
  if (!t.isDuplicate(name))
    return t.effectiveValues(name).map((value, column) => ({ value, column }));
  return t.allRawRows(name).flatMap((row, rowIndex) =>
    Array.from({ length: t.conditionCount }, (_, column) => ({
      value:
        stripBlankEnds(row[column + 2] ?? "") ||
        ((t.glossary(name)?.default as string) ?? ""),
      column,
      instance: rowIndex + 1,
    })),
  );
};

const checkColorRGBAValues = (t: ExperimentTable): Alert[] => {
  const standalone = t.params.filter(
    (name) => name.endsWith("ColorRGBA") && t.glossary(name),
  );
  const legacy = LEGACY_RGBA_PARAMS.filter((name) => t.params.includes(name));
  const errors: Alert[] = [];

  for (const name of [...standalone, ...legacy]) {
    const legacyLength = _COMMA_PARAMS.get(name);
    const offenders: string[] = [];
    for (const cell of colorCells(t, name)) {
      const fields = cell.value.split(",");
      const rgba = legacyLength
        ? fields.slice(legacyLength - 4, legacyLength)
        : fields;
      // Count and type errors must not suppress range errors in the same cell.
      rgba.slice(0, 4).forEach((raw, index) => {
        // Non-numeric tokens belong to the type checks. NaN and infinities are
        // numerical tokens, but none belongs to the inclusive 0–1 range.
        if (!isLegalVectorElement(raw, "numerical")) return;
        const value = parseVectorElement(raw);
        if (Number.isFinite(value) && value >= 0 && value <= 1) return;
        const column = conditionIndexToColumnName(cell.column);
        const instance = cell.instance ? `, instance ${cell.instance}` : "";
        offenders.push(
          `${RGBA_CHANNELS[index]}=${alertValue(
            raw.trim(),
          )} (column ${column}${instance})`,
        );
      });
    }
    if (!offenders.length) continue;
    errors.push(
      makeAlert({
        name: "ColorRGBA component out of range",
        message: `${
          legacyLength
            ? `The colorRGBA portion of ${alertParameter(name)}`
            : alertParameter(name)
        } requires four numbers from 0 to 1, inclusive.`,
        hint: `Out-of-range components: ${verballyEnumerate(offenders)}.`,
        parameters: [name],
      }),
    );
  }
  return errors;
};

const COLOR_NAME_RULE =
  "A color name begins with a letter and has only letters, numbers and underscores.";

/** A name is written bare. Quotation marks around one are a likely slip. */
const quotationMarksHint = (cells: [string, number][]): string =>
  cells.some(([cell]) => /^["'“”‘’«»]|["'“”‘’«»]$/.test(cell))
    ? " Write the name without quotation marks."
    : "";

/** The numbers of a color cell, written one way, for comparing colors. */
const colorKey = (cell: string): string => {
  const numbers = cell.split(",").map((s) => Number(s));
  if (numbers.length === 3) numbers.push(1);
  return numbers.join(",");
};

/**
 * Can shuffling make block `later` run before block `earlier`, which
 * precedes it in the table? The blockShuffleGroups parameters shuffle the
 * blocks level by level (components/shuffle.ts). At each level, the groups
 * whose names do not begin with an underscore trade places, each moving as
 * one, and everything else stays where it is. Then the same is done inside
 * each group, at the next level.
 */
const shufflingCanReverse = (
  t: ExperimentTable,
  earlier: number,
  later: number,
): boolean => {
  const blockOfCondition = t.blocks().map(Number);
  let blocks = [...new Set(blockOfCondition)];
  const levels = Object.keys(getGlossary())
    .filter(isBlockShuffleGroupingParam)
    .sort();
  for (const level of levels) {
    const groups = t.effectiveValues(level);
    // A block is in the group of its first condition.
    const groupOf = (block: number): string =>
      groups[blockOfCondition.indexOf(block)] ?? "";
    // What this level has, in order: groups, and blocks in no group.
    const units: (number | string)[] = [];
    for (const block of blocks) {
      const unit = groupOf(block) || block;
      if (units[units.length - 1] !== unit) units.push(unit);
    }
    const from = units.indexOf(groupOf(earlier) || earlier);
    const to = units.indexOf(groupOf(later) || later);
    if (from === to) {
      // Both are in one group, which the next level shuffles.
      blocks = blocks.filter((block) => groupOf(block) === groupOf(earlier));
      continue;
    }
    const moves = (unit: number | string): boolean =>
      typeof unit === "string" && !unit.startsWith("_");
    // A group that moves can land wherever a group that moves stands.
    const landings = units.flatMap((unit, i) => (moves(unit) ? [i] : []));
    if (moves(units[from]) && moves(units[to])) return true;
    if (moves(units[from])) return landings.some((i) => i > to);
    if (moves(units[to])) return landings.some((i) => i < from);
    return false;
  }
  return false;
};

/**
 * fontColorRGBA is four numbers, or the name of a color (see
 * components/colorVariables.ts). A color gets its name from fontColorName,
 * or from an adjustment, which saves the color it produces when its block
 * ends: under the name of the color it adjusted plus a suffix, or, for a
 * unique hue, under the name of the hue. Every name must have a color by
 * the time it is used, however the blocks are shuffled.
 */
const checkFontColorNames = (t: ExperimentTable): Alert[] => {
  const colors = t.effectiveValues("fontColorRGBA");
  const givenNames = t.effectiveValues(FONT_COLOR_NAME);
  // Whether numbers are a color is for checkColorRGBAValues to say.
  const isNumbers = (cell: string) =>
    cell === "" || cell.includes(",") || isNumeric(cell);
  if (!t.params.includes(FONT_COLOR_NAME) && colors.every(isNumbers)) return [];

  const blocks = t.blocks().map(Number);
  const tasks = t.effectiveValues("targetTask");
  const errors: Alert[] = [];
  const columnLabels = (pairs: [string, number][]) =>
    pairs.map(([, i]) => conditionIndexToColumnName(i));

  const notColors: [string, number][] = [];
  const notNames: [string, number][] = [];
  const renamed: number[] = [];
  // The colors that fontColorName gives each name, and where.
  const given = new Map<string, [string, number][]>();
  // The names that adjustments save colors under, and in which block.
  const saved: { name: string; block: number; column: number }[] = [];
  // The names that fontColorRGBA uses, and where.
  const used = new Map<string, number[]>();

  for (let i = 0; i < t.conditionCount; i++) {
    const byName = isColorName(colors[i]);
    if (!byName && !isNumbers(colors[i])) notColors.push([colors[i], i]);
    if (givenNames[i] !== "" && !isColorName(givenNames[i]))
      notNames.push([givenNames[i], i]);
    else if (givenNames[i] !== "" && byName) renamed.push(i);
    else if (givenNames[i] !== "" && isNumbers(colors[i]))
      given.set(givenNames[i], [
        ...(given.get(givenNames[i]) ?? []),
        [colors[i], i],
      ]);
    if (byName) used.set(colors[i], [...(used.get(colors[i]) ?? []), i]);
    const name = byName
      ? colors[i]
      : isColorName(givenNames[i])
      ? givenNames[i]
      : "";
    if (name && isAdjustToEquiluminanceTask(tasks[i]))
      saved.push({
        name: name + EQUILUMINANCE_SUFFIX,
        block: blocks[i],
        column: i,
      });
    // A unique hue is saved under the name of the hue, e.g. UniqueRed.
    const hue = uniqueHueOfTask(tasks[i]);
    if (hue) saved.push({ name: hue.colorName, block: blocks[i], column: i });
  }

  if (notColors.length)
    errors.push(
      makeAlert({
        name: "fontColorRGBA is neither four numbers nor a color name",
        message: `${alertParameter(
          "fontColorRGBA",
        )} is four numbers from 0 to 1, or the name of a color. ${COLOR_NAME_RULE}`,
        hint: `${alertOffendingValuesLabel(
          "erroneous",
          columnLabels(notColors),
        )} ${valuesAtColumns(notColors)}.${quotationMarksHint(notColors)}`,
        parameters: ["fontColorRGBA"],
      }),
    );
  if (notNames.length)
    errors.push(
      makeAlert({
        name: "fontColorName is not a color name",
        message: `${alertParameter(
          FONT_COLOR_NAME,
        )} gives a name to the color in ${alertParameter(
          "fontColorRGBA",
        )}. ${COLOR_NAME_RULE}`,
        hint: `${alertOffendingValuesLabel(
          "erroneous",
          columnLabels(notNames),
        )} ${valuesAtColumns(notNames)}.${quotationMarksHint(notNames)}`,
        parameters: [FONT_COLOR_NAME],
      }),
    );
  if (renamed.length)
    errors.push(
      makeAlert({
        name: "fontColorName needs four numbers in fontColorRGBA",
        message: `${alertParameter(
          FONT_COLOR_NAME,
        )} gives a name to the four numbers in ${alertParameter(
          "fontColorRGBA",
        )}. It cannot give a second name to a color that ${alertParameter(
          "fontColorRGBA",
        )} uses by name.`,
        hint: `${columnsHint(renamed)}. Remove ${alertParameter(
          FONT_COLOR_NAME,
        )} there, or put four numbers in ${alertParameter("fontColorRGBA")}.`,
        parameters: [FONT_COLOR_NAME, "fontColorRGBA"],
      }),
    );

  for (const [name, colorsGiven] of given) {
    if (new Set(colorsGiven.map(([color]) => colorKey(color))).size > 1)
      errors.push(
        makeAlert({
          name: "Color name is given to different colors",
          message: `${alertParameter(
            FONT_COLOR_NAME,
          )} gives the name ${alertValue(
            name,
          )} to more than one color. A name stands for one color throughout the experiment.`,
          hint: `The colors are ${valuesAtColumns(colorsGiven)}.`,
          parameters: [FONT_COLOR_NAME],
        }),
      );
    const alsoSaved = saved.filter((s) => s.name === name);
    if (alsoSaved.length)
      errors.push(
        makeAlert({
          name: "Color name is both given and saved",
          message: `${alertParameter(
            FONT_COLOR_NAME,
          )} gives a color the name ${alertValue(
            name,
          )}, and that is also the name under which an adjusted color is saved.`,
          hint: `${columnsHint([
            ...colorsGiven.map(([, i]) => i),
            ...alsoSaved.map((s) => s.column),
          ])}. Choose another ${alertParameter(FONT_COLOR_NAME)}.`,
          parameters: [FONT_COLOR_NAME],
        }),
      );
  }

  // The conditions of a block run interleaved. If two of them save a color
  // under one name, which of the two the name keeps is a matter of chance.
  for (const name of used.keys()) {
    const columnsOfBlock = new Map<number, number[]>();
    for (const s of saved)
      if (s.name === name)
        columnsOfBlock.set(s.block, [
          ...(columnsOfBlock.get(s.block) ?? []),
          s.column,
        ]);
    for (const [block, columns] of columnsOfBlock) {
      if (columns.length < 2) continue;
      errors.push(
        makeAlert({
          name: "Color name is saved by more than one condition of a block",
          message: `${alertParameter(
            "fontColorRGBA",
          )} uses the color name ${alertValue(
            name,
          )}, but more than one condition of ${alertParameter(
            "block",
          )} ${alertValue(
            block,
          )} saves a color under that name. The conditions of a ${alertParameter(
            "block",
          )} are interleaved, so which color the name would keep is a matter of chance.`,
          hint: `${columnsHint(
            columns,
          )}. Put the conditions in different blocks, or give their colors different names.`,
          parameters: ["fontColorRGBA"],
        }),
      );
    }
  }

  const savedNames = [...new Set(saved.map((s) => s.name))];
  for (const [name, columns] of used) {
    if (given.has(name)) continue;
    const savers = saved.filter((s) => s.name === name);
    // Usable only in blocks after one that saves it,
    const tooEarly = columns.filter(
      (i) => !savers.some((s) => s.block < blocks[i]),
    );
    // and only if shuffling keeps them after it.
    const shuffled = columns.filter(
      (i) =>
        !tooEarly.includes(i) &&
        !savers.some(
          (s) =>
            s.block < blocks[i] && !shufflingCanReverse(t, s.block, blocks[i]),
        ),
    );
    if (shuffled.length) {
      const shuffleParameters = t.params.filter(isBlockShuffleGroupingParam);
      errors.push(
        makeAlert({
          name: "Shuffling can leave a color name without a color",
          message: `${alertParameter(
            "fontColorRGBA",
          )} uses the color name ${alertValue(
            name,
          )}, which is saved when ${alertParameter("block")} ${alertValue(
            Math.min(...savers.map((s) => s.block)),
          )} ends. Shuffling the blocks can make a use of it come before that.`,
          hint: `${columnsHint(shuffled)}. Set ${verballyEnumerate(
            shuffleParameters.map((parameter) => alertParameter(parameter)),
          )} so that the blocks that use the color stay after the one that saves it.`,
          parameters: ["fontColorRGBA", ...shuffleParameters],
        }),
      );
    }
    if (!tooEarly.length) continue;
    const closest = similarlySpelledCandidates(name, [
      ...given.keys(),
      ...savedNames,
    ]);
    // The name of a unique hue, which only its own task saves.
    const hue = UNIQUE_HUES.find((uniqueHue) => uniqueHue.colorName === name);
    errors.push(
      makeAlert({
        name: "Color name has no color",
        message:
          `${alertParameter("fontColorRGBA")} uses the color name ${alertValue(
            name,
          )}, but no color has that name when it is needed. ` +
          (savers.length
            ? `The color ${alertValue(name)} is saved when ${alertParameter(
                "block",
              )} ${alertValue(
                Math.min(...savers.map((s) => s.block)),
              )} ends, so only later blocks can use it.`
            : hue
            ? `The color ${alertValue(name)} is saved by ${alertParameter(
                "targetTask",
              )}=${alertValue(hue.task)}, and no condition has that task.`
            : `A color gets a name from ${alertParameter(
                FONT_COLOR_NAME,
              )}, or when the participant adjusts a named color: ${alertParameter(
                "targetTask",
              )}=${alertValue(
                ADJUST_TO_EQUILUMINANCE,
              )} saves its result under the name of the color it adjusts, followed by ${alertValue(
                EQUILUMINANCE_SUFFIX,
              )}.`),
        hint:
          `${columnsHint(tooEarly)}.` +
          (!savers.length && closest.length
            ? ` Did you mean ${alertValues(closest)}?`
            : ""),
        parameters: ["fontColorRGBA"],
      }),
    );
  }
  return errors;
};

/**
 * A unique hue trial (components/adjustToUniqueHue.ts) shows a disk that
 * has the lightness of the screen, with the chroma that the display can
 * show for every hue of its slider at that lightness. Near black and near
 * white that is hardly any chroma, and then the hue cannot be adjusted.
 */
const checkUniqueHueScreenColor = (t: ExperimentTable): Alert[] => {
  const tasks = t.effectiveValues("targetTask");
  const screenColors = t.effectiveValues("screenColorRGBA");
  const columns: number[] = [];
  const chromas: string[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    // Whether the screen color is a color is for checkColorRGBAValues to say.
    const arc = hueArcOf(tasks[i], screenColors[i]);
    if (!arc || hueArcIsUsable(arc)) continue;
    columns.push(i);
    chromas.push(alertValue(arc.chroma.toFixed(1)));
  }
  if (!columns.length) return [];
  return [
    makeAlert({
      name: "screenColorRGBA is too dark or too light for a unique hue",
      message: `A unique hue trial (${alertParameter(
        "targetTask",
      )}=${verballyEnumerate(
        UNIQUE_HUES.map((hue) => alertValue(hue.task)),
      )}) shows a disk that has the lightness of ${alertParameter(
        "screenColorRGBA",
      )}, with the chroma that the display can show for every hue of the slider at that lightness. Near black and near white that is hardly any: here it is less than ${alertValue(
        MIN_CHROMA,
      )}, too little for the hue to be adjusted.`,
      hint: `${columnsHint(
        columns,
      )}, where the chroma would be ${verballyEnumerate(
        chromas,
      )}. Use a mid-gray ${alertParameter(
        "screenColorRGBA",
      )}, such as ${alertValue("0.5, 0.5, 0.5, 1")}.`,
      parameters: ["screenColorRGBA"],
    }),
  ];
};

const checkResponsePossible = (t: ExperimentTable): Alert[] => {
  const media = [
    "responseClickedBool",
    "responseTypedBool",
    "responseSpokenBool",
    "simulateParticipantBool",
  ];
  const inc = media.filter((m) => t.params.includes(m));
  const exc = media.filter((m) => !t.params.includes(m));
  const defaults = exc.map((m) => t.glossary(m)?.default ?? "FALSE");
  const off: number[] = [];
  for (let ci = 0; ci < t.conditionCount; ci++) {
    const hasInc = inc.some(
      (m) => t.effectiveValue(m, ci).toLowerCase() === "true",
    );
    const hasExc = exc.some((_, i) => defaults[i].toLowerCase() === "true");
    const vd = Number(t.effectiveValue("viewingDistanceDesiredCm", ci));
    const nk = Number(t.effectiveValue("needKeypadBeyondCm", ci));
    if (!hasInc && !hasExc && !(vd > nk)) off.push(ci);
  }
  return off.length
    ? [
        makeAlert({
          name: "Experiment lacks any response",
          message:
            "At the moment, your experiment doesn't allow any response to the stimulus, so the test would wait forever. Whether it's a simulated response or the participant typing, clicking, or tapping (their phone), the test needs some kind of response.",
          hint: "",
          parameters: [
            "responseClickedBool",
            "responseTypedBool",
            "responseTypedEasyEyesKeypadBool",
            "simulateParticipantBool",
          ],
        }),
      ]
    : [];
};

const checkBlockUniqueValuesConsistent = (t: ExperimentTable): Alert[] => {
  const bp = [
    "viewingDistanceDesiredCm",
    "fixationLocationStrategy",
    "fixationOriginXYScreen",
    "targetKind",
    "simulateParticipantBool",
    "needKeypadBeyondCm",
    // Sound-output demand is block-level (one selection per block): both the
    // canonical and deprecated names are checked, which also catches blocks
    // split across the two names.
    "needSoundOutput",
    "needSoundOutputKind",
    ...t.params.filter(isBlockShuffleGroupingParam),
  ];
  const e: Alert[] = [];
  const blocks = t.blocks();
  for (const p of bp) {
    if (!t.params.includes(p)) continue;
    const vals = t.effectiveValues(p);
    const byBlock = new Map<string, string>();
    const bad = new Set<string>();
    for (let i = 0; i < blocks.length; i++) {
      if (byBlock.has(blocks[i]) && byBlock.get(blocks[i]) !== vals[i])
        bad.add(blocks[i]);
      byBlock.set(blocks[i], vals[i]);
    }
    if (bad.size) {
      const badList = [...bad];
      const multiple = badList.length > 1;
      e.push(
        makeAlert({
          name: "Values are not unique within blocks",
          message: `This parameter requires that all conditions within a ${alertParameter(
            "block",
          )} have the same value. Block${
            multiple ? "s" : ""
          } ${verballyEnumerate(badList)} request${
            multiple ? "" : "s"
          } different values.`,
          hint: "",
          parameters: [p],
        }),
      );
    }
  }
  // targetTask may differ within a block (a sound block can both identify
  // and detect), with one exception. A task that is a kind of trial of its
  // own (components/adjustmentKinds.ts) needs a block of that kind alone,
  // because a block is all one kind of trial. The four unique hue tasks are
  // one kind, so they may share a block.
  const tasks = t.effectiveValues("targetTask");
  const uniqueHueTasks = UNIQUE_HUES.map((hue) => hue.task);
  const targetTaskIs = `${alertParameter("targetTask")}=`;
  const aBlockIsOneKind = `and a ${alertParameter(
    "block",
  )} is all one kind of trial.`;
  for (const { kind, tasksOfKind, name, message, setTo } of [
    {
      kind: ADJUST_TO_EQUILUMINANCE,
      tasksOfKind: [ADJUST_TO_EQUILUMINANCE],
      name: "adjustToEquiluminance shares a block with another task",
      message: `${targetTaskIs}${alertValue(
        ADJUST_TO_EQUILUMINANCE,
      )} is a kind of trial of its own, ${aBlockIsOneKind} Every condition of its ${alertParameter(
        "block",
      )} must have that task, and no other.`,
      setTo: alertValue(ADJUST_TO_EQUILUMINANCE),
    },
    {
      kind: ADJUST_TO_UNIQUE_HUE,
      tasksOfKind: uniqueHueTasks,
      name: "A unique hue task shares a block with another task",
      message: `The unique hue tasks (${targetTaskIs}${verballyEnumerate(
        uniqueHueTasks.map(alertValue),
      )}) are a kind of trial of their own, ${aBlockIsOneKind} Every condition of their ${alertParameter(
        "block",
      )} must have one of those tasks, and no other.`,
      setTo: "one of those tasks",
    },
  ]) {
    const blocksOfKind = new Set(
      blocks.filter((_, i) =>
        getCategoriesFromString(tasks[i]).some((task) =>
          tasksOfKind.includes(task),
        ),
      ),
    );
    const otherTask = blocks.flatMap((block, i) =>
      blocksOfKind.has(block) && adjustmentKindOfTask(tasks[i]) !== kind
        ? [i]
        : [],
    );
    if (!otherTask.length) continue;
    e.push(
      makeAlert({
        name,
        message,
        hint: `${columnsHint(otherTask)}. Set ${alertParameter(
          "targetTask",
        )} to ${setTo} there, or move ${
          otherTask.length > 1 ? "those conditions" : "that condition"
        } to another ${alertParameter("block")}.`,
        parameters: ["targetTask"],
      }),
    );
  }
  return e;
};

const checkShuffleGroupsContiguous = (t: ExperimentTable): Alert[] => {
  const gs = t.params.filter(isBlockShuffleGroupingParam);
  if (!gs.length) return [];
  const np: string[] = [];
  const nv: string[][] = [];
  for (const g of gs) {
    const vals = t.effectiveValues(g);
    if (!valuesContiguous(vals)) {
      np.push(g);
      nv.push([...getNoncontiguousValues(vals)]);
    }
  }
  if (!np.length) return [];
  const multiple = nv.length > 1 || nv[0].length > 1;
  const offendingValues = nv.map(
    (v, i) =>
      `${verballyEnumerate(v.map(alertValue))} (${alertParameter(np[i])})`,
  );
  return [
    makeAlert({
      name: "Block shuffle groups aren't contiguous",
      message: `The ${multiple ? "groups" : "group"} ${limitedEnumerate(
        offendingValues,
      )} ${multiple ? "were" : "was"} found to be non-contiguous.`,
      hint: "",
      parameters: np,
    }),
  ];
};
const checkShuffleGroupsSubsets = (t: ExperimentTable): Alert[] => {
  const all = Object.keys(getGlossary()).filter(isBlockShuffleGroupingParam);
  const pres = all.filter((g) => t.params.includes(g));
  if (pres.length <= 1) return [];
  const np: string[] = [];
  const nv: string[][] = [];
  for (let i = 1; i < all.length; i++) {
    const c = all[i],
      p = all[i - 1];
    if (!t.params.includes(c)) continue;
    const cv = t.effectiveValues(c);
    const pv = t.params.includes(p)
      ? t.effectiveValues(p)
      : new Array(t.conditionCount).fill("");
    const ns = new Set<string>();
    for (let ci = 0; ci < t.conditionCount; ci++)
      if (cv[ci] !== "" && pv[ci] === "") ns.add(cv[ci]);
    if (ns.size) {
      np.push(c);
      nv.push([...ns]);
    }
  }
  if (!np.length) return [];
  const multiple = nv.length > 1 || nv[0].length > 1;
  const offendingValues = nv.map(
    (l, i) =>
      `${verballyEnumerate(l.map(alertValue))} (${alertParameter(np[i])})`,
  );
  return [
    makeAlert({
      name: "Block shuffle groups not a subset of containing groups",
      message: `Every ${alertParameter(
        "blockShuffleGroupN",
      )} group must belong to some ${alertParameter(
        "blockShuffleGroupN-1",
      )} group. The ${multiple ? "groups" : "group"} ${limitedEnumerate(
        offendingValues,
      )} ${
        multiple ? "were" : "was"
      } found to not be a subset of a containing group.`,
      hint: "",
      parameters: np,
    }),
  ];
};

// The pair guards the two trial-initiation modes.
const checkMutuallyExclusiveParameters = (t: ExperimentTable): Alert[] => {
  const groups: string[][] = [
    ["responseMustTrackContinuouslyBool", "responseMustClickCrosshairBool"],
  ];
  const off: [string[], string][] = [];
  for (const g of groups) {
    const pres = g.filter((p) => t.params.includes(p));
    if (pres.length <= 1) continue;
    const enabled = t.params.includes("conditionEnabledBool")
      ? t
          .effectiveValues("conditionEnabledBool")
          .map((v) => v.toLowerCase() === "true")
      : new Array(t.conditionCount).fill(true);
    for (let ci = 0; ci < t.conditionCount; ci++) {
      if (!enabled[ci]) continue;
      const tp = pres.filter(
        (p) => t.effectiveValue(p, ci).toLowerCase() === "true",
      );
      if (tp.length > 1) off.push([tp, conditionIndexToColumnName(ci)]);
    }
  }
  if (!off.length) return [];
  const parameterAndConditionsStrings = off.map(
    ([params, column]) => `${verballyEnumerate(params)} (column ${column})`,
  );
  return [
    makeAlert({
      name: "Multiple mutually exclusive parameters are true in the same condition",
      message: `Certain groups of parameters can't have multiple set to ${alertValue(
        "TRUE",
      )}. ${verballyEnumerate(
        parameterAndConditionsStrings,
      )} are mutually exclusive.`,
      hint: "",
      parameters: [...new Set(off.map((o) => o[0]).flat())],
    }),
  ];
};

const checkRsvpSpeechResponseModes = (t: ExperimentTable): Alert[] => {
  const off: number[] = [];
  for (let ci = 0; ci < t.conditionCount; ci++) {
    if (t.effectiveValue("targetKind", ci) !== "rsvpReading") continue;
    if (
      t.params.includes("conditionEnabledBool") &&
      t.effectiveValue("conditionEnabledBool", ci).toLowerCase() !== "true"
    )
      continue;
    if (
      t.effectiveValue("responseSpokenBool", ci).toLowerCase() === "true" &&
      t.effectiveValue("responseSpokenToExperimenterBool", ci).toLowerCase() ===
        "true"
    )
      off.push(ci);
  }
  return off.length
    ? [
        makeAlert({
          name: "Incompatible RSVP speech response modes",
          message: `When ${alertParameter("targetKind")} is ${alertValue(
            "rsvpReading",
          )}, ${alertParameter(
            "responseSpokenBool",
          )} (automatic speech recognition) and ${alertParameter(
            "responseSpokenToExperimenterBool",
          )} (human experimenter scoring) cannot both be ${alertValue(
            "TRUE",
          )} in the same condition.`,
          hint: `${columnsHint(
            off,
          )}. Set one of the two response parameters to ${alertValue(
            "FALSE",
          )}.`,
          parameters: [
            "responseSpokenBool",
            "responseSpokenToExperimenterBool",
            "targetKind",
          ],
        }),
      ]
    : [];
};

const checkCrosshairTrackingValues = (t: ExperimentTable): Alert[] => {
  const e: Alert[] = [];
  const neg: [string, number][] = [];
  t.effectiveValues("markingFixationStrokeThickening").forEach((v, i) => {
    if (Number(v) < 0) neg.push([v, i]);
  });
  if (neg.length) {
    const offending = verballyEnumerate(
      neg.map(
        ([v, i]) =>
          `${alertValue(v)} (column ${conditionIndexToColumnName(i)})`,
      ),
    );
    const plural = neg.length > 1;
    e.push(
      makeAlert({
        name: "Negative marking fixation stroke thickening value",
        message: `Values for ${alertParameter(
          "markingFixationStrokeThickening",
        )} must be non-negative multipliers. ${offending} ${
          plural ? "are" : "is"
        } negative.`,
        hint: "",
        parameters: ["markingFixationStrokeThickening"],
      }),
    );
  }
  const maxS = t.effectiveValues("responseMustTrackMaxSec");
  const minS = t.effectiveValues("responseMustTrackMinSec");
  const bad: [string[], number][] = [];
  for (let i = 0; i < t.conditionCount; i++)
    if (Number(maxS[i]) < Number(minS[i]) || Number(minS[i]) < 0)
      bad.push([[minS[i], maxS[i]], i]);
  if (bad.length) {
    const offending = verballyEnumerate(
      bad.map(
        ([[min, max], i]) =>
          `[${min}, ${max}] (column ${conditionIndexToColumnName(i)})`,
      ),
    );
    const plural = bad.length > 1;
    e.push(
      makeAlert({
        name: "Ill-defined fixation tracking interval",
        message: `For each condition, it is required that ${alertParameter(
          "responseMustTrackMinSec <= responseMustTrackMaxSec",
        )}. The interval${plural ? "s" : ""} ${offending} ${
          plural ? "are" : "is"
        } poorly-formed.`,
        hint: "",
        parameters: ["responseMustTrackMinSec", "responseMustTrackMaxSec"],
      }),
    );
  }
  return e;
};
const checkFixationLocation = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("fixationOriginXYScreen")) return [];
  const pos = t
    .effectiveValues("fixationOriginXYScreen")
    .map((s) => s.split(",").map(Number));
  const allowed = t.effectiveValues("fixationRequestedOffscreenBool");
  const off: Array<Offender<number[]>> = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (allowed[i].toLowerCase() === "true") continue;
    if (pos[i].some((z: number) => z > 1 || z < 0))
      off.push({ columnNumber: i, offendingValue: pos[i] });
  }
  return off.length
    ? [
        makeAlert({
          name: "Invalid fixation location requested",
          message: `Fixation was requested offscreen, ie ${alertParameter(
            "fixationOriginXYScreen",
          )} out of range [[0,0],[1,1]], where ${alertParameter(
            "fixationRequestedOffscreenBool",
          )} is false.`,
          hint:
            "Invalid fixation positions: " +
            verballyEnumerate(
              off.map(
                (o) =>
                  `${o.offendingValue} (column ${conditionIndexToColumnName(
                    o.columnNumber,
                  )})`,
              ),
            ),
          parameters: [
            "fixationOriginXYScreen",
            "fixationRequestedOffscreenBool",
          ],
        }),
      ]
    : [];
};
const checkThresholdParameterForRsvpReading = (t: ExperimentTable): Alert[] => {
  const tp = t.effectiveValues("thresholdParameter"),
    tk = t.effectiveValues("targetKind");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++)
    if (tk[i] === "rsvpReading" && tp[i].trim() === "") off.push(i);
  return off.length
    ? [
        makeAlert({
          name: "No thresholdParameter provided for rsvpReading task",
          message: `A non-empty ${alertParameter(
            "thresholdParameter",
          )} must be provided when ${alertParameter(
            "targetKind",
          )} = ${alertValue("rsvpReading")}.`,
          hint: columnsHint(off) + ".",
          parameters: ["thresholdParameter", "targetKind"],
        }),
      ]
    : [];
};
const checkThresholdParameterForDetectOrIdentify = (
  t: ExperimentTable,
): Alert[] => {
  const tp = t.effectiveValues("thresholdParameter"),
    tt = t.effectiveValues("targetTask"),
    tsl = t.effectiveValues("targetSoundList");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    const isDI = tt[i] === "detect" || (tt[i] === "identify" && tsl[i] === "");
    if (isDI && tp[i].trim() === "") off.push(i);
  }
  return off.length
    ? [
        makeAlert({
          name: "No thresholdParameter provided for detect or identify task",
          message: `When ${alertParameter("targetTask")} is ${alertValue(
            "detect",
          )} or ${alertValue("identify")}, ${alertParameter(
            "thresholdParameter",
          )} must specify a target metric: ${alertValueHtml(
            alertParameter("targetSizeDeg"),
          )}, ${alertValueHtml(alertParameter("spacingDeg"))}, ${alertValueHtml(
            alertParameter("targetSoundDBSPL"),
          )}, etc.`,
          hint: columnsHint(off) + ".",
          parameters: ["thresholdParameter", "targetTask"],
        }),
      ]
    : [];
};
const checkSoundFolderForSoundKind = (t: ExperimentTable): Alert[] => {
  const targetKindCells = conditionParameterCells(t, "targetKind");
  const kindsAt = (column: number) =>
    new Set(
      targetKindCells
        .filter((cell) => cell.column === column)
        .map((cell) => cell.value),
    );
  const soundOff: ConditionParameterCell[] = [];
  const vocoderTargetOff: ConditionParameterCell[] = [];
  const vocoderMaskerOff: ConditionParameterCell[] = [];
  for (const cell of conditionParameterCells(t, "targetSoundFolder")) {
    if (cell.value.trim() !== "") continue;
    const kinds = kindsAt(cell.column);
    if (kinds.has("sound")) soundOff.push(cell);
    if (kinds.has("vocoderPhrase")) vocoderTargetOff.push(cell);
  }
  // Glossary targetKind=vocoderPhrase: "The targetSoundFolder and
  // maskerSoundFolder each contain a hierarchy of folders containing
  // 16-channel sound files"; every trial mixes target and masker talkers.
  for (const cell of conditionParameterCells(t, "maskerSoundFolder")) {
    if (kindsAt(cell.column).has("vocoderPhrase") && cell.value.trim() === "")
      vocoderMaskerOff.push(cell);
  }
  const columnsOf = (cells: ConditionParameterCell[]) => [
    ...new Set(cells.map((cell) => cell.column)),
  ];
  const hintFor = (cells: ConditionParameterCell[]) => {
    if (!cells.some((cell) => cell.instance))
      return columnsHint(columnsOf(cells)) + ".";
    const locations = [
      ...new Set(
        cells.map(
          (cell) =>
            `column ${conditionIndexToColumnName(cell.column)}${
              cell.instance ? ` (instance ${cell.instance})` : ""
            }`,
        ),
      ),
    ];
    return `Check ${verballyEnumerate(locations)}.`;
  };
  const alerts: Alert[] = [];
  if (soundOff.length)
    alerts.push(
      makeAlert({
        name: "Sound target requires targetSoundFolder",
        message: `When ${alertParameter("targetKind")} = ${alertValue(
          "sound",
        )}, ${alertParameter(
          "targetSoundFolder",
        )} must name the zip archive of sound files: it is the only source of the sounds played in a sound experiment.`,
        hint: hintFor(soundOff),
        parameters: ["targetKind", "targetSoundFolder"],
      }),
    );
  if (vocoderTargetOff.length)
    alerts.push(
      makeAlert({
        name: "vocoderPhrase target requires targetSoundFolder",
        message: `When ${alertParameter("targetKind")} = ${alertValue(
          "vocoderPhrase",
        )}, ${alertParameter(
          "targetSoundFolder",
        )} must name the zip archive of target talker files: every trial plays a target phrase drawn from it.`,
        hint: hintFor(vocoderTargetOff),
        parameters: ["targetKind", "targetSoundFolder"],
      }),
    );
  if (vocoderMaskerOff.length)
    alerts.push(
      makeAlert({
        name: "vocoderPhrase masker requires maskerSoundFolder",
        message: `When ${alertParameter("targetKind")} = ${alertValue(
          "vocoderPhrase",
        )}, ${alertParameter(
          "maskerSoundFolder",
        )} must name the zip archive of masker talker files: every trial plays a masker phrase from it alongside the target.`,
        hint: hintFor(vocoderMaskerOff),
        parameters: ["targetKind", "maskerSoundFolder"],
      }),
    );
  return alerts;
};
const checkTargetTaskPresent = (t: ExperimentTable): Alert[] => {
  const tt = t.effectiveValues("targetTask");
  const qa = t.params.filter(isQuestionParam);
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (tt[i].trim() !== "") continue;
    // Empty targetTask is allowed only when EasyEyes can infer questionAndAnswer,
    // i.e. a questionAndAnswer/questionAnswer parameter has a value in this condition.
    const inferableQA = qa.some((p) => t.effectiveValue(p, i).trim() !== "");
    if (!inferableQA) off.push(i);
  }
  if (!off.length) return [];
  const plural = off.length > 1;
  return [
    makeAlert({
      name: "No targetTask provided",
      message: `Lacking a ${alertParameter(
        "targetTask",
      )}, EasyEyes cannot determine the purpose of ${
        plural
          ? `these ${alertParameter("block")}s`
          : `this ${alertParameter("block")}`
      }. Every ${alertParameter("block")} needs a ${alertParameter(
        "targetTask",
      )} so EasyEyes knows what to do: present a task, ask a question, or display text.`,
      hint: `Set ${alertParameter("targetTask")} to one of: ${alertValues([
        "identify",
        "detect",
        "questionAnswer",
        "questionAndAnswer",
        "adjust",
      ])}. To display a page of text (e.g. reading or a beauty rating), use ${alertParameter(
        "targetTask",
      )}=${alertValue("identify")} with ${alertParameter(
        "targetKind",
      )}=${alertValue("reading")} and ${alertParameter(
        "thresholdParameter",
      )}=${alertValueHtml(
        alertParameter("targetDurationSec"),
      )}.<br/>Note: ${alertValue(
        "questionAnswer",
      )} is the newer version and will eventually replace ${alertValue(
        "questionAndAnswer",
      )}.<br/>${columnsHint(off) + "."}`,
      parameters: ["targetTask"],
    }),
  ];
};
const checkTargetKindPresent = (t: ExperimentTable): Alert[] => {
  const tk = t.effectiveValues("targetKind");
  const tt = t.effectiveValues("targetTask");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (tk[i] !== "") continue;
    // A task that is a kind of trial of its own (adjustToEquiluminance, a
    // unique hue) brings its own stimulus.
    if (adjustmentKindOfTask(tt[i])) continue;
    // Empty targetKind is otherwise legal only for questionAndAnswer
    // conditions, which need no stimulus kind. (Q&A-only conditions have
    // empty targetTask.)
    const needsKind = getCategoriesFromString(tt[i]).some(
      (s) => s !== "" && s !== "questionAndAnswer" && s !== "questionAnswer",
    );
    if (needsKind) off.push(i);
  }
  if (!off.length) return [];
  const plural = off.length > 1;
  return [
    makeAlert({
      name: "No targetKind provided",
      message: `Lacking a ${alertParameter(
        "targetKind",
      )}, EasyEyes cannot determine what stimulus to present for the given ${alertParameter(
        "targetTask",
      )} (${plural ? "conditions" : "condition"}). `,
      hint: `An empty ${alertParameter(
        "targetKind",
      )} is only defined for questionAndAnswer conditions.<br/>${
        columnsHint(off) + "."
      }`,
      parameters: ["targetKind"],
    }),
  ];
};
const checkRsvpReadingWordsMultiple = (t: ExperimentTable): Alert[] => {
  const tk = t.effectiveValues("targetKind"),
    nw = t.effectiveValues("rsvpReadingNumberOfWords"),
    wps = t.effectiveValues("rsvpReadingWordsPerScreen");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (tk[i] !== "rsvpReading") continue;
    if (Number(wps[i]) > 0 && Number(nw[i]) % Number(wps[i]) !== 0) off.push(i);
  }
  return off.length
    ? [
        makeAlert({
          name: "rsvpReadingNumberOfWords is not a multiple of rsvpReadingWordsPerScreen",
          message: `${alertParameter(
            "rsvpReadingNumberOfWords",
          )} must be a multiple of ${alertParameter(
            "rsvpReadingWordsPerScreen",
          )} so that each screen displays the same number of words.`,
          hint: columnsHint(off) + ".",
          parameters: ["rsvpReadingNumberOfWords", "rsvpReadingWordsPerScreen"],
        }),
      ]
    : [];
};
const checkFlankerTypeDefinedAtLocation = (t: ExperimentTable): Alert[] => {
  const tk = t.effectiveValues("targetKind"),
    tt = t.effectiveValues("targetTask"),
    tp = t.effectiveValues("thresholdParameter");
  const xa = t.effectiveValues("targetEccentricityXDeg"),
    ya = t.effectiveValues("targetEccentricityYDeg"),
    sd = t.effectiveValues("spacingDirection");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (tk[i] !== "letter" || tt[i] !== "identify" || tp[i] !== "spacingDeg")
      continue;
    const fov = Number(xa[i]) === 0 && Number(ya[i]) === 0;
    const fovF = ["horizontal", "vertical", "horizontalAndVertical"].includes(
      sd[i],
    );
    if (fov !== fovF) off.push(i);
  }
  return off.length
    ? [
        makeAlert({
          name: "Requested flanker type is undefined at requested eccentricity",
          message:
            "Horizontal and vertical flankers are only defined at the fovea; radial and tangential flankers are only defined at the periphery.",
          hint: columnsHint(off),
          parameters: [
            "spacingDirection",
            "targetEccentricityXDeg",
            "targetEccentricityYDeg",
            "targetKind",
            "targetTask",
          ],
        }),
      ]
    : [];
};
// readingPages is the number of pages to read, or -1 to read to the end of
// the corpus. No other negative value, and no fraction, has a meaning; the
// runtime would silently make a strange number of pages.
const checkReadingPagesValid = (t: ExperimentTable): Alert[] => {
  const tk = t.effectiveValues("targetKind"),
    pages = t.effectiveValues("readingPages"),
    endless = t.effectiveValues("readingCorpusEndlessBool");
  const invalid: [string, number][] = [];
  const endlessConflict: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (tk[i] !== "reading") continue;
    const n = Number(pages[i]);
    // Non-numeric values are the type checker's job, not this check's.
    if (pages[i] === "" || !isNumeric(pages[i])) continue;
    if (!Number.isInteger(n) || n < -1) invalid.push([pages[i], i]);
    // Reading to the end of a corpus that loops forever never ends.
    else if (n === -1 && endless[i].toLowerCase() === "true")
      endlessConflict.push(i);
  }
  const e: Alert[] = [];
  if (invalid.length)
    e.push(
      makeAlert({
        name: "Invalid readingPages",
        message: `${alertParameter(
          "readingPages",
        )} must be a whole number of pages (0 or more), or -1 to read to the end of ${alertParameter(
          "readingCorpus",
        )}.`,
        hint: `Found ${valuesAtColumns(invalid)}.`,
        parameters: ["readingPages"],
      }),
    );
  if (endlessConflict.length)
    e.push(
      makeAlert({
        name: "readingPages=-1 conflicts with readingCorpusEndlessBool",
        message: `Setting ${alertParameter(
          "readingCorpusEndlessBool",
        )}=${alertValue("TRUE")} is incompatible with setting ${alertParameter(
          "readingPages",
        )}=${alertValue(-1)}; the compiler will throw a fatal error.`,
        hint: `Set ${alertParameter(
          "readingCorpusEndlessBool",
        )} to ${alertValue(
          "FALSE",
        )}, or ask for a specific number of pages by setting ${alertParameter(
          "readingPages",
        )} to ${alertValue(0)} or more. ${alertParameter(
          "readingPages",
        )} is ${alertValue(
          -1,
        )} unless you say otherwise, so you may see this even with an empty ${alertParameter(
          "readingPages",
        )} row. ${columnsHint(endlessConflict)}.`,
        parameters: ["readingPages", "readingCorpusEndlessBool"],
      }),
    );
  return e;
};
// End-of-reading questions (readingNumberOfQuestions > 0) are answered by
// clicking the answer words on screen and/or by the EasyEyes keypad (the
// keypad alphabet syncs to the answer options when the question screen
// mounts; see components/showCharacterSet.js + keypad.js). Neither plain
// typing nor anything else reaches that screen, so responseClickedBool
// FALSE with no keypad in use is an illegal state: unanswerable, the run
// would wait forever.
const checkReadingQuestionsAreAnswerable = (t: ExperimentTable): Alert[] => {
  // Disabled conditions never run — don't check them.
  const enabled = t.params.includes("conditionEnabledBool")
    ? t
        .effectiveValues("conditionEnabledBool")
        .map((v) => v.toLowerCase() === "true")
    : new Array(t.conditionCount).fill(true);
  const tk = t.effectiveValues("targetKind"),
    clicked = t.effectiveValues("responseClickedBool"),
    questions = t.effectiveValues("readingNumberOfQuestions"),
    distances = t.effectiveValues("viewingDistanceDesiredCm"),
    thresholds = t.effectiveValues("needKeypadBeyondCm");
  const off: number[] = [];
  for (let ci = 0; ci < t.conditionCount; ci++) {
    if (!enabled[ci]) continue;
    if (tk[ci] !== "reading") continue;
    if (!(Number(questions[ci]) > 0)) continue;
    if (clicked[ci].trim().toLowerCase() !== "false") continue;
    const keypadInUse = Number(distances[ci]) > Number(thresholds[ci]);
    if (keypadInUse) continue;
    off.push(ci);
  }
  if (!off.length) return [];
  const plural = off.length > 1;
  return [
    makeAlert({
      name: "Reading questions cannot be answered",
      message: `Reading questions (${alertParameter(
        "readingNumberOfQuestions",
      )}) are answered only by clicking the answer words on screen or by the EasyEyes keypad (when ${alertParameter(
        "viewingDistanceDesiredCm",
      )} exceeds ${alertParameter(
        "needKeypadBeyondCm",
      )}). Typing cannot answer them, so with ${alertParameter(
        "responseClickedBool",
      )} ${alertValue(
        "FALSE",
      )} and no keypad in use the participant could never answer and the experiment would wait forever.`,
      hint: `Set ${alertParameter("responseClickedBool")} ${alertValue(
        "TRUE",
      )} for ${
        plural ? "these reading conditions" : "this reading condition"
      }, or enable the keypad, or remove the reading questions. The offending ${
        plural ? "columns are" : "column is"
      }: ${verballyEnumerate(off.map((b) => conditionIndexToColumnName(b)))}`,
      parameters: [
        "readingNumberOfQuestions",
        "responseClickedBool",
        "viewingDistanceDesiredCm",
        "needKeypadBeyondCm",
      ],
    }),
  ];
};
const checkReadingSpeech = (t: ExperimentTable): Alert[] => {
  const conditions = readingSpeechConditions(t);
  if (!conditions.length) return [];
  const questions = t.params.filter(isQuestionParam);
  const tasks: number[] = [];
  const providers: number[] = [];
  const languages: number[] = [];
  for (const ci of conditions) {
    if (
      t.effectiveValue("targetKind", ci) !== "reading" ||
      t.effectiveValue("targetTask", ci) !== "identify" ||
      questions.some((name) => t.effectiveValue(name, ci))
    ) {
      tasks.push(ci);
      continue;
    }

    // Leave invalid glossary categories to checkParameterTypes. Even legal
    // categories can be unusable here (lists, empty defaults, symbol fonts).
    const needsCheck = (name: string) => {
      const entry = t.glossary(name);
      return (
        !entry ||
        !t.params.includes(name) ||
        _typeCheck(entry)(t.effectiveValue(name, ci))
      );
    };
    const provider = t.effectiveValue("readingSTTProvider", ci);
    if (
      needsCheck("readingSTTProvider") &&
      provider !== "geminiTranscribe" &&
      provider !== "elevenLabs"
    )
      providers.push(ci);
    if (needsCheck("fontLanguage")) {
      try {
        new Intl.Locale(
          t.effectiveValue("fontLanguage", ci).replace(/_/g, "-"),
        );
      } catch {
        languages.push(ci);
      }
    }
  }
  const errors: Alert[] = [];
  if (tasks.length)
    errors.push(
      makeAlert({
        name: "Incompatible reading speech task",
        message: `${alertParameter(
          "readingSpeechBool",
        )} requires ${alertParameter("targetKind")} ${alertValue(
          "reading",
        )} and ${alertParameter("targetTask")} ${alertValue(
          "identify",
        )} without a question on the page. Questions after reading are allowed.`,
        hint: `${columnsHint(tasks)}. Correct the task or set ${alertParameter(
          "readingSpeechBool",
        )} to ${alertValue("FALSE")}.`,
        parameters: [
          "readingSpeechBool",
          "targetKind",
          "targetTask",
          ...questions.filter((name) =>
            tasks.some((ci) => t.effectiveValue(name, ci)),
          ),
        ],
      }),
    );
  if (providers.length)
    errors.push(
      makeAlert({
        name: "Invalid reading speech provider",
        message: `${alertParameter(
          "readingSpeechBool",
        )} requires one speech recognition provider.`,
        hint: `${columnsHint(providers)}. Set ${alertParameter(
          "readingSTTProvider",
        )} to ${alertValue("geminiTranscribe")} or ${alertValue(
          "elevenLabs",
        )}.`,
        parameters: ["readingSpeechBool", "readingSTTProvider"],
      }),
    );
  if (languages.length)
    errors.push(
      makeAlert({
        name: "Missing or invalid reading speech language",
        message: `${alertParameter(
          "fontLanguage",
        )} must specify one spoken language for reading aloud.`,
        hint: `${columnsHint(
          languages,
        )}. Use the language of the text, not necessarily the language of the instructions.`,
        parameters: ["readingSpeechBool", "fontLanguage"],
      }),
    );
  return errors;
};

const checkCorpusSpecifiedForReadingTasks = (t: ExperimentTable): Alert[] => {
  const tk = t.effectiveValues("targetKind"),
    rc = t.effectiveValues("readingCorpus");
  const e: Alert[] = [];
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++)
    if (tk[i].includes("eading") && rc[i] === "") off.push(i);
  if (off.length)
    e.push(
      makeAlert({
        name: "No corpus specified for reading task",
        message: `A source text file, or corpus, must be provided when ${alertParameter(
          "targetKind",
        )} is ${alertValue("reading")} or ${alertValue("rsvpReading")}.`,
        hint: columnsHint(off),
        parameters: ["readingCorpus", "targetKind"],
      }),
    );
  if (t.params.includes("readingCorpusFoils")) {
    const foils = t.effectiveValues("readingCorpusFoils");
    const foilsOff: number[] = [];
    for (let i = 0; i < t.conditionCount; i++)
      if (foils[i] !== "" && tk[i] !== "rsvpReading") foilsOff.push(i);
    if (foilsOff.length)
      e.push(
        makeAlert({
          name: "Invalid reading corpus foils",
          message: `At the moment, ${alertParameter(
            "readingCorpusFoils",
          )} is only allowed when ${alertParameter(
            "targetKind",
          )} is ${alertValue("rsvpReading")}.`,
          hint: columnsHint(foilsOff),
          parameters: ["readingCorpusFoils", "targetKind"],
        }),
      );
  }
  return e;
};
const checkThresholdAllowedTrialsOverRequested = (
  t: ExperimentTable,
): Alert[] => {
  if (!t.params.includes("thresholdAllowedTrialRatio")) return [];
  const off: [string, number][] = [];
  t.effectiveValues("thresholdAllowedTrialRatio").forEach((v, i) => {
    if (Number(v) < 1) off.push([v, i]);
  });
  return off.length
    ? [
        makeAlert({
          name: "thresholdAllowedTrialRatio is less than one",
          message: `${alertParameter(
            "thresholdAllowedTrialRatio",
          )} must be greater than or equal to ${alertValue(1)}.`,
          hint: columnsHint(off.map(([_, i]) => i)),
          parameters: ["thresholdAllowedTrialRatio"],
        }),
      ]
    : [];
};
const checkCalibrationTimesNotZero = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("calibrateScreenSizeTimes")) return [];
  const off: number[] = [];
  t.effectiveValues("calibrateScreenSizeTimes").forEach((v, i) => {
    if (Number(v) === 0) off.push(i);
  });
  return off.length
    ? [
        makeAlert({
          name: "Calibration times cannot be zero",
          message: `${alertParameter(
            "calibrateScreenSizeTimes",
          )} cannot be ${alertValue(
            0,
          )}. Please set it to a positive integer value.`,
          hint: columnsHint(off),
          parameters: ["calibrateScreenSizeTimes"],
        }),
      ]
    : [];
};
const checkImageTargetKindParametersValid = (t: ExperimentTable): Alert[] => {
  if (
    !t.params.includes("targetKind") ||
    !t.params.includes("targetImageFolder") ||
    !t.params.includes("targetTask")
  )
    return [];
  const tk = t.effectiveValues("targetKind"),
    tif = t.effectiveValues("targetImageFolder"),
    tt = t.effectiveValues("targetTask");
  const e: Alert[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (tk[i] !== "image") continue;
    if (!tif[i])
      e.push(
        makeAlert({
          name: "Image folder is not specified",
          message: `When ${alertParameter("targetKind")} is ${alertValue(
            "image",
          )}, then ${alertParameter("targetImageFolder")} must be present.`,
          hint: "Please check the targetKind and targetImageFolder parameters.",
          parameters: ["targetImageFolder"],
        }),
      );
    if (
      tt[i] !== "identify" &&
      tt[i] !== "questionAndAnswer" &&
      tt[i] !== "adjust"
    )
      e.push(
        makeAlert({
          name: "Invalid target task",
          message: `When ${alertParameter("targetKind")} is ${alertValue(
            "image",
          )}, then ${alertParameter(
            "targetTask",
          )} should either be ${alertValue("identify")} or ${alertValue(
            "questionAndAnswer",
          )}.`,
          hint: "Please check the targetKind and targetTask parameters.",
          parameters: ["targetTask"],
        }),
      );
  }
  return e;
};
const checkShowImageSpareFractionForQuestionAnswer = (
  t: ExperimentTable,
): Alert[] => {
  if (!t.params.includes("showImage")) return [];
  const qa = t.params.filter(isQuestionParam);
  if (!qa.length) return [];
  const si = t.effectiveValues("showImage"),
    sf = t.effectiveValues("showImageSpareFraction");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (!si[i]) continue;
    if (!qa.some((p) => t.effectiveValue(p, i) !== "")) continue;
    const f = Number(sf[i]);
    if (!Number.isFinite(f) || f <= 0) off.push(i);
  }
  if (!off.length) return [];
  const plural = off.length > 1;
  return [
    makeAlert({
      name: "showImageSpareFraction must be > 0 when combining showImage with questionAnswer",
      message: `When ${alertParameter(
        "showImage",
      )} is set and a ${alertParameter(
        "questionAnswer",
      )} parameter is also provided, ${alertParameter(
        "showImageSpareFraction",
      )} must be greater than 0 to leave room for the question.`,
      hint: `The offending ${
        plural ? "columns are" : "column is"
      }: ${verballyEnumerate(off.map((b) => conditionIndexToColumnName(b)))}`,
      parameters: ["showImage", "showImageSpareFraction", "questionAnswer"],
    }),
  ];
};
const checkTargetImageSpareFractionRange = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("targetImageSpareFraction")) return [];
  const sf = t.effectiveValues("targetImageSpareFraction");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    const f = Number(sf[i]);
    if (!Number.isFinite(f) || f < 0 || f >= 1) off.push(i);
  }
  if (!off.length) return [];
  const plural = off.length > 1;
  return [
    makeAlert({
      name: "targetImageSpareFraction must be at least 0 and less than 1",
      message: `${alertParameter(
        "targetImageSpareFraction",
      )} is the fraction of the screen reserved for the question, so it must be at least 0 and less than 1.`,
      hint: `The offending ${
        plural ? "columns are" : "column is"
      }: ${verballyEnumerate(off.map((b) => conditionIndexToColumnName(b)))}`,
      parameters: ["targetImageSpareFraction"],
    }),
  ];
};
// Warn only where it matters: image/reading shown with a questionAndAnswer,
// whose question sits in the spare section. ≤0.2 (incl. default 0) risks overlap.
const checkTargetImageSpareFractionTooSmall = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("targetImageSpareFraction")) return [];
  if (!t.params.includes("targetKind")) return [];

  const questionParams = t.params.filter(isQuestionParam);
  if (questionParams.length === 0) return [];

  const targetKind = t.effectiveValues("targetKind");
  const spareFraction = t.effectiveValues("targetImageSpareFraction");
  const questionValues = questionParams.map((p) => t.effectiveValues(p));

  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    const kind = String(targetKind[i]).trim();
    if (kind !== "image" && kind !== "reading") continue;
    const hasQuestion = questionValues.some(
      (vals) => vals[i] !== undefined && String(vals[i]).trim().length > 0,
    );
    if (!hasQuestion) continue;
    const f = Number(spareFraction[i]);
    if (!Number.isFinite(f) || f <= 0.2) off.push(i);
  }
  if (!off.length) return [];
  const plural = off.length > 1;
  return [
    makeAlert({
      kind: "warning",
      name: "targetImageSpareFraction caution",
      message: `When an image (${alertParameter("targetKind")}=${alertValue(
        "image",
      )}) or a page of text (${alertParameter("targetKind")}=${alertValue(
        "reading",
      )}) is shown together with a ${alertParameter(
        "questionAndAnswer",
      )}, ${alertParameter(
        "targetImageSpareFraction",
      )} is the fraction of the screen reserved for the question. A value at or below ${alertValue(
        0.2,
      )} (including the default ${alertValue(
        0,
      )}) leaves little or no room, so the question may overlap the target. We suggest about ${alertValue(
        0.3,
      )}.`,
      hint: `The offending ${
        plural ? "columns are" : "column is"
      }: ${verballyEnumerate(off.map((b) => conditionIndexToColumnName(b)))}`,
      parameters: ["targetImageSpareFraction"],
    }),
  ];
};
const checkScreenSizeParametersValid = (t: ExperimentTable): Alert[] => {
  const e: Alert[] = [];
  const chk = (p: string, name: string, pred: (n: number) => boolean) => {
    if (!t.params.includes(p)) return;
    const off: number[] = [];
    t.effectiveValues(p).forEach((v, i) => {
      if (pred(Number(v))) off.push(i);
    });
    if (off.length)
      e.push(
        makeAlert({
          name,
          message: "Screen size parameters must be positive.",
          hint: columnsHint(off),
          parameters: [p],
        }),
      );
  };
  chk(
    "targetMinPhysicalPx",
    "Screen size parameters are not positive",
    (n) => n <= 0,
  );
  chk(
    "needTargetAsSmallAsDeg",
    "Screen size parameters are not positive",
    (n) => n <= 0,
  );
  chk(
    "needScreenWidthDeg",
    "Screen size parameters are negative",
    (n) => n < 0,
  );
  chk(
    "needScreenHeightDeg",
    "Screen size parameters are negative",
    (n) => n < 0,
  );
  return e;
};
type NumericRange = {
  param: string;
  name: string;
  requirement: string;
  /** True when the value is NOT allowed. Non-numeric values are left to
   *  checkParameterTypes. */
  bad: (n: number) => boolean;
};

/** One alert per parameter, listing every offending value and its column. */
const rangeAlerts = (t: ExperimentTable, ranges: NumericRange[]): Alert[] => {
  const e: Alert[] = [];
  for (const { param, name, requirement, bad } of ranges) {
    if (!t.params.includes(param)) continue;
    const values = t.effectiveValues(param);
    const off: number[] = [];
    values.forEach((v, i) => {
      if (isNumeric(v) && bad(Number(v))) off.push(i);
    });
    if (!off.length) continue;
    e.push(
      makeAlert({
        name,
        message: `${alertParameter(param)} ${requirement}.`,
        hint: `The offending ${
          off.length > 1 ? "values are" : "value is"
        }: ${valuesAtColumns(off.map((i) => [values[i], i]))}.`,
        parameters: [param],
      }),
    );
  }
  return e;
};

/** QUEST primes its prior with the LOG of the guess, and needs a positive
 *  SD and steepness; the probabilities must be probabilities. Anything else
 *  is accepted at compile time only to crash the block mid-run (jsQUEST:
 *  "Extrapolation is not supported"). */
const checkQuestParametersValid = (t: ExperimentTable): Alert[] =>
  rangeAlerts(t, [
    {
      param: "thresholdGuess",
      name: "Out-of-range QUEST parameter",
      requirement:
        "must be greater than 0, because QUEST uses the log of your guess",
      bad: (n) => n <= 0,
    },
    {
      param: "thresholdGuessLogSd",
      name: "Out-of-range QUEST parameter",
      requirement: "must be greater than 0",
      bad: (n) => n <= 0,
    },
    {
      param: "thresholdBeta",
      name: "Out-of-range QUEST parameter",
      requirement: "must be greater than 0",
      bad: (n) => n <= 0,
    },
    {
      param: "thresholdDelta",
      name: "Out-of-range QUEST parameter",
      requirement:
        "must be at least 0 and less than 1, because it is a probability",
      bad: (n) => n < 0 || n >= 1,
    },
    {
      param: "thresholdGamma",
      name: "Out-of-range QUEST parameter",
      requirement:
        "must be at least 0 and less than 1, because it is a probability",
      bad: (n) => n < 0 || n >= 1,
    },
    {
      param: "thresholdProportionCorrect",
      name: "Out-of-range QUEST parameter",
      requirement:
        "must be greater than 0 and less than 1, because it is a probability",
      bad: (n) => n <= 0 || n >= 1,
    },
  ]);

/** The vocoder response screen renders one forced-choice column per
 *  #Category in targetSoundPhrase; with none, the participant can never
 *  answer. */
const checkTargetSoundPhraseCategories = (t: ExperimentTable): Alert[] => {
  const alerts: Alert[] = [];
  const targetKindCells = conditionParameterCells(t, "targetKind");
  const isVocoderColumn = (column: number) =>
    targetKindCells.some(
      (cell) => cell.column === column && cell.value === "vocoderPhrase",
    );
  const offender = ({ column, instance }: ConditionParameterCell) =>
    `column ${conditionIndexToColumnName(column)}${
      instance ? ` (instance ${instance})` : ""
    }`;
  for (const { param, fallback, requireCategory } of [
    {
      param: "targetSoundPhrase",
      fallback: VOCODER_TARGET_PHRASE,
      requireCategory: true,
    },
    {
      param: "maskerSoundPhrase",
      fallback: VOCODER_MASKER_PHRASE,
      requireCategory: false,
    },
  ]) {
    if (!t.params.includes(param)) continue;
    const groups = new Map<
      string,
      { problem: VocoderPhraseProblem; cells: ConditionParameterCell[] }
    >();
    for (const cell of conditionParameterCells(t, param)) {
      if (!isVocoderColumn(cell.column)) continue;
      const phrase = resolveVocoderPhrase(cell.value, fallback);
      for (const problem of validateVocoderPhrase(phrase, {
        requireCategory,
      })) {
        const key = `${problem.kind}:${"name" in problem ? problem.name : ""}`;
        const group = groups.get(key) ?? { problem, cells: [] };
        group.cells.push(cell);
        groups.set(key, group);
      }
    }
    for (const { problem, cells } of groups.values()) {
      const offending = verballyEnumerate(cells.map(offender));
      if (problem.kind === "empty-phrase") {
        alerts.push(
          makeAlert({
            name: "Vocoder phrase has no audio words",
            message: `${alertParameter(
              param,
            )} contains formatting but no spoken words.`,
            hint: `Provide at least one word in ${alertParameter(
              param,
            )}, or clear it to use the default phrase. Offending: ${offending}.`,
            parameters: [param, "targetKind"],
          }),
        );
      } else if (problem.kind === "no-category") {
        alerts.push(
          makeAlert({
            name: "targetSoundPhrase has no response category",
            message: `When ${alertParameter("targetKind")} = ${alertValue(
              "vocoderPhrase",
            )}, ${alertParameter(
              "targetSoundPhrase",
            )} must include at least one category (for example ${alertValue(
              "#Color",
            )}), because the observer answers by selecting one word from each category column.`,
            hint: `Add a #Category to ${alertParameter(
              "targetSoundPhrase",
            )} or clear it to use the default phrase. Offending: ${offending}.`,
            parameters: ["targetSoundPhrase", "targetKind"],
          }),
        );
      } else if (problem.kind === "empty-category") {
        alerts.push(
          makeAlert({
            name: "Vocoder phrase has an empty category",
            message: `${alertParameter(
              param,
            )} contains a bare # with no category name.`,
            hint: `Give every #Category a name in ${alertParameter(
              param,
            )}. Offending: ${offending}.`,
            parameters: [param, "targetKind"],
          }),
        );
      } else {
        alerts.push(
          makeAlert({
            name: "Vocoder phrase repeats a category",
            message: `When ${alertParameter("targetKind")} = ${alertValue(
              "vocoderPhrase",
            )}, ${alertParameter(param)} repeats the ${alertValue(
              `#${problem.name}`,
            )} category. Each category may appear only once because the response screen has one column per category name.`,
            hint: `Keep one occurrence of ${alertValue(
              `#${problem.name}`,
            )} in ${alertParameter(param)}. Offending: ${offending}.`,
            parameters: [param, "targetKind"],
          }),
        );
      }
    }
  }
  const lengthMismatches: string[] = [];
  const targetCells = conditionParameterCells(t, "targetSoundPhrase");
  const maskerCells = conditionParameterCells(t, "maskerSoundPhrase");
  for (let column = 0; column < t.conditionCount; column++) {
    if (!isVocoderColumn(column)) continue;
    for (const target of targetCells.filter((cell) => cell.column === column))
      for (const masker of maskerCells.filter(
        (cell) => cell.column === column,
      )) {
        const targetLength = resolveVocoderPhrase(
          target.value,
          VOCODER_TARGET_PHRASE,
        ).length;
        const maskerLength = resolveVocoderPhrase(
          masker.value,
          VOCODER_MASKER_PHRASE,
        ).length;
        if (targetLength === maskerLength) continue;
        lengthMismatches.push(
          `${alertParameter("targetSoundPhrase")} ${offender(
            target,
          )}, ${alertParameter("maskerSoundPhrase")} ${offender(
            masker,
          )}: ${alertValue(targetLength)} target words versus ${alertValue(
            maskerLength,
          )} masker words`,
        );
      }
  }
  if (lengthMismatches.length)
    alerts.push(
      makeAlert({
        name: "Vocoder phrases have different lengths",
        message: `${alertParameter("targetSoundPhrase")} and ${alertParameter(
          "maskerSoundPhrase",
        )} must contain the same number of words so EasyEyes can align each target-masker word pair.`,
        hint: `Make the phrases equal in length. ${verballyEnumerate(
          lengthMismatches,
        )}.`,
        parameters: ["targetSoundPhrase", "maskerSoundPhrase", "targetKind"],
      }),
    );
  return alerts;
};
/** vocoderPhrase draws targetSoundChannels unique channels from the 16
 *  channels in each sound file. Values outside 1..16 hang or crash the
 *  runtime channel selection. */
const checkTargetSoundChannelsValid = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("targetSoundChannels")) return [];
  const targetKindCells = conditionParameterCells(t, "targetKind");
  const isVocoderColumn = (column: number) =>
    targetKindCells.some(
      (cell) => cell.column === column && cell.value === "vocoderPhrase",
    );
  const off = conditionParameterCells(t, "targetSoundChannels").filter(
    ({ value, column }) => {
      if (!isVocoderColumn(column)) return false;
      if (!isNumeric(value)) return false;
      const n = Number(value);
      return !Number.isInteger(n) || n < 1 || n > 16;
    },
  );
  if (!off.length) return [];
  const offender = ({ value, column, instance }: ConditionParameterCell) =>
    `${alertValue(value)} (column ${conditionIndexToColumnName(column)}${
      instance ? `, instance ${instance}` : ""
    })`;
  return [
    makeAlert({
      name: "Out-of-range targetSoundChannels",
      message: `${alertParameter(
        "targetSoundChannels",
      )} must be a whole number from ${alertValue(1)} to ${alertValue(
        16,
      )}, because a vocoder sound file has 16 channels and the target must use at least one.`,
      hint: `The offending ${
        off.length > 1 ? "values are" : "value is"
      }: ${verballyEnumerate(off.map(offender))}.`,
      parameters: ["targetSoundChannels"],
    }),
  ];
};

/** Individually-valid probabilities can still describe a psychometric
 * function with no requested threshold. Check the same equation as the
 * runtime, including the glossary's computed gamma default. */
const checkQuestCriterionAttainable = (t: ExperimentTable): Alert[] => {
  const errors: Alert[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    const proportionText = t.effectiveValue("thresholdProportionCorrect", i);
    const deltaText = t.effectiveValue("thresholdDelta", i);
    const gammaText = t.effectiveValue("thresholdGamma", i);
    if (!isNumeric(proportionText) || !isNumeric(deltaText)) continue;
    if (gammaText !== "" && !isNumeric(gammaText)) continue;
    const proportionCorrect = Number(proportionText);
    const delta = Number(deltaText);
    const gamma =
      gammaText === ""
        ? defaultQuestGamma(
            t.effectiveValue("targetKind", i),
            t.effectiveValue("fontCharacterSet", i),
          )
        : Number(gammaText);
    // An explicit out-of-range value gets rangeAlerts below, but a computed
    // default has no other alert. Do not let it through merely because the
    // thresholdGamma cell is empty.
    if (gammaText === "" && !(gamma >= 0 && gamma < 1)) {
      errors.push(
        makeAlert({
          name: "Unattainable QUEST criterion",
          message: `${alertParameter(
            "thresholdGamma",
          )} defaults to ${alertValue(gamma)} from ${alertParameter(
            "fontCharacterSet",
          )}; it must be at least 0 and less than 1. Provide at least two distinct response alternatives or set ${alertParameter(
            "thresholdGamma",
          )} explicitly.`,
          hint: `Condition ${t.effectiveValue(
            "conditionName",
            i,
          )} at column ${conditionIndexToColumnName(i)}.`,
          parameters: ["fontCharacterSet", "thresholdGamma"],
        }),
      );
      continue;
    }
    // Other out-of-range values already receive their own more specific alerts.
    if (
      !(delta >= 0 && delta < 1) ||
      !(proportionCorrect > 0 && proportionCorrect < 1)
    )
      continue;
    const problem = questCriterionError(gamma, delta, proportionCorrect);
    if (!problem) continue;
    const belowChance = gamma >= proportionCorrect;
    const maximum = 1 - delta + delta * gamma;
    const message = belowChance
      ? `${alertParameter("thresholdProportionCorrect")} = ${alertValue(
          proportionCorrect,
        )} must be greater than ${alertParameter(
          "thresholdGamma",
        )} = ${alertValue(
          gamma,
        )}, so the criterion is above chance performance.`
      : `${alertParameter("thresholdProportionCorrect")} = ${alertValue(
          proportionCorrect,
        )} must be less than the lapse-limited maximum ${alertValue(
          maximum,
        )}, given ${alertParameter("thresholdGamma")} = ${alertValue(
          gamma,
        )} and ${alertParameter("thresholdDelta")} = ${alertValue(delta)}.`;
    errors.push(
      makeAlert({
        name: "Unattainable QUEST criterion",
        message: `${message}${
          gammaText === ""
            ? ` ${alertParameter("thresholdGamma")} defaults to ${alertValue(
                gamma,
              )} for this condition.`
            : ""
        }`,
        hint: `Condition ${t.effectiveValue(
          "conditionName",
          i,
        )} at column ${conditionIndexToColumnName(i)}.`,
        parameters: [
          "thresholdProportionCorrect",
          "thresholdGamma",
          "thresholdDelta",
        ],
      }),
    );
  }
  return errors;
};

/** components/letter.js throws on these at the first trial of the block. */
const checkFontParametersValid = (t: ExperimentTable): Alert[] =>
  rangeAlerts(t, [
    {
      param: "fontMaxPhysicalPx",
      name: "Out-of-range font parameter",
      requirement: "must be greater than 0",
      bad: (n) => n <= 0,
    },
    {
      param: "fontMaxShrinkage",
      name: "Out-of-range font parameter",
      requirement:
        "must be greater than 0 and less than 1, because it is the factor the font size is multiplied by after a bad rendering",
      bad: (n) => n <= 0 || n >= 1,
    },
  ]);
const checkVernierUsingCorrectThreshold = (t: ExperimentTable): Alert[] => {
  if (
    !t.params.includes("thresholdParameter") ||
    !t.params.includes("targetKind")
  )
    return [];
  const tp = t.effectiveValues("thresholdParameter"),
    tk = t.effectiveValues("targetKind");
  const errors: Alert[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (tp[i] === "targetOffsetDeg" && tk[i] !== "vernier")
      errors.push(
        makeAlert({
          name: "thresholdParameter=targetOffsetDeg requires targetKind=vernier",
          message: `By setting ${alertParameter(
            "thresholdParameter",
          )} = ${alertValueHtml(
            alertParameter("targetOffsetDeg"),
          )}, you must set ${alertParameter("targetKind")} = ${alertValue(
            "vernier",
          )}.`,
          hint: `The erroneous value is ${alertValue(
            tk[i],
          )} at column ${conditionIndexToColumnName(i)}`,
          parameters: ["targetKind"],
        }),
      );
    else if (tp[i] !== "targetOffsetDeg" && tk[i] === "vernier")
      errors.push(
        makeAlert({
          name: "vernier targetKind requires thresholdParameter=targetOffsetDeg",
          message: `By setting ${alertParameter("targetKind")} = ${alertValue(
            "vernier",
          )}, you must set ${alertParameter(
            "thresholdParameter",
          )} = ${alertValueHtml(alertParameter("targetOffsetDeg"))}.`,
          hint: `The erroneous value is ${alertValue(
            tp[i],
          )} at column ${conditionIndexToColumnName(i)}`,
          parameters: ["thresholdParameter"],
        }),
      );
  }
  return errors;
};

// fontTransparency scales the "A" of fontColorRGBA, so it is a proportion:
// a number from 0 (invisible) to 1 (font color shown faithfully).
const checkFontTransparencyRange = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("fontTransparency")) return [];
  const values = t.effectiveValues("fontTransparency");
  const off: [string, number][] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    // Non-numeric cells belong to the type checks.
    if (!isNumeric(values[i])) continue;
    const v = Number(values[i]);
    if (!(v >= 0 && v <= 1)) off.push([values[i], i]);
  }
  if (!off.length) return [];
  return [
    makeAlert({
      name: "fontTransparency must be from 0 to 1",
      message: `${alertParameter(
        "fontTransparency",
      )} multiplies the transparency of ${alertParameter(
        "fontColorRGBA",
      )}, so it must be a number from ${alertValue(
        0,
      )} (invisible) to ${alertValue(1)} (the font color as specified).`,
      hint: `Out-of-range values: ${valuesAtColumns(off)}.`,
      parameters: ["fontTransparency"],
    }),
  ];
};

// The targetKinds that draw their text with fontTransparency: every kind
// of reading (see components/fontTransparency.ts).
const FONT_TRANSPARENCY_KINDS = ["reading", "rsvpReading"];

// A condition "uses" fontTransparency when QUEST controls it
// (thresholdParameter=fontTransparency) or when it is fixed below 1.
// Every kind of reading draws its text with fontTransparency. On any other
// targetKind the value would be silently ignored and the text shown at full
// strength — the wrong stimulus — so refuse to compile.
// QUEST can control it only in rsvpReading: ordinary reading has no
// threshold, so there a fontTransparency threshold would be ignored too.
const checkFontTransparencyUsable = (t: ExperimentTable): Alert[] => {
  const hasThreshold = t.params.includes("thresholdParameter");
  const hasFixed = t.params.includes("fontTransparency");
  if (!hasThreshold && !hasFixed) return [];
  const tp = t.effectiveValues("thresholdParameter"),
    tk = t.effectiveValues("targetKind"),
    fixed = t.effectiveValues("fontTransparency");
  const wrongThresholdKind: number[] = [];
  const wrongFixedKind: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    const isThreshold = tp[i] === "fontTransparency";
    const isFixed = isNumeric(fixed[i]) && Number(fixed[i]) !== 1;
    if (isThreshold && tk[i] !== "rsvpReading") wrongThresholdKind.push(i);
    else if (isFixed && !FONT_TRANSPARENCY_KINDS.includes(tk[i]))
      wrongFixedKind.push(i);
  }
  const alerts: Alert[] = [];
  if (wrongThresholdKind.length)
    alerts.push(
      makeAlert({
        name: "thresholdParameter=fontTransparency requires targetKind=rsvpReading",
        message: `${alertParameter("thresholdParameter")} = ${alertValue(
          "fontTransparency",
        )} is implemented only for ${alertParameter(
          "targetKind",
        )} = ${alertValue("rsvpReading")}. Ordinary reading (${alertParameter(
          "targetKind",
        )} = ${alertValue(
          "reading",
        )}) has no threshold, so there ${alertParameter(
          "fontTransparency",
        )} can only be a fixed value.`,
        hint: `${columnsHint(wrongThresholdKind)}. Set ${alertParameter(
          "targetKind",
        )} to ${alertValue("rsvpReading")}, or choose another ${alertParameter(
          "thresholdParameter",
        )} and give ${alertParameter("fontTransparency")} a fixed value.`,
        parameters: ["thresholdParameter", "fontTransparency", "targetKind"],
      }),
    );
  if (wrongFixedKind.length)
    alerts.push(
      makeAlert({
        name: "fontTransparency requires targetKind=reading or rsvpReading",
        message: `${alertParameter(
          "fontTransparency",
        )} is implemented only for reading: ${alertParameter(
          "targetKind",
        )} = ${alertValue("reading")} or ${alertValue(
          "rsvpReading",
        )}. With any other ${alertParameter(
          "targetKind",
        )} the text would be shown at full strength.`,
        hint: `${columnsHint(wrongFixedKind)}. Set ${alertParameter(
          "targetKind",
        )} to ${alertValue("reading")} or ${alertValue(
          "rsvpReading",
        )}, or leave ${alertParameter("fontTransparency")} at ${alertValue(
          1,
        )}.`,
        parameters: ["fontTransparency", "targetKind"],
      }),
    );
  return alerts;
};

const checkQuestionsProvidedForQuestionAndAnswer = (
  t: ExperimentTable,
): Alert[] => {
  const qa = t.params.filter(isQuestionParam);
  if (!qa.length) return [];
  const tt = t.effectiveValues("targetTask"),
    tk = t.effectiveValues("targetKind");
  const off: { value: string; block: number }[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (!qa.some((p) => t.effectiveValue(p, i) !== "")) continue;
    const ok =
      tt[i] === "" ||
      tt[i] === "questionAndAnswer" ||
      tt[i] === "questionAnswer" ||
      (tt[i] === "identify" && tk[i] === "image");
    if (!ok) off.push({ value: tt[i], block: i });
  }
  if (!off.length) return [];
  const plural = off.length > 1;
  return [
    makeAlert({
      name: "questionAndAnswer parameters not allowed",
      message: `questionAndAnswer parameters are only allowed when ${alertParameter(
        "targetTask",
      )} is empty, when ${alertParameter("targetTask")} = ${alertValue(
        "questionAndAnswer",
      )}, or when ${alertParameter("targetTask")} = ${alertValue(
        "identify",
      )} AND ${alertParameter("targetKind")} = ${alertValue("image")}.`,
      hint: `The erroneous ${
        plural ? "columns are" : "column is"
      }: ${verballyEnumerate(
        off.map((o) => conditionIndexToColumnName(o.block)),
      )}`,
      parameters: ["questionAndAnswer", "targetTask", "targetKind"],
    }),
  ];
};

// A condition whose targetTask is "questionAnswer" (or the deprecated
// "questionAndAnswer") runs one trial per question, so it must provide at
// least one question. With no questions the block would schedule zero trials
// and show nothing. (The converse — question parameters present but an
// incompatible targetTask — is checkQuestionsProvidedForQuestionAndAnswer.)
// Only real question parameters (questionAnswer01...99, questionAndAnswer01
// ...99) count; option parameters like questionAnswerLayout do not.
const checkQuestionAnswerTaskHasQuestions = (t: ExperimentTable): Alert[] => {
  const questionParams = t.params.filter(isQuestionParam);
  const tt = t.effectiveValues("targetTask");
  const off: number[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (tt[i] !== "questionAnswer" && tt[i] !== "questionAndAnswer") continue;
    if (questionParams.some((p) => t.effectiveValue(p, i).trim() !== ""))
      continue;
    off.push(i);
  }
  if (!off.length) return [];
  return [
    makeAlert({
      name: "questionAnswer condition without questions",
      message: `When ${alertParameter("targetTask")} is ${alertValue(
        "questionAnswer",
      )} (or ${alertValue(
        "questionAndAnswer",
      )}), the condition must provide at least one question, e.g. ${alertParameter(
        "questionAnswer01",
      )}. A question-and-answer condition runs one trial per question, so without questions the block would show nothing.`,
      hint: `Provide at least one question, or change ${alertParameter(
        "targetTask",
      )}. For a plain reading block use ${alertParameter(
        "targetTask",
      )} = ${alertValue("identify")} with ${alertParameter(
        "targetKind",
      )} = ${alertValue("reading")}.<br/>${columnsHint(off) + "."}`,
      parameters: ["targetTask"],
    }),
  ];
};

// Every questionAndAnswer/questionAnswer must begin with a nonempty nickname:
// the nickname names the column of responses in the saved data, so without it
// the results have no column name. An empty nickname means the cell begins
// with a separator (a leading vertical bar |), which silently shifts every
// field (nickname, correctAnswer, question, answers) out of place. Note that
// an accidental blank FIRST line (when using linefeeds as the separator)
// cannot reach this check or the runtime: ExperimentTable.conditionValue
// trims each cell, and the compiled block files are built from those trimmed
// values, so leading/trailing blank lines are silently repaired.
const checkQuestionAndAnswerNicknamePresent = (t: ExperimentTable): Alert[] => {
  const qa = t.params.filter(isQuestionParam);
  if (!qa.length) return [];
  const off: number[] = [];
  const offParams = new Set<string>();
  for (let i = 0; i < t.conditionCount; i++) {
    for (const p of qa) {
      const value = t.effectiveValue(p, i);
      if (value.trim() === "") continue; // no question in this condition
      const nickname = splitQuestionAndAnswerString(value)[0] ?? "";
      if (nickname.trim() === "") {
        off.push(i);
        offParams.add(p);
      }
    }
  }
  if (!off.length) return [];
  const uniqueOff = [...new Set(off)];
  return [
    makeAlert({
      name: "questionAndAnswer nickname missing",
      message: `Every ${alertParameter(
        "questionAndAnswer",
      )} (and ${alertParameter(
        "questionAnswer",
      )}) must begin with a nonempty nickname. The nickname (with ${alertParameter(
        "conditionName",
      )}) names the responses in the saved data, so without it EasyEyes cannot name the results column.`,
      hint: `An empty nickname means the cell begins with a separator (a leading vertical bar ${alertValue(
        "|",
      )}), which shifts every field (nickname, correctAnswer, question, answers) out of place. Remove the leading separator so the nickname comes first.<br/>${
        columnsHint(uniqueOff) + "."
      }`,
      parameters: [...offParams].sort(),
    }),
  ];
};

// questionAnswer (new format: nickname|question|value1|answer1|...) pairs
// each answer with a value: a number reported in the results when that answer
// is chosen. A value may be empty (defaults to zero) but otherwise must be
// numeric. Only the NEW questionAnswer format has values; the old
// questionAndAnswer format has none, so it is excluded here.
const checkQuestionAnswerValuesNumeric = (t: ExperimentTable): Alert[] => {
  const qa = t.params.filter(isNewFormatQuestionParam);
  if (!qa.length) return [];
  const off: number[] = [];
  const offParams = new Set<string>();
  for (let i = 0; i < t.conditionCount; i++) {
    for (const p of qa) {
      const value = t.effectiveValue(p, i);
      if (value.trim() === "" || value.trim() === "identify") continue;
      const fields = splitQuestionAndAnswerString(value);
      // Fields after nickname and question alternate value, answer, ...
      const rest = fields.slice(2);
      for (let j = 0; j < rest.length; j += 2) {
        const answerValue = rest[j].trim();
        if (answerValue !== "" && !isNumeric(answerValue)) {
          off.push(i);
          offParams.add(p);
          break;
        }
      }
    }
  }
  if (!off.length) return [];
  const uniqueOff = [...new Set(off)];
  return [
    makeAlert({
      name: "questionAnswer values must be numeric",
      message: `In ${alertParameter(
        "questionAnswer",
      )}, each answer may be preceded by a value (nickname|question|value1|answer1|value2|answer2|...): the number reported in the results when the participant chooses that answer. A value may be left empty, which defaults to zero, but otherwise must be numeric.`,
      hint: `Fix the non-numeric value. To accept an answer with zero value, leave its value field empty (two adjacent separators).<br/>${
        columnsHint(uniqueOff) + "."
      }`,
      parameters: [...offParams].sort(),
    }),
  ];
};

// A question offers either no answers (free-form text response) or two or
// more answers (multiple choice). Exactly one answer is currently an error
// (glossary: this may change in a future enhancement, e.g. using the single
// answer to declare a type). Applies to both questionAnswer (answers are the
// even-numbered fields after nickname|question) and the old questionAndAnswer
// (answers follow nickname|correctAnswer|question).
const checkQuestionAnswerSingleAnswer = (t: ExperimentTable): Alert[] => {
  const qa = t.params.filter(isQuestionParam);
  if (!qa.length) return [];
  const off: number[] = [];
  const offParams = new Set<string>();
  for (let i = 0; i < t.conditionCount; i++) {
    for (const p of qa) {
      const value = t.effectiveValue(p, i);
      if (value.trim() === "" || value.trim() === "identify") continue;
      const fields = splitQuestionAndAnswerString(value);
      const answers = p.includes("questionAndAnswer")
        ? fields.slice(3).filter((s) => s.trim().length)
        : fields
            .slice(2)
            .filter((_, j) => j % 2 === 1)
            .filter((s) => s.trim().length);
      if (answers.length === 1) {
        off.push(i);
        offParams.add(p);
      }
    }
  }
  if (!off.length) return [];
  const uniqueOff = [...new Set(off)];
  return [
    makeAlert({
      name: "questionAnswer with just one answer",
      message: `A ${alertParameter("questionAnswer")} (or ${alertParameter(
        "questionAndAnswer",
      )}) question offering just one answer is an error. Provide no answers to accept a free-form text response, or at least two answers for multiple choice.`,
      hint: `Add at least one more answer, or remove the only answer to make the question free-form.<br/>${
        columnsHint(uniqueOff) + "."
      }`,
      parameters: [...offParams].sort(),
    }),
  ];
};

const checkEasyEyesLettersVersionParametersValid = (
  t: ExperimentTable,
): Alert[] => {
  if (!t.params.includes("EasyEyesLettersVersion")) return [];
  const ev = t.effectiveValues("EasyEyesLettersVersion"),
    sr = t.effectiveValues("spacingRelationToSize");
  const sd = t.effectiveValues("spacingDirection"),
    ss = t.effectiveValues("spacingSymmetry");
  const tk = t.effectiveValues("targetKind");
  const errors: Alert[] = [];
  for (let i = 0; i < t.conditionCount; i++) {
    if (tk[i] !== "letter") continue;
    if (ev[i] !== "2" || sr[i] !== "ratio") continue;
    if (ss[i] !== "screen") {
      errors.push(
        makeAlert({
          name: "Unsupported combination of parameters",
          message: `Using ${alertParameter(
            "EasyEyesLettersVersion",
          )}=${alertValue(2)} and ${alertParameter(
            "spacingRelationToSize",
          )}=${alertValue("ratio")}, currently ${alertParameter(
            "spacingSymmetry",
          )} must be ${alertValue("screen")}.`,
          hint: "",
          parameters: [
            "spacingSymmetry",
            "spacingRelationToSize",
            "EasyEyesLettersVersion",
          ],
        }),
      );
    }
    if (sd[i] === "horizontalAndVertical" || sd[i] === "radialAndTangential") {
      errors.push(
        makeAlert({
          name: "Unsupported combination of parameters",
          message: `Using ${alertParameter(
            "EasyEyesLettersVersion",
          )}=${alertValue(2)} and ${alertParameter(
            "spacingRelationToSize",
          )}=${alertValue("ratio")}, currently ${alertParameter(
            "spacingDirection",
          )} cannot be ${alertValue("horizontalAndVertical")} or ${alertValue(
            "radialAndTangential",
          )}. Use ${alertValues([
            "horizontal",
            "vertical",
            "radial",
            "tangential",
          ])}.`,
          hint: "",
          parameters: [
            "spacingDirection",
            "spacingRelationToSize",
            "EasyEyesLettersVersion",
          ],
        }),
      );
    }
  }
  return errors;
};

// vertical-rl/vertical-lr are valid glossary categories (pass type check) but
// vertical layout is unimplemented; the runtime would silently fall back to
// horizontal. Remove this check once vertical layout ships.
const checkFontDirectionVertical = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("fontDirection")) return [];
  const vals = t.effectiveValues("fontDirection");
  const offending = vals
    .map((value, i) => ({ value, block: i + 1 }))
    .filter(({ value }) => value === "vertical-rl" || value === "vertical-lr");
  if (!offending.length) return [];
  const offendingMessage = offending.map(
    (o) =>
      ` ${alertValue(o.value)} [column ${conditionIndexToColumnName(
        o.block - 1,
      )}]`,
  );
  const values = alertValues(offending.map((o) => o.value));
  const unimplementedValuesLabel = alertOffendingValuesLabel(
    "unimplemented",
    offending.map((o) => conditionIndexToColumnName(o.block - 1)),
  );
  return [
    makeAlert({
      name: "fontDirection vertical not yet implemented",
      message:
        `${alertParameter(
          "fontDirection",
        )} ${values} is not yet implemented. Vertical text ` +
        `layout (writing-mode) is planned, primarily to support Japanese, but is ` +
        `not available yet. Please use ${alertValue("ltr")} or ${alertValue(
          "rtl",
        )}.`,
      hint: `${unimplementedValuesLabel}: ${offendingMessage}. Write to denis.pelli@nyu.edu to ask about vertical support.`,
      parameters: ["fontDirection"],
    }),
  ];
};

// fontPreRender=cache is a valid glossary category (passes type check) but
// unimplemented: the Dec 2024 attempt was reverted because its re-render
// path still re-rasterized. The runtime silently treats cache as none.
// Remove this check once cache ships.
const checkFontPreRenderCache = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("fontPreRender")) return [];
  const vals = t.effectiveValues("fontPreRender");
  const offending = vals
    .map((value, i) => ({ value, block: i + 1 }))
    .filter(({ value }) => value === "cache");
  if (!offending.length) return [];
  const offendingMessage = offending.map(
    (o) =>
      ` ${alertValue(o.value)} [column ${conditionIndexToColumnName(
        o.block - 1,
      )}]`,
  );
  const unimplementedValuesLabel = alertOffendingValuesLabel(
    "unimplemented",
    offending.map((o) => conditionIndexToColumnName(o.block - 1)),
  );
  return [
    makeAlert({
      name: "fontPreRender cache not yet implemented",
      message:
        `${alertParameter("fontPreRender")} ${alertValue(
          "cache",
        )} is not yet implemented. ` +
        `Use ${alertValue(
          "buffer",
        )} to render the text stimulus once and copy it thereafter ` +
        `(faster under a moving fixation), or ${alertValue(
          "none",
        )} (the default) to render ` +
        `freshly every time.`,
      hint: `${unimplementedValuesLabel}: ${offendingMessage}.`,
      parameters: ["fontPreRender"],
    }),
  ];
};

// The Canvas API has no font-feature-settings; values are baked into the font
// by the Rust GSUB baker, so invalid strings must be caught at compile time.
const checkFontFeatureSettings = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("fontFeatureSettings")) return [];
  const vals = t.effectiveValues("fontFeatureSettings");
  const offending: {
    value: string;
    block: number;
    tag: string;
    reason: string;
    suggestion?: string;
  }[] = [];
  vals.forEach((value, i) => {
    if (value === "") return;
    for (const o of validateFeatureSettingsString(value)) {
      offending.push({ value, block: i + 1, ...o });
    }
  });
  if (!offending.length) return [];
  const hintBlob = offending
    .map((o) => {
      const col = conditionIndexToColumnName(o.block - 1);
      const where = `${alertValue(o.tag)} [column ${col}]`;
      if (o.reason === "unknown-tag") {
        return o.suggestion
          ? `• ${where}: unknown tag. Did you mean ${alertValue(o.suggestion)}?`
          : `• ${where}: unknown tag.`;
      }
      if (o.reason === "malformed-tag") {
        return `• ${where}: a tag must be 1–4 letters or digits.`;
      }
      return `• ${where}: value must be ${alertValue("on")}, ${alertValue(
        "off",
      )}, or an integer.`;
    })
    .join("<br/>");
  return [
    makeAlert({
      name: "Invalid fontFeatureSettings",
      message: `${alertParameter(
        "fontFeatureSettings",
      )} has invalid entries. Each is a 1–4 letter/digit OpenType tag, optionally followed by a value (${alertValue(
        "on",
      )}, ${alertValue("off")}, or integer), e.g. ${alertValue(
        "calt",
      )} ${alertValue(1)}.`,
      hint: hintBlob,
      parameters: ["fontFeatureSettings"],
    }),
  ];
};

// The generic multicategorical check can't see keyword contradictions, and
// the runtime's last-wins rule would silently pick one.
const checkFontVariantLigatures = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("fontVariantLigatures")) return [];
  const vals = t.effectiveValues("fontVariantLigatures");
  const offending: { value: string; block: number }[] = [];
  vals.forEach((value, i) => {
    if (hasLigatureContradiction(value))
      offending.push({ value, block: i + 1 });
  });
  if (!offending.length) return [];
  const hintBlob = offending
    .map(
      (o) =>
        `• ${alertValue(o.value)} [column ${conditionIndexToColumnName(
          o.block - 1,
        )}]`,
    )
    .join("<br/>");
  return [
    makeAlert({
      name: "Contradictory fontVariantLigatures",
      message: `${alertParameter(
        "fontVariantLigatures",
      )} has contradictory keywords: ${alertValue("normal")} and ${alertValue(
        "none",
      )} must appear alone, and each keyword conflicts with its ${alertValue(
        "no-",
      )} form.`,
      hint: hintBlob,
      parameters: ["fontVariantLigatures"],
    }),
  ];
};

// Feature baking needs the font bytes; browser fonts can't be fetched, so
// any feature setting on fontSource=browser would be a silent no-op.
const checkFontFeatureBrowserGate = (t: ExperimentTable): Alert[] => {
  const hasFfs = t.params.includes("fontFeatureSettings");
  const hasSs = t.params.includes("fontStylisticSets");
  const hasLig = t.params.includes("fontVariantLigatures");
  if (!hasFfs && !hasSs && !hasLig) return [];
  const sources = t.params.includes("fontSource")
    ? t.effectiveValues("fontSource")
    : Array(t.conditionCount).fill(
        getGlossary()["fontSource"]?.default || "file",
      );
  const ffs = hasFfs ? t.effectiveValues("fontFeatureSettings") : [];
  const ss = hasSs ? t.effectiveValues("fontStylisticSets") : [];
  const lig = hasLig ? t.effectiveValues("fontVariantLigatures") : [];
  const offending: { params: string[]; block: number }[] = [];
  for (let i = 0; i < sources.length; i++) {
    if ((sources[i] || "").trim() !== "browser") continue;
    const params: string[] = [];
    const ffsValue = (ffs[i] ?? "").trim();
    if (ffsValue && ffsValue !== "normal") params.push("fontFeatureSettings");
    if ((ss[i] ?? "").trim()) params.push("fontStylisticSets");
    if (variantLigaturesToFeatureEntries(lig[i] ?? "").length > 0)
      params.push("fontVariantLigatures");
    if (params.length) offending.push({ params, block: i + 1 });
  }
  if (!offending.length) return [];
  const hintBlob = offending
    .map(
      (o) =>
        `• ${o.params.join(", ")} [column ${conditionIndexToColumnName(
          o.block - 1,
        )}]`,
    )
    .join("<br/>");
  return [
    makeAlert({
      name: "fontSource=browser does not support font features",
      message: `Font features cannot be baked into browser fonts. Use ${alertParameter(
        "fontSource",
      )} ${alertValues(["file", "google", "adobe"])}.`,
      hint: hintBlob,
      parameters: [...new Set(offending.flatMap((o) => o.params))],
    }),
  ];
};

// typeSquare is gated behind _typeSquareDistributionKey (pending glossary
// add); until then ALL typeSquare use is rejected. Once the param exists,
// make this conditional: key required iff typeSquare used.
const checkTypeSquareGate = (t: ExperimentTable): Alert[] => {
  if (!t.params.includes("fontSource")) return [];
  const fontSources = t.effectiveValues("fontSource");
  const offenders: { block: number; value: string }[] = [];
  fontSources.forEach((value, i) => {
    if (String(value).trim().toLowerCase() !== "typesquare") return;
    offenders.push({ block: i + 1, value: String(value) });
  });
  if (offenders.length === 0) return [];
  return [
    makeAlert({
      name: "typeSquare support is in progress",
      message:
        `${alertParameter("fontSource")}=${alertValue(
          "typeSquare",
        )} is not yet supported — the experimenter must add ` +
        `the ${alertParameter("_typeSquareDistributionKey")} ` +
        `underscore param to enable typeSquare. Until then, please use ` +
        `${alertParameter("fontSource")}=${alertValue("file")} instead. ` +
        `(Affected blocks: ${offenders.map((o) => o.block).join(", ")}.)`,
      hint: `Change ${alertParameter("fontSource")}=${alertValue(
        "typeSquare",
      )} to ${alertParameter("fontSource")}=${alertValue(
        "file",
      )}, or contact the EasyEyes team to enable typeSquare support.`,
      parameters: ["fontSource"],
    }),
  ];
};

type TableCheck = (t: ExperimentTable) => Alert[];

/**
 * Runs one check; a crash becomes a reportable error instead of silently
 * disabling all remaining table validation.
 */
export const runSafely = (
  check: TableCheck,
  t: ExperimentTable,
  sourceTable?: ExperimentTable,
): Alert[] => {
  try {
    return check === checkParameterTypes
      ? checkParameterTypes(t, sourceTable)
      : check(t);
  } catch (e) {
    return [
      makeAlert({
        name: `Compiler bug in table check ${check.name}`,
        message: `The EasyEyes compiler itself hit an unexpected error while checking your experiment table: ${
          e instanceof Error ? e.message : String(e)
        }`,
        hint: "Please report this to the EasyEyes team. Any other problems in your table are still reported normally.",
        parameters: [],
      }),
    ];
  }
};

/**
 * The table-check registry. Adding a check = adding ONE LINE here.
 * Output is stably sorted by parameters[0]; order here only breaks ties,
 * so keep checkConditionsBeginInSecondColumn first (pinned tie order).
 */
export const TABLE_CHECKS: ReadonlyArray<TableCheck> = [
  checkConditionsBeginInSecondColumn,
  checkGlossaryParametersProper,
  checkGlossaryVectorDefaults,
  checkParametersAlphabetical,
  checkParametersDuplicated,
  checkParametersRecognized,
  checkAuthorizedEmailsValid,
  checkCommaSeparatedStringsOfCorrectLength,
  checkNeedWebGL,
  checkTrackingOnForMovingFixation,
  checkUnderscoreParams,
  checkParameterTypes,
  checkColorRGBAValues,
  checkFontColorNames,
  checkUniqueHueScreenColor,
  checkResponsePossible,
  checkBlockUniqueValuesConsistent,
  checkShuffleGroupsContiguous,
  checkShuffleGroupsSubsets,
  checkMutuallyExclusiveParameters,
  checkRsvpSpeechResponseModes,
  checkCrosshairTrackingValues,
  checkFixationLocation,
  checkThresholdParameterForRsvpReading,
  checkThresholdParameterForDetectOrIdentify,
  checkSoundFolderForSoundKind,
  checkTargetSoundPhraseCategories,
  checkTargetSoundChannelsValid,
  checkTargetTaskPresent,
  checkTargetKindPresent,
  checkRsvpReadingWordsMultiple,
  checkFlankerTypeDefinedAtLocation,
  checkCorpusSpecifiedForReadingTasks,
  checkReadingQuestionsAreAnswerable,
  checkReadingSpeech,
  checkReadingPagesValid,
  checkMarkingOffsetZeroForPeripheralTarget,
  checkFontWeightAndWghtConflict,
  checkBlackoutScreenColorConflict,
  checkImpulseResponsePairs,
  checkThresholdAllowedTrialsOverRequested,
  checkCalibrationTimesNotZero,
  checkImageTargetKindParametersValid,
  checkShowImageSpareFractionForQuestionAnswer,
  checkTargetImageSpareFractionRange,
  checkTargetImageSpareFractionTooSmall,
  checkScreenSizeParametersValid,
  checkQuestParametersValid,
  checkQuestCriterionAttainable,
  checkFontParametersValid,
  checkVernierUsingCorrectThreshold,
  checkFontTransparencyRange,
  checkFontTransparencyUsable,
  checkQuestionsProvidedForQuestionAndAnswer,
  checkQuestionAnswerTaskHasQuestions,
  checkQuestionAndAnswerNicknamePresent,
  checkQuestionAnswerValuesNumeric,
  checkQuestionAnswerSingleAnswer,
  checkEasyEyesLettersVersionParametersValid,
  checkFontDirectionVertical,
  checkFontPreRenderCache,
  checkFontFeatureSettings,
  checkFontVariantLigatures,
  checkFontFeatureBrowserGate,
  checkTypeSquareGate,
  checkCalibrateDistanceCheckRequiresDistance,
  checkScreenDitherRequiresFloat16,
  checkScreenMeasurePrecisionRequiresFloat16,
  checkScreenMeasurePrecisionBackground,
  checkScreenMeasurePrecisionFlicker,
  checkViewMonitorsXYDeg,
];

const checkProlificStudyDistribution = (t: ExperimentTable): Alert[] => {
  const distribution = t.colBOrDefault("_prolific3StudyDistribution");
  const country =
    distribution === "Representative sample UK"
      ? "UK"
      : distribution === "Representative sample US"
      ? "USA"
      : undefined;
  const location = t.colB("_prolific3Location") || t.colB("_online4Location");
  let message = "";
  if (distribution === "Representative sample") {
    message = `${alertParameter("_prolific3StudyDistribution")} is ${alertValue(
      distribution,
    )}, which is retired. Select ${alertValue(
      "Representative sample UK",
    )} or ${alertValue("Representative sample US")}.`;
  } else if (
    country &&
    location &&
    location !== "All countries available" &&
    location !== country
  ) {
    message = `${alertParameter("_prolific3StudyDistribution")} is ${alertValue(
      distribution,
    )}, but ${alertParameter("_prolific3Location")} is ${alertValue(
      location,
    )}. Enter ${alertValue(
      country,
    )}, leave the location blank, or use ${alertValue(
      "All countries available",
    )} to keep this representative sample. To sample another country, select ${alertValue(
      country === "UK"
        ? "Representative sample US"
        : "Representative sample UK",
    )}.`;
  } else if (
    distribution === "Balanced sample" &&
    t.colB("_prolific2ScreenerSet")
  ) {
    message = `${alertParameter("_prolific3StudyDistribution")} is ${alertValue(
      distribution,
    )}, which requires inline Sex quotas. Clear ${alertParameter(
      "_prolific2ScreenerSet",
    )} or select ${alertValue("Standard sample")}.`;
  }
  if (!message && country) {
    const places = Number(
      t.colB("_online2Participants") || t.colB("_participantsHowMany"),
    );
    const maximum = country === "UK" ? 5000 : 4500;
    if (!Number.isInteger(places) || places < 300 || places > maximum) {
      message = `${alertParameter(
        "_prolific3StudyDistribution",
      )} is ${alertValue(distribution)}. Set ${alertParameter(
        "_online2Participants",
      )} to an integer from 300 to ${maximum} for this representative sample.`;
    }
  }
  return message
    ? [
        makeAlert({
          name: "Invalid Prolific study distribution",
          message,
          parameters: ["_prolific3StudyDistribution", "_prolific3Location"],
        }),
      ]
    : [];
};

export const validateExperimentTable = (
  t: ExperimentTable,
  sourceTable?: ExperimentTable,
  validateProlific = true,
): Alert[] =>
  [...TABLE_CHECKS, checkProlificStudyDistribution]
    .flatMap((check) => {
      const alerts = runSafely(check, t, sourceTable);
      if (validateProlific || check !== checkParameterTypes) return alerts;
      return alerts.filter(
        (alert) =>
          !alert.parameters.every(
            (parameter) =>
              parameter.startsWith("_prolific") ||
              parameter === "_online2ProlificProjectID",
          ),
      );
    })
    .sort((a, b) =>
      // Tie order is snapshot-pinned — keep this exact comparator.
      // parameters[0] may be undefined (compiler-bug errors); comparisons
      // with undefined are false, so those sink deterministically.
      a.parameters[0] > b.parameters[0] ? 1 : -1,
    );
