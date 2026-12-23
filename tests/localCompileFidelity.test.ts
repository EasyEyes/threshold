/**
 * Fidelity tests: the local compile used by `npm run examples` must surface
 * the same errors/warnings as the web compiler (easyeyes.app/compiler),
 * allowing only for resources being sourced from the local examples/
 * subfolders instead of the EasyEyesResources GitLab repo.
 *
 * RED: these resource-validation checks were previously skipped in node mode
 * (gated on space === "web"), so the "missing resource" tests failed against
 * the old code.
 *
 * @jest-environment node
 */
import JSZip from "jszip";
import { glossaryAuditFixture } from "./helpers/glossaryAudit";
import { localCompileTestOptions } from "./helpers/localCompile";
import { phraseAnalysisIndexFixture } from "./helpers/phraseAnalysis";

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { loadGlossaryForTests } from "./helpers/glossary";
import { loadPhrasesForTests } from "./helpers/phrases";
import { compileExperimentTableLocally } from "../examples/localCompile";

let tmpRoot: string;

// Valid minimal letter-condition rows (condition params), alphabetized.
const BASE_CONDITION_ROWS: Record<string, string> = {
  block: "1",
  calibrateDistanceBool: "FALSE",
  conditionName: "A",
  conditionTrials: "1",
  fontCharacterSet: "abc",
  targetDurationSec: "0.3",
  targetEccentricityXDeg: "-10",
  targetEccentricityYDeg: "0",
  targetKind: "letter",
  targetTask: "identify",
  thresholdParameter: "spacingDeg",
};

/**
 * Build a table CSV with correctly alphabetized rows: underscore params first
 * (among themselves), then condition params. `extra` adds/replaces rows.
 */
const makeTable = (extra: Record<string, string> = {}): string => {
  const merged: Record<string, string> = {
    _about: "fidelity test",
    ...BASE_CONDITION_ROWS,
    ...extra,
  };
  const names = Object.keys(merged).sort();
  return names
    .map((name) =>
      name.startsWith("_")
        ? `${name},${merged[name]},`
        : `${name},,${merged[name]}`,
    )
    .join("\n");
};

const writeTable = (name: string, csv: string | Buffer): string => {
  const p = path.join(tmpRoot, "tables", name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, csv);
  return p;
};

const writeResource = (rel: string, content: string | Buffer): void => {
  const p = path.join(tmpRoot, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
};

const makeSoundArchive = async (
  files: Record<string, string>,
): Promise<Buffer> => {
  const zip = new JSZip();
  for (const [name, contents] of Object.entries(files))
    zip.file(name, contents);
  return zip.generateAsync({ type: "nodebuffer" });
};

const compile = async (tablePath: string) =>
  compileExperimentTableLocally(
    tablePath,
    localCompileTestOptions({ resourcesRoot: tmpRoot }),
  );

const errorNames = (result: any): string[] =>
  result.blockingErrors.map((e: any) => e.name);

beforeAll(async () => {
  await loadGlossaryForTests();
  await loadPhrasesForTests();
});

beforeEach(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ee-local-compile-"));
});

afterEach(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe("GREEN: valid tables compile clean (preserve current behavior)", () => {
  it.each([
    { parseFailures: ["unparsed source"] },
    { glossarySites: undefined },
  ])("A7 blocks incomplete source analysis: %j", async (overrides) => {
    const result = await compileExperimentTableLocally(
      writeTable("incomplete-analysis.csv", makeTable()),
      localCompileTestOptions({
        resourcesRoot: tmpRoot,
        phraseAnalysisIndex: phraseAnalysisIndexFixture(overrides),
      }),
    );
    expect(errorNames(result)).toContain("Study glossary analysis unavailable");
    if (overrides.parseFailures)
      expect(errorNames(result)).toContain("Study phrase analysis unavailable");
    expect(result.fileStringList).toEqual([]);
  });

  it("fetches a matching glossary audit in Node through the real URL resolver", async () => {
    expect(typeof window).toBe("undefined");
    const audit = glossaryAuditFixture();
    const fetchSpy = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        if (
          String(input) !==
          "https://easyeyes.app/.netlify/functions/glossary-audit-compiler"
        )
          throw new Error(`Unexpected request: ${input}`);
        return new Response(JSON.stringify(audit));
      });
    try {
      const options = localCompileTestOptions({ resourcesRoot: tmpRoot });
      const result = await compileExperimentTableLocally(
        writeTable("node-audit.csv", makeTable()),
        { ...options, glossaryAudit: undefined },
      );
      expect(errorNames(result)).toEqual([]);
      expect(result.fileStringList.length).toBeGreaterThan(0);
      expect(fetchSpy).toHaveBeenCalledWith(
        "https://easyeyes.app/.netlify/functions/glossary-audit-compiler",
        expect.objectContaining({
          cache: "no-store",
          signal: expect.any(AbortSignal),
        }),
      );
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("minimal letter table with no resource requests → no blocking errors", async () => {
    const table = writeTable("valid.csv", makeTable());
    const result = await compile(table);
    expect(errorNames(result)).toEqual([]);
    expect(result.fileStringList.length).toBeGreaterThan(0);
  });

  it("loose soundBackground compiles, requests sounds/, and preserves the public value", async () => {
    writeResource("sounds/siren.wav", "audio bytes");
    const table = writeTable(
      "loose-background.csv",
      makeTable({ soundBackground: "siren.wav" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toEqual([]);
    expect(result.requestedResources.sounds).toEqual(["siren.wav"]);
    expect(result.requestedResources.folders).toEqual([]);
    const block = result.fileStringList.find(
      ([, name]) => name === "block_1.csv",
    )?.[0];
    expect(block).toContain("siren.wav");
    expect(block).not.toContain("siren.zip/siren.wav");
  });

  it("xlsx and csv of the same table compile identically", async () => {
    const { utils, write } = await import("xlsx");
    const csv = makeTable();
    const csvPath = writeTable("same.csv", csv);
    // Build an .xlsx whose first sheet holds the same rows.
    const rows = csv.split("\n").map((line) => line.split(","));
    const sheet = utils.aoa_to_sheet(rows);
    const book = utils.book_new();
    utils.book_append_sheet(book, sheet, "Sheet1");
    const xlsxPath = path.join(tmpRoot, "tables", "same.xlsx");
    fs.writeFileSync(
      xlsxPath,
      write(book, { type: "buffer", bookType: "xlsx" }),
    );
    const fromCsv = await compile(csvPath);
    const fromXlsx = await compile(xlsxPath);
    expect(errorNames(fromXlsx)).toEqual(errorNames(fromCsv));
    // Block CSVs embed !experimentFilename; normalize before comparing.
    const normalize = (files: string[][]) =>
      JSON.stringify(files).replaceAll("same.csv", "same.xlsx");
    expect(normalize(fromXlsx.fileStringList)).toEqual(
      normalize(fromCsv.fileStringList),
    );
  });

  it.each(["numbers", "ods"])(
    "a single-table .%s compiles identically to the csv",
    async (format) => {
      const csvPath = writeTable("minimal.csv", makeTable());
      const workbookPath = writeTable(
        `minimal.${format}`,
        fs.readFileSync(
          path.join(__dirname, `fixtures/spreadsheets/minimal.${format}`),
        ),
      );
      const fromCsv = await compile(csvPath);
      const fromWorkbook = await compile(workbookPath);
      expect(errorNames(fromCsv)).toEqual([]);
      expect(errorNames(fromWorkbook)).toEqual([]);
      expect(fromWorkbook.fileStringList.length).toBeGreaterThan(0);
      const normalize = (files: string[][]) =>
        JSON.stringify(files).replaceAll(`minimal.${format}`, "minimal.csv");
      expect(normalize(fromWorkbook.fileStringList)).toEqual(
        normalize(fromCsv.fileStringList),
      );
    },
  );

  it.each(["textedit", "libreoffice"])(
    "a one-table .rtf exported by %s compiles identically to the csv",
    async (editor) => {
      const csvPath = writeTable("minimal.csv", makeTable());
      const rtfPath = writeTable(
        "minimal.rtf",
        fs.readFileSync(
          path.join(
            __dirname,
            `fixtures/spreadsheets/rtf/${editor}/one-table.rtf`,
          ),
        ),
      );
      const fromCsv = await compile(csvPath);
      const fromRtf = await compile(rtfPath);
      expect(errorNames(fromCsv)).toEqual([]);
      expect(errorNames(fromRtf)).toEqual([]);
      expect(fromRtf.fileStringList.length).toBeGreaterThan(0);
      const normalize = (files: string[][]) =>
        JSON.stringify(files).replaceAll("minimal.rtf", "minimal.csv");
      expect(normalize(fromRtf.fileStringList)).toEqual(
        normalize(fromCsv.fileStringList),
      );
    },
  );

  it.each([
    "minimal-two-tables.numbers",
    "minimal-two-tables.xlsx",
    "minimal-two-tables.ods",
    "rtf/textedit/two-tables.rtf",
    "rtf/libreoffice/two-tables.rtf",
  ])("%s is a blocking error", async (fixturePath) => {
    const result = await compile(
      writeTable(
        `two-tables${path.extname(fixturePath)}`,
        fs.readFileSync(
          path.join(__dirname, "fixtures/spreadsheets", fixturePath),
        ),
      ),
    );
    expect(errorNames(result)).toEqual(["Spreadsheet has multiple tables"]);
    expect(result.fileStringList).toEqual([]);
  });

  it("table with file font present locally → no missing-font error", async () => {
    const fontBytes = fs.readFileSync(
      path.resolve(__dirname, "../examples/fonts/FiraSans.ttf"),
    );
    writeResource("fonts/FiraSans.ttf", fontBytes);
    const table = writeTable(
      "valid-font.csv",
      makeTable({ font: "FiraSans.ttf", fontSource: "file" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toEqual([]);
  }, 60000);

  it("language phrase resolves font before file-presence validation", async () => {
    const { utils, write } = await import("xlsx");
    const fontBytes = fs.readFileSync(
      path.resolve(__dirname, "../examples/fonts/FiraSans.ttf"),
    );
    writeResource("fonts/FiraSans.ttf", fontBytes);

    const phraseSheet = utils.aoa_to_sheet([
      ["~LanguageCode", "en", "ar"],
      ["~LanguageEnglishName", "English", "Arabic"],
      ["~LanguageNativeName", "English", "العربية"],
      ["~LanguageFont", "FiraSans.ttf", "ArabicFont.woff2"],
    ]);
    const phraseBook = utils.book_new();
    utils.book_append_sheet(phraseBook, phraseSheet, "Phrases");
    writeResource(
      "phrases/language-font.phrases.xlsx",
      write(phraseBook, { type: "buffer", bookType: "xlsx" }),
    );

    const table = writeTable(
      "symbolic-font.csv",
      makeTable({
        _language: "en",
        _languagePhrasesSpreadsheet: "language-font.phrases.xlsx",
        font: "~LanguageFont",
        fontSource: "file",
      }),
    );
    const result = await compile(table);

    expect(errorNames(result)).not.toContain("Font file not found");
  }, 60000);

  it("named and language phrases resolve forms before file-presence validation", async () => {
    const { utils, write } = await import("xlsx");
    writeResource("forms/Consent.pdf", "consent");
    writeResource("forms/Debrief.pdf", "debrief");

    const namedBook = utils.book_new();
    utils.book_append_sheet(
      namedBook,
      utils.aoa_to_sheet([
        ["", "Paid"],
        ["ⓃConsentForm", "Consent.pdf"],
        ["ⓃDebriefForm", "ⓁDebriefForm"],
      ]),
      "Phrases",
    );
    writeResource(
      "phrases/named-forms.phrases.xlsx",
      write(namedBook, { type: "buffer", bookType: "xlsx" }),
    );
    const languageBook = utils.book_new();
    utils.book_append_sheet(
      languageBook,
      utils.aoa_to_sheet([
        ["ⓁLanguageCode", "en"],
        ["ⓁDebriefForm", "Debrief.pdf"],
      ]),
      "Phrases",
    );
    writeResource(
      "phrases/language-forms.phrases.xlsx",
      write(languageBook, { type: "buffer", bookType: "xlsx" }),
    );

    const table = writeTable(
      "symbolic-forms.csv",
      makeTable({
        _consentForm: "ⓃConsentForm",
        _debriefForm: "ⓃDebriefForm",
        _language: "en",
        _languagePhrasesSpreadsheet: "language-forms.phrases.xlsx",
        _phrasesColumnName: "Paid",
        _phrasesSpreadsheet: "named-forms.phrases.xlsx",
      }),
    );
    const result = await compile(table);

    expect(errorNames(result)).not.toContain("Form file is missing");
    expect(result.requestedResources.forms).toEqual({
      consentForm: "Consent.pdf",
      debriefForm: "Debrief.pdf",
    });
  });
});

describe("RED: resource-presence checks must run locally (web parity)", () => {
  it("missing file-source font → Font file not found", async () => {
    const table = writeTable(
      "missing-font.csv",
      makeTable({ font: "NoSuchFont.woff2", fontSource: "file" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("Font file not found");
  });

  it("missing consent form → Form file is missing", async () => {
    const table = writeTable(
      "missing-form.csv",
      makeTable({ _consentForm: "NoSuchConsent.pdf" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("Form file is missing");
  });

  it("reading corpus present locally → no missing-text error", async () => {
    writeResource("texts/corpus.txt", "word ".repeat(500));
    const table = writeTable(
      "present-text.csv",
      makeTable({ readingCorpus: "corpus.txt" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).not.toContain("Text file is missing");
  });

  it("missing reading corpus text → Text file is missing", async () => {
    const table = writeTable(
      "missing-text.csv",
      makeTable({ readingCorpus: "NoSuchCorpus.txt" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("Text file is missing");
  });

  it("missing image → Image file not found", async () => {
    const table = writeTable(
      "missing-image.csv",
      makeTable({ showImage: "NoSuchImage.png" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("Image file not found");
  });

  it("missing code file → JavaScript code file is missing", async () => {
    const table = writeTable(
      "missing-code.csv",
      makeTable({ movieComputeJS: "NoSuchCode.js" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("JavaScript code file is missing");
  });

  it("legacy bare soundBackground ZIP alone is missing, with a migration hint", async () => {
    writeResource("folders/siren.zip", "legacy zip");
    const table = writeTable(
      "legacy-background.csv",
      makeTable({ soundBackground: "siren.wav" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("Sound file not found");
    expect(result.blockingErrors[0].hint).toContain("siren.zip/siren.wav");
    expect(result.fileStringList).toEqual([]);
  });

  it("bare soundBackground uses a present loose file without inspecting the same-stem ZIP", async () => {
    writeResource("sounds/siren.wav", "loose audio");
    writeResource("folders/siren.zip", "unrelated archive");
    const table = writeTable(
      "unambiguous-background.csv",
      makeTable({ soundBackground: "siren.wav" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toEqual([]);
    expect(result.requestedResources.sounds).toEqual(["siren.wav"]);
    expect(result.fileStringList.length).toBeGreaterThan(0);
  });

  it("explicit soundBackground archive requests folders/ without a loose sound", async () => {
    writeResource(
      "folders/cafe.zip",
      await makeSoundArchive({ "noise.wav": "audio bytes" }),
    );
    const table = writeTable(
      "archive-background.csv",
      makeTable({ soundBackground: "cafe/noise.wav" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toEqual([]);
    expect(result.requestedResources.sounds).toEqual([]);
    expect(result.requestedResources.folders).toEqual(["cafe.zip"]);
    expect(result.fileStringList[0][0]).toContain("cafe/noise.wav");
  });

  it("rejects an existing background archive that lacks the requested member", async () => {
    writeResource(
      "folders/cafe.zip",
      await makeSoundArchive({ "other.wav": "audio bytes" }),
    );
    const table = writeTable(
      "missing-background-member.csv",
      makeTable({ soundBackground: "cafe/noise.wav" }),
    );

    const result = await compile(table);

    expect(result.blockingErrors).not.toEqual([]);
    expect(result.blockingErrors[0]?.message).toContain("noise.wav");
    expect(result.fileStringList).toEqual([]);
  });

  it("rejects ambiguous background archive members during compilation", async () => {
    writeResource(
      "folders/cafe.zip",
      await makeSoundArchive({
        "one/noise.wav": "first",
        "two/noise.wav": "second",
      }),
    );
    const table = writeTable(
      "ambiguous-background-member.csv",
      makeTable({ soundBackground: "cafe/noise.wav" }),
    );

    const result = await compile(table);

    expect(
      result.blockingErrors.some((error) => /ambiguous/i.test(error.message)),
    ).toBe(true);
    expect(result.fileStringList).toEqual([]);
  });

  it("rejects an unreadable background archive during compilation", async () => {
    writeResource("folders/cafe.zip", "not a zip");
    const table = writeTable(
      "unreadable-background-archive.csv",
      makeTable({ soundBackground: "cafe/noise.wav" }),
    );

    const result = await compile(table);

    expect(
      result.blockingErrors.some((error) =>
        /could not be read/i.test(error.message),
      ),
    ).toBe(true);
    expect(result.fileStringList).toEqual([]);
  });

  it("missing sound folder zip → Sound folder is missing", async () => {
    const table = writeTable(
      "missing-sound-folder.csv",
      makeTable({ targetKind: "sound", targetSoundFolder: "NoSuchFolder" }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("Sound folder is missing");
  });

  it("missing impulse response → Impulse response file is missing", async () => {
    const table = writeTable(
      "missing-ir.csv",
      makeTable({
        _calibrateSoundSimulateLoudspeaker: "NoSuch.gainVTime.csv",
      }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("Impulse response file is missing");
  });

  it("missing frequency response → Frequency response file is missing", async () => {
    const table = writeTable(
      "missing-fr.csv",
      makeTable({
        _calibrateSoundSimulateMicrophone: "NoSuch.gainVFreq.csv",
      }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("Frequency response file is missing");
  });

  it("missing targetSoundList → Target sound list file is missing", async () => {
    // Folder-structure block (web parity) only runs when nothing else has
    // errored, so the sound folder zip must exist and be valid.
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    zip.file("tone.wav", Buffer.alloc(44));
    const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });
    writeResource("folders/sounds.zip", zipBuffer);
    const table = writeTable(
      "missing-tsl.csv",
      makeTable({
        targetKind: "sound",
        targetSoundFolder: "sounds",
        targetSoundList: "NoSuch.targetSoundList.csv",
      }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("Target sound list file is missing");
  });

  it("missing image folder → Image folder is missing", async () => {
    const table = writeTable(
      "missing-image-folder.csv",
      makeTable({
        targetKind: "image",
        targetImageFolder: "NoSuchImageFolder",
      }),
    );
    const result = await compile(table);
    expect(errorNames(result)).toContain("Image folder is missing");
  });
});

describe("RED: environment-constrained checks are reported, not silently skipped", () => {
  it("Prolific participant-group validation is reported as skipped (needs experimenter account)", async () => {
    const table = writeTable(
      "prolific-groups.csv",
      makeTable({
        _prolific2CompletionPathAddToGroup: "someGroup",
        _prolific2AbortedAddToGroup: "otherGroup",
      }),
    );
    const result = await compile(table);
    // Must not fabricate an API error we cannot actually check locally…
    expect(errorNames(result).some((n) => /prolific api/i.test(n))).toBe(false);
    // …and must tell the experimenter the check was omitted.
    expect(result.skippedChecks.some((s: string) => /prolific/i.test(s))).toBe(
      true,
    );
  });
});

describe("glossary usage compiler integration", () => {
  it.each([false, true])(
    "reports both obsolete parameters once before any audit request (local audit=%s)",
    async (localAudit) => {
      const fetchSpy = jest
        .spyOn(globalThis, "fetch")
        .mockRejectedValue(new Error("Audit offline"));
      try {
        const result = await compileExperimentTableLocally(
          writeTable(
            "obsolete.csv",
            makeTable({
              _timeoutSec: "10",
              fontLeftToRightBool: "TRUE",
            }),
          ),
          localCompileTestOptions({
            resourcesRoot: tmpRoot,
            glossaryAudit: localAudit ? glossaryAuditFixture() : undefined,
          }),
        );
        expect(
          result.blockingErrors.map((e) => [e.name, e.parameters]),
        ).toEqual([
          ["Parameter is obsolete", ["_timeoutSec"]],
          ["Parameter is obsolete", ["fontLeftToRightBool"]],
        ]);
        expect(result.fileStringList).toEqual([]);
        expect(
          fetchSpy.mock.calls.some(([url]) =>
            String(url).includes("glossary-audit-compiler"),
          ),
        ).toBe(false);
      } finally {
        fetchSpy.mockRestore();
      }
    },
  );
  it("A4 silently accepts a known unused study parameter and generates condition files", async () => {
    const table = writeTable("unused-parameter.csv", makeTable());
    const result = await compileExperimentTableLocally(
      table,
      localCompileTestOptions({
        resourcesRoot: tmpRoot,
        glossaryAudit: glossaryAuditFixture(["conditionTrials"]),
      }),
    );
    expect(
      result.warnings.some(
        (warning) =>
          warning.name === "Glossary parameter not audited as used" &&
          warning.parameters.includes("conditionTrials"),
      ),
    ).toBe(false);
    expect(result.blockingErrors).toEqual([]);
    expect(result.fileStringList.length).toBeGreaterThan(0);
  });
  it("C7 ignores a value supplied only in a disabled condition", async () => {
    const rows = makeTable()
      .split("\n")
      .map((line) => line + (line.startsWith("block,") ? ",1" : ","));
    rows.push("showCounterBool,,,TRUE", "conditionEnabledBool,,TRUE,FALSE");
    const table = writeTable(
      "disabled-font.csv",
      rows
        .sort((a, b) => a.split(",")[0].localeCompare(b.split(",")[0]))
        .join("\n"),
    );
    const result = await compileExperimentTableLocally(
      table,
      localCompileTestOptions({
        resourcesRoot: tmpRoot,
        glossaryAudit: glossaryAuditFixture(["showCounterBool"]),
      }),
    );
    expect(result.blockingErrors).toEqual([]);
    expect(result.fileStringList.length).toBeGreaterThan(0);
  });
});
