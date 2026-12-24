import type { PhrasesData } from "../preprocess/compilerDataTypes";

export function phrasesForCalibrator(
  phrases: PhrasesData["phrases"],
  version?: string,
): PhrasesData["phrases"] {
  if (version !== "0.8.881") return phrases;
  // The non-stepper bundle looks up these older names during init. Without
  // them its language selection falls back to en-US even for an en study.
  const aliases = {
    EE_languageNameNative: "EE_LanguageNativeName",
    EE_languageNameEnglish: "EE_LanguageEnglishName",
    EE_languageDirection: "EE_LanguageDirection",
    EE_phraseSource: "EE_LanguagePhraseSource",
    EE_languageUsesSpacesBool: "EE_LanguageUsesSpacesBool",
  };
  const compatible = { ...phrases };
  for (const [legacy, current] of Object.entries(aliases)) {
    if (phrases[current]) compatible[legacy] ??= phrases[current];
  }
  return compatible;
}
