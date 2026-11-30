import { tokenizeSpeechTranscript } from "../speech/textNormalization";
import { scoreRsvpSpeechResponse } from "./rsvpSpeechScoring";

export const RSVP_SPEECH_SILENCE_MS = 8_000;
export const RSVP_SPEECH_CONFIRMATION_MS = 800;
export const RSVP_SPEECH_FINISH_PHRASE = "don't know";

/** Recognize a bounded set of spelling variants, never fuzzy-match targets. */
export const stripRsvpSpeechFinishPhrase = (
  text: string,
  languageCode: string,
  phrase = RSVP_SPEECH_FINISH_PHRASE,
): { text: string; finished: boolean } => {
  if (!phrase.trim()) return { text, finished: false };
  const tokens = tokenizeSpeechTranscript(text, languageCode).tokens;
  const keys = tokens.map((token) => token.normalized.replace(/'/g, ""));
  const phraseKeys = tokenizeSpeechTranscript(phrase, languageCode).tokens.map(
    (token) => token.normalized.replace(/'/g, ""),
  );
  const variants = [phraseKeys];
  if (
    languageCode.toLowerCase().split(/[-_]/)[0] === "en" &&
    phraseKeys.join(" ") === "dont know"
  ) {
    variants.push(["do", "not", "know"], ["dont", "no"], ["dunno"]);
  }
  let end = keys.length;
  const isEnglish = languageCode.toLowerCase().startsWith("en");
  while (end > 0) {
    const command = variants.find(
      (variant) =>
        variant.length > 0 &&
        variant.length <= end &&
        variant.every(
          (key, index) => keys[end - variant.length + index] === key,
        ),
    );
    if (!command) break;
    end -= command.length;
    if (isEnglish && end > 0 && keys[end - 1] === "i") end--;
  }
  if (end === keys.length) return { text, finished: false };
  return {
    text: tokens
      .slice(0, end)
      .map((token) => token.original)
      .join(" "),
    finished: true,
  };
};

export const hasAllRsvpSpeechTargets = (
  text: string,
  targetWords: readonly string[],
  languageCode: string,
  ignoreOrder: boolean,
): boolean =>
  scoreRsvpSpeechResponse({
    transcript: text,
    targetWords,
    languageCode,
    policy: {
      wordOrder: ignoreOrder ? "anyOrder" : "strict",
      repetition: "ignore",
      selfCorrection: "accept",
    },
  }).responseVector.every((correct) => correct === 1);
