import { tokenizeSpeechTranscript } from "../speech/textNormalization";
import { scoreRsvpSpeechResponse } from "./rsvpSpeechScoring";

export const RSVP_SPEECH_SILENCE_MS = 8_000;
export const RSVP_SPEECH_CONFIRMATION_MS = 800;
export const RSVP_SPEECH_FINISH_PHRASE = "don't know";

const APOSTROPHE_VARIANTS = /[\u2018\u2019\u02BC\u0060\u00B4]/g;
const ENGLISH_DONE_FORMS = ["i'm done", "im done", "i am done"];
const ENGLISH_DONT_KNOW_FORMS = ["don't know", "dont know", "do not know"];

const finishTokens = (
  transcript: ReturnType<typeof tokenizeSpeechTranscript>,
): string[] =>
  transcript.tokens.map((token) =>
    (transcript.profileId === "fa"
      ? token.comparisonKey
      : token.normalized
    ).replace(APOSTROPHE_VARIANTS, "'"),
  );

const englishVariants = (keys: string[]): string[][] => {
  const phrase = keys.join(" ");
  if (ENGLISH_DONE_FORMS.includes(phrase))
    return ENGLISH_DONE_FORMS.map((form) => form.split(" "));

  if (phrase === "don't know" || phrase === "dont know") {
    // Keep the established variants of the default, matching the optional subject first.
    const forms = [...ENGLISH_DONT_KNOW_FORMS, "don't no", "dont no", "dunno"];
    return [...forms.map((form) => `i ${form}`), ...forms].map((form) =>
      form.split(" "),
    );
  }
  if (ENGLISH_DONT_KNOW_FORMS.some((form) => phrase === `i ${form}`))
    return ENGLISH_DONT_KNOW_FORMS.map((form) => ["i", ...form.split(" ")]);

  return [keys];
};

/** Strip exact trailing commands, allowing only explicit spelling variants. */
export const stripRsvpSpeechFinishPhrase = (
  text: string,
  languageCode: string,
  phrase = RSVP_SPEECH_FINISH_PHRASE,
): { text: string; finished: boolean } => {
  if (!phrase.trim()) return { text, finished: false };
  const phraseTokens = tokenizeSpeechTranscript(phrase, languageCode);
  const phraseKeys = finishTokens(phraseTokens);
  if (!phraseKeys.length) return { text, finished: false };

  const transcript = tokenizeSpeechTranscript(text, languageCode);
  const keys = finishTokens(transcript);
  const variants =
    phraseTokens.profileId === "en"
      ? englishVariants(phraseKeys)
      : [phraseKeys];
  let end = keys.length;
  while (end > 0) {
    const command = variants.find(
      (variant) =>
        variant.length <= end &&
        variant.every(
          (key, index) => keys[end - variant.length + index] === key,
        ),
    );
    if (!command) break;
    end -= command.length;
  }
  if (end === keys.length) return { text, finished: false };
  return {
    text: transcript.tokens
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
