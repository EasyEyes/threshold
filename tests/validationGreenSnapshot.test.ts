/**
 * Snapshot suite: pins the behavior of validateExperimentTable
 * (preprocess/validateExperimentTable.ts — TABLE_CHECKS registry).
 *
 * Any refactor must leave every snapshot here byte-identical.
 *
 * Part A: every example table in examples/tables/ → full error output.
 * Part B: one handcrafted scenario per registered check → full error output
 *         + named assertion that the target check fired. The scenario-count
 *         guard enforces one scenario per TABLE_CHECKS entry: adding a check
 *         to the registry without a scenario fails the suite.
 * Part C: aggregation contract (sort order, no falsy entries, error shape).
 * Part D: per-check crash isolation (runSafely).
 *
 * If a snapshot legitimately needs to change, that is a behavior change —
 * discuss before `jest -u`.
 *
 * @jest-environment node
 */
import * as fs from "fs";
import * as path from "path";
import Papa from "papaparse";
import { loadGlossaryForTests } from "./helpers/glossary";
import { mockReadingSpeechGlossary } from "./helpers/readingSpeechGlossary";
import { ExperimentTable } from "../preprocess/experimentTable";
import {
  validateExperimentTable,
  runSafely,
  TABLE_CHECKS,
} from "../preprocess/validateExperimentTable";
import type { Alert } from "../preprocess/alerts";
import { exampleTables } from "./helpers/exampleTables";

const parse = (csv: string): ExperimentTable => {
  const p = Papa.parse(csv, { skipEmptyLines: true });
  return new ExperimentTable(p.data as readonly (readonly string[])[]);
};

const normalize = (errors: Alert[]) =>
  errors.map((e) => ({
    name: e.name,
    kind: e.kind,
    context: e.context,
    parameters: e.parameters,
    message: e.message,
    hint: e.hint,
  }));

const errorsFor = (csv: string) =>
  normalize(validateExperimentTable(parse(csv)));

const BASE = `_about,green snapshot,
block,,1
conditionName,,A`;

beforeAll(async () => {
  await loadGlossaryForTests();
});

// ============================================================================
// Part A: example tables — real-world behavior, pinned wholesale
// ============================================================================
describe("Part A: example tables", () => {
  const tables = exampleTables();
  const files = [...tables.keys()];
  // Guard against silently losing coverage if the folder changes.
  expect(files.length).toBeGreaterThanOrEqual(20);
  for (const f of files) {
    it(`${f} — error output is unchanged`, () => {
      const csv = fs.readFileSync(tables.get(f)!, "utf8");
      expect(errorsFor(csv)).toMatchSnapshot();
    });
  }
});

// ============================================================================
// Part B: one scenario per aggregated check
// ============================================================================
describe("Part B: per-check trigger scenarios", () => {
  const scenarios: Array<{
    label: string;
    csv: string;
    expectName: RegExp;
  }> = [
    {
      label: "needWebGL",
      csv: `_about,green snapshot,
_needWebGL,"2, eight, 16384",,
block,,1
conditionName,,A`,
      expectName: /_needWebGL is not three numbers/i,
    },
    {
      label: "alphabetical",
      csv: `_about,green,,
conditionName,,A
block,,1`,
      expectName: /alphabetical/i,
    },
    {
      label: "duplicates",
      csv: `${BASE}
block,,1`,
      expectName: /duplicated/i,
    },
    {
      label: "recognized",
      csv: `${BASE}
zzzNotARealParam,,x`,
      expectName: /unrecognized/i,
    },
    {
      label: "authorEmails",
      csv: `_about,green,,
_authorEmails,not-an-email,,
_calibrateMicrophonesBool,TRUE,,
block,,1
conditionName,,A`,
      expectName: /author email/i,
    },
    {
      label: "commaLength",
      csv: `${BASE}
fixationOriginXYScreen,,0.5,0.5,0.5`,
      expectName: /comma-separated string of the incorrect length/i,
    },
    {
      label: "trackingFixation",
      csv: `${BASE}
markingFixationMotionRadiusDeg,,2`,
      expectName: /Tracking required for moving fixation/i,
    },
    {
      label: "colBPlacement",
      csv: `_about,green,,
block,,1
conditionName,,A
viewingDistanceDesiredCm,50,`,
      expectName: /underscore parameter column/i,
    },
    {
      label: "underscoreFormat",
      csv: `_about,green,,
_language,English,x
block,,1
conditionName,,A`,
      expectName: /Underscore parameter incorrectly formatted/i,
    },
    {
      label: "types",
      csv: `${BASE}
viewingDistanceDesiredCm,,abc`,
      expectName: /wrong type/i,
    },
    {
      label: "colorRGBAOutOfRange",
      csv: `${BASE}
markDotColorRGBA,,"0,0,0,1.2"`,
      expectName: /ColorRGBA component out of range/i,
    },
    {
      label: "fontColorNames",
      csv: `${BASE}
fontColorRGBA,,Red`,
      expectName: /Color name has no color/i,
    },
    {
      label: "uniqueHueScreenColor",
      csv: `${BASE}
screenColorRGBA,,"1, 1, 1, 1"
targetTask,,adjustToUniqueRed`,
      expectName: /too dark or too light for a unique hue/i,
    },
    {
      label: "responsePossible",
      csv: `${BASE}
responseClickedBool,,FALSE
responseTypedBool,,FALSE`,
      expectName: /lacks any response/i,
    },
    {
      label: "blockUnique",
      csv: `_about,green,,
block,,1,1
conditionName,,A,B
targetKind,,letter,image
targetTask,,identify,identify
thresholdParameter,,targetSizeDeg,targetSizeDeg`,
      expectName: /not unique within blocks/i,
    },
    {
      label: "shuffleContiguous",
      csv: `_about,green,,,
block,,1,2,3
blockShuffleGroups1,,A,B,A
conditionName,,A,B,C`,
      expectName: /aren't contiguous/i,
    },
    {
      label: "shuffleSubsets",
      csv: `_about,green,
block,,1
blockShuffleGroups1,,
blockShuffleGroups2,,X
conditionName,,A`,
      expectName: /not a subset/i,
    },
    {
      label: "mutuallyExclusive",
      csv: `${BASE}
responseMustClickCrosshairBool,,TRUE
responseMustTrackContinuouslyBool,,TRUE`,
      expectName: /mutually exclusive/i,
    },
    {
      label: "rsvpSpeechResponseModes",
      csv: `${BASE}
readingCorpus,,words.txt
responseSpokenBool,,TRUE
responseSpokenToExperimenterBool,,TRUE
targetKind,,rsvpReading
targetTask,,identify
thresholdParameter,,targetDurationSec`,
      expectName: /Incompatible RSVP speech response modes/i,
    },
    {
      label: "crosshair: negative stroke thickening",
      csv: `${BASE}
markingFixationStrokeThickening,,-1`,
      expectName: /Negative marking fixation stroke thickening/i,
    },
    {
      label: "crosshair: ill-defined tracking interval",
      csv: `${BASE}
responseMustTrackMaxSec,,0.5
responseMustTrackMinSec,,0.75`,
      expectName: /Ill-defined fixation tracking interval/i,
    },
    {
      label: "fixationLoc",
      csv: `${BASE}
fixationOriginXYScreen,,1.5,0.5`,
      expectName: /Invalid fixation location/i,
    },
    {
      label: "rsvpThreshold",
      csv: `${BASE}
targetKind,,rsvpReading`,
      expectName: /No thresholdParameter provided for rsvpReading/i,
    },
    {
      label: "detectIdentifyThreshold",
      csv: `${BASE}
targetKind,,letter
targetTask,,identify`,
      expectName: /No thresholdParameter provided for detect or identify/i,
    },
    {
      label: "targetTaskPresent",
      csv: BASE,
      expectName: /No targetTask provided/i,
    },
    {
      label: "targetKindRequired",
      csv: `${BASE}
targetTask,,identify`,
      expectName: /No targetKind provided/i,
    },
    {
      label: "rsvpMultiple",
      csv: `${BASE}
readingCorpus,,some.txt
rsvpReadingNumberOfWords,,4
rsvpReadingWordsPerScreen,,3
targetKind,,rsvpReading
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName: /not a multiple/i,
    },
    {
      label: "flankerEcc",
      csv: `${BASE}
targetKind,,letter
targetTask,,identify
thresholdParameter,,spacingDeg`,
      expectName: /flanker type/i,
    },
    {
      label: "corpusForReading: corpus missing",
      csv: `${BASE}
targetKind,,reading
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName: /No corpus specified/i,
    },
    {
      label: "corpusForReading: foils without rsvpReading",
      csv: `${BASE}
readingCorpusFoils,,foil
targetKind,,letter
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName: /Invalid reading corpus foils/i,
    },
    {
      label: "readingPages: not a whole number of pages",
      csv: `${BASE}
readingCorpus,,story.txt
readingPages,,2.5
targetKind,,reading
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName: /Invalid readingPages/i,
    },
    {
      label: "readingPages: -1 with an endless corpus",
      csv: `${BASE}
readingCorpus,,story.txt
readingCorpusEndlessBool,,TRUE
readingPages,,-1
targetKind,,reading
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName: /readingPages=-1 conflicts/i,
    },
    {
      label: "thresholdRatio",
      csv: `${BASE}
thresholdAllowedTrialRatio,,0.5`,
      expectName: /thresholdAllowedTrialRatio is less than one/i,
    },
    {
      label: "calibrationTimes",
      csv: `${BASE}
calibrateScreenSizeTimes,,0`,
      expectName: /Calibration times cannot be zero/i,
    },
    {
      label: "imageTargetKind: folder unspecified",
      csv: `${BASE}
targetImageFolder,,
targetKind,,image
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName: /Image folder is not specified/i,
    },
    {
      label: "imageTargetKind: invalid target task",
      csv: `${BASE}
targetImageFolder,,images
targetKind,,image
targetTask,,detect
thresholdParameter,,targetSizeDeg`,
      expectName: /Invalid target task/i,
    },
    {
      label: "showImageSpareFraction",
      csv: `${BASE}
questionAndAnswer01,,NICK||Q?
showImage,,img.png`,
      expectName: /showImageSpareFraction must be > 0/i,
    },
    {
      label: "targetImageSpareFraction: out of range",
      csv: `${BASE}
targetImageSpareFraction,,1.5`,
      expectName: /at least 0 and less than 1/i,
    },
    {
      label: "targetImageSpareFractionTooSmall",
      csv: `${BASE}
questionAndAnswer01,,BEAUTY||Q|a|b
targetImageFolder,,images
targetImageSpareFraction,,0.1
targetKind,,image
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName: /targetImageSpareFraction CAUTION/i,
    },
    {
      label: "screenSize",
      csv: `${BASE}
targetMinPhysicalPx,,0`,
      expectName: /Screen size parameters are not positive/i,
    },
    {
      label: "vernierThreshold: offset without vernier",
      csv: `${BASE}
targetKind,,letter
targetTask,,identify
thresholdParameter,,targetOffsetDeg`,
      expectName: /targetOffsetDeg requires targetKind=vernier/i,
    },
    {
      label: "vernierThreshold: vernier without offset",
      csv: `${BASE}
targetKind,,vernier
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName:
        /vernier targetKind requires thresholdParameter=targetOffsetDeg/i,
    },
    {
      label: "fontTransparencyRange",
      csv: `${BASE}
fontTransparency,,1.5
readingCorpus,,words.txt
targetKind,,rsvpReading
targetTask,,identify
thresholdParameter,,targetDurationSec`,
      expectName: /fontTransparency must be from 0 to 1/i,
    },
    {
      label: "fontTransparencyUsable",
      csv: `${BASE}
fontTransparency,,0.2
targetKind,,letter
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName:
        /fontTransparency requires targetKind=reading or rsvpReading/i,
    },
    {
      label: "fontTransparencyUsable: threshold on ordinary reading",
      csv: `${BASE}
readingCorpus,,words.txt
targetKind,,reading
targetTask,,identify
thresholdParameter,,fontTransparency`,
      expectName:
        /thresholdParameter=fontTransparency requires targetKind=rsvpReading/i,
    },
    {
      label: "questionsProvidedForQA",
      csv: `${BASE}
questionAndAnswer01,,NICK||Q?
targetKind,,letter
targetTask,,detect
thresholdParameter,,targetSizeDeg`,
      expectName: /questionAndAnswer parameters not allowed/i,
    },
    {
      // A leading separator (|) makes the first field — the nickname — empty.
      // (A leading blank line can't trigger this: cells are trimmed.)
      label: "questionAndAnswerNicknameMissing",
      csv: `${BASE}
questionAndAnswer01,,|maybe|Is this a question?|Yes|No`,
      expectName: /nickname missing/i,
    },
    {
      // targetTask=questionAnswer with no question parameters would run a
      // zero-trial block at runtime, showing nothing.
      label: "questionAnswerTaskHasQuestions",
      csv: `${BASE}
targetTask,,questionAnswer`,
      expectName: /condition without questions/i,
    },
    {
      // New questionAnswer format: a value precedes each answer and must be
      // numeric (or empty = zero). "abc" is not numeric.
      label: "questionAnswerValuesNumeric",
      csv: `${BASE}
questionAnswer01,,NICK|Q?|abc|apple|1|banana`,
      expectName: /values must be numeric/i,
    },
    {
      // Exactly one answer is an error: none (free-form) or two+ (choice).
      label: "questionAnswerSingleAnswer",
      csv: `${BASE}
questionAndAnswer01,,NICK|apple|Q?|apple`,
      expectName: /just one answer/i,
    },
    {
      label: "easyEyesLettersVersion: spacingDirection constraint",
      csv: `${BASE}
EasyEyesLettersVersion,,2
spacingDirection,,horizontalAndVertical
targetKind,,letter
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName: /Unsupported combination/i,
    },
    {
      label: "fontDirectionVertical",
      csv: `${BASE}
fontDirection,,vertical-rl`,
      expectName: /vertical not yet implemented/i,
    },
    {
      label: "fontPreRenderCache",
      csv: `${BASE}
fontPreRender,,cache`,
      expectName: /cache not yet implemented/i,
    },
    {
      label: "fontFeatureSettings",
      csv: `${BASE}
fontFeatureSettings,,"zzzz"`,
      expectName: /Invalid fontFeatureSettings/i,
    },
    {
      label: "fontVariantLigatures",
      csv: `${BASE}
fontVariantLigatures,,"normal,common-ligatures"`,
      expectName: /Contradictory fontVariantLigatures/i,
    },
    {
      label: "fontFeatureBrowserGate",
      csv: `${BASE}
fontFeatureSettings,,"kern"
fontSource,,browser`,
      expectName: /fontSource=browser does not support/i,
    },
    {
      label: "typeSquareGate",
      csv: `${BASE}
fontSource,,typesquare`,
      expectName: /typesquare/i,
    },
    {
      label: "calibrateDistanceCheckRequiresDistance",
      csv: `${BASE}
_calibrateDistanceCheckBool,TRUE,
calibrateDistanceBool,,FALSE`,
      expectName: /invalid combination of parameters/i,
    },
    {
      label: "screenDitherRequiresFloat16",
      csv: `_about,green,
_screenDitherBool,TRUE,
block,,1
conditionName,,A`,
      expectName: /_screenDitherBool=TRUE requires _needColorFloat16Bool=TRUE/i,
    },
    {
      label: "screenMeasurePrecisionRequiresFloat16",
      csv: `_about,green,
_screenMeasurePrecision,test1Digit,
block,,1
conditionName,,A`,
      expectName:
        /_screenMeasurePrecision test requires _needColorFloat16Bool=TRUE/i,
    },
    {
      label: "screenMeasurePrecisionBackground",
      csv: `_about,green,
_screenMeasurePrecisionBackground,1.5,
block,,1
conditionName,,A`,
      expectName: /Invalid _screenMeasurePrecisionBackground/i,
    },
    {
      label: "screenMeasurePrecisionFlicker",
      csv: `_about,green,
_screenMeasurePrecisionFlickerHz,45,
block,,1
conditionName,,A`,
      expectName: /Invalid _screenMeasurePrecisionFlickerHz/i,
    },
    {
      label: "viewMonitorsXYDeg",
      csv: `${BASE}
viewMonitorsXYDeg,,999,999`,
      expectName: /invalid parameter value/i,
    },
    {
      label: "markingOffsetPeripheral",
      csv: `${BASE}
markingOffsetBeforeTargetOnsetSecs,,0.5
targetEccentricityXDeg,,5.1
targetEccentricityYDeg,,0`,
      expectName:
        /markingOffsetBeforeTargetOnsetSecs set for peripheral target/i,
    },
    {
      label: "markingOffsetPeripheralY",
      csv: `${BASE}
markingOffsetBeforeTargetOnsetSecs,,0.5
targetEccentricityXDeg,,0
targetEccentricityYDeg,,-4`,
      expectName:
        /markingOffsetBeforeTargetOnsetSecs set for peripheral target/i,
    },
    {
      label: "fontWeightWghtConflict",
      csv: `${BASE}
fontWeight,,700
fontVariableSettings,,"wght" 400`,
      expectName: /fontWeight and fontVariableSettings/i,
    },
    {
      label: "blackoutOnBlackScreen",
      csv: `${BASE}
screenColorRGBA,,"0,0,0,1"`,
      expectName: /Background color conflicts with blackout detection/i,
    },
    {
      label: "impulseResponsePairs",
      csv: `${BASE}
_calibrateSoundSimulateLoudspeaker,ir.wav,`,
      expectName: /Missing paired impulse response file/i,
    },
    {
      label: "viewMonitorsXYDegInvalid",
      csv: `${BASE}
viewMonitorsXYDeg,,"95,abc"`,
      expectName: /Invalid parameter value/i,
    },
    {
      label: "fontParameterRange",
      // letter.js throws at the first trial: the shrinkage factor must
      // actually shrink (0 < f < 1) and the pixel limit must be positive.
      csv: `${BASE}
targetKind,,letter
targetTask,,identify
thresholdParameter,,targetSizeDeg
fontMaxShrinkage,,-1
fontMaxPhysicalPx,,0`,
      expectName: /Out-of-range font parameter/i,
    },
    {
      label: "soundFolderRequired",
      // A sound experiment with no sound folder has no stimuli: the run died
      // with "Cannot read properties of undefined (reading 'file')" at trial 1
      // because the sound list for the block was empty.
      csv: `${BASE}
targetKind,,sound
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
      expectName: /targetSoundFolder/i,
    },
    {
      label: "targetSoundChannelsRange",
      // vocoderPhrase selects targetSoundChannels unique channels from the 16
      // channels in each sound file; >16 hangs the channel selection and a
      // negative value crashes Array(n).
      csv: `${BASE}
maskerSoundFolder,,Masker
targetKind,,vocoderPhrase
targetSoundChannels,,17
targetSoundFolder,,Target
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
      expectName: /Out-of-range targetSoundChannels/i,
    },
    {
      label: "vocoderTargetSoundPhraseCategories",
      // The vocoder response screen renders one column per #Category; with no
      // category in targetSoundPhrase the participant can never answer.
      csv: `${BASE}
maskerSoundFolder,,Masker
maskerSoundPhrase,,Ready GoTo Now
targetKind,,vocoderPhrase
targetSoundFolder,,Target
targetSoundPhrase,,Ready GoTo Now
targetTask,,identify
thresholdParameter,,targetSoundDBSPL`,
      expectName: /targetSoundPhrase has no response category/i,
    },
    {
      label: "questParameterRange",
      // QUEST takes the log of the guess; a zero or negative guess, a zero
      // prior SD or steepness crash the block mid-run (jsQUEST "extrapolation
      // is not supported"), after trials have already run.
      csv: `${BASE}
targetKind,,letter
targetTask,,identify
thresholdParameter,,targetSizeDeg
thresholdGuess,,-1
thresholdGuessLogSd,,0
thresholdDelta,,1`,
      expectName: /Out-of-range QUEST parameter/i,
    },
    {
      label: "questCriterionAttainable",
      // Each number is in range, but the criterion must lie above chance and
      // below the lapse-limited maximum. The second condition uses the
      // default gamma (1/2 for AB); the fourth is a valid control.
      csv: `_about,green snapshot,,,,
block,,1,2,3,4
conditionName,,belowChance,defaultBelowChance,aboveLapse,valid
fontCharacterSet,,AB,AB,AB,AB
targetKind,,letter,letter,letter,letter
targetTask,,identify,identify,identify,identify
thresholdGamma,,0.5,,0.5,0.5
thresholdParameter,,targetSizeDeg,targetSizeDeg,targetSizeDeg,targetSizeDeg
thresholdProportionCorrect,,0.4,0.4,0.999,0.7`,
      expectName: /Unattainable QUEST criterion/i,
    },
    {
      label: "readingQuestionsClickOnly",
      csv: `${BASE}
readingCorpus,,short-reading.txt
readingNumberOfQuestions,,2
responseClickedBool,,FALSE
targetKind,,reading`,
      expectName: /Reading questions cannot be answered/i,
    },
    {
      label: "readingSpeechTask",
      csv: `${BASE}
readingSpeechBool,,TRUE
targetKind,,letter
targetTask,,identify
thresholdParameter,,targetSizeDeg`,
      expectName: /Incompatible reading speech task/i,
    },
  ];

  for (const s of scenarios) {
    it(`${s.label} — fires its check, output unchanged`, () => {
      const speech =
        s.label === "readingSpeechTask"
          ? mockReadingSpeechGlossary()
          : undefined;
      const errors = validateExperimentTable(parse(s.csv));
      speech?.mockRestore();
      expect(errors.map((e) => e.name)).toEqual(
        expect.arrayContaining([expect.stringMatching(s.expectName)]),
      );
      expect(normalize(errors)).toMatchSnapshot();
    });
  }

  it("computed default gamma rejects a single non-BMP response character", () => {
    const errors = validateExperimentTable(
      parse(`_about,green snapshot,
block,,1
conditionName,,singleEmoji
fontCharacterSet,,😀
targetKind,,letter
targetTask,,identify
thresholdParameter,,targetSizeDeg`),
    );
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Unattainable QUEST criterion" }),
      ]),
    );
  });

  it("scenario count matches the checks aggregated in validateExperimentTable", () => {
    // One scenario per TABLE_CHECKS entry, except the two glossary self-checks
    // (untriggerable by any table: -2), plus 8 checks with a second scenario
    // (crosshair, corpusForReading, imageTargetKind, vernierThreshold,
    // viewMonitorsXYDeg, markingOffset, readingPages,
    // fontTransparencyUsable: +8).
    // Guards against adding a check without adding a scenario.
    expect(scenarios.length).toBe(TABLE_CHECKS.length + 6);
  });
});

// ============================================================================
// Part C: aggregation contract
// ============================================================================
describe("Part D: per-check crash isolation", () => {
  it("a throwing check becomes one reportable error, not a validation outage", () => {
    const t = parse(`${BASE}\ntargetTask,,identify`);
    const errors = runSafely(() => {
      throw new Error("boom");
    }, t);
    expect(errors).toHaveLength(1);
    expect(errors[0].name).toMatch(/compiler bug/i);
    expect(errors[0].message).toContain("boom");
    expect(errors[0].kind).toBe("error");
  });

  it("a throwing registered check does not suppress the other checks' errors", () => {
    const t = parse(`${BASE}\nzebraLastParam,,x\ntargetTask,,identify`);
    const idx = TABLE_CHECKS.findIndex((c) => c.name === "checkParameterTypes");
    const original = TABLE_CHECKS[idx];
    (TABLE_CHECKS as any)[idx] = () => {
      throw new Error("saboteur");
    };
    let errors: ReturnType<typeof validateExperimentTable> = [];
    try {
      errors = validateExperimentTable(t);
    } finally {
      (TABLE_CHECKS as any)[idx] = original;
    }
    // The crash report is present…
    expect(errors.some((e) => /compiler bug/i.test(e.name))).toBe(true);
    // …and the other checks still ran.
    expect(errors.some((e) => /alphabetical/i.test(e.name))).toBe(true);
    expect(errors.some((e) => /unrecognized/i.test(e.name))).toBe(true);
  });
});

describe("Part C: aggregation contract", () => {
  const messyCsv = `_about,green,,
_language,English,x
block,,1,1
zzzNotARealParam,,q,q
conditionName,,A,B
viewingDistanceDesiredCm,,abc,50
targetKind,,letter,image
targetTask,,identify,identify
thresholdParameter,,targetSizeDeg,targetSizeDeg`;

  it("errors are sorted by first parameter, with no falsy entries", () => {
    const errors = validateExperimentTable(parse(messyCsv));
    expect(errors.every(Boolean)).toBe(true);
    const keys = errors.map((e) => e.parameters[0]);
    const sorted = [...keys].sort((a, b) => (a > b ? 1 : -1));
    expect(keys).toEqual(sorted);
  });

  it("every error has the full Alert shape", () => {
    const errors = validateExperimentTable(parse(messyCsv));
    for (const e of errors) {
      expect(typeof e.name).toBe("string");
      expect(typeof e.message).toBe("string");
      expect(typeof e.hint).toBe("string");
      expect(typeof e.context).toBe("string");
      expect(["error", "warning"]).toContain(e.kind);
      expect(Array.isArray(e.parameters)).toBe(true);
      expect(e.parameters.length).toBeGreaterThan(0);
    }
  });

  it("messy table — full error output pinned", () => {
    expect(errorsFor(messyCsv)).toMatchSnapshot();
  });

  it("a fully valid table yields zero errors", () => {
    const csv = `${BASE}
targetKind,,letter
targetTask,,identify
thresholdParameter,,targetSizeDeg`;
    expect(validateExperimentTable(parse(csv))).toEqual([]);
  });
});

// Every kind of reading draws its text in fontColorRGBA at fontTransparency.
describe("color of ordinary reading text", () => {
  const reading = (rows: string) => `${BASE}
${rows}
readingCorpus,,words.txt
targetKind,,reading
targetTask,,identify
thresholdParameter,,targetSizeDeg`;

  it("accepts a fixed fontTransparency, as for rsvpReading", () => {
    expect(
      errorsFor(
        reading(`fontColorRGBA,,"1, 0, 0, 1"
fontTransparency,,0.32`),
      ),
    ).toEqual([]);
  });

  it("still refuses a fixed fontTransparency on other targetKinds", () => {
    const names = errorsFor(`${BASE}
fontTransparency,,0.32
targetKind,,letter
targetTask,,identify
thresholdParameter,,targetSizeDeg`).map((e) => e.name);
    expect(names).toEqual([
      "fontTransparency requires targetKind=reading or rsvpReading",
    ]);
  });

  it("still accepts QUEST control of fontTransparency in rsvpReading", () => {
    expect(
      errorsFor(`${BASE}
readingCorpus,,words.txt
targetKind,,rsvpReading
targetTask,,identify
thresholdParameter,,fontTransparency`),
    ).toEqual([]);
  });

  // markingColorRGBA colors the fixation mark and has nothing to do with the
  // text, and fontColorRGBA has a default (black), so a reading condition
  // that sets one and not the other is legitimate: no alert of any kind.
  it("accepts markingColorRGBA without fontColorRGBA", () => {
    expect(errorsFor(reading(`markingColorRGBA,,"1, 1, 1, 1"`))).toEqual([]);
  });
});
