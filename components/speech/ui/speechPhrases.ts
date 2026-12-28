import { getPhrases } from "../../../parameters/phrasesRegistry";

export const readSpeechPhrase = (key: string, language: string): string => {
  const phrase = getPhrases()[key];
  return phrase?.[language]?.trim() || phrase?.en?.trim() || "";
};
