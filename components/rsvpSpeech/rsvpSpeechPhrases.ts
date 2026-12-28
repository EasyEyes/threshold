import { readSpeechPhrase as readRsvpSpeechPhrase } from "../speech/ui/speechPhrases";

export { readRsvpSpeechPhrase };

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
  const firstSentence = /^([^<\n]+?[.?!؟。！？])(?=\s|$)/u;
  const emphasizedTemplate = template.replace(firstSentence, (sentence) =>
    placeholder.test(sentence) || sentence.includes("**")
      ? sentence
      : `<strong>${sentence}</strong>`,
  );
  const spoken =
    phrase && placeholder.test(template)
      ? emphasizedTemplate.replace(placeholder, () => {
          const encoded = phrase.replace(
            /[^\p{L}\p{M}\p{N} ]/gu,
            (character) => `&#${character.codePointAt(0)};`,
          );
          return `<strong><bdi>${encoded}</bdi></strong>`;
        })
      : "";
  const keyboard = canFinishWithSpace
    ? readRsvpSpeechPhrase("T_rsvpSpeechSpaceFinishInstruction", language)
    : "";
  return [spoken, keyboard].filter(Boolean).join("\n\n");
};
