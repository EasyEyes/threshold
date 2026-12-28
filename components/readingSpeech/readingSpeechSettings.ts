import type { ParamReader } from "../../parameters/paramReader";
import { readi18nPhrases } from "../readPhrases";

export interface ReadingSpeechSettings {
  condition: string;
  language: string;
  provider: "gemini-batch" | "elevenlabs-batch";
  speechLanguage: string;
  instruction: string;
  notice: string;
  unavailable: string;
}

interface ReadingContext {
  condition: string;
  targetKind: string;
  targetTask: string;
  simulated: boolean;
  hasCustomInstruction: () => boolean;
  hasPageQuestion: (bc: string) => boolean;
  pages: number;
  language: string;
}

// Use the condition already selected by Reading, never a block-wide "any"
// or an experiment name. A spreadsheet without the opt-in remains silent.
export function readReadingSpeechSettings(
  reader: ParamReader,
  {
    condition,
    targetKind,
    targetTask,
    simulated,
    pages,
    language,
    hasPageQuestion,
    hasCustomInstruction,
  }: ReadingContext,
): ReadingSpeechSettings | undefined {
  if (
    targetKind !== "reading" ||
    targetTask !== "identify" ||
    simulated ||
    pages <= 0 ||
    !reader.has("readingSpeechBool")
  )
    return;

  try {
    if (
      reader.read("readingSpeechBool", condition) !== true ||
      hasPageQuestion(condition)
    )
      return;
    const selected = reader.readString("readingSTTProvider", condition);
    if (selected !== "geminiTranscribe" && selected !== "elevenLabs")
      throw new Error("Invalid readingSTTProvider");
    const google = selected === "geminiTranscribe";
    const tag = reader
      .readString("fontLanguage", condition)
      .trim()
      .replace(/_/g, "-");
    const locale = new Intl.Locale(tag);
    const region = locale.region ?? locale.maximize().region;
    const speechLanguage = google
      ? [locale.language, locale.script, region].filter(Boolean).join("-")
      : locale.language;
    const phrase = (name: string): string => {
      const text = readi18nPhrases(name, language);
      if (!text?.trim()) throw new Error("Missing " + name);
      return text;
    };
    let instruction = "";
    if (!hasCustomInstruction()) {
      instruction = phrase("T_readingSpeechInstruction").replace(
        "[[N11]]",
        String(pages),
      );
      if (reader.readNumber("readingNumberOfQuestions", condition) > 0)
        instruction += "\n\n" + phrase("T_readingSpeechQuestionsInstruction");
    }
    const notice = phrase("T_readingSpeechRecordingNotice");
    if (!notice.includes("[[XXX]]"))
      throw new Error("Missing provider in recording notice");
    return {
      condition,
      language,
      speechLanguage,
      provider: google ? "gemini-batch" : "elevenlabs-batch",
      instruction,
      notice: notice.replace(
        "[[XXX]]",
        google ? "Google Cloud (Gemini Transcribe 1)" : "ElevenLabs",
      ),
      unavailable: phrase("T_readingSpeechMicrophoneUnavailable"),
    };
  } catch (error) {
    // Missing configuration or disclosure must not open the mic or stop Reading.
    console.warn("Reading speech unavailable", condition, error);
    return;
  }
}
