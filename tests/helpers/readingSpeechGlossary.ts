import * as registry from "../../parameters/glossaryRegistry";
import * as copy from "../../components/readPhrases";
import { readMicrophonePreflightCopy } from "../../components/speech/ui/microphonePreflight";

// Pin the two speech entries independently of the local catalog's version.
export function mockReadingSpeechGlossary() {
  const glossary = registry.getGlossary();
  return jest.spyOn(registry, "getGlossary").mockReturnValue({
    ...glossary,
    readingSpeechBool: {
      ...glossary.responseSpokenBool,
      name: "readingSpeechBool",
      default: "FALSE",
    },
    readingSTTProvider: {
      ...glossary.fontLanguage,
      name: "readingSTTProvider",
      default: "geminiTranscribe",
      categories: ["geminiTranscribe", "elevenLabs"],
    },
  });
}

export function readingSpeechPhraseKeys() {
  const keys = new Set([
    "T_proceed",
    "T_readingSpeechMicrophoneUnavailable",
    "T_readingSpeechInstruction",
    "T_readingSpeechQuestionsInstruction",
  ]);
  const phrases: {
    readi18nPhrases(key: string, language: string): string;
  } = copy;
  const read = jest
    .spyOn(phrases, "readi18nPhrases")
    .mockImplementation((key) => {
      keys.add(key);
      return "text";
    });
  try {
    readMicrophonePreflightCopy("en");
  } finally {
    read.mockRestore();
  }
  return keys;
}
