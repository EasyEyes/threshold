/**
 * Runtime handling of a readingFirstFewWords that does not occur in the
 * corpus. Previously this threw "[READ] Cannot find readingFirstFewWords..."
 * as an unhandled rejection at block start. The compiler now flags such
 * tables; at runtime we warn and read from the start of the corpus instead of
 * aborting the session.
 */
import { describe, it, expect, beforeEach, jest } from "@jest/globals";

const warningMock = jest.fn();

beforeEach(() => {
  jest.resetModules();
  warningMock.mockClear();
  jest.doMock("axios", () => ({
    __esModule: true,
    default: { get: jest.fn() },
  }));
  jest.doMock("../components/global", () => {
    class DefaultMap extends Map {
      default: () => any;
      constructor(defaultFunction: () => any, entries?: any) {
        super(entries);
        this.default = defaultFunction;
      }
      get(key: any) {
        if (!this.has(key)) this.set(key, this.default());
        return super.get(key);
      }
    }
    return {
      __esModule: true,
      DefaultMap,
      readingPageStats: {
        readingPageSkipCorpusWords: new DefaultMap(() => []),
        readingPageDurationSec: new DefaultMap(() => []),
        readingPageLines: new DefaultMap(() => []),
        readingPageWords: new DefaultMap(() => []),
        readingPageNonblankCharacters: new DefaultMap(() => []),
      },
      readingLineLengthUnit: { current: "character" },
      readingConfig: { height: 20, actualLinesPerPage: undefined },
      readingCorpusArchive: {},
      readingCorpusDepleted: new DefaultMap(() => false),
      readingCorpusFoilsArchive: new Map(),
      readingCorpusPastFoils: new Set(),
      readingCorpusPastTargets: new Set(),
      readingFrequencyToWordArchive: {},
      readingPageIndex: { current: 0 },
      readingThisBlockPages: new DefaultMap(() => []),
      readingUsedText: {},
      readingWordFrequencyArchive: {},
      readingWordListArchive: {},
      displayOptions: {},
      font: { name: "Roboto Mono", padding: 0, letterSpacing: 0 },
      fontCharacterSet: { current: [] },
      status: { block: 1, block_condition: "1_1" },
      targetEccentricityDeg: { x: 0, y: 0 },
      timing: {},
    };
  });
  jest.doMock("../components/bounding", () => ({
    __esModule: true,
    _getCharacterSetBoundingBox: jest.fn(),
  }));
  jest.doMock("../preprocess/fontPixiMetricsStringDefault", () => ({
    __esModule: true,
    readFontMetricsCharacterSet: jest.fn(),
  }));
  jest.doMock("../components/utils", () => ({
    __esModule: true,
    degreesToPixels: jest.fn(),
    getRandomInt: (_min: number, max: number) => max,
    logger: jest.fn(),
    Rectangle: class {},
    xyPxOfDeg: jest.fn(),
    colorRGBASnippetToRGBA: jest.fn(),
    debug: false,
    getUnionRect: jest.fn(),
    isReadingWithSimultaneousQuestionAndAnswer: () => false,
  }));
  jest.doMock("../components/misc", () => ({
    __esModule: true,
    findLongestMatchingTail: jest.fn(),
  }));
  jest.doMock("../components/reading", () => {
    const tokenizer = jest.requireActual<any>("../components/readingTokenizer");
    return {
      __esModule: true,
      ...tokenizer,
      getWordFrequencies: jest.fn(),
      processWordFreqToFreqToWords: jest.fn(),
    };
  });
  jest.doMock("../components/globalPsychoJS", () => ({
    __esModule: true,
    psychoJS: { window: {} },
  }));
  jest.doMock("../components/letter", () => ({
    __esModule: true,
    readTrialLevelLetterParams: jest.fn(),
  }));
  jest.doMock("../psychojs/src", () => ({
    __esModule: true,
    visual: { TextStim: class {} },
    util: { Color: class {} },
  }));
  jest.doMock("../components/errorHandling", () => ({
    __esModule: true,
    warning: warningMock,
  }));
  jest.doMock("../threshold", () => ({
    __esModule: true,
    paramReader: { read: jest.fn() },
  }));
  jest.doMock("../components/multiple-displays/globals", () => ({
    __esModule: true,
    Screens: [{ pxPerCm: 40 }],
  }));
  jest.doMock("../components/multiple-displays/utils", () => ({
    __esModule: true,
    XYPxOfDeg: jest.fn(() => [0, 0]),
  }));
  jest.doMock("../components/color", () => ({
    __esModule: true,
    getInstructionColor: jest.fn(),
  }));
  jest.doMock("../components/fontDirection", () => ({
    __esModule: true,
    isFontLTR: () => true,
    readFontDirection: jest.fn(),
  }));
});

const load = async () => {
  const mod: any = await import("../components/readingAddons");
  return mod.getReadingUsedText;
};

describe("getReadingUsedText — absent phrase falls back to corpus start", () => {
  const CORPUS = "It was a dark and stormy night.";

  it("warns and returns the whole corpus when the phrase is absent", async () => {
    const getReadingUsedText = await load();
    const [text, skipped] = getReadingUsedText(CORPUS, "a,b");
    expect(text).toBe(CORPUS);
    expect(skipped).toBe(0);
    expect(warningMock).toHaveBeenCalledTimes(1);
    expect(String(warningMock.mock.calls[0][0])).toContain("a,b");
  });

  it("still starts at the phrase when it is present", async () => {
    const getReadingUsedText = await load();
    const [text, skipped] = getReadingUsedText(CORPUS, "dark and");
    expect(text).toBe("dark and stormy night.");
    expect(skipped).toBe(3);
    expect(warningMock).not.toHaveBeenCalled();
  });
});
