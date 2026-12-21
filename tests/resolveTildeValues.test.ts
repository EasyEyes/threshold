/**
 * @jest-environment node
 */
import { ExperimentTable } from "../preprocess/experimentTable";
import {
  resolveLanguageValues,
  resolveNamedValues,
  resolveTildeValues,
  syncResolvedRows,
} from "../preprocess/resolveTildeValues";
import {
  getFolderNames,
  getFontNameListBySource,
  getFormNames,
} from "../preprocess/utils";
import { validateExperimentTable } from "../preprocess/validateExperimentTable";
import type { PhraseTable } from "../preprocess/parsePhraseFile";
import { loadGlossaryForTests } from "./helpers/glossary";
import { alertValue } from "../preprocess/alertHtml";

beforeAll(async () => {
  await loadGlossaryForTests();
});

function makeTable(rows: string[][]): ExperimentTable {
  return new ExperimentTable(rows as readonly (readonly string[])[]);
}

function makePhraseTable(
  symbols: Record<string, Record<string, string>>,
): PhraseTable {
  const pt: PhraseTable = new Map();
  for (const [sym, langs] of Object.entries(symbols)) {
    const langMap = new Map<string, string>();
    for (const [lang, val] of Object.entries(langs)) {
      langMap.set(lang, val);
    }
    pt.set(sym.toLowerCase(), langMap);
  }
  return pt;
}

describe("resolveTildeValues — pass-through", () => {
  it("returns cells unchanged when no tilde values are present", () => {
    const table = makeTable([
      ["_about", "test"],
      ["block", "", "1"],
      ["conditionName", "", "A"],
    ]);
    const { resolved, errors } = resolveTildeValues(table, undefined, "en");
    expect(errors).toHaveLength(0);
    expect(resolved.colB("_about")).toBe("test");
    expect(resolved.conditionValue("block", 0)).toBe("1");
    expect(resolved.conditionValue("conditionName", 0)).toBe("A");
  });

  it("is a no-op when phraseTable is undefined and no tilde values exist", () => {
    const table = makeTable([["_about", "hello"]]);
    const { resolved, errors } = resolveTildeValues(table, undefined, "en");
    expect(errors).toHaveLength(0);
    expect(resolved.colB("_about")).toBe("hello");
  });
});

describe("resolveTildeValues — fatal: tilde used without phrase table", () => {
  it("emits a fatal error when a tilde colB cell is found but phraseTable is undefined", () => {
    const table = makeTable([["_about", "~greeting"]]);
    const { errors } = resolveTildeValues(table, undefined, "en");
    expect(errors).toHaveLength(1);
    expect(errors[0].kind).toBe("error");
    expect(errors[0].parameters).toContain("_languagePhrasesSpreadsheet");
  });

  it("emits a fatal error for a tilde condition value when phraseTable is undefined", () => {
    const table = makeTable([["conditionName", "", "~exit"]]);
    const { errors } = resolveTildeValues(table, undefined, "en");
    expect(errors).toHaveLength(1);
    expect(errors[0].kind).toBe("error");
  });

  it("emits one error per tilde cell when phraseTable is undefined", () => {
    const table = makeTable([
      ["_about", "~greeting"],
      ["conditionName", "", "~exit"],
    ]);
    const { errors } = resolveTildeValues(table, undefined, "en");
    expect(errors).toHaveLength(2);
  });
});

describe("resolveTildeValues — successful resolution", () => {
  it("replaces a tilde colB value with the translated string", () => {
    const pt = makePhraseTable({ "~greeting": { en: "Hello" } });
    const table = makeTable([["_about", "~greeting"]]);
    const { resolved, errors } = resolveTildeValues(table, pt, "en");
    expect(errors).toHaveLength(0);
    expect(resolved.colB("_about")).toBe("Hello");
  });

  it("makes the resolved font available to legacy font consumers", () => {
    const phraseTable = makePhraseTable({
      "~languageFont": { en: "FiraSans.ttf" },
    });
    const parsedData = [
      ["font", "", "~languageFont"],
      ["fontSource", "", "file"],
    ];
    const { resolved } = resolveTildeValues(
      makeTable(parsedData),
      phraseTable,
      "en",
    );

    const fontList = getFontNameListBySource(
      { data: syncResolvedRows(parsedData, resolved) },
      "file",
    ).fontList;

    expect(fontList).toEqual(["FiraSans.ttf"]);
  });

  it("makes every resolved resource available to legacy parsed-row consumers", () => {
    const parsedData = [
      ["_consentForm", "ⓃConsentForm"],
      ["_debriefForm", "ⓃDebriefForm"],
      ["soundBackground", "", "ⓃBackground"],
    ];
    const named = makePhraseTable({
      "ⓃConsentForm": { Paid: "Consent.pdf" },
      "ⓃDebriefForm": { Paid: "ⓁDebriefForm" },
      "ⓃBackground": { Paid: "Ambience.wav" },
    });
    const language = makePhraseTable({
      "ⓁDebriefForm": { en: "Debrief.pdf" },
    });
    const first = resolveNamedValues(
      makeTable(parsedData),
      named,
      "Paid",
      false,
    );
    const second = resolveLanguageValues(first.resolved, language, "en", false);
    const legacyParsed = {
      data: syncResolvedRows(parsedData, second.resolved),
    };

    expect(getFormNames(legacyParsed)).toEqual({
      consentForm: "Consent.pdf",
      debriefForm: "Debrief.pdf",
    });
    expect(getFolderNames(legacyParsed).soundBackgroundFolder).toEqual([
      "Ambience",
    ]);
  });

  it("replaces a tilde condition value with the translated string", () => {
    const pt = makePhraseTable({ "~greeting": { en: "Hello" } });
    const table = makeTable([["conditionName", "", "~greeting", "plain"]]);
    const { resolved, errors } = resolveTildeValues(table, pt, "en");
    expect(errors).toHaveLength(0);
    expect(resolved.conditionValue("conditionName", 0)).toBe("Hello");
    expect(resolved.conditionValue("conditionName", 1)).toBe("plain");
  });

  it("leaves non-tilde values in the same row untouched", () => {
    const pt = makePhraseTable({ "~greeting": { en: "Hello" } });
    const table = makeTable([["conditionName", "", "~greeting", "plain"]]);
    const { resolved } = resolveTildeValues(table, pt, "en");
    expect(resolved.conditionValue("conditionName", 1)).toBe("plain");
  });
});

describe("resolveTildeValues — case-insensitive matching", () => {
  it("matches ~GREETING to a ~greeting key in the phrase table", () => {
    const pt = makePhraseTable({ "~greeting": { en: "Hello" } });
    const table = makeTable([["_about", "~GREETING"]]);
    const { resolved, errors } = resolveTildeValues(table, pt, "en");
    expect(errors).toHaveLength(0);
    expect(resolved.colB("_about")).toBe("Hello");
  });

  it("matches mixed-case tilde values", () => {
    const pt = makePhraseTable({ "~yes": { en: "Yes" } });
    const table = makeTable([["conditionName", "", "~Yes", "~YES"]]);
    const { resolved, errors } = resolveTildeValues(table, pt, "en");
    expect(errors).toHaveLength(0);
    expect(resolved.conditionValue("conditionName", 0)).toBe("Yes");
    expect(resolved.conditionValue("conditionName", 1)).toBe("Yes");
  });
});

describe("resolveTildeValues — fatal: symbol not found", () => {
  it("emits a fatal error when the symbol is not in the phrase table", () => {
    const pt = makePhraseTable({ "~greeting": { en: "Hello" } });
    const table = makeTable([["_about", "~unknown"]]);
    const { errors } = resolveTildeValues(table, pt, "en");
    expect(errors).toHaveLength(1);
    expect(errors[0].kind).toBe("error");
  });

  it("leaves the original tilde value in place on symbol-not-found", () => {
    const pt = makePhraseTable({ "~greeting": { en: "Hello" } });
    const table = makeTable([["_about", "~unknown"]]);
    const { resolved } = resolveTildeValues(table, pt, "en");
    expect(resolved.colB("_about")).toBe("~unknown");
  });
});

describe("resolveTildeValues — fatal: language code not in table", () => {
  it("emits a fatal error when the language code has no column", () => {
    const pt = makePhraseTable({ "~greeting": { en: "Hello" } });
    const table = makeTable([["_about", "~greeting"]]);
    const { errors } = resolveTildeValues(table, pt, "fr");
    expect(errors).toHaveLength(1);
    expect(errors[0].kind).toBe("error");
  });

  it("leaves the original tilde value in place on language-not-found", () => {
    const pt = makePhraseTable({ "~greeting": { en: "Hello" } });
    const table = makeTable([["_about", "~greeting"]]);
    const { resolved } = resolveTildeValues(table, pt, "fr");
    expect(resolved.colB("_about")).toBe("~greeting");
  });
});

describe("resolveTildeValues — blank translation", () => {
  it("explains an invalid resolved multicategorical phrase value", () => {
    const pt = makePhraseTable({
      "~EnglishIsWrongLanguage": { en: "wrongLanguageTypo" },
    });
    const original = makeTable([
      ["fontTolerateFaults", "", "missingCharacters, ~EnglishIsWrongLanguage"],
    ]);
    const { resolved } = resolveTildeValues(original, pt, "en");

    const error = validateExperimentTable(resolved, original).find(
      (candidate) =>
        candidate.name === "Parameter contains values of the wrong type" &&
        candidate.parameters.includes("fontTolerateFaults"),
    );

    expect(error?.hint).toContain(
      `${alertValue(
        "missingCharacters, wrongLanguageTypo",
      )} (resolved from ${alertValue(
        "missingCharacters, ~EnglishIsWrongLanguage",
      )}) [column C]`,
    );
  });

  it("uses wrongLanguage only for English when other translations are intentionally blank", () => {
    const pt = makePhraseTable({
      "~EnglishIsWrongLanguage": {
        en: "wrongLanguage",
        ar: "",
        ur: "",
        fa: "",
      },
    });
    const table = makeTable([
      ["fontTolerateFaults", "", "~EnglishIsWrongLanguage"],
    ]);

    for (const languageCode of ["en", "ar", "ur", "fa"]) {
      const { resolved, errors } = resolveTildeValues(table, pt, languageCode);
      expect(errors).toHaveLength(0);
      expect(resolved.conditionValue("fontTolerateFaults", 0)).toBe(
        languageCode === "en" ? "wrongLanguage" : "",
      );
    }
  });

  it("still replaces the cell with the empty string on blank resolution", () => {
    const pt = makePhraseTable({ "~greeting": { en: "" } });
    const table = makeTable([["_about", "~greeting"]]);
    const { resolved } = resolveTildeValues(table, pt, "en");
    expect(resolved.colB("_about")).toBe("");
  });

  it("removes a blank phrase item from a multicategorical value", () => {
    const pt = makePhraseTable({
      "~EnglishIsWrongLanguage": { en: "wrongLanguage", ur: "" },
    });
    const table = makeTable([
      ["fontTolerateFaults", "", "missingCharacters, ~EnglishIsWrongLanguage,"],
    ]);

    const english = resolveTildeValues(table, pt, "en");
    expect(english.errors).toHaveLength(0);
    expect(english.resolved.conditionValue("fontTolerateFaults", 0)).toBe(
      "missingCharacters, wrongLanguage",
    );
    expect(
      validateExperimentTable(english.resolved).some(
        (error) =>
          error.name === "Parameter contains values of the wrong type" &&
          error.parameters.includes("fontTolerateFaults"),
      ),
    ).toBe(false);

    const urdu = resolveTildeValues(table, pt, "ur");
    expect(urdu.errors).toHaveLength(0);
    expect(urdu.resolved.conditionValue("fontTolerateFaults", 0)).toBe(
      "missingCharacters",
    );
    expect(
      validateExperimentTable(urdu.resolved).some(
        (error) =>
          error.name === "Parameter contains values of the wrong type" &&
          error.parameters.includes("fontTolerateFaults"),
      ),
    ).toBe(false);
  });
});

describe("two-pass phrase resolution", () => {
  it("does not emit symbolic replacement errors when the named phrase file is missing", () => {
    const table = makeTable([
      ["_phrasesSpreadsheet", "MissingNames.phrases.xlsx"],
      ["_phrasesColumnName", "formal"],
      ["_about", "ⓃAbout"],
      ["instructionForStudy", "", "ⓃInstruction"],
    ]);

    const result = resolveNamedValues(table, undefined, "formal", true);

    expect(result.errors).toHaveLength(0);
    expect(result.resolved.colB("_about")).toBe("ⓃAbout");
    expect(result.resolved.conditionValue("instructionForStudy", 0)).toBe(
      "ⓃInstruction",
    );
  });

  it("does not emit symbolic replacement errors when the language phrase file is missing", () => {
    const table = makeTable([
      ["_languagePhrasesSpreadsheet", "Compare3LanguagesL.phrases.xlsx"],
      ["_about", "ⓁAbout"],
      ["instructionForStudy", "", "ⓁInstruction"],
    ]);

    const result = resolveLanguageValues(table, undefined, "en", true);

    expect(result.errors).toHaveLength(0);
    expect(result.resolved.colB("_about")).toBe("ⓁAbout");
    expect(result.resolved.conditionValue("instructionForStudy", 0)).toBe(
      "ⓁInstruction",
    );
  });

  it("resolves Ⓝ before Ⓛ", () => {
    const table = makeTable([["_about", "ⓃGreeting"]]);
    const named = makePhraseTable({ "ⓃGreeting": { formal: "ⓁGreeting" } });
    const language = makePhraseTable({ "ⓁGreeting": { fr: "Bonjour" } });
    const first = resolveTildeValues(
      table,
      named,
      "formal",
      "Ⓝ",
      "_phrasesColumnName",
    );
    const second = resolveTildeValues(first.resolved, language, "fr", "Ⓛ");
    expect([...first.errors, ...second.errors]).toHaveLength(0);
    expect(second.resolved.colB("_about")).toBe("Bonjour");
  });

  it("resolves Ⓛ inside a longer Ⓝ phrase", () => {
    const table = makeTable([["_about", "ⓃMessage"]]);
    const named = makePhraseTable({
      "ⓃMessage": { formal: "Welcome: ⓁGreeting!" },
    });
    const language = makePhraseTable({ "ⓁGreeting": { fr: "Bonjour" } });
    const first = resolveTildeValues(table, named, "formal", "Ⓝ");
    const second = resolveTildeValues(first.resolved, language, "fr", "Ⓛ");
    expect(second.errors).toHaveLength(0);
    expect(second.resolved.colB("_about")).toBe("Welcome: Bonjour!");
  });

  it("keeps a question mark that belongs to a symbolic name", () => {
    const table = makeTable([
      ["questionAndAnswer02", "", "ⓁRTST_AreYouAnArtist?"],
    ]);
    const language = makePhraseTable({
      "ⓁRTST_AreYouAnArtist?": { en: "RTST||Are you an artist?|Yes|No" },
    });
    const result = resolveTildeValues(table, language, "en", "Ⓛ");
    expect(result.errors).toHaveLength(0);
    expect(result.resolved.conditionValue("questionAndAnswer02", 0)).toBe(
      "RTST||Are you an artist?|Yes|No",
    );
  });
});
