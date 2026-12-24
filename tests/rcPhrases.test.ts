import { phrasesForCalibrator } from "../components/rcPhrases";

const catalog = Object.freeze({
  EE_LanguageNativeName: { en: "English", fa: "فارسی" },
  EE_LanguageEnglishName: { en: "English", fa: "Persian" },
  EE_LanguageDirection: { en: "LTR", fa: "RTL" },
  EE_LanguagePhraseSource: { en: "English source", fa: "Persian source" },
  EE_LanguageUsesSpacesBool: { en: "TRUE", fa: "TRUE" },
  T_proceed: { en: "Proceed" },
});

test("the non-stepper calibrator can choose a catalog language at startup", () => {
  const phrases = phrasesForCalibrator(catalog, "0.8.881");
  // The legacy language selector falls back to en-US if it cannot find en.
  const language = Object.keys(phrases.EE_languageNameNative).includes("en")
    ? "en"
    : "en-US";
  expect(phrases.T_proceed[language]).toBe("Proceed");
  expect(phrases.EE_languageNameNative.fa).toBe("فارسی");
  expect(phrases.EE_languageNameEnglish.fa).toBe("Persian");
  expect(phrases.EE_languageDirection.fa).toBe("RTL");
  expect(phrases.EE_phraseSource.fa).toBe("Persian source");
  expect(phrases.EE_languageUsesSpacesBool.fa).toBe("TRUE");
  expect(catalog).not.toHaveProperty("EE_languageNameNative");
});

test("other calibrators and already compatible catalogs retain their fields", () => {
  expect(phrasesForCalibrator(catalog, "0.9.174")).toBe(catalog);
  const legacy = { EE_languageNameNative: { fr: "Français" } };
  expect(phrasesForCalibrator(legacy, "0.8.881").EE_languageNameNative).toBe(
    legacy.EE_languageNameNative,
  );
});
