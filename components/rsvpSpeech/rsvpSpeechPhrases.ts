import { getPhrases } from "../../parameters/phrasesRegistry";

export const readRsvpSpeechPhrase = (key: string, language: string): string => {
  const phrase = getPhrases()[key];
  return phrase?.[language]?.trim() || phrase?.en?.trim() || "";
};

export const rsvpSpeechFinishInstructions = (
  language: string,
  finishPhrase: string | undefined,
  canFinishWithSpace: boolean,
): string => {
  const phrase = finishPhrase?.trim();
  const template = readRsvpSpeechPhrase(
    "T_rsvpSpeechFinishPhraseInstruction",
    language,
  );
  const placeholder = /\[\[xxx\]\]/i;
  const spoken =
    phrase && placeholder.test(template)
      ? template.replace(placeholder, () =>
          phrase.replace(
            /[^\p{L}\p{M}\p{N} ]/gu,
            (character) => `&#${character.codePointAt(0)};`,
          ),
        )
      : "";
  const keyboard = canFinishWithSpace
    ? readRsvpSpeechPhrase("T_rsvpSpeechSpaceFinishInstruction", language)
    : "";
  return [spoken, keyboard].filter(Boolean).join("\n\n");
};
