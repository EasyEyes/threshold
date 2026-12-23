/**
 * E2E: compile an experiment, export its source archive, then recompile
 * directly from the archive. The archive must be complete — every resource
 * the experiment needs must ride along, so the recompile succeeds with no
 * EasyEyesResources repo.
 *
 * RED: a readingCorpus given as a tilde value (~key, resolved per-language
 * via the phrases spreadsheet) produced no filename token, so the raw source
 * export omitted the corpus text files and the archive could not recompile.
 *
 * @jest-environment node
 */
import { localCompileTestOptions } from "./helpers/localCompile";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as XLSX from "xlsx";
import Papa from "papaparse";
import JSZip from "jszip";

import { loadGlossaryForTests } from "./helpers/glossary";
import { loadPhrasesForTests } from "./helpers/phrases";
import {
  addReferencedResources,
  compileFromArchive,
} from "./helpers/sourceArchive";
import { compileExperimentTableLocally } from "../examples/localCompile";
import {
  buildSourceArchiveTokens,
  collectResourceTokens,
} from "../preprocess/exportBeforeCompile";
import { parsePhraseFile } from "../preprocess/parsePhraseFile";

const CORPUS_EN = "corpus-en.txt";
const CORPUS_AR = "corpus-ar.txt";
const PHRASES = "test.phrases.xlsx";
const TABLE = "tildeReading.csv";
const FONT = "Roboto Mono.woff2";

const CORPUS_WORDS =
  "alpha bravo charlie delta echo foxtrot golf hotel india juliet kilo lima mike november oscar papa quebec romeo sierra tango uniform victor whiskey xray yankee zulu amber birch cedar daisy ember fern glacier harbor iris juniper kernel lavender meadow nectar orchid prairie quartz river willow";
const CORPUS_TEXT = `${CORPUS_WORDS}. `.repeat(20);

let tmpRoot: string;

const writeTable = (phrasesName = PHRASES): string => {
  const rows: Record<string, string> = {
    _about: "tilde corpus source-archive round trip",
    _authors: "Test",
    _language: "en",
    _languagePhrasesSpreadsheet: phrasesName,
    block: "1",
    calibrateDistanceBool: "FALSE",
    conditionName: "reading",
    conditionTrials: "1",
    font: FONT,
    fontCharacterSet: "abcdefghijklmnopqrstuvwxyz ",
    fontSource: "file",
    readingCorpus: "~readingCorpus1",
    readingLineLength: "40",
    readingLineLengthUnit: "character",
    readingPages: "1",
    targetKind: "reading",
    targetTask: "identify",
    thresholdParameter: "targetSizeDeg",
  };
  const csv = Object.keys(rows)
    .sort()
    .map((name) =>
      name.startsWith("_")
        ? `${name},"${rows[name]}"`
        : `${name},,"${rows[name]}"`,
    )
    .join("\n");
  const tablePath = path.join(tmpRoot, TABLE);
  fs.writeFileSync(tablePath, csv);
  return tablePath;
};

const writeResources = (phrasesName = PHRASES): void => {
  fs.mkdirSync(path.join(tmpRoot, "fonts"), { recursive: true });
  fs.copyFileSync(
    path.join(__dirname, "../examples/fonts", FONT),
    path.join(tmpRoot, "fonts", FONT),
  );
  fs.mkdirSync(path.join(tmpRoot, "texts"), { recursive: true });
  fs.mkdirSync(path.join(tmpRoot, "phrases"), { recursive: true });
  fs.writeFileSync(path.join(tmpRoot, "texts", CORPUS_EN), CORPUS_TEXT);
  fs.writeFileSync(path.join(tmpRoot, "texts", CORPUS_AR), CORPUS_TEXT);

  const sheet = XLSX.utils.aoa_to_sheet([
    ["~LanguageCode", "en", "ar"],
    ["~readingCorpus1", CORPUS_EN, CORPUS_AR],
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Sheet1");
  fs.writeFileSync(
    path.join(tmpRoot, "phrases", phrasesName),
    XLSX.write(workbook, { bookType: "xlsx", type: "buffer" }),
  );
};

/** Archive builder with selectable token pipeline (to mimic old/broken exports).
 *  With expandTilde=true this mirrors the web export (exportStudyBeforeCompiling). */
const buildSourceArchive = async (
  tablePath: string,
  expandTilde = true,
  phrasesName = PHRASES,
): Promise<Buffer> => {
  const csvText = fs.readFileSync(tablePath, "utf8");
  const rows = Papa.parse(csvText, { skipEmptyLines: true }).data as string[][];

  let tokens: Set<string>;
  if (expandTilde) {
    const phraseFile = new File(
      [fs.readFileSync(path.join(tmpRoot, "phrases", phrasesName))],
      phrasesName,
    );
    const { phraseTable } = await parsePhraseFile(phraseFile);
    tokens = buildSourceArchiveTokens(rows, phraseTable);
  } else {
    tokens = collectResourceTokens(rows);
  }

  const zip = new JSZip();
  zip.file(TABLE, csvText);
  await addReferencedResources(zip, tokens, tmpRoot);
  return zip.generateAsync({ type: "nodebuffer" });
};

beforeAll(async () => {
  await loadGlossaryForTests();
  await loadPhrasesForTests();
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "source-archive-"));
  writeResources();
});

afterAll(() => {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe("source archive round trip", () => {
  it("compiles a Numbers study with Numbers phrases and recompiles both from an archive", async () => {
    const tableName = "reading.numbers";
    const phraseName = "reading.phrases.numbers";
    const csv = fs.readFileSync(writeTable(phraseName), "utf8");
    const rows = Papa.parse<string[]>(csv, { skipEmptyLines: true }).data;
    const makeNumbers = (values: string[][]): Buffer => {
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        book,
        XLSX.utils.aoa_to_sheet(values),
        "Table",
      );
      return XLSX.write(book, {
        bookType: "numbers",
        type: "buffer",
        numbers: require("xlsx/dist/xlsx.zahl"),
      });
    };
    const study = makeNumbers(rows);
    const phrases = makeNumbers([
      ["~LanguageCode", "en", "ar"],
      ["~readingCorpus1", CORPUS_EN, CORPUS_AR],
    ]);
    const tablePath = path.join(tmpRoot, tableName);
    fs.writeFileSync(tablePath, study);
    fs.writeFileSync(path.join(tmpRoot, "phrases", phraseName), phrases);
    const first = await compileExperimentTableLocally(
      tablePath,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(first.blockingErrors).toEqual([]);
    expect(first.requestedResources.texts).toContain(CORPUS_EN);

    const zip = new JSZip();
    zip.file(tableName, study);
    zip.file(phraseName, phrases);
    zip.file(CORPUS_EN, CORPUS_TEXT);
    zip.file(FONT, fs.readFileSync(path.join(tmpRoot, "fonts", FONT)));
    const compiled = await compileFromArchive(
      await zip.generateAsync({ type: "nodebuffer" }),
      tableName,
    );
    expect(compiled.blockingErrors).toEqual([]);
    expect(compiled.requestedResources.texts).toContain(CORPUS_EN);
    expect(compiled.blockFileCount).toBeGreaterThan(0);
  });

  it("compiles, exports, and recompiles from the archive with no errors", async () => {
    const tablePath = writeTable();

    // 1. The experiment itself compiles cleanly.
    const first = await compileExperimentTableLocally(
      tablePath,
      localCompileTestOptions({ resourcesRoot: tmpRoot }),
    );
    expect(first.blockingErrors).toEqual([]);
    expect(first.requestedResources.texts).toContain(CORPUS_EN);

    // 2. Export the source archive.
    const zipBuffer = await buildSourceArchive(tablePath);

    // The archive must carry the tilde-referenced corpus (all languages).
    const zip = await JSZip.loadAsync(zipBuffer);
    expect(Object.keys(zip.files)).toEqual(
      expect.arrayContaining([TABLE, PHRASES, CORPUS_EN, CORPUS_AR]),
    );

    // 3. Recompile directly from the archive: no EasyEyesResources needed.
    const second = await compileFromArchive(zipBuffer, TABLE);
    expect(second.blockingErrors).toEqual([]);
    expect(second.requestedResources.texts).toContain(CORPUS_EN);
    expect(second.blockFileCount).toBeGreaterThan(0);
  });

  it("round-trips when the phrases spreadsheet does not follow the *.phrases.xlsx naming convention", async () => {
    const OTHER_NAME = "translations.xlsx";
    writeResources(OTHER_NAME);
    const tablePath = writeTable(OTHER_NAME);

    const zipBuffer = await buildSourceArchive(tablePath, true, OTHER_NAME);
    const zip = await JSZip.loadAsync(zipBuffer);
    expect(Object.keys(zip.files)).toEqual(
      expect.arrayContaining([TABLE, OTHER_NAME, CORPUS_EN]),
    );

    const result = await compileFromArchive(zipBuffer, TABLE);
    expect(result.blockingErrors).toEqual([]);
    expect(result.requestedResources.texts).toContain(CORPUS_EN);
    expect(result.blockFileCount).toBeGreaterThan(0);
  });

  it("recompile fails loudly when the archive lacks the tilde corpus", async () => {
    const tablePath = writeTable();
    // Mimic the old export: tilde values never matched, so the corpus files
    // are missing from the archive.
    const zipBuffer = await buildSourceArchive(tablePath, false);
    const zip = await JSZip.loadAsync(zipBuffer);
    expect(Object.keys(zip.files)).not.toContain(CORPUS_EN);

    const result = await compileFromArchive(zipBuffer, TABLE);
    expect(result.blockingErrors.length).toBeGreaterThan(0);
    expect(
      result.blockingErrors.some((e) => e.message.includes(CORPUS_EN)),
    ).toBe(true);
  });

  it("recompiles a loose soundBackground directly from a source archive", async () => {
    const tableName = "looseSound.csv";
    const rows: Record<string, string> = {
      _about: "loose sound archive round trip",
      block: "1",
      calibrateDistanceBool: "FALSE",
      conditionName: "A",
      conditionTrials: "1",
      fontCharacterSet: "abc",
      soundBackground: "siren.wav",
      targetDurationSec: "0.3",
      targetEccentricityXDeg: "-10",
      targetEccentricityYDeg: "0",
      targetKind: "letter",
      targetTask: "identify",
      thresholdParameter: "spacingDeg",
    };
    const csv = Object.keys(rows)
      .sort()
      .map((name) =>
        name.startsWith("_")
          ? `${name},${rows[name]},`
          : `${name},,${rows[name]}`,
      )
      .join("\n");
    const zip = new JSZip();
    zip.file(tableName, csv);
    zip.file("siren.wav", "audio bytes");

    const result = await compileFromArchive(
      await zip.generateAsync({ type: "nodebuffer" }),
      tableName,
    );
    expect(result.blockingErrors).toEqual([]);
    expect(result.requestedResources.sounds).toEqual(["siren.wav"]);
    expect(result.requestedResources.folders).toEqual([]);
    expect(result.blockFileCount).toBeGreaterThan(0);
  });
});
