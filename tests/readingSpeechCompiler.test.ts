import { ExperimentTable } from "../preprocess/experimentTable";
import { validateExperimentTable } from "../preprocess/validateExperimentTable";
import { checkReadingSpeechPhrases } from "../preprocess/readingSpeech";
import { initPhrases } from "../parameters/phrasesRegistry";
import { loadGlossaryForTests } from "./helpers/glossary";
import {
  mockReadingSpeechGlossary,
  readingSpeechPhraseKeys,
} from "./helpers/readingSpeechGlossary";

type Cells = Record<string, string[]>;
function study(overrides: Cells = {}, chooseLanguage = false) {
  const count = overrides.block?.length ?? 1;
  const rows: Cells = {
    block: Array(count).fill("1"),
    conditionName: Array.from({ length: count }, (_, i) => "C" + i),
    fontLanguage: Array(count).fill("fa"),
    readingCorpus: Array(count).fill("words.txt"),
    readingNumberOfQuestions: Array(count).fill("0"),
    readingSpeechBool: Array(count).fill("TRUE"),
    targetKind: Array(count).fill("reading"),
    targetTask: Array(count).fill("identify"),
    thresholdParameter: Array(count).fill("targetDurationSec"),
    ...overrides,
  };
  return new ExperimentTable([
    ["_about", "Reading speech"],
    ["_language", "en"],
    ["_languageSelectionByParticipantBool", chooseLanguage ? "TRUE" : "FALSE"],
    ...Object.keys(rows)
      .sort((a, b) => a.localeCompare(b))
      .map((name) => [name, "", ...rows[name]]),
  ]);
}

beforeAll(async () => {
  await loadGlossaryForTests();
  mockReadingSpeechGlossary();
});
afterAll(() => {
  jest.restoreAllMocks();
});

test.each(["", "elevenLabs", "geminiTranscribe"])(
  "allows a supported or default provider: %s",
  (provider) => {
    expect(
      validateExperimentTable(study({ readingSTTProvider: [provider] })),
    ).toEqual([]);
  },
);

test.each([
  ["targetKind", "rsvpReading"],
  ["targetTask", "detect"],
  ["questionAnswer01", "beauty|Beautiful?|1|Yes|2|No"],
  ["questionAndAnswer01", "familiar|Familiar?|Yes|No|Unsure"],
  ["readingSTTProvider", "other"],
  ["readingSTTProvider", "geminiTranscribe,elevenLabs"],
  ["fontLanguage", ""],
  ["fontLanguage", "none"],
  ["fontLanguage", "en,fa"],
])("blocks %s=%s at compilation", (name, value) => {
  const errors = validateExperimentTable(study({ [name]: [value] }));
  expect(
    errors.filter((e) => e.kind === "error" && e.parameters.includes(name)),
  ).toHaveLength(1);
});

test("the column hint excludes disabled and non-speech conditions", () => {
  const errors = validateExperimentTable(
    study({
      block: ["1", "2", "3", "4"],
      conditionEnabledBool: ["TRUE", "FALSE", "TRUE", "TRUE"],
      readingSpeechBool: ["FALSE", "TRUE", "TRUE", "TRUE"],
      fontLanguage: ["", "", "", "en"],
    }),
  );
  expect(
    errors.filter((e) => e.parameters.includes("readingSpeechBool")),
  ).toEqual([
    expect.objectContaining({
      kind: "error",
      hint: expect.stringMatching(/^Check column E\./),
    }),
  ]);
});

describe("required translations", () => {
  const keys = readingSpeechPhraseKeys();
  let phrases: Record<string, Record<string, string>>;
  beforeEach(() => {
    phrases = { EE_LanguageNativeName: { en: "English", fa: "فارسی" } };
    for (const key of keys) phrases[key] = { en: "Text", fa: "متن" };
    initPhrases({ version: "fixture", phrases });
  });

  test("requires exactly the instructions and eager microphone copy read by the UI", () => {
    const table = study({ readingNumberOfQuestions: ["2"] });
    expect(checkReadingSpeechPhrases(table, "fa")).toEqual([]);
    for (const key of keys) {
      phrases[key].fa = " ";
      expect(checkReadingSpeechPhrases(table, "fa")).toEqual([
        expect.objectContaining({
          kind: "error",
          message: expect.stringContaining(key),
        }),
      ]);
      phrases[key].fa = "متن";
    }
  });
  test("the UI language, not fontLanguage, selects required text", () => {
    delete phrases.T_readingSpeechInstruction.fa;
    delete phrases.T_readingSpeechQuestionsInstruction;
    expect(checkReadingSpeechPhrases(study(), "en")).toEqual([]);
    expect(
      checkReadingSpeechPhrases(study({}, true), "en")[0].message,
    ).toContain("fa");
  });
  test.each(["#NONE", "Read the passage aloud."])(
    "custom instructions %s replace only the block defaults",
    (text) => {
      const table = study({
        block: ["1", "1"],
        instructionForBlock: ["", text],
        readingNumberOfQuestions: ["3", "3"],
      });
      delete phrases.T_readingSpeechInstruction;
      delete phrases.T_readingSpeechQuestionsInstruction;
      expect(checkReadingSpeechPhrases(table, "en")).toEqual([]);
      delete phrases.T_readingSpeechMicrophoneUnavailable;
      expect(checkReadingSpeechPhrases(table, "en")[0].message).toContain(
        "T_readingSpeechMicrophoneUnavailable",
      );
    },
  );
  test("a custom instruction does not exempt another block", () => {
    delete phrases.T_readingSpeechInstruction;
    expect(
      checkReadingSpeechPhrases(
        study({
          block: ["1", "2"],
          instructionForBlock: ["#NONE", ""],
        }),
        "en",
      ),
    ).toHaveLength(1);
  });
  test("inactive speech requires no catalog entries", () => {
    initPhrases({ version: "empty", phrases: {} });
    for (const table of [
      study({ readingSpeechBool: ["FALSE"] }),
      study({ conditionEnabledBool: ["FALSE"] }),
      new ExperimentTable([
        ["block", "", "1"],
        ["targetKind", "", "reading"],
      ]),
    ])
      expect(checkReadingSpeechPhrases(table, "en")).toEqual([]);
  });
});
