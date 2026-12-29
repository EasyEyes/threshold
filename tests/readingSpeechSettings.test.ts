import type { ParamReader } from "../parameters/paramReader";
import { readi18nPhrases } from "../components/readPhrases";
import { readReadingSpeechSettings } from "../components/readingSpeech/readingSpeechSettings";

jest.mock("../components/readPhrases", () => ({ readi18nPhrases: jest.fn() }));

// Reading uses the overload that returns one translation, not the language map.
const mockPhrase =
  jest.mocked<(name: string, language: string) => string>(readi18nPhrases);

const block = {
  targetKind: "reading",
  targetTask: "identify",
  hasCustomInstruction: () => false,
  hasPageQuestion: () => false,
  condition: "3_1",
  simulated: false,
  language: "de",
  pages: 4,
};

function setup(overrides: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    readingSpeechBool: true,
    fontLanguage: "fa",
    readingSTTProvider: "geminiTranscribe",
    readingNumberOfQuestions: 0,
    ...overrides,
  };
  const read = jest.fn((name: string, bc: string) => {
    if (bc !== block.condition || !(name in values))
      throw Error("Unexpected read");
    return values[name];
  });
  const reader = {
    read,
    readString: read,
    readNumber: read,
    has: (name: string) => name in values,
  } as unknown as ParamReader;
  mockPhrase.mockImplementation(
    (name, language) => language + ":" + name + " [[N11]]",
  );
  return { reader, read, values };
}
afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test.each([
  { targetKind: "rsvpReading" },
  { targetKind: "image" },
  { targetTask: "questionAndAnswer" },
  { targetTask: "questionAnswer" },
  { targetTask: "" },
  { targetTask: "identifyAndRate" },
  { simulated: true },
  { pages: 0 },
])("no speech for %o even with opt-in", (change) => {
  const { reader, read } = setup();
  expect(
    readReadingSpeechSettings(reader, { ...block, ...change }),
  ).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
});
test("missing and false opt-ins require no provider or UI phrases", () => {
  const { reader, read, values } = setup({ readingSpeechBool: false });
  expect(readReadingSpeechSettings(reader, block)).toBeUndefined();
  delete values.readingSpeechBool;
  expect(readReadingSpeechSettings(reader, block)).toBeUndefined();
  expect(read.mock.calls).toEqual([["readingSpeechBool", block.condition]]);
  expect(readi18nPhrases).not.toHaveBeenCalled();
});
test.each([
  ["geminiTranscribe", "fa", "fa-IR"],
  ["geminiTranscribe", "pt_PT", "pt-PT"],
  ["geminiTranscribe", "zh-Hant-TW", "zh-Hant-TW"],
  ["elevenLabs", "fa-IR", "fa"],
  ["elevenLabs", "de", "de"],
])(
  "text language %s %s and instructions are independent",
  (readingSTTProvider, fontLanguage, speechLanguage) => {
    const { reader, read } = setup({
      readingSTTProvider,
      fontLanguage,
      readingNumberOfQuestions: 2,
    });
    const settings = readReadingSpeechSettings(reader, block);
    expect(settings).toMatchObject({
      condition: "3_1",
      language: "de",
      speechLanguage,
    });
    expect(settings?.instruction).toContain("de:T_readingSpeechInstruction 4");
    expect(settings?.instruction).toContain(
      "de:T_readingSpeechQuestionsInstruction",
    );
    expect(readi18nPhrases).not.toHaveBeenCalledWith(
      "T_readingSpeechRecordingNotice",
      block.language,
    );
    expect(settings?.instruction).not.toMatch(/Gemini|ElevenLabs/i);
    expect(read.mock.calls.every(([, bc]) => bc === block.condition)).toBe(
      true,
    );
  },
);
test("unknown provider, invalid language or missing task instructions cannot open the mic", () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  for (const override of [
    { readingSTTProvider: "other" },
    { fontLanguage: "bad code" },
  ]) {
    const { reader } = setup(override);
    expect(readReadingSpeechSettings(reader, block)).toBeUndefined();
  }
  const { reader } = setup();
  mockPhrase.mockReturnValue("");
  expect(readReadingSpeechSettings(reader, block)).toBeUndefined();
});
test("page questions prevent capture even in a mislabeled reading row", () => {
  const { reader } = setup();
  expect(
    readReadingSpeechSettings(reader, {
      ...block,
      hasPageQuestion: () => true,
    }),
  ).toBeUndefined();
  expect(readi18nPhrases).not.toHaveBeenCalled();
});
test("custom block instructions (including #NONE) do not require default copy", () => {
  const { reader } = setup({ readingNumberOfQuestions: 2 });
  const settings = readReadingSpeechSettings(reader, {
    ...block,
    hasCustomInstruction: () => true,
  });
  expect(settings?.instruction).toBe("");
  expect(settings?.provider).toBe("gemini-batch");
  expect(readi18nPhrases).not.toHaveBeenCalledWith(
    "T_readingSpeechInstruction",
    "de",
  );
});
