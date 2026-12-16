/**
 * Adversarial review of the vocoderPhrase sound-folder fix.
 *
 * Edge cases:
 *  1. Masker zip yields no talkers: runtime must fail with a clear error
 *     instead of silently running target+noise without any masker.
 *  2. Target talker missing a phrase word: must reject with a clear error
 *     (not an unhandled rejection plus partial stimulus).
 *  3. Disabled conditions: the compiler pipeline drops them
 *     (filterDisabledConditionsFromParsed) before validateExperimentTable,
 *     so a disabled vocoderPhrase condition is never checked.
 *
 * @jest-environment node
 */
import Papa from "papaparse";
import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  jest,
} from "@jest/globals";
import { loadGlossaryForTests } from "./helpers/glossary";
import { ExperimentTable } from "../preprocess/experimentTable";
import { validateExperimentTable } from "../preprocess/validateExperimentTable";
import { filterDisabledConditionsFromParsed } from "../preprocess/main";

const fakeAudioBuffer = (length = 8) => ({
  length,
  sampleRate: 44100,
  numberOfChannels: 1,
  copyFromChannel: () => {},
  copyToChannel: () => {},
  getChannelData: () => new Float32Array(length),
});

const wordAudio = () => ({
  hi: fakeAudioBuffer(),
  lo: fakeAudioBuffer(),
});

const categoryFolder = (...names: string[]) =>
  Object.fromEntries(names.map((n) => [n, wordAudio()]));

const targetTalker = ({
  words = {},
  categories = {},
}: {
  words?: Record<string, unknown>;
  categories?: Record<string, unknown>;
} = {}) => ({
  words: {
    Ready: wordAudio(),
    Baron: wordAudio(),
    GoTo: wordAudio(),
    Now: wordAudio(),
    ...words,
  },
  categories: {
    Color: categoryFolder("Blue", "Green"),
    Number: categoryFolder("One", "Two"),
    ...categories,
  },
});

const maskerTalker = ({
  words = {},
  categories = {},
}: {
  words?: Record<string, unknown>;
  categories?: Record<string, unknown>;
} = {}) => ({
  words: {
    Ready: wordAudio(),
    GoTo: wordAudio(),
    Now: wordAudio(),
    ...words,
  },
  categories: {
    CallSign: categoryFolder("Alpha", "Bravo"),
    Color: categoryFolder("Blue", "Green"),
    Number: categoryFolder("One", "Two"),
    ...categories,
  },
});

let loadVocoderPhraseSoundFilesMock: jest.Mock;
// Capture async errors here so Jest's worker does not exit before we assert
// that the runtime produced no unhandled rejection.
const unhandledRejections: unknown[] = [];
process.on("unhandledRejection", (e) => {
  unhandledRejections.push(e);
});
process.on("uncaughtException", (e) => {
  unhandledRejections.push(e);
});

beforeAll(async () => {
  await loadGlossaryForTests();
});

beforeEach(() => {
  jest.resetModules();
  loadVocoderPhraseSoundFilesMock = jest.fn();
  let n = 0;
  jest.doMock("../components/rng", () => ({
    __esModule: true,
    random: jest.fn(() => (n++ % 16) / 16),
  }));
  jest.doMock("merge-audio-buffers", () => ({
    __esModule: true,
    default: jest.fn(() => ({ merged: true })),
  }));
  jest.doMock("../components/global", () => ({
    __esModule: true,
    soundCalibrationResults: { current: {} },
  }));
  jest.doMock("../components/soundTest", () => ({
    __esModule: true,
    calculateDBFromRMS: jest.fn(() => -20),
    getGainValue: jest.fn(() => 1),
    getMaxValueOfAbsoluteValueOfBuffer: jest.fn(() => 0.5),
  }));
  jest.doMock("../components/soundUtils", () => ({
    __esModule: true,
    adjustSoundDbSPL: jest.fn(),
    audioCtx: {
      sampleRate: 44100,
      createBuffer: (_channels: number, length: number) => ({
        numberOfChannels: 1,
        length,
        sampleRate: 44100,
        getChannelData: () => new Float32Array(length),
        copyToChannel: () => {},
      }),
    },
    loadVocoderPhraseSoundFiles: loadVocoderPhraseSoundFilesMock,
    setWaveFormToZeroDbSPL: jest.fn(),
  }));
});

const TARGET_PHRASE = "Ready Baron GoTo #Color #Number Now".split(" ");
const MASKER_PHRASE = "Ready #CallSign GoTo #Color #Number Now".split(" ");

const parseRows = (data: string[][]): ExperimentTable =>
  new ExperimentTable(data as readonly (readonly string[])[]);

describe("vocoderPhrase adversarial edge cases", () => {
  it("completes the default trial when an explicit/category alternative exists", async () => {
    loadVocoderPhraseSoundFilesMock.mockResolvedValue({
      target: { "1_1": { TalkerT: targetTalker() } },
      maskerList: {
        "1_1": {
          TalkerM: maskerTalker({
            categories: { CallSign: categoryFolder("Baron", "Arrow") },
          }),
        },
      },
    });
    const vocoder: any = await import("../components/vocoderPhrase");
    await vocoder.initVocoderPhraseSoundFiles([
      {
        block_condition: "1_1",
        targetSoundFolder: "target",
        maskerSoundFolder: "masker",
      },
    ]);
    const result = await vocoder.getVocoderPhraseTrialData(
      TARGET_PHRASE,
      MASKER_PHRASE,
      "1_1",
    );
    expect(result.trialSound).toEqual({ merged: true });
    expect(result.allCategories).toEqual({
      Color: ["Blue", "Green"],
      Number: ["One", "Two"],
    });
    expect(["Blue", "Green"]).toContain(result.categoriesChosen.Color);
    expect(["One", "Two"]).toContain(result.categoriesChosen.Number);
  });

  it("draws the target before the masker to preserve target-word probabilities", async () => {
    loadVocoderPhraseSoundFilesMock.mockResolvedValue({
      target: {
        "1_1": {
          TalkerT: targetTalker({
            categories: { Color: categoryFolder("Blue", "Green") },
          }),
        },
      },
      maskerList: {
        "1_1": {
          TalkerM: maskerTalker({
            categories: { Color: categoryFolder("Blue", "Red") },
          }),
        },
      },
    });
    const vocoder: any = await import("../components/vocoderPhrase");
    const rng: any = await import("../components/rng");
    const stimuliDraws = [0, 0, 0, 0.4, 0];
    let index = 0;
    rng.random.mockImplementation((kind: string) =>
      kind === "stimuli" ? stimuliDraws[index++ % stimuliDraws.length] : 0.5,
    );
    await vocoder.initVocoderPhraseSoundFiles([
      {
        block_condition: "1_1",
        targetSoundFolder: "target",
        maskerSoundFolder: "masker",
      },
    ]);
    const result = await vocoder.getVocoderPhraseTrialData(
      ["#Color"],
      ["#Color"],
      "1_1",
      10,
      40,
      0,
      10,
      1,
    );
    // Three legal pairs exist: Blue/Red, Green/Blue, Green/Red. A 0.4
    // target draw selects Blue from two equally likely targets; uniform-pair
    // sampling would incorrectly select Green from the three pairs.
    expect(result.categoriesChosen.Color).toBe("Blue");
  });

  it("errors when maskerSoundFolder yields no talkers", async () => {
    loadVocoderPhraseSoundFilesMock.mockResolvedValue({
      target: { "1_1": { Talker1: targetTalker() } },
      maskerList: { "1_1": {} },
    });
    const vocoder: any = await import("../components/vocoderPhrase");
    await vocoder.initVocoderPhraseSoundFiles([
      {
        block_condition: "1_1",
        targetSoundFolder: "target",
        maskerSoundFolder: "masker",
      },
    ]);
    await expect(
      vocoder.getVocoderPhraseTrialData(TARGET_PHRASE, MASKER_PHRASE, "1_1"),
    ).rejects.toThrow(/No vocoder masker sounds for condition "1_1"/);
  });

  it("errors clearly when a target talker lacks a phrase word", async () => {
    loadVocoderPhraseSoundFilesMock.mockResolvedValue({
      target: {
        "1_1": { Talker1: targetTalker({ words: { Ready: undefined } }) },
      },
      maskerList: { "1_1": { TalkerM: maskerTalker() } },
    });
    const vocoder: any = await import("../components/vocoderPhrase");
    await vocoder.initVocoderPhraseSoundFiles([
      {
        block_condition: "1_1",
        targetSoundFolder: "target",
        maskerSoundFolder: "masker",
      },
    ]);
    unhandledRejections.length = 0;
    let assertionError: unknown;
    try {
      await expect(
        vocoder.getVocoderPhraseTrialData(TARGET_PHRASE, MASKER_PHRASE, "1_1"),
      ).rejects.toThrow(/vocoder/i);
    } catch (e) {
      assertionError = e;
    }
    await new Promise((r) => setTimeout(r, 10));
    expect(unhandledRejections).toEqual([]);
    if (assertionError) throw assertionError;
  });

  it("errors when no masker talker differs from the target talker", async () => {
    loadVocoderPhraseSoundFilesMock.mockResolvedValue({
      target: { "1_1": { TalkerSame: targetTalker() } },
      maskerList: { "1_1": { TalkerSame: maskerTalker() } },
    });
    const vocoder: any = await import("../components/vocoderPhrase");
    await vocoder.initVocoderPhraseSoundFiles([
      {
        block_condition: "1_1",
        targetSoundFolder: "target",
        maskerSoundFolder: "masker",
      },
    ]);
    await expect(
      vocoder.getVocoderPhraseTrialData(TARGET_PHRASE, MASKER_PHRASE, "1_1"),
    ).rejects.toThrow(/no different masker talker/i);
  });

  it("errors when the masker category has no different word", async () => {
    loadVocoderPhraseSoundFilesMock.mockResolvedValue({
      target: {
        "1_1": {
          TalkerT: targetTalker({
            categories: { Color: categoryFolder("Blue") },
          }),
        },
      },
      maskerList: {
        "1_1": {
          TalkerM: maskerTalker({
            categories: { Color: categoryFolder("Blue") },
          }),
        },
      },
    });
    const vocoder: any = await import("../components/vocoderPhrase");
    await vocoder.initVocoderPhraseSoundFiles([
      {
        block_condition: "1_1",
        targetSoundFolder: "target",
        maskerSoundFolder: "masker",
      },
    ]);
    await expect(
      vocoder.getVocoderPhraseTrialData(TARGET_PHRASE, MASKER_PHRASE, "1_1"),
    ).rejects.toThrow(/no vocoder word pair.*#Color.*different/i);
  });

  it("errors when targetSoundChannels is out of range", async () => {
    loadVocoderPhraseSoundFilesMock.mockResolvedValue({
      target: { "1_1": { TalkerT: targetTalker() } },
      maskerList: { "1_1": { TalkerM: maskerTalker() } },
    });
    const vocoder: any = await import("../components/vocoderPhrase");
    await vocoder.initVocoderPhraseSoundFiles([
      {
        block_condition: "1_1",
        targetSoundFolder: "target",
        maskerSoundFolder: "masker",
      },
    ]);
    await expect(
      vocoder.getVocoderPhraseTrialData(
        TARGET_PHRASE,
        MASKER_PHRASE,
        "1_1",
        10,
        40,
        0,
        10,
        17,
      ),
    ).rejects.toThrow(/targetSoundChannels/i);
  });

  it("errors when an explicit target word is the masker category's only word", async () => {
    loadVocoderPhraseSoundFilesMock.mockResolvedValue({
      target: { "1_1": { TalkerT: targetTalker() } },
      maskerList: {
        "1_1": {
          TalkerM: maskerTalker({
            categories: { CallSign: categoryFolder("Baron") },
          }),
        },
      },
    });
    const vocoder: any = await import("../components/vocoderPhrase");
    await vocoder.initVocoderPhraseSoundFiles([
      {
        block_condition: "1_1",
        targetSoundFolder: "target",
        maskerSoundFolder: "masker",
      },
    ]);
    await expect(
      vocoder.getVocoderPhraseTrialData(
        ["Baron", "#Color"],
        ["#CallSign", "#Color"],
        "1_1",
      ),
    ).rejects.toThrow(/CallSign.*different|different.*CallSign/i);
  });

  it("errors clearly when a masker talker lacks a phrase category", async () => {
    loadVocoderPhraseSoundFilesMock.mockResolvedValue({
      target: { "1_1": { TalkerT: targetTalker() } },
      maskerList: {
        "1_1": {
          TalkerM: maskerTalker({ categories: { CallSign: undefined } }),
        },
      },
    });
    const vocoder: any = await import("../components/vocoderPhrase");
    await vocoder.initVocoderPhraseSoundFiles([
      {
        block_condition: "1_1",
        targetSoundFolder: "target",
        maskerSoundFolder: "masker",
      },
    ]);
    let error: any;
    try {
      await vocoder.getVocoderPhraseTrialData(
        TARGET_PHRASE,
        MASKER_PHRASE,
        "1_1",
      );
    } catch (e) {
      error = e;
    }
    expect(error?.message).toMatch(/vocoder/i);
    expect(error?.message).not.toContain("undefined");
  });
});

describe("vocoderPhrase folder checks — disabled conditions", () => {
  it("does not flag a disabled vocoderPhrase condition missing folders", () => {
    const csv = `_about,vocoder disabled,
block,,1,1
conditionName,,A,B
conditionEnabledBool,,TRUE,FALSE
targetKind,,letter,vocoderPhrase
targetTask,,identify,identify
thresholdParameter,,spacingDeg,targetSoundDBSPL`;
    // The compiler pipeline drops disabled columns before validateExperimentTable
    // (preprocess/main.ts filterDisabledConditionsFromParsed), so a disabled
    // condition must not be validated as if it would run.
    const parsed = Papa.parse(csv, { skipEmptyLines: true });
    const filtered = filterDisabledConditionsFromParsed(
      parsed.data as string[][],
    ).data;
    const alerts = validateExperimentTable(parseRows(filtered));
    expect(alerts.filter((a) => /SoundFolder/i.test(a.name))).toEqual([]);
  });
});
